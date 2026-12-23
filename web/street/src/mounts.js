// What can be ridden besides the motorcycle (rider.js): Pebble, a small open car, and Juniper, a bay horse. Both are this project's own designs, built here
// from simple shapes; the car is of no make. Both face +z and stand on y = 0. Each answers to the same calls as the motorcycle: { group, parked(on), update(...) }.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { glow, guard, makeMoth } from './rider.js';
import { makeHorse } from './horse.js';
import { makeConcept } from './vehicles.js';
import { SEATS } from './walker.js';
import { makeBike } from './bike.js';
import { keepClear } from './style/code-look.js';

const std = (color, roughness = 0.6, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const put = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; };
const joint = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const rod = (parent, a, b, r, material, r2 = r) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = put(parent, new THREE.CylinderGeometry(r2, r, A.distanceTo(B), 8), material); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; };
/** Everything that hangs from one joint and is of one material becomes one shape: a mount is then a dozen or two draws instead of a hundred. */
function compact(root) {
  const groups = []; root.traverse(o => { if (o.isGroup) groups.push(o); });
  for (const g of groups) { const by = new Map(); for (const m of g.children) if (m.isMesh) (by.get(m.material) || by.set(m.material, []).get(m.material)).push(m);
    for (const [material, list] of by) { const shapes = list.map(m => { m.updateMatrix(); const s = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix); for (const k of Object.keys(s.attributes)) if (k !== 'position' && k !== 'normal') s.deleteAttribute(k); return s; });
      for (const m of list) { g.remove(m); m.geometry.dispose(); } const one = new THREE.Mesh(mergeGeometries(shapes), material); one.castShadow = !material.transparent; g.add(one); } }
  return root;
}

