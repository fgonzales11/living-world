// What typical traffic (flow.js) means for the lanes of one town that is walked: how many vehicles each has on a metre of it, how fast they go against an empty road,
// what they are, and what colour the city's taxis have. Arithmetic only (no three.js, no DOM): traffic.js drives by it.
import { placeFor, flowAt, roadAt, hireAt, onDay } from './flow.js';
import { KINDS, kindFor } from './vehicle-kinds.js';

/** On foot one sees but a few blocks: with the counted number of vehicles most of them would stand empty most of the time. So many times as many are about. */
const LIVELY = 1.6;
const MIDDLE = { winter: 1, spring: 4, summer: 7, autumn: 10 };
/** Taxis as they are painted, where a city or a country has them so; elsewhere they are any car's colour. */
export const CABS = { 'New York': '#e2b21c', Chicago: '#e2b21c', Singapore: '#2f62a8', 'Hong Kong': '#b9302f', Barcelona: '#1c1e21', 'Rio de Janeiro': '#e2b21c', 'Buenos Aires': '#1c1e21', US: '#e2b21c', CA: '#e2b21c', TR: '#e2b21c', CO: '#e2b21c', EC: '#e2b21c', DE: '#e9e1c8', GB: '#17181a', IT: '#f1f2f2', ES: '#f1f2f2', JP: '#17181a', KR: '#c3c7ca' };

/** The day to go by: the one given ([year, month, day]), moved to the middle of a season someone has chosen that is not the day's own. */
export function dayFor(date, season, lat) {
  let [y, m, d] = date; if (season && MIDDLE[season] && Math.abs(lat) >= 23.5) { const of = MIDDLE[season], month = lat < 0 ? (of + 5) % 12 + 1 : of, off = Math.abs(m - month); if (Math.min(off, 12 - off) > 1) { const dow = onDay(y, m, d, 0).dow; m = month; d = 10; while (onDay(y, m, d, 0).dow !== dow) d++; } }   // (the same day of the week, in the month before, of or after: within one of its middle month a date is the season's own)
  return [y, m, d];
}
/** The date it is now where the sun says so: near enough to choose a day of the week by, for whoever was not told one. */
export const dateNear = (lon, now = Date.now()) => { const t = new Date(now + lon / 15 * 3600e3); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };

/**
 * about: { center: [lat, lon], country, roads: the scene's, conditions: { hour, weather, season, date } }; null where the hour or the place is not known (then traffic.js keeps its fixed number of cars).
 * Returned: { flow, load(lane): vehicles on a metre of it, pace(lane): how fast against an empty road (0..1), top(lane): the most anyone drives there, m/s, kind(r, lane), paint(kind) }.
 */
export function townFlow({ center, country, roads = [], conditions = {} }) {
  if (!center || conditions.hour == null) return null; const [lat, lon] = center, place = placeFor({ lat, lon, country });
  const [y, m, d] = dayFor(conditions.date || dateNear(lon), conditions.year ? null : conditions.season, lat), when = onDay(y, m, d, conditions.hour % 24), flow = flowAt(place, when, conditions.weather), c = place.center;
  const ox = (lon - c.lon) * 111.32 * Math.cos(lat * Math.PI / 180), oz = -(lat - c.lat) * 111.32, away = Math.hypot(ox, oz), cache = new Map();   // (from the middle of the city to here: kilometres east and south)
  const of = l => { const r = roads[l.source], a = l.track.pts[0], b = l.track.pts.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, way = away < 0.5 ? 0 : -((b[0] - a[0]) * ox + (b[1] - a[1]) * oz) / L / away, tide = Math.round(way * 4) / 4;
    const road = r?.kind === 'arterial' ? (r.sidewalk ? 'arterial' : 'highway') : 'street', small = r?.kind === 'lane' || r?.kind === 'alley' ? 0.45 : 1, key = road + tide; if (!cache.has(key)) cache.set(key, roadAt(flow, road, away, tide)); return { road, small, at: cache.get(key) }; };
  const hired = hireAt(flow, away).marked, cab = CABS[place.city] ?? CABS[place.country] ?? null, cars = Object.keys(KINDS).filter(k => KINDS[k].share && !KINDS[k].sign && k !== 'bus' && k !== 'van'), all = cars.reduce((s, k) => s + KINDS[k].share, 0);
  return { flow, when, place,
    load: l => { const o = of(l); return o.at.density * o.small * LIVELY; }, pace: l => { const o = of(l); return Math.max(0.3, o.at.speed / o.at.free); }, top: l => (of(l).road === 'highway' ? 17 : 12.5),
    /** What kind of vehicle comes along a lane, for a number in [0, 1): buses keep to the bigger roads; the van stands for all that carries goods, and for the few vans among private cars. */
    kind(r, l) { const { road, small } = of(l), bus = small < 1 ? 0 : flow.buses * (road === 'street' ? 0.5 : 1), van = flow.trucks + 0.05, taxi = road === 'highway' ? hired * 0.5 : hired; if ((r -= bus) < 0) return 'bus'; if ((r -= van) < 0) return 'van'; if (r < taxi) return !cab ? 'sedan' : r < taxi * 0.6 ? 'taxi' : 'taxi99'; r = (r - taxi) / Math.max(1e-6, 1 - bus - van - taxi) * all; for (const k of cars) if ((r -= KINDS[k].share) < 0) return k; return kindFor(0); },
    paint: kind => (KINDS[kind]?.sign ? cab : null) };
}
