import { CITY } from '../../../shared/city.ts';
import { BOUNDS, CENTER, type CityEvent, type EventKind } from '../../../shared/model.ts';
import { addLayer, layer as LAYER, type Layer } from './layers.ts';
import type { Live } from './store.ts';

/**
 * Civic data from Perch (an MCP server that reads city open-data portals, the Census, NIFC and Open-Meteo).
 *
 * The page speaks to it directly: one JSON-RPC `tools/call` per question, no session. Where the map shows one of the
 * cities Perch covers, each service it has for that city becomes a layer, switched off until the visitor asks for it;
 * nothing is fetched before then.
 *
 * Perch cuts an answer at 60,000 characters. Rows are therefore asked for with only the columns used (Socrata and
 * ArcGIS portals honour that; CKAN and Carto send whole rows, so fewer fit) and in up to three pages, newest first.
 * Its date_to takes in the whole day, which is why a page ends on a day and repeats are dropped.
 */
export const PERCH = 'https://perch-civic-mcp.summer-sky-2a4d.workers.dev';

/** A dataset with coordinates: drawn as markers. */
const POINTS: Record<string, { name: string; kind: EventKind; icon: string; color: string; far: number; kick: string }> = {
  threeOneOne: { name: '311 requests', kind: '311', icon: 'dot', color: '#4f8fb8', far: 5, kick: '311 request' },
  crime: { name: 'Crime reports', kind: 'crime-report', icon: 'dot', color: '#b0566f', far: 6, kick: 'Crime report' },
  crashes: { name: 'Crashes', kind: 'crash', icon: 'dot', color: '#d9772b', far: 6, kick: 'Crash' },
  buildingPermits: { name: 'Building permits', kind: 'permit', icon: 'crane', color: '#b8864d', far: 5, kick: 'Building permit' },
  trafficIncidents: { name: 'Traffic incidents', kind: 'traffic', icon: 'cone', color: '#d9a02b', far: 9, kick: 'Traffic incident' },
};
/**
 * What Perch has for each city, as found on 19 December 2026 by asking it (list_datasets, describe_dataset and a
 * query of each). `map`: datasets whose rows carry coordinates. `list`: datasets published without coordinates, shown
 * as counts by category. Wildfires, weather history, population and demographics answer for every city.
 * Perch has no cameras or transit anywhere, and traffic only as Austin's incident feed.
 */
