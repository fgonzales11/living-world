// The water of a town and the edge of the land: how high the water lies, how high piers stand above it, and where a quay drops into it.
// The ground is a grid of heights two metres apart, which cannot show a wall: between a quay and the harbour bed it made a slope four metres wide, and the
// road, the pier or the house on it slid down into the water. So the land and the bed are kept apart along every built-up shore: `land` carries the ground on
// level to the shoreline of the map and a little past it, `heights` has the bed, and which of the two holds at a point is asked of the map. Depends on neither the DOM nor three.js.
import { Grid, fillPolygon, pacer } from './geo.js';

/** distanceField of geo.js, stopping now and then. */
export function* distanceSteps(grid, inside) {
  const { n, cell, data } = grid, d = new Float32Array(n * n), diag = Math.SQRT2; for (let i = 0; i < d.length; i++) d[i] = inside(data[i]) ? 0 : 1e9; yield 'field';
  for (let r = 0; r < n; r++) { if (r % 128 === 127) yield 'field'; for (let c = 0; c < n; c++) { const i = r * n + c; let v = d[i]; if (!v) continue; if (c > 0) v = Math.min(v, d[i - 1] + 1); if (r > 0) { v = Math.min(v, d[i - n] + 1); if (c > 0) v = Math.min(v, d[i - n - 1] + diag); if (c < n - 1) v = Math.min(v, d[i - n + 1] + diag); } d[i] = v; } }
  for (let r = n - 1; r >= 0; r--) { if (r % 128 === 0) yield 'field'; for (let c = n - 1; c >= 0; c--) { const i = r * n + c; let v = d[i]; if (!v) continue; if (c < n - 1) v = Math.min(v, d[i + 1] + 1); if (r < n - 1) { v = Math.min(v, d[i + n] + 1); if (c < n - 1) v = Math.min(v, d[i + n + 1] + diag); if (c > 0) v = Math.min(v, d[i + n - 1] + diag); } d[i] = v; } }
  for (let i = 0; i < d.length; i++) d[i] *= cell; return d;
}

/** Heights of a coarse square grid (count by count) at n by n points, NaN where a corner is missing. */
export function refine(coarse, count, n) {
  const out = new Float32Array(n * n), max = count - 1; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const u = c / (n - 1) * max, v = r / (n - 1) * max, c0 = Math.min(max - 1, Math.floor(u)), r0 = Math.min(max - 1, Math.floor(v)), a = u - c0, b = v - r0, i = r0 * count + c0, q = [coarse[i], coarse[i + 1], coarse[i + count], coarse[i + count + 1]];
    out[r * n + c] = q.some(w => w == null) ? NaN : q[0] * (1 - a) * (1 - b) + q[1] * a * (1 - b) + q[2] * (1 - a) * b + q[3] * a * b; } return out;
}

const BELOW = 3;                                                          // metres: no shore of the open sea lies this far under it
/**
 * Lays still water level. `level` comes from the ground beside it, which is right for a brook but gave the sea the shape of its shore. Each stretch of water that
 * hangs together and does not fall takes one height: that of the survey over open water; the sea never more than half a metre below zero, where a survey has its bed.
 * Unless its whole shore lies far below that: the Caspian is mapped as a sea and stands 28 m below the others, and its level is that of its shore.
 */
