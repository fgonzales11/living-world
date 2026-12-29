/** Which public transport agencies with live vehicles run at a place: their boxes only, so that a page can ask without the routes. */
import table from './_transit-where.json' with { type: 'json' };

/** South, west, north, east of an agency's stops. */
const BOXES = table as unknown as Record<string, [number, number, number, number]>;
/** The ids of the agencies whose box meets a square of `halfKm` to each side. */
export function agenciesAt(lat: number, lon: number, halfKm: number): string[] {
  const a = halfKm / 111.2, o = a / Math.cos((lat * Math.PI) / 180);
  return Object.keys(BOXES).filter((id) => { const [s, w, n, e] = BOXES[id]; return lat + a >= s && lat - a <= n && lon + o >= w && lon - o <= e; });
}
export const hasTransit = (lat: number, lon: number, halfKm: number): boolean => agenciesAt(lat, lon, halfKm).length > 0;
