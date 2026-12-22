// Who goes about in the 'code' style: Wren, a night courier, and the Moth, an electric motorcycle. Both are this project's own designs and are built
// here from simple shapes. Wren: a short quilted coat in burnt orange, a teal scarf, wide pale trousers, silver curls, and a round cream helmet that is
// left on the bars when walking. The Moth: a tall, short machine with a cream battery case, plain disc wheels ringed in amber, two square lamps and a
// courier's box. Both face +z and stand on y = 0.
import * as THREE from 'three';
import { makeWalker } from './walker.js';
import { keepClear } from './style/code-look.js';

const AMBER = '#ffb347';
const glow = (color, k) => new THREE.MeshStandardMaterial({ color: '#1a1410', emissive: color, emissiveIntensity: k, roughness: 0.5 });
const guard = root => { const seen = new Set(); root.traverse(o => { if (o.isMesh && !seen.has(o.material)) { seen.add(o.material); keepClear(o.material); } }); return root; };

function helmet() {
  const g = new THREE.Group(), add = (geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
  const shell = new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.32 }), teal = new THREE.MeshStandardMaterial({ color: '#1f7f86', roughness: 0.4 });
  add(new THREE.SphereGeometry(0.152, 24, 18), shell, 0, 0.02, -0.004, 0.94, 1.02, 1.04);
  add(new THREE.SphereGeometry(0.156, 24, 10, Math.PI * 0.05, Math.PI * 0.9, Math.PI * 0.36, Math.PI * 0.25), glow(AMBER, 0.55), 0, 0.022, 0, 0.95, 1.02, 1.05);     // the visor (a sphere's longitude starts at -x and passes +z)
  add(new THREE.TorusGeometry(0.153, 0.012, 6, 28, Math.PI), teal, 0, 0.022, -0.004, 1, 1.03, 1).rotation.y = Math.PI / 2;                 // a stripe from brow to nape
  return g;
}

export function makeRider() {
  let lid, curls;
  const body = makeWalker({ pack: false, colors: { jacket: '#d4552a', seam: '#f0dfbd', trousers: '#a79d8a', skin: '#7d4e35', hair: '#c9ccd4', eye: '#1c1512', shoe: '#1f7f86', strap: '#efe6d2' },
    dress({ add, ball, mat, chest, head, legs, arms, materials }) {
      const scarf = mat('#1f8a90', 0.9), band = glow(AMBER, 1.1);
      for (const [y, r] of [[0.03, 0.176], [0.14, 0.178], [0.25, 0.188], [0.35, 0.188]]) add(chest, new THREE.TorusGeometry(r, 0.03, 8, 28), materials.jacket, 0, y, 0, 1.08, 0.74, 1, Math.PI / 2);   // the quilting
      add(chest, new THREE.TorusGeometry(0.082, 0.042, 8, 20), scarf, 0, 0.51, 0.004, 1.1, 1, 1, Math.PI / 2 + 0.12);
      for (const [x, y, rz] of [[0.05, 0.34, 0.16], [0.105, 0.3, 0.3]]) add(chest, new THREE.BoxGeometry(0.07, 0.34, 0.018), scarf, x, y, -0.172).rotation.z = rz;       // its two ends, down the back
      add(chest, new THREE.BoxGeometry(0.3, 0.034, 0.012), band, 0, 0.19, -0.168); add(chest, new THREE.BoxGeometry(0.3, 0.034, 0.012), band, 0, 0.19, 0.166);
      for (const { hip, knee } of legs) { add(hip, new THREE.CylinderGeometry(0.095, 0.1, 0.36, 12), materials.trousers, 0, -0.2, 0); add(knee, new THREE.CylinderGeometry(0.094, 0.078, 0.29, 12), materials.trousers, 0, -0.17, 0); add(knee, ball(0.097), materials.trousers, 0, -0.005, 0); }
      for (const { elbow } of arms) add(elbow, new THREE.TorusGeometry(0.05, 0.012, 6, 16), band, 0, -0.17, 0, 1, 1, 1, Math.PI / 2);
      curls = new THREE.Group(); head.add(curls);
      for (let i = 0; i < 34; i++) { const t = i / 34, y = 1 - t * 1.25, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 0.45 && y < 0.45) continue; add(curls, ball(0.036), materials.hair, x * 0.108, 0.035 + y * 0.122, z * 0.112 - 0.012); }
      lid = helmet(); head.add(lid);
    } });
  guard(body.group);
  return { ...body, helmetOn(on) { lid.visible = on; curls.visible = !on; } };
}