// ---------------------------------------------------------------------------------------------- the car
export function makePebble({ clear = false, side = 'right', dark = false } = {}) {
  const group = new THREE.Group(), body = std(dark ? '#0d0e10' : '#2f7f86', 0.3, 0.15), trim = std(dark ? '#8b9299' : '#efe6d2', 0.36, dark ? 0.45 : 0.05), hide = std(dark ? '#24262a' : '#8a5a38', 0.8), floor = std('#1b1d20', 0.9), tyre = std('#121315', 0.92), hub = std('#b9bfc2', 0.35, 0.6), steel = std('#9aa2a6', 0.3, 0.75);
  const pane = std('#cfe3ea', 0.05, 0, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }), lamp = glow('#fff0cf', 5), tail = glow('#ff3a24', 2.4), hand = side === 'right' ? 1 : -1;      // where traffic keeps to the right one sits on the left, which is +x
  // the tub: sections across it from tail to nose, each [z, half width, top of the side, open]. Where it is open there is a floor, elsewhere a deck
  const S = [[-1.86, 0.42, 0.62, 0], [-1.8, 0.6, 0.74, 0], [-1.55, 0.74, 0.86, 0], [-1.15, 0.8, 0.92, 0], [-0.8, 0.81, 0.92, 0], [-0.8, 0.81, 0.92, 1], [-0.45, 0.81, 0.87, 1], [0.05, 0.8, 0.85, 1], [0.5, 0.8, 0.89, 1], [0.5, 0.8, 0.89, 0], [0.9, 0.79, 0.88, 0], [1.3, 0.76, 0.83, 0], [1.62, 0.68, 0.74, 0], [1.82, 0.54, 0.62, 0], [1.88, 0.38, 0.52, 0]];
  const ring = ([, w, y, open]) => { const inner = open ? [[w - 0.13, y + 0.01], [w - 0.15, 0.3], [0, 0.3]] : [[w - 0.17, y + 0.035], [w * 0.45, y + 0.075], [0, y + 0.09]]; return [[0, 0.2], [w * 0.8, 0.2], [w * 0.97, 0.3], [w, 0.46], [w * 0.985, y - 0.1], [w - 0.05, y - 0.005], ...inner]; };
  const pos = [], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...b, ...d, ...c); for (const s of [1, -1]) { const at = (k, j) => { const [x, y] = ring(S[k])[j]; return [x * s, y, S[k][0]]; };
    for (let k = 0; k + 1 < S.length; k++) for (let j = 0; j < 8; j++) { const [a, b, c, d] = [at(k, j), at(k, j + 1), at(k + 1, j), at(k + 1, j + 1)]; if (s > 0) quad(a, b, c, d); else quad(b, a, d, c); }
    for (const [k, out] of [[0, -1], [S.length - 1, 1]]) for (let j = 0; j < 8; j++) { const m = [0, 0.42, S[k][0]], a = at(k, j), b = at(k, j + 1); pos.push(...(s * out > 0 ? [...m, ...a, ...b] : [...m, ...b, ...a])); } }
  const raw = new THREE.BufferGeometry(); raw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); body.side = THREE.DoubleSide; put(group, toCreasedNormals(raw, 0.7), body);
  put(group, new THREE.BoxGeometry(1.3, 0.03, 1.26), floor, 0, 0.315, -0.15); put(group, new THREE.BoxGeometry(1.34, 0.17, 0.12), hide, 0, 0.83, 0.47);                                        // the floor, the dashboard
  for (const s of [-1, 1]) { const x = s * 0.35; put(group, new THREE.CapsuleGeometry(0.12, 0.3, 6, 14), hide, x, 0.4, -0.36, 0, 0, Math.PI / 2, 0.9, 1, 2); put(group, new THREE.CapsuleGeometry(0.2, 0.34, 6, 16), hide, x, 0.68, -0.68, -0.2, 0, 0, 1.12, 1, 0.42);
    const hoop = put(group, new THREE.TorusGeometry(0.17, 0.024, 8, 22, Math.PI), steel, x, 0.9, -0.88); hoop.scale.y = 1.35;
    put(group, new THREE.BoxGeometry(0.012, 0.3, 0.02), floor, s * 0.812, 0.68, 0.36); put(group, new THREE.BoxGeometry(0.02, 0.025, 0.14), steel, s * 0.818, 0.76, -0.4);                          // a door's edge and its handle
    put(group, new THREE.BoxGeometry(0.03, 0.05, 2.0), trim, s * 0.8, 0.33, 0); put(group, new THREE.SphereGeometry(0.075, 14, 10), body, s * 0.85, 0.93, 0.42, 0, 0, 0, 1, 0.75, 0.7);
    put(group, new THREE.CylinderGeometry(0.125, 0.125, 0.09, 22), trim, s * 0.5, 0.63, 1.77, Math.PI / 2 - 0.25, 0, s * -0.35); put(group, new THREE.SphereGeometry(0.1, 18, 10), lamp, s * 0.51, 0.635, 1.79, 0, 0, 0, 1, 1, 0.5);          // round lamps
    put(group, new THREE.CapsuleGeometry(0.036, 0.16, 4, 10), tail, s * 0.46, 0.66, -1.835, 0, 0, Math.PI / 2, 1, 1, 0.7); }
  put(group, new THREE.CapsuleGeometry(0.055, 1.02, 4, 10), trim, 0, 0.36, 1.86, 0, 0, Math.PI / 2, 1, 1, 0.8); put(group, new THREE.CapsuleGeometry(0.055, 1.06, 4, 10), trim, 0, 0.36, -1.86, 0, 0, Math.PI / 2, 1, 1, 0.8);
  // the windscreen, bent round
  const glassy = new THREE.CylinderGeometry(1.15, 1.2, 0.4, 18, 1, true, -0.62, 1.24); put(group, glassy, pane, 0, 0.71, -0.64, -0.32); put(group, new THREE.TorusGeometry(1.155, 0.016, 6, 24, 1.26), trim, 0, 0.9, -0.705, Math.PI / 2 - 0.32, 0, Math.PI / 2 - 0.63); for (const s of [-1, 1]) rod(group, [s * 0.7, 0.8, 0.32], [s * 0.67, 1.2, 0.185], 0.016, trim);
  const wheel = new THREE.Group(); wheel.position.set(hand * 0.35, 0.93, 0.2); wheel.rotation.x = -1.05 + Math.PI / 2; group.add(wheel); const rim = joint(wheel); put(rim, new THREE.TorusGeometry(0.165, 0.016, 8, 26), hide); for (const a of [0, 2.1, 4.2]) rod(rim, [0, 0, 0], [Math.sin(a) * 0.16, Math.cos(a) * 0.16, 0], 0.011, steel); rod(group, [hand * 0.35, 0.93, 0.2], [hand * 0.35, 0.82, 0.44], 0.022, floor);
  const R = 0.315, wheels = []; for (const z of [1.18, -1.16]) for (const s of [-1, 1]) {
    const arch = put(group, new THREE.TorusGeometry(0.375, 0.05, 8, 24, Math.PI), body, s * 0.77, R + 0.01, z, 0, Math.PI / 2); arch.scale.z = 1.7; put(group, new THREE.CylinderGeometry(0.36, 0.36, 0.05, 24), floor, s * 0.745, R + 0.02, z, 0, 0, Math.PI / 2);
    const steer = joint(group, s * 0.78, R, z), w = joint(steer); put(w, new THREE.TorusGeometry(R - 0.075, 0.075, 10, 26), tyre, 0, 0, 0, 0, Math.PI / 2, 0, 1, 1, 1.15); put(w, new THREE.CylinderGeometry(0.19, 0.19, 0.1, 22), trim, 0, 0, 0, 0, 0, Math.PI / 2); put(w, new THREE.SphereGeometry(0.07, 14, 8), hub, s * 0.05, 0, 0, 0, 0, 0, 0.5, 1, 1);
    for (let k = 0; k < 5; k++) put(w, new THREE.CylinderGeometry(0.028, 0.028, 0.012, 10), floor, s * 0.051, Math.cos(k * 1.2566) * 0.125, Math.sin(k * 1.2566) * 0.125, 0, 0, Math.PI / 2); wheels.push({ steer, w, front: z > 0 }); }
  compact(group); if (clear) guard(group); group.name = 'Pebble';
  return { group, seatX: hand * 0.35, parked() {}, update(distance, turn) { for (const { steer, w, front } of wheels) { w.rotation.x += distance / R; if (front) steer.rotation.y = -turn * 0.45; } rim.rotation.z = -turn * 1.4; } };
}

