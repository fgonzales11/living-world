/** The air and the ground: how clean the air is now (Open-Meteo, from Copernicus' model) and the month's earthquakes (USGS). */
import type { CityEvent, Entity } from '../../../../shared/model.ts';
import { readings } from '../../adapters/env/_readings.ts';
import { distM } from '../../core/plain.ts';
import { Failed, Kept, within, type Area } from '../area.ts';
import type { Feed } from './kinds.ts';

export const AIR = 'air-quality', QUAKES = 'usgs-quakes';
/** The words the U.S. index uses for its steps. */
export const airWord = (i: number) => (i <= 50 ? 'Good' : i <= 100 ? 'Moderate' : i <= 150 ? 'Unhealthy for sensitive groups' : i <= 200 ? 'Unhealthy' : i <= 300 ? 'Very unhealthy' : 'Hazardous');
export function airNow(d: any, area: Area, now: number): Entity {
  const c = d?.current, i = c?.us_aqi; if (typeof i !== 'number') throw new Failed(502, 'Open-Meteo sent something unexpected');
  return { id: AIR + ':here', kind: 'sensor', source: AIR, basis: 'estimated', label: `Air quality: ${airWord(i).toLowerCase()}`, lat: area.lat, lon: area.lon, t: typeof c.time === 'number' ? c.time * 1000 : now, props: { readings: readings([['Air quality index', i, ''], ['Fine particles', c.pm2_5, 'µg/m³'], ['Ozone', c.ozone, 'µg/m³'], ['Nitrogen dioxide', c.nitrogen_dioxide, 'µg/m³']]), note: 'From a model of the whole region, not a sensor at this spot', url: 'https://open-meteo.com/en/docs/air-quality-api' } };
}
/** Those on the map, and in words the strongest within a hundred kilometres. */
export function quakes(d: any, area: Area, now: number): { events: CityEvent[]; text: string } {
  if (!Array.isArray(d?.features)) throw new Failed(502, 'The Geological Survey sent something unexpected');
  const events: CityEvent[] = []; let big: { mag: number; place: string } | undefined, n = 0;
  for (const f of d.features) {
    const p = f?.properties, c = f?.geometry?.coordinates; if (p?.type !== 'earthquake' || typeof p.mag !== 'number' || !Array.isArray(c)) continue;
    const [lon, lat, depth] = c, t = p.time as number; n++; if (!big || p.mag > big.mag) big = { mag: p.mag, place: String(p.place ?? '') };
    if (!within(area, lat, lon, 0)) continue;
    events.push({ id: `${QUAKES}:${f.id}`, kind: 'earthquake', source: QUAKES, title: `Magnitude ${p.mag.toFixed(1)} earthquake`, detail: `${Math.round(depth)} km down.${p.felt ? ` ${p.felt} people reported feeling it.` : ''}`, place: p.place ?? undefined, lat, lon, t, start: t, severity: now - t < 864e5 && p.mag >= 3.5 ? 2 : p.mag >= 2.5 ? 1 : 0, basis: 'observed', url: p.url, props: { magnitude: p.mag, distance: `${Math.round(distM(lat, lon, area.lat, area.lon) / 1000)} km from the middle of the map` } });
  }
  return { events, text: big ? `${n} earthquake${n === 1 ? '' : 's'} within 100 km in 30 days, the strongest ${big.mag.toFixed(1)} (${big.place})` : 'No earthquakes within 100 km in 30 days' };
}
const aq = new Kept<any>(30 * 60e3, 3 * 3600e3), eq = new Kept<any>(5 * 60e3, 2 * 3600e3);
export const ground: Feed = async (area, _env, get) => {
  const now = Date.now(), at = `${area.lat},${area.lon}`, since = new Date(now - 30 * 864e5).toISOString().slice(0, 10);
  const [a, q] = await Promise.allSettled([
    aq.of(at, () => get(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${area.lat}&longitude=${area.lon}&timeformat=unixtime&current=us_aqi,pm2_5,ozone,nitrogen_dioxide`)).then((d) => airNow(d, area, now)),
    eq.of(at, () => get(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${area.lat}&longitude=${area.lon}&maxradiuskm=100&starttime=${since}&minmagnitude=1&orderby=magnitude&limit=300`, {}, 15e3)).then((d) => quakes(d, area, now)),
  ]);
  if (a.status === 'rejected' && q.status === 'rejected') throw a.reason;
  return { now, entities: a.status === 'fulfilled' ? [a.value] : [], events: q.status === 'fulfilled' ? q.value.events : [], text: [a.status === 'fulfilled' ? a.value.label : '', q.status === 'fulfilled' ? q.value.text : ''].filter(Boolean).join('. '), silent: [...(a.status === 'rejected' ? [AIR] : []), ...(q.status === 'rejected' ? [QUAKES] : [])] };
};
