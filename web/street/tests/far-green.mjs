// The green beyond the square: what the worker gathers is what the page reads back, and no tree may stand in water, on a road or in a building.
import assert from 'node:assert/strict';
import { farCollector, farPlan, capFar } from '../src/style/far-green.js';

const far = farCollector(250, 1500);
far.land([[[300, -200], [900, -200], [900, 400], [300, 400]]], 'park');
far.land([[[-1200, -1200], [-600, -1200], [-600, -600], [-1200, -600]]], 'wood');
far.land([[[0, 600], [100, 600], [100, 700], [0, 700]]], 'residential');                          // not green: nothing
far.water([[[500, 0], [700, 0], [700, 200], [500, 200]]]);
far.road([[300, 300], [900, 300]], 8);
far.building([[[400, -100], [440, -100], [440, -60], [400, -60]]]);
far.tree(100, 100, 'maple', 9); far.tree(1000, 50, 'maple', 9); far.tree(5000, 0, '', 0);          // within the square and out of reach: neither is kept
const data = JSON.parse(JSON.stringify(far.finish())), plan = farPlan(data);
assert.ok(plan, 'reads back');
assert.equal(plan.kind(350, -150), 1); assert.equal(plan.kind(-900, -900), 2); assert.equal(plan.kind(50, 650), 0); assert.equal(plan.kind(600, 100), 255);
assert.equal(plan.kind(9999, 0), 0, 'nothing out of reach');
assert.ok(plan.blocked(600, 100), 'water'); assert.ok(plan.blocked(600, 300), 'road'); assert.ok(plan.blocked(420, -80), 'building'); assert.ok(!plan.blocked(350, -150), 'open park');
assert.deepEqual(plan.trees, [[1000, 50, 'maple', 9]]);
assert.ok(JSON.stringify(data).length < 4000, 'small on the wire');
assert.equal(farCollector(250).finish(), null, 'nothing gathered, nothing sent');
assert.equal(farPlan({ half: 250, reach: 1500, coarse: { cell: 12, n: 5000, rle: [] }, fine: { cell: 4, n: 10, rle: [] } }), null, 'refuses what is not sound');

// Too many trees beyond the square (a phone keeps 5000): those past the reach drawn give way, never those within it. Four towns: parks and woods all round, a wood of
// 1 km2 at the edge, parks with 8000 mapped trees, and few parks. Within 350 m of the middle every tree that stands must stay; raised to 1500 m, the rest comes evenly.
{ const half = 125, most = 5000; let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const away = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(z) - half));
  const spread = (n, x0, x1, z0, z1) => { const o = []; while (o.length < n) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (Math.abs(x) < half && Math.abs(z) < half) continue; o.push([x, z]); } return o; };
  const towns = { 'parks and woods': spread(14700, -1625, 1625, -1625, 1625), 'a wood of 1 km2': [...spread(11000, 125, 1125, -500, 500), ...spread(5200, -1625, 1625, -1625, 1625)],
    'parks and 8000 mapped trees': [...spread(8200, -1625, 1625, -1625, 1625), ...spread(8000, -1500, 1500, -1500, 1500)], 'few parks': spread(9300, -1625, 1625, -1625, 1625) };
  for (const [name, at] of Object.entries(towns)) { at.sort((p, q) => away(...p) - away(...q)); const d = at.map(p => away(...p)), lot = i => ((Math.abs(Math.sin(at[i][0] * 12.9898 + at[i][1] * 78.233)) * 43758.5453) % 1);
    const near = idx => idx.filter(i => Math.hypot(...at[i]) <= 350).length, all = near(at.map((_, i) => i)), before = near(at.map((_, i) => i).filter(i => lot(i) < most / at.length));
    const keep = capFar(d, most, 350, lot); assert.ok(keep.length <= most, name + ': within the cap'); assert.equal(near(keep), all, name + ': every tree within 350 m stands');
    assert.ok(keep.every((v, i) => !i || v > keep[i - 1]), 'in order');
    const wide = capFar(d, most, 1500, lot), ring = (idx, a, b) => idx.filter(i => d[i] > a && d[i] <= b).length, share = most / d.filter(v => v <= 1500).length;
    assert.ok(wide.length <= most && wide.length > most * 0.9, name + ': a longer reach fills the cap');
    for (const [a, b] of [[0, 300], [300, 800], [800, 1500]]) { const got = ring(wide, a, b) / Math.max(1, ring(at.map((_, i) => i), a, b)); assert.ok(Math.abs(got - share) < 0.08, name + ' ' + got.toFixed(3) + ' against ' + share.toFixed(3) + ': even from ' + a + ' to ' + b + ' m'); }
    console.log(`  ${name}: within 350 m ${before} of ${all} before, ${near(keep)} now (${keep.length} kept of ${at.length})`); }
  assert.deepEqual(capFar([1, 2, 3], 5, 0, () => 1), [0, 1, 2], 'under the cap all stay'); assert.deepEqual(capFar([1, 2, 3, 4], 2, 10, () => 0), [0, 1], 'never more than the cap'); }
console.log('far-green ok');
