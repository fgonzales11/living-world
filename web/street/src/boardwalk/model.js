// The Santa Cruz Beach Boardwalk as it is drawn: the Giant Dipper with its trains, and the rides beside it. The street view and the
// living map both build it from here; each hands over its own `paint`, since the two light the world differently.
//
//   paint(color, { rough, metal, glow, name }) -> a THREE.Material
//
// Everything stands in one group, in metres about BOARDWALK.at: x east, y up over the sea, z south.
import * as THREE from 'three';
import { BOARDWALK } from './data.js';
import { STUFF, beamMatrix, parts, rail, surveyedGround } from './parts.js';
import { CYCLE, LENGTH, TRAIN, beside, inTunnel, onLift, trackAt, trainAt, wrap } from './track.js';

const COLORS = { timber: '#f1efe8', deck: '#cfc8b8', steel: '#b9bfc4', dark: '#1d1b1e', cream: '#f3ead2', teal: '#1f8f93', red: '#c8322b', gold: '#e6b23a', roof: '#8d8f92', glass: '#33474f' };
const kept = new Map();   // the arithmetic of a level of detail, done once for all the squares one walks through
const box = () => new THREE.BoxGeometry(1, 1, 1);
const put = (list, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)));
function many(geometry, material, list, name) { const m = new THREE.InstancedMesh(geometry, material, list.length); list.forEach((q, i) => m.setMatrixAt(i, q)); m.name = name; m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); return m; }
/** A bar between two points. */
const bar = (list, a, b, w, h = w) => { const out = new Float32Array(16); beamMatrix({ a, b, w, h }, out); list.push(new THREE.Matrix4().fromArray(out)); };

/** Where the front seat's rider sits: the last thing a rider's eyes need (play.js). `lead` is the train's first car. */
export function seatAt(s, { row = 0, side = 0, up = 1.2 } = {}) { const lead = s + (TRAIN.cars - 1) / 2 * TRAIN.pitch, q = lead + 0.42 - row * 0.95, t = trackAt(q); return { ...t, s: wrap(q), eye: beside(q, side, up, t) }; }

/**
 * { group, front, solids, trains, clock, held, aboard, train(), update(dt) } - `fine` how much is drawn (parts.js), `night` whether the bulbs are lit.
 */
