/**
 * Where the page with no bake behind it starts (web/vite.live.config.ts). The address says which place:
 *
 *   ?at=36.9741,-122.0308         a point: latitude, longitude
 *   ?at=36.9741,-122.0308,8       … and how far the map reaches from it, in kilometres (a multiple of 4; 12 when left out)
 *   &name=Santa Cruz              what to call it
 *
 * A place whose tiles the site keeps beside the page (tools/live_tiles.ts, listed in tiles/index.json) is drawn from those,
 * and a point within 5 km of one opens that place's map, looking at the point. Any other place is read from Overture's
 * archives (source.ts says where).
 *
 * The city's facts, which a baked city reads from cities/<id>/city.json, are put together here and left in a global for
 * shared/city.ts; then the workers are started and the page proper is loaded.
 */
import { boardwalkIn } from '../../street/src/boardwalk/clearing.js';
import type { Packed } from './hung.ts';
import { nearCalifornia, VIDEO } from '../../../shared/cameras.ts';
import { install } from './live.ts';
import { guideFor, SIGN } from './guide.ts';
import { CREDITS, NAMED } from './more-sources.ts';

const q = new URLSearchParams(location.search), at = (q.get('at') ?? '').split(',').map(Number);
/** Where the page opens when the address names no place, and how: Santa Cruz, looking down over the town to the wharf and Monterey Bay. */
const START = { lat: 36.9741, lon: -122.0308, name: 'Santa Cruz', view: { open: { x: 0, z: 900, dist: 3000, az: 180, tilt: 24 }, openPhone: { x: 0, z: 900, dist: 4000, az: 180, tilt: 27 } } };
const ok = at.length >= 2 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Math.abs(at[0]) <= 85 && Math.abs(at[1]) <= 180;
const askLat = ok ? at[0] : START.lat, askLon = ok ? at[1] : START.lon;
const askHalf = Math.min(16, Math.max(4, Math.round((Number.isFinite(at[2]) && at[2] > 0 ? at[2] : 12) / 4) * 4));
export interface Kept { slug: string; name: string; where: string; lat: number; lon: number; half: number }
const tilesAt = new URL('tiles/', document.baseURI).href;
const kept: Kept[] = await fetch(tilesAt + 'index.json').then((r) => (r.ok ? r.json() : null)).then((d) => (Array.isArray(d?.places) ? d.places : [])).catch(() => []);
const east = (p: Kept) => (askLon - p.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180), north = (p: Kept) => (askLat - p.lat) * 111320;
const home = kept.filter((p) => p.half >= askHalf && Math.abs(east(p)) < 5000 && Math.abs(north(p)) < 5000).sort((a, b) => Math.hypot(east(a), north(a)) - Math.hypot(east(b), north(b)))[0];
const lat = home ? home.lat : askLat, lon = home ? home.lon : askLon, half = home ? home.half : askHalf;
/** Where the asked-for point is on the map, in the engine's metres: nowhere but the middle unless the map is a kept place's. */
const spot = home && Math.hypot(east(home), north(home)) > 150 ? { x: Math.round(east(home)), z: -Math.round(north(home)) } : { x: 0, z: 0 };
const name = (q.get('name') ?? (ok ? '' : START.name)).trim().slice(0, 60) || (home && !spot.x && !spot.z ? home.name : '') || `${Math.abs(lat).toFixed(3)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(3)}°${lon < 0 ? 'W' : 'E'}`;

const boot = document.querySelector('.boot') as HTMLElement | null, say = (s: string) => { const p = boot?.querySelector('p'); if (p) p.textContent = s; };
const title = /°/.test(name) ? 'Living Places' : `Living ${name}`;
document.title = title; { const h1 = boot?.querySelector('h1'); if (h1) h1.textContent = title; document.getElementById('city')?.setAttribute('aria-label', 'Three-dimensional map of ' + name); }

