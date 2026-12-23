// The people of people.js, as files: every body has its three shapes on the same 22 bones, the lot stays small, each clip closes on itself, and a walk
// played by the ground covered keeps the standing foot where it is.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { sample, blend, pose, hold } from '../src/people.js';

const dir = new URL('../models/people/', import.meta.url), info = JSON.parse(fs.readFileSync(new URL('people.json', dir), 'utf8')), bin = fs.readFileSync(new URL('clips.bin', dir));
const data = new Int16Array(bin.buffer, bin.byteOffset, bin.length / 2), STRIDE = 3 + info.bones.length * 4, clips = {}; for (const c of info.clips) clips[c.name] = { ...c, data: data.subarray(c.at, c.at + c.frames * STRIDE) };
assert.equal(info.bones.length, 22); assert.ok(info.people.length >= 10 && info.people.length <= 14, 'ten to fourteen people');
assert.ok(info.people.some(p => p.sex === 'f') && info.people.some(p => p.sex === 'm'));
let total = 0; for (const f of fs.readdirSync(dir)) total += fs.statSync(new URL(f, dir)).size; assert.ok(total < 14e6, `the people weigh ${(total / 1e6).toFixed(1)} MB`);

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
  if (c.kind === 'walk') assert.ok(c.speed > 0.5 && c.speed < 2, `${c.name} goes ${c.speed} m/s`); if (c.kind === 'run') assert.ok(c.speed > 2.2 && c.speed < 5);
}
for (const sex of ['m', 'f']) for (const k of ['walk', 'stroll', 'brisk', 'run', 'idle', 'look', 'sit']) assert.ok(clips[`${sex}_${k}`], `${sex}_${k}`);
// blending: half way between a pose and itself is itself; all the way is the other
const A = hold(), B = hold(), W = clips.m_walk; sample(W, 0.3, A); sample(W, 0.3, B); blend(A, B, 0.5); for (let i = 0; i < STRIDE; i++) assert.ok(Math.abs(A[i] - B[i]) < 1e-3);
sample(clips.m_idle, 0.5, B); blend(A, B, 1); for (let i = 0; i < STRIDE; i++) assert.ok(Math.abs(A[i] - B[i]) < 1e-3);
// a walk over the ground: at every moment an ankle or the ball of a foot all but stands still (the heel itself is no joint, so a brisk heel strike shows as a little movement)
for (const [id, name] of [['m08', 'm_walk'], ['f08', 'f_brisk'], ['bm04', 'm_stroll'], ['bf01', 'f_walk']]) {
  const body = info.people.find(p => p.id === id), { root, bones } = bonesOf(id), clip = clips[name], tall = body.hip / info.stand[body.sex], rig = { body: { tall }, bones, pelvis: bones[0], rest: bones[0].position.clone() };
  const parts = ['L Foot', 'L Toe0', 'R Foot', 'R Toe0'].map(n => bones[info.bones.indexOf(n)]), v = clip.speed * tall, n = 120, P = hold(), at = parts.map(() => new THREE.Vector3()), was = parts.map(() => new THREE.Vector3()); let slid = 0;
  for (let i = 0; i <= n; i++) { pose(rig, sample(clip, i / n, P)); root.position.z = v * i / n * clip.seconds; root.updateMatrixWorld(true); parts.forEach((f, k) => f.getWorldPosition(at[k]));
    if (i) slid = Math.max(slid, Math.min(...parts.map((f, k) => Math.hypot(at[k].x - was[k].x, at[k].z - was[k].z))) / (clip.seconds / n)); parts.forEach((f, k) => was[k].copy(at[k])); }
  assert.ok(slid < 0.3 * v + 0.05, `${name} on ${id}: at some moment no heel or toe stands still: the stillest moves at ${slid.toFixed(2)} m/s while walking ${v.toFixed(2)} m/s`);
  console.log(`  ${name} on ${id}: ${v.toFixed(2)} m/s, the stillest heel or toe moves at most ${slid.toFixed(2)} m/s`);
}
console.log(`People: ${info.people.length} bodies, ${Object.keys(clips).length} clips, ${(total / 1e6).toFixed(1)} MB; clips close, feet hold`);