// ---------------------------------------------------------------------------------------------- the horse
/** A body turned round a line in the y-z plane: stations [y, z, half width, half depth]. */
function loft(stations, around = 16, fine = 3) {
  const curve = k => new THREE.CatmullRomCurve3(stations.map(s => new THREE.Vector3(...k(s))), false, 'centripetal'), line = curve(s => [0, s[0], s[1]]), n = (stations.length - 1) * fine, pos = [], index = [];
  const size = (t, j) => { const f = t * (stations.length - 1), i = Math.min(stations.length - 2, Math.floor(f)), u = f - i, [a, b, c, d] = [-1, 0, 1, 2].map(o => stations[Math.max(0, Math.min(stations.length - 1, i + o))][j]); return Math.max(0.002, 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u)); };
  for (let i = 0; i <= n; i++) { const t = i / n, p = line.getPoint(t), v = line.getTangent(t), rx = size(t, 2), ry = size(t, 3); for (let j = 0; j < around; j++) { const a = j / around * Math.PI * 2, c = Math.cos(a) * rx, s = Math.sin(a) * ry; pos.push(c, p.y - v.z * s, p.z + v.y * s); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < around; j++) { const a = i * around + j, b = i * around + (j + 1) % around, c = a + around, d = b + around; index.push(a, c, b, b, c, d); }
  for (const [ring, flip] of [[0, false], [n, true]]) { const m = pos.length / 3, p = line.getPoint(ring / n); pos.push(0, p.y, p.z); for (let j = 0; j < around; j++) { const a = ring * around + j, b = ring * around + (j + 1) % around; index.push(...(flip ? [m, b, a] : [m, a, b])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
export function makeJuniper({ clear = false } = {}) {
  const S2 = { side: THREE.DoubleSide }, group = new THREE.Group(), coat = std('#6d3f26', 0.62, 0, S2), points = std('#1d1613', 0.78, 0, S2), sock = std('#e4dccf', 0.8, 0, S2), hoof = std('#3b332c', 0.6), hide = std('#3a2418', 0.6), cloth = std('#2f5d5a', 0.9, 0, S2), eye = std('#0c0908', 0.2), steel = std('#aab0b2', 0.35, 0.7);
  const back = joint(group, 0, 0, 0), ball = (r) => new THREE.SphereGeometry(r, 14, 10);
  put(back, loft([[1.2, -0.9, 0.03, 0.05], [1.24, -0.84, 0.18, 0.2], [1.23, -0.62, 0.265, 0.3], [1.2, -0.34, 0.27, 0.285], [1.15, 0, 0.285, 0.3], [1.16, 0.32, 0.265, 0.315], [1.21, 0.58, 0.22, 0.3], [1.23, 0.74, 0.14, 0.2], [1.24, 0.8, 0.03, 0.06]], 20), coat);
  for (const s of [-1, 1]) { put(back, ball(0.19), coat, s * 0.12, 1.2, -0.58, 0, 0, 0, 0.8, 1.3, 1.2); put(back, ball(0.17), coat, s * 0.11, 1.12, 0.5, -0.3, 0, 0, 0.75, 1.5, 1); }                    // haunches and shoulders
  // cloth, saddle, girth, stirrups
  put(back, new THREE.CylinderGeometry(0.303, 0.303, 0.62, 24, 1, true, -1.15, 2.3).rotateX(-Math.PI / 2).rotateZ(0), cloth, 0, 1.165, -0.08, 0, 0, 0, 1, 1.05, 1);
  put(back, loft([[1.565, -0.42, 0.13, 0.02], [1.53, -0.34, 0.17, 0.035], [1.5, -0.16, 0.13, 0.045], [1.5, 0.02, 0.11, 0.045], [1.535, 0.14, 0.085, 0.035], [1.55, 0.18, 0.05, 0.02]], 14), hide);
  for (const s of [-1, 1]) { put(back, new THREE.CapsuleGeometry(0.13, 0.2, 4, 12), hide, s * 0.275, 1.27, -0.02, 0.15, 0, s * 0.2, 0.2, 1, 1); rod(back, [s * 0.29, 1.42, 0], [s * 0.385, 0.86, 0.04], 0.008, hide); const st = put(back, new THREE.TorusGeometry(0.058, 0.009, 6, 16), steel, s * 0.388, 0.8, 0.04); st.scale.y = 1.15; }
  put(back, new THREE.TorusGeometry(0.297, 0.014, 6, 28), hide, 0, 1.155, 0.1, 0, 0, 0, 1, 1.03, 3);
  const neck = joint(back, 0, 1.33, 0.56); put(neck, loft([[-0.2, -0.16, 0.13, 0.22], [-0.05, 0, 0.14, 0.25], [0.18, 0.16, 0.105, 0.19], [0.4, 0.3, 0.082, 0.14], [0.56, 0.4, 0.074, 0.115], [0.64, 0.46, 0.05, 0.08]], 16), coat);
  put(neck, loft([[0.02, -0.24, 0.012, 0.02], [0.18, -0.045, 0.02, 0.07], [0.4, 0.14, 0.024, 0.075], [0.6, 0.29, 0.026, 0.07], [0.7, 0.4, 0.02, 0.03]], 10), points); put(neck, loft([[0.14, -0.02, 0.02, 0.09], [0.36, 0.17, 0.022, 0.13], [0.56, 0.32, 0.02, 0.1]], 8), points, -0.085, -0.04, 0.02, 0, 0, 0.12);   // the mane, most of it to one side
  const head = joint(neck, 0, 0.62, 0.43); put(head, loft([[0.07, -0.07, 0.04, 0.05], [0.05, 0.0, 0.085, 0.11], [-0.07, 0.11, 0.088, 0.125], [-0.22, 0.24, 0.062, 0.088], [-0.35, 0.35, 0.05, 0.062], [-0.42, 0.41, 0.045, 0.05], [-0.455, 0.44, 0.02, 0.025]], 16), coat);
  put(head, loft([[-0.33, 0.335, 0.05, 0.063], [-0.4, 0.395, 0.0505, 0.0585], [-0.452, 0.44, 0.032, 0.036], [-0.462, 0.449, 0.006, 0.01]], 14), points); put(head, loft([[0.045, 0.105, 0.022, 0.012], [-0.06, 0.2, 0.026, 0.012], [-0.2, 0.31, 0.012, 0.008]], 8), sock);                                            // the dark muzzle, a blaze
  put(head, loft([[0.12, -0.04, 0.03, 0.02], [0.09, 0.07, 0.036, 0.022], [-0.02, 0.17, 0.012, 0.01]], 8), points);
  const ears = [-1, 1].map(s => { const e = joint(head, s * 0.05, 0.11, -0.045); put(e, new THREE.ConeGeometry(0.032, 0.14, 10), coat, 0, 0.06, 0, 0, 0, 0, 1, 1, 0.6); e.rotation.set(0.15, 0, -s * 0.18); return e; });
  for (const s of [-1, 1]) { put(head, ball(0.019), eye, s * 0.078, 0.015, 0.1); put(head, ball(0.012), eye, s * 0.036, -0.385, 0.43); rod(head, [s * 0.091, 0.05, 0.0], [s * 0.066, -0.26, 0.25], 0.007, hide); }
  for (const [y, z, r, k] of [[-0.2, 0.225, 0.07, 1.34], [0.03, 0.03, 0.094, 1.3]]) { const b = put(head, new THREE.TorusGeometry(r, 0.008, 6, 20), hide, 0, y, z, 0.72); b.scale.y = k; }
  const reins = joint(back); for (const s of [-1, 1]) { rod(reins, [s * 0.06, 1.69, 1.27], [s * 0.15, 1.62, 0.82], 0.006, hide); rod(reins, [s * 0.15, 1.62, 0.82], [s * 0.17, 1.66, 0.3], 0.006, hide); }
  const dock = joint(back, 0, 1.33, -0.84), tuft = joint(dock, 0, -0.1, -0.1); put(dock, loft([[0.02, 0.05, 0.035, 0.04], [-0.02, -0.06, 0.045, 0.05], [-0.14, -0.13, 0.055, 0.055]], 10), points); put(tuft, loft([[0.02, -0.01, 0.05, 0.05], [-0.2, -0.06, 0.075, 0.07], [-0.45, -0.07, 0.07, 0.06], [-0.68, -0.05, 0.03, 0.03], [-0.76, -0.04, 0.004, 0.004]], 10), points);
  // legs: the upper leg swings from the body, the lower one folds back under it. `beat` is when each foot falls at a walk and at a gallop
  const legs = [[-1, -1, 0, 0], [-1, 1, 0.25, 0.42], [1, -1, 0.5, 0.12], [1, 1, 0.75, 0.56]].map(([s, f, walk, run]) => {
    const fore = f > 0, hip = joint(back, s * 0.145, fore ? 1.08 : 1.13, fore ? 0.5 : -0.56), long = fore ? 0.5 : 0.56, bend = joint(hip, 0, -long, fore ? 0 : -0.13), low = (fore ? 1.08 : 1.13) - long - 0.1, foot = joint(bend, 0, -low, 0);
    put(hip, fore ? loft([[0.08, 0, 0.07, 0.12], [-0.12, 0.01, 0.075, 0.105], [-0.32, 0.01, 0.055, 0.065], [-0.47, 0, 0.042, 0.048], [-0.53, 0, 0.042, 0.045]], 12) : loft([[0.1, 0.0, 0.08, 0.18], [-0.12, 0.05, 0.09, 0.17], [-0.3, 0.0, 0.066, 0.105], [-0.46, -0.09, 0.044, 0.06], [-0.55, -0.135, 0.042, 0.056], [-0.6, -0.13, 0.034, 0.044]], 12), coat);
    put(bend, loft([[0.03, 0, 0.041, 0.046], [-0.05, 0, 0.034, 0.037], [-low * 0.6, 0, 0.029, 0.033], [-low + 0.04, 0, 0.037, 0.042], [-low - 0.02, 0.02, 0.031, 0.033]], 12), s < 0 && !fore ? sock : points);
    put(foot, new THREE.CylinderGeometry(0.048, 0.066, 0.09, 14), hoof, 0, -0.055, 0.045, 0, 0, 0, 1, 1, 1.12); put(foot, ball(0.043), s < 0 && !fore ? sock : points, 0, -0.005, 0.025, 0, 0, 0, 1, 1, 1.2); return { hip, bend, foot, fore, walk, run }; });
  compact(group); if (clear) guard(group); group.name = 'Juniper';
  let phase = 0, go = 0, haste = 0, clock = 0, graze = 0;
  return { group, parked(on) { graze = on ? 1 : 0; reins.visible = !on; },
    /** How far the back rises and rocks just now: whoever sits on it goes with it. */
    lift: 0, rock: 0,
    update(distance, turn, dt = 0, air = false) {
      const v = dt > 0 ? distance / dt : 0, speed = Math.abs(v), ease = 1 - Math.exp(-dt * 6); go += (Math.min(1, speed / 0.8) - go) * ease; haste += (Math.min(1, Math.max(0, (speed - 2.4) / 3.4)) - haste) * ease; clock += dt;
      phase += distance / (1.55 + speed * 0.27); const swing = go * (0.36 + haste * 0.3), sin = Math.sin, tau = Math.PI * 2;
      for (const l of legs) { const p = (phase + l.walk + (l.run - l.walk) * haste) * tau, up = Math.max(0, Math.cos(p)); l.hip.rotation.x = air ? (l.fore ? -0.75 : 0.65) : -sin(p) * swing; l.bend.rotation.x = air ? (l.fore ? 1.35 : 0.5) : up * go * (l.fore ? 0.75 + haste * 0.85 : 0.5 + haste * 0.5); l.foot.rotation.x = air ? 0.6 : up * go * 0.6 - l.hip.rotation.x * 0.4 * (1 - up); }
      const beat = phase * tau; this.lift = go * (0.018 * Math.abs(sin(beat * 2)) * (1 - haste) + haste * 0.075 * (0.5 + 0.5 * sin(beat + 0.6))); this.rock = go * haste * 0.055 * sin(beat); back.position.y = this.lift - go * haste * 0.05; back.rotation.x = air ? -0.12 : this.rock;
      const low = graze * (0.5 + 0.5 * sin(clock * 0.23)) ** 3; neck.rotation.set(0.12 * haste + 0.05 * sin(clock * 0.9) * (1 - go) + go * 0.055 * sin(beat * (haste > 0.5 ? 1 : 2)) + low * 1.35, -turn * 0.2, 0); head.rotation.x = -0.14 - haste * 0.22 - low * 0.35;
      dock.rotation.set(haste * 0.75, sin(clock * 1.3) * 0.12, sin(clock * 0.9) * 0.1); tuft.rotation.set(haste * 0.35 + 0.05 * sin(clock * 1.7), 0, sin(clock * 1.1 + 1) * 0.14 * (1 + go)); ears.forEach((e, i) => { e.rotation.x = 0.15 - haste * 0.4 + Math.max(0, sin(clock * 0.7 + i * 2) - 0.92) * 3; });
    } };
}
/** One mount of a kind. side: the side traffic keeps to; code: for the 'code' style. */
export const makeMount = (kind, { code = false, side = 'right' } = {}) => kind === 'car' ? makeConcept(makePebble({ clear: code, dark: code, side }), { dark: code, skin: code ? keepClear : m => m, seats: SEATS }) : kind === 'horse' ? (code ? makeJuniper({ clear: true }) : makeHorse(makeJuniper())) : makeBike({ clear: code, dark: code });
