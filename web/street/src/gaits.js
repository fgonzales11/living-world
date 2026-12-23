// How animals move: arithmetic only (no three.js, no DOM), so that it can be tested without a picture. animal-models.js draws what comes out.
// A skeleton is a list of joints without turns of their own (see tools/make-animals.py): at rest every joint's axes are x to the animal's left, y up, z ahead.
// So a turn about x lowers whatever points ahead and swings whatever hangs down to the rear. Feet are put on the ground and stay there: a leg follows its foot, not the reverse.
const { sin, cos, atan2, hypot, sqrt, min, max, abs, floor, exp, PI } = Math, TAU = PI * 2;
export const frac = v => v - floor(v), clamp = (v, a, b) => max(a, min(b, v)), mix = (a, b, k) => a + (b - a) * k, soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** joints: [{ name, parent (index or -1), at: [x, y, z] }], parents before children. A pose is one turn (x, then y, then z) per joint and a place for the first. */
export class Skeleton {
  constructor(joints) {
    this.n = joints.length; this.names = joints.map(j => j.name); this.parent = joints.map(j => j.parent); this.rest = joints.map(j => j.at); this.index = Object.fromEntries(this.names.map((n, i) => [n, i]));
    this.off = joints.map(j => j.parent < 0 ? j.at : j.at.map((v, k) => v - joints[j.parent].at[k])); this.turn = new Float64Array(this.n * 3); this.move = [0, 0, 0]; this.m = new Float64Array(this.n * 12); this.grow = new Float64Array(this.n).fill(1); this.slide = joints.map(() => null);
  }
  reset() { this.turn.fill(0); this.move[0] = this.move[1] = this.move[2] = 0; return this; }
  set(name, x, y = 0, z = 0) { const i = this.index[name]; if (i === undefined) return; this.turn[i * 3] = x; this.turn[i * 3 + 1] = y; this.turn[i * 3 + 2] = z; }
  add(name, x, y = 0, z = 0) { const i = this.index[name]; if (i === undefined) return; this.turn[i * 3] += x; this.turn[i * 3 + 1] += y; this.turn[i * 3 + 2] += z; }
  /** One joint's matrix (three rows of four), from its parent's. */
  solve(i) {
    const { m, turn, off, parent } = this, a = turn[i * 3], b = turn[i * 3 + 1], c = turn[i * 3 + 2], sa = sin(a), ca = cos(a), sb = sin(b), cb = cos(b), sc = sin(c), cc = cos(c), o = i * 12, p = parent[i], g = this.grow[i];
    const r0 = cc * cb * g, r1 = (cc * sb * sa - sc * ca) * g, r2 = (cc * sb * ca + sc * sa) * g, r3 = sc * cb * g, r4 = (sc * sb * sa + cc * ca) * g, r5 = (sc * sb * ca - cc * sa) * g, r6 = -sb * g, r7 = cb * sa * g, r8 = cb * ca * g;
    let x = off[i][0], y = off[i][1], z = off[i][2]; const by = this.slide[i]; if (by) { x += by[0]; y += by[1]; z += by[2]; } if (p < 0) { x += this.move[0]; y += this.move[1]; z += this.move[2]; m[o] = r0; m[o + 1] = r1; m[o + 2] = r2; m[o + 3] = x; m[o + 4] = r3; m[o + 5] = r4; m[o + 6] = r5; m[o + 7] = y; m[o + 8] = r6; m[o + 9] = r7; m[o + 10] = r8; m[o + 11] = z; return; }
    const q = p * 12; for (let k = 0; k < 12; k += 4) { const A = m[q + k], B = m[q + k + 1], C = m[q + k + 2]; m[o + k] = A * r0 + B * r3 + C * r6; m[o + k + 1] = A * r1 + B * r4 + C * r7; m[o + k + 2] = A * r2 + B * r5 + C * r8; m[o + k + 3] = A * x + B * y + C * z + m[q + k + 3]; }
  }
  solveAll() { for (let i = 0; i < this.n; i++) this.solve(i); return this; }
  /** Where a point given at rest has gone with joint i. */
  point(i, at, out = [0, 0, 0]) { const m = this.m, o = i * 12, r = this.rest[i], x = at[0] - r[0], y = at[1] - r[1], z = at[2] - r[2]; for (let k = 0; k < 3; k++) out[k] = m[o + k * 4] * x + m[o + k * 4 + 1] * y + m[o + k * 4 + 2] * z + m[o + k * 4 + 3]; return out; }
  /** The matrices for the skin, three rows of four per joint, into a Float32Array at `o`. */
  write(out, o) { const { m, rest, n } = this; for (let i = 0, a = 0; i < n; i++, a += 12) { const [x, y, z] = rest[i]; for (let k = 0; k < 12; k += 4) { const A = m[a + k], B = m[a + k + 1], C = m[a + k + 2]; out[o++] = A; out[o++] = B; out[o++] = C; out[o++] = m[a + k + 3] - A * x - B * y - C * z; } } }
}

