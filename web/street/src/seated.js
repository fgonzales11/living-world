// People sitting in the vehicles: a few of the bodies of people.js (models/people), put once into the sitting pose with their hands forward as on a wheel, and
// kept as plain shapes that the fleet of vehicles.js draws as instances: no bones move, no file holds them twice. Their far shape (900 triangles) is used;
// beyond the distance at which a car shows who drives it, nobody is drawn.
import * as THREE from 'three';
import { loadLibrary, loadBody, sample, hold, pose } from './people.js';

const WHO = ['m04', 'f08', 'bm02', 'f02'];                                   // the ones who drive, shared by all vehicles
const HANDS = [0.17, 0.3, 0.4];                                              // where a hand holds the wheel: to its side, above and before the hips, metres
const FEET = [0.13, -0.19, 0.72];                                             // and where a foot rests
export const CUTS = [-0.06, 0, 0.04, 0.08, 0.12, 0.16, 0.3];                                     // how far below the hips a figure is kept, metres: from the trunk alone to all but the feet
const REACH = 0.45;                                                           // how far before the hips the legs are kept: to the knees
let seated = null;

/** One body as still shapes, one for each of CUTS: [{ c, parts: [{ geometry, material }] }], the hips at the origin, looking along +z. */
async function seat(lib, id) {
  const body = await loadBody(lib, id), root = new THREE.Group(), pelvis = body.pelvis.clone(true), by = {}; pelvis.traverse(b => { by[b.name] = b; }); root.add(pelvis);
  const bones = body.names.map(n => by[n]), skeleton = new THREE.Skeleton(bones, body.inverses), rig = { body, bones, pelvis, rest: pelvis.position.clone() };
  pose(rig, sample(lib.clips[body.info.sex + '_sit'] || lib.clips.m_sit, 0, hold())); root.updateMatrixWorld(true);
  const hip = new THREE.Vector3().setFromMatrixPosition(pelvis.matrixWorld), a = new THREE.Vector3(), b = new THREE.Vector3(), at = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), wq = new THREE.Quaternion();
  for (const [side, k] of [['L', 1], ['R', -1]]) {                             // each arm turned at shoulder and elbow, a few times over, until the hand is where the wheel is
    for (const [end, chain, goal] of [[by[side + '_Hand'], [by[side + '_Forearm'], by[side + '_UpperArm']], new THREE.Vector3(hip.x + k * HANDS[0], hip.y + HANDS[1], hip.z + HANDS[2])],
      [by[side + '_Foot'], [by[side + '_Calf'], by[side + '_Thigh']], new THREE.Vector3(hip.x + k * FEET[0], hip.y + FEET[1], hip.z + FEET[2])]]) {     // and the legs out before the seat, as a car leaves room for
      if (!end) continue;
      for (let n = 0; n < 12; n++) for (const bone of chain) { if (!bone) continue; root.updateMatrixWorld(true);
        at.setFromMatrixPosition(bone.matrixWorld); a.setFromMatrixPosition(end.matrixWorld).sub(at).normalize(); b.copy(goal).sub(at).normalize(); q.setFromUnitVectors(a, b);
        bone.getWorldQuaternion(wq); bone.parent.getWorldQuaternion(pq); bone.quaternion.copy(pq.invert().multiply(q).multiply(wq)); }
    }
  }
  root.updateMatrixWorld(true); skeleton.update(); const levels = CUTS.map(c => ({ c, parts: [] })), cloth = body.cloth(), v = new THREE.Vector3();
  for (const p of body.lods[2]) { const material = p.kind === 'body' ? cloth : body.materials[p.kind]; if (!material) continue;
    const m = new THREE.SkinnedMesh(p.geometry, material); m.bind(skeleton, new THREE.Matrix4()); m.updateMatrixWorld(true); const n = p.geometry.attributes.position.count, flat = new Float32Array(n * 3), index = p.geometry.index.array;
    for (let i = 0; i < n; i++) m.getVertexPosition(i, v).sub(hip).toArray(flat, i * 3);
    for (const level of levels) {                                            // nobody sees feet in a car: what would hang below its floor is left out, as much as the kind of car asks
      const keep = []; for (let i = 0; i < index.length; i += 3) { let in_ = true; for (let j = 0; j < 3; j++) { const o = index[i + j] * 3, y = flat[o + 1]; if (y < -level.c || (y < 0.1 && (flat[o + 2] > REACH || Math.abs(flat[o]) > 0.24))) in_ = false; } if (in_) keep.push(index[i], index[i + 1], index[i + 2]); }   // (and below the arms nothing beyond the knees or wider than the seat: there a car has its wheel arches)
      if (!keep.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(flat, 3)); if (p.geometry.attributes.uv) g.setAttribute('uv', p.geometry.attributes.uv); g.setIndex(keep); g.computeVertexNormals(); g.computeBoundingSphere();
      level.parts.push({ geometry: g, material, mat: 'seated', id: id + p.kind + level.c }); } }
  return levels;
}
/** The lowest a seated figure may reach, above the road, in a vehicle whose seat (the hips) is at y: the shape of it that stays above low, and is kept no further below the hips than most. */
export const cutFor = (levels, y, low, most = 9) => { let best = levels[0]; for (const l of levels) if (y - l.c >= low && l.c <= most) best = l; return best.parts; };
/** The seated ones, once: resolves to a list of bodies, each a list of parts. Those that fail to come are left out. */
export function loadSeated() {
  return seated ??= loadLibrary().then(lib => Promise.all(WHO.filter(id => lib.people.some(p => p.id === id)).map(id => seat(lib, id).catch(() => null)))).then(list => list.filter(Boolean));
}
