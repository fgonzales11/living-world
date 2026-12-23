/** The parts of entering a street that are only arithmetic: what the address asks for, and when the walk needs the next square. */
export interface Start { at: { lat: number; lon: number } | null; name: string; size: number; hour: number | null; weather: string | null; season: string | null; /** the look the map had: only Matrix has streets of its own */ matrix: boolean }
const WEATHER = new Set(['clear', 'after', 'cloudy', 'rain', 'snow']), SEASON = new Set(['spring', 'summer', 'autumn', 'winter']);
/** The side of a square unless the address says: a phone or a tablet holds a quarter of the ground a computer does. */
export const SIDE = 500, SIDE_LITE = 250;
export function readStart(query: string, side = SIDE): Start {
  const q = new URLSearchParams(query), at = (q.get('at') ?? '').split(',').map((v) => (v.trim() ? Number(v) : NaN)), ok = at.length >= 2 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Math.abs(at[0]) < 85 && Math.abs(at[1]) <= 180;
  const size = Number(q.get('size') || side), hour = Number(q.get('hour') ?? NaN), pick = (v: string | null, of: Set<string>) => (v && of.has(v) ? v : null);
  const matrix = q.get('basemap') === 'matrix';
  return {
    matrix, at: ok ? { lat: at[0], lon: at[1] } : null, name: (q.get('name') ?? '').trim().slice(0, 60), size: Number.isFinite(size) ? Math.min(1000, Math.max(100, Math.round(size / 50) * 50)) : side,
    hour: matrix ? 22 : q.get('hour') && Number.isFinite(hour) ? Math.round((((hour % 24) + 24) % 24) * 4) / 4 : null, weather: matrix ? 'after' : pick(q.get('weather'), WEATHER), season: pick(q.get('season'), SEASON),
  };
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
 * begun early enough to be ready well before the edge, whatever speed the motorcycle may pick up meanwhile, and lies ahead, in the direction one is going.
 */
export function nextTown(x: number, z: number, going: readonly number[], half: number, takes = 9, riding = false): [number, number] | null {
  const v = Math.hypot(going[0], going[1]), far = Math.min(half * 1.15, Math.max(Math.min(80, half * 0.4), takes * (riding ? Math.min(20, v + 8) : 10) * 1.25 + 25));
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
export function streetWeather(w: { wx?: string; cloud?: number; precipMmH?: number } | null | undefined): string {
  if (!w) return 'clear'; if (w.wx === 'snow' || w.wx === 'sleet') return 'snow'; if (w.wx === 'rain' || w.wx === 'thunder' || (w.precipMmH ?? 0) > 0.2) return 'rain';
  return w.wx === 'cloudy' || w.wx === 'fog' || (w.cloud ?? 0) >= 0.7 ? 'cloudy' : 'clear';
}
/** The season at a date and a latitude; the tropics are always in summer leaf. */
export function seasonAt(t: number, lat: number): string {
  if (Math.abs(lat) < 23.5) return 'summer'; const m = (new Date(t).getUTCMonth() + (lat < 0 ? 6 : 0)) % 12; return m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
}
