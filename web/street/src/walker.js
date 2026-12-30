// The one who walks, until a character of one's own is opened: a person in a rain jacket with a small rucksack, 1.74 m tall, whose legs and arms swing
// with the ground that goes by. Everything is built here (no model, no licence to carry). Faces +z, stands on y = 0.
import * as THREE from 'three';

const RAIN_JACKET = { jacket: '#d9632f', seam: '#a84a22', trousers: '#2f3a47', skin: '#c98f6c', hair: '#2a211c', shoe: '#ebe8e0', bag: '#37423c', strap: '#222a26' };
/** How one sits: where the hips are (metres, from the foot of the mount) and how the joints are bent (radians). */
export const SEATS = {
  motorcycle: { x: 0, y: 0.87, z: -0.27, apart: 0.24, in: 0, hip: -1.12, knee: 1.5, foot: -0.3, shoulder: -0.98, arms: 0.16, elbow: -0.42, chest: 0.3, head: -0.2 },
  car: { x: 0, y: 0.57, z: -0.44, apart: 0.1, in: 0.05, hip: -1.5, knee: 0.42, foot: 0.1, shoulder: -0.85, arms: -0.14, elbow: -0.5, chest: -0.16, head: 0.1 },
  spacecar: { x: 0, y: 0.56, z: -0.06, apart: 0.09, in: 0.04, hip: -1.42, knee: 0.5, foot: 0.25, shoulder: -1, arms: -0.1, elbow: -0.75, chest: -0.42, head: 0.3 },
  horse: { x: 0, y: 1.55, z: -0.1, apart: 0.62, in: 0.52, hip: -0.62, knee: 0.86, foot: -0.4, shoulder: -0.42, arms: -0.02, elbow: -0.98, chest: 0.06, head: -0.02 },
};
/** colors: other clothes; pack: the rucksack and hood; dress(parts): adds to the figure or changes it (rider.js). */
export function makeWalker({ jointsOnly = false, colors = {}, pack = true, dress = null } = {}) {
  const group = new THREE.Group();
  const joint = (parent, x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const hips = joint(group, 0, 0.9), chest = joint(hips, 0, 0.05), head = joint(chest, 0, 0.66, 0.012);
  const legs = [-1, 1].map(s => {
    const hip = joint(hips, s * 0.082, -0.02), knee = joint(hip, 0, -0.42), foot = joint(knee, 0, -0.4);
    return { hip, knee, foot, s };
  });
  const arms = [-1, 1].map(s => {
    const shoulder = joint(chest, s * 0.2, 0.41), elbow = joint(shoulder, 0, -0.27);
    shoulder.rotation.z = s * 0.1;
    return { shoulder, elbow, s };
  });

  if (!jointsOnly) {
    const K = { ...RAIN_JACKET, ...colors };
    const mat = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
    const jacket = mat(K.jacket, 0.62), seam = mat(K.seam, 0.7), trousers = mat(K.trousers, 0.88), skin = mat(K.skin, 0.7), hair = mat(K.hair, 0.92), eye = K.eye ? mat(K.eye, 0.4) : hair, shoe = mat(K.shoe, 0.7), bag = mat(K.bag, 0.86), strap = mat(K.strap, 0.8);
    const add = (parent, geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; m.castShadow = true; parent.add(m); return m; };
    const limb = (r0, r1, len) => { const g = new THREE.CylinderGeometry(r0, r1, len, 12); g.translate(0, -len / 2, 0); return g; }, ball = (r) => new THREE.SphereGeometry(r, 16, 12);

    add(hips, ball(0.155), trousers, 0, 0, 0, 1.08, 0.75, 0.82);
    // the jacket: a turned shape, wide at the hem and the shoulders, flattened front to back
    add(chest, new THREE.LatheGeometry([[0.001, -0.1], [0.172, -0.1], [0.178, -0.06], [0.165, 0.06], [0.172, 0.2], [0.186, 0.33], [0.17, 0.42], [0.1, 0.485], [0.062, 0.5], [0.001, 0.5]].map(p => new THREE.Vector2(...p)), 24), jacket, 0, 0, 0, 1.06, 1, 0.7);
    add(chest, new THREE.TorusGeometry(0.175, 0.011, 6, 28), seam, 0, -0.095, 0, 1.06, 0.7, 1, Math.PI / 2); add(chest, new THREE.BoxGeometry(0.012, 0.5, 0.012), seam, 0, 0.17, 0.124);
    if (pack) {
    add(chest, new THREE.TorusGeometry(0.07, 0.034, 8, 18), jacket, 0, 0.5, -0.015, 1.1, 1, 1, Math.PI / 2 - 0.25);                                  // the hood, lying on the back of the neck
    add(chest, new THREE.CapsuleGeometry(0.115, 0.17, 6, 14), bag, 0, 0.24, -0.175, 1.05, 1, 0.66); add(chest, new THREE.CapsuleGeometry(0.06, 0.09, 4, 10), bag, 0, 0.16, -0.255, 1.25, 1, 0.5);
    for (const s of [-1, 1]) { const a = add(chest, new THREE.TorusGeometry(0.155, 0.014, 6, 18, Math.PI), strap, s * 0.105, 0.26, -0.01, 1, 1, 1); a.rotation.set(0, Math.PI / 2, Math.PI / 2 - Math.PI / 2); a.scale.set(0.86, 1.2, 1); }
    }
    add(chest, new THREE.CylinderGeometry(0.05, 0.056, 0.12, 10), skin, 0, 0.53, 0);
    add(head, ball(0.108), skin, 0, 0.012, 0, 0.88, 1.12, 0.98); add(head, new THREE.SphereGeometry(0.117, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hair, 0, 0.026, -0.014, 0.93, 1.08, 1, -0.42);
    add(head, new THREE.ConeGeometry(0.016, 0.034, 6), skin, 0, -0.004, 0.112, 1, 1, 1, 0.9); for (const s of [-1, 1]) { add(head, ball(0.02), skin, s * 0.096, 0, -0.005, 0.5, 1.1, 0.8); add(head, ball(0.0085), eye, s * 0.036, 0.018, 0.1); }
    for (const { hip, knee, foot } of legs) {
      add(hip, limb(0.083, 0.06, 0.43), trousers);
      add(knee, ball(0.06), trousers); add(knee, limb(0.059, 0.05, 0.38), trousers);
      add(foot, new THREE.CapsuleGeometry(0.043, 0.15, 4, 10), shoe, 0, -0.012, 0.052, 1.05, 1, 1, Math.PI / 2);
      add(foot, new THREE.BoxGeometry(0.086, 0.018, 0.235), strap, 0, -0.051, 0.052);
    }
    for (const { shoulder, elbow } of arms) {
      add(shoulder, ball(0.064), jacket); add(shoulder, limb(0.06, 0.05, 0.28), jacket);
      add(elbow, ball(0.05), jacket); add(elbow, limb(0.05, 0.042, 0.23), jacket);
      add(elbow, ball(0.042), skin, 0, -0.265, 0.006, 0.8, 1.25, 1);
    }
    dress?.({ add, joint, limb, ball, mat, group, hips, chest, head, legs, arms, materials: { jacket, seam, trousers, skin, hair, shoe, strap } });
  }

  let phase = 0, stride = 0, lean = 0, breath = 0;
  /** speed: metres a second over the ground; air: off the ground; seat: 0 on foot to 1 in the saddle; steer: how far the bars are turned; pose: how one sits (SEATS). */
  function update(dt, speed, air = false, seat = 0, steer = 0, pose = SEATS.motorcycle) {
    if (seat) speed *= 1 - seat;
    const ease = 1 - Math.exp(-dt * 11), want = Math.min(1, speed / 1.2), run = Math.min(1, Math.max(0, (speed - 5) / 4));
    stride += (want - stride) * ease; lean += (run - lean) * ease; breath += dt; phase += dt * speed / (0.42 + run * 0.12 + Math.min(speed, 5) * 0.05);
    const swing = stride * (0.56 + lean * 0.36);
    for (const { hip, knee, foot, s } of legs) { const p = phase + (s > 0 ? Math.PI : 0), a = Math.sin(p), lift = Math.max(0, Math.cos(p));
      hip.rotation.x = air ? -0.5 + s * 0.35 : -a * swing - lean * 0.12; knee.rotation.x = air ? 0.9 : lift * stride * (0.95 + lean * 0.6) + 0.04; foot.rotation.x = air ? 0.4 : -(hip.rotation.x + knee.rotation.x) * 0.55; }
    for (const { shoulder, elbow, s } of arms) { const a = Math.sin(phase + (s > 0 ? Math.PI : 0)); shoulder.rotation.x = air ? -0.7 : a * swing * 0.8 + 0.03; elbow.rotation.x = -(0.16 + stride * 0.2 + lean * 1.05); }
    chest.rotation.set(lean * 0.2 + stride * 0.035, Math.sin(phase) * stride * 0.1, 0); head.rotation.x = -lean * 0.15; chest.scale.setScalar(1 + Math.sin(breath * 1.7) * 0.004 * (1 - stride));
    hips.position.y = 0.9 - stride * (0.028 + lean * 0.03) + Math.abs(Math.cos(phase)) * stride * (0.03 + lean * 0.035);
    const to = (o, k, v) => { o[k] += (v - o[k]) * seat; };                  // in the saddle: thighs along the tank, feet on the pegs, hands on the bars
    hips.position.x = pose.x * seat; hips.position.z = pose.z * seat; to(hips.position, 'y', pose.y);
    for (const { hip, knee, foot, s } of legs) { hip.rotation.z = s * pose.apart * seat; knee.rotation.z = -s * pose.in * seat; to(hip.rotation, 'x', pose.hip); to(knee.rotation, 'x', pose.knee); to(foot.rotation, 'x', pose.foot); }
    for (const { shoulder, elbow, s } of arms) { to(shoulder.rotation, 'x', pose.shoulder - s * steer * 0.22); shoulder.rotation.z = s * (0.1 + pose.arms * seat); to(elbow.rotation, 'x', pose.elbow + s * steer * 0.2); }
    if (seat) { to(chest.rotation, 'x', pose.chest); to(chest.rotation, 'y', 0); to(head.rotation, 'x', pose.head); }
  }
  update(0, 0); return { group, update, joints: { hips, chest, head, legs, arms } };
}
