// The benches and the play equipment of a park stand in the same places in every square of the map that shows it, inside it and near its edge.
import assert from 'node:assert/strict';
import { benchPlaces, playPlace, outline } from '../src/park-things.js';
import { carryOver } from '../src/people.js';

const half = 250, park = [[-180, -90], [260, -60], [300, 40], [120, 130], [-150, 110]];                      // on the map: metres from the common origin
const clip = (ring, [ox, oz]) => { let r = ring.map(([x, z]) => [x - ox, z - oz]);                              // as a square centred on (ox, oz) gets it
  for (const [k, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const out = []; r.forEach((a, i) => { const b = r[(i + 1) % r.length], A = a[k] * s <= half, B = b[k] * s <= half; if (A) out.push(a); if (A !== B) { const t = (half * s - a[k]) / (b[k] - a[k]), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; p[k] = half * s; out.push(p); } }); r = out; }
  return r; };
const seen = origin => benchPlaces([clip(park, origin)], half, origin, (x, z) => Math.max(Math.abs(x), Math.abs(z)) < half - 3).map(b => ({ x: b.x + origin[0], z: b.z + origin[1], rot: b.rot }));
const both = (p, ...os) => os.every(([ox, oz]) => Math.max(Math.abs(p.x - ox), Math.abs(p.z - oz)) < half - 12), places = [[0, 0], [200, 30], [-140.25, -77.5]].map(o => [o, seen(o)]);
let shared = 0; for (const [a, A] of places) { assert.ok(A.length > 8 && A.length < 60, `${A.length} benches`);
  for (const b of A) { const [d, ex, ez] = outline(b.x, b.z, park); assert.ok(d >= 1.39 && d <= 4.51, `bench ${d} m from the edge`); assert.ok(Math.sin(b.rot) * (b.x - ex) + Math.cos(b.rot) * (b.z - ez) > 0, 'a bench looks into the park'); }
  for (const [o, B] of places) for (const b of A) if (both(b, a, o)) { shared++; assert.ok(B.some(q => Math.hypot(q.x - b.x, q.z - b.z) < 0.01 && Math.abs(q.rot - b.rot) < 0.01), `the bench at ${b.x.toFixed(1)}, ${b.z.toFixed(1)} is missing in the square at ${o}`); } }
const yard = [[40, 40], [75, 42], [72, 70], [38, 66]], swing = o => { const p = playPlace([yard.map(([x, z]) => [x - o[0], z - o[1]])], half, o, 4.5, 1, () => true); return [p.x + o[0], p.z + o[1], p.rot]; };
swing([0, 0]).forEach((v, i) => assert.ok(Math.abs(v - swing([-120, 33.3])[i]) < 1e-6)); assert.equal(playPlace([yard], half, null, 4.5, 1, () => false), null);
// Someone who sits goes along into the next square only with the seat; someone who stands goes along in any case.
const sitting = (x, z) => ({ x, z, y: 0, kind: 'sit', heading: 0, up: 0.455 }), folk = [sitting(10, 10), sitting(30, 10), { x: 50, z: 10, y: 0, kind: 'phone' }], next = [{ x: -90.1, z: 10, kind: 'sit', heading: 1, up: 0.44 }, { x: -50, z: 10, kind: 'wait' }];
carryOver(folk, next, { half }, [-100, 0]); assert.deepEqual(folk.map(o => [o.kind, o.x]), [['sit', -90.1], ['phone', -50]]); assert.ok(next[0].taken && folk[0].place === next[0] && folk[0].heading === 1);
console.log(`park things: ${places.map(([, b]) => b.length).join(', ')} benches in three squares, ${shared} comparisons the same`);
