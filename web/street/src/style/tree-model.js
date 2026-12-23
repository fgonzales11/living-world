// Trees grown, not modelled: a trunk with a root flare, limbs that fork three times and thin by the pipe rule, bending as their kind does (an elm's
// rise and arch over, a spruce's droop, a willow's hang), and on the outer twigs a few thousand small cards, each a twig with a dozen leaves of the
// right size, from a picture drawn here per family of leaf. A card's normal leans to the crown's shell, so the crown shades as one body: dark within,
// lit on the sunny side, and light comes through when the sun is behind. Three individuals of each kind, kept for every square that follows.
// Each is made in three forms (style/foliage.js): whole, a fifth of it with larger cards for the middle distance, and from the whole the far picture.
import * as THREE from 'three';
import { rng, hash2 } from '../geo.js';
import { addSway } from '../life.js';
import { quality } from './quality.js';

const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
// bole: clear trunk; c, rx, ry: the crown's middle height and half sizes (of the tree's height); limbs: how many; angle: off the trunk, degrees;
// rise: how a limb bends upward along its length (negative: it sags); hang: how twigs fall; leader: one stem to the top; fam: the leaf
const HABITS = {
  round: { bole: 0.27, c: 0.63, rx: 0.36, ry: 0.35, limbs: 9, angle: 58, rise: 0.35, fam: 'broad' },
  plane: { bole: 0.34, c: 0.66, rx: 0.34, ry: 0.36, limbs: 8, angle: 48, rise: 0.3, fam: 'lobed', mottled: true },
  liveoak: { bole: 0.14, c: 0.5, rx: 0.5, ry: 0.31, limbs: 9, angle: 74, rise: 0.1, fam: 'small', dark: 0.82 },
  vase: { bole: 0.3, c: 0.68, rx: 0.37, ry: 0.33, limbs: 8, angle: 28, rise: -0.3, fam: 'small' },
  column: { bole: 0.2, c: 0.57, rx: 0.2, ry: 0.4, limbs: 15, angle: 52, rise: 0.3, leader: true, fam: 'fan' },
  cone: { bole: 0.1, c: 0.55, rx: 0.25, ry: 0.47, limbs: 24, angle: 84, rise: -0.16, leader: true, flat: true, fam: 'needle' },
  pads: { bole: 0.5, c: 0.79, rx: 0.42, ry: 0.19, limbs: 7, angle: 72, rise: 0.1, flat: true, fam: 'needle' },
  weep: { bole: 0.3, c: 0.62, rx: 0.38, ry: 0.36, limbs: 8, angle: 45, rise: 0.3, hang: 1.5, fam: 'narrow' },
  dome: { bole: 0.24, c: 0.62, rx: 0.44, ry: 0.36, limbs: 10, angle: 62, rise: 0.25, fam: 'small' },
  palm: { palm: true, fam: 'frond', fronds: 20, reach: 0.3 }, palmetto: { palm: true, fam: 'frond', fronds: 26, reach: 0.2, fan: true },
};
const TILE = { broad: 0, small: 1, fan: 2, lobed: 3, needle: 4, frond: 5, narrow: 6 };
/** The way a kind of the presets grows here: where the map says a warm coast, palms; live oaks in the American south; planes in France and Britain. */
export function habitOf(name, shape, scene) {
  const lat = Math.abs(scene?.center?.[0] ?? 45), country = scene?.region?.country || '', south = country === 'US' && lat < 34;
  if (shape === 'palm') return HABITS.palm;
  if (lat < 29 && (name === 'zelkova' || name === 'maple')) return name === 'maple' ? HABITS.palmetto : HABITS.palm;
  if (south && name === 'maple') return HABITS.palmetto;
  if (south && (name === 'broadleaf' || name === 'camphor')) return HABITS.liveoak;
  if ((country === 'FR' || country === 'GB') && name === 'broadleaf') return HABITS.plane;
  if (name === 'maple') return { ...HABITS.round, fam: 'lobed' }; if (name === 'sakura') return { ...HABITS.round, fam: 'small', rx: 0.4, ry: 0.3 };
  return { round: HABITS.round, vase: HABITS.vase, column: HABITS.column, cone: HABITS.cone, pads: HABITS.pads, weep: HABITS.weep, dome: HABITS.dome }[shape] || null;
}

