// A beach comes down to its water. The heights of the land are carried out to the mapped shoreline from the ground behind it, since a survey's own shore is a few metres off the
// map's: right for a quay, but it made every beach a shelf of sand three metres high that broke off at the sea. Here the sand is let down to the water's edge, as steeply as a
// beach lies, until it meets the ground as surveyed, and the bed goes on down from there at the same slope. Depends on neither the DOM nor three.js.
import { Grid, fillPolygon } from './geo.js';
import { distanceSteps } from './waterline.js';

/** How a beach rises from the water, in metres to the metre: usually, and at most, where there is little sand between the water and higher ground. */
export const SLOPE = [0.1, 0.25];
/** Behind the beach itself (m from the water) sand may rise as steeply as a dune does: with the slope of a beach carried on inland, dunes of a hundred metres were planed off. */
const BROAD = 40, DUNE = 0.6;
/** How high sand may lie over the water, d metres from it. */
export const sandRise = (d, slope = SLOPE[0]) => slope * d + DUNE * Math.max(0, d - BROAD);
/** Water with sand beside it that is no shore: the sand round a pool or a fountain lies level. */
export const SMALL = new Set(['swimming_pool', 'fountain', 'pond', 'basin', 'dock', 'canal']);
const UNDER = 0.05, ROUND = 0.6, REACH = 26, PAST = 40, BESIDE = 10, BANK = 0.9;                 // the shoreline lies this far under the water, so that the water's own edge is drawn by the map; how softly beach and land meet; how far out the bed is a beach's, how far past the square water counts, how far loose ground beside the sand comes down with it (m); the bank between a beach and what keeps its height, in metres to the metre

/** The lower of two heights, rounded off where they meet. */
const lower = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k / 4; };

/** A field over the grid of heights, the mean over 2R + 1 points each way of those points that count. */
function* evened(f, counts, n, R) {
  let v = Float32Array.from(f, (h, i) => (counts[i] ? h : 0)), w = Float32Array.from(counts, c => (c ? 1 : 0));
  for (const stride of [1, n]) for (const k of [0, 1]) { yield 'beach'; const src = k ? w : v, out = new Float32Array(n * n);
    for (let a = 0; a < n; a++) { const base = stride === 1 ? a * n : a; let sum = 0; for (let t = 0; t < R && t < n; t++) sum += src[base + t * stride]; for (let t = 0; t < n; t++) { if (t + R < n) sum += src[base + (t + R) * stride]; if (t - R - 1 >= 0) sum -= src[base + (t - R - 1) * stride]; out[base + t * stride] = sum; } }
    if (k) w = out; else v = out; }
  return v.map((s, i) => (w[i] > 0.5 ? s / w[i] : 0));
}

/**
 * The level of the open water round about, from the heights of the wider map (raw.terrain.afar) where that map has water on all sides (raw.outside): for a square whose own edge
 * ends just before the shore. The sea's within the limits that it has inside a square (waterline.js), a mountain lake's as it is; NaN where there is too little water to tell, or where that by the square (near) is another one, higher up.
 */
function levelRound(scene, near) {
  const O = scene.outside, F = scene.terrain?.afar, zero = scene.terrain?.minElevation ?? 0, l = []; if (O?.rows?.length !== O?.n ** 2 || !F?.heights) return NaN;
  const m = (F.count - 1) / 2, wet = (c, r) => c >= 0 && r >= 0 && c < O.n && r < O.n && O.rows.charCodeAt(r * O.n + c) === 49, on = v => Math.round((v + 0.5 - O.n / 2) * O.cell / F.step + m), R = Math.round(60 / O.cell);
  for (let r = 0; r < O.n; r += 2) for (let c = 0; c < O.n; c += 2) if (wet(c, r) && wet(c - R, r) && wet(c + R, r) && wet(c, r - R) && wet(c, r + R)) { const x = on(c), z = on(r); if (x >= 0 && z >= 0 && x < F.count && z < F.count) l.push(F.heights[z * F.count + x]); }
  const mid = q => q.sort((a, b) => a - b)[q.length >> 1], by = []; for (let i = 0; i < near.data.length; i += 7) if (near.data[i]) { const x = Math.round(((i % near.n) + 0.5 - near.half) / F.step + m), z = Math.round((Math.floor(i / near.n) + 0.5 - near.half) / F.step + m); by.push(F.heights[z * F.count + x]); }
  if (l.length < 200 || !by.length) return NaN; const h = mid(l); return mid(by) - h > 4 ? NaN : h + zero > 3 ? h : Math.max(-0.5 - zero, Math.min(1.5 - zero, h));
}

