// The lights, screens and craft of the futuristic streets (src/future-city.js): on the outside of walls, off the middle of the road, and the same in the next square.
import assert from 'node:assert/strict';
import { edgeLines, screenPlaces, airways, carryAirways, setLanes, thin, fly, kerbLines, STOREY, ABOVE, ROOF } from '../src/future-city.js';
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

// craft: over the street, few, and where they were when the square changes
const flat = () => 0, clear = (ways, top = flat, houses = [], zero = 0) => setLanes(ways, top, houses, zero);
const roads = [{ kind: 'arterial', width: 14, points: [[200, 0], [-200, 0]] }, { kind: 'footpath', width: 2, points: [[0, -200], [0, 200]] }], [way, ...none] = clear(airways(roads, [0, 0])); assert.equal(none.length, 0);
const [other] = clear(airways([{ ...roads[0], points: [[-160 + 37.25, -81.5], [240 + 37.25, -81.5]] }], [-37.25, 81.5]));
const at = (w, t) => { const out = []; fly(w, t, (x, y, z, heading, size) => out.push([x, z, y, size])); return out; };
let seen = 0; for (let t = 0; t < 4000; t += 4) { const here = at(way, t); seen += here.length; for (const [x, z, y, size] of here) assert.ok(Math.abs(x) <= 200 && Math.abs(z) < 7 && y >= ABOVE - 1 && size >= 0 && size <= 1); }
{ const usual = seen / 1000, before = 2 * 400 / 46 * 0.62; assert.ok(usual > before * 0.36 && usual < before * 0.44, `two in five of what there were: ${usual} of ${before}`); }
let same2 = 0; for (const t of [0, 7.3, 512.9, 900, 1300]) { const there = at(other, t).map(p => [p[0] - 37.25, p[1] + 81.5]); for (const p of at(way, t)) if (Math.abs(p[0]) < 150) { same2++; assert.ok(there.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6), 'a craft goes on where it was'); } } assert.ok(same2 > 3);
{ // a street that bends, cut in another place by the next square, whose heights are counted from 12.5 m lower
  const bend = [[-200, 0], [-60, 10], [40, 60], [90, 180]], cut = [[-60, 10], [40, 60], [90, 180], [120, 300]].map(p => [p[0] + 30, p[1] - 90]), old = clear(airways([{ ...roads[0], points: bend }])), next = clear(carryAirways(airways([{ ...roads[0], points: cut }]), old, [30, -90]), () => 12.5, [], 12.5);
  let met = 0; for (let t = 0; t < 200; t += 10) { const here = at(old[0], t).filter(p => p[3] === 1), there = at(next[0], t).map(p => [p[0] - 30, p[1] + 90, p[2] - 12.5]); for (const p of here) if (p[0] > -20) { met++; assert.ok(there.some(q => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6), 'also at the same height'); } } assert.ok(met > 0);
}
{ // streets that cross on a hill, a tower that stands over one of them, a house beside another: nobody meets anything
  const hill = (x, z) => 70 * Math.exp(-((x - 40) ** 2 + (z + 60) ** 2) / 9000), grid = []; for (let i = -2; i <= 2; i++) grid.push({ kind: 'street', width: 9, points: [[-240, i * 90], [240, i * 90 + 6]] }, { kind: 'arterial', width: 12, points: [[i * 90, -240], [i * 90, 0], [i * 90 + 8, 240]] });
  const box = (x, z, s) => [[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]], houses = [{ ring: box(-90, 45, 14), top: 260 }, { ring: box(25, 90 + 18, 9), top: 58 }];
  const ways = clear(airways(grid), hill, houses); assert.ok(ways.flatMap(w => w.lanes).filter(Boolean).length >= 16, 'nearly every stream finds a height');
  let least = Infinity, over = Infinity, met = 0; for (let t = 0; t < 3000; t += 0.9) { const all = ways.flatMap(w => at(w, t)).filter(p => p[3] > 0.02); met += all.length;
    all.forEach((p, i) => { over = Math.min(over, p[2] - hill(p[0], p[1])); for (const { ring, top } of houses) { const dx = Math.max(ring[0][0] - p[0], p[0] - ring[2][0], 0), dz = Math.max(ring[0][1] - p[1], p[1] - ring[2][1], 0); assert.ok(Math.hypot(dx, dz) > 3.2 || p[2] > top + ROOF - 1, 'clear of houses'); }
      for (let j = i + 1; j < all.length; j++) if (Math.abs(all[j][2] - p[2]) < 4) least = Math.min(least, Math.hypot(all[j][0] - p[0], all[j][1] - p[1])); }); }
  assert.ok(met > 1000 && over > ABOVE - 2, `over the hill by ${over}`); assert.ok(least > 6.5, `craft at one height come no nearer than ${least} m`); assert.ok(STOREY > 5);
  const count = () => { let n = 0; for (let t = 0; t < 4000; t += 8) n += ways.reduce((m, w) => m + at(w, t).length, 0); return n / 500; }; thin(ways, 1e3); const many = count(); thin(ways, many / 2); assert.ok(count() < many * 0.6, 'thinned where there are many streets');
  for (const w of clear(airways(grid), flat, [], 0)) for (const l of w.lanes) assert.ok(l); for (const w of setLanes(airways(grid), flat, [], 0, 200)) for (const l of w.lanes) if (l) for (const [x, z, , size] of at(w, 50)) assert.ok(Math.max(Math.abs(x), Math.abs(z)) <= 200, 'nothing at the very edge of the square');
}
// kerb lights: along both sides, broken off at the junction
const cross = [{ kind: 'street', width: 10, points: [[-100, 0], [100, 0]] }, { kind: 'street', width: 10, points: [[0, -100], [0, 100]] }], onRoad = (x, z) => Math.abs(z) < 5 || Math.abs(x) < 5, runs = kerbLines(cross, 150, onRoad, () => 0);
assert.equal(runs.length, 8); for (const p of runs.flat()) assert.ok(onRoad(p[0], p[2]) && !(Math.abs(p[0]) < 4.5 && Math.abs(p[2]) < 4.5));
assert.equal(futureHour(12), 22); assert.equal(futureHour(23), 23); assert.equal(futureHour(2), 2);
{ // walking from square to square, those left behind are let go
  const { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm'), { futureSteps } = await import('../src/future-city.js'), { finish } = await import('../src/steps.js'); setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc'), gone = [];
  const square = () => ({ scene: { size: 400, origin: [0, 0], buildings: [], roads: [roads[0]] }, lots: [], surface: { heightAt: flat, groundAt: flat, classAt: () => 0 } }); let last = finish(futureSteps(square()));
  for (let i = 0; i < 4; i++) { gone.push(new WeakRef(last.userData)); last = finish(futureSteps(square(), { from: last, shift: [0, 0] })); }
  for (let i = 0; i < 3; i++) { await new Promise(r => setTimeout(r, 5)); gc(); } assert.ok(last.userData.ways.length); assert.equal(gone.filter(r => r.deref()).length, 0, 'the squares before are not kept');
}
console.log('future city: ok');
