/** Bike share docks of any place, from CityBikes, which gathers some 800 networks' own feeds in one form. */
import type { Entity } from '../../../../shared/model.ts';
import { distM } from '../../core/plain.ts';
import { Failed, Kept, within, type Area, type Get } from '../area.ts';
import type { Feed } from './kinds.ts';

export const BIKES = 'citybikes', API = 'https://api.citybik.es/v2/networks';
interface Network { id: string; name: string; location: { latitude: number; longitude: number; city: string } }
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** Their moments are written with both an offset and a Z ("2025-04-17T16:41:02.822842+00:00Z"), which no parser takes. */
const at = (v: unknown) => Date.parse(String(v ?? '').replace(/(\.\d{3})\d*/, '$1').replace(/\+00:00Z?$|Z$/, '') + 'Z') || undefined;

/** The networks whose middle is near enough for docks of theirs to stand on the map; a region's network can be centred 40 km off. */
export const near = (list: Network[], a: Area) => list.map((n) => ({ n, d: distM(a.lat, a.lon, n.location?.latitude, n.location?.longitude) })).filter((x) => x.d < (a.half * 1.42 + 30) * 1000).sort((x, y) => x.d - y.d).slice(0, 6).map((x) => x.n);

export function docks(d: any, area: Area, now: number): Entity[] {
  const net = d?.network; if (!Array.isArray(net?.stations)) throw new Failed(502, 'CityBikes sent something unexpected');
  const out: Entity[] = [];
  for (const s of net.stations) {
    const lat = num(s.latitude), lon = num(s.longitude), x = s.extra ?? {}; if (lat === undefined || lon === undefined || !within(area, lat, lon, 0)) continue;
    const bikes = num(s.free_bikes) ?? 0, free = num(s.empty_slots), told = num(x.last_updated), t = Math.min(now, told ? (told > 1e12 ? told : told * 1000) : at(s.timestamp) ?? now);
    // a dock silent for a day is closed for the season or gone
    if (now - t > 24 * 3600e3) continue;
    // Lime counts every public bicycle rack as a station: one without a bike of theirs is only a rack
    if (!bikes && /^lime-/.test(net.id)) continue;
    const shut = x.renting === 0 || x.renting === false, cap = num(x.slots) ?? (free === undefined ? undefined : bikes + free);
    out.push({ id: `${BIKES}:${net.id}:${s.id}`, kind: 'bikeshare', source: BIKES, basis: 'observed', label: String(s.name ?? 'Bike dock').trim(), lat, lon, t, props: { bikes, ebikes: num(x.ebikes) || undefined, docks: free, capacity: cap, status: shut ? 'Not renting' : undefined, network: net.name } });
  }
  return out;
}

const book = new Kept<Network[]>(24 * 3600e3, 7 * 24 * 3600e3, 1), kept = new Kept<any>(60e3, 15 * 60e3, 40);
export const bikes: Feed = async (area, _env, get: Get) => {
  const now = Date.now(), nets = near(await book.of('all', async () => { const d = await get(API + '?fields=id,name,location', {}, 15e3); if (!Array.isArray(d?.networks)) throw new Failed(502, 'CityBikes sent something unexpected'); return d.networks; }), area);
  const l = await Promise.allSettled(nets.map(async (n) => docks(await kept.of(n.id, () => get(`${API}/${encodeURIComponent(n.id)}`, {}, 15e3)), area, now)));
  if (nets.length && l.every((r) => r.status === 'rejected')) throw new Failed(502, 'CityBikes did not answer');
  const entities = l.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])), sum = entities.reduce((s, e) => s + Number(e.props.bikes), 0);
  return { now, entities, text: entities.length ? `${sum.toLocaleString('en-US')} bikes waiting at ${entities.length.toLocaleString('en-US')} docks` : 'No shared bikes with docks here' };
};
