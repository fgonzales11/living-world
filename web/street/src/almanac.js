// Where the sun and the moon stand, and how far the year has come in leaf and grass: for a place and a moment. Arithmetic only (no three.js, no DOM). The map and the
// street view both go by it, so that one enters a street in the light and the season one saw from above (web/src/engine/sky.ts; atmosphere.js).
const R = Math.PI / 180;
export const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Low-precision solar/lunar ephemeris (better than 0.1° sun, ~0.5° moon), in degrees: altitude, and azimuth clockwise from north. */
export function sunMoon(ms, lat, lon) {
  const d = ms / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const lst = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R, hz = (ra, dec) => { const H = lst - ra, f = lat * R, alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)), az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H)); return { alt: alt / R, az: ((az / R) % 360 + 360) % 360 }; };
  const eq = (lam, b) => [Math.atan2(Math.sin(lam) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(lam)), Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(lam))];
  const ml = 218.316 + 13.176396 * d, mm = (134.963 + 13.064993 * d) * R, mf = (93.272 + 13.22935 * d) * R, ll = (ml + 6.289 * Math.sin(mm)) * R, mb = 5.128 * Math.sin(mf) * R; let ph = ((ll - L) / (2 * Math.PI)) % 1; if (ph < 0) ph += 1;
  return { sun: hz(...eq(L, 0)), moon: hz(...eq(ll, mb)), phase: ph, illum: (1 - Math.cos(ph * 2 * Math.PI)) / 2 };
}
/** The way to something in the sky, as [east, up, south]. */
export const towards = (alt, az) => [Math.cos(alt * R) * Math.sin(az * R), Math.sin(alt * R), -Math.cos(alt * R) * Math.cos(az * R)];
/** The sun is never drawn lower than this, in degrees, so that shadows stay long but readable. */
export const LOWEST = 3.2;
/** How far the city's lights are on, 0 to 1, by the sun's altitude: they come on through sunset, earlier under heavy cloud (gloom). */
export const lampsAt = (alt, gloom = false) => ramp(3.5, -3.5, alt + (gloom ? -2.5 : 0));

/** Leaf, autumn colour, blossom and growing grass, each 0 to 1, by the day of the year: a temperate city (tuned on Boston: leaf-out late April, peak colour about 20 October, bare by late
 *  November), half a year later south of the equator; the tropics are green all year. */
export function phenology(ms, lat = 42) {
  if (Math.abs(lat) < 23.5) return { leaf: 1, autumn: 0, spring: 0, grass: 1 };
  const d = new Date(ms), day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5, doy = (lat < 0 ? (day + 182) % 365 : day) + 1;
  return { leaf: Math.max(0, Math.min(ramp(108, 140, doy), 1 - ramp(298, 332, doy))), autumn: ramp(262, 292, doy), spring: ramp(104, 118, doy) * (1 - ramp(125, 148, doy)), grass: Math.min(ramp(88, 122, doy), 1 - ramp(305, 345, doy) * 0.85) };
}
/** What the map shows when a season is chosen to look at, whatever the day; 'snow' is the winter. */
export const CHOSEN = { spring: { leaf: 0.7, autumn: 0, spring: 1, grass: 0.9 }, summer: { leaf: 1, autumn: 0, spring: 0, grass: 1 }, autumn: { leaf: 0.95, autumn: 1, spring: 0, grass: 0.8 }, snow: { leaf: 0, autumn: 1, spring: 0, grass: 0.2 } };
/** The one of the four seasons that a state of the year is most like. */
export const seasonOf = p => (p.spring > 0.5 ? 'spring' : p.leaf < 0.5 ? 'winter' : p.autumn > 0.5 ? 'autumn' : 'summer');

const clocks = new Map();
function clockIn(tz) { if (!clocks.has(tz)) clocks.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return clocks.get(tz); }
/** How far a place's clocks are ahead of UTC at a moment, in ms; without a time zone, where the sun would have them. */
function ahead(ms, tz, lon) { if (!tz) return Math.round(lon / 15) * 3600e3; const p = Object.fromEntries(clockIn(tz).formatToParts(ms).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; }
/** The day, [year, month, day], and the hour (0 to 24) on a place's clocks. place: { tz, lon }. */
export function clockAt(ms, { tz = null, lon = 0 } = {}) { const d = new Date(ms + ahead(ms, tz, lon)); return { date: [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()], hour: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 }; }
/** The moment at which a place's clocks show an hour of a day. */
export function momentOf([y, m, d], hour, { tz = null, lon = 0 } = {}) { const wall = Date.UTC(y, m - 1, d) + hour * 3600e3; return wall - ahead(wall - ahead(wall, tz, lon), tz, lon); }

// The street's own colours of the day are set by the clock of a day in spring (atmosphere.js, DAY_KEYS). Which of its hours has the light the sun gives at an altitude: [degrees, hour].
const SETTING = [[-9, 19.8], [-5, 19.3], [-1.5, 18.9], [4, 17.9], [10, 16.6], [30, 14.5]], RISING = [[-9, 4.5], [-5, 5], [-1.5, 5.5], [8, 7.5], [30, 10.5]];
function lightHour(alt, rising) { const k = rising ? RISING : SETTING; if (alt < k[0][0]) return 0; if (alt >= 30) return 12; let i = 1; while (k[i][0] < alt) i++; const [a, h] = k[i - 1], [b, j] = k[i]; return h + (j - h) * (alt - a) / (b - a); }
/**
 * The sky over a place at an hour of a day. place: { lat, lon, date: [y, m, d], tz }.
 * { alt, az: the sun's; light: the hour of DAY_KEYS with this light; phase: 'night' | 'morning' | 'day' | 'evening'; dusk: how much of the low sun's colour is in the sky, 0 to 1;
 *   lamps; direction: to what gives the light, the sun or by night the moon; sun: the way to the sun itself; moon: how bright it shines, 0 to 1; moonUp }
 */
export function skyAt(hour, place) {
  const { sun, moon, illum } = sunMoon(momentOf(place.date, hour, place), place.lat, place.lon), rising = sun.az < 180, night = sun.alt < -5, moonUp = moon.alt > 4;
  return { alt: sun.alt, az: sun.az, light: lightHour(sun.alt, rising), phase: night ? 'night' : sun.alt < 12 ? (rising ? 'morning' : 'evening') : 'day', dusk: night ? 0 : ramp(12, 4, sun.alt), lamps: lampsAt(sun.alt), gloomy: lampsAt(sun.alt, true),
    direction: !night ? towards(Math.max(sun.alt, LOWEST), sun.az) : moonUp ? towards(Math.max(moon.alt, 12), moon.az) : null, sun: towards(sun.alt, sun.az), moon: ramp(-2, 12, moon.alt) * illum, moonUp };
}
/** Whether the lights of the street are on: by the sun, where the place and the day are known, else in the evening. (By night they always are.) */
export const lampsOn = conditions => conditions?.lamps ?? conditions?.time === 'evening';