/**
 * A leg that reaches for a place. chain: the joints that bend, from the one at the trunk; foot: the joints from there to the ground (one or two); toe: the point at rest that stands on the ground;
 * bend: how much each joint after the first takes part when the leg folds (+: its lower part goes to the rear); open: the same when it stretches beyond its rest.
 */
export class Leg {
  constructor(sk, { chain, foot, toe, bend, open = bend, most = 2.4, least = -0.6 }) {
    this.sk = sk; this.chain = chain.map(n => sk.index[n]); this.foot = foot.map(n => sk.index[n]); this.toe = toe; this.bend = bend; this.open = open; this.most = most; this.least = least;
    const ends = [...this.chain, this.foot[0]].map(i => sk.rest[i]); this.seg = ends.slice(1).map((e, k) => [e[1] - ends[k][1], e[2] - ends[k][2]]); this.side = ends.at(-1)[0] - ends[0][0]; this.down = ends[0][1] - ends.at(-1)[1];
    const f = this.foot.map(i => sk.rest[i]); this.pastern = f.length > 1 ? [f[0][1] - f[1][1], f[0][2] - f[1][2]] : null; const low = f.at(-1); this.hoof = [low[1] - toe[1], low[2] - toe[2]]; this.aside = f[0][0] - toe[0]; this.slide = [0, 0, 0]; this.full = this.reach(this.least);
  }
  /** How far the end of the chain is from its root, and in which direction, when the leg is folded by f (radians). */
  reach(f) { const w = f < 0 ? this.open : this.bend; let y = this.seg[0][0], z = this.seg[0][1], a = 0; for (let k = 1; k < this.seg.length; k++) { a += w[k - 1] * f; const [p, q] = this.seg[k], c = cos(a), s = sin(a); y += p * c - q * s; z += p * s + q * c; } this.ang = a; this.ey = y; this.ez = z; return hypot(y, z); }
  /** Puts the toe at (x, y, z) in the frame of the skeleton, the sole turned by `pitch` (+: heel up) and what is above it by `mid`. A leg that is too short for that lifts its heel first
   *  when the foot is behind, then lets its uppermost joint give way by up to `give`. Returns by how much it still falls short. */
  to(x, y, z, pitch, mid = pitch, give = 0) {
    const sk = this.sk, m = sk.m, turn = sk.turn, top = this.chain[0], up = sk.parent[top], o = up * 12, p = top * 12; this.slide[0] = this.slide[1] = this.slide[2] = 0; sk.slide[top] = null; sk.solve(top);
    const tilt = atan2(m[o + 9], m[o + 10]), hx = m[p + 3], hy = m[p + 7], hz = m[p + 11]; let vx, vy, vz, drop, aside, want, tx, ty, tz;
    const aim = add => { const c0 = cos(pitch + add), s0 = sin(pitch + add); ty = y + this.hoof[0] * c0 - this.hoof[1] * s0; tz = z + this.hoof[0] * s0 + this.hoof[1] * c0; tx = x + this.aside;
      if (this.pastern) { const c = cos(mid + add), s = sin(mid + add); ty += this.pastern[0] * c - this.pastern[1] * s; tz += this.pastern[0] * s + this.pastern[1] * c; }
      const dx = tx - hx, dy = ty - hy, dz = tz - hz; vx = m[o] * dx + m[o + 4] * dy + m[o + 8] * dz; vy = m[o + 1] * dx + m[o + 5] * dy + m[o + 9] * dz; vz = m[o + 2] * dx + m[o + 6] * dy + m[o + 10] * dz;
      const far = hypot(vx, vy); drop = -sqrt(max(1e-6, far * far - this.side * this.side)); aside = atan2(vx, -vy) - atan2(this.side, -drop); return want = hypot(drop, vz); };
    aim(0); if (want > this.full && vz < 0) { let add = 0, was = want; while (want > this.full && add < 0.9) { was = want; add += 0.15; aim(add); } if (want < this.full) { add -= 0.15 * (this.full - want) / max(1e-6, was - want); aim(add); } pitch += add; mid += add; }
    if (want > this.full && give) { const k = min(give, want - this.full) / want, dx = (tx - hx) * k, dy = (ty - hy) * k, dz = (tz - hz) * k; this.slide[0] = m[o] * dx + m[o + 4] * dy + m[o + 8] * dz; this.slide[1] = m[o + 1] * dx + m[o + 5] * dy + m[o + 9] * dz; this.slide[2] = m[o + 2] * dx + m[o + 6] * dy + m[o + 10] * dz; sk.slide[top] = this.slide; want *= 1 - k; }
    let f = this.least; if (want >= this.full) this.reach(f); else { let lo = this.least, hi = this.most; for (let k = 0; k < 18; k++) { f = (lo + hi) / 2; if (this.reach(f) > want) lo = f; else hi = f; } }
    const w = f < 0 ? this.open : this.bend, root = atan2(vz, drop) - atan2(this.ez, this.ey), r = atan2(sin(root), cos(root)); this.fold = f;
    turn[top * 3] = r; turn[top * 3 + 1] = 0; turn[top * 3 + 2] = aside; for (let k = 1; k < this.chain.length; k++) { const i = this.chain[k] * 3; turn[i] = w[k - 1] * f; turn[i + 1] = turn[i + 2] = 0; }
    const above = r + this.ang + tilt, a = this.foot[0] * 3; turn[a] = (this.pastern ? mid : pitch) - above; turn[a + 1] = 0; turn[a + 2] = -aside * 0.8; if (this.pastern) turn[this.foot[1] * 3] = pitch - mid;
    return max(0, want - this.full);
  }
}

