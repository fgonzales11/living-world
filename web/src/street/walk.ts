/** The parts of entering a street that are only arithmetic: what the address asks for, and when the walk needs the next square. */
import { makeFrame, toX, toN } from '../stream/frame.ts';
/** Something that has happened where one enters, set out to be looked at (street/src/incident.js): a line brought down by a broken limb. `line` is two points the line runs through. */
export interface Incident { kind: 'downed-line'; at: { lat: number; lon: number }; line: [{ lat: number; lon: number }, { lat: number; lon: number }] | null }
export interface Start { at: { lat: number; lon: number } | null; name: string; size: number; hour: number | null; /** the light follows the clock of the place */ live?: boolean; /** that clock's time zone, when the map says */ tz?: string; /** the weather there is, where another is looked at */ actual?: string; weather: string | null; season: string | null; /** the look the map had: Matrix and Futuristic have streets of their own */ matrix: boolean; future?: boolean;
  /** how hard it blows, as a multiple of the usual breeze; null: the usual breeze */ wind: number | null; incident: Incident | null;
  /** the day it is there, [year, month, day], when the map says: traffic goes by it */ date?: [number, number, number];
  /** straight into the seat of a ride (web/street/src/boardwalk) */ ride?: 'giant-dipper' }
/** In front of the Giant Dipper's station, on Santa Cruz's Boardwalk. */
export const DIPPER = { lat: 36.96436, lon: -122.0161 };
/** The winds the address can ask for by name; a number is taken as it is, between a fifth of the usual breeze and four times it. */
export const WIND: Record<string, number> = { calm: 0.4, breeze: 1, windy: 2.2, gale: 3.2 };
export function windOf(v: string | null): number | null { if (!v) return null; if (v in WIND) return WIND[v]; const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(4, Math.max(0.2, n)) : null; }
const point = (s: string): { lat: number; lon: number } | null => { const v = s.split(',').map((t) => (t.trim() ? Number(t) : NaN)); return v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Math.abs(v[0]) < 85 && Math.abs(v[1]) <= 180 ? { lat: v[0], lon: v[1] } : null; };
const WEATHER = new Set(['clear', 'after', 'cloudy', 'rain', 'snow', 'fog', 'lying', 'lying-cloudy']), SEASON = new Set(['actual', 'spring', 'summer', 'autumn', 'winter']);
/** A time zone the browser knows, or null. */
const zone = (v: string | null): string | null => { if (!v) return null; try { return new Intl.DateTimeFormat('en-US', { timeZone: v }).resolvedOptions().timeZone && v; } catch { return null; } };
/** The side of a square unless the address says: a phone or a tablet holds a quarter of the ground a computer does. */
export const SIDE = 500, SIDE_LITE = 250;
export function readStart(query: string, side = SIDE): Start {
  const q = new URLSearchParams(query), at = (q.get('at') ?? '').split(',').map((v) => (v.trim() ? Number(v) : NaN)), ok = at.length >= 2 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Math.abs(at[0]) < 85 && Math.abs(at[1]) <= 180;
  const ride = q.get('ride') === 'giant-dipper' && q.get('basemap') !== 'matrix' && !(ok && Math.hypot(at[0] - DIPPER.lat, at[1] - DIPPER.lon) < 0.002) ? DIPPER : null;      // (an address that already stands there keeps its place)
  const size = Number(q.get('size') || side), hour = Number(q.get('hour') || NaN), pick = (v: string | null, of: Set<string>) => (v && of.has(v) ? v : null);
  const matrix = q.get('basemap') === 'matrix', future = q.get('basemap') === 'futuristic', asked = pick(q.get('weather'), WEATHER);
  const day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(q.get('date') ?? ''), date = day && !Number.isNaN(Date.parse(day[0])) ? [+day[1], +day[2], +day[3]] as [number, number, number] : null;
  const night = matrix || future, tz = zone(q.get('tz')), actual = pick(q.get('actual'), WEATHER), season = pick(q.get('season'), SEASON), ofDay = date && ok ? seasonAt(Date.UTC(date[0], date[1] - 1, date[2]), at[0]) : null;   // (the nights of these two have the season in one word; every other street goes by the day itself)
  // a line is down only on an ordinary street, and only where the address says where one stands; it comes with a wind unless the address names another
  const there = point(q.get('there') ?? ''), line = (q.get('line') ?? '').split(';').map(point), incident: Incident | null = ok && !matrix && q.get('incident') === 'downed-line' ? { kind: 'downed-line', at: there ?? { lat: at[0], lon: at[1] }, line: line.length >= 2 && line[0] && line[1] ? [line[0], line[1]] : null } : null;
  return {
    wind: matrix ? null : windOf(q.get('wind')) ?? (incident ? WIND.windy : null), incident,
    matrix, ...(future ? { future } : {}), ...(date ? { date } : {}), ...(q.get('ride') === 'giant-dipper' && !matrix ? { ride: 'giant-dipper' as const } : {}), at: ride ? { ...ride } : ok ? { lat: at[0], lon: at[1] } : null, name: (q.get('name') ?? '').trim().slice(0, 60), size: Number.isFinite(size) ? Math.min(1000, Math.max(100, Math.round(size / 50) * 50)) : side,
    hour: night ? 22 : Number.isFinite(hour) ? Math.round((((hour % 24) + 24) % 24) * 20) / 20 : null, ...(!night && q.get('hour') === 'now' ? { live: true } : {}), ...(!night && tz ? { tz } : {}), ...(!night && actual ? { actual } : {}), weather: matrix || (future && asked !== 'rain' && asked !== 'snow') ? 'after' : asked, season: night ? (season === 'actual' ? null : season) ?? ofDay : season ?? (ok && (date || q.get('hour') === 'now') ? 'actual' : null),
  };
}
/**
 * An incident as a town reads it (raw.incident): where it is in the metres of a square whose middle is at [lat, lon] (x east, z south), and the way its line
 * runs. Null when it lies outside that square, so that a square one walks on into has it only while it is in sight.
 */