/**
 * Lets the beaches of a town down to their water: changes `orig`, the heights of the land, at the points that `soft` says are open ground on sand.
 * Returns null where there is no beach, or { sand: 1 at each of those points that belong to one, level: that of the water nearest to them, was: how high each point lay before, bed(heights): lays the bottom off it,
 * bank(h, keeps): lays the banks once more, when the streets have been cut into the land }. drop: how far the water lies under the level that its survey gives (preset.water.drop).
 * wet: the map's water; wetV, waterY: which points of the grid of heights lie in it, and its level there; soft(x, z): sand that no street or pier covers; loose(x, z): ground that
 * nobody has built on or paved. A strip of that beside the sand, or between the sand and the water, comes down with it. Everything else keeps its height, and a bank leads from there to the sand.
 */
export function* beachSteps(scene, { n, step, half, wet, wetV, waterY, din, orig, soft, loose = () => false, drop = 0 }) {
  const areas = scene.areas.filter(a => a.kind === 'sand'); if (!areas.length) return null;
  // the water that counts, a metre to the cell, for some way past the edge of the square as well (raw.outside, ten metres to the cell): or the sand stood up in a wall at the edge where the sea begins just behind it
  yield 'beach'; const open = new Grid(wet.size, 1), broad = new Grid(wet.size + 2 * PAST, 1), sand = new Grid(wet.size, 1), O = scene.outside?.rows?.length === scene.outside?.n ** 2 ? scene.outside : null; let any = false;
  for (const w of scene.water) if (!SMALL.has(w.kind)) { yield 'beach water'; fillPolygon(open, w.rings, 1); } for (const a of areas) fillPolygon(sand, a.rings, 1); for (const a of scene.areas) if (a.pier) fillPolygon(sand, a.rings, 0);
  const cell = (c, r) => (c < 0 || r < 0 || c >= O.n || r >= O.n ? 0 : O.shore?.length === O.rows.length ? (O.shore.charCodeAt(r * O.n + c) - 48) / 9 : O.rows.charCodeAt(r * O.n + c) - 48);
  for (let r = 0; r < broad.n; r++) { if (r % 64 === 0) yield 'beach water'; const z = r + 0.5 - broad.half; for (let c = 0; c < broad.n; c++) { const x = c + 0.5 - broad.half;
    if (Math.abs(x) < half && Math.abs(z) < half) { if (open.at(x, z) && wet.at(x, z)) { broad.data[r * broad.n + c] = 1; any = true; } continue; }
    if (!O) continue; const u = x / O.cell + O.n / 2 - 0.5, v = z / O.cell + O.n / 2 - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    if ((cell(i, j) * (1 - a) + cell(i + 1, j) * a) * (1 - b) + (cell(i, j + 1) * (1 - a) + cell(i + 1, j + 1) * a) * b > 0.5) broad.data[r * broad.n + c] = 1; } }
  if (!any && !broad.data.includes(1)) return null; const away = yield* distanceSteps(broad, v => v === 1), off = (x, z) => { const e = broad.half - 0.51, u = Math.max(-e, Math.min(e, x)) + broad.half - 0.5, v = Math.max(-e, Math.min(e, z)) + broad.half - 0.5, c = Math.min(broad.n - 2, Math.floor(u)), r = Math.min(broad.n - 2, Math.floor(v)), a = u - c, b = v - r, i = r * broad.n + c; return (away[i] * (1 - a) + away[i + 1] * a) * (1 - b) + (away[i + broad.n] * (1 - a) + away[i + broad.n + 1] * a) * b; };
  // how far each point of the sand is from the water, and the level of the water nearest to it
  const beach = new Uint8Array(n * n), far = new Float32Array(n * n), level = new Float32Array(n * n).fill(NaN), at = i => [(i % n) * step - half, Math.floor(i / n) * step - half], inside = v => Math.max(-half + 0.01, Math.min(half - 0.01, v)); let ring = [];
  for (let i = 0; i < n * n; i++) { if (i % (n * 32) === 0) yield 'beach sand'; const [x, z] = at(i); if (wetV[i]) { if (!Number.isNaN(waterY[i]) && open.at(inside(x), inside(z))) { level[i] = waterY[i]; ring.push(i); } continue; } if (sand.at(inside(x), inside(z)) && soft(inside(x), inside(z))) { beach[i] = 1; far[i] = Math.max(0, off(x, z) - 0.5); } }
  if (!ring.length) { const h = levelRound(scene, broad) - drop; if (Number.isNaN(h)) return null; level.fill(h); }   // (the shore lies just past the edge, or no point of the grid falls in the sliver of water inside)
  const around = i => { const c = i % n, r = (i - c) / n, l = []; if (c > 0) l.push(i - 1); if (c < n - 1) l.push(i + 1); if (r > 0) l.push(i - n); if (r < n - 1) l.push(i + n); return l; };
  for (let d = 0; ring.length; d++) { if (d % 16 === 0) yield 'beach level'; const next = []; for (const i of ring) for (const j of around(i)) if (Number.isNaN(level[j])) { level[j] = level[i]; next.push(j); } ring = next; }
  const next = (from, f) => { const l = []; for (const i of from) for (const j of around(i)) if (f(j, i)) l.push(j); return l; };
  let rim = []; for (let i = 0; i < n * n; i++) if (beach[i]) rim.push(i); for (let d = 0; d * step < BESIDE && rim.length; d++) { yield 'beach beside'; rim = next(rim, j => { if (wetV[j] || beach[j]) return false; const [x, z] = at(j); if (!loose(inside(x), inside(z))) return false; beach[j] = 2; far[j] = Math.max(0, off(x, z) - 0.5); return true; }); }
  // Sand that a wall or a street parts from the water is no beach, however near the water lies: a playing field behind the promenade would have become a pit. (Water just past the edge of the square counts from there.)
  const way = new Float32Array(n * n).fill(Infinity), later = []; let front = []; for (let i = 0; i < n * n; i++) { const c = i % n, r = (i - c) / n; if (wetV[i] && !Number.isNaN(level[i]) && open.at(inside(at(i)[0]), inside(at(i)[1]))) { way[i] = 0; front.push(i); } else if (beach[i] && (c === 0 || r === 0 || c === n - 1 || r === n - 1)) (later[Math.ceil(far[i] / step)] ||= []).push(i); }
  for (let d = 0; front.length || d < later.length; d++) { if (d % 16 === 0) yield 'beach way'; for (const i of later[d] || []) if (way[i] > d) { way[i] = d; front.push(i); } front = next(front, j => { if (!beach[j] && !wetV[j] || way[j] <= d + 1) return false; way[j] = d + 1; return true; }); }
  for (let i = 0; i < n * n; i++) if (beach[i] && way[i] * step > 1.5 * far[i] + 12) beach[i] = 0;
  // how broad the sand is there: the farthest that sand lies from the water within some way of the point (a pier across a broad beach does not make it a narrow one)
  let wide = Float32Array.from(far, (v, i) => (beach[i] === 1 ? v : 0)); const R = Math.round(24 / step); for (const stride of [1, n]) { yield 'beach width'; const out = new Float32Array(n * n); for (let a = 0; a < n; a++) { const base = stride === 1 ? a * n : a; for (let t = 0; t < n; t++) { let m = 0; for (let k = Math.max(0, t - R), e = Math.min(n - 1, t + R); k <= e; k++) { const v = wide[base + k * stride]; if (v > m) m = v; } out[base + t * stride] = m; } } wide = out; }
  const rise = new Float32Array(n * n); for (let i = 0; i < n * n; i++) if (beach[i]) rise[i] = Math.max(0, orig[i] - level[i]);
  const steep = yield* evened(Float32Array.from(rise, (h, i) => Math.max(SLOPE[0], Math.min(SLOPE[1], 1.15 * h / Math.max(4, wide[i])))), beach.map(b => (b === 1 ? 1 : 0)), n, Math.round(12 / step));
  const laid = Float32Array.from(orig, (h, i) => (wetV[i] ? -Infinity : beach[i] ? level[i] + lower(h - level[i], sandRise(far[i], steep[i] || SLOPE[0]) - UNDER, ROUND) : h)), low = laid.slice();
  // and from a wall, a street or a cliff that keeps its height the ground falls to the sand as a bank: left to itself it was a row of steep cones, two metres apart like the points of the grid
  const S = BANK * step, banks = function* (h, free, most) {
    const was0 = h.slice(); for (const dir of [1, -1, 1, -1]) { yield 'beach bank'; for (let i = dir > 0 ? 0 : n * n - 1; i >= 0 && i < n * n; i += dir) { if (!free(i)) continue; const c = i % n, r = (i - c) / n; let v = h[i];
      for (const [dr, dc] of [[0, -dir], [-dir, 0], [-dir, -dir], [-dir, dir]]) { const rr = r + dr, cc = c + dc, j = rr * n + cc; if (rr >= 0 && cc >= 0 && rr < n && cc < n && !wetV[j]) v = Math.max(v, h[j] - (dr && dc ? S * Math.SQRT2 : S)); } h[i] = Math.min(Math.max(most(i), was0[i]), v); } }
    for (let k = 0; k < 2; k++) { yield 'beach bank'; const was = h.slice(); for (let i = 0; i < n * n; i++) if (was[i] > was0[i] + 0.05 && free(i)) { let sum = was[i] * 2, m = 2; for (const j of around(i)) if (!wetV[j]) { sum += was[j]; m++; } h[i] = Math.min(Math.max(most(i), was0[i]), sum / m); } }
  };
  yield* banks(laid, i => beach[i] > 0, i => orig[i]);
  const was = orig.slice();
  for (let i = 0; i < n * n; i++) if (beach[i]) { if (beach[i] === 2 && laid[i] > orig[i] - 0.05) { beach[i] = 0; continue; } beach[i] = 1; orig[i] = laid[i]; }
  /** The bottom off a beach: down from the water's edge as the sand comes down to it, to the depth the water has. Beside a quay it stays as deep as it was. */
  const bed = function* (heights) {
    const share = new Float32Array(n * n), slope = new Float32Array(n * n), seen = new Uint8Array(n * n); let ring = []; for (let i = 0; i < n * n; i++) if (!wetV[i]) { seen[i] = 1; share[i] = beach[i]; slope[i] = steep[i] || SLOPE[0]; ring.push(i); }
    for (let d = 0; d * step < REACH && ring.length; d++) { yield 'beach bed'; const next = []; for (const i of ring) for (const j of around(i)) if (!seen[j]) { seen[j] = 1; share[j] = share[i]; slope[j] = slope[i]; next.push(j); } ring = next; }
    const near = yield* evened(share, seen, n, Math.round(6 / step)), even = yield* evened(slope, seen, n, Math.round(6 / step));
    for (let i = 0; i < n * n; i++) if (wetV[i] && near[i] > 0 && !Number.isNaN(waterY[i])) { const down = waterY[i] - UNDER - even[i] * din[i]; if (down > heights[i]) heights[i] += (down - heights[i]) * near[i]; }
  };
  /** Streets and plots carry their own height some metres out over the bank beside them, which then broke off in a row of teeth at the next point of the grid. */
  const bank = (h, keeps) => banks(h, i => beach[i] === 1 && !keeps(i), () => Infinity);
  return { sand: beach, level, was, bed, bank };
}
