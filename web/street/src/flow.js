// Typical traffic: how much of it there is, how fast it goes and what it is made of, for a place, a moment and the weather. Arithmetic only (no three.js, no DOM):
// the map (web/src) and the street view (traffic.js) both ask here, so that a road seen from above and stood beside carries the same. It is what is usual, from the
// tables of flow-data.js, not a measurement of this minute.
import { HOURS, REGIONS, COUNTRIES, CITIES, HOLIDAYS, LANES, WEATHER } from './flow-data.js';

export const ROADS = ['highway', 'arterial', 'street'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), KM = 111.32;
/** Countries by the first word or the whole of a time zone, for whoever knows only the clock of a place. */
const ZONES = [[/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Boise|Anchorage|Indiana|Kentucky|North_Dakota)|Pacific\/Honolulu|US\/)/, 'US'], [/^America\/(Toronto|Vancouver|Montreal|Edmonton|Winnipeg|Halifax|Regina|St_Johns)/, 'CA'], [/^America\/(Mexico_City|Tijuana|Monterrey|Cancun|Merida|Hermosillo)/, 'MX'], [/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Manaus)/, 'BR'], [/^America\/(Argentina|Buenos)/, 'AR'],
  ...Object.entries({ GB: 'Europe/London', IE: 'Europe/Dublin', FR: 'Europe/Paris', DE: 'Europe/Berlin', NL: 'Europe/Amsterdam', BE: 'Europe/Brussels', ES: 'Europe/Madrid', PT: 'Europe/Lisbon', IT: 'Europe/Rome', CH: 'Europe/Zurich', AT: 'Europe/Vienna', DK: 'Europe/Copenhagen', SE: 'Europe/Stockholm', NO: 'Europe/Oslo', FI: 'Europe/Helsinki', PL: 'Europe/Warsaw', CZ: 'Europe/Prague', HU: 'Europe/Budapest', GR: 'Europe/Athens', TR: 'Europe/Istanbul', RU: 'Europe/Moscow', JP: 'Asia/Tokyo', KR: 'Asia/Seoul', CN: 'Asia/Shanghai', HK: 'Asia/Hong_Kong', TW: 'Asia/Taipei', SG: 'Asia/Singapore', IN: 'Asia/Kolkata', TH: 'Asia/Bangkok', AE: 'Asia/Dubai', SA: 'Asia/Riyadh', IL: 'Asia/Jerusalem', EG: 'Africa/Cairo', ZA: 'Africa/Johannesburg', NG: 'Africa/Lagos', KE: 'Africa/Nairobi', NZ: 'Pacific/Auckland', PH: 'Asia/Manila', ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur', VN: 'Asia/Ho_Chi_Minh', PK: 'Asia/Karachi', BD: 'Asia/Dhaka', LK: 'Asia/Colombo', IR: 'Asia/Tehran', IQ: 'Asia/Baghdad', JO: 'Asia/Amman', LB: 'Asia/Beirut', QA: 'Asia/Qatar', KW: 'Asia/Kuwait', PE: 'America/Lima', CO: 'America/Bogota', CL: 'America/Santiago', EC: 'America/Guayaquil', VE: 'America/Caracas', UY: 'America/Montevideo', PA: 'America/Panama', CR: 'America/Costa_Rica', GT: 'America/Guatemala', CU: 'America/Havana', PR: 'America/Puerto_Rico', MA: 'Africa/Casablanca', DZ: 'Africa/Algiers', TN: 'Africa/Tunis', GH: 'Africa/Accra', ET: 'Africa/Addis_Ababa', UA: 'Europe/(Kyiv|Kiev)', RO: 'Europe/Bucharest', BG: 'Europe/Sofia', HR: 'Europe/Zagreb', RS: 'Europe/Belgrade', IS: 'Atlantic/Reykjavik' }).map(([c, z]) => [new RegExp('^' + z + '$'), c]), [/^Australia\//, 'AU']];
const regionFor = (c, tz, lat) => COUNTRIES[c]?.region ?? (/^(Europe|Atlantic|Africa)\//.test(tz || '') ? 'europe' : /^(America|US|Pacific)\//.test(tz || '') ? lat < 15 && REGIONS.latin ? 'latin' : 'america' : /^Asia\//.test(tz || '') && REGIONS.asia ? 'asia' : 'europe');

/** What there is to know of a place: { lat, lon, country, tz } (either of the last two will do). The rest is asked of what this returns. */
export function placeFor({ lat = 0, lon = 0, country = '', tz = '' } = {}) {
  const c = (country || ZONES.find(([z]) => z.test(tz))?.[1] || '').toUpperCase(), name = regionFor(c, tz, lat), region = REGIONS[name] ?? REGIONS.europe;
  let city = null, near = 1.6; for (const o of CITIES) { const d = Math.hypot((lat - o.lat) * KM, (lon - o.lon) * KM * Math.cos(lat * Math.PI / 180)) / o.r; if (d < near) { near = d; city = o; } }
  return { lat, lon, country: c, region: name, days: region.days, months: monthsOf(city, region, lat), seaside: city?.seaside ?? 0, off: COUNTRIES[c]?.off ?? [6, 0], hours: HOURS[COUNTRIES[c]?.hours ?? region.hours], jam: city?.jam ?? COUNTRIES[c]?.jam ?? 20, city: city?.name ?? null, center: city ? { lat: city.lat, lon: city.lon, r: city.r } : { lat, lon, r: 8 }, known: !!city,
    mix: { trucks: city?.trucks ?? region.trucks, buses: city?.buses ?? region.buses, taxis: city?.taxis ?? region.taxis, twowheel: city?.twowheel ?? region.twowheel } };
}
/** The months of a place: a city's own, else its region's, half a year on in the southern half of the world (those of the regions are the northern ones). */
function monthsOf(city, region, lat) { if (city?.months) return city.months; if (lat > -12 && lat < 12) return region.months.map(m => 1 + (m - 1) * 0.35); return lat < 0 && !region.south ? region.months.map((_, i) => region.months[(i + 6) % 12]) : region.months; }

/** The moment { year, month 1-12, day, dow 0 Sunday, hour 0-24 } by the clock of a time zone. */
export function momentAt(t, tz) {
  const p = {}; for (const { type, value } of new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t))) p[type] = +value;
  return onDay(p.year, p.month, p.day, p.hour + p.minute / 60 + p.second / 3600);
}
export const onDay = (year, month, day, hour) => ({ year, month, day, dow: new Date(Date.UTC(year, month - 1, day)).getUTCDay(), hour });

/** Easter Sunday of a year (the Gregorian reckoning), as [month, day]. */
export function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return [Math.floor(n / 31), n % 31 + 1]; }
/** Whether a day of the tables falls on a date. on: [month, day]; [month, 'mon', n] the n-th such weekday (n < 0: from the end); ['easter', days after]; { 2026: [[m, d], …], … } days that follow another calendar. */
function falls(on, w) {
  const utc = (m, d) => Date.UTC(w.year, m - 1, d), today = utc(w.month, w.day);
  if (!Array.isArray(on)) return (on[w.year] || []).some(([m, d]) => m === w.month && d === w.day);
  if (on[0] === 'easter') return today === utc(...easter(w.year)) + on[1] * 864e5;
  if (typeof on[1] === 'string') { if (on[0] !== w.month || w.dow !== ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(on[1])) return false; const last = new Date(Date.UTC(w.year, w.month, 0)).getUTCDate(); return on[2] > 0 ? Math.ceil(w.day / 7) === on[2] : Math.floor((last - w.day) / 7) + 1 === -on[2]; }
  return on[0] === w.month && on[1] === w.day;
}
export const holidayOn = (place, w) => [...(HOLIDAYS[place.country] || []), ...(HOLIDAYS['*'] || [])].find(h => falls(h.on, w)) || null;
/** What kind of day it is: 'work', 'free' (a Saturday), 'rest' (a Sunday). off: the days off in the order they come. */
function kindOf(place, w, holiday) { return holiday && (holiday.like === 'rest' || !place.off.includes(w.dow)) ? holiday.like : w.dow === place.off.at(-1) ? 'rest' : place.off.includes(w.dow) ? 'free' : 'work'; }
/** The share of its day (in per cent) that an hour has, passing smoothly from one hour to the next; the hours of the tables count from the hour to the next, so each holds for its middle. */
function share(list, hour) { const h = ((hour - 0.5) % 24 + 24) % 24, i = Math.floor(h), k = h - i; return list[i] * (1 - k) + list[(i + 1) % 24] * k; }