/** Gaits: when in the stride each foot comes down (order of legs: left hind, left fore, right hind, right fore), for how much of it it stays down, and from what speed. */
export const GAITS4 = {
  walk: { off: [0, 0.24, 0.5, 0.74], duty: 0.62, bob: 0.4, lift: 0.55 },
  trot: { off: [0, 0.5, 0.5, 0], duty: 0.42, bob: 1, lift: 1 },
  canter: { off: [0.24, 0.45, 0, 0.24], duty: 0.35, bob: 1.6, lift: 1.25 },
  gallop: { off: [0.12, 0.48, 0, 0.36], duty: 0.23, bob: 1.8, lift: 1.6 },
};
export const GAITS2 = { walk: { off: [0, 0.5], duty: 0.62, bob: 0.6, lift: 1 }, trot: { off: [0, 0.5], duty: 0.42, bob: 1, lift: 1.2 } };

/**
 * Feet that walk. spec: { homes: [[x, z] where each foot rests], gaits, change: { trot, canter, gallop } (m/s), stride(v) metres, lift: height of a step, legs: which are fore }.
 * update() is given where the body is in the world and which way it looks; feet are kept in the world while they carry, so nothing slides.
 */
export class Stepper {
  constructor(spec, seed = 0) { this.spec = spec; this.n = spec.homes.length; this.phase = frac(seed); this.duty = spec.gaits.walk.duty; this.off = spec.gaits.walk.off.slice(); this.lift = spec.gaits.walk.lift; this.bob = spec.gaits.walk.bob; this.gait = 'walk'; this.go = 0; this.v = 0; this.set = false;
    this.feet = spec.homes.map(([x, z]) => ({ x: 0, z: 0, y: 0, down: true, s: 0, fx: x, fz: z, fy: 0, lx: x, ly: 0, lz: z, rise: 0, k: 0, timed: 0 })); }
  /** Everything is put down where it rests (a new place, or after having been away). */
  place(x, z, h, ground = null) { const c = cos(h), s = sin(h); this.set = true; this.feet.forEach((f, i) => { const [a, b] = this.spec.homes[i]; f.x = x + a * c + b * s; f.z = z - a * s + b * c; f.y = ground ? ground(f.x, f.z) : 0; f.down = true; f.timed = 0; }); this.bx = x; this.bz = z; }
  shift(dx, dy, dz) { for (const f of this.feet) { f.x += dx; f.z += dz; if (this.ground) f.y += dy; } this.bx += dx; this.bz += dz; }
  update(dt, x, z, h, v, ground = null) {
    const { spec, feet, n } = this; this.ground = ground; if (!this.set) this.place(x, z, h, ground); if (dt <= 0) dt = 1e-4;
    const speed = abs(v), was = this.gait, ch = spec.change; let gait = 'walk'; for (const g of ['trot', 'canter', 'gallop']) if (ch[g] !== undefined && speed > ch[g] * (spec.order.indexOf(was) >= spec.order.indexOf(g) ? 0.88 : 1.06)) gait = g; this.gait = gait;
    const G = spec.gaits[gait], ease = 1 - exp(-dt * 5); this.duty += (min(G.duty, spec.most / spec.stride(speed)) - this.duty) * ease; this.lift += (G.lift - this.lift) * ease; this.bob += (G.bob - this.bob) * ease; for (let i = 0; i < n; i++) { const d = G.off[i] - this.off[i]; this.off[i] = frac(this.off[i] + (d - Math.round(d)) * ease); }
    const L = max(0.05, spec.stride(speed)), moving = speed > spec.slow; this.v += (speed - this.v) * ease; this.go += ((moving ? 1 : 0) - this.go) * (1 - exp(-dt * 7)); this.phase = frac(this.phase + (moving ? v * dt / L : 0)); this.L = L;
    const c = cos(h), s = sin(h), half = this.duty * L * 0.5 * Math.sign(v || 1); let busy = 0; for (const f of feet) if (!f.down) busy++;
    for (let i = 0; i < n; i++) {
      const f = feet[i], [hx, hz] = spec.homes[i], p = frac(this.phase - this.off[i]), stand = p < this.duty;
      const dx = f.x - x, dz = f.z - z; let lx = dx * c - dz * s, lz = dx * s + dz * c;                        // the foot as the body sees it
      if (f.down) {
        const stray = hypot(lx - hx, lz - hz), late = abs(lz - hz) > abs(half) + spec.reach || abs(lx - hx) > spec.reach;
        if (moving ? !stand || late : stray > spec.shuffle && busy < (n > 2 ? (stray > spec.shuffle * 2.2 ? 2 : 1) : 1)) { f.down = false; f.fx = lx; f.fz = lz; f.fy = f.y; f.timed = moving && !stand ? 0 : 1; f.k = 0; f.from = p; busy++; } }
      if (!f.down) {
        if (!moving && !f.timed) { f.timed = 1; }                                                             // (it stops: a foot in the air comes down where it rests)
        let k; if (f.timed) k = f.k = min(1, f.k + dt / spec.quick); else k = f.k = max(f.k, stand ? 1 : clamp((p - max(this.duty, min(f.from, 0.98))) / (1 - max(this.duty, min(f.from, 0.98))), 0, 1));
        const tz = moving ? hz + half : hz, e = f.timed ? k * k * (3 - 2 * k) : k * k * (3 - 2 * k) * 0.85 + k * 0.15 + sin(k * PI) * 0.03; lx = f.fx + (hx - f.fx) * e; lz = f.fz + (tz - f.fz) * e;
        f.x = x + lx * c + lz * s; f.z = z - lx * s + lz * c; const to = ground ? ground(f.x, f.z) : 0; f.y = f.fy + (to - f.fy) * soft(0.1, 0.6, k); f.rise = sin(PI * k ** 0.8) * spec.lift * (f.timed ? 0.5 : this.lift);
        if (k >= 1) { f.down = true; f.rise = 0; f.y = to; f.timed = 0; } }
      f.lx = lx; f.lz = lz; f.s = f.down ? clamp((hz - lz) / (2 * abs(half) || 1) * Math.sign(v || 1) + 0.5, 0, 1) : f.k;      // how far through its stance or its swing
    }
    this.bx = x; this.bz = z; return this;
  }
}

/** A hanging or carried thing that lags behind: a spring in one number. */
export const spring = (s, to, dt, k = 60, d = 9) => { const n = max(1, Math.ceil(dt / 0.02)), h = dt / n; for (let i = 0; i < n; i++) { s.v += ((to - s.x) * k - s.v * d) * h; s.x += s.v * h; } return s.x; };