// ---------------------------------------------------------------- the pictures
let atlas = null, bark = null;
/** Twigs with their leaves, 4 × 4 in one picture (two of each family), light and nearly grey: the tree's own colour is laid over it. */
export function leafAtlas() {
  if (atlas) return atlas;
  const N = quality.lite ? 256 : 512, S = N * 4, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), random = rng(977);
  const tone = (l, g = 0) => `rgb(${Math.round(l * 0.93 + g)},${Math.round(l)},${Math.round(l * 0.86 - g)})`;
  const leaf = (kind, len) => {                                              // drawn from its stalk at the origin, pointing along +x
    const l = 150 + random() * 100, w = len * (kind === 'narrow' ? 0.16 : kind === 'small' ? 0.46 : 0.62); x.fillStyle = tone(l, random() * 44 - 22); x.beginPath();
    if (kind === 'fan') { x.moveTo(0, 0); x.lineTo(len * 0.78, -len * 0.5); x.quadraticCurveTo(len * 1.02, -len * 0.26, len * 0.86, -len * 0.04); x.lineTo(len * 0.7, 0); x.lineTo(len * 0.86, len * 0.04); x.quadraticCurveTo(len * 1.02, len * 0.26, len * 0.78, len * 0.5); }
    else if (kind === 'lobed') { for (let k = 0; k <= 10; k++) { const a = (k / 10 - 0.5) * 4.4, r = len * (k % 2 ? 0.34 : [0.62, 0.86, 1, 0.86, 0.62, 0.62][Math.abs(k / 2 - 2.5) | 0]) * 0.62; x.lineTo(len * 0.36 + Math.cos(a) * r, Math.sin(a) * r); } }
    else if (kind === 'broad') { for (let k = 0; k <= 24; k++) { const t = k / 24, side = t < 0.5 ? 1 : -1, u = t < 0.5 ? t * 2 : 2 - t * 2, wave = 1 + 0.2 * Math.sin(u * 15); x.lineTo(len * u, side * w * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.8) * wave); } }
    else { x.moveTo(0, 0); x.bezierCurveTo(len * 0.25, -w * 0.72, len * 0.7, -w * 0.5, len, 0); x.bezierCurveTo(len * 0.7, w * 0.5, len * 0.25, w * 0.72, 0, 0); }
    x.closePath(); x.fill();
    x.strokeStyle = tone(l * 0.74); x.lineWidth = Math.max(1, N / 360); x.beginPath(); x.moveTo(0, 0); x.lineTo(len * (kind === 'lobed' || kind === 'fan' ? 0.7 : 0.94), 0); x.stroke();
    if (kind !== 'narrow' && kind !== 'fan') { x.globalAlpha = 0.5; for (let k = 1; k < 5; k++) for (const s of [-1, 1]) { x.beginPath(); x.moveTo(len * k * 0.18, 0); x.lineTo(len * (k * 0.18 + 0.16), s * w * 0.34); x.stroke(); } x.globalAlpha = 1; }
    x.fillStyle = 'rgba(255,255,255,0.16)'; x.beginPath(); x.ellipse(len * 0.5, -w * 0.16, len * 0.3, w * 0.12, 0, 0, TAU); x.fill();                 // the sheen along one half
  };
  const stem = (pts, w0, w1) => { x.strokeStyle = 'rgb(120,104,88)'; x.lineCap = 'round'; for (let i = 1; i < pts.length; i++) { x.lineWidth = w0 + (w1 - w0) * i / pts.length; x.beginPath(); x.moveTo(...pts[i - 1]); x.lineTo(...pts[i]); x.stroke(); } };
  for (const [fam, f] of Object.entries(TILE)) for (let v = 0; v < 2; v++) {
    const t = f * 2 + v, ox = (t % 4) * N, oy = Math.floor(t / 4) * N; x.save(); x.beginPath(); x.rect(ox + 2, oy + 2, N - 4, N - 4); x.clip(); x.translate(ox + N / 2, oy + N * 0.985);
    const bend = (random() - 0.5) * 0.5, at = s => [Math.sin(s * bend * 2) * N * 0.16 * s, -s * N * 0.9], twig = Array.from({ length: 13 }, (_, i) => at(i / 12));
    if (fam === 'frond') {                                                       // a whole frond: a rib and close leaflets that sweep back; the second is a fan
      for (let i = 0; i < 46; i++) for (const s of [-1, 1]) { const u = 0.06 + i / 46 * 0.93, [px, py] = v ? [0, -N * 0.3] : at(u), a = v ? -Math.PI / 2 + s * (i / 46) * 1.9 : -Math.PI / 2 + s * (1.25 - u * 0.5), len = v ? N * (0.52 - 0.12 * (i / 46)) : N * 0.46 * Math.sin(Math.PI * Math.pow(u, 0.6)) + N * 0.04;
        x.save(); x.translate(px, py); x.rotate(a + (random() - 0.5) * 0.08); x.fillStyle = tone(170 + random() * 70); x.beginPath(); x.moveTo(0, -N * 0.011); x.quadraticCurveTo(len * 0.6, -N * 0.016, len, N * 0.02 * (v ? 0 : 1)); x.lineTo(0, N * 0.011); x.fill(); x.restore(); }
      stem(v ? [[0, 0], [0, -N * 0.3]] : twig, N * 0.022, N * 0.006);
    } else if (fam === 'needle') {                                               // a spray: side twigs, each close set with needles
      stem(twig, N * 0.016, N * 0.006);
      for (let i = 1; i < 12; i++) for (const s of [-1, 1]) { const [px, py] = at(i / 12.5 + random() * 0.02), a = -Math.PI / 2 + s * (0.95 + random() * 0.2), len = N * (0.36 - 0.02 * i) * (0.75 + random() * 0.3);
        x.save(); x.translate(px, py); x.rotate(a); stem([[0, 0], [len, 0]], N * 0.008, N * 0.004); x.lineWidth = Math.max(1.2, N / 240);
        for (let k = 0; k < len; k += N * 0.011) for (const q of [-1, 1]) { x.strokeStyle = tone(160 + random() * 80); x.beginPath(); x.moveTo(k, 0); x.lineTo(k + N * 0.03, q * N * (v ? 0.05 : 0.034)); x.stroke(); } x.restore(); }
    } else {
      stem(twig, N * 0.014, N * 0.005); const n = { broad: 11, small: 19, fan: 15, lobed: 10, narrow: 22 }[fam], len = N * { broad: 0.25, small: 0.15, fan: 0.17, lobed: 0.27, narrow: 0.2 }[fam];
      for (let i = 0; i < n; i++) { const u = 0.12 + (i / n) * 0.86, [px, py] = at(u), s = i % 2 ? 1 : -1, a = -Math.PI / 2 + (i === n - 1 ? 0 : s * (0.75 + random() * 0.55));
        x.save(); x.translate(px, py); x.rotate(a); if (fam === 'lobed' || fam === 'fan') { stem([[0, 0], [len * 0.3, 0]], N * 0.005, N * 0.004); x.translate(len * 0.3, 0); } x.scale(1, random() < 0.25 ? 0.55 : 1); leaf(fam, len * (0.8 + random() * 0.35)); x.restore(); }   // (some are seen edge on)
    }
    x.restore();
  }
  // where nothing is drawn the colour is that of a leaf, so that the small copies of the picture do not darken at every edge
  const img = x.getImageData(0, 0, S, S), d = img.data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a < 255) { const k = a / 255; d[i] = d[i] + (168 - d[i]) * (1 - k); d[i + 1] = d[i + 1] + (182 - d[i + 1]) * (1 - k); d[i + 2] = d[i + 2] + (150 - d[i + 2]) * (1 - k); } }
  atlas = new THREE.DataTexture(new Uint8Array(d.buffer), S, S, THREE.RGBAFormat); atlas.colorSpace = THREE.SRGBColorSpace; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 4; atlas.needsUpdate = true;
  return atlas;
}
/** Bark: furrows that run up the stem and join, with the way its surface faces, so that the ridges catch the sun. { map, normalMap } */
export function barkMaps() {
  if (bark) return bark;
  const S = 256, h = new Float32Array(S * S), random = rng(31);
  for (let i = 0; i < 46; i++) { let u = random() * S; const w = 2 + random() * 5, deep = 0.4 + random() * 0.6, y0 = random() * S, len = S * (0.3 + random() * 0.9);
    for (let y = 0; y < len; y++) { u += Math.sin((y + y0) * 0.05 + i) * 0.35 + (random() - 0.5) * 0.5; for (let k = -w; k <= w; k++) { const j = ((Math.round(u + k) % S) + S) % S, q = ((Math.round(y0 + y) % S) + S) % S; h[q * S + j] = Math.max(h[q * S + j], deep * (1 - Math.abs(k) / w) * Math.min(1, y / 12, (len - y) / 12)); } } }
  const c = new Uint8Array(S * S * 4), n = new Uint8Array(S * S * 4), at = (i, j) => h[(((j % S) + S) % S) * S + (((i % S) + S) % S)];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const v = at(i, j), g = 232 - v * 120 + (random() - 0.5) * 22, k = (j * S + i) * 4; c[k] = g; c[k + 1] = g * 0.97; c[k + 2] = g * 0.93; c[k + 3] = 255;
    const dx = (at(i + 1, j) - at(i - 1, j)) * 2.6, dy = (at(i, j + 1) - at(i, j - 1)) * 2.6, l = Math.hypot(dx, dy, 1); n[k] = 128 + 127 * dx / l; n[k + 1] = 128 + 127 * dy / l; n[k + 2] = 128 + 127 / l; n[k + 3] = 255; }
  const tex = (data, srgb) => { const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return bark = { map: tex(c, true), normalMap: tex(n, false) };
}

