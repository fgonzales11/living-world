// The people of people.js, as files: every body has its three shapes on the same 22 bones, the lot stays small, each clip closes on itself, and a walk
// played by the ground covered keeps the standing foot where it is.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { sample, blend, pose, hold, rate, standingPlaces, stepGait, afoot } from '../src/people.js';

const dir = new URL('../models/people/', import.meta.url), info = JSON.parse(fs.readFileSync(new URL('people.json', dir), 'utf8')), bin = fs.readFileSync(new URL('clips.bin', dir));
const data = new Int16Array(bin.buffer, bin.byteOffset, bin.length / 2), STRIDE = 3 + info.bones.length * 4, clips = {}; for (const c of info.clips) clips[c.name] = { ...c, data: data.subarray(c.at, c.at + c.frames * STRIDE) };
assert.equal(info.bones.length, 22); assert.ok(info.people.length >= 14 && info.people.length <= 24, 'fourteen to twenty-four people');
assert.ok(info.people.some(p => p.sex === 'f') && info.people.some(p => p.sex === 'm'));
let total = 0; for (const f of fs.readdirSync(dir)) total += fs.statSync(new URL(f, dir)).size; assert.ok(total < 14.3e6, `the people weigh ${(total / 1e6).toFixed(1)} MB`);