/** The time zone the place keeps and the weather over it now, from Open-Meteo; by longitude and clear when that cannot be had. */
async function sky(): Promise<{ tz: string; env: unknown[] }> {
  const fallback = { tz: `Etc/GMT${lon >= 0 ? '-' : '+'}${Math.min(12, Math.abs(Math.round(lon / 15)))}`.replace(/[-+]0$/, ''), env: [] as unknown[] };
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=auto&wind_speed_unit=ms&current=temperature_2m,apparent_temperature,dew_point_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,visibility,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,rain,snowfall,snow_depth,weather_code,is_day`, { signal: AbortSignal.timeout(6000) });
    const d = await r.json(), c = d?.current; if (!d?.timezone) return fallback;
    try { new Intl.DateTimeFormat('en', { timeZone: d.timezone }); } catch { return fallback; }
    if (!c) return { tz: d.timezone, env: [] };
    // as server/src/adapters/env/weather.ts reads the same answer
    const code = c.weather_code ?? 0, cloud = (c.cloud_cover ?? 0) / 100, per = 3600 / (c.interval || 900);
    const warm = (c.temperature_2m ?? 0) > 5;   // the model names snow for its own grid height; at 10 degrees on the ground it is rain
    const wx = code >= 95 ? 'thunder' : !warm && [56, 57, 66, 67].includes(code) ? 'sleet' : !warm && ((code >= 71 && code <= 77) || code === 85 || code === 86) ? 'snow' : (code >= 51 && code <= 77) || (code >= 80 && code <= 86) ? 'rain' : code === 45 || code === 48 ? 'fog' : code >= 3 || cloud >= 0.6 ? 'cloudy' : 'clear';
    const WORDS: Record<string, string> = { clear: 'Clear', cloudy: 'Cloudy', fog: 'Fog', rain: 'Rain', snow: 'Snow', sleet: 'Sleet', thunder: 'Thunderstorm' };
    const out: Record<string, unknown> = {
      tempC: c.temperature_2m, feelsC: c.apparent_temperature, dewC: c.dew_point_2m, humidity: c.relative_humidity_2m, windMps: c.wind_speed_10m, windDir: c.wind_direction_10m, gustMps: c.wind_gusts_10m, pressureHpa: c.pressure_msl, visibilityM: c.visibility,
      cloud, cloudLow: (c.cloud_cover_low ?? 0) / 100, cloudMid: (c.cloud_cover_mid ?? 0) / 100, cloudHigh: (c.cloud_cover_high ?? 0) / 100,
      precipMmH: (c.precipitation ?? 0) * per, rainMmH: (c.rain ?? 0) * per, snowMmH: warm ? 0 : (c.snowfall ?? 0) * 10 * per, snowDepthM: c.snow_depth, text: WORDS[wx], isDay: c.is_day === 1, wx, sources: ['Open-Meteo current (model)'],
    };
    for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === null) delete out[k];
    return { tz: d.timezone, env: [{ key: 'weather', value: out, t: Date.now(), source: 'weather-now', basis: 'estimated' }] };
  } catch { return fallback; }
}

/** The landmarks of a place the site knows, as a tour and as names on the map (guide.ts). */
const guide = guideFor(lat, lon, half);
say('Finding ' + name);
// the map's sources can fail the page (a dropped connection, a release Overture no longer keeps): say so and stop
const hung = home ? await import('./hung.json').then((d) => (d.default as unknown as Record<string, Packed>)[home.slug] ?? { span: [], prop: [] }).catch(() => undefined) : undefined;
const [here, live] = await Promise.all([sky(), install({ lat, lon, half, tiles: home ? tilesAt + home.slug + '/' : undefined, whole: q.get('parts') === '0', hung, guide }, say)]).catch((e) => {
  const p = boot?.querySelector('p');
  if (home || !kept.length || !p) say('The map data for this place could not be reached, so there is nothing to draw. Reload to try again.');
  else {
    // the places this site keeps need nothing from Overture: offer them
    p.replaceChildren('The open map data for this place could not be reached. Reload to try again, or open a place kept here: ');
    kept.forEach((k, i) => { const a = document.createElement('a'); a.href = `?at=${k.lat},${k.lon}&name=${encodeURIComponent(k.name)}`; a.textContent = k.name; a.style.color = 'inherit'; p.append(i ? ', ' : '', a); });
  }
  throw e;
});
/** The credit for the aerial photographs goes between these once it is known whose they are (they print as nothing). */
const AERIAL = '', AERIAL_END = '\u200b';
const reach = half * 1000, mLat = 111320, mLon = 111320 * Math.cos((lat * Math.PI) / 180);
(globalThis as Record<string, unknown>).__LIVE_ENV__ = here.env;
// a built page reads __LIVE_CITY__ (Vite writes that name in place of __CITY__); the dev server defines __CITY__ itself as a global, before this runs
(globalThis as Record<string, unknown>).__CITY__ = (globalThis as Record<string, unknown>).__LIVE_CITY__ = {
  v: 1, id: 'live', name, title, region: name,
  description: `${name}, drawn in your browser from open map data as you look at it.`,
  tz: here.tz, center: { lat, lon }, media: nearCalifornia(lat, lon, half) ? [VIDEO] : [],
  bounds: { south: lat - reach / mLat, north: lat + reach / mLat, west: lon - reach / mLon, east: lon + reach / mLon },
  view: ok ? { open: { ...spot, dist: 3400, az: 20, tilt: 26 }, openPhone: { ...spot, dist: 4400, az: 20, tilt: 28 } } : START.view,
  places: [[name, { ...spot, dist: 3400, az: 20, tilt: 30 }], ...(guide?.views ?? []), ['From above', { x: 0, z: 0, dist: 9000, az: 0, tilt: 62 }], ['The whole map', { x: 0, z: 0, dist: reach * 1.3, az: 0, tilt: 50 }]],
  text: {
    layers: NAMED,
    buildingRest: 'Footprint and height: Overture Maps (OpenStreetMap, Microsoft and Esri building footprints). Height is estimated from the kind of building where none is recorded',
    form: 'Buildings, streets, water and land are Overture Maps data and the ground’s height is Mapterhorn’s, both built into this map in your browser while you look. In the United States the ground and low roofs are colored from U.S. Geological Survey aerial photographs. Walls, windows and trees are stylized.',
    credits: ['City form: ', ['Overture Maps Foundation', 'https://overturemaps.org/'], ' (with © ', ['OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'], ', Microsoft and Esri Community Maps footprints); elevation: ', ['Mapterhorn', 'https://mapterhorn.com/attribution'], '; aerial imagery, in the United States: ', ['U.S. Geological Survey, The National Map', 'https://www.usgs.gov/programs/national-geospatial-program/national-map'], ' (public domain). Weather: ', ['Open-Meteo', 'https://open-meteo.com/'], ' (CC BY 4.0). Place search: ', ['Open-Meteo', 'https://open-meteo.com/en/docs/geocoding-api'], ' (', ['GeoNames', 'https://www.geonames.org/'], ') and ', ['Photon', 'https://photon.komoot.io/'], ' (© OpenStreetMap contributors). ', ...CREDITS],
    standing: 'Proof of concept for an electric utility digital twin.',
  },
};
console.info('[live]', name, live.note);
await import('../main.ts');
void import('./feeds.ts').then((m) => m.mount({ lat, lon, half }, (globalThis as any).lb));
void import('./cams.ts').then((m) => m.mount({ lat, lon, half }, (globalThis as any).lb.live));
void import('./more.ts').then((m) => m.mount({ lat, lon, half }, (globalThis as any).lb));
void import('./goto.ts').then((m) => m.mount({ lat, lon, half, name }, kept));
void import('./imagery.ts').then((m) => m.mount({ lat, lon, half }, (from) => {
  // the credits name the photographs that this place turned out to have
  const c = (globalThis as any).__LIVE_CITY__.text.credits as (string | [string, string])[], i = c.indexOf(AERIAL), end = c.indexOf(AERIAL_END);
  if (i >= 0 && end > i) c.splice(i + 1, end - i - 1, '; aerial imagery: ', ...from.flatMap((p, k): (string | [string, string])[] => [k ? ', ' : '', p.credit, ` (${p.terms})`]));
}));
{ const s = guide?.tour.stops.find((q) => q.n === SIGN); if (s) void import('./sign.ts').then((m) => m.mount((globalThis as any).lb.e, s.x, s.z)); }
{ const at = boardwalkIn(lat, lon, reach); if (at) void import('./boardwalk.ts').then((m) => m.mount((globalThis as any).lb.e, at[0], at[1])); }