// ---------------------------------------------------------------- growing
/** One tree, a unit high. { wood, leaves, woodMid, leavesMid }: geometries with position, normal, colour, uv. A generator. */
function* grow(h, spec, seed, metres) {
  const random = rng(seed * 7919 + 13), W = { pos: [], nrm: [], col: [], uv: [], idx: [] }, Wm = { pos: [], nrm: [], col: [], uv: [], idx: [] }, cards = [], trunk = new THREE.Color(spec.trunk || '#6b5a48');
  const leaves = (spec.leaves || ['#4f8a3c']).map(c => new THREE.Color(c)), C = V(0, h.c ?? 0.6, 0), R = V(h.rx ?? 0.35, h.ry ?? 0.35, h.rx ?? 0.35);
  /** A limb as a tube through points, with a radius at each. */
  const tube = (to, pts, rad, sides, flare = false) => { const base = to.pos.length / 3, n = pts.length, a = V(), b = V(), d = V(), q = V();
    let len = 0; for (let i = 0; i < n; i++) { d.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize(); a.crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(); b.crossVectors(d, a);
      if (i) len += pts[i].distanceTo(pts[i - 1]); const around = Math.max(1, Math.round(rad[0] * metres * TAU / 0.9)), shade = 0.62 + 0.38 * Math.min(1, rad[i] * metres / 0.12);
      for (let s = 0; s <= sides; s++) { const t = s / sides * TAU, ridge = flare && i < 2 ? 1 + (i ? 0.07 : 0.2) * Math.sin(t * 5 + seed) : 1; q.copy(a).multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t));
        to.pos.push(pts[i].x + q.x * rad[i] * ridge, pts[i].y + q.y * rad[i] * ridge, pts[i].z + q.z * rad[i] * ridge); to.nrm.push(q.x, q.y, q.z); to.col.push(trunk.r * shade, trunk.g * shade, trunk.b * shade); to.uv.push(s / sides * around, len * metres / 1.1); } }
    for (let i = 0; i + 1 < n; i++) for (let s = 0; s < sides; s++) { const p = base + i * (sides + 1) + s; to.idx.push(p, p + 1, p + sides + 1, p + 1, p + sides + 2, p + sides + 1); } };
  /** How far from p along d the crown's shell is. */
  const shell = (p, d) => { const ox = (p.x - C.x) / R.x, oy = (p.y - C.y) / R.y, oz = (p.z - C.z) / R.z, dx = d.x / R.x, dy = d.y / R.y, dz = d.z / R.z, A = dx * dx + dy * dy + dz * dz, B = 2 * (ox * dx + oy * dy + oz * dz), K = ox * ox + oy * oy + oz * oz - 1, D = B * B - 4 * A * K; return D < 0 ? 0 : Math.max(0, (-B + Math.sqrt(D)) / (2 * A)); };
  const card = (p, axis, size, tip = false) => cards.push({ p: p.clone(), axis: axis.clone(), size, tip, tone: random(), spin: random() * TAU, tile: random() < 0.5 ? 0 : 1 });
  const twigSize = Math.min(0.13, Math.max(0.05, (h.fam === 'needle' ? 0.62 : 0.43) / metres));
  if (h.palm) {
    const lean = V((random() - 0.5) * 0.16, 0, (random() - 0.5) * 0.16), top = 0.84 + random() * 0.05, pts = [], rad = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(V(lean.x * t * t, top * t - (i ? 0 : 0.04), lean.z * t * t)); rad.push((h.fan ? 0.03 : 0.024) * (i === 0 ? 1.5 : i === 1 ? 1.15 : 1 - 0.25 * t)); }
    tube(W, pts, rad, 9, true); tube(Wm, pts, rad, 6, true);
    const head = pts[8]; for (let i = 0; i < h.fronds; i++) { const a = i * 2.39996 + random() * 0.3, el = 1.25 - (i / h.fronds) * 1.75 + (random() - 0.5) * 0.2;
      cards.push({ frond: true, p: head.clone(), dir: V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), len: h.reach * (0.8 + random() * 0.35), tone: random(), droop: 0.5 + random() * 0.5 + (el < 0 ? 0.3 : 0) }); }
  } else {
    // the stem: straight to the top for a spruce or a ginkgo, else to where it forks
    const top = h.leader ? Math.min(0.99, C.y + R.y) : h.bole + 0.1 + random() * 0.06, r0 = (h.leader ? 0.02 : 0.026) * (0.9 + random() * 0.25), sway = V((random() - 0.5) * 0.07, 0, (random() - 0.5) * 0.07), pts = [], rad = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, y = i === 0 ? -0.04 : top * t; pts.push(V(sway.x * Math.sin(t * Math.PI) + sway.x * t, y, sway.z * Math.sin(t * Math.PI) + sway.z * t)); rad.push(r0 * (i === 0 ? 2.0 : i === 1 ? 1.28 : h.leader ? 1 - 0.9 * t : 1 - 0.3 * t)); }
    tube(W, pts, rad, 10, true); tube(Wm, pts, rad, 6, true);
    const on = y => { const t = Math.max(0, Math.min(1, y / top)), i = Math.min(7, Math.floor(t * 8)), f = t * 8 - i; return [pts[i].clone().lerp(pts[i + 1], f), rad[i] + (rad[i + 1] - rad[i]) * f]; };
    const limb = (p0, dir, len, r, order) => {
      const segs = order === 1 ? 6 : order === 2 ? 4 : 2, path = [p0.clone()], rr = [r], d = dir.clone(), p = p0.clone(), dirs = [d.clone()];
      for (let s = 1; s <= segs; s++) { d.y += (order === 1 ? h.rise : order === 2 ? h.rise * 0.5 : 0.1) / segs - (order >= 2 && h.hang ? h.hang / segs : 0); d.x += (random() - 0.5) * 0.22; d.z += (random() - 0.5) * 0.22; d.normalize(); p.addScaledVector(d, len / segs); path.push(p.clone()); dirs.push(d.clone()); rr.push(r * (1 - 0.8 * s / segs)); }
      if (order < 3 || spec.bare) tube(W, path, rr, order === 1 ? 6 : order === 2 ? 4 : 3); if (order === 1) tube(Wm, path, rr, 4);                 // (the last twigs are in the leaves' own picture, but for a tree that stands bare)
      const at = t => { const i = Math.min(segs - 1, Math.floor(t * segs)), f = t * segs - i; return [path[i].clone().lerp(path[i + 1], f), dirs[i + 1], rr[i] + (rr[i + 1] - rr[i]) * f]; };
      if (order < 3) { const many = h.limbs > 12, n = order === 1 ? (many ? 4 : 6) + Math.floor(random() * (many ? 2 : 3)) : (many ? 3 : 4) + Math.floor(random() * 2); let phi = random() * TAU;
        for (let k = 0; k < n; k++) { const t = 0.28 + 0.7 * (k + random() * 0.6) / n, [q, qd, qr] = at(Math.min(0.98, t)), u = V().crossVectors(qd, UP).normalize(), v = V().crossVectors(u, qd), ang = (order === 1 ? 48 : 40) * (0.8 + random() * 0.4) * Math.PI / 180;
          phi = h.flat ? (k % 2 ? 0 : Math.PI) + (random() - 0.5) * 0.5 : phi + 2.39996 + (random() - 0.5) * 0.6;
          const cd = qd.clone().multiplyScalar(Math.cos(ang)).addScaledVector(u, Math.cos(phi) * Math.sin(ang)).addScaledVector(v, Math.sin(phi) * Math.sin(ang)).normalize(), room = shell(q, cd);
          limb(q, cd, Math.max(twigSize * 0.6, Math.min(len * (order === 1 ? 0.5 : 0.48) * (1.1 - 0.5 * t), h.hang && order === 2 ? len : room * 0.96 + twigSize * 0.2)), qr * 0.62, order + 1); } }
      // leaves: all along the last twigs, on the outer part of those before, and a tuft at every end
      if (order >= 2) { const n = order === 3 ? 5 : 3; for (let k = 0; k < n; k++) { const [q, qd] = at(order === 3 ? 0.15 + 0.8 * k / n : 0.5 + 0.45 * k / n); card(q, qd, twigSize * (0.8 + random() * 0.45)); } }
      card(path[segs], dirs[segs], twigSize * (0.95 + random() * 0.4), true);
    };
    let phi = random() * TAU; const n = h.limbs + Math.floor(random() * 3) - 1;
    for (let k = 0; k < n; k++) { const t = k / (n - 1), y = h.leader ? h.bole + (top - h.bole - 0.03) * Math.pow(t, 0.9) : h.bole + (top - h.bole) * Math.min(1, t * 1.25), [p, r] = on(y); phi += 2.39996 + (random() - 0.5) * 0.5;
      const steep = h.leader ? 1 : 1 - 0.55 * Math.max(0, t * 1.25 - 0.75) / 0.5, ang = h.angle * steep * (0.85 + random() * 0.3) * Math.PI / 180, d = V(Math.cos(phi) * Math.sin(ang), Math.cos(ang), Math.sin(phi) * Math.sin(ang));
      const room = shell(p, d), len = h.leader && h.flat ? R.x * 1.05 * Math.pow(1 - t, 0.85) + 0.03 : room * (0.82 + random() * 0.22);
      limb(p, d, Math.max(0.05, len), Math.min(r * 0.7, r0 * (h.leader ? 0.34 : 0.62)), 1); if (k % 3 === 2) yield 'limb'; }
    if (h.leader) card(V(pts[8].x, top - twigSize * 0.5, pts[8].z), UP, twigSize * 1.2, true);
  }
  // the cards: whole, and one in five of them made larger for the middle distance
  const bare = spec.bare ? Math.max(0.03, 1 - spec.bare * 1.3) : 1, full = { pos: [], nrm: [], col: [], uv: [] }, mid = { pos: [], nrm: [], col: [], uv: [] }, tile = TILE[h.fam] ?? 0, a = V(), b = V(), nrm = V(), q = V(), tint = new THREE.Color();
  const quad = (to, p0, p1, right, w, u0, u1, v0, v1, k, body) => { const P = [[p0, -1, u0, v1], [p0, 1, u1, v1], [p1, 1, u1, v0], [p0, -1, u0, v1], [p1, 1, u1, v0], [p1, -1, u0, v0]];
    for (const [p, s, u, v] of P) { q.copy(p).addScaledVector(right, s * w / 2); to.pos.push(q.x, q.y, q.z);
      nrm.set((q.x - C.x) / (R.x * R.x), (q.y - C.y) / (R.y * R.y) + 0.6, (q.z - C.z) / (R.z * R.z)).normalize().multiplyScalar(body).addScaledVector(b, 1 - body).normalize(); to.nrm.push(nrm.x, nrm.y, nrm.z); to.col.push(tint.r * k, tint.g * k, tint.b * k); to.uv.push(u, v); } };
  let count = 0; const each = h.palm ? 1 : Math.max(1, Math.round(cards.length / (quality.lite ? 1300 : 3100)));
  for (let i = 0; i < cards.length; i++) { const c = cards[i]; if (i % 400 === 399) yield 'leaves';
    tint.copy(leaves[Math.floor(c.tone * leaves.length) % leaves.length]).multiplyScalar(h.dark ?? 1); tint.offsetHSL((c.tone - 0.5) * 0.035, 0, (c.tone * 7 % 1 - 0.5) * 0.07);
    if (c.frond) { const side = V().crossVectors(c.dir, UP).normalize(), d = c.dir.clone(), p = c.p.clone(), w = c.len * (h.fan ? 0.95 : 0.42), t0 = (tile * 2 + (h.fan ? 1 : 0)), u0 = (t0 % 4) / 4, v0 = Math.floor(t0 / 4) / 4;
      for (let s = 0; s < 4; s++) { const p1 = p.clone().addScaledVector(d, c.len / 4); b.crossVectors(side, d).normalize(); for (const to of [full, mid]) quad(to, p, p1, side, w, u0, u0 + 0.25, v0 + 0.25 * (1 - (s + 1) / 4), v0 + 0.25 * (1 - s / 4), 0.8 + 0.25 * c.tone, 0.35); p.copy(p1); d.y -= c.droop * 0.3; d.normalize(); }
      continue; }
    if ((hash2(i * 3.7, seed) % 1000) / 1000 > bare) continue; if (count++ % each) continue;
    const deep = Math.sqrt(((c.p.x - C.x) / R.x) ** 2 + ((c.p.y - C.y) / R.y) ** 2 + ((c.p.z - C.z) / R.z) ** 2), k = (0.62 + 0.42 * Math.min(1, Math.max(0, (deep - 0.3) / 0.6))) * (0.86 + 0.2 * Math.min(1, Math.max(0, (c.p.y - C.y) / R.y * 0.5 + 0.5)));   // darker within and below
    a.copy(c.axis).multiplyScalar(0.75).add(q.set(Math.cos(c.spin), h.hang ? -1.2 : 0.25, Math.sin(c.spin)).multiplyScalar(0.6)).normalize(); b.set(Math.sin(c.spin * 3), 0.7, Math.cos(c.spin * 3)); const right = V().crossVectors(a, b).normalize(); b.crossVectors(right, a);
    if (b.dot(q.set(c.p.x - C.x, c.p.y - C.y, c.p.z - C.z)) < 0) b.negate();
    const t0 = tile * 2 + c.tile, u0 = (t0 % 4) / 4, v0 = Math.floor(t0 / 4) / 4, tip = c.p.clone().addScaledVector(a, c.size);
    // whole, the card is in two parts with a bend between: a twig is not a board
    { const half = c.p.clone().addScaledVector(a, c.size * 0.5), a2 = a.clone().addScaledVector(b, -0.38 - 0.3 * (c.tone * 13 % 1)).normalize(), end = half.clone().addScaledVector(a2, c.size * 0.5);
      quad(full, c.p, half, right, c.size, u0, u0 + 0.25, v0 + 0.125, v0 + 0.25, k, 0.72); quad(full, half, end, right, c.size, u0, u0 + 0.25, v0, v0 + 0.125, k * 1.04, 0.72); }
    if ((count - 1) / each % 5 < 1) { const big = c.p.clone().addScaledVector(a, c.size * 2.15); quad(mid, c.p.clone().addScaledVector(a, -c.size * 0.3), big, right, c.size * 2.3, u0, u0 + 0.25, v0, v0 + 0.25, k, 0.8); }
  }
  yield 'tree';
  const make = (o, indexed) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); if (indexed) g.setIndex(o.idx); return g; };
  return { wood: make(W, true), leaves: make(full), woodMid: make(Wm, true), leavesMid: make(mid) };
}