export const PERCH_CITIES: { id: string; name: string; lat: number; lon: number; map: string[]; list?: string[] }[] = [
  { id: 'austin', name: 'Austin', lat: 30.2672, lon: -97.7431, map: ['threeOneOne', 'crashes', 'buildingPermits', 'trafficIncidents'], list: ['crime'] },
  { id: 'nyc', name: 'New York City', lat: 40.7128, lon: -74.006, map: ['threeOneOne', 'crime', 'crashes', 'buildingPermits'] },
  { id: 'chicago', name: 'Chicago', lat: 41.8781, lon: -87.6298, map: ['threeOneOne', 'crime', 'crashes', 'buildingPermits'] },
  { id: 'la', name: 'Los Angeles', lat: 34.0522, lon: -118.2437, map: ['crime', 'buildingPermits'] },
  { id: 'sf', name: 'San Francisco', lat: 37.7749, lon: -122.4194, map: ['threeOneOne', 'crime', 'crashes', 'buildingPermits'] },
  { id: 'seattle', name: 'Seattle', lat: 47.6062, lon: -122.3321, map: ['threeOneOne', 'crime', 'buildingPermits'] },
  { id: 'dallas', name: 'Dallas', lat: 32.7767, lon: -96.797, map: ['threeOneOne'], list: ['buildingPermits'] },
  { id: 'cincinnati', name: 'Cincinnati', lat: 39.1031, lon: -84.512, map: ['threeOneOne', 'crime', 'crashes', 'buildingPermits'] },
  { id: 'neworleans', name: 'New Orleans', lat: 29.9511, lon: -90.0715, map: ['threeOneOne', 'crime', 'buildingPermits'] },
  { id: 'oakland', name: 'Oakland', lat: 37.8044, lon: -122.2712, map: ['threeOneOne', 'crime'] },
  { id: 'kansascity', name: 'Kansas City', lat: 39.0997, lon: -94.5786, map: ['threeOneOne'] },
  { id: 'honolulu', name: 'Honolulu', lat: 21.3069, lon: -157.8583, map: [], list: ['crime'] },
  { id: 'dc', name: 'Washington DC', lat: 38.9072, lon: -77.0369, map: ['threeOneOne', 'crime', 'crashes', 'buildingPermits'] },
  { id: 'detroit', name: 'Detroit', lat: 42.3314, lon: -83.0458, map: ['threeOneOne', 'crime', 'buildingPermits'] },
  { id: 'nashville', name: 'Nashville', lat: 36.1627, lon: -86.7816, map: ['threeOneOne', 'crime', 'crashes', 'buildingPermits'] },
  { id: 'baltimore', name: 'Baltimore', lat: 39.2904, lon: -76.6122, map: ['threeOneOne', 'crime'] },
  { id: 'louisville', name: 'Louisville', lat: 38.2527, lon: -85.7585, map: ['threeOneOne', 'buildingPermits'], list: ['crime'] },
  { id: 'denver', name: 'Denver', lat: 39.7392, lon: -104.9903, map: ['crime', 'crashes'], list: ['buildingPermits'] },
  { id: 'atlanta', name: 'Atlanta', lat: 33.749, lon: -84.388, map: ['crime', 'buildingPermits'] },
  { id: 'boston', name: 'Boston', lat: 42.3601, lon: -71.0589, map: ['threeOneOne', 'crashes', 'buildingPermits'], list: ['crime'] },
  { id: 'sanantonio', name: 'San Antonio', lat: 29.4241, lon: -98.4936, map: [], list: ['threeOneOne'] },
  { id: 'philadelphia', name: 'Philadelphia', lat: 39.9526, lon: -75.1652, map: ['threeOneOne', 'crime', 'buildingPermits'] },
];

const DAYS = 30, PAGE = 500, PAGES = 3, DAY = 86400e3;
let seq = 0;
/** One question to Perch. Its answer is JSON inside the tool result's text. */
async function ask<T = any>(tool: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(PERCH + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name: tool, arguments: args } }) });
  if (!r.ok) throw new Error('Perch answered ' + r.status);
  const raw = await r.text(), line = raw.split('\n').find((l) => l.startsWith('data:')), msg = JSON.parse(line ? line.slice(5) : raw);
  if (msg.error) throw new Error(String(msg.error.message ?? 'Perch refused'));
  const text = (msg.result?.content ?? []).map((c: any) => c.text ?? '').join(''); let out: any;
  try { out = JSON.parse(text); } catch { throw new Error(text.slice(0, 140) || 'Perch sent nothing'); }
  if (out && !Array.isArray(out) && out.error) throw new Error(String(out.error).slice(0, 140));
  return out;
}

/** The city's clock: portals publish local times with no zone on them. */
const zone = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const offset = (t: number) => { const p: Record<string, number> = {}; for (const x of zone.formatToParts(t)) if (x.type !== 'literal') p[x.type] = +x.value; return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t; };
/** Epoch ms from whatever a portal calls a date, or 0. */
export function when(v: unknown): number {
  if (typeof v === 'number') return v; if (typeof v !== 'string' || !v) return 0; if (/^\d{11,14}$/.test(v)) return +v;
  let s = v.trim().replace(' ', 'T'); if (/^\d{4}-\d\d-\d\d$/.test(s)) s += 'T12:00:00'; else s = s.replace(/(T.*[+-]\d\d)$/, '$1:00');
  if (/(Z|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s) || 0;
  const u = Date.parse(s + 'Z'); return u ? u - offset(u) : 0;
}
const num = (v: unknown) => { const f = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? +v : NaN; return Number.isFinite(f) && Math.abs(f) > 0.001 ? f : null; };
const words = (s: unknown) => { const t = String(s ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim(); return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_m, a, b) => a + b.toUpperCase()) : t; };
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const short = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, month: 'short', day: 'numeric', year: 'numeric' }).format(t);
const inside = (lat: number, lon: number) => lat >= BOUNDS.south && lat <= BOUNDS.north && lon >= BOUNDS.west && lon <= BOUNDS.east;