export function* stillWater(scene, { n, step, half, wetV, din, level, survey, orig }) {
  if (!wetV.some(Boolean)) return; const zero = scene.terrain?.minElevation ?? 0, salt = new Grid(scene.size, step); for (const w of scene.water) if (w.kind === 'ocean') fillPolygon(salt, w.rings, 1);
  const seen = new Uint8Array(n * n), mid = (list, p) => list[Math.min(list.length - 1, Math.floor(list.length * p))], sorted = l => l.sort((a, b) => a - b); yield 'water bodies'; const pockets = []; let tide = NaN, widest = 0;
  for (let i0 = 0; i0 < n * n; i0++) { if (!wetV[i0] || seen[i0]) continue; const body = [i0], shore = []; seen[i0] = 1; let sea = 0;
    for (let q = 0; q < body.length; q++) { if (q % 4000 === 3999) yield 'water bodies'; const i = body[q], c = i % n, r = (i - c) / n; if (salt.at(c * step - half, r * step - half)) sea++; for (const [ok, j] of [[c > 0, i - 1], [c < n - 1, i + 1], [r > 0, i - n], [r < n - 1, i + n]]) { if (!ok) continue; if (!wetV[j]) shore.push(orig[j]); else if (!seen[j]) { seen[j] = 1; body.push(j); } } }
    if (sea && sea < 12) { if (sea * 2 > body.length) pockets.push(body); sea = 0; } yield 'water bodies'; const every = Math.ceil(body.length / 4000), open = survey ? body.filter((i, k) => k % every === 0 && din[i] >= 4 && !Number.isNaN(survey[i])).map(i => survey[i]) : []; sorted(open); sorted(shore);
    if (!open.length && !sea) continue; if (!sea && mid(open, 0.92) - mid(open, 0.08) > 0.7) continue;                                       // a river that falls within the square follows its bed, as before
    let h = open.length ? mid(open, 0.5) : -zero; const inland = sea && shore.length && mid(shore, 0.5) < -0.5 - zero - BELOW;
    if (inland) { const low = mid(shore, 0.12); h = open.length ? Math.max(low - 2, Math.min(low, h)) : low; } else if (sea) h = Math.max(-0.5 - zero, Math.min(1.5 - zero, h)); else if (shore.length) h = Math.min(h, Math.max(mid(shore, 0.12), h - 2)); for (const i of body) level[i] = h; if (sea) { pockets.push(body); if (sea > widest) { widest = sea; tide = h; } } }
  if (widest) for (const body of pockets) if (body.length < widest / 10) for (const i of body) level[i] = tide;                                                              // (a corner of the harbour that a quay cuts off is still the harbour)
}

