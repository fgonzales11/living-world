// The lights, screens and craft of the futuristic streets (src/future-city.js): on the outside of walls, off the middle of the road, and the same in the next square.
import assert from 'node:assert/strict';
import { edgeLines, screenPlaces, airways, carryAirways, fly, kerbLines } from '../src/future-city.js';
import { futureHour } from '../src/style/future-sky.js';

const block = (x, z, s, height, turned) => { const r = [[x, z], [x + s, z], [x + s, z + s], [x, z + s]]; return { height, rings: [turned ? r.reverse() : r] }; };
const town = Array.from({ length: 40 }, (_, i) => block((i % 8) * 40 - 150, (i >> 3) * 40 - 100, 20, 12 + i * 2, i % 2));
const lines = edgeLines(town, 200, () => 3);
assert.ok(lines.length > 200, 'most tall buildings are lit');
for (const l of lines) { const x = (l.a[0] + l.b[0]) / 2, z = (l.a[2] + l.b[2]) / 2; assert.ok(!town.some(({ rings: [r] }) => { const xs = r.map(p => p[0]), zs = r.map(p => p[1]); return x > Math.min(...xs) + 0.01 && x < Math.max(...xs) - 0.01 && z > Math.min(...zs) + 0.01 && z < Math.max(...zs) - 0.01; }), 'no line runs inside a building, whichever way its outline goes'); }
assert.equal(edgeLines([block(0, 0, 20, 9)], 200, () => 0).length, 0, 'low houses have none');
assert.equal(edgeLines(town.map(b => ({ ...b, style: { roofShape: 'gabled' } })), 200, () => 0).length, 0, 'nor have pitched roofs');
assert.ok(edgeLines(town, 200, () => 3, null, 50).length <= 50);
// the same buildings seen from another square: moved by the same vector, lit in the same way
const shift = [37.25, -81.5], moved = town.map(b => ({ ...b, rings: [b.rings[0].map(p => [p[0] + shift[0], p[1] + shift[1]])] })), again = edgeLines(moved, 900, () => 3, [-shift[0], -shift[1]]), same = edgeLines(town, 900, () => 3, [0, 0]);
assert.equal(again.length, same.length); again.forEach((l, i) => { assert.equal(l.tone, same[i].tone); assert.ok(Math.abs(l.a[0] - shift[0] - same[i].a[0]) < 1e-6); });

const lots = town.map((b, index) => ({ index, front: { x: b.rings[0][0][0] + 10, z: b.rings[0][0][1], nx: 0, nz: -1, dx: 1, dz: 0, len: 20, y: 3 } })), screens = screenPlaces(lots, town, 200);
assert.ok(screens.length > 3 && screens.length <= 26);
for (const s of screens) { assert.ok(s.y - s.high / 2 > 9, 'over the heads of those who pass'); assert.ok(town.some(b => 3 + b.height > s.y + s.high / 2)); }

// craft: over the street, and where they were when the square changes
const roads = [{ kind: 'arterial', width: 14, points: [[200, 0], [-200, 0]] }, { kind: 'footpath', width: 2, points: [[0, -200], [0, 200]] }], [way, ...none] = airways(roads, [0, 0]); assert.equal(none.length, 0);
const [other] = airways([{ ...roads[0], points: [[-160 + 37.25, -81.5], [240 + 37.25, -81.5]] }], [-37.25, 81.5]);
const at = (w, t) => { const out = []; fly(w, t, (x, z, up, heading, size) => out.push([x, z, up, heading, size])); return out; };
for (const t of [0, 7.3, 512.9]) {
  const here = at(way, t); assert.ok(here.length > 4); for (const [x, z, up, , size] of here) { assert.ok(Math.abs(x) <= 200 && Math.abs(z) < 7 && up > 18 && up < 45 && size >= 0 && size <= 1); }
  const there = at(other, t).map(p => [p[0] - 37.25, p[1] + 81.5]); for (const p of here) if (Math.abs(p[0]) < 150) assert.ok(there.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6), 'a craft goes on where it was');
}
{ // a street that bends, cut in another place by the next square
  const bend = [[-200, 0], [-60, 10], [40, 60], [90, 180]], cut = [[-60, 10], [40, 60], [90, 180], [120, 300]].map(p => [p[0] + 30, p[1] - 90]), old = airways([{ ...roads[0], points: bend }]), next = carryAirways(airways([{ ...roads[0], points: cut }]), old, [30, -90]);
  const here = at(old[0], 40).filter(p => p[4] === 1), there = at(next[0], 40).map(p => [p[0] - 30, p[1] + 90]); let met = 0; for (const p of here) if (p[0] > -50) { met++; assert.ok(there.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6)); } assert.ok(met > 0);
}
// kerb lights: along both sides, broken off at the junction
const cross = [{ kind: 'street', width: 10, points: [[-100, 0], [100, 0]] }, { kind: 'street', width: 10, points: [[0, -100], [0, 100]] }], onRoad = (x, z) => Math.abs(z) < 5 || Math.abs(x) < 5, runs = kerbLines(cross, 150, onRoad, () => 0);
assert.equal(runs.length, 8); for (const p of runs.flat()) assert.ok(onRoad(p[0], p[2]) && !(Math.abs(p[0]) < 4.5 && Math.abs(p[2]) < 4.5));
assert.equal(futureHour(12), 22); assert.equal(futureHour(23), 23); assert.equal(futureHour(2), 2);
console.log('future city: ok');
