// A line brought down by a broken limb (src/incident.js): where its poles, wires, tree and limb are put, and that the arc at its live end burns, gutters
// and throws sparks that fall to the ground. Nothing is drawn here; what is tested is the arithmetic and what the frames do to it.
//   node tests/incident.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildScene } from '../src/spec.js';
import { buildSurface, C } from '../src/surface.js';
import { layIncident, buildIncident, arcClock, groove, hang, LINE } from '../src/incident.js';
import { WIND_DIR } from '../src/life.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const preset = read('presets/japan-city.json'), raw = read('examples/demo-town/raw.json');
const town = incident => { const scene = buildScene({ ...raw, ...(incident ? { incident } : {}) }, preset); return { scene, surface: buildSurface(scene, preset) }; };

{ const { scene, surface } = town(null); assert.equal(layIncident(scene, surface), null, 'a town with no incident has none'); assert.equal(buildIncident(scene, preset, surface), null); }
{ const { scene, surface } = town({ kind: 'downed-line', at: [9999, 0], along: null }); assert.equal(layIncident(scene, surface), null, 'an incident outside the square is not in it'); }

const hard = v => v === C.BUILDING || v === C.WATER || v === C.RAIL;
let placed = 0;
for (const [x, z, along] of [[0, 0, null], [40, -30, null], [-60, 50, [1, 0]], [20, 80, [0.6, 0.8]], [-90, -70, null]]) {
  const { scene, surface } = town({ kind: 'downed-line', at: [x, z], along }), lay = layIncident(scene, surface), half = scene.size / 2;
  assert.ok(lay, 'the incident is laid out');
  assert.ok(Math.abs(Math.hypot(...lay.dir) - 1) < 1e-9, 'the line has a direction');
  if (along) assert.ok(Math.abs(lay.dir[0] - along[0]) < 1e-9 && Math.abs(lay.dir[1] - along[1]) < 1e-9, 'the line runs the way it was given');
  assert.ok(Math.hypot(lay.at[0] - x, lay.at[1] - z) <= 10.01, 'the live end is where it was asked for, or on the verge beside it');
  assert.ok(lay.poles.length >= 2, 'there is a pole on each side of the break');
  for (const p of lay.poles) { assert.ok(Math.abs(p.x) < half && Math.abs(p.z) < half, 'a pole stands in the square'); assert.ok(Math.abs(p.top - p.y - LINE.pole) < 1e-9); }
  const A = lay.poles.find(p => p.s === -LINE.back), B = lay.poles.find(p => p.s === LINE.span - LINE.back);
  assert.ok(A && B && Math.abs(Math.hypot(B.x - A.x, B.z - A.z) - LINE.span) < 1e-6, 'the break is between two poles a span apart');
  // the wire that came down: from the top of its pole to the ground, and along it to the live end
  const first = lay.hot[0], last = lay.hot[lay.hot.length - 1];
  assert.ok(Math.hypot(...groove(A, lay.dir, lay.phase).map((v, i) => v - first[i])) < 1e-9, 'the downed wire is still tied to its insulator on the crossarm');
  assert.equal(lay.phase, lay.side, "it is the conductor on the tree's side");
  assert.deepEqual(last, lay.tip, 'and ends at the live end');
  for (const p of [...lay.hot, ...(lay.dead || [])]) { assert.ok(p.every(Number.isFinite)); assert.ok(p[1] >= surface.groundAt(p[0], p[2], null) - 0.75, 'no wire runs under the ground'); }
  assert.ok(lay.hot.filter(p => p[1] - surface.groundAt(p[0], p[2], null) < 0.3).length >= 8, 'a good length of it lies on the ground');
  for (let i = 1; i < lay.hot.length; i++) assert.ok(Math.hypot(lay.hot[i][0] - lay.hot[i - 1][0], lay.hot[i][1] - lay.hot[i - 1][1], lay.hot[i][2] - lay.hot[i - 1][2]) < 3, 'the wire is in one piece');
  // three conductors in every span, but for the one that broke, each tied to an insulator and clear of the others and of the pole
  const n = lay.poles.length - 1;
  assert.equal(lay.spans.length, 3 * n - 1); assert.equal(lay.spans.filter(s => s.k === lay.phase).length, n - 1);
  for (const p of lay.poles) { const [l, m, r] = [-1, 0, 1].map(k => groove(p, lay.dir, k)), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    assert.ok(gap(l, r) > 2.5 && gap(l, m) > 1.3 && gap(m, r) > 1.3, 'the conductors are kept well apart'); assert.ok(Math.abs((r[0] - l[0]) * lay.dir[0] + (r[2] - l[2]) * lay.dir[1]) < 1e-9, 'the crossarm is square to the line');
    assert.ok(Math.abs(l[1] - r[1]) < 1e-9 && m[1] > l[1] && l[1] > p.top - LINE.drop + 0.2, 'and they lie on insulators above the wood'); }
  // the tree stands beside the line, upwind of it where there is room, and the limb lies across the wire
  const off = (lay.tree.x - lay.at[0]) * lay.n[0] + (lay.tree.z - lay.at[1]) * lay.n[1];
  assert.ok(Math.abs(off) >= 4.4 && Math.abs(off) <= 8.6, 'the tree stands beside the line');
  if (!hard(surface.classAt(lay.tree.x, lay.tree.z))) placed++;
  const tipOff = (lay.limb.x + lay.limb.to[0] - lay.at[0]) * lay.n[0] + (lay.limb.z + lay.limb.to[1] - lay.at[1]) * lay.n[1], buttOff = (lay.limb.x - lay.at[0]) * lay.n[0] + (lay.limb.z - lay.at[1]) * lay.n[1];
  assert.ok(tipOff * buttOff < 0, 'the limb lies across the line');
  assert.ok(Math.sign(buttOff) === Math.sign(off), 'with its butt towards the tree');
  assert.ok(Math.abs(lay.stand[0]) < half && Math.abs(lay.stand[1]) < half && Math.hypot(lay.stand[0] - lay.at[0], lay.stand[1] - lay.at[1]) > 6, 'one stands back from the live end');
  console.log(`laid at ${x}, ${z}: ${lay.poles.length} poles, moved ${lay.shift} m to the side, wire of ${lay.hot.length} points`);
}
assert.ok(placed >= 4, 'the tree is put on open ground where there is any');
// with the wind across the line, the tree is on the windward side
{ const { scene, surface } = town({ kind: 'downed-line', at: [0, 0], along: [-WIND_DIR[1], WIND_DIR[0]] }), lay = layIncident(scene, surface);
  const toTree = [lay.tree.x - lay.at[0], lay.tree.z - lay.at[1]]; if (lay.side === (WIND_DIR[0] * lay.n[0] + WIND_DIR[1] * lay.n[1] > 0 ? -1 : 1)) assert.ok(toTree[0] * WIND_DIR[0] + toTree[1] * WIND_DIR[1] < 0, 'the tree is upwind of the line'); }

