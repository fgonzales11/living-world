/**
 * Writes server/src/feeds/airports.json: every airport with scheduled flights, and its runway ends, from OurAirports
 * (public domain, https://ourairports.com/data/). The flight feed reads it to say which runway a plane is using.
 *
 *   node tools/airports.mjs
 *
 * One line an airport: [icao, iata, name, lat, lon, height in metres, [[end, lat, lon, other end, lat, lon], ...]]
 */
import { writeFileSync } from 'node:fs';
const SRC = 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/';
function csv(s) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += c; i++; } else q = false; } else cell += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c; }
  if (cell || row.length) rows.push([...row, cell]);
  const [h, ...d] = rows; return d.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
const get = async (f) => { const r = await fetch(SRC + f); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return csv(await r.text()); };
const [airports, runways] = await Promise.all([get('airports.csv'), get('runways.csv')]);
const deg = (v) => +(+v).toFixed(5), byField = new Map();
for (const r of runways) {
  if (r.closed === '1' || !r.le_latitude_deg || !r.he_latitude_deg || !r.le_longitude_deg || !r.he_longitude_deg) continue;
  const l = byField.get(r.airport_ident) ?? []; l.push([r.le_ident, deg(r.le_latitude_deg), deg(r.le_longitude_deg), r.he_ident, deg(r.he_latitude_deg), deg(r.he_longitude_deg)]); byField.set(r.airport_ident, l);
}
const out = airports.filter((a) => /^(large|medium|small)_airport$/.test(a.type) && a.scheduled_service === 'yes' && a.iata_code)
  .map((a) => [a.icao_code || a.ident, a.iata_code, a.name, deg(a.latitude_deg), deg(a.longitude_deg), Math.round((+a.elevation_ft || 0) * 0.3048), byField.get(a.ident) ?? []]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
writeFileSync(new URL('../server/src/feeds/airports.json', import.meta.url), '[\n' + out.map((a) => JSON.stringify(a)).join(',\n') + '\n]\n');
console.log(`${out.length} airports, ${out.reduce((n, a) => n + a[6].length, 0)} runways`);
