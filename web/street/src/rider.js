// Who goes about in the 'code' style: Wren, a night courier, and the Moth, an electric motorcycle. Both are this project's own designs and are built
// here from simple shapes. Wren: riding gear in matte charcoal with plates of brushed silver on shoulders, chest, spine, elbows and knees, silver curls, and
// a round charcoal helmet with a silver crest that is left on the bars when walking. The Moth: a tall, short machine, black, with silver bands, plain disc
// wheels ringed in cool light, two square lamps and a courier's box. Both face +z and stand on y = 0.
import * as THREE from 'three';
import { makeWalker } from './walker.js';
import { keepClear } from './style/code-look.js';

const LIGHT = '#dfe9f2', CHARCOAL = '#3d4147', SILVER = '#8b9299';
export const glow = (color, k) => new THREE.MeshStandardMaterial({ color: '#14171a', emissive: color, emissiveIntensity: k, roughness: 0.5 });
export const guard = root => { const seen = new Set(); root.traverse(o => { if (o.isMesh && !seen.has(o.material)) { seen.add(o.material); keepClear(o.material); } }); return root; };

export function helmet() {
  const g = new THREE.Group(), add = (geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
  const shell = new THREE.MeshStandardMaterial({ color: CHARCOAL, roughness: 0.6 }), silver = new THREE.MeshStandardMaterial({ color: SILVER, roughness: 0.34, metalness: 0.45 });
  add(new THREE.SphereGeometry(0.152, 24, 18), shell, 0, 0.02, -0.004, 0.94, 1.02, 1.04);
  add(new THREE.SphereGeometry(0.156, 24, 10, Math.PI * 0.05, Math.PI * 0.9, Math.PI * 0.36, Math.PI * 0.25), glow('#5c6b78', 0.22), 0, 0.022, 0, 0.95, 1.02, 1.05);     // the visor (a sphere's longitude starts at -x and passes +z)
  for (const x of [-0.034, 0.034]) add(new THREE.TorusGeometry(0.15, 0.011, 6, 28, Math.PI), silver, x, 0.022, -0.004, 1, 1.03, 1).rotation.y = Math.PI / 2;                 // a double crest from brow to nape
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 16), silver, s * 0.143, 0.01, -0.01).rotation.z = Math.PI / 2;
  return g;
}