export function buildModel({ paint, fine = 1, night = false, people = true }) {
  const group = new THREE.Group(); group.name = 'Santa Cruz Beach Boardwalk';
  const key = fine >= 1 ? 1 : 0.5, ground = surveyedGround; let work = kept.get(key);
  if (!work) {
    const p = parts(ground, key), by = STUFF.map(() => []); for (const b of p.beams) by[b.k].push(b);
    const matrices = by.map(l => { const out = new Float32Array(l.length * 16); l.forEach((b, i) => beamMatrix(b, out, i * 16)); return out; });
    work = { matrices, bulbs: p.bulbs, solids: p.solids, front: p.front, rails: [-0.56, 0.56].map(s => rail(s)) }; kept.set(key, work);
  }
  const mats = {}, mat = (name, more = {}) => mats[name] ||= paint(COLORS[name] || name, { name, rough: name === 'steel' ? 0.35 : 0.82, metal: name === 'steel' ? 0.7 : 0, ...more });
  STUFF.forEach((name, k) => { const list = work.matrices[k]; if (!list.length) return;
    // cut along the ride's length, so that what lies behind one is not drawn
    const n = list.length / 16, cuts = name === 'timber' ? 6 : 1, bins = Array.from({ length: cuts }, () => []); for (let i = 0; i < n; i++) bins[Math.min(cuts - 1, Math.max(0, Math.floor((list[i * 16 + 12] - 90) / 185 * cuts)))].push(i);
    for (const bin of bins) { if (!bin.length) continue; const m = new THREE.InstancedMesh(box(), mat(name), bin.length); bin.forEach((i, j) => { for (let q = 0; q < 16; q++) m.instanceMatrix.array[j * 16 + q] = list[i * 16 + q]; }); m.name = 'Giant Dipper, ' + name; m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); group.add(m); } });
  const red = paint('#c5251f', { name: 'rail', rough: 0.4, metal: 0.45 });
  for (const r of work.rails) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(r.position.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.normal.slice(), 3)); g.setIndex(new THREE.BufferAttribute(r.index.slice(), 1)); const m = new THREE.Mesh(g, red); m.name = 'Giant Dipper, rail'; m.castShadow = false; m.receiveShadow = true; group.add(m); }
  { const lamp = paint(night ? '#ffd890' : '#fff4d8', { name: 'bulb', rough: 0.4, glow: night ? 2.4 : 0 }), list = []; for (const [x, y, z] of work.bulbs) put(list, x, y, z, 0.075, 0.075, 0.075); const m = many(new THREE.OctahedronGeometry(1, fine >= 1 ? 1 : 0), lamp, list.map(q => q), 'Giant Dipper, bulbs'); m.castShadow = false; group.add(m); }

  // ---- the two trains
  const trains = [0, 1].map(k => buildTrain(paint, k, people)); for (const t of trains) group.add(t.group);
  const rides = buildRides(paint, mat, ground, fine, night, people); group.add(rides.group);
  const api = { group, front: work.front, solids: [...work.solids, ...rides.solids], trains, clock: 30, held: false, aboard: false, driven: false,
    /** The train the rider sits in is the first; the other is half a round behind it. */
    train: () => trainAt(api.clock),
    /** Where the middle of each train is, in the model's metres, for whoever listens. */
    heard: () => [0, 1].map(k => { const t = trainAt(api.clock + k * CYCLE / 2), p = trackAt(t.s).p; return { x: p[0], y: p[1], z: p[2], v: t.v, lift: t.riding && onLift(t.s) }; }),
    update(dt) { if (!api.held) api.clock = (api.clock + dt) % CYCLE; trains.forEach((t, k) => t.place(trainAt(api.clock + k * CYCLE / 2), k === 0 && api.aboard)); rides.update(dt); } };
  api.update(0); return api;
}