/** What stands in the water on piles. Clears the water under every pier and gives each its height: that of the shore it starts from, and a floating stage half a metre. Returns the piers' cells (1, or 2 where they float). */
export function pierCells(scene, wet) {
  const list = scene.areas.filter(a => a.pier); if (!list.length) return null; const pier = new Grid(wet.size, wet.cell); let any = false;
  for (const float of [true, false]) for (const a of list) if ((a.pier === 'float') === float) fillPolygon(pier, a.rings, float ? 2 : 1);
  for (let i = 0; i < pier.data.length; i++) if (pier.data[i]) { if (wet.data[i]) { wet.data[i] = 0; any = true; } else pier.data[i] = 0; }
  // (two parts of one landing drawn with a slit between them, a metre or so wide, are one: no walls and copings down in the slit)
  const N = pier.n, D = pier.data, slit = [], reach = (i, d) => (D[i + d] === 1 ? 1 : D[i + 2 * d] === 1 ? 2 : D[i + 3 * d] === 1 ? 3 : 9); for (let i = 0; i < D.length; i++) if (!D[i] && wet.data[i] && (reach(i, 1) + reach(i, -1) <= 4 || reach(i, N) + reach(i, -N) <= 4)) slit.push(i);
  for (const i of slit) { D[i] = 1; wet.data[i] = 0; }
  return any ? pier : null;
}
export function* pierLevels(pier, wet, { n, step, half, orig, waterY }) {
  const N = pier.n, D = pier.data, seen = new Uint8Array(D.length), top = new Float32Array(n * n).fill(NaN), at = (x, z, f) => { const c = Math.max(0, Math.min(n - 1, Math.round((x + half) / step))), r = Math.max(0, Math.min(n - 1, Math.round((z + half) / step))); return f[r * n + c]; };
  yield 'piers'; for (let i0 = 0; i0 < D.length; i0++) { if (!D[i0] || seen[i0]) continue; const kind = D[i0], cells = [i0], shore = [], water = []; seen[i0] = 1;
    for (let q = 0; q < cells.length; q++) { if (q % 5000 === 4999) yield 'piers'; const i = cells[q], c = i % N, r = (i - c) / N; for (const [ok, j] of [[c > 0, i - 1], [c < N - 1, i + 1], [r > 0, i - N], [r < N - 1, i + N]]) { if (!ok) continue; if (D[j] === kind) { if (!seen[j]) { seen[j] = 1; cells.push(j); } } else { const [x, z] = pier.center(j); if (wet.data[j]) { if (water.length < 400) { const w = at(x, z, waterY); if (!Number.isNaN(w)) water.push(w); } } else if (!D[j]) { const dx = ((j % N) - c) * 3, dz = (Math.floor(j / N) - r) * 3; shore.push(at(x + dx, z + dz, orig)); } } } }
    yield 'pier'; if (cells.length < 6) continue; const mid = l => l.sort((a, b) => a - b)[l.length >> 1], wl = water.length ? mid(water) : NaN; let y = kind === 2 ? wl + 0.45 : shore.length ? mid(shore) : wl + 1.6; if (!Number.isNaN(wl) && kind !== 2) y = Math.max(wl + 0.9, Math.min(wl + 3.4, y)); if (Number.isNaN(y)) continue;
    for (const [q, i] of cells.entries()) { if (q % 5000 === 4999) yield 'pier'; const [x, z] = pier.center(i), c0 = Math.ceil((x - 1.5 + half) / step), c1 = Math.floor((x + 1.5 + half) / step), r0 = Math.ceil((z - 1.5 + half) / step), r1 = Math.floor((z + 1.5 + half) / step); for (let r = Math.max(0, r0); r <= Math.min(n - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(n - 1, c1); c++) { const k = r * n + c; if (!(top[k] >= y)) top[k] = y; } } }
  return top;
}
/** The ground next to water is not under it: raised to a hand above the sea for some way inland, by other water only at its very edge (behind a dyke land may lie lower). */
export function* keepDry(orig, { n, wetV, waterY, sea, hardAt }) {
  let ring = []; const far = new Uint8Array(n * n), from = new Float32Array(n * n); for (let i = 0; i < n * n; i++) if (wetV[i] && !Number.isNaN(waterY[i])) { from[i] = waterY[i]; far[i] = 1; ring.push(i); } yield 'dry';
  for (let d = 1; d <= 9 && ring.length; d++) { const next = []; for (const i of ring) { const c = i % n, r = (i - c) / n; if (d > 2 && !sea) continue; for (const [ok, j] of [[c > 0, i - 1], [c < n - 1, i + 1], [r > 0, i - n], [r < n - 1, i + n]]) { if (!ok || wetV[j]) continue; if (far[j]) { if (far[j] === d + 1 && from[i] > from[j]) from[j] = from[i]; continue; } far[j] = d + 1; from[j] = from[i]; next.push(j); } }
    for (const j of next) orig[j] = Math.max(orig[j], from[j] + (hardAt(j) ? 0.62 : 0.2)); ring = next; }
}

/**
 * How wet it is about a point (0 to 1), over two and a half metres, nearer squares of the map counting more: the line where that is one half runs smoothly along the
 * mapped shore. Taken over the four squares about the point alone it followed the map's half-metre squares, and a quay askew to them, with its railing, ran in steps of a
 * metre or two. The points asked about lie at the corners of those squares, and the six it is taken from lie about them evenly: taken from five, the line lay a third of a
 * metre to the north-west, out over the water along one side of a pier, where the pier was no longer found under it, and in along the other.
 */
const ABOUT = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25], WEIGHT = [1, 2, 3, 3, 2, 1];
export const dampness = wet => { const lim = wet.half - 0.01, near = v => Math.max(-lim, Math.min(lim, v)); return (x, z) => { let s = 0; for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (wet.at(near(x + ABOUT[a]), near(z + ABOUT[b]))) s += WEIGHT[a] * WEIGHT[b]; return s / 144; }; };

/**
 * The land carried on to the shoreline. land: heights of the ground, also at points in the water next to a built-up shore; split: 1 for each square of the grid that
 * such a shoreline runs through; bed: the heights of the bottom there. In those squares the map says which of land and bed is met.
 */