export function makeRider() {
  let lid, curls;
  const body = makeWalker({ pack: false, colors: { jacket: CHARCOAL, seam: SILVER, trousers: '#2c2f34', skin: '#7d4e35', hair: '#c9ccd4', eye: '#1c1512', shoe: '#1d1f22', strap: SILVER },
    dress({ add, ball, mat, chest, head, legs, arms, materials }) {
      const plate = new THREE.MeshStandardMaterial({ color: SILVER, roughness: 0.36, metalness: 0.45 }), cloth = mat('#24272b', 0.95), band = glow(LIGHT, 0.9);
      const plateOf = (w, h, taper) => { const x = w / 2, y = h / 2, c = Math.min(x, y) * 0.45, t = x * taper, q = new THREE.Shape(); q.moveTo(-x + c, y); q.lineTo(x - c, y); q.lineTo(x, y - c); q.lineTo(t, -y); q.lineTo(-t, -y); q.lineTo(-x, y - c); q.closePath();
        const g = new THREE.ExtrudeGeometry(q, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }); g.translate(0, 0, -0.006); return g; };
      const panel = (parent, w, h, taper, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = add(parent, plateOf(w, h, taper), plate, x, y, z); m.rotation.set(rx, ry, rz); return m; };      // a flat, cut-cornered panel, facing +z
      for (const [y, r] of [[0.05, 0.18], [0.35, 0.19]]) add(chest, new THREE.TorusGeometry(r, 0.022, 8, 28), cloth, 0, y, 0, 1.08, 0.74, 1, Math.PI / 2);              // hem and yoke, in heavier cloth
      add(chest, new THREE.CylinderGeometry(0.078, 0.098, 0.075, 20), cloth, 0, 0.5, 0); add(chest, new THREE.TorusGeometry(0.08, 0.007, 6, 24), plate, 0, 0.536, 0, 1, 1, 1, Math.PI / 2);   // a stand-up collar
      panel(chest, 0.25, 0.075, 0.8, 0, 0.385, 0.128, -0.16); panel(chest, 0.19, 0.03, 0.75, 0, 0.315, 0.141, -0.08);                                      // across the collarbones
      for (const [w, h, y, z] of [[0.17, 0.1, 0.37, -0.139], [0.12, 0.085, 0.265, -0.142], [0.09, 0.075, 0.172, -0.138]]) panel(chest, w, h, 0.62, 0, y, z, 0, Math.PI);      // three down the spine
      add(chest, new THREE.BoxGeometry(0.26, 0.016, 0.012), band, 0, 0.445, -0.125);
      for (const { hip, knee } of legs) { add(hip, new THREE.CylinderGeometry(0.09, 0.08, 0.36, 12), materials.trousers, 0, -0.2, 0); add(knee, new THREE.CylinderGeometry(0.074, 0.06, 0.26, 12), materials.trousers, 0, -0.15, 0); add(knee, ball(0.08), materials.trousers, 0, -0.005, 0);
        panel(knee, 0.098, 0.12, 0.6, 0, -0.005, 0.082); panel(knee, 0.07, 0.15, 0.55, 0, -0.18, 0.069); add(knee, new THREE.CylinderGeometry(0.071, 0.066, 0.17, 14), cloth, 0, -0.29, 0); }
      for (const { shoulder, elbow, s } of arms) { panel(shoulder, 0.1, 0.13, 0.65, s * 0.068, -0.05, 0, 0, s * Math.PI / 2); panel(elbow, 0.066, 0.1, 0.6, 0, -0.02, -0.054, 0, Math.PI);
        add(elbow, new THREE.CylinderGeometry(0.047, 0.05, 0.07, 14), cloth, 0, -0.205, 0); add(elbow, ball(0.047), cloth, 0, -0.262, 0.006, 0.84, 1.25, 1.04); }                       // gauntlets and gloves
      curls = new THREE.Group(); head.add(curls);
      for (let i = 0; i < 34; i++) { const t = i / 34, y = 1 - t * 1.25, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 0.45 && y < 0.45) continue; add(curls, ball(0.036), materials.hair, x * 0.108, 0.035 + y * 0.122, z * 0.112 - 0.012); }
      lid = helmet(); head.add(lid);
    } });
  guard(body.group);
  return { ...body, helmetOn(on) { lid.visible = on; curls.visible = !on; } };
}

/** Whoever walks in the other styles, with a helmet for the motorcycle. */
export function makeHelmeted(options = {}) { let lid; const body = makeWalker({ ...options, dress({ head }) { lid = helmet(); lid.visible = false; head.add(lid); } }); return { ...body, helmetOn(on) { lid.visible = on; } }; }

