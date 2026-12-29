// The horse one rides, as it is drawn once its model is there: Rocketbox's saddled bay (animal-models.js) moved by creatures.js. Until then it moves as Juniper of mounts.js does but is not
// drawn (Juniper was seen first and then replaced); if the model cannot be had, Juniper is the horse. It answers to the same calls: { group, parked(on), update(distance, turn, dt, air), lift, rock }.
import * as THREE from 'three';
import { loadAnimal, Herd, coat, mane } from './animal-models.js';
import { Quadruped } from './creatures.js';
import { spring } from './gaits.js';
import { quality } from './style/quality.js';

const BIT = [[0.066, 1.476, 1.262], [-0.066, 1.476, 1.262]], HANDS = [[0.15, 1.665, 0.29], [-0.15, 1.665, 0.29]], PARTS = 10;
/** Two straps from the bit to the hands of whoever rides, drawn anew as the head moves. */
function straps() {
  const n = PARTS + 1, geometry = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3), out = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3), index = []; at.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('position', at); geometry.setAttribute('normal', out);
  for (const o of [0, n * 2]) for (let k = 0; k < PARTS; k++) { const a = o + k * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } geometry.setIndex(index); for (let i = 0; i < n * 4; i++) out.setXYZ(i, i < n * 2 ? 0.9 : -0.9, 0.4, 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#1d1a18', roughness: 0.55, side: THREE.DoubleSide })); mesh.name = 'Reins'; mesh.frustumCulled = false; mesh.castShadow = true;
  return { mesh, draw(ends, hands, sag) { let i = 0; ends.forEach((a, s) => { const b = hands[s]; for (let k = 0; k <= PARTS; k++) { const t = k / PARTS, x = a[0] + (b[0] - a[0]) * t + (s ? -1 : 1) * 0.05 * Math.sin(Math.PI * t), y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), z = a[2] + (b[2] - a[2]) * t; at.setXYZ(i++, x, y + 0.009, z); at.setXYZ(i++, x, y - 0.009, z); } }); at.needsUpdate = true; } };
}

export function makeHorse(juniper) {
  const { group } = juniper, plain = [...group.children], old = new THREE.Group(), sway = { value: new THREE.Vector3() }, time = { value: 0 }, swing = [{ x: 0, v: 0 }, { x: 0, v: 0 }], place = new THREE.Vector3(), one = new THREE.Matrix4(), s = { x: 0, y: 0, z: 0, h: 0, v: 0, turn: 0, ground: null, air: false, graze: false };
  old.name = 'Horse of simple shapes'; old.visible = false; old.add(...plain); group.add(old);   // not seen while the horse is on its way (it was seen to turn into it); shown only if the horse does not come
  let real = null, ready = null, resting = true;
  const mount = { group, lift: 0, rock: 0,
    parked(on) { resting = on; juniper.parked(on); s.graze = on; },
    /** dress(group): what is still to be done to the picture before it is shown; it may take its time. */
    whenReal(dress) { ready = dress; },
    update(distance, turn, dt = 0, air = false) {
      if (!real) { juniper.update(distance, turn, dt, air); mount.lift = juniper.lift; mount.rock = juniper.rock; return; }
      const p = group.position, h = group.rotation.y, { beast, herd, reins } = real; if (p.y < -400) return;
      // brought from elsewhere, or into the next square: the feet come along
      const jx = p.x - place.x - Math.sin(h) * distance, jz = p.z - place.z - Math.cos(h) * distance; if (Math.hypot(jx, jz) > 1.2) { if (Math.cos(h - s.h) > 0.9) beast.step.shift(jx, 0, jz); else beast.step.place(p.x, p.z, h); } place.copy(p);
      Object.assign(s, { x: p.x, z: p.z, h, v: dt > 0 ? distance / dt : 0, turn, air }); beast.update(dt, s); time.value += dt;
      const sk = beast.sk, seat = sk.point(sk.index.Spine1, SADDLE, seatAt); mount.lift = seat[1] - SADDLE[1]; mount.rock = beast.rock;
      if (dt > 0) { const v = Math.min(12, Math.abs(s.v)); sway.value.set(spring(swing[0], turn * 0.03, dt, 60, 7), spring(swing[1], -beast.y.v * 0.05 + v * 0.0022, dt, 90, 8), -v * 0.0075); }
      const near = quality.lite ? 1 : 0; herd.begin(); herd.put(sk, one, near); herd.end(); for (const l of herd.levels) { const loop = l.meshes.find(m => m.material.name === 'reins'); if (loop) loop.visible = resting && l.n > 0; }
      reins.mesh.visible = !resting; if (!resting) { const head = sk.index.Head, a = BIT.map((q, i) => sk.point(head, q, bits[i])); HANDS.forEach((q, i) => { hands[i][0] = q[0]; hands[i][1] = q[1] + mount.lift; hands[i][2] = q[2]; }); reins.draw(a, hands, 0.05 + 0.04 * (1 - beast.haste)); }
    } };
  const SADDLE = [0, 1.52, -0.06], seatAt = [0, 0, 0], bits = [[0, 0, 0], [0, 0, 0]], hands = [[0, 0, 0], [0, 0, 0]];
  loadAnimal('horse', { small: quality.lite }).then(async model => {
    const herd = new Herd(model, 1, { dress: (m, name) => name === 'coat' ? coat(m, { fine: 520, deep: 0.22, legs: 0.8 }) : name === 'hair' ? mane(m, sway, time) : m }), beast = new Quadruped('horse', model.joints, Math.random()), reins = straps(), stage = new THREE.Group(); stage.add(herd.group, reins.mesh); stage.name = 'Horse';
    beast.step.place(group.position.x, group.position.z, group.rotation.y); s.h = group.rotation.y; place.copy(group.position); try { await ready?.(stage); } catch { /* it is drawn all the same */ }
    group.remove(old); for (const o of plain) { o.traverse(q => { if (q.isMesh) { q.geometry.dispose(); [q.material].flat().forEach(m => m.dispose()); } }); }
    group.add(stage); real = { beast, herd, reins }; mount.update(0, 0, 0);
  }).catch(e => { old.visible = true; console.warn('The horse stays as it was:', e.message); });
  return mount;
}