/** For the tests: one tree of a habit, grown at once. */
export function growTree(habit, spec, seed = 1, metres = 8) { const it = grow(HABITS[habit], spec, seed, metres); for (;;) { const s = it.next(); if (s.done) return s.value; } }

// ---------------------------------------------------------------- what they are drawn with
const kept = new Map();                                                         // the grown trees, for every square after the first
let mats = null;
function materials(lod) {
  const B = barkMaps(), leafy = () => {
    const m = addSway(new THREE.MeshStandardMaterial({ vertexColors: true, map: leafAtlas(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.86, metalness: 0 }), { strength: 0.034, flutter: 0.02 }), sway = m.onBeforeCompile;
    // light through the leaves: what a leaf turned from the sun lets through, most when one looks towards the sun; and no flipping of the normal on the back, since it is the crown's
    const lights = THREE.ShaderChunk.lights_fragment_begin.replace(/(getDirectionalLightInfo\([\s\S]*?)(RE_Direct\()/, '$1leafSun += directLight.color * (0.1 + 0.5 * max(0.0, -dot(normal, directLight.direction))) * (0.35 + 0.65 * pow(max(0.0, dot(-geometryViewDir, directLight.direction)), 3.0));\n$2');
    m.onBeforeCompile = shader => { sway(shader);
      shader.vertexShader = 'varying float vTreeTint;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vTreeTint = fract(sin(dot(instanceMatrix[3].xz, vec2(0.57, 3.8))) * 4096.0);
        #else
          vTreeTint = 0.5;
        #endif`);
      shader.fragmentShader = 'varying float vTreeTint;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          { vec2 px = vMapUv * ${quality.lite ? 1024 : 2048}.0; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))))); diffuseColor.a *= 1.0 + 0.38 * min(lod, 5.0); }   // the small copies keep as much leaf as the large one
          diffuseColor.rgb *= mix(vec3(0.9, 0.97, 1.04), vec3(1.13, 1.02, 0.84), vTreeTint);
          float leafLum = dot(sampledDiffuseColor.rgb, vec3(0.3, 0.6, 0.1));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = gl_FrontFacing ? 0.48 : 0.92;')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          #ifdef DOUBLE_SIDED
            normal *= faceDirection;
          #endif
          { // the midrib and the veins are darker in the picture: taken as furrows, they turn the light as on a real blade
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
            vec2 dh = vec2(dFdx(leafLum), dFdy(leafLum)) * 0.02 * step(length(vViewPosition), 30.0);
            normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`)
        .replace('#include <lights_fragment_begin>', 'vec3 leafSun = vec3(0.0);\n' + lights)
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * leafSun * vec3(1.3, 1.12, 0.42) * (0.35 + 1.1 * leafLum * leafLum);\n  outgoingLight += diffuseColor.rgb * ambientLightColor * 0.22;\n#include <opaque_fragment>'); };
    m.customProgramCacheKey = () => 'grown-leaf2';
    return m; };
  const woody = () => addSway(new THREE.MeshStandardMaterial({ vertexColors: true, map: B.map, normalMap: B.normalMap, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.95 }), { strength: 0.034, flutter: 0.004 });
  const shadow = () => addSway(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafAtlas(), alphaTest: 0.3, side: THREE.DoubleSide }), { strength: 0.034, flutter: 0.02 });
  return { plainLeaf: lod.fade(leafy()), plainWood: lod.fade(woody()), plainDepth: lod.fade(shadow()), leaf: lod.fade(leafy(), 'near'), leafMid: lod.fade(leafy(), 'mid'), wood: lod.fade(woody(), 'near'), woodMid: lod.fade(woody(), 'mid'), depth: lod.fade(shadow(), 'near'), depthMid: lod.fade(shadow(), 'mid') };
}

/** Plants one kind of the presets as grown trees: three individuals, each whole, reduced and (through lod.kind) as a far picture. A generator; false when the kind is not a tree this grows. */
export function* plantGrown(group, lod, name, sp, items, scene) {
  const h = habitOf(name, sp.shape, scene); if (!h || !sp.height) return false;
  const M = lod.grown || (lod.grown = materials(lod)), n = quality.lite ? 2 : 3, metres = (sp.height[0] + sp.height[1]) / 2, sets = Array.from({ length: n }, () => []);
  const o = scene?.origin || [0, 0]; for (const t of items) sets[hash2(Math.round(t.x + o[0]) * 1.3, Math.round(t.z + o[1]) * 1.7) % n].push(t);   // (by its place on the map: the same individual from whichever square it is seen)
  for (let v = 0; v < n; v++) {                                                 // (every individual, in order, also one that does not stand in this square: beyond it the same count decides which is which)
    const key = [name, v, h.fam, h.rx, h.ry, h.bole, sp.trunk, (sp.leaves || []).join(), sp.bare || 0, metres, quality.lite].join('|'); let g = kept.get(key);
    if (!g) { g = yield* grow(h, sp, hash2(name.length * 31 + name.charCodeAt(0), v * 17 + 5) % 9973 + v, metres); kept.set(key, g); if (kept.size > 60) kept.delete(kept.keys().next().value); }
    const near = quality.lite ? null : 'near', add = (geometry, material, label, band, depth) => { if (!sets[v].length) return; const m = lod.pool(geometry, material, sets[v], label, band); if (depth) m.customDepthMaterial = depth; else if (band === 'mid') m.castShadow = false; group.add(m); };
    if (near) { add(g.wood, M.wood, 'Trunk ' + name, 'near'); add(g.leaves, M.leaf, 'Leaves ' + name, 'near', M.depth); add(g.woodMid, M.woodMid, 'Trunk mid ' + name, 'mid'); add(g.leavesMid, M.leafMid, 'Leaves mid ' + name, 'mid', M.depthMid); }
    else { add(g.woodMid, M.plainWood, 'Trunk ' + name); add(g.leavesMid, M.plainLeaf, 'Leaves ' + name, '', M.plainDepth); }   // (a phone: the reduced tree is the tree)
    lod.kind(name + ' ' + v, near ? [[g.wood, M.wood], [g.leaves, M.leaf]] : [[g.woodMid, M.plainWood], [g.leavesMid, M.plainLeaf]], sets[v]); yield 'grown';
  }
  return true;
}

let grate = null;
/** Where a tree stands in paving it stands in a pit: soil within a round iron grate, in place of a trunk run straight into the flags. */
export function treePits(lod, items, surface) {
  const paved = items.filter(t => t.sy > 3.5 && [4, 12, 13].includes(surface.classAt?.(t.x, t.z))); if (!paved.length) return null;
  if (!grate) { const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), random = rng(5);
    x.fillStyle = '#4a4038'; x.fillRect(0, 0, S, S); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${random() < 0.5 ? '30,24,20' : '120,104,86'},${0.15 + random() * 0.3})`; x.fillRect(random() * S, random() * S, 2 + random() * 3, 2 + random() * 3); }
    x.translate(S / 2, S / 2); x.strokeStyle = '#2b2c2e'; x.lineWidth = 7; for (const r of [0.47, 0.36]) { x.beginPath(); x.arc(0, 0, S * r, 0, TAU); x.stroke(); }
    x.lineWidth = 4.5; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; x.beginPath(); x.moveTo(Math.cos(a) * S * 0.2, Math.sin(a) * S * 0.2); x.lineTo(Math.cos(a) * S * 0.47, Math.sin(a) * S * 0.47); x.stroke(); }
    x.strokeStyle = 'rgba(210,210,205,0.25)'; x.lineWidth = 1.5; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU + 0.03; x.beginPath(); x.moveTo(Math.cos(a) * S * 0.2, Math.sin(a) * S * 0.2); x.lineTo(Math.cos(a) * S * 0.47, Math.sin(a) * S * 0.47); x.stroke(); }
    grate = new THREE.CanvasTexture(c); grate.colorSpace = THREE.SRGBColorSpace; grate.anisotropy = 4; }
  const g = new THREE.CircleGeometry(0.78, 28); g.rotateX(-Math.PI / 2);
  const m = lod.pool(g, lod.fade(new THREE.MeshStandardMaterial({ map: grate, roughness: 0.78, metalness: 0.25, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 })), paved.map(t => ({ x: t.x, y: surface.heightAt(t.x, t.z) + 0.012, z: t.z, rot: t.rot })), 'Tree pits');
  m.castShadow = false; m.receiveShadow = true; return m;
}
