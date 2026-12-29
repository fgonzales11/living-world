/**
 * The level of the water at gauges in the United States: tides from NOAA's harbour stations, and rivers from the U.S.
 * Geological Survey, by its newer service (the older, waterservices.usgs.gov, ends early in 2027). Both are public domain.
 */
import type { Entity } from '../../../../shared/model.ts';
import { readings } from '../../adapters/env/_readings.ts';
import { ts } from '../../core/plain.ts';
import { Failed, Kept, within, type Area, type Env, type Get } from '../area.ts';
import type { Feed } from './kinds.ts';

export const TIDES = 'noaa-tides', RIVERS = 'usgs-rivers';
const COOPS = 'https://api.tidesandcurrents.noaa.gov';
interface Station { id: string; name: string; lat: number; lng: number; greatlakes?: boolean }

export function tide(s: Station, d: any): Entity | undefined {
  const r = d?.data?.[0], v = r?.v === '' || r?.v == null ? NaN : Number(r.v), t = r?.t ? ts(String(r.t).replace(' ', 'T') + 'Z') : undefined; if (!Number.isFinite(v) || !t) return;
  return { id: `${TIDES}:${s.id}`, kind: 'gauge', source: TIDES, basis: 'observed', label: s.name, lat: s.lat, lon: s.lng, t, props: { readings: readings([['Water level', v, s.greatlakes ? 'm above lake datum' : 'm above low tide']]), url: `https://tidesandcurrents.noaa.gov/stationhome.html?id=${s.id}` } };
}

/** What a river gauge measures, by the Survey's code; amounts are turned metric. */
const MEASURES: Record<string, [name: string, unit: string, factor: number]> = { '00065': ['River height', 'm on the gauge', 0.3048], '62614': ['Lake level', 'm above the sea', 0.3048], '00060': ['Flow', 'm³/s', 0.0283168] };
export function rivers(d: any, area: Area, now: number, names: Record<string, string> = {}): Entity[] {
  if (!Array.isArray(d?.features)) throw new Failed(502, 'The Geological Survey sent something unexpected');
  const by = new Map<string, { name: string; lat: number; lon: number; t: number; v: Map<string, number> }>();
  for (const f of d.features) {
    const p = f?.properties, c = f?.geometry?.coordinates, m = MEASURES[p?.parameter_code], t = ts(p?.time), v = p?.value == null || p.value === '' ? NaN : Number(p.value); if (!m || !t || !Array.isArray(c) || !Number.isFinite(v) || v < -900) continue;
    // a gauge taken out of use keeps its last word for years
    if (now - t > 6 * 3600e3 || !within(area, +c[1], +c[0], 0)) continue;
    const id = String(p.monitoring_location_id), g = by.get(id) ?? { name: names[id] ?? 'River gauge ' + id.replace(/^\w+-/, ''), lat: +c[1], lon: +c[0], t, v: new Map<string, number>() };
    g.t = Math.max(g.t, t); if (!g.v.has(p.parameter_code)) g.v.set(p.parameter_code, v * m[2]); by.set(id, g);
  }
  // "ALLEGHENY RIVER AT PITTSBURGH, PA" is easier read in small letters
  const calm = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(At|Near|Nr|Of|The|Above|Below|And|On)\b/g, (w) => w.toLowerCase()).replace(/, ([A-Z][a-z])$/, (_, q) => ', ' + q.toUpperCase()) : s);
  return [...by].map(([id, g]) => ({ id: `${RIVERS}:${id}`, kind: 'gauge', source: RIVERS, basis: 'observed', label: calm(g.name), lat: g.lat, lon: g.lon, t: Math.min(g.t, now), props: { readings: readings(Object.entries(MEASURES).map(([k, m]) => [m[0], g.v.get(k), m[1]])), url: `https://waterdata.usgs.gov/monitoring-location/${id}/` } }) as Entity);
}

const book = new Kept<Station[]>(24 * 3600e3, 30 * 24 * 3600e3, 1), one = new Kept<any>(6 * 60e3, 3600e3, 100), called = new Kept<Record<string, string>>(7 * 24 * 3600e3, 60 * 24 * 3600e3), river = new Kept<any>(10 * 60e3, 6 * 3600e3, 60);
async function tides(area: Area, get: Get): Promise<Entity[]> {
  const all = await book.of('all', async () => { const d = await get(`${COOPS}/mdapi/prod/webapi/stations.json?type=waterlevels`, {}, 15e3), l = d?.stations ?? d?.stationList; if (!Array.isArray(l)) throw new Failed(502, 'NOAA sent something unexpected'); return l; });
  const here = all.filter((s) => within(area, s.lat, s.lng, 0)).slice(0, 12);
  // the station gives nothing for a level older than 18 minutes: that is an answer without data, not a failure
  const l = await Promise.allSettled(here.map(async (s) => tide(s, await one.of(s.id, () => get(`${COOPS}/api/prod/datagetter?date=latest&station=${s.id}&product=water_level&datum=${s.greatlakes ? 'IGLD' : 'MLLW'}&time_zone=gmt&units=metric&format=json`)))));
  if (here.length && l.every((r) => r.status === 'rejected')) throw new Failed(502, 'NOAA did not answer');
  return l.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
}
export const water: Feed = async (area, env: Env, get) => {
  const now = Date.now(), r = area.half / 111.2, e = r / Math.cos((area.lat * Math.PI) / 180), key = env.USGS_API_KEY;
  const heads: Record<string, string> = key ? { 'x-api-key': key } : {}, box = [area.lon - e, area.lat - r, area.lon + e, area.lat + r].map((v) => v.toFixed(3)).join(','), ask = (code: string) => get(`https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous/items?f=json&limit=500&parameter_code=${code}&bbox=${box}`, heads, 15e3);
  const list = async () => {
    const features = (await Promise.all(Object.keys(MEASURES).map(ask))).flatMap((d) => { if (!Array.isArray(d?.features)) throw new Failed(502, 'The Geological Survey sent something unexpected'); return d.features; });
    // the levels come without the gauges' names, which are asked for once a week; without them a gauge goes by its number
    const ids = [...new Set<string>(rivers({ features }, area, now).map((e) => e.id.slice(RIVERS.length + 1)))].sort().slice(0, 100);
    const names = ids.length ? await called.of(ids.join(), async () => Object.fromEntries((await get(`https://api.waterdata.usgs.gov/ogcapi/v1/collections/monitoring-locations/items?f=json&limit=100&properties=monitoring_location_name&id=${ids.join()}`, heads, 12e3)).features.map((f: any) => [f.id, f.properties.monitoring_location_name]))).catch(() => ({})) : {};
    return { features, names };
  };
  const [t, u] = await Promise.allSettled([tides(area, get), river.of(box, list).then((d) => rivers(d, area, now, d.names))]);
  if (t.status === 'rejected' && u.status === 'rejected') throw t.reason;
  return { now, entities: [...(t.status === 'fulfilled' ? t.value : []), ...(u.status === 'fulfilled' ? u.value : [])], silent: [...(t.status === 'rejected' ? [TIDES] : []), ...(u.status === 'rejected' ? [RIVERS] : [])] };
};
