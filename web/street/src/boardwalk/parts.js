// Everything the Giant Dipper is built of, worked out as beams: rails, walkways, handrails, the timber bents that carry them, the
// tunnel, the station and its front on the Boardwalk. Only arithmetic: `model.js` draws it, `tests/boardwalk.mjs` checks it.
//
// Every beam is offered to `clear` (track.js) before it is taken, so nothing can stand in a train's way: a post that would come down
// through a lower track moves its foot out, and where no foot is free it is left out.
import { BOARDWALK } from './data.js';
import { LENGTH, MARKS, beside, clear, inStation, inTunnel, struckAt, trackAt, trackNear, wrap } from './track.js';

/** What a beam is made of. */
export const STUFF = ['timber', 'deck', 'steel', 'dark', 'cream', 'teal', 'red', 'gold', 'roof', 'glass'];
const K = Object.fromEntries(STUFF.map((s, i) => [s, i]));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t);

/** The surveyed height of the bare ground, from points ten metres apart; past them, the height at the edge. */
export function surveyedGround(x, z) { const g = BOARDWALK.ground, rows = g.z.length / g.wide, u = Math.min(g.wide - 1.001, Math.max(0, (x - g.x) / g.step)), v = Math.min(rows - 1.001, Math.max(0, (-z - g.n) / g.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = (p, q) => g.z[q * g.wide + p]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }

/** The old footpath under the high track (x, z): it stays open. */
export const PASSAGE = BOARDWALK.passage.map(([x, n]) => [x, -n]);
const fromPassage = (x, z) => { let d = Infinity; for (let i = 1; i < PASSAGE.length; i++) { const [ax, az] = PASSAGE[i - 1], bx = PASSAGE[i][0] - ax, bz = PASSAGE[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz))); d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return d; };
/** The strip of the old station building that is kept clear of the track: its front on the Boardwalk, from west to east (x, z), and how deep it is. */
export const FRONT = { a: [93.4, -15.0], b: [128.2, -20.6], deep: 3.5, high: 5.6 };

const inFront = (x, z) => { const dx = FRONT.b[0] - FRONT.a[0], dz = FRONT.b[1] - FRONT.a[1], l = Math.hypot(dx, dz), u = ((x - FRONT.a[0]) * dx + (z - FRONT.a[1]) * dz) / l, v = ((x - FRONT.a[0]) * dz - (z - FRONT.a[1]) * dx) / l; return u > -0.4 && u < l + 0.4 && v > -1.2 && v < FRONT.deep + 0.2; };

/**
 * `ground(x, z)` gives the height of the ground. `fine` 1 is everything; below that the ties, the thin braces and the middle rails go.
 * Returns { beams: [{ a, b, w, h, k, up }], rails: { left, right }, bulbs: [[x, y, z]], letters, solids: [[ax, az, bx, bz]] }.
 */
export function parts(ground = surveyedGround, fine = 1) {
  const beams = [], bulbs = [], dropped = { n: 0 };
  const put = (a, b, w, h, k, up = null) => { beams.push({ a, b, w, h, k: K[k], up }); return true; };
  const low = (a, b, h) => { for (let i = 0; i <= 4; i++) { const p = mix(a, b, i / 4); if (inFront(p[0], p[2]) && p[1] < ground(p[0], p[2]) + FRONT.high + 0.3) return true; if (fromPassage(p[0], p[2]) < 1.9 && p[1] < ground(p[0], p[2]) + h) return true; } return false; };
  /** A beam, if the trains and the footpath have room beside it. */
  const add = (a, b, w, h, k, up = null) => { if (!clear(a, b, Math.max(w, h) / 2, true) || low(a, b, 3.1)) { dropped.n++; return false; } return put(a, b, w, h, k, up); };

  // ---- the track itself: rails are swept by model.js; here the ties, the walkways either side and their handrails
  const PIECE = 1.2, n = Math.round(LENGTH / PIECE), piece = LENGTH / n;
  for (let i = 0; i < n; i++) {
    const s0 = i * piece, s1 = s0 + piece, A = trackAt(s0), B = trackAt(s1), covered = inTunnel(s0) || inTunnel(s1), at = (side, up) => [beside(s0, side, up, A), beside(s1, side, up, B)];
    for (const side of [-0.5, 0.5]) if (clear(...at(side, -0.27), 0)) put(...at(side, -0.27), 0.16, 0.24, 'timber', A.u);
    for (const s of fine >= 1 ? [s0, s0 + piece / 2] : [s0]) { const t = trackAt(s), end = [0.95, 0.7, 0.55].find(e => clear(beside(s, -e, -0.11, t), beside(s, e, -0.11, t), 0.04)) || 0.5; if (clear(beside(s, -end, -0.11, t), beside(s, end, -0.11, t), 0)) put(beside(s, -end, -0.11, t), beside(s, end, -0.11, t), fine >= 1 ? 0.15 : 0.3, 0.09, 'deck', t.u); }
    if (covered) continue;
    const plat = inStation(s0 + piece / 2);
    for (const side of [-1, 1]) {
      const hand = side * 1.36;
      if (!plat) {
        add(...at(side * 0.98, -0.1), 0.56, 0.05, 'deck', A.u);
        add(...at(hand, 0.98), 0.07, 0.1, 'timber', A.u);
        if (fine >= 1) add(...at(hand, 0.48), 0.05, 0.09, 'timber', A.u);
        add(beside(s0, hand, -0.2, A), beside(s0, hand, 1.0, A), 0.08, 0.08, 'timber');
        if (i % 2 === 0) { const q = beside(s0, hand, 1.08, A); if (struckAt(q[0], q[1], q[2], 0.08) == null) bulbs.push(q); }
      }
    }
  }

  // ---- the bents: a frame of timber across the track every eight feet, with the frames tied to each other at every storey
  const EVERY = fine >= 1 ? 2.45 : 3.7, m = Math.round(LENGTH / EVERY), bay = LENGTH / m, STOREY = 2.9; let last = null, first = null;
  const bent = s => {
    const t = trackAt(s), out = { s, legs: [] }; if (inTunnel(s)) return out;
    const ledge = -0.47; add(beside(s, -1.42, ledge, t), beside(s, 1.42, ledge, t), 0.14, 0.2, 'timber', t.u);
    for (const side of [-1, 1]) {
      const top = beside(s, side * 1.22, ledge - 0.05, t), g = ground(top[0], top[2]), h = top[1] - g; if (h < 0.35) { out.legs.push(null); continue; }
      let leg = null; const flat = norm([t.r[0], 0, t.r[2]]), along = norm([t.f[0], 0, t.f[2]]);
      for (const [o, q] of [[0, 0], [0.45, 0], [0.9, 0], [-0.5, 0], [1.4, 0], [0.5, 0.7], [0.5, -0.7], [2, 0], [2.6, 0], [-1, 0], [3.3, 0]]) {
        if (Math.abs(o) > h * 0.45 + 0.05) continue; const x = top[0] + flat[0] * o * side + along[0] * q, z = top[2] + flat[2] * o * side + along[2] * q, foot = [x, ground(x, z) - 1.1, z];
        if (clear(top, foot, 0.1, true) && !low(top, foot, 3.1)) { leg = { top, foot }; break; }
      }
      if (leg) put(leg.top, leg.foot, 0.2, 0.2, 'timber', along); else dropped.n++;
      // a raking shore on the outside of the tall frames, as the real ones have
      if (leg && h > 8) { const w = h * 0.2, x = top[0] + flat[0] * w * side, z = top[2] + flat[2] * w * side, foot = [x, ground(x, z) - 1.1, z], head = mix(leg.top, leg.foot, 0.06); if (clear(head, foot, 0.1, true) && !low(head, foot, 3.1)) { put(head, foot, 0.17, 0.17, 'timber', along); leg.rake = { top: head, foot }; } }
      out.legs.push(leg);
    }
    const at = (leg, y) => leg && y < leg.top[1] && y > leg.foot[1] + 0.5 ? mix(leg.top, leg.foot, (leg.top[1] - y) / (leg.top[1] - leg.foot[1])) : null; out.at = at;
    const [L, R] = out.legs; let before = null;
    if (L && R) for (let j = 0; ; j++) { const y = 4.6 + STOREY * j; if (y > L.top[1] + STOREY) break; const a = at(L, y), b = at(R, y);
      if (a && b) { add(a, b, 0.09, 0.2, 'timber'); if (before && fine >= 1) add(before[j % 2], j % 2 ? a : b, 0.07, 0.16, 'timber'); }
      for (const leg of [L, R]) if (leg.rake) { const p = at(leg, y), q = at(leg.rake, y); if (p && q) add(p, q, 0.07, 0.16, 'timber'); }
      before = a && b ? [a, b] : null; }
    return out;
  };
  for (let i = 0; i <= m; i++) {
    const b = i === m ? first : bent(i * bay); first ||= b;
    if (last && last.at && b.at) for (const side of [0, 1]) { const P = last.legs[side], Q = b.legs[side]; if (!P || !Q) continue; let before = null;
      for (let j = 0; ; j++) { const y = 4.6 + STOREY * j; if (y > Math.max(P.top[1], Q.top[1])) break; const a = last.at(P, y), c = b.at(Q, y); if (a && c) { add(a, c, 0.07, 0.18, 'timber'); if (before && fine >= 1 && (i + j) % 3 === 0) add(before, c, 0.06, 0.15, 'timber'); before = a; } else before = null;
        if (P.rake && Q.rake) { const e = last.at(P.rake, y), f = b.at(Q.rake, y); if (e && f) add(e, f, 0.07, 0.16, 'timber'); } } }
    last = b;
  }

  // ---- the tunnel: boards on both sides and a roof, dark within
  { const [a, b] = MARKS.tunnel, count = Math.round((b - a) / 1.5), step = (b - a) / count;
    for (let i = 0; i < count; i++) { const s0 = a + i * step, s1 = s0 + step, A = trackAt(s0), B = trackAt(s1), W = 1.36;
      for (const side of [-1, 1]) {
        const p = beside(s0, side * W, 0, A), q = beside(s1, side * W, 0, B), lift = (v, y) => [v[0], v[1] + y, v[2]];
        if (![-0.3, 0.6, 1.6, 2.6].every(y => clear(lift(p, y), lift(q, y), 0.08))) { dropped.n++; continue; }
        const e = beside(s0, side * (W + 0.09), 0, A), f = beside(s1, side * (W + 0.09), 0, B); put(lift(p, 1.05), lift(q, 1.05), 0.1, 3.15, 'dark'); if ([-0.3, 0.6, 1.6, 2.6].every(y => clear(lift(e, y), lift(f, y), 0.04))) put(lift(e, 1.05), lift(f, 1.05), 0.05, 3.2, 'cream');
      }
      const P = beside(s0, 0, 2.62, A), Q = beside(s1, 0, 2.62, B); if (clear(P, Q, 0.1) && clear(beside(s0, -1.3, 2.62, A), beside(s1, -1.3, 2.62, B), 0.1) && clear(beside(s0, 1.3, 2.62, A), beside(s1, 1.3, 2.62, B), 0.1)) { put(P, Q, 2.86, 0.08, 'dark'); put(beside(s0, 0, 2.7, A), beside(s1, 0, 2.7, B), 2.96, 0.07, 'roof'); }
      put(beside(s0, 0, -0.5, A), beside(s1, 0, -0.5, B), 2.7, 0.08, 'dark');
    } }

  // ---- the station: a platform on both sides, posts, and a roof over it
  { const [a, b] = MARKS.station, count = 10, step = (b - a) / count, WIDE = [2.7, 1.5];
    for (let i = 0; i < count; i++) { const s0 = a + i * step, s1 = s0 + step, A = trackAt(s0), B = trackAt(s1);
      [-1, 1].forEach((side, j) => { let w = WIDE[side > 0 ? 0 : 1], ok = false;
        for (; w > 0.5; w -= 0.3) { const e = side * (1.08 + w); ok = [0.15, 1, 1.9].every(up => clear(beside(s0, e, up, A), beside(s1, e, up, B), 0.1)) && clear(beside(s0, side * (1.08 + w / 2), 0.2, A), beside(s1, side * (1.08 + w / 2), 0.2, B), 0.05); if (ok) break; } if (!ok) return;
        const c = side * (1.08 + w / 2), e = side * (1.08 + w);
        put(beside(s0, c, 0.2, A), beside(s1, c, 0.2, B), w, 0.12, 'deck'); add(beside(s0, e, 1.2, A), beside(s1, e, 1.2, B), 0.07, 0.1, 'timber'); add(beside(s0, e, 0.7, A), beside(s1, e, 0.7, B), 0.05, 0.08, 'timber');
        add(beside(s0, side * 1.12, -0.05, A), beside(s1, side * 1.12, -0.05, B), 0.05, 0.4, 'teal');
        add(beside(s0, e, 0.1, A), beside(s0, e, 3.1, A), 0.14, 0.14, 'cream');
        const foot = beside(s0, e, 0.1, A), g = ground(foot[0], foot[2]); if (foot[1] - g > 0.6) add(foot, [foot[0], g - 1, foot[2]], 0.2, 0.2, 'timber');
        // each half of the roof falls away from a ridge over the track
        const h0 = beside(s0, side * 0.0, 3.75, A), h1 = beside(s1, side * 0.0, 3.75, B), e0 = beside(s0, side * (1.4 + w), 3.05, A), e1 = beside(s1, side * (1.4 + w), 3.05, B);
        const m0 = mix(h0, e0, 0.5), m1 = mix(h1, e1, 0.5), over = norm(cross(sub(m1, m0), sub(e0, h0))); if (clear(h0, h1, 0.1) && clear(m0, m1, 0.1) && clear(e0, e1, 0.1)) { put(m0, m1, Math.hypot(...sub(e0, h0)), 0.09, 'red', over[1] < 0 ? over.map(v => -v) : over); put(e0, e1, 0.08, 0.26, 'cream'); bulbs.push(mix(e0, e1, 0.5)); }
      }); } }

  // ---- the front on the Boardwalk, where the old building stood: an arcade with the way in, and the name over it
  const front = { ...FRONT }, dx = norm([front.b[0] - front.a[0], 0, front.b[1] - front.a[1]]), inw = [dx[2], 0, -dx[0]], wide = Math.hypot(front.b[0] - front.a[0], front.b[1] - front.a[1]);
  const base = Math.min(ground(...front.a), ground(...front.b), ground((front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2)), spot = (u, y, v = 0) => [front.a[0] + dx[0] * u + inw[0] * v, base + y, front.a[1] + dx[2] * u + inw[2] * v];
  { const D = front.deep, H = front.high, bays = 9, bw = wide / bays, way = 4;
    put(spot(0, H / 2 - 0.3, D), spot(wide, H / 2 - 0.3, D), 0.2, H + 0.6, 'cream'); for (const u of [0.1, wide - 0.1]) put(spot(u, H / 2 - 0.3, 0.1), spot(u, H / 2 - 0.3, D), 0.2, H + 0.6, 'cream');
    put(spot(-0.2, H + 0.05, D / 2 - 0.1), spot(wide + 0.2, H + 0.05, D / 2 - 0.1), D + 0.7, 0.16, 'roof'); put(spot(0, 4.35, 0), spot(wide, 4.35, 0), 0.24, 1.5, 'cream');
    for (const [y, h, k] of [[5.25, 0.3, 'red'], [3.72, 0.16, 'gold'], [5.55, 0.18, 'gold']]) put(spot(-0.1, y, -0.12), spot(wide + 0.1, y, -0.12), 0.3, h, k);
    for (let i = 0; i <= bays; i++) put(spot(i * bw, -0.4, 0), spot(i * bw, 3.7, 0), 0.42, 0.42, 'cream', dx);
    for (let i = 0; i < bays; i++) { const u0 = i * bw + 0.2, u1 = u0 + bw - 0.4; if (i === way) { put(spot(u0, 1.6, D - 0.13), spot(u1, 1.6, D - 0.13), 0.06, 3.2, 'dark'); continue; }
      put(spot(u0, 0.5, 0.35), spot(u1, 0.5, 0.35), 0.5, 1.1, i % 2 ? 'teal' : 'red'); put(spot(u0, 2.3, 1.6), spot(u1, 2.3, 1.6), 0.05, 2.6, 'glass');
      const e0 = spot(u0, 3.05, -1.05), e1 = spot(u1, 3.05, -1.05), h0 = spot(u0, 3.6, -0.1), stripes = 6; for (let q = 0; q < stripes; q++) { const f = (q + 0.5) / stripes, c = mix(e0, e1, f), d = mix(h0, spot(u1, 3.6, -0.1), f); put(c, d, (u1 - u0) / stripes, 0.04, q % 2 ? 'cream' : i % 2 ? 'teal' : 'red'); } }
    for (let u = 0.4; u < wide; u += 0.75) for (const y of [3.72, 5.25]) bulbs.push(spot(u, y, -0.32));
    // the board the name stands on, over the way in
    const c = (way + 0.5) * bw; put(spot(c - 8.6, 7.35, 0.1), spot(c + 8.6, 7.35, 0.1), 0.22, 3.3, 'teal'); for (const y of [5.75, 8.95]) put(spot(c - 8.8, y, -0.02), spot(c + 8.8, y, -0.02), 0.36, 0.2, 'gold'); for (const u of [-8.7, 8.7]) put(spot(c + u, 5.75, -0.02), spot(c + u, 8.95, -0.02), 0.36, 0.2, 'gold', dx);
    for (let u = -8.6; u <= 8.6; u += 0.72) for (const y of [5.75, 8.95]) bulbs.push(spot(c + u, y, -0.24)); for (let y = 6.3; y < 8.8; y += 0.62) for (const u of [-8.7, 8.7]) bulbs.push(spot(c + u, y, -0.24));
    const LET = { G: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0, 1, 0], [1, 0, 1, .45], [.55, .45, 1, .45]], I: [[.5, 0, .5, 1]], A: [[0, 0, .5, 1], [1, 0, .5, 1], [.22, .4, .78, .4]], N: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 0]], T: [[.5, 0, .5, 1], [0, 1, 1, 1]], D: [[0, 0, 0, 1], [0, 0, .65, 0], [0, 1, .65, 1], [.65, 0, 1, .28], [1, .28, 1, .72], [1, .72, .65, 1]], P: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .5], [0, .5, 1, .5]], E: [[0, 0, 0, 1], [0, 0, 1, 0], [0, .5, .8, .5], [0, 1, 1, 1]], R: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .5], [0, .5, 1, .5], [.45, .5, 1, 0]] };
    const word = 'GIANT DIPPER', pitch = 1.36, lw = 0.88, lh = 1.9; [...word].forEach((ch, i) => { for (const [x0, y0, x1, y1] of LET[ch] || []) { const u = c + (i - (word.length - 1) / 2) * pitch - lw / 2, p = spot(u + x0 * lw, 6.4 + y0 * lh, -0.08), q = spot(u + x1 * lw, 6.4 + y1 * lh, -0.08), d = norm(sub(q, p)); put(sub(p, d.map(v => v * 0.1)), [0, 1, 2].map(j => q[j] + d[j] * 0.1), 0.14, 0.24, 'cream', cross(d, inw)); } });
    front.gate = spot(c, 0, -3.2); front.look = inw; front.out = spot(c + bw, 0, -3.4);
  }

  // ---- where one cannot walk: along the track, wherever a head would meet timber, but for the footpath; and the front
  const solids = []; for (let s = 0; s < LENGTH; s += 2.2) { const a = trackAt(s).p, b = trackAt(s + 2.2).p; if (Math.min(fromPassage(a[0], a[2]), fromPassage(b[0], b[2])) < 2.3) continue; solids.push([a[0], a[2], b[0], b[2], 1.75]); }
  { const p = spot(0, 0, front.deep / 2), q = spot(wide, 0, front.deep / 2); solids.push([p[0], p[2], q[0], q[2], front.deep / 2 + 0.2]); }
  return { beams, bulbs, solids, front, dropped: dropped.n };
}
/** A rail as a ribbon round the whole track: `side` metres off its middle. Returns { position, normal, index }. */
export function rail(side, w = 0.09, h = 0.12, step = 0.6) {
  const n = Math.round(LENGTH / step), position = new Float32Array((n + 1) * 24), normal = new Float32Array((n + 1) * 24), index = new Uint32Array(n * 24), ring = [[-w / 2, 0, 0, 1], [w / 2, 0, 0, 1], [w / 2, 0, 1, 0], [w / 2, -h, 1, 0], [w / 2, -h, 0, -1], [-w / 2, -h, 0, -1], [-w / 2, -h, -1, 0], [-w / 2, 0, -1, 0]];
  for (let i = 0; i <= n; i++) { const s = i * LENGTH / n, t = trackAt(s); ring.forEach(([x, y, nx, ny], j) => { const p = beside(s, side + x, y, t), o = (i * 8 + j) * 3; for (let q = 0; q < 3; q++) { position[o + q] = p[q]; normal[o + q] = t.r[q] * nx + t.u[q] * ny; } }); }
  let k = 0; for (let i = 0; i < n; i++) for (const j of [0, 2, 4, 6]) { const a = i * 8 + j, b = a + 1, c = a + 8, d = a + 9; index.set([a, c, b, b, c, d], k); k += 6; }
  return { position, normal, index };
}
/** A beam as the matrix of a unit cube: x its width, y its height, z its length. Column by column, sixteen numbers into `out` at `o`. */
export function beamMatrix({ a, b, w, h, up }, out, o = 0) {
  const d = sub(b, a), l = Math.hypot(...d) || 1e-6, z = [d[0] / l, d[1] / l, d[2] / l]; let u = up || (Math.abs(z[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]);
  const x = norm(cross(u, z)); u = cross(z, x);
  out.set([x[0] * w, x[1] * w, x[2] * w, 0, u[0] * h, u[1] * h, u[2] * h, 0, z[0] * l, z[1] * l, z[2] * l, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1], o); return out;
}
/** How far from the track nothing the map holds may stand. */
export const CLEAR = 1.9;
export const nearTrack = (x, z, d = CLEAR) => x > 80 && x < 290 && z > -105 && z < 0 && trackNear(x, z) < d;