/** clear: marked so that nothing is written over it in the 'code' style. */
export function makeMoth({ clear = true } = {}) {
  const group = new THREE.Group(), std = (color, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const black = std('#0c0d0f', 0.3), silver = std(SILVER, 0.32, 0.5), disc = std('#17191c', 0.45), dark = std('#1b1d20', 0.75), steel = std('#8f989c', 0.36, 0.7), tyre = std('#0f1012', 0.92), saddle = std('#24262a', 0.85), box = std('#121316', 0.5), ring = glow(LIGHT, 2.4), lampOn = glow('#fff0cf', 7), tail = glow('#ff4a2a', 3.2);
  const put = (parent, geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m; };
  const block = (w, h, d, r) => { const s = new THREE.Shape(), x = d / 2 - r, y = h / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const b = Math.min(0.025, w / 5), g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -(w - b * 2) / 2); g.rotateY(-Math.PI / 2); return g; };      // seen from the side: z along, y up
  const rod = (parent, a, b, r, material) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = put(parent, new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), material, 0, 0, 0); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; };
  const R = 0.335, wheel = (parent, x, y, z) => { const w = new THREE.Group(); w.position.set(x, y, z); parent.add(w);
    put(w, new THREE.TorusGeometry(R - 0.062, 0.062, 12, 36), tyre, 0, 0, 0, 0, Math.PI / 2); put(w, new THREE.CylinderGeometry(0.222, 0.222, 0.05, 32), disc, 0, 0, 0, 0, 0, Math.PI / 2); put(w, new THREE.CylinderGeometry(0.05, 0.05, 0.13, 14), steel, 0, 0, 0, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) { put(w, new THREE.TorusGeometry(0.205, 0.009, 6, 36), ring, s * 0.032, 0, 0, 0, Math.PI / 2); for (let k = 0; k < 3; k++) { const a = k * 2.094; put(w, new THREE.CylinderGeometry(0.036, 0.036, 0.012, 12), dark, s * 0.028, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0, 0, Math.PI / 2); } }
    return w; };
  const rear = wheel(group, 0, R, -0.7);
  put(group, block(0.25, 0.36, 0.56, 0.1), black, 0, 0.55, 0.02); put(group, block(0.27, 0.07, 0.4, 0.03), silver, 0, 0.56, 0.02); put(group, block(0.16, 0.12, 0.5, 0.05), dark, 0, 0.35, -0.02);   // battery case, its band, the sump
  for (const s of [-1, 1]) { for (let k = 0; k < 4; k++) put(group, new THREE.BoxGeometry(0.012, 0.028, 0.028), ring, s * 0.139, 0.56, -0.12 + k * 0.09); rod(group, [s * 0.09, 0.36, -0.2], [s * 0.09, R, -0.7], 0.026, steel); rod(group, [s * 0.1, 0.72, -0.24], [s * 0.1, 0.42, -0.62], 0.018, steel); rod(group, [s * 0.1, 0.4, -0.02], [s * 0.24, 0.4, -0.02], 0.016, steel); }
  put(group, block(0.2, 0.13, 0.36, 0.06), black, 0, 0.77, 0.17); put(group, block(0.27, 0.085, 0.58, 0.04), saddle, 0, 0.8, -0.27);
  put(group, block(0.36, 0.28, 0.32, 0.05), box, 0, 0.99, -0.76); put(group, block(0.37, 0.03, 0.33, 0.012), silver, 0, 1.06, -0.76); rod(group, [0, 0.76, -0.4], [0, 0.84, -0.86], 0.03, steel); put(group, new THREE.BoxGeometry(0.26, 0.03, 0.02), tail, 0, 0.9, -0.935);
  for (const s of [-1, 1]) for (const [w, h, y, a] of [[0.1, 0.045, 1.0, 0.45], [0.07, 0.035, 0.96, -0.4]]) put(group, new THREE.BoxGeometry(w, h, 0.012), silver, s * 0.055, y, -0.932, 0, 0, s * a);   // a moth on the box
  // everything that turns with the bars
  const fork = new THREE.Group(); fork.position.set(0, 0.86, 0.4); group.add(fork); const front = wheel(fork, 0, R - 0.86, 0.34);
  for (const s of [-1, 1]) { rod(fork, [s * 0.085, R - 0.86, 0.34], [s * 0.085, 0.12, -0.02], 0.022, steel); rod(fork, [0, 0.13, -0.02], [s * 0.3, 0.2, -0.06], 0.014, dark); rod(fork, [s * 0.3, 0.2, -0.06], [s * 0.42, 0.19, -0.1], 0.021, saddle); put(fork, new THREE.BoxGeometry(0.1, 0.1, 0.05), dark, s * 0.075, 0.02, 0.11); put(fork, new THREE.BoxGeometry(0.076, 0.076, 0.02), lampOn, s * 0.075, 0.02, 0.137); }
  put(fork, block(0.12, 0.03, 0.36, 0.014), black, 0, R - 0.86 + 0.37, 0.33, 0.1);
  const stand = rod(group, [0.1, 0.34, -0.1], [0.25, 0.02, -0.16], 0.013, steel), lid = helmet(); lid.position.set(-0.3, 1.04, 0.3); lid.rotation.set(0.5, 0.4, 0.3); group.add(lid);
  if (clear) guard(group); group.name = 'Moth';
  return { group, parked(on) { stand.visible = lid.visible = on; }, update(distance, steer) { rear.rotation.x += distance / R; front.rotation.x += distance / R; fork.rotation.y = -steer * 0.42; } };
}
