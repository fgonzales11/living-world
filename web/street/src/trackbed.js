// The ground under a railway. A track bed has one height across its width, so that sleepers and ballast lie on it everywhere, and it climbs far more gently than
// the hill it crosses: it runs through in a cutting or on a bank. Where a street crosses it on the level the street says how high it is, and both lie in one plane there.
// (Each track used to follow the hill, and the crossing was pressed flat within four metres of it: a street up a slope met the rails in a ledge.)
import { metres } from './elevated.js';

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
/** heights: the ground, a point every step metres, changed in place. fixed(i): water, left alone. paved: 1 where a carriageway or its pavement keeps its own height. */
export function* gradeTracks(roads, heights, { n, step, half, sample, fixed, paved }) {
  const tracks = roads.filter(r => r.kind === 'rail' && !r.bridge && !r.tram && r.points.length > 1).map(r => ({ r, ...metres(r.points) })); if (!tracks.length) return;
  const inside = (x, z) => Math.abs(x) < half && Math.abs(z) < half;
  // 1) the crossings, by street: tracks side by side cross it as one
  const spots = []; for (const road of roads) { if (road.kind === 'rail' || road.bridge || road.raised || road.kind === 'steps' || road.points.length < 2) continue; let s = 0; const met = [];
    for (let j = 0; j + 1 < road.points.length; j++) { const a = road.points[j], b = road.points[j + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const t of tracks) for (let i = 0; i + 1 < t.r.points.length; i++) { const p = t.r.points[i], q = t.r.points[i + 1], d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]); if (Math.abs(d) < 1e-9) continue;
        const v = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d, u = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d; if (v < 0 || v > 1 || u < 0 || u > 1) continue; const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        met.push({ t, at: s + u * L, x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, tx: (q[0] - p[0]) / len, tz: (q[1] - p[1]) / len }); } s += L; }
    met.sort((p, q) => p.at - q.at); for (let i = 0; i < met.length;) { let j = i + 1; while (j < met.length && met[j].at - met[j - 1].at < 9) j++; const set = met.slice(i, j).filter(m => Math.abs(m.x) < half - 2 && Math.abs(m.z) < half - 2); i = j; if (set.length) spots.push({ road, set }); } }
  yield 'surface crossings';
  for (const q of spots) { q.h = q.set.reduce((t, m) => t + sample(heights, m.x, m.z), 0) / q.set.length; q.hw = q.road.width / 2 + (q.road.sidewalk || 0) + 1; }
  // 2) each track's own profile, held at the crossings
  const bestD = new Float32Array(n * n).fill(1e9), bestH = new Float32Array(n * n);
  for (const t of tracks) { yield 'surface tracks'; const { xs, zs, ss } = t, N = xs.length, raw = xs.map((x, k) => sample(heights, x, zs[k])); let hs = raw.map((_, k) => { let sum = 0, c = 0; for (let j = Math.max(0, k - 8); j <= Math.min(N - 1, k + 8); j++) { sum += raw[j]; c++; } return sum / c; });
    const hold = new Map(); for (const q of spots) if (q.road.width >= 3) for (const m of q.set) if (m.t === t) for (let k = 0; k < N; k++) if (Math.hypot(xs[k] - m.x, zs[k] - m.z) < q.hw) hold.set(k, q.h);
    let g = raw.map((_, k) => { const a = Math.max(0, k - 70), b = Math.min(N - 1, k + 70); return Math.max(0.035, Math.min(0.09, Math.abs(hs[b] - hs[a]) / (ss[b] - ss[a] || 1) * 1.2)); });
    // no point higher or lower than the gradient allows from the points at both sides of it
    const ease = (f, sign) => { for (let k = 1; k < N; k++) f[k] = sign * Math.min(sign * f[k], sign * f[k - 1] + g[k] * (ss[k] - ss[k - 1])); for (let k = N - 2; k >= 0; k--) f[k] = sign * Math.min(sign * f[k], sign * f[k + 1] + g[k] * (ss[k + 1] - ss[k])); return f; };
    let top, low; for (let tries = 0; tries < 12; tries++) { top = ease(raw.map((_, k) => hold.get(k) ?? 1e6), 1); low = ease(raw.map((_, k) => hold.get(k) ?? -1e6), -1); const tight = [...hold].filter(([k, h]) => top[k] < h - 0.02 || low[k] > h + 0.02).map(([k]) => ss[k]); if (!tight.length) break; g = g.map((v, k) => (tight.some(at => Math.abs(at - ss[k]) < 20) ? v * 1.2 : v)); }   // (two streets close together at different heights: as steep as it takes)
    const up = ease(hs.slice(), 1), down = ease(hs.slice(), -1); hs = hs.map((_, k) => Math.max(low[k], Math.min(top[k], (up[k] + down[k]) / 2)));
    t.hs = hs; t.hold = hold; }
  // tracks side by side lie on one bed
  const cells = new Map(), at = (x, z) => Math.floor(x / 6) * 4096 + Math.floor(z / 6); for (const t of tracks) for (let k = 0; k < t.xs.length; k++) { const q = at(t.xs[k], t.zs[k]); (cells.get(q) || cells.set(q, []).get(q)).push([t, k]); }
  if (tracks.length > 1) for (let round = 0; round < 2; round++) { for (const t of tracks) { yield 'surface yard'; t.next = t.hs.map((h, k) => { if (t.hold.has(k)) return h; const near = new Map(); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [o, j] of cells.get(at(t.xs[k] + a * 6, t.zs[k] + b * 6)) || []) if (o !== t) { const d = Math.hypot(o.xs[j] - t.xs[k], o.zs[j] - t.zs[k]); if (d < 6 && !(near.get(o)?.[0] <= d)) near.set(o, [d, o.hs[j]]); } let sum = h, w = 1; for (const [, v] of near.values()) if (Math.abs(v - h) < 3) { sum += v; w++; } return sum / w; }); } for (const t of tracks) t.hs = t.next; }
  for (const t of tracks) { yield 'surface tracks'; const { xs, zs, hs } = t, N = xs.length;
    for (const q of spots) if (q.road.width < 3) for (const m of q.set) if (m.t === t) { let k = 0, d = Infinity; for (let j = 0; j < N; j++) { const e = Math.hypot(xs[j] - m.x, zs[j] - m.z); if (e < d) { d = e; k = j; } } m.h = hs[k]; }   // (a footpath takes the height of the track)
    // Full within 3 m of the centre line, eased back by 6.5 m
    for (let k = 0; k < N; k++) { if (!inside(xs[k], zs[k])) continue; const c0 = Math.max(0, Math.ceil((xs[k] - 7 + half) / step)), c1 = Math.min(n - 1, Math.floor((xs[k] + 7 + half) / step)), r0 = Math.max(0, Math.ceil((zs[k] - 7 + half) / step)), r1 = Math.min(n - 1, Math.floor((zs[k] + 7 + half) / step));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const d = Math.hypot(c * step - half - xs[k], r * step - half - zs[k]), i = r * n + c; if (d < bestD[i]) { bestD[i] = d; bestH[i] = hs[k]; } } } }
  for (let i = 0; i < n * n; i++) if (bestD[i] < 6.5 && !fixed(i) && !paved[i]) heights[i] += (bestH[i] - heights[i]) * (1 - smooth((bestD[i] - 3) / 3.5));
  // 3) the street is level over the tracks, and finds its own slope again within twelve metres
  for (const { set, h: level, hw } of spots) { yield 'surface crossing'; const own = set.filter(m => m.h != null), h = own.length ? own.reduce((t, m) => t + m.h, 0) / own.length : level, R = hw + 16, [x0, x1, z0, z1] = [Math.min(...set.map(m => m.x)) - R, Math.max(...set.map(m => m.x)) + R, Math.min(...set.map(m => m.z)) - R, Math.max(...set.map(m => m.z)) + R];
    for (let r = Math.max(0, Math.floor((z0 + half) / step)); r <= Math.min(n - 1, Math.ceil((z1 + half) / step)); r++) for (let c = Math.max(0, Math.floor((x0 + half) / step)); c <= Math.min(n - 1, Math.ceil((x1 + half) / step)); c++) { const i = r * n + c; if (fixed(i)) continue; let w = 0;
      for (const m of set) { const x = c * step - half - m.x, z = r * step - half - m.z, al = Math.abs(x * m.tx + z * m.tz), ac = Math.abs(-x * m.tz + z * m.tx); w = Math.max(w, (1 - smooth((al - hw) / 6)) * (1 - smooth((ac - 2.4) / (paved[i] ? 12 : 4)))); }
      heights[i] += (h - heights[i]) * w; } }
}