// a span hangs from its two ends
{ const h = hang([0, 10, 0], [40, 12, 0], 1); assert.deepEqual(h[0], [0, 0, 0]); assert.deepEqual(h[h.length - 1], [40, 2, 0]); assert.ok(Math.abs(h[6][1] - (1 - 1)) < 1e-9, 'the middle hangs by its sag below the line between the ends'); }

// the arc burns most of the time, goes out now and then, and is never steady
{ let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, arc = arcClock(random); let on = 0, flips = 0, was = true, lo = Infinity, hi = 0;
  for (let i = 0; i < 6000; i++) { const l = arc.step(1 / 60); if (l > 0) { on++; lo = Math.min(lo, l); hi = Math.max(hi, l); } if ((l > 0) !== was) { flips++; was = l > 0; } }
  assert.ok(on / 6000 > 0.5 && on / 6000 < 0.92, 'the arc burns most of the time: ' + on / 6000); assert.ok(flips > 40, 'it strikes again and again'); assert.ok(lo < 0.6 && hi > 1.1 && hi <= 1.5, 'and flickers'); }

// built: the parts are there, the frames move the sparks, and none goes through the ground or off to nowhere
{ const { scene, surface } = town({ kind: 'downed-line', at: [40, -30], along: null }), look = { ...preset, conditions: { wind: 2.2 } }, group = buildIncident(scene, look, surface), u = group.userData;
  for (const name of ['Downed wire', 'Tree that lost a limb', 'Fallen limb', 'Torn stub', 'Scorched ground', 'Arc glare', 'Arc', 'Arc light', 'Sparks', 'Arc smoke']) assert.ok(group.getObjectByName(name), name + ' is built');
  const count = name => group.children.filter(o => o.name === name).length; assert.equal(count('Crossarm'), u.lay.poles.length, 'every pole has a crossarm'); assert.equal(count('Insulator'), 3 * u.lay.poles.length, 'with three insulators');
  const eye = { x: u.lay.stand[0], y: 2, z: u.lay.stand[1] }; let lit = 0, dark = 0, live = 0, top = 0;
  for (let f = 0; f < 600; f++) { u.update(1 / 30, eye); if (u.light.intensity > 0) lit++; else dark++;
    for (let i = 0; i < u.sparks.capacity; i++) { if (u.sparks.life[i] <= 0) continue; live++; const x = u.sparks.pos[i * 3], y = u.sparks.pos[i * 3 + 1], z = u.sparks.pos[i * 3 + 2];
      assert.ok(Number.isFinite(x + y + z), 'a spark is somewhere'); assert.ok(y >= surface.groundAt(x, z, null) - 0.05, 'a spark does not fall through the ground'); assert.ok(Math.hypot(x - u.lay.tip[0], z - u.lay.tip[2]) < 14, 'nor fly far'); top = Math.max(top, y - u.lay.tip[1]); } }
  assert.ok(lit > 300 && dark > 20, `the light flickers on and off (${lit} frames lit, ${dark} dark)`); assert.ok(live > 5000, 'sparks fly'); assert.ok(top > 0.8 && top < 4, 'they rise a metre or two: ' + top.toFixed(2));
  const q = group.children.find(o => o.isGroup && o.children[0]?.isMesh && o.quaternion.w !== 1); assert.ok(q && Math.abs(q.quaternion.length() - 1) < 1e-6, 'the spans that hang swing in the wind');
  u.update(1 / 30, { x: 9000, y: 2, z: 0 }); assert.equal(u.light.intensity, 0, 'from far away nothing burns');
  console.log(`built: ${group.children.length} parts, the light on in ${lit} of 600 frames, sparks up to ${top.toFixed(1)} m`);
}
// the whole town with it (src/world.js): the line stands in the town that is built, and the frames of a windy day run. (This is also the only test here that
// builds a town with what is in the air, so a name world.js uses without importing it fails here.)
{ const { stubCanvas } = await import('../tools/shared-ground.mjs'); stubCanvas();
  const { townSteps } = await import('../src/world.js'), { finish } = await import('../src/steps.js'), { wind } = await import('../src/life.js');
  const look = { ...preset, conditions: { ...preset.conditions, wind: 2.2 } }, scene = buildScene({ ...raw, incident: { kind: 'downed-line', at: [0, 0], along: null } }, look);
  const world = finish(townSteps(scene, look, { life: false }));
  assert.ok(world.incident && world.incident.poles.length >= 2, 'the town that is built knows where the line came down');
  assert.ok(world.environment.getObjectByName('Downed wire') && world.environment.getObjectByName('Arc light'), 'and the line is in it');
  assert.ok((scene.quiet || []).some(q => Math.hypot(q.x - world.incident.at[0], q.z - world.incident.at[1]) < 1e-6 && q.r >= 60), "the street's own poles and wires give way to it");
  const eye = { x: world.incident.stand[0], y: 2, z: world.incident.stand[1] }, middle = { x: 0, y: 2, z: 0 }; for (let f = 0; f < 30; f++) world.update(1 / 30, middle, eye);   // (the ground is not painted again: no canvas here)
  assert.equal(wind.value, 2.2, 'the wind that was asked for blows');
  assert.equal(finish(townSteps(buildScene(raw, preset), preset, { life: false })).incident, null, 'a town with no incident has none');
  console.log('built into a town: ' + world.incident.poles.length + ' poles, 30 frames run');
}
console.log('incident ok');