/** One train: six open cars of two benches, with those who ride in them. */
function buildTrain(paint, k, people) {
  const group = new THREE.Group(), body = paint(k ? '#1d4fa0' : '#c22a26', { name: 'car' + k, rough: 0.3, metal: 0.25 }), trim = paint('#e9c34f', { name: 'trim', rough: 0.35, metal: 0.4 }), seat = paint('#2b2224', { name: 'seat', rough: 0.9 }), iron = paint('#4c5157', { name: 'iron', rough: 0.5, metal: 0.6 });
  const hull = (() => { const s = new THREE.Shape(); s.moveTo(-1.04, 0.16); s.lineTo(0.95, 0.16); s.quadraticCurveTo(1.2, 0.2, 1.17, 0.45); s.quadraticCurveTo(1.12, 0.78, 0.86, 0.8); s.lineTo(0.5, 0.62); s.lineTo(-0.28, 0.6); s.lineTo(-0.5, 0.72); s.lineTo(-1.04, 0.72); s.closePath(); return s; })();
  const side = new THREE.ExtrudeGeometry(hull, { depth: 0.07, bevelEnabled: false }); side.rotateY(-Math.PI / 2);   // the shape's x now points along the track (z), its depth across it
  const sides = new THREE.InstancedMesh(side, body, TRAIN.cars * 2), boxes = [], add = (material, list) => { const m = new THREE.InstancedMesh(box(), material, TRAIN.cars * list.length); boxes.push({ m, list }); group.add(m); };
  const at = (x, y, z, sx, sy, sz, rx = 0) => { const l = []; put(l, x, y, z, sx, sy, sz, 0, rx); return l[0]; };
  add(body, [at(0, 0.44, 1.07, 1.24, 0.52, 0.16, 0.15), at(0, 0.45, -1.0, 1.24, 0.56, 0.08)]);
  add(trim, [at(0.68, 0.66, 0, 0.05, 0.06, 1.9), at(-0.68, 0.66, 0, 0.05, 0.06, 1.9), at(0, 0.24, 1.2, 0.9, 0.1, 0.06)]);
  add(seat, [at(0, 0.2, 0, 1.26, 0.08, 2.1), at(0, 0.4, 0.2, 1.2, 0.14, 0.42), at(0, 0.72, -0.05, 1.2, 0.6, 0.09, 0.14), at(0, 0.4, -0.75, 1.2, 0.14, 0.42), at(0, 0.68, -0.96, 1.2, 0.6, 0.09, 0.1)]);
  add(iron, [at(0, 0.62, 0.52, 1.2, 0.05, 0.05), at(0, 0.62, -0.42, 1.2, 0.05, 0.05), at(0, 0.06, 0.62, 1.16, 0.14, 0.3), at(0, 0.06, -0.62, 1.16, 0.14, 0.3), at(0, 0.18, -1.2, 0.12, 0.08, 0.3)]);
  group.add(sides); const M = new THREE.Matrix4(), Q = new THREE.Matrix4(), all = [sides, ...boxes.map(b => b.m)];
  // ---- riders: a body, a head, hair and two arms, which go up when the train drops
  const seats = []; for (let c = 0; c < TRAIN.cars; c++) for (let r = 0; r < 2; r++) for (const x of [-0.3, 0.3]) seats.push({ c, r, x, z: 0.18 - r * 0.95 });
  const rnd = i => { const v = Math.sin(i * 91.7 + k * 13.1) * 43758.5; return v - Math.floor(v); }, taken = seats.map((_, i) => rnd(i + 3) < 0.86);
  let who = null; if (people) {
    const cloth = paint('#ffffff', { name: 'cloth', rough: 0.95 }), skin = paint('#ffffff', { name: 'skin', rough: 0.7 }), hair = paint('#ffffff', { name: 'hair', rough: 0.9 }), n = seats.length;
    who = { body: new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.3, 3, 8), cloth, n), head: new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 10, 8), skin, n), hair: new THREE.InstancedMesh(new THREE.SphereGeometry(0.127, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, n), arm: new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.042, 0.42, 2, 6).translate(0, 0.24, 0), skin, n * 2) };
    const CLOTH = ['#d9483b', '#2f6db5', '#f0f0ea', '#3a7d4f', '#e2b13c', '#27303d', '#8f5aa8', '#e58a9f'], SKIN = ['#e9b996', '#c98d63', '#8d5a3b', '#f0cbb0', '#5f3b28'], HAIR = ['#2a1d16', '#5a3a22', '#b98a4a', '#111111', '#7a7a78'], C = new THREE.Color();
    for (let i = 0; i < n; i++) { who.body.setColorAt(i, C.set(CLOTH[Math.floor(rnd(i + 11) * 8)])); const s = C.set(SKIN[Math.floor(rnd(i + 23) * 5)]).clone(); who.head.setColorAt(i, s); who.arm.setColorAt(i * 2, s); who.arm.setColorAt(i * 2 + 1, s); who.hair.setColorAt(i, C.set(HAIR[Math.floor(rnd(i + 37) * 5)])); }
    all.push(...Object.values(who)); group.add(...Object.values(who));
  }
  for (const m of all) { m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.name = 'Giant Dipper, train'; }
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), local = new THREE.Matrix4(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1), qn = new THREE.Quaternion(), ps = new THREE.Vector3(); let lift = 0, was = -1;
  const place = (state, aboard) => {
    if (state.s === was && !aboard && place.was === aboard) return; was = state.s; place.was = aboard;
    const drop = trackAt(state.s + 3).f[1] < -0.22 && state.v > 6 ? 1 : 0; lift += (drop - lift) * 0.12;
    for (let c = 0; c < TRAIN.cars; c++) {
      const s = state.s + ((TRAIN.cars - 1) / 2 - c) * TRAIN.pitch, a = beside(s - 0.8, 0, 0.02), b = beside(s + 0.8, 0, 0.02), t = trackAt(s); Z.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); X.set(-t.r[0], -t.r[1], -t.r[2]).addScaledVector(Z, t.r[0] * Z.x + t.r[1] * Z.y + t.r[2] * Z.z).normalize(); Y.crossVectors(Z, X);
      M.makeBasis(X, Y, Z).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      for (const e of [0, 1]) sides.setMatrixAt(c * 2 + e, Q.copy(M).multiply(local.makeTranslation(e ? 0.7 : -0.63, 0, 0)));
      for (const { m, list } of boxes) list.forEach((q, i) => m.setMatrixAt(c * list.length + i, Q.multiplyMatrices(M, q)));
      if (who) for (let i = c * 4; i < c * 4 + 4; i++) { const u = seats[i], gone = !taken[i] || (aboard && i < 2), y = 0.86 + rnd(i) * 0.05, z = u.z; local.makeScale(gone ? 0 : 1, gone ? 0 : 1, gone ? 0 : 0.8).setPosition(u.x, y, z); who.body.setMatrixAt(i, Q.multiplyMatrices(M, local));
        local.makeScale(...(gone ? [0, 0, 0] : [1, 1.12, 1])).setPosition(u.x, y + 0.43, z + 0.02); who.head.setMatrixAt(i, Q.multiplyMatrices(M, local)); local.elements[13] += 0.02; local.elements[14] -= 0.015; who.hair.setMatrixAt(i, Q.multiplyMatrices(M, local));
        for (const e of [0, 1]) { const up = lift * (rnd(i + 51) < 0.6 ? 1 : 0), side = e ? 1 : -1; E.set(1.75 - 1.6 * up, 0, -side * 0.2 * up); local.compose(ps.set(u.x + side * 0.19, y + 0.2, z + 0.03), qn.setFromEuler(E), gone ? ps.clone().set(0, 0, 0) : ONE); who.arm.setMatrixAt(i * 2 + e, Q.multiplyMatrices(M, local)); } }
    }
    for (const m of all) m.instanceMatrix.needsUpdate = true;
  };
  return { group, place };
}