export function makeMoth() {
  const group = new THREE.Group(), std = (color, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const cream = std('#efe6d2', 0.34), teal = std('#1f7f86', 0.42), dark = std('#23272a', 0.7), steel = std('#8f989c', 0.36, 0.7), tyre = std('#15171a', 0.92), saddle = std('#7a4a2c', 0.7), box = std('#d4552a', 0.55), ring = glow(AMBER, 2.4), lampOn = glow('#fff0cf', 7), tail = glow('#ff4a2a', 3.2);
  const put = (parent, geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m; };
  const block = (w, h, d, r) => { const s = new THREE.Shape(), x = d / 2 - r, y = h / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const b = Math.min(0.025, w / 5), g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -(w - b * 2) / 2); g.rotateY(-Math.PI / 2); return g; };      // seen from the side: z along, y up
  const rod = (parent, a, b, r, material) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = put(parent, new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), material, 0, 0, 0); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; };
  const R = 0.335, wheel = (parent, x, y, z) => { const w = new THREE.Group(); w.position.set(x, y, z); parent.add(w);
    put(w, new THREE.TorusGeometry(R - 0.062, 0.062, 12, 36), tyre, 0, 0, 0, 0, Math.PI / 2); put(w, new THREE.CylinderGeometry(0.222, 0.222, 0.05, 32), teal, 0, 0, 0, 0, 0, Math.PI / 2); put(w, new THREE.CylinderGeometry(0.05, 0.05, 0.13, 14), steel, 0, 0, 0, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) { put(w, new THREE.TorusGeometry(0.205, 0.009, 6, 36), ring, s * 0.032, 0, 0, 0, Math.PI / 2); for (let k = 0; k < 3; k++) { const a = k * 2.094; put(w, new THREE.CylinderGeometry(0.036, 0.036, 0.012, 12), dark, s * 0.028, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0, 0, Math.PI / 2); } }
    return w; };
  const rear = wheel(group, 0, R, -0.7);
  put(group, block(0.25, 0.36, 0.56, 0.1), cream, 0, 0.55, 0.02); put(group, block(0.27, 0.07, 0.4, 0.03), teal, 0, 0.56, 0.02); put(group, block(0.16, 0.12, 0.5, 0.05), dark, 0, 0.35, -0.02);   // battery case, its band, the sump
  for (const s of [-1, 1]) { for (let k = 0; k < 4; k++) put(group, new THREE.BoxGeometry(0.012, 0.028, 0.028), ring, s * 0.139, 0.56, -0.12 + k * 0.09); rod(group, [s * 0.09, 0.36, -0.2], [s * 0.09, R, -0.7], 0.026, steel); rod(group, [s * 0.1, 0.72, -0.24], [s * 0.1, 0.42, -0.62], 0.018, steel); rod(group, [s * 0.1, 0.4, -0.02], [s * 0.24, 0.4, -0.02], 0.016, steel); }
  put(group, block(0.2, 0.13, 0.36, 0.06), cream, 0, 0.77, 0.17); put(group, block(0.27, 0.085, 0.58, 0.04), saddle, 0, 0.8, -0.27);
  put(group, block(0.36, 0.28, 0.32, 0.05), box, 0, 0.99, -0.76); put(group, block(0.37, 0.03, 0.33, 0.012), cream, 0, 1.06, -0.76); rod(group, [0, 0.76, -0.4], [0, 0.84, -0.86], 0.03, steel); put(group, new THREE.BoxGeometry(0.26, 0.03, 0.02), tail, 0, 0.9, -0.935);
  for (const s of [-1, 1]) for (const [w, h, y, a] of [[0.1, 0.045, 1.0, 0.45], [0.07, 0.035, 0.96, -0.4]]) put(group, new THREE.BoxGeometry(w, h, 0.012), cream, s * 0.055, y, -0.932, 0, 0, s * a);   // a moth on the box
  // everything that turns with the bars
  const fork = new THREE.Group(); fork.position.set(0, 0.86, 0.4); group.add(fork); const front = wheel(fork, 0, R - 0.86, 0.34);
  for (const s of [-1, 1]) { rod(fork, [s * 0.085, R - 0.86, 0.34], [s * 0.085, 0.12, -0.02], 0.022, steel); rod(fork, [0, 0.13, -0.02], [s * 0.3, 0.2, -0.06], 0.014, dark); rod(fork, [s * 0.3, 0.2, -0.06], [s * 0.42, 0.19, -0.1], 0.021, saddle); put(fork, new THREE.BoxGeometry(0.1, 0.1, 0.05), dark, s * 0.075, 0.02, 0.11); put(fork, new THREE.BoxGeometry(0.076, 0.076, 0.02), lampOn, s * 0.075, 0.02, 0.137); }
  put(fork, block(0.12, 0.03, 0.36, 0.014), cream, 0, R - 0.86 + 0.37, 0.33, 0.1);
  const stand = rod(group, [0.1, 0.34, -0.1], [0.25, 0.02, -0.16], 0.013, steel), lid = helmet(); lid.position.set(-0.3, 1.04, 0.3); lid.rotation.set(0.5, 0.4, 0.3); group.add(lid);
  guard(group); group.name = 'Moth';
  return { group, parked(on) { stand.visible = lid.visible = on; }, update(distance, steer) { rear.rotation.x += distance / R; front.rotation.x += distance / R; fork.rotation.y = -steer * 0.42; } };
}