/** The bones of a body as they are in its file, without anything being drawn. */
function bonesOf(id) {
  const glb = fs.readFileSync(new URL(id + '.glb', dir)); assert.equal(glb.toString('latin1', 0, 4), 'glTF'); const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const nodes = doc.nodes.map(n => { const o = new THREE.Object3D(); o.name = n.name; if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); return o; });
  doc.nodes.forEach((n, i) => { for (const c of n.children || []) nodes[i].add(nodes[c]); });
  const bones = doc.skins[0].joints.map(j => nodes[j]); assert.deepEqual(bones.map(b => b.name), info.bones); assert.deepEqual(doc.meshes.map(m => m.name), ['LOD0', 'LOD1', 'LOD2']);
  const triangles = doc.meshes.map(m => m.primitives.reduce((n, p) => n + doc.accessors[p.indices].count / 3, 0)); assert.ok(triangles[0] <= 10000 && triangles[1] <= 3000 && triangles[2] <= 900, `${id}: ${triangles}`);
  return { root: nodes[0], bones, doc };
}
for (const p of info.people) {
  const { doc } = bonesOf(p.id); assert.ok(p.height > 1.5 && p.height < 2, `${p.id} is ${p.height} m tall`); assert.ok(doc.materials.every(m => ['body', 'head', 'hair'].includes(m.name)));
  for (const part of ['body', 'body_n', 'head', 'head_n', ...(p.hair ? ['hair'] : [])]) assert.ok(fs.existsSync(new URL(`${p.id}_${part}.webp`, dir)), `${p.id}_${part}.webp`);
}
// each clip: turns of length one, and the last frame leads into the first no more roughly than any frame into the next
const angle = (d, a, b) => { let dot = 0; for (let k = 0; k < 4; k++) dot += d[a + k] * d[b + k]; return 2 * Math.acos(Math.min(1, Math.abs(dot) / (32767 * 32767))) * 180 / Math.PI; };
for (const c of Object.values(clips)) {
  let step = 0, seam = 0; for (let f = 0; f < c.frames; f++) for (let q = 3; q < STRIDE; q += 4) { const a = f * STRIDE + q, l = Math.hypot(c.data[a], c.data[a + 1], c.data[a + 2], c.data[a + 3]) / 32767; assert.ok(Math.abs(l - 1) < 0.01, `${c.name} frame ${f}`);
    if (c.frames > 1) { const turn = angle(c.data, a, ((f + 1) % c.frames) * STRIDE + q); if (f === c.frames - 1) seam = Math.max(seam, turn); else step = Math.max(step, turn); } }
  if (c.frames > 1) assert.ok(seam <= step * 1.5 + 1, `${c.name} jumps ${seam.toFixed(1)} degrees where it starts again (${step.toFixed(1)} between frames)`);
  if (c.kind === 'walk') assert.ok(c.speed > 0.5 && c.speed < 2, `${c.name} goes ${c.speed} m/s`); if (c.kind === 'run') assert.ok(c.speed > 2.2 && c.speed < 8);
  if (c.pace) { assert.equal(c.pace.length, c.frames); assert.ok(Math.abs(c.pace.reduce((a, b) => a + b) / c.frames - 1) < 0.01, `${c.name}: the pace averages one`); }
}
for (const sex of ['m', 'f']) for (const k of ['walk', 'stroll', 'brisk', 'run', 'sprint', 'idle', 'look', 'sit', 'talk', 'listen', 'phone', 'wait']) assert.ok(clips[`${sex}_${k}`], `${sex}_${k}`);
// blending: half way between a pose and itself is itself; all the way is the other
const A = hold(), B = hold(), W = clips.m_walk; sample(W, 0.3, A); sample(W, 0.3, B); blend(A, B, 0.5); for (let i = 0; i < STRIDE; i++) assert.ok(Math.abs(A[i] - B[i]) < 1e-3);
sample(clips.m_idle, 0.5, B); blend(A, B, 1); for (let i = 0; i < STRIDE; i++) assert.ok(Math.abs(A[i] - B[i]) < 1e-3);
// a walk over the ground, advanced by the ground covered at the clip's own pace (rate): at every moment an ankle or the ball of a foot all but stands still
// (the heel itself is no joint: for the frame or two between one foot's toe leaving and the other's sole coming down flat, a brisk walk shows some movement here)
for (const [id, name] of [['m08', 'm_walk'], ['f08', 'f_brisk'], ['bm04', 'm_stroll'], ['bf01', 'f_walk'], ['f01', 'f_stroll'], ['m04', 'm_brisk']]) {
  const body = info.people.find(p => p.id === id), { root, bones } = bonesOf(id), clip = clips[name], tall = body.hip / info.stand[body.sex], rig = { body: { tall }, bones, pelvis: bones[0], rest: bones[0].position.clone() };
  const parts = ['L Foot', 'L Toe0', 'R Foot', 'R Toe0'].map(n => bones[info.bones.indexOf(n)]), v = clip.speed * tall, dt = 1 / 120, P = hold(), at = parts.map(() => new THREE.Vector3()), was = parts.map(() => new THREE.Vector3()); let slid = 0, phase = 0, z = 0, n = 0;
  for (; phase < 1; n++) { pose(rig, sample(clip, phase, P)); root.position.z = z; root.updateMatrixWorld(true); parts.forEach((f, k) => f.getWorldPosition(at[k]));
    if (n) slid = Math.max(slid, Math.min(...parts.map((f, k) => Math.hypot(at[k].x - was[k].x, at[k].z - was[k].z))) / dt); parts.forEach((f, k) => was[k].copy(at[k])); z += v * dt; phase += v * dt / (clip.speed * clip.seconds * tall * rate(clip, phase)); }
  assert.ok(Math.abs(n * dt - clip.seconds) < 0.05 * clip.seconds, `${name}: a cycle takes ${(n * dt).toFixed(2)} s, not ${clip.seconds}`);
  assert.ok(slid < 0.3 * v + 0.05, `${name} on ${id}: the stillest ankle or toe moves at ${slid.toFixed(2)} m/s while walking ${v.toFixed(2)} m/s`);
  console.log(`  ${name} on ${id}: ${v.toFixed(2)} m/s, the stillest ankle or toe moves at most ${slid.toFixed(2)} m/s`);
}
// where people stand: on walkable ground beside a route, pairs face to face, the same each time
const town = { half: 100, walkable: (x, z) => Math.abs(x) < 90, ground: () => 0 }, routes = [{ pts: [[-80, 0], [0, 0], [80, 0]], length: 160, next: {} }, { pts: [[0, -80], [0, 80]], length: 160, next: null }];
const places = standingPlaces(routes, town); assert.ok(places.length > 4 && places.length < 30, `${places.length} places`); assert.deepEqual(places, standingPlaces(routes, town));
assert.ok(places.every(p => Math.abs(p.x) < 90 && Math.abs(p.z) < 96)); assert.ok(places.some(p => p.kind === 'phone') && !places.some(p => p.kind === 'wait'), 'who waits does so at a stop');
const talkers = places.filter(p => p.kind === 'talk'), ears = places.filter(p => p.kind === 'listen'); assert.equal(talkers.length, ears.length);
talkers.forEach((p, i) => { const q = ears[i], d = Math.hypot(q.x - p.x, q.z - p.z); assert.ok(d > 0.6 && d < 1.1); assert.ok(Math.sin(p.heading) * (q.x - p.x) + Math.cos(p.heading) * (q.z - p.z) > 0.5, 'the one who talks faces the one who listens'); });
// the one who is played, at any pace: the toe that stands (within 15 mm of the lowest a toe comes) all but stays where it is. (Measured in steps shorter
// than a sprinter's foot is down for; in a picture a thirtieth of a second long that foot is hardly seen standing at all.)
for (const [v, hz, most] of [[1.2, 60, 0.1], [2.4, 60, 0.15], [4.6, 60, 0.15], [7, 60, 0.2], [9.4, 120, 0.25]]) {
  const id = 'm08', body = info.people.find(p => p.id === id), { root, bones } = bonesOf(id), tall = body.hip / info.stand[body.sex], toes = ['L Toe0', 'R Toe0'].map(n => bones[info.bones.indexOf(n)]);
  const rig = { body: { tall, info: body }, bones, pelvis: bones[0], rest: bones[0].position.clone(), root, toes }, g = { phase: 0, brisk: 0, run: 0, sprint: 0 }, P = hold(), dt = 1 / hz, at = toes.map(() => new THREE.Vector3()), was = toes.map(() => new THREE.Vector3());
  const rec = []; let low = Infinity, cycles = 0, last = 0;
  for (let n = 0; n < hz * 8; n++) { root.position.z += v * dt; root.updateMatrixWorld(true); stepGait(g, rig, clips, v, dt, P); pose(rig, P); root.updateMatrixWorld(true); if (g.phase < last) cycles++; last = g.phase;
    toes.forEach((t, k) => { t.getWorldPosition(at[k]); if (n > hz * 2) { rec.push([at[k].y, Math.hypot(at[k].x - was[k].x, at[k].z - was[k].z) / dt]); low = Math.min(low, at[k].y); } was[k].copy(at[k]); }); }
  const out = rec.filter(r => r[0] < low + 0.015).map(r => r[1]).sort((a, b) => a - b), mid = out[out.length >> 1];
  assert.ok(mid < most, `played at ${v} m/s the standing toe slips ${mid.toFixed(2)} m/s`);
  console.log(`  played at ${v} m/s: the standing toe moves ${mid.toFixed(2)} m/s; ${(cycles * 2 / 8 * 60).toFixed(0)} steps a minute of ${(v * 8 / cycles / 2).toFixed(2)} m`);
}
// nobody stands in the road: a place counts only if it and half a metre round it is pavement, plaza, path or park (a road west of x = 0 here)
{ const town = { kind: (x, z) => x < 0 ? 16 : 12 }; assert.ok(!afoot(town, -1, 0)); assert.ok(!afoot(town, 0.3, 0)); assert.ok(afoot(town, 0.45, 0, 0.4)); assert.ok(afoot(town, 0.6, 0)); assert.ok(afoot({}, -5, 0)); }
console.log(`People: ${info.people.length} bodies, ${Object.keys(clips).length} clips, ${(total / 1e6).toFixed(1)} MB; clips close, feet hold`);
