/**
 * Writes the two tables behind the live buses, trains and trams of a map of any place:
 *
 *   server/src/feeds/more/_transit.json         the agencies, one a line, each with its routes {route_id: [short, name, route_type, colour]}
 *   server/src/feeds/more/_transit-where.json   only their boxes [south, west, north, east], small enough for a page to carry
 *
 *   npx tsx tools/transit-feeds.mjs [sources.csv]        (behind a proxy, with NODE_USE_ENV_PROXY=1)
 *
 * The agencies are picked by hand from the Mobility Database (https://mobilitydatabase.org) by the number of their feed
 * of vehicle positions; all answer without a key. Routes and boxes come from the copy the database keeps of each agency's
 * timetable. Route ids change with the timetables of some agencies, so run this again every few months.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { unzip } from '../server/src/adapters/transit/_gtfs.ts';
import { csv } from '../server/src/core/plain.ts';

const CATALOGUE = 'https://storage.googleapis.com/storage/v1/b/mdb-csv/o/sources.csv?alt=media';
/** [our id, name, number of the vehicle positions feed, corrections by route id: [short, name, route_type], another timetable to read the routes from and which of its lines to take] */
const AGENCIES = [
  ['mbta', 'MBTA', 1602],
  ['kcm', 'King County Metro', 1542, { 100336: [, 'West Seattle Water Taxi'], 100337: [, 'Vashon Island Water Taxi'] }],
  ['commtrans', 'Community Transit', 1448],
  // its own timetable is not kept; the one of all Puget Sound has its trains
  ['soundtransit', 'Sound Transit', 3729, { 100479: ['1'], '2LINE': ['2'], TLINE: ['T', , 0] }, 1080, ['100479', '2LINE', 'TLINE', 'SNDR_EV', 'SNDR_TL']],
  ['rtd', 'RTD Denver', 1678],
  ['septa-rail', 'SEPTA Regional Rail', 3060],
  ['septa', 'SEPTA', 3063],
  // its light rail is written down as main-line rail
  ['prt-rail', 'Pittsburgh Regional Transit light rail', 1711, { BLUE: [, , 0], RED: [, , 0], SLVR: [, , 0] }],
  ['prt', 'Pittsburgh Regional Transit', 1714, { BLUE: [, , 0], RED: [, , 0], SLVR: [, , 0] }],
  ['capmetro', 'CapMetro', 1427],
  ['bigbluebus', 'Big Blue Bus', 1436],
  ['foothill', 'Foothill Transit', 2229],
  ['montebello', 'Montebello Bus Lines', 2218],
  ['cincinnati', 'Cincinnati Metro', 1489, { 100: ['', 'Cincinnati Streetcar'] }],
  ['marta', 'MARTA', 1601],
  ['marc', 'MARC Train', 1619, { 11704: ['', 'Brunswick Line'], 11705: ['', 'Penn Line'], 11706: ['', 'Camden Line'] }],
  ['wego', 'WeGo Public Transit', 1622, { 90: [, 'WeGo Star'] }],
  ['tarc', 'TARC', 2665],
  ['carris-metropolitana', 'Carris Metropolitana', 2028],
  ['streamline', 'Streamline', 3734],
  ['nywaterway', 'NY Waterway', 3199],
];

/** The bytes at an address, or nothing when it says there is no such file. Any other failure stops the run, so that a bad line does not empty a table. */
async function bytes(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(50e3) });
  if (r.status === 404 || r.status === 410) return;
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
/** NORTH SHORE EXPRESS as North Shore Express; names written with small letters stay as they are. */
const calm = (s) => (/[a-z]/.test(s) || s.length < 5 ? s : s.replace(/[^\s\-\/().]+/g, (w) => (/^\d+(ST|ND|RD|TH)$/.test(w) ? w.toLowerCase() : /[&\d]/.test(w) || w.length < 3 ? w : w[0] + w.slice(1).toLowerCase())));
function route(r, [short, name, type] = []) {
  let s = r.route_short_name.trim(), n = (r.route_long_name ?? '').trim().replace(/\s+/g, ' ');
  // some write the number only into the name, some into both
  if (!s) s = /^(\d+[A-Z]?)[ -]/.exec(n)?.[1] ?? '';
  if (s && n.startsWith(s) && /^[ -]/.test(n.slice(s.length))) n = n.slice(s.length).replace(/^[ -]+/, '');
  if (n === s) n = '';
  return [short ?? s, name ?? calm(n), type ?? +r.route_type, /^[0-9a-f]{6}$/i.test(r.route_color ?? '') ? r.route_color.toUpperCase() : ''];
}
/** The box around the stops, a little rounded outwards. */
function boxOf(stops) {
  const at = stops.map((s) => [+s.stop_lat, +s.stop_lon]).filter(([a, o]) => (a || o) && Math.abs(a) <= 90 && Math.abs(o) <= 180); if (!at.length) return;
  const low = (i) => Math.floor(at.reduce((m, p) => Math.min(m, p[i]), 999) * 100) / 100, high = (i) => Math.ceil(at.reduce((m, p) => Math.max(m, p[i]), -999) * 100) / 100;
  return [low(0), low(1), high(0), high(1)];
}

const rows = new Map(csv(process.argv[2] ? readFileSync(process.argv[2], 'utf8') : (await bytes(CATALOGUE)).toString('utf8')).map((r) => [r.mdb_source_id, r]));
const made = await Promise.all(AGENCIES.map(async ([id, name, mdb, fixes = {}, other, only]) => {
  const rt = rows.get(String(mdb)), still = rows.get(rt?.static_reference);
  if (!rt || !still || rt.data_type !== 'gtfs-rt' || !rt.entity_type.includes('vp') || rt.status === 'deprecated' || !['', '0'].includes(rt['urls.authentication_type'])) throw new Error(`${name}: ${mdb} is not an open feed of vehicle positions any more`);
  const zip = await bytes((other ? rows.get(String(other)) : still)['urls.latest']), f = zip ? unzip(zip, ['routes.txt', 'stops.txt']) : {};
  const routes = Object.fromEntries(csv(f['routes.txt'] ?? '').filter((r) => !only || only.includes(r.route_id)).map((r) => [r.route_id, route(r, fixes[r.route_id])]));
  const told = ['minimum_latitude', 'minimum_longitude', 'maximum_latitude', 'maximum_longitude'].map((k) => +(+still['location.bounding_box.' + k]).toFixed(3));
  const box = (other ? undefined : boxOf(csv(f['stops.txt'] ?? ''))) ?? told;
  console.log(`${name.padEnd(40)} ${String(Object.keys(routes).length).padStart(4)} routes  ${box.join(' ')}${zip ? '' : '   no copy of its timetable: routes left empty, box from the catalogue'}${box.some((v, i) => Math.abs(v - told[i]) > 0.3) ? `   catalogue says ${told.join(' ')}` : ''}`);
  return { id, name, vehicles: rt['urls.direct_download'], mdb, box, routes };
}));
const dir = new URL('../server/src/feeds/more/', import.meta.url);
writeFileSync(new URL('_transit.json', dir), `[\n${made.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`);
writeFileSync(new URL('_transit-where.json', dir), `{\n${made.map((a) => `${JSON.stringify(a.id)}:${JSON.stringify(a.box)}`).join(',\n')}\n}\n`);