interface Entry { layer: Layer; city: (typeof PERCH_CITIES)[number]; load: () => Promise<{ events?: CityEvent[]; text?: string; note?: string }>; state: 'idle' | 'busy' | 'ready' | 'failed'; events: CityEvent[]; shown: boolean }

/** The Perch layers of the cities on this map. `changed` is called when a layer's list entry needs drawing again. */
export class Perch {
  cities: (typeof PERCH_CITIES)[number][] = []; private entries: Entry[] = [];
  constructor(private live: Live, private changed: () => void) {
    const km = (c: { lat: number; lon: number }) => Math.hypot((c.lat - CENTER.lat) * 111.2, (c.lon - CENTER.lon) * 111.2 * Math.cos(CENTER.lat * Math.PI / 180));
    // every covered city whose centre is on the map, nearest first; a map centred on a suburb still gets its city
    const on = PERCH_CITIES.filter((c) => inside(c.lat, c.lon)).sort((a, b) => km(a) - km(b)), near = [...PERCH_CITIES].sort((a, b) => km(a) - km(b))[0];
    this.cities = on.length ? on : km(near) < 40 ? [near] : [];
    for (const c of this.cities) {
      const tag = this.cities.length > 1 ? ' · ' + c.name : '', add = (key: string, l: Omit<Layer, 'id' | 'group' | 'on' | 'sources' | 'remote'>, load: Entry['load']) => {
        const layer: Layer = { ...l, name: l.name + tag, id: `perch-${c.id}-${key}`, group: 'Civic data', on: false, remote: true, sources: new RegExp(`^perch:${c.id}:${key}$`) };
        addLayer(layer); /* an id already known keeps its first object */ this.entries.push({ layer: LAYER(layer.id), city: c, load, state: 'idle', events: [], shown: false });
      };
      for (const key of c.map) { const p = POINTS[key]; add(key, { name: p.name, events: [p.kind], icon: p.icon, color: p.color, far: p.far }, () => this.points(c.id, key)); }
      for (const key of c.list ?? []) { const p = POINTS[key]; add(key, { name: p.name, icon: p.icon, color: p.color, far: p.far, note: 'counts only' }, () => this.counts(c.id, key)); }
      add('wildfires', { name: 'Wildfires & burns', events: ['fire-report'], icon: 'alert', color: '#c9574d', far: 99 }, () => this.fires(c.id));
      add('weather', { name: 'Weather, past week', icon: 'cloud', color: '#5b93c9', far: 99 }, () => this.weather(c.id));
      add('population', { name: 'Population', icon: 'dot', color: '#8a8f98', far: 99 }, () => this.population(c.id));
      add('demographics', { name: 'Demographics', icon: 'dot', color: '#8a8f98', far: 99 }, () => this.demographics(c.id));
    }
    this.sync();
  }
  /** Bring the map in step with the switches: fetch what was just switched on, take away what was switched off. */
  sync() {
    let moved = false;
    for (const e of this.entries) {
      if (e.layer.on && e.state === 'idle') void this.fetch(e);
      const show = e.layer.on && e.state === 'ready';
      if (show !== e.shown) { e.shown = show; for (const ev of e.events) if (show) this.live.events.set(ev.id, ev); else this.live.events.delete(ev.id); moved ||= e.events.length > 0; }
      if (!e.layer.on && e.state === 'failed') { e.state = 'idle'; e.layer.note = undefined; }
    }
    if (moved) this.live.onEvents.forEach((f) => f([], true));
  }
  private async fetch(e: Entry) {
    e.state = 'busy'; e.layer.note = 'asking Perch…'; e.layer.text = undefined; this.changed();
    try { const r = await e.load(); e.events = r.events ?? []; e.layer.text = r.text; e.layer.note = r.note; e.state = 'ready'; }
    catch (x) { console.warn('perch:', e.layer.id, x); e.state = 'failed'; e.layer.note = 'no answer'; e.layer.text = String((x as Error)?.message ?? x).slice(0, 160); }
    this.sync(); this.changed();
  }

