// The motorcycle one rides: a naked roadster of no make, this project's own design, built here from simple shapes: a twin-cylinder engine in a tube frame,
// upside-down forks, cast wheels with brake discs, a chain to the rear wheel, a stubby exhaust, a round lamp. It stands where the Moth of rider.js stood, so
// that whoever rides it sits as before (SEATS.motorcycle in walker.js): saddle 0.84 up and 0.27 behind the middle, pegs at (±0.24, 0.4, -0.02), grips at
// (±0.42, 1.05, 0.3), axles at z = 0.74 and -0.7. It faces +z and stands on y = 0, and answers to { group, parked(on), update(distance, steer) }.
import * as THREE from 'three';
import { glow, guard, helmet } from './rider.js';

export function makeBike({ clear = false, dark = false } = {}) {
  const group = new THREE.Group(), std = (color, roughness = 0.5, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const paint = new THREE.MeshPhysicalMaterial({ color: dark ? '#0c0d0f' : '#9c1d1a', roughness: 0.35, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 }), frame = std(dark ? '#8b9299' : '#17181a', 0.42, 0.6), alu = std('#8d9296', 0.42, 0.85), black = std('#141517', 0.6, 0.2), chrome = std('#c9cdd0', 0.14, 1), gold = std(dark ? '#8b9299' : '#b08a3c', 0.3, 0.9);
  const tyre = std('#0f1012', 0.93), saddle = std('#1b1c1f', 0.86), steel = std('#6e7478', 0.35, 0.9), amber = std('#e08a1a', 0.35), lampOn = glow('#fff0cf', 7), tail = glow('#ff4a2a', 3.2), plate = std('#e9e9e4', 0.6);
  const put = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; };
  const rod = (parent, a, b, r, material, sides = 10) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = put(parent, new THREE.CylinderGeometry(r, r, A.distanceTo(B), sides), material); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; };
  const pipe = (parent, points, r, material) => put(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 20, r, 10), material);
  const block = (w, h, d, r = 0.02) => { const s = new THREE.Shape(), x = d / 2 - r, y = h / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const b = Math.min(0.012, w / 5), g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(w - b * 2) / 2); g.rotateY(-Math.PI / 2); return g; };   // seen from the side: z along, y up
  const X = Math.PI / 2, R = 0.335;
  /** A cast wheel: tyre with a rounded crown, rim, five pairs of spokes, hub, and a brake disc on each side named. */
  const wheel = (parent, x, y, z, wide, discs) => { const w = new THREE.Group(); w.position.set(x, y, z); parent.add(w);
    put(w, new THREE.TorusGeometry(R - 0.06, 0.06, 14, 40), tyre, 0, 0, 0, 0, X, 0, 1, 1, wide / 0.12); for (const s of [-0.5, 0.5]) put(w, new THREE.TorusGeometry(R - 0.004, 0.004, 4, 40), black, s * wide * 0.3, 0, 0, 0, X);        // two grooves round the tread
    put(w, new THREE.CylinderGeometry(0.228, 0.228, wide * 0.7, 36, 1, true), black, 0, 0, 0, 0, 0, X); for (const s of [-1, 1]) put(w, new THREE.TorusGeometry(0.226, 0.009, 6, 36), alu, s * wide * 0.35, 0, 0, 0, X);
    put(w, new THREE.CylinderGeometry(0.045, 0.045, wide * 0.9, 14), alu, 0, 0, 0, 0, 0, X);
    for (let k = 0; k < 5; k++) for (const d of [-0.16, 0.16]) { const a = k * Math.PI * 2 / 5, b = a + d, m = put(w, new THREE.BoxGeometry(0.03, 0.19, 0.016), black, 0, Math.cos((a + b) / 2 + d * 0.4) * 0.135, Math.sin((a + b) / 2 + d * 0.4) * 0.135, (a + b) / 2 + d * 1.4); m.scale.x = 1; }
    for (const s of discs) { put(w, new THREE.RingGeometry(0.085, 0.15, 28, 1), steel, s * 0.062, 0, 0, 0, s * X).material.side = THREE.DoubleSide; for (let k = 0; k < 6; k++) put(w, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6), alu, s * 0.06, Math.cos(k * 1.047) * 0.075, Math.sin(k * 1.047) * 0.075, 0, 0, X); }
    return w; };
  const rear = wheel(group, 0, R, -0.7, 0.16, [-1]); put(rear, new THREE.CylinderGeometry(0.1, 0.1, 0.008, 28), steel, 0.078, 0, 0, 0, 0, X);                                             // the sprocket, on the left
  // engine: crankcase, two cylinders leaning forward with cooling fins, side covers, radiator
  put(group, block(0.27, 0.24, 0.42, 0.06), alu, 0, 0.4, 0.0); put(group, block(0.22, 0.1, 0.34, 0.04), black, 0, 0.27, 0.0);
  const top = new THREE.Group(); top.position.set(0, 0.5, 0.1); top.rotation.x = 0.36; group.add(top); put(top, block(0.25, 0.2, 0.19, 0.02), alu, 0, 0.1, 0); put(top, block(0.26, 0.07, 0.21, 0.025), black, 0, 0.225, 0);
  for (let k = 0; k < 6; k++) put(top, new THREE.BoxGeometry(0.275, 0.006, 0.215), steel, 0, 0.025 + k * 0.03, 0);
  for (const s of [-1, 1]) { put(group, new THREE.CylinderGeometry(0.1, 0.1, 0.035, 24), black, s * 0.142, 0.4, s > 0 ? -0.08 : 0.06, 0, 0, X); put(group, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 18), alu, s * 0.15, 0.4, s > 0 ? -0.08 : 0.06, 0, 0, X); }
  put(group, new THREE.BoxGeometry(0.3, 0.24, 0.028), black, 0, 0.6, 0.31, -0.22); put(group, new THREE.BoxGeometry(0.27, 0.21, 0.03), steel, 0, 0.6, 0.312, -0.22);
  // frame: two beams from the steering head to the swing arm's pivot, a cradle under the engine, the rear frame under the saddle
  for (const s of [-1, 1]) { pipe(group, [[s * 0.03, 0.86, 0.38], [s * 0.12, 0.74, 0.12], [s * 0.13, 0.56, -0.16], [s * 0.115, 0.42, -0.22]], 0.02, frame); pipe(group, [[s * 0.03, 0.8, 0.39], [s * 0.1, 0.52, 0.28], [s * 0.11, 0.3, 0.2], [s * 0.11, 0.27, -0.16], [s * 0.115, 0.42, -0.22]], 0.014, frame);
    rod(group, [s * 0.11, 0.7, -0.05], [s * 0.075, 0.8, -0.72], 0.013, frame); rod(group, [s * 0.115, 0.5, -0.2], [s * 0.08, 0.78, -0.6], 0.011, frame); rod(group, [s * 0.12, 0.74, 0.12], [s * 0.11, 0.3, 0.2], 0.01, frame);
    // swing arm, foot pegs on their hangers
    const arm = rod(group, [s * 0.115, 0.42, -0.22], [s * 0.115, R, -0.72], 0.024, alu, 4); arm.scale.x = 0.7; rod(group, [s * 0.12, 0.44, -0.16], [s * 0.15, 0.4, -0.02], 0.012, alu); rod(group, [s * 0.14, 0.4, -0.02], [s * 0.25, 0.4, -0.02], 0.014, black); rod(group, [s * 0.17, 0.39, -0.02], [s * 0.19, 0.33, 0.07], 0.007, alu); }
  for (const y of [0.385, 0.285]) rod(group, [0.085, y, -0.15], [0.085, y + (y > 0.3 ? 0.05 : -0.05), -0.7], 0.008, black, 6); put(group, new THREE.CylinderGeometry(0.045, 0.045, 0.01, 14), steel, 0.085, 0.4, -0.15, 0, 0, X);   // the chain and its small sprocket
  const shock = rod(group, [0, 0.66, -0.2], [0, 0.4, -0.38], 0.014, steel); for (let k = 0; k < 7; k++) { const t = 0.15 + k * 0.1; put(group, new THREE.TorusGeometry(0.03, 0.006, 5, 12), gold, 0, 0.66 - 0.26 * t, -0.2 - 0.18 * t, X + 0.6); }
  // exhaust: two pipes down the front of the engine, under it and into a short silencer on the right
  for (const s of [-1, 1]) pipe(group, [[s * 0.06, 0.6, 0.2], [s * 0.065, 0.48, 0.3], [s * 0.07, 0.3, 0.27], [-0.06 + s * 0.02, 0.215, 0.05], [-0.13, 0.23, -0.2]], 0.017, chrome);
  rod(group, [-0.13, 0.23, -0.2], [-0.19, 0.36, -0.52], 0.03, chrome); rod(group, [-0.19, 0.36, -0.5], [-0.215, 0.47, -0.86], 0.052, black, 16); rod(group, [-0.2148, 0.469, -0.857], [-0.217, 0.478, -0.885], 0.045, chrome, 16);
  // tank, saddle, tail
  const shell = new THREE.SphereGeometry(1, 24, 16); put(group, shell, paint, 0, 0.84, 0.13, -0.1, 0, 0, 0.165, 0.125, 0.3); put(group, shell, paint, 0, 0.78, 0.1, 0, 0, 0, 0.15, 0.1, 0.27); put(group, new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16), chrome, 0, 0.966, 0.17, -0.1);
  put(group, block(0.26, 0.075, 0.44, 0.035), saddle, 0, 0.805, -0.27, 0.03); put(group, block(0.2, 0.07, 0.26, 0.03), saddle, 0, 0.845, -0.58, 0.16); put(group, shell, paint, 0, 0.81, -0.62, 0.18, 0, 0, 0.12, 0.05, 0.2);
  put(group, new THREE.BoxGeometry(0.12, 0.028, 0.02), tail, 0, 0.835, -0.815, 0.2); rod(group, [0, 0.79, -0.72], [0, 0.6, -0.93], 0.012, black); put(group, new THREE.BoxGeometry(0.18, 0.11, 0.008), plate, 0, 0.62, -0.925, -0.25); put(group, new THREE.BoxGeometry(0.2, 0.13, 0.006), black, 0, 0.62, -0.92, -0.25);
  for (const s of [-1, 1]) { rod(group, [s * 0.03, 0.7, -0.83], [s * 0.13, 0.7, -0.85], 0.006, black, 6); put(group, new THREE.SphereGeometry(0.018, 8, 6), amber, s * 0.14, 0.7, -0.852, 0, 0, 0, 1.5, 1, 1); }
  put(group, new THREE.TorusGeometry(R + 0.03, 0.045, 6, 14, 1.15), black, 0, R, -0.7, 0, -X, 0.75, 1, 1, 0.25);                                                                           // the guard over the rear wheel
  // everything that turns with the bars: fork legs, clamps, bars with grips, levers and mirrors, the lamp and dials, mudguard, brake calipers
  const fork = new THREE.Group(); fork.position.set(0, 0.86, 0.4); group.add(fork); const ay = R - 0.86, front = wheel(fork, 0, ay, 0.34, 0.12, [-1, 1]);
  for (const s of [-1, 1]) { rod(fork, [s * 0.095, ay, 0.34], [s * 0.095, ay + 0.3, 0.2], 0.019, chrome); rod(fork, [s * 0.095, ay + 0.28, 0.21], [s * 0.095, 0.12, -0.035], 0.027, gold, 14); put(fork, new THREE.BoxGeometry(0.03, 0.07, 0.05), black, s * 0.095, ay + 0.03, 0.335);
    put(fork, new THREE.BoxGeometry(0.035, 0.085, 0.05), gold, s * 0.082, ay + 0.06, 0.2, -0.5);
    rod(fork, [s * 0.05, 0.14, -0.04], [s * 0.07, 0.19, -0.05], 0.013, alu); rod(fork, [s * 0.34, 0.19, -0.1], [s * 0.43, 0.19, -0.105], 0.019, saddle); rod(fork, [s * 0.32, 0.185, -0.075], [s * 0.44, 0.18, -0.05], 0.005, alu, 6);
    rod(fork, [s * 0.27, 0.2, -0.09], [s * 0.33, 0.36, -0.1], 0.005, black, 6); put(fork, new THREE.SphereGeometry(0.05, 12, 8), black, s * 0.35, 0.38, -0.1, 0, 0, 0, 1.25, 0.7, 0.3); put(fork, new THREE.CircleGeometry(0.045, 12), chrome, s * 0.35, 0.38, -0.116, 0, Math.PI, 0, 1.25, 0.7, 1);
    rod(fork, [s * 0.06, 0.0, 0.1], [s * 0.15, 0.0, 0.11], 0.006, black, 6); put(fork, new THREE.SphereGeometry(0.018, 8, 6), amber, s * 0.16, 0, 0.11, 0, 0, 0, 1.5, 1, 1); }
  for (const y of [0.115, -0.07]) put(fork, block(0.25, 0.028, 0.09, 0.012), alu, 0, y, y > 0 ? -0.03 : 0.055);
  pipe(fork, [[-0.34, 0.19, -0.1], [-0.2, 0.2, -0.07], [-0.07, 0.19, -0.05], [0.07, 0.19, -0.05], [0.2, 0.2, -0.07], [0.34, 0.19, -0.1]], 0.0125, black);
  put(fork, new THREE.SphereGeometry(0.095, 20, 14, 0, Math.PI * 2, 0, X), black, 0, 0.02, 0.135, -X, 0, 0, 1, 1.1, 1); put(fork, new THREE.TorusGeometry(0.093, 0.008, 6, 28), chrome, 0, 0.02, 0.137); put(fork, new THREE.SphereGeometry(0.088, 20, 8, 0, Math.PI * 2, 0, 0.9), lampOn, 0, 0.02, 0.085, X, 0, 0, 1, 0.75, 1);
  for (const s of [-1, 1]) put(fork, new THREE.CylinderGeometry(0.042, 0.038, 0.04, 16), black, s * 0.05, 0.155, 0.06, 0.9); put(fork, new THREE.BoxGeometry(0.19, 0.012, 0.05), black, 0, 0.14, 0.05, 0.9);
  put(fork, new THREE.TorusGeometry(R + 0.028, 0.05, 6, 16, 1.5), paint, 0, ay, 0.34, 0, -X, 0.95, 1, 1, 0.22);
  const stand = rod(group, [0.1, 0.3, -0.1], [0.25, 0.02, -0.16], 0.011, black), lid = helmet(); lid.position.set(-0.3, 1.04, 0.3); lid.rotation.set(0.5, 0.4, 0.3); group.add(lid);
  if (clear) guard(group); group.name = 'Motorcycle';
  return { group, parked(on) { stand.visible = lid.visible = on; }, update(distance, steer) { rear.rotation.x += distance / R; front.rotation.x += distance / R; fork.rotation.y = -steer * 0.42; } };
}
