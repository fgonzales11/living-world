// Is anybody who sits in a vehicle outside it? By arithmetic, for every kind, every seat and every figure: node web/street/tools/seat-check.mjs
// Each corner of each seated figure (seated.js, cut as vehicles.js cuts it for that seat) is held against the body's own finest shape, sampled every 3 cm:
// it must lie no lower than the body's lowest point above or below it, no higher than its highest, and no further out than the body's side at that
// height and place along the car. It prints one line a kind and ends with a failure if a corner is out.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = require('playwright'); const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const page = `<!doctype html><body><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three'; import { loadVehicle, seatsOf } from '/web/street/src/vehicles.js'; import { KINDS } from '/web/street/src/vehicle-kinds.js'; import { loadSeated, cutFor } from '/web/street/src/seated.js';
try {
const TRY = ${process.argv[2] ? +process.argv[2] : 'null'}, people = await loadSeated(), out = [], C = 0.05, key = (a, b) => Math.round(a / C) + ',' + Math.round(b / C), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
for (const [name, k] of Object.entries(KINDS)) {
  const m = await loadVehicle(k.file), size = k.scale || 1, side = new Map(), col = new Map();
  for (const part of m.lods[0]) { const at = part.geometry.attributes.position, ix = part.geometry.index;
    for (let i = 0; i < ix.count; i += 3) { a.fromBufferAttribute(at, ix.getX(i)); b.fromBufferAttribute(at, ix.getX(i + 1)); c.fromBufferAttribute(at, ix.getX(i + 2));
      const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.03));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { p.copy(a).multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n);
        const s = key(p.z, p.y); side.set(s, Math.max(side.get(s) || 0, Math.abs(p.x))); const g = key(p.x, p.z), e = col.get(g); if (!e) col.set(g, [p.y, p.y]); else { e[0] = Math.min(e[0], p.y); e[1] = Math.max(e[1], p.y); } } } }
  const near = (map, u, v, f) => { let r = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const e = map.get(key(u + i * C, v + j * C)); if (e != null) r = r == null ? e : f(r, e); } return r; };
  let n = 0, bad = 0, lowest = 9, worst = '';
  for (const seat of seatsOf(k, m.x)) for (const [w, levels] of people.entries()) for (const part of cutFor(levels, seat.y * size, seat.low, TRY ?? seat.most)) { const at = part.geometry.attributes.position, used = new Set(part.geometry.index.array);
    for (const i of used) { p.fromBufferAttribute(at, i); p.x += seat.x; p.y += seat.y; p.z += seat.z; n++; lowest = Math.min(lowest, p.y * size);
      const e = near(col, p.x, p.z, (r, e) => [Math.min(r[0], e[0]), Math.max(r[1], e[1])]), wide = near(side, p.z, p.y, Math.max);
      const why = !e ? 'no body above or below' : p.y < e[0] ? 'below the floor by ' + (e[0] - p.y).toFixed(3) : p.y > e[1] ? 'above the roof by ' + (p.y - e[1]).toFixed(3) : wide == null || Math.abs(p.x) > wide ? 'outside the side by ' + (Math.abs(p.x) - (wide || 0)).toFixed(3) : p.y * size < seat.low - 1e-4 ? 'under the lowest allowed' : '';
      if (why) { bad++; worst ||= 'seat ' + (seat.row ?? (seat.side > 0 ? 'driver' : 'mate')) + ' figure ' + w + ' ' + part.id + ': ' + why + ' at ' + p.toArray().map(x => x.toFixed(2)); } } }
  out.push({ name, file: k.file, seats: seatsOf(k, m.x).length, corners: n, lowest: +lowest.toFixed(3), bad, worst });
}
window.done = out; } catch (e) { window.done = [{ name: 'error', bad: 1, worst: String(e.stack || e) }]; }
</script>`;
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(page); } const p = path.join(root, u); if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise(r => srv.on('listening', r));
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const pg = await b.newPage();
pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.goto(`http://localhost:${srv.address().port}/`); await pg.waitForFunction(() => window.done, null, { timeout: 110000 }); const rows = await pg.evaluate(() => window.done); await b.close(); srv.close();
for (const r of rows) console.log(r.bad ? 'BAD' : 'ok ', r.name.padEnd(9), (r.file || '').padEnd(12), 'seats', r.seats, 'corners', r.corners, 'lowest', r.lowest, r.bad ? r.bad + ' out; first: ' + r.worst : '');
if (rows.some(r => r.bad)) process.exit(1);