  /** The newest located rows on this map: the last 30 days, or failing that whatever is latest on record. */
  private async points(city: string, key: string) {
    const d = await ask('describe_dataset', { city, dataset: key }), m = d.rawFieldMap ?? {}, L = m.location, P = POINTS[key];
    if (!L?.lat || !L?.lng) throw new Error('This dataset has no coordinates.');
    const cols = [L.lat, L.lng, m.category, m.date, m.status].filter(Boolean), box = L.bbox ? [BOUNDS.west, BOUNDS.south, BOUNDS.east, BOUNDS.north] : undefined;
    const base = { city, dataset: key, select: cols.join(', '), ...(m.date ? { order: m.date + ' DESC' } : {}), limit: PAGE }, now = this.live.now(), from = day(now - DAYS * DAY);
    const seen = new Map<string, CityEvent>(); let cut = false, to: string | undefined, credit = String(d.attribution ?? d.name ?? 'Perch');
    const take = (rows: any[]) => { let fresh = 0, oldest = Infinity; for (const r of rows) {
      const lat = num(r[L.lat]), lon = num(r[L.lng]), t = when(r[m.date]); if (t && t < oldest) oldest = t; if (lat == null || lon == null || !inside(lat, lon)) continue;
      const cat = words(r[m.category]) || P.kick, id = `perch:${city}:${key}:${lat.toFixed(5)},${lon.toFixed(5)}:${t}:${cat}`; if (seen.has(id)) continue; fresh++;
      // a date in the future is a portal's mistake; such a row is kept without a time
      const at = t && t < now + DAY ? t : 0, status = words(r[m.status]);
      seen.set(id, { id, kind: P.kind, source: `perch:${city}:${key}`, title: cat, lat, lon, t: at || now, ...(at ? { start: at, end: at + 1 } : {}), severity: 0, basis: key === 'trafficIncidents' ? 'observed' : 'historical', url: typeof r.perchUrl === 'string' ? r.perchUrl : undefined, props: { ...(status && m.status !== m.category ? { status } : {}), record: credit } });
    } return { fresh, oldest }; };
    if (m.date) for (let i = 0; i < PAGES; i++) {
      const q = await ask('query', { ...base, filters: { date_from: from, ...(to ? { date_to: to } : {}), ...(box ? { bbox: box } : {}) } }), rows: any[] = q.rows ?? [], { fresh, oldest } = take(rows);
      if (!q.truncated && rows.length < PAGE) break; cut = true; if (!Number.isFinite(oldest)) break;
      // the next page ends on the day this one ran out; a day that brought nothing new is stepped over
      const next = day(fresh ? oldest : oldest - DAY); if (next === to || next < from) break; to = next; if (i === PAGES - 1) break;
    }
    let note = `last ${DAYS} days`;
    if (!seen.size) { const q = await ask('query', { ...base, limit: 300, filters: box ? { bbox: box } : {} }); take(q.rows ?? []); const ts = [...seen.values()].map((e) => e.start ?? 0).filter(Boolean); note = ts.length ? 'latest, to ' + short(Math.max(...ts)) : 'latest on record'; }
    else if (cut) { const ts = [...seen.values()].map((e) => e.start ?? 0).filter(Boolean); if (ts.length) note = 'since ' + short(Math.min(...ts)).replace(/, \d{4}$/, ''); }
    if (!seen.size) note = 'none on this map';
    return { events: [...seen.values()], note };
  }
  /** A dataset with no coordinates: what it holds, by category. */
  private async counts(city: string, key: string) {
    const d = await ask('describe_dataset', { city, dataset: key }), m = d.rawFieldMap ?? {}; if (!m.category) throw new Error('This dataset has no categories to count.');
    const q = await ask('query', { city, dataset: key, select: `${m.category}, count(*) as n`, group: m.category, order: 'n DESC', limit: 8, filters: m.date ? { date_from: day(this.live.now() - DAYS * DAY) } : {} });
    const top = (q.rows ?? []).filter((r: any) => r[m.category]).slice(0, 5).map((r: any) => `${words(r[m.category])} ${(+r.n).toLocaleString()}`);
    return { text: (top.join(' · ') || 'Nothing reported.') + ` — ${d.attribution ?? 'Perch'}. Published without coordinates, so it cannot be placed on the map.`, note: m.date ? `last ${DAYS} days` : 'all on record' };
  }
  private async fires(city: string) {
    const q = await ask('wildfires', { city }), rows: any[] = q.rows ?? [], ev: CityEvent[] = [], now = this.live.now();
    for (const r of rows) { const lat = num(r.lat), lon = num(r.lng); if (lat == null || lon == null || !inside(lat, lon)) continue; const t = when(r.discovered);
      ev.push({ id: `perch:${city}:wildfires:${r.name}:${lat.toFixed(4)}`, kind: 'fire-report', source: `perch:${city}:wildfires`, title: words(r.name) || 'Fire', detail: [r.type === 'prescribed' ? 'Prescribed burn' : 'Wildfire', r.acres != null ? `${(+r.acres).toLocaleString()} acres` : null, r.percent_contained != null ? `${r.percent_contained}% contained` : null].filter(Boolean).join(' · '), place: r.county ? r.county + ' County' : undefined, lat, lon, t: t || now, ...(t ? { start: t, end: t + 1 } : {}), severity: r.type === 'prescribed' ? 0 : 2, basis: 'observed', props: { record: String(q.source ?? 'NIFC / WFIGS') } }); }
    return { events: ev, note: rows.length ? `${ev.length} here of ${rows.length} in the region` : 'none active', text: rows.length && !ev.length ? `None on this map. In the region: ${rows.slice(0, 4).map((r) => words(r.name) + (r.county ? ` (${r.county})` : '')).join(', ')}${rows.length > 4 ? '…' : ''} — ${q.source ?? 'NIFC / WFIGS'}.` : undefined };
  }
  private async weather(city: string) {
    const now = this.live.now(), q = await ask('weather_history', { city, start_date: day(now - 8 * DAY), end_date: day(now - DAY) }), rows: any[] = (q.rows ?? []).filter((r: any) => r.tmax_f != null); if (!rows.length) throw new Error('No days came back.');
    const rain = rows.reduce((s, r) => s + (+r.precip_mm || 0), 0), wet = rows.filter((r) => +r.precip_mm > 1).length, hi = Math.max(...rows.map((r) => +r.tmax_f)), lo = Math.min(...rows.map((r) => +r.tmin_f));
    return { text: `${rows.length} days to ${short(when(rows[rows.length - 1].date))}: ${Math.round(lo)}–${Math.round(hi)} °F, ${rain < 0.05 ? 'no rain' : `${rain.toFixed(1)} mm of rain on ${wet || 'no'} wet day${wet === 1 ? '' : 's'}`} — ${q.source ?? 'Open-Meteo'}.` };
  }
  private async population(city: string) { const q = await ask('population', { city }); if (q.population == null) throw new Error('No figure came back.'); return { text: `${(+q.population).toLocaleString()} people in ${q.name ?? 'the city'} — ${q.source ?? 'U.S. Census Bureau'}.` }; }
  private async demographics(city: string) {
    const q = await ask('demographics', { city }), $ = (n: unknown) => (n == null ? null : '$' + (+n).toLocaleString()), pc = (n: unknown) => (n == null ? null : n + '%');
    const parts = [q.medianAge != null ? `median age ${q.medianAge}` : null, $(q.medianHouseholdIncome) && `household income ${$(q.medianHouseholdIncome)}`, pc(q.economic?.pctPoverty) && `${pc(q.economic.pctPoverty)} in poverty`, pc(q.education?.pctBachelorsOrHigher) && `${pc(q.education.pctBachelorsOrHigher)} with a degree`, pc(q.housing?.pctRenter) && `${pc(q.housing.pctRenter)} rent`, $(q.housing?.medianGrossRent) && `median rent ${$(q.housing.medianGrossRent)}`, pc(q.health?.uninsured) && `${pc(q.health.uninsured)} of adults uninsured`].filter(Boolean);
    if (!parts.length) throw new Error('No figures came back.');
    const s = parts.join(' · '); return { text: `${q.name ?? 'The city'}: ${s} — ${[q.sources?.demographics, q.sources?.health].filter(Boolean).join('; ') || 'U.S. Census Bureau'}.` };
  }
}
