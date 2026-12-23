// Horse, dogs and birds: what each of them does with its joints. Arithmetic only, on top of gaits.js. Names of joints as in models/animals/*.glb.
import { Skeleton, Leg, Stepper, GAITS4, GAITS2, clamp, mix, soft, spring, frac } from './gaits.js';
const { sin, cos, max, min, abs, exp, PI, hypot, atan2 } = Math, TAU = PI * 2, S = () => ({ x: 0, v: 0 });

/** Measures of each kind, in metres at the size of its model. toes: where fore and hind feet stand; centre: what the trunk rocks round. */
export const KINDS = {
  horse: { toes: { fore: [0.15, 0, 0.6], hind: [0.131, 0, -0.608] }, centre: [1.2, -0.1], bob: 0.06, rock: 0.05, nod: 0.05, clavicle: 0.6, leg: 1.2,
    fore: { chain: ['UpperArm', 'Forearm', 'Hand'], foot: ['Finger0', 'Finger01'], bend: [-0.5, 1.15], open: [-1, 0], least: -0.5, most: 1.9 }, hind: { chain: ['Thigh', 'Calf', 'Foot'], foot: ['Toe0', 'Toe01'], bend: [1, -0.95], open: [1, -0.8], least: -0.62, most: 1.6 },
    step: { slow: 0.12, most: 1.16, reach: 0.34, shuffle: 0.2, quick: 0.42, lift: 0.13, order: ['walk', 'trot', 'canter', 'gallop'], change: { trot: 2.1, canter: 4.6, gallop: 8.6 }, stride: v => 1.22 + 0.385 * v } },
  shepherd: { toes: { fore: [0.112, 0, 0.35], hind: [0.092, 0, -0.29] }, centre: [0.5, 0], sit: 0.584, bob: 0.022, rock: 0.03, nod: 0.05, clavicle: 0.6, leg: 0.5, tail: 'down',
    fore: { chain: ['UpperArm', 'Forearm', 'Hand'], foot: ['Finger0'], bend: [-0.75, 0.9], open: [-1, -0.75], least: -0.32, most: 1.7 }, hind: { chain: ['Thigh', 'Calf', 'Foot'], foot: ['Toe0'], bend: [1, -0.9], open: [1, -0.65], least: -0.9, most: 2.5 },
    step: { slow: 0.08, most: 0.46, reach: 0.17, shuffle: 0.07, quick: 0.24, lift: 0.06, order: ['walk', 'trot', 'canter', 'gallop'], change: { trot: 1.25, canter: 3.1, gallop: 6 }, stride: v => 0.52 + 0.4 * v } },
  beagle: { toes: { fore: [0.085, 0, 0.196], hind: [0.063, 0, -0.235] }, centre: [0.3, 0], sit: 0.338, bob: 0.014, rock: 0.035, nod: 0.05, clavicle: 0.6, leg: 0.3, tail: 'up',
    fore: { chain: ['UpperArm', 'Forearm', 'Hand'], foot: ['Finger0'], bend: [-0.75, 0.9], open: [-1, 0], least: -0.5, most: 1.7 }, hind: { chain: ['Thigh', 'Calf', 'Foot'], foot: ['Toe0'], bend: [1, -0.9], open: [1, -0.84], least: -0.5, most: 2.5 },
    step: { slow: 0.06, most: 0.27, reach: 0.11, shuffle: 0.045, quick: 0.19, lift: 0.04, order: ['walk', 'trot', 'canter', 'gallop'], change: { trot: 0.95, canter: 2.5, gallop: 4.6 }, stride: v => 0.33 + 0.36 * v } },
};