export function incidentIn(inc: Incident | null, lat: number, lon: number, size: number): { kind: string; at: [number, number]; along: [number, number] | null } | null {
  if (!inc) return null; const f = makeFrame(lat, lon, 1), xz = (p: { lat: number; lon: number }): [number, number] => [toX(f, p.lon), -toN(f, p.lat)];
  const at = xz(inc.at); if (Math.max(Math.abs(at[0]), Math.abs(at[1])) > size / 2 - 8) return null;
  let along: [number, number] | null = null; if (inc.line) { const a = xz(inc.line[0]), b = xz(inc.line[1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 0.5) along = [(b[0] - a[0]) / l || 0, (b[1] - a[1]) / l || 0]; }
  return { kind: inc.kind, at: [Math.round(at[0] * 100) / 100 || 0, Math.round(at[1] * 100) / 100 || 0], along };
}
/** A thumb dx, dy pixels from the middle of a stick of the given radius, as -1 to 1 to the right and ahead. The middle is still, so that a resting thumb goes nowhere. */
export function stickAt(dx: number, dy: number, radius: number): { x: number; y: number } {
  const far = Math.hypot(dx, dy) / radius; if (!(far > 0.16)) return { x: 0, y: 0 }; const k = 1 / (radius * Math.max(1, far)); return { x: dx * k, y: -dy * k || 0 };
}
/** Metres left to the edge of a square of the given half side. */
export const leftIn = (x: number, z: number, half: number) => half - Math.max(Math.abs(x), Math.abs(z));
/** Metres to the edge in the direction one is going; standing still, to the nearest one. */
export function runway(x: number, z: number, [vx, vz]: readonly number[], half: number): number {
  const v = Math.hypot(vx, vz); if (v < 0.5) return leftIn(x, z, half);
  const to = (p: number, d: number) => (d > 1e-6 ? (half - p) / d : d < -1e-6 ? (-half - p) / d : Infinity); return Math.max(0, Math.min(to(x, vx / v), to(z, vz / v)));
}
/**
 * Where the middle of the next square should be, or null while there is time. `takes` is how many seconds a square needs to be fetched and built: it is
 * begun early enough to be ready well before the edge, whatever speed the motorcycle may pick up meanwhile (the space car is faster still), and lies ahead, in the direction one is going.
 */
export function nextTown(x: number, z: number, going: readonly number[], half: number, takes = 9, riding = false): [number, number] | null {
  const v = Math.hypot(going[0], going[1]), far = Math.min(half * 1.15, Math.max(Math.min(80, half * 0.4), takes * (riding ? Math.min(Math.max(20, v), v + 8) : 10) * 1.25 + 25));
  if (runway(x, z, going, half) > (v < 0.5 ? Math.min(80, half * 0.4) : far)) return null;
  const lead = v < 0.5 ? 0 : half * (riding ? 0.45 : 0.25); return [x + (lead && (going[0] / v) * lead), z + (lead && (going[1] / v) * lead)];
}
/** Whether a square that is ready is worth going into from here: it must reach well past one, or at least be there when this one ends. */
export function fits(x: number, z: number, nextX: number, nextZ: number, half: number): boolean {
  const next = leftIn(nextX, nextZ, half); return next >= Math.min(40, half * 0.2) || (next > leftIn(x, z, half) && next > 2);
}
/** How fast the motorcycle may go while the streets ahead are still being built: it eases off towards the edge rather than stopping at it. */
export const easeOff = (runway: number) => (runway > 100 ? Infinity : 7 + Math.max(0, runway - 35) * 0.22);
/** The map's weather in the words the street knows. */
export function streetWeather(w: { wx?: string; cloud?: number; precipMmH?: number; snowDepthM?: number } | null | undefined): string {
  if (!w) return 'clear'; if (w.wx === 'snow' || w.wx === 'sleet') return 'snow'; if (w.wx === 'rain' || w.wx === 'thunder' || (w.precipMmH ?? 0) > 0.2) return 'rain';
  if (w.wx === 'fog') return 'fog'; const cloudy = w.wx === 'cloudy' || (w.cloud ?? 0) >= 0.7; if ((w.snowDepthM ?? 0) >= 0.02) return cloudy ? 'lying-cloudy' : 'lying'; return cloudy ? 'cloudy' : 'clear';
}
/** What is looked at in the map's light panel, as the street's season and weather: a season is shown in clear weather and without snow, as on the map; snow is the winter's. */
export function previewed(preview: string | null, actual: string): { season: string; weather: string } {
  if (preview === 'snow') return { season: 'winter', weather: 'snow' }; if (preview === 'rain' || preview === 'fog') return { season: 'actual', weather: preview };
  return preview ? { season: preview, weather: 'clear' } : { season: 'actual', weather: actual };
}
/** The season at a date and a latitude; the tropics are always in summer leaf. */
export function seasonAt(t: number, lat: number): string {
  if (Math.abs(lat) < 23.5) return 'summer'; const m = (new Date(t).getUTCMonth() + (lat < 0 ? 6 : 0)) % 12; return m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
}