/**
 * Typical traffic at a place (placeFor) and a moment (momentAt, onDay), in some weather ('clear', 'rain', 'snow', …). Returned:
 * highway, arterial, street: { flow: vehicles an hour in one lane, speed: metres a second, free: the same on an empty road, density: vehicles on a metre of one lane, busy: flow against what the lane can carry },
 * each for the middle of the city; roadAt gives them for somewhere else; inward: how much more drive towards the centre than away from it, −1 to 1;
 * trucks, buses, taxis, twowheel: their shares of the vehicles moving; level: 'light', 'moderate', 'busy', 'heavy'; holiday: its name or null; day: 'work', 'free', 'rest'.
 */
export function flowAt(place, w, weather = 'clear') {
  const holiday = holidayOn(place, w), day = kindOf(place, w, holiday), [out, pace] = WEATHER[weather] || WEATHER.clear, hours = place.hours[day], work = place.hours.work;
  const plain = place.days[w.dow] * (place.off.includes(w.dow) && (w.month - 1 + (place.lat < 0 ? 6 : 0)) % 12 > 4 && (w.month - 1 + (place.lat < 0 ? 6 : 0)) % 12 < 8 ? 1 + place.seaside : 1);      // (a seaside town is fullest on the weekends of June, July and August)
  // a holiday's k is against a Sunday where it is like one, else against an average day; one that falls on a day off does not make that day busier
  const feast = holiday && holiday.k * (holiday.like === 'rest' ? place.days[place.off.at(-1)] : 1), daily = place.months[w.month - 1] * (!holiday ? plain : holiday.like !== 'rest' && place.off.includes(w.dow) ? Math.min(feast, plain) : feast) * out, now = share(hours, w.hour);
  const push = clamp((day === 'work' ? now / Math.max(...work) : now / Math.max(...work) * 0.9) * daily, 0, 1.2);      // how near this is to the worst of an ordinary week
  const at = { place, now, daily, push, pace, out: {} }; const roads = Object.fromEntries(ROADS.map(r => [r, lane(at, r, 1)]));
  // to work in the morning, home in the afternoon; on a day off, in towards noon and out again in the evening, a little
  const bump = (c, s) => Math.exp(-(((w.hour - c) / s) ** 2)), inward = day === 'work' ? 0.34 * bump(8, 1.8) - 0.3 * bump(17.3, 2.4) - 0.1 * bump(21, 2.5) : 0.14 * bump(11.5, 2.5) - 0.14 * bump(18.5, 3);
  // goods go by night and in working hours, buses by day, and taxis make up most of what is left late in the evening
  const h = w.hour, night = 1 - clamp((share(hours, h) - 0.5) / 2.5, 0, 1), m = place.mix, trucks = m.trucks * (day === 'work' ? 0.75 + 0.75 * bump(10.5, 3.5) + 1.1 * night : 0.4 + 0.5 * night), buses = m.buses * (h < 5 && h > 0.7 ? 0.25 : 1) * (1 + 0.8 * night), taxis = m.taxis * (1 + 1.4 * Math.max(bump(23.5, 3), bump(-0.5, 3)));
  const worst = roads.arterial.busy; return { ...roads, at, inward, trucks: Math.min(0.4, trucks), buses: Math.min(0.2, buses), taxis: Math.min(0.6, taxis), twowheel: m.twowheel, level: worst < 0.22 ? 'light' : worst < 0.5 ? 'moderate' : worst < 0.78 ? 'busy' : 'heavy', holiday: holiday?.name ?? null, day };
}
/** One lane of a kind of road. mid: 1 in the middle of the city, 0 at its edge; way: 1 towards the centre, −1 away from it, 0 neither. */
function lane(at, road, mid, tilt = 0) {
  const L = LANES[road], day = L.edge + (L.mid - L.edge) * mid, full = 0.72 + at.place.jam / 100 * 0.75;         // (a city known for its jams fills its lanes further)
  const flow = day * at.daily * at.now / 100 * full * (1 + tilt), busy = flow / L.capacity, held = 1 + 0.9 * Math.min(1.25, busy) ** clamp(4.4 - at.place.jam / 32, 2, 4) * (0.4 + at.place.jam / 40), speed = L.free * at.pace / held;
  // what waits at lights is there too: on streets with junctions a vehicle spends part of its time standing
  const still = road === 'highway' ? 1 : 1.35 + 0.5 * Math.min(1, busy); return { flow: Math.min(flow, L.capacity * 1.02), speed, free: L.free, density: Math.min(road === 'highway' ? 0.085 : 0.11, Math.min(flow, L.capacity * 1.02) / 3600 / speed * still), busy: clamp(busy, 0, 1.2) };
}
/** The same for a road that lies away kilometres from the centre and is driven towards it (way 1), away from it (−1) or neither (0). */
export function roadAt(flow, road, away = 0, way = 0) { const r = flow.at.place.center.r; return lane(flow.at, road, Math.exp(-((away / (r * 0.6)) ** 2)), flow.inward * way); }

/** How many of the vehicles somewhere are for hire, as a share of 1: more than the city's own figure in its middle, fewer towards its edge. marked: those that look it; the others are cars called by telephone, like any other. */
export function hireAt(flow, away = 0) { const all = Math.min(0.6, flow.taxis * (0.5 + 1.1 * Math.exp(-((away / (flow.at.place.center.r * 0.35)) ** 2)))); return { all, marked: all * 0.35 }; }

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** In words: "Busy, as usual on a Tuesday at 8 AM". */
export function say(flow, w) { const h = Math.floor(w.hour) % 24; return `${flow.level[0].toUpperCase()}${flow.level.slice(1)}, as usual ${flow.holiday ? `on ${flow.holiday}` : `on a ${DAYS[w.dow]}`} at ${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`; }
