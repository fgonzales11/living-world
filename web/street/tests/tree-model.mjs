// Grown trees: every habit gives wood and leaves that stay inside the frame of the far picture, the reduced tree is about a fifth of the whole, and a kind
// grows the same each time (so the next square has the same individuals).
import assert from 'node:assert/strict';
import { growTree, habitOf } from '../src/style/tree-model.js';

const spec = { trunk: '#6b5a48', leaves: ['#4f8a3c', '#5a9645', '#467c36'], height: [6, 10] };
for (const habit of ['round', 'plane', 'liveoak', 'vase', 'column', 'cone', 'pads', 'weep', 'dome', 'palm', 'palmetto']) {
  const t = growTree(habit, spec, 3), p = t.leaves.attributes.position, w = t.wood.attributes.position;
  const tris = t.leaves.attributes.position.count / 3 + t.wood.index.count / 3, mid = t.leavesMid.attributes.position.count / 3 + t.woodMid.index.count / 3;
  let x = 0, y0 = Infinity, y1 = -Infinity;
  for (const a of [p, w]) for (let i = 0; i < a.count; i++) { assert.ok(Number.isFinite(a.getX(i) + a.getY(i) + a.getZ(i)), habit + ' has a point that is not a number'); x = Math.max(x, Math.hypot(a.getX(i), a.getZ(i))); y0 = Math.min(y0, a.getY(i)); y1 = Math.max(y1, a.getY(i)); }
  console.log(habit.padEnd(9), 'triangles', tris, 'reduced', mid, 'radius', x.toFixed(2), 'from', y0.toFixed(2), 'to', y1.toFixed(2));
  assert.ok(x < 0.67 && y0 > -0.11 && y1 < 1.23, habit + ' leaves the frame of its far picture');
  assert.ok(tris > 300 && tris < 18000, habit + ' triangles'); if (!/palm/.test(habit)) assert.ok(mid < tris * 0.36, habit + ' reduced tree is not reduced');
  if (!/palm/.test(habit)) assert.ok(y1 > 0.8, habit + ' is not as tall as its height');
  const again = growTree(habit, spec, 3); assert.equal(again.leaves.attributes.position.count, p.count); assert.equal(again.leaves.attributes.position.getX(99), p.getX(99));
}
const winter = growTree('round', { ...spec, bare: 0.72 }, 3), summer = growTree('round', spec, 3);
assert.ok(winter.leaves.attributes.position.count < summer.leaves.attributes.position.count * 0.4, 'a bare tree keeps few leaves');
assert.equal(habitOf('zelkova', 'vase', { center: [25.78, -80.13], region: { country: 'US' } }).palm, true, 'palms on a warm coast');
assert.equal(habitOf('broadleaf', 'round', { center: [32.77, -79.93], region: { country: 'US' } }).rx, 0.5, 'live oaks in the south');
assert.equal(habitOf('broadleaf', 'round', { center: [48.85, 2.35], region: { country: 'FR' } }).mottled, true, 'planes in Paris');
assert.equal(habitOf('shrub', 'bush', {}), null);
console.log('tree-model ok');