export function* splitShore({ n, step, half, heights, wetV, waterLevel, wet, hardAt, pierTop }) {
  const land = heights.slice(), split = new Uint8Array(n * n), known = new Uint8Array(n * n), per = Math.round(step / wet.cell), late = pacer(); for (let i = 0; i < n * n; i++) { if (i % n === 0 && late()) yield 'shore land'; if (pierTop && !Number.isNaN(pierTop[i]) && wetV[i]) { land[i] = pierTop[i]; known[i] = 1; } else if (!wetV[i]) known[i] = 1; }
  yield 'shore land';
  const mixed = []; for (let r = 0; r < n - 1; r++) { if (late()) yield 'shore mixed'; for (let c = 0; c < n - 1; c++) { const i = r * n + c; if (!(wetV[i] || wetV[i + 1] || wetV[i + n] || wetV[i + n + 1])) continue; let w = 0; for (let a = 0; a < per; a++) for (let b = 0; b < per; b++) if (wet.data[(r * per + a) * wet.n + c * per + b]) w++; if (w && w < per * per) mixed.push(i); else if (!w) mixed.push(i); } }
  yield 'shore mixed';
  // The line also cuts the corners of squares that are all land or all water. Left out there, it broke off every ten metres along a pier that runs askew.
  const isMixed = new Uint8Array(n * n), beside = []; for (const i of mixed) isMixed[i] = 1; const damp = dampness(wet);
  for (const i0 of mixed) { if (late()) yield 'shore corners'; for (const j of [i0 - n - 1, i0 - n, i0 - n + 1, i0 - 1, i0 + 1, i0 + n - 1, i0 + n, i0 + n + 1]) { const c = j % n, r = (j - c) / n; if (j < 0 || Math.abs(c - i0 % n) > 1 || c >= n - 1 || r >= n - 1 || isMixed[j]) continue; isMixed[j] = 2; let dry = 0; for (let k = 0; k < 9; k++) if (damp((c + (k % 3) / 2) * step - half, (r + Math.floor(k / 3) / 2) * step - half) < 0.5) dry++; if (dry && dry < 9) beside.push(j); } }
  const first = mixed.length; mixed.push(...beside);
  // a point in the water takes the height of the land next to it
  for (let pass = 0; pass < 3; pass++) { const add = []; for (const i0 of mixed) for (const i of [i0, i0 + 1, i0 + n, i0 + n + 1]) { if (known[i]) continue; const c = i % n, r = (i - c) / n; let sum = 0, count = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue; const j = rr * n + cc; if (known[j]) { const w = dr && dc ? 0.7 : 1; sum += land[j] * w; count += w; } } if (count) add.push([i, sum / count]); } for (const [i, h] of add) { land[i] = h; known[i] = 1; } }
  for (const [at, i] of mixed.entries()) { const q = [i, i + 1, i + n, i + n + 1], wl = Math.max(...q.map(k => (Number.isNaN(waterLevel[k]) ? -Infinity : waterLevel[k]))); if (at < first ? !q.some(hardAt) : ![i - 1, i + 1, i - n, i + n].some(j => split[j] === 1)) continue; if (Math.max(...q.filter(k => known[k]).map(k => land[k])) - wl < 0.4) continue; split[i] = 1; for (const k of q) if (wetV[k] && land[k] < wl + 0.35) land[k] = wl + 0.35; }
  // and beyond the wall the bed lies level to its foot: carried up to the land beside it, it showed as tents of sand in front of the quay
  const bed = heights.slice(); for (const i of mixed) if (split[i]) for (const k of [i, i + 1, i + n, i + n + 1]) if (!wetV[k]) { const c = k % n, r = (k - c) / n; let low = Infinity; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && cc >= 0 && rr < n && cc < n && wetV[rr * n + cc]) low = Math.min(low, heights[rr * n + cc]); } if (low < Infinity) bed[k] = Math.min(bed[k], low); }
  return { land, bed, split };
}