/** Horse or dog. update(dt, s): s = { x, z, h, v, turn, pitch, ground(x, z) or null, air, graze, sit, sniff, wag, look } leaves a pose in `sk`. */
export class Quadruped {
  constructor(kind, joints, seed = Math.random()) {
    const K = this.K = KINDS[kind], sk = this.sk = new Skeleton(joints); this.kind = kind; this.horse = kind === 'horse'; this.clock = seed * 100; this.seed = seed;
    this.legs = [['L', 'hind'], ['L', 'fore'], ['R', 'hind'], ['R', 'fore']].map(([side, end]) => { const k = K[end], s = side === 'L' ? 1 : -1, toe = [K.toes[end][0] * s, 0, K.toes[end][2]]; return Object.assign(new Leg(sk, { ...k, chain: k.chain.map(n => side + n), foot: k.foot.map(n => side + n), toe }), { fore: end === 'fore', s, toe, clavicle: end === 'fore' ? side + 'Clavicle' : null }); });
    this.step = new Stepper({ ...K.step, gaits: GAITS4, homes: this.legs.map(l => [l.toe[0], l.toe[2]]) }, seed);
    this.y = S(); this.p = S(); this.air = S(); this.low = S(); this.sat = S(); this.sn = S(); this.tx = S(); this.ty = S(); this.nod = S(); this.look = S(); this.ear = [S(), S()]; this.lift = this.rock = 0; this.haste = 0; this.out = [0, 0, 0]; this.graze = this.horse ? this.bow() : 0; this.sniffing = this.horse ? 0 : this.bow();
  }
  /** How far the neck must be let down for the mouth to reach the ground. */
  bow() { const sk = this.sk, head = sk.index.Head, mouth = this.horse ? [0, 1.42, 1.33] : this.kind === 'beagle' ? [0, 0.41, 0.37] : [0, 0.61, 0.68]; let lo = 0, hi = 1.6; for (let k = 0; k < 16; k++) { const t = (lo + hi) / 2; sk.reset(); this.bend(t); sk.solveAll(); if (sk.point(head, mouth)[1] > (this.horse ? 0.05 : 0.03)) lo = t; else hi = t; } sk.reset(); return hi; }
  bend(t) { const sk = this.sk; if (this.horse) { sk.add('Spine2', 0.08 * t); sk.add('Neck', 0.72 * t); sk.add('Neck1', 0.66 * t); sk.add('Neck2', 0.18 * t); sk.add('Head', -0.95 * t); } else { sk.add('Spine2', 0.16 * t); sk.add('Neck', 0.8 * t); sk.add('Neck1', 0.62 * t); sk.add('Neck2', 0.2 * t); sk.add('Head', -1.0 * t); } }
  update(dt, s) {
    const { K, sk, step, legs, horse } = this, t = this.clock += dt, ease = 1 - exp(-dt * 6), v = s.v || 0; step.update(dt, s.x, s.z, s.h, s.air ? 0 : v, s.ground); sk.reset();
    if (this.flew && !s.air) step.place(s.x, s.z, s.h, s.ground); this.flew = s.air;
    const air = clamp(spring(this.air, s.air ? 1 : 0, dt, 170, 24), 0, 1), graze = clamp(spring(this.low, s.graze ? 1 : 0, dt, 5, 4.4), 0, 1), sat = clamp(spring(this.sat, s.sit ? 1 : 0, dt, 26, 9.5), 0, 1), sniff = clamp(spring(this.sn, s.sniff ? 1 : 0, dt, 22, 9), 0, 1), go = step.go; this.haste += (soft(horse ? 3.5 : K.step.change.canter * 0.8, horse ? 11 : K.step.change.gallop * 1.2, abs(v)) - this.haste) * ease; const haste = this.haste;
    // the weight on each foot moves the trunk: down while they carry, up while all are in the air, nose down over the forefeet
    let fore = 0, hind = 0, under = 0; step.feet.forEach((f, i) => { const w = f.down ? sin(PI * f.s) : 0; if (legs[i].fore) fore += w; else { hind += w; under += f.lz - legs[i].toe[2]; } }); fore *= go; hind *= go;
    const even = go * 4 * step.duty * 0.6366 / 2, lift = spring(this.y, K.bob * step.bob * (even - (fore + hind) / 2), dt, 420, 30) - go * K.leg * (0.03 + haste * 0.03) - sat * 0, tilt = spring(this.p, K.rock * step.bob * (fore - hind) * 0.75, dt, 300, 26);
    const tuck = go * clamp(under * 0.5 / K.leg, -0.3, 0.3) * (0.1 + haste * 0.35), breath = sin(t * (1.5 + haste * 4)) * K.leg * 0.0022;
    let pitch = (s.pitch || 0) + tilt, y = lift + breath + (s.rise || 0), z = 0;
    { const [cy, cz] = K.centre, r = sk.rest[0], dy = r[1] - cy, dz = r[2] - cz, c = cos(pitch), d = sin(pitch); y += cy + dy * c - dz * d - r[1]; z += cz + dy * d + dz * c - r[2]; }
    if (sat > 0.001) { const low = sk.rest[0][1] * 0.58 * sat, long = K.sit; pitch -= Math.asin(min(0.9, low / long)) + sat * 0.03; y -= low; z += long * (1 - Math.sqrt(1 - (low / long) ** 2)) - sat * K.leg * 0.06; }                // (sitting: the hips go down, the shoulders stay)
    sk.move[0] = (1 - go) * sin(t * 0.31) * K.leg * 0.008; sk.move[1] = y; sk.move[2] = z; sk.set('Pelvis', pitch - tuck, 0, go * (step.feet[0].down === step.feet[2].down ? 0 : step.feet[0].down ? 1 : -1) * 0.012); sk.set('Spine', tuck * 0.6, 0, 0); sk.set('Spine1', tuck * 0.3 - sat * 0.05, -(s.turn || 0) * 0.03, 0); sk.set('Spine2', tuck * 0.1 - sat * 0.05, -(s.turn || 0) * 0.03, 0);
    for (const n of [0, 1, 2, 3]) sk.solve(n);
    // legs
    legs.forEach((l, i) => { const f = step.feet[i], sc = horse ? 1 : 0.7; let { lx: x, lz: q } = f, h = (s.ground ? f.y - s.y : 0) + f.rise * (l.fore ? 1 : 0.8), heel, mid;
      if (f.down) { heel = go * (soft(0.72, 1, f.s) * 0.62 - (1 - soft(0, 0.12, f.s)) * 0.1); mid = heel - go * sin(PI * f.s) * (0.2 + 0.12 * step.bob) * (horse ? 1 : 0); }
      else { const k = f.s, amp = f.timed ? 0.5 : 0.75 + haste * 0.35 + step.lift * 0.25; heel = (0.62 * (1 - soft(0, 0.25, k)) * go + sin(PI * k ** 0.72) * 1.05 * amp) - soft(0.8, 1, k) * 0.12; mid = heel + sin(PI * k) * 0.35 * amp * (horse ? 1 : 0); }
      if (air > 0.002) { const up = l.fore ? [0.62, 0.62, 1.5] : [0.5, -0.92, 1.25]; h = mix(h, up[0] * K.leg, air); q = mix(q, up[1] * K.leg * (l.fore ? 0.75 : 1), air); x = mix(x, l.toe[0], air); heel = mix(heel, up[2], air); mid = mix(mid, up[2] + 0.2, air); }
      if (sat > 0.002) { if (!l.fore) { q += sat * K.leg * 0.56; x += l.s * sat * K.leg * 0.08; } }
      heel *= sc; mid *= sc; const a = l.fore ? -atan2(q - l.toe[2], K.leg) * K.clavicle : 0; if (l.clavicle) { sk.set(l.clavicle, a - pitch * 0.4 * sat); sk.solve(sk.index[l.clavicle]); } l.to(x, h, q, heel, mid, K.leg * 0.05); });
    // neck, head and ears
    const nod = spring(this.nod, (fore - go * step.duty * 1.273) * K.nod * (1 + haste * 0.6), dt, 160, 18), up = -(s.pitch || 0) * 0.5, look = spring(this.look, (s.look || 0) + (1 - go) * (1 - graze) * 0.28 * sin(t * 0.37 + this.seed * 9) * soft(0.1, 0.9, sin(t * 0.21)), dt, 14, 7), turn = -(s.turn || 0) * 0.22 + look, calm = (1 - go) * (1 - air);
    this.bend(graze * this.graze * (0.94 + 0.06 * sin(t * 2.3)) + sniff * this.sniffing * (0.93 + 0.05 * sin(t * 5.1)));
    if (horse) { sk.add('Neck', nod + 0.05 + haste * 0.2 + calm * 0.05 - air * 0.12, turn * 0.3); sk.add('Neck1', nod * 0.6 + 0.04 + haste * 0.14 + up, turn * 0.35); sk.add('Neck2', haste * 0.1 - 0.02, turn * 0.35); sk.add('Head', -nod * 1.1 - 0.02 - haste * 0.3 - calm * 0.04 + graze * 0.05 * sin(t * 4.2), turn * 0.3); }
    else { const free = 1 - sniff; sk.add('Neck', nod + free * (0.1 * go + haste * 0.25) + up - pitch * 0.25 + sat * 0.3, turn * 0.3 * free); sk.add('Neck1', nod * 0.6 + free * 0.06 * go, turn * 0.35 * free); sk.add('Neck2', 0, turn * 0.35 * free + sniff * 0.12 * sin(t * 2.1)); sk.add('Head', -nod - free * (0.08 * go + haste * 0.2) - sat * 0.02, turn * 0.45 * free + sniff * 0.1 * sin(t * 3.3), free * (1 - go) * 0.16 * sin(t * 0.23 + this.seed * 5) * soft(0.6, 0.95, sin(t * 0.17 + this.seed * 7))); }
    const flick = [0, 1].map(i => max(0, sin(t * 0.7 + i * 2.1 + this.seed * 8) - 0.93) * 6); ['EarL', 'EarR'].forEach((n, i) => { const e = this.ear[i], flop = this.kind === 'beagle'; if (flop) sk.set(n, clamp(spring(e, -(this.y.v * 2.4) - haste * 0.4, dt, 130, 9), -0.7, 0.6), 0, (i ? 1 : -1) * clamp(e.x * 0.3 - go * 0.05, -0.3, 0.1)); else sk.set(n, -haste * 0.55 + flick[i] * 0.4 - sniff * 0.15, (i ? 1 : -1) * flick[i], 0); });
    if (!horse) sk.set('Mouth', (s.pant ? 0.2 + 0.05 * sin(t * 17) : 0) + haste * 0.25);
    // the tail hangs, streams behind when it is fast, and swings after the rest
    if (horse) { const hang = -1.36 + haste * 0.62 + go * 0.07 + graze * 0.04, sx = spring(this.tx, hang - this.y.v * 0.14, dt, 40, 7), swish = (1 - haste) * (soft(0.55, 0.95, sin(t * 0.43 + this.seed * 7)) * sin(t * 4.3) * 0.42 + sin(t * 0.9) * 0.05), sy = spring(this.ty, swish + (s.turn || 0) * 0.25 * go + go * 0.05 * sin(step.phase * TAU), dt, 46, 6);
      sk.set('Tail', sx * 0.4 - pitch, 0, sy * 0.35); sk.set('Tail1', sx * 0.36, sy * 0.15, sy * 0.35); sk.set('Tail2', sx * 0.18, sy * 0.2, sy * 0.3); sk.set('Tail3', sx * 0.06 + this.y.v * 0.1, sy * 0.2, sy * 0.4); }
    else { const wag = (s.wag || 0) * sin(t * 13.5) * 0.42 + sin(t * 1.3) * 0.06 + go * 0.1 * sin(step.phase * TAU), up2 = K.tail === 'up'; const sy = spring(this.ty, wag, dt, 320, 16), sx = spring(this.tx, up2 ? -0.35 + sniff * 0.1 - haste * 0.5 : 0.12 + go * 0.22 + (s.wag || 0) * 0.4 + haste * 0.35, dt, 50, 9);
      if (up2) { sk.set('Tail', sx + sat * 0.35, sy * 0.4, sy * 0.7); for (const [n, k] of [['Tail1', 0.5], ['Tail2', 0.5], ['Tail3', 0.5]]) sk.set(n, sx * k * 0.35, 0, sy * k); } else { sk.set('Tail', sx + sat * 0.95, sy, sy * 0.3); for (const [n, k] of [['Tail1', 0.7], ['Tail2', 0.6], ['Tail3', 0.6]]) sk.set(n, sx * k * 0.6 + sat * 0.1, sy * k, sy * k * 0.3); } }
    sk.solveAll(); this.lift = lift + breath; this.rock = tilt; return this;
  }
}