/** The Sky Glider, the Double Shot, the Sea Swings and the Ferris wheel. Where they stand is surveyed; how they look is plain. */
function buildRides(paint, mat, ground, fine, night, people) {
  const group = new THREE.Group(), solids = [], R = BOARDWALK.rides, moves = [], white = mat('timber'), steel = mat('steel'), HUES = ['#d63a32', '#f0b52e', '#2a78c2', '#2f9a62', '#e9762b', '#8b4fa5'];
  const bulbs = []; const post = (x, z, r, h) => solids.push([x, z, x, z, r, h]);
  // ---- the Sky Glider: a chair lift over the length of the Boardwalk
  { const g = R.glider, frames = [], y0 = g.towers.map(([x, n]) => ground(x, -n)), high = g.high, a = g.ends[0], b = g.ends[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dn = (b[1] - a[1]) / L, off = 1.6;
    g.towers.forEach(([x, n], i) => { const y = y0[i], top = y + high; bar(frames, [x, y - 0.4, -n], [x, top + 0.2, -n], 0.36); bar(frames, [x - dn * -2, top, -n + dx * -2], [x - dn * 2, top, -n + dx * 2], 0.16, 0.28); post(x, -n, 0.35, 11); });
    const line = side => { const pts = [[a[0], ground(a[0], -a[1]) + high - 1, a[1]], ...g.towers.map(([x, n], i) => [x, y0[i] + high + 0.16, n]), [b[0], ground(b[0], -b[1]) + high - 1, b[1]]], out = []; for (let i = 1; i < pts.length; i++) for (let j = i === 1 ? 0 : 1; j <= 8; j++) { const t = j / 8, p = pts[i - 1], q = pts[i], sag = Math.min(0.55, Math.hypot(q[0] - p[0], q[2] - p[2]) * 0.012) * 4 * t * (1 - t); out.push([p[0] + (q[0] - p[0]) * t - dn * off * side, p[1] + (q[1] - p[1]) * t - sag, -(p[2] + (q[2] - p[2]) * t + dx * off * side)]); } return out; };
    const go = line(1), back = line(-1).reverse(), loop = [...go, ...back], cable = []; for (let i = 0; i < loop.length; i++) bar(cable, loop[i], loop[(i + 1) % loop.length], 0.045);
    for (const e of [a, b]) { const y = ground(e[0], -e[1]); bar(frames, [e[0], y - 0.4, -e[1]], [e[0], y + high - 0.8, -e[1]], 0.6); put(frames, e[0], y + high - 0.95, -e[1], 3.3, 0.2, 3.3); post(e[0], -e[1], 0.6, 11); }
    group.add(many(box(), white, frames, 'Sky Glider'), many(box(), mat('dark'), cable, 'Sky Glider, cable'));
    const len = [0]; for (let i = 0; i < loop.length; i++) len.push(len[i] + Math.hypot(...[0, 1, 2].map(q => loop[(i + 1) % loop.length][q] - loop[i][q]))); const total = len[loop.length], count = Math.round(total / 14);
    const pieces = [[0, -1.0, 0, 0.05, 2.0, 0.05], [0, -2.35, 0.1, 1.15, 0.08, 0.5], [0, -2.05, -0.16, 1.15, 0.55, 0.07], [0, -2.0, 0.36, 1.15, 0.05, 0.05]], hung = pieces.map((_, i) => { const m = new THREE.InstancedMesh(box(), i ? paint('#ffffff', { name: 'chair', rough: 0.5 }) : steel, count); const C = new THREE.Color(); if (i) for (let c = 0; c < count; c++) m.setColorAt(c, C.set(HUES[c % HUES.length])); m.frustumCulled = false; m.castShadow = true; m.name = 'Sky Glider, chairs'; group.add(m); return m; });
    let t0 = 0; const M = new THREE.Matrix4(), Q = new THREE.Matrix4(), D = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), P = pieces.map(p => { const l = []; put(l, ...p); return l[0]; });
    moves.push(dt => { t0 = (t0 + dt * 1.15) % total; for (let c = 0; c < count; c++) { const q = (t0 + c * total / count) % total; let i = 0; while (len[i + 1] < q) i++; const p = loop[i], n = loop[(i + 1) % loop.length], t = (q - len[i]) / (len[i + 1] - len[i]); D.set(n[0] - p[0], 0, n[2] - p[2]).normalize(); S.crossVectors(UP, D); M.makeBasis(S, UP, D).setPosition(p[0] + (n[0] - p[0]) * t, p[1] + (n[1] - p[1]) * t, p[2] + (n[2] - p[2]) * t); hung.forEach((m, j) => m.setMatrixAt(c, Q.multiplyMatrices(M, P[j]))); } for (const m of hung) m.instanceMatrix.needsUpdate = true; }); }
  // ---- the Double Shot: a lattice tower of 38 m with a ring of seats shot up it
  { const [x, n] = R.shot, z = -n, y = ground(x, z), H = 38, w = 0.95, l = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { bar(l, [x + a * w, y - 0.4, z + b * w], [x + a * w, y + H, z + b * w], 0.17); }
    const S = fine >= 1 ? 1.9 : 3.8; for (let h = 0; h < H - 0.5; h += S) [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].forEach(([a, b, c, d], i) => { bar(l, [x + a * w, y + h, z + b * w], [x + c * w, y + h, z + d * w], 0.09); bar(l, [x + a * w, y + h, z + b * w], [x + c * w, y + Math.min(H, h + S), z + d * w], 0.07); if (i % 2 === 0) bulbs.push([x + a * (w + 0.12), y + h, z + b * (w + 0.12)]); });
    group.add(many(box(), paint('#f2f2ee', { name: 'shot', rough: 0.45, metal: 0.3 }), l, 'Double Shot')); post(x, z, 2.9, 38); const pad = []; put(pad, x, y + 0.12, z, 7, 0.5, 7); put(pad, x, y + H + 0.3, z, 2.5, 0.6, 2.5); group.add(many(box(), mat('teal'), pad, 'Double Shot, base'));
    const ring = [], legs = []; for (let i = 0; i < 12; i++) { const s = Math.floor(i / 3), k = (i % 3 - 1) * 0.72, r = 1.75, a = s * Math.PI / 2, X = Math.cos(a) * r - Math.sin(a) * k, Z = Math.sin(a) * r + Math.cos(a) * k; put(ring, X, 1.0, Z, 0.5, 1.15, 0.6, -a); if (people) { put(legs, X + Math.cos(a) * 0.32, 0.95, Z + Math.sin(a) * 0.32, 0.26, 0.62, 0.36, -a); put(legs, X + Math.cos(a) * 0.32, 1.4, Z + Math.sin(a) * 0.32, 0.2, 0.22, 0.18, -a); } } for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2; put(ring, Math.cos(a) * 1.3, 0.9, Math.sin(a) * 1.3, 0.25, 0.3, 2.6, -a); }
    const car = new THREE.Group(); car.add(many(box(), mat('red'), ring, 'Double Shot, seats')); if (legs.length) { const m = many(box(), paint('#ffffff', { name: 'cloth', rough: 0.95 }), legs, 'Double Shot, riders'); const C = new THREE.Color(); for (let i = 0; i < legs.length; i++) m.setColorAt(i, C.set(i % 2 ? '#c98d63' : HUES[(i * 5) % 6])); car.add(m); } car.position.set(x, y + 0.6, z); group.add(car);
    let t = 0; moves.push(dt => { t = (t + dt) % 34; let h = 0; if (t > 12 && t < 30) { const q = t - 12; h = q < 1.6 ? 33 * Math.sin(q / 1.6 * Math.PI / 2) : 33 * Math.exp(-(q - 1.6) * 0.17) * (0.5 + 0.5 * Math.cos((q - 1.6) * 1.55)) * Math.max(0, 1 - Math.max(0, q - 14) / 4); } car.position.y = y + 0.6 + h; }); }
  // ---- the Sea Swings: a turning canopy with chairs on chains
  { const [x, n] = R.swings, z = -n, y = ground(x, z), turn = new THREE.Group(), l = [], chains = [], seats = [], N = fine >= 1 ? 24 : 16; const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 7.6, 16).translate(x, y + 3.8, z), mat('cream')); drum.castShadow = drum.receiveShadow = true; drum.name = 'Sea Swings'; group.add(drum); post(x, z, 3.4, 8);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 3.7, 1.0, 24), mat('teal')), cone = new THREE.Mesh(new THREE.ConeGeometry(4.3, 1.5, 24), mat('red')); top.position.y = 7.6; cone.position.y = 8.8; for (const m of [top, cone]) { m.castShadow = true; m.name = 'Sea Swings, canopy'; turn.add(m); }
    const swing = 0.5; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, r0 = i % 2 ? 3.9 : 3.2, r1 = r0 + Math.sin(swing) * 4.2, y1 = 7.3 - Math.cos(swing) * 4.2, X = Math.cos(a), Z = Math.sin(a); for (const s of [-0.22, 0.22]) bar(chains, [X * r0 - Z * s, 7.2, Z * r0 + X * s], [X * r1 - Z * s, y1, Z * r1 + X * s], 0.025); put(seats, X * r1, y1, Z * r1, 0.42, 0.07, 0.5, -a, 0, 0.45); put(seats, X * (r1 - 0.2), y1 + 0.25, Z * (r1 - 0.2), 0.06, 0.5, 0.5, -a, 0, 0.45); if (people && i % 3) put(l, X * (r1 - 0.02), y1 + 0.38, Z * (r1 - 0.02), 0.26, 0.66, 0.36, -a, 0, 0.45); bulbs.push([0, 0, 0, turn, X * 4.15, 7.95, Z * 4.15]); }
    turn.add(many(box(), steel, chains, 'Sea Swings, chains'), many(box(), mat('gold'), seats, 'Sea Swings, seats')); if (l.length) { const m = many(box(), paint('#ffffff', { name: 'cloth', rough: 0.95 }), l, 'Sea Swings, riders'), C = new THREE.Color(); l.forEach((_, i) => m.setColorAt(i, C.set(HUES[(i * 7) % 6]))); turn.add(m); } turn.position.set(x, y, z); group.add(turn); moves.push(dt => { turn.rotation.y -= dt * 0.75; }); }
  // ---- the Ferris wheel
  { const [x, n] = R.wheel, z = -n, y = ground(x, z), H = 10.2, r = 8.5, turn = new THREE.Group(), hold = new THREE.Group(), rim = [], legs = [], N = 14, P = i => { const a = i / N * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; };
    for (const s of [-0.95, 0.95]) for (let i = 0; i < N * 2; i++) { const a = i / (N * 2) * Math.PI * 2, b = (i + 1) / (N * 2) * Math.PI * 2; bar(rim, [Math.cos(a) * r, Math.sin(a) * r, s], [Math.cos(b) * r, Math.sin(b) * r, s], 0.1); bar(rim, [Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, s], [Math.cos(b) * r * 0.55, Math.sin(b) * r * 0.55, s], 0.07); if (i % 2 === 0) { bar(rim, [0, 0, s * 0.7], [Math.cos(a) * r, Math.sin(a) * r, s], 0.09); bulbs.push([0, 0, 0, turn, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, s * 1.1], [0, 0, 0, turn, Math.cos(a) * r, Math.sin(a) * r, s * 1.12]); } }
    for (let i = 0; i < N; i++) { const [c, s] = P(i); bar(rim, [c * r, s * r, -0.95], [c * r, s * r, 0.95], 0.07); } bar(rim, [0, 0, -1.7], [0, 0, 1.7], 0.4);
    for (const s of [-1.65, 1.65]) for (const f of [-1, 1]) bar(legs, [f * 4.2, -0.3, s * 1.25], [0, H, s], 0.28); put(legs, 0, 0.15, 0, 10, 0.5, 5.2); const a = many(box(), white, rim, 'Ferris wheel'); a.frustumCulled = false; turn.add(a); turn.position.y = H; hold.add(turn, many(box(), mat('teal'), legs, 'Ferris wheel, legs')); hold.position.set(x, y, z); hold.rotation.y = 0.3; group.add(hold); post(x, z, 3.4, 18);
    const tub = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.62, 0.5, 0.75, 10), paint('#ffffff', { name: 'tub', rough: 0.45 }), N), roof = new THREE.InstancedMesh(new THREE.ConeGeometry(0.85, 0.45, 10), paint('#ffffff', { name: 'tub', rough: 0.45 }), N), C = new THREE.Color(), M = new THREE.Matrix4(); for (let i = 0; i < N; i++) { tub.setColorAt(i, C.set(HUES[i % 6])); roof.setColorAt(i, C.set(HUES[(i + 2) % 6])); } for (const m of [tub, roof]) { m.frustumCulled = false; m.castShadow = true; m.name = 'Ferris wheel, cars'; hold.add(m); }
    let q = 0; moves.push(dt => { q += dt * 0.16; turn.rotation.z = q; for (let i = 0; i < N; i++) { const a = q + i / N * Math.PI * 2, X = Math.cos(a) * r, Y = H + Math.sin(a) * r; tub.setMatrixAt(i, M.makeTranslation(X, Y - 1.35, 0)); roof.setMatrixAt(i, M.makeTranslation(X, Y - 0.1, 0)); } tub.instanceMatrix.needsUpdate = roof.instanceMatrix.needsUpdate = true; }); }
  { const lamp = paint(night ? '#ffd890' : '#fff4d8', { name: 'bulb', rough: 0.4, glow: night ? 2.4 : 0 }), sets = new Map(); for (const b of bulbs) { const on = b[3] || group; if (!sets.has(on)) sets.set(on, []); put(sets.get(on), ...(b[3] ? b.slice(4) : b), 0.09, 0.09, 0.09); } for (const [on, l] of sets) { const m = many(new THREE.OctahedronGeometry(1, 0), lamp, l, 'Boardwalk bulbs'); m.castShadow = false; if (on !== group) m.frustumCulled = false; on.add(m); } }
  return { group, solids, update(dt) { for (const f of moves) f(dt); } };
}
export { BOARDWALK, CYCLE, LENGTH, inTunnel, onLift };
