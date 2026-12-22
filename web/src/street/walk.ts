/** The parts of entering a street that are only arithmetic: what the address asks for, and when the walk needs the next square. */
export interface Start { at: { lat: number; lon: number } | null; name: string; size: number; hour: number | null; weather: string | null; season: string | null; /** the look the map had: only Matrix has streets of its own */ matrix: boolean }
const WEATHER = new Set(['clear', 'after', 'cloudy', 'rain', 'snow']), SEASON = new Set(['spring', 'summer', 'autumn', 'winter']);
export function readStart(query: string): Start {
  const q = new URLSearchParams(query), at = (q.get('at') ?? '').split(',').map((v) => (v.trim() ? Number(v) : NaN)), ok = at.length >= 2 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Math.abs(at[0]) < 85 && Math.abs(at[1]) <= 180;
  const size = Number(q.get('size') || 500), hour = Number(q.get('hour') ?? NaN), pick = (v: string | null, of: Set<string>) => (v && of.has(v) ? v : null);
  const matrix = q.get('basemap') === 'matrix';
  return {
    matrix, at: ok ? { lat: at[0], lon: at[1] } : null, name: (q.get('name') ?? '').trim().slice(0, 60), size: Number.isFinite(size) ? Math.min(1000, Math.max(100, Math.round(size / 50) * 50)) : 500,
    hour: matrix ? 22 : q.get('hour') && Number.isFinite(hour) ? Math.round((((hour % 24) + 24) % 24) * 4) / 4 : null, weather: matrix ? 'after' : pick(q.get('weather'), WEATHER), season: pick(q.get('season'), SEASON),
  };
}
/** Within 80 m of the edge the next square is fetched (130 m on the motorcycle, which gets there sooner); within 18 m one crosses into it. */
export function nextTown(x: number, z: number, half: number, riding = false): 'stay' | 'fetch' | 'cross' {
  const left = half - Math.max(Math.abs(x), Math.abs(z)); return left < Math.min(18, half * 0.12) ? 'cross' : left < (riding ? Math.min(130, half * 0.52) : Math.min(80, half * 0.4)) ? 'fetch' : 'stay';
}
/** The map's weather in the words the street knows. */
export function streetWeather(w: { wx?: string; cloud?: number; precipMmH?: number } | null | undefined): string {
  if (!w) return 'clear'; if (w.wx === 'snow' || w.wx === 'sleet') return 'snow'; if (w.wx === 'rain' || w.wx === 'thunder' || (w.precipMmH ?? 0) > 0.2) return 'rain';
  return w.wx === 'cloudy' || w.wx === 'fog' || (w.cloud ?? 0) >= 0.7 ? 'cloudy' : 'clear';
}
/** The season at a date and a latitude; the tropics are always in summer leaf. */
export function seasonAt(t: number, lat: number): string {
  if (Math.abs(lat) < 23.5) return 'summer'; const m = (new Date(t).getUTCMonth() + (lat < 0 ? 6 : 0)) % 12; return m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
}
