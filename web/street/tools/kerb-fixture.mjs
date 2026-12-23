// Writes what kerb-parking.js is told of a town, as the street view built it from the map, for tests/kerb-parking.test.ts:
//   node web/street/tools/kerb-fixture.mjs <built folder> <out.json> "<address of street.html, e.g. at=40.7580,-73.9855&size=300>"
// In the file: the graph of the roads (road-graph.js), the side traffic keeps to, the pedestrian crossings, the places where nobody may stand (bus stops,
// hydrants, ways into car parks), the cars that stand in car parks, `placed`: the cars the street view itself let stand, with the ground known, and `driven`: the lanes its cars use.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = require('playwright'); const [,, dir, out, query] = process.argv;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const srv = http.createServer((q, r) => { const p = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise(r => srv.on('listening', r));
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: 480, height: 270 } });
pg.on('pageerror', e => console.log('PAGEERR', e.message)); await pg.addInitScript(() => { sessionStorage.setItem('lb.force', '1'); });
await pg.goto(`http://localhost:${srv.address().port}/street.html?${query}`);
await pg.waitForFunction(() => globalThis.hakoniwa?.state?.world && document.getElementById('veil')?.classList.contains('out'), null, { timeout: 300000, polling: 500 });
const town = await pg.evaluate(async () => {
  const { game, state } = hakoniwa, w = state.world, g = w.roadGraph(), n = v => Math.round(v * 100) / 100, line = pts => pts.map(p => [n(p[0]), n(p[1])]);
  for (let i = 0; i < 4; i++) { game.stepFrame(33); await new Promise(r => setTimeout(r, 50)); }
  let clear = [], parked = [], buses = []; w.city.traverse(o => { if (o.userData.noParking) clear = o.userData.noParking; if (o.userData.parked) parked = o.userData.parked; if (o.userData.buses) buses = o.userData.buses; });
  return { query: location.search.slice(1), side: w.scene.region?.side === 'right' ? 'right' : 'left',
    graph: { roads: g.roads.map(r => ({ id: r.id, kind: r.kind, source: r.source, from: r.from, to: r.to, center: line(r.center), length: n(r.length), width: n(r.width), oneway: r.oneway, shared: r.shared, laneWidth: r.laneWidth == null ? null : n(r.laneWidth), lanesForward: r.lanesForward, lanesBackward: r.lanesBackward, speed: n(r.speed || 0) })),
      lanes: g.lanes.map(l => ({ id: l.id, road: l.road, from: l.from, to: l.to, center: line(l.center), length: n(l.length) })), junctions: g.junctions.map(j => ({ id: j.id, control: j.control, stopRoads: j.stopRoads, connections: j.connections.map(c => ({ from: c.from, to: c.to, turn: c.turn })) })) },
    crossings: (w.pedestrianCrossings || []).map(c => ({ a: line([c.a])[0], b: line([c.b])[0] })), clear: clear.map(c => ({ x: n(c.x), z: n(c.z), r: c.r })),
    taken: [...parked.map(c => ({ x: n(c.x), z: n(c.z), heading: n(c.rot || 0), long: 2.3, half: 1 })), ...buses.map(c => ({ x: n(c.x), z: n(c.z), heading: n(c.rot || 0), long: 5.6, half: 1.4 }))],
    placed: (game.life.kerb?.slots || []).map(o => ({ x: n(o.x), z: n(o.z), y: n(o.y), heading: Math.round(o.heading * 1e4) / 1e4, long: o.long, half: o.half, kind: o.kind, road: o.road, side: o.side })), shown: game.life.kerb?.shown.length ?? null,
    driven: (w.lifeRoutes?.lanes || []).map(l => l.id) };                    // the lanes cars drive in there: not those a tramway runs in
});
fs.writeFileSync(out, JSON.stringify(town)); const widths = {}; for (const r of town.graph.roads) { const k = r.kind + ' ' + r.width + (r.oneway ? ' one way' : '') + ' ' + (r.lanesForward + r.lanesBackward) + ' lanes'; widths[k] = Math.round((widths[k] || 0) + r.length); }
console.log(out, fs.statSync(out).size, 'bytes; roads', town.graph.roads.length, 'crossings', town.crossings.length, 'clear', town.clear.length, 'taken', town.taken.length, 'placed', town.placed.length, 'shown', town.shown, '\nmetres of road by kind and width:', JSON.stringify(widths));
await b.close(); srv.close();
