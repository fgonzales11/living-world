// Animals: feet that stay where they were put, legs that reach the ground, gaits in the right order, and birds that open their wings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Skeleton, Stepper, GAITS4 } from '../src/gaits.js';
import { Quadruped, Bird, KINDS, BIRDS } from '../src/creatures.js';

/** The joints of a model, read straight from its file. */
function joints(name) {
  const d = fs.readFileSync(new URL(`../models/animals/${name}.glb`, import.meta.url)), l = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + l)), parent = new Map(), at = [], out = [];
  j.nodes.forEach((n, i) => (n.children || []).forEach(c => parent.set(c, i)));
  for (const i of j.skins[0].joints) { const p = parent.get(i) ?? -1; at[i] = j.nodes[i].translation.map((v, k) => v + (p < 0 ? 0 : at[p][k])); out.push({ name: j.nodes[i].name, parent: p, at: at[i] }); }
  return out;
}
const toes = (q, x, z, h) => q.legs.map((l, i) => { const p = q.sk.point(l.foot.at(-1), l.toe), c = Math.cos(h), s = Math.sin(h); return { x: x + p[0] * c + p[2] * s, y: p[1], z: z - p[0] * s + p[2] * c, down: q.step.feet[i].down }; });

for (const [kind, gaits] of [['horse', { 1.4: 'walk', 3.2: 'trot', 6.3: 'canter', 12: 'gallop' }], ['shepherd', { 0.9: 'walk', 1.5: 'trot' }], ['beagle', { 0.7: 'walk', 1.4: 'trot' }]]) {
  const model = joints(kind), size = KINDS[kind].leg;
  for (const [v, gait] of Object.entries(gaits)) {
    const q = new Quadruped(kind, model, 0.13); let z = 0, last = null, worst = 0, off = 0, air = 0, n = 0;
    for (let k = 0; k < 600; k++) { z += v / 60; q.update(1 / 60, { x: 0, y: 0, z, h: 0, v: +v, turn: 0, ground: null }); const now = toes(q, 0, z, 0); if (k > 240) { n++; if (now.every(t => !t.down)) air++; now.forEach((t, i) => { if (t.down) { off = Math.max(off, Math.abs(t.y)); if (last[i].down) worst = Math.max(worst, Math.hypot(t.x - last[i].x, t.z - last[i].z)); } }); } last = now; }
    assert.equal(q.step.gait, gait, `${kind} at ${v} m/s`); assert.ok(worst < size * 0.012 + v / 60 * 0.12, `${kind} ${gait}: a foot slid ${worst.toFixed(4)} m in a frame`); assert.ok(off < 0.024, `${kind} ${gait}: a standing foot is ${off.toFixed(4)} m off the ground`);
    if (gait === 'walk') assert.equal(air, 0, 'someone who walks always has a foot down'); else if (gait !== 'trot' || kind === 'horse') assert.ok(air / n > 0.04, `${kind} ${gait}: no moment in the air`);
  }
  // on a slope the feet are on it, turned or not
  const q = new Quadruped(kind, model, 0.4), ground = (x, z) => 0.12 * z + 0.05 * x; let x = 0, z = 0, h = 0.3; for (let k = 0; k < 400; k++) { const v = size * 1.1; h += 0.25 / 60; x += Math.sin(h) * v / 60; z += Math.cos(h) * v / 60; q.update(1 / 60, { x, y: ground(x, z), z, h, v, turn: 0, ground, pitch: -Math.atan(0.12 * Math.cos(h)) }); }
  for (const t of toes(q, x, z, h)) if (t.down) assert.ok(Math.abs(t.y + ground(x, z) - ground(t.x, t.z)) < size * 0.03, `${kind}: a foot is ${(t.y + ground(x, z) - ground(t.x, t.z)).toFixed(3)} m off a slope`);
}
// four beats at a walk, two at a trot, three at a canter, four at a gallop
const beats = off => new Set(off.map(v => Math.round(v * 20) % 20)).size; assert.deepEqual(['walk', 'trot', 'canter', 'gallop'].map(g => beats(GAITS4[g].off)), [4, 2, 3, 4]);
{ // it is moved with the square it is in, and its feet with it
  const s = new Stepper({ homes: [[0.1, 0.5], [-0.1, 0.5]], gaits: { walk: { off: [0, 0.5], duty: 0.6, lift: 1, bob: 1 } }, order: ['walk'], change: {}, stride: () => 1, most: 1, slow: 0.1, reach: 0.3, shuffle: 0.2, quick: 0.3, lift: 0.1 }); s.update(0.016, 3, 4, 0, 0); const [a] = s.feet, x = a.x; s.shift(-250, 0, 10); s.update(0.016, -247, 14, 0, 0); assert.ok(Math.abs(a.x - (x - 250)) < 1e-9 && a.down); }
{ // head down to graze, and the mouth reaches the grass
  const q = new Quadruped('horse', joints('horse'), 0.2); for (let k = 0; k < 600; k++) q.update(1 / 60, { x: 0, y: 0, z: 0, h: 0, v: 0, turn: 0, ground: null, graze: true }); const y = q.sk.point(q.sk.index.Head, [0, 1.42, 1.33])[1]; assert.ok(y < 0.25 && y > -0.05, `the mouth is at ${y.toFixed(2)} m`); }
for (const kind of Object.keys(BIRDS)) {
  const b = new Bird(kind, joints(kind), 0.4), s = { x: 0, y: 0, z: 0, h: 0, v: 0, ground: null, mode: 'ground' }; for (let k = 0; k < 60; k++) b.update(1 / 60, s); assert.ok(b.sk.m.every(Number.isFinite), kind);
  if (kind === 'pigeon' || kind === 'sparrow') { const tip = () => Math.abs(b.sk.point(b.sk.index.LHand, [0.004, 0.06, -0.1])[0]), shut = tip(); s.mode = 'fly'; let wide = 0; for (let k = 0; k < 90; k++) { b.update(1 / 60, s); wide = Math.max(wide, tip()); } assert.ok(wide > shut + 0.08, `${kind}: its wings stay shut`); } }
assert.ok(new Skeleton(joints('goose')).solveAll().m.every(Number.isFinite));
console.log('animals: ok');
