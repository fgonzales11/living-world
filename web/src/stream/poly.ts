/**
 * Geometry for tiles made in the browser: what the bake asks of shapely, rasterio and scipy, in the few forms it uses.
 * Polygons are Clipper paths in whole centimetres of the frame (x east, y north): an outer ring runs counter-clockwise,
 * a hole clockwise, and a set of them is filled by the non-zero rule. Lines are flat arrays of metres, x then n.
 */
import { union, intersect, difference, FillRule, area as ringArea, pointInPolygon, PointInPolygonResult, type Path64, type Paths64 } from 'clipper2-ts';
import earcut from 'earcut';
import type { Box } from './frame.ts';

export type Path = Path64; export type Paths = Paths64; export type Line = Float64Array;
export const S = 100;
const NZ = FillRule.NonZero;
export const rectOf = (b: Box): Path => [{ x: Math.round(b[0] * S), y: Math.round(b[1] * S) }, { x: Math.round(b[2] * S), y: Math.round(b[1] * S) }, { x: Math.round(b[2] * S), y: Math.round(b[3] * S) }, { x: Math.round(b[0] * S), y: Math.round(b[3] * S) }];
export const unite = (a: Paths, b?: Paths): Paths => (a.length + (b?.length ?? 0) === 0 ? [] : b ? union(a, b, NZ) : union(a, NZ));
export const meet = (a: Paths, b: Paths): Paths => (a.length && b.length ? intersect(a, b, NZ) : []);
export const less = (a: Paths, b: Paths): Paths => (!a.length ? [] : b.length ? difference(a, b, NZ) : a);
/** Square metres, holes taken off. */
export const areaOf = (p: Paths): number => { let s = 0; for (const r of p) s += ringArea(r); return s / (S * S); };
export const ringM2 = (r: Path): number => ringArea(r) / (S * S);
export function boundsOf(p: Paths): Box { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const r of p) for (const q of r) { if (q.x < a) a = q.x; if (q.x > c) c = q.x; if (q.y < b) b = q.y; if (q.y > d) d = q.y; } return [a / S, b / S, c / S, d / S]; }
export const boxesMeet = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export interface Poly { outer: Path; holes: Path[] }
/** Each outer ring with the holes that lie in it. */
export function polysOf(paths: Paths, minM2 = 0.05): Poly[] {
  const out: (Poly & { a: number })[] = [], holes: Path[] = [];
  for (const r of paths) { if (r.length < 3) continue; const a = ringArea(r); if (a > minM2 * S * S) out.push({ outer: r, holes: [], a }); else if (a < 0) holes.push(r); }
  if (holes.length && out.length) {
    out.sort((p, q) => p.a - q.a);
    for (const h of holes) for (const p of out) if (pointInPolygon(h[0], p.outer) !== PointInPolygonResult.IsOutside) { p.holes.push(h); break; }
  }
  return out;
}
/** Triangles of a polygon: its corners in metres, and indices that run counter-clockwise seen from above. */
export function triangulate(p: Poly): { v: Float64Array; t: number[] } {
  let n = p.outer.length; for (const h of p.holes) n += h.length;
  const v = new Float64Array(n * 2), hi: number[] = []; let k = 0;
  for (const q of p.outer) { v[k++] = q.x / S; v[k++] = q.y / S; }
  for (const h of p.holes) { hi.push(k / 2); for (const q of h) { v[k++] = q.x / S; v[k++] = q.y / S; } }
  const t = earcut(v, hi, 2);
  for (let i = 0; i < t.length; i += 3) { const a = t[i] * 2, b = t[i + 1] * 2, c = t[i + 2] * 2; if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]) < 0) { const s = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = s; } }
  return { v, t };
}
/** Is a point (metres) inside a set of paths, by the non-zero rule? */
export function inside(p: Paths, x: number, y: number): boolean {
  let w = 0; const X = x * S, Y = y * S;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if (a.y <= Y) { if (b.y > Y && (b.x - a.x) * (Y - a.y) - (X - a.x) * (b.y - a.y) > 0) w++; } else if (b.y <= Y && (b.x - a.x) * (Y - a.y) - (X - a.x) * (b.y - a.y) < 0) w--;
  }
  return w !== 0;
}
/** Douglas and Peucker on a closed ring; the ring comes back as it was when too little would be left of it. */
export function simplifyRing(r: Path, tol: number): Path {
  const n = r.length; if (n < 5) return r; const e = tol * S, keep = new Uint8Array(n);
  // start from the two corners farthest apart along x, so the result does not depend on where the ring begins
  let a = 0, b = 0; for (let i = 1; i < n; i++) { if (r[i].x < r[a].x) a = i; if (r[i].x > r[b].x) b = i; } if (a === b) return r;
  keep[a] = keep[b] = 1;
  const run = (i0: number, i1: number) => {   // indices along the ring from i0 forward to i1, wrapping
    const st: [number, number][] = [[i0, i1]];
    while (st.length) {
      const [s, t] = st.pop()!, len = (t - s + n) % n; if (len < 2) continue;
      const ax = r[s].x, ay = r[s].y, dx = r[t].x - ax, dy = r[t].y - ay, L = Math.hypot(dx, dy) || 1; let best = -1, bd = e;
      for (let k = 1; k < len; k++) { const q = r[(s + k) % n], d = Math.abs((q.x - ax) * dy - (q.y - ay) * dx) / L; if (d > bd) { bd = d; best = (s + k) % n; } }
      if (best >= 0) { keep[best] = 1; st.push([s, best], [best, t]); }
    }
  };
  run(a, b); run(b, a);
  const out: Path = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(r[i]);
  return out.length >= 3 && Math.abs(ringArea(out)) > 0.5 * Math.abs(ringArea(r)) ? out : r;
}
export const simplify = (p: Paths, tol: number): Paths => p.map((r) => simplifyRing(r, tol));

/** The smallest rectangle about a ring, turned any way: its corners counter-clockwise from a long side, in metres; the long and short sides; its area. */
export function obb(r: Path): { c: [number, number][]; a: number; b: number; area: number } | null {
  const pts = r.map((q) => [q.x / S, q.y / S] as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1]); if (pts.length < 3) return null;
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), h: [number, number][] = [];
  for (const p of pts) { while (h.length >= 2 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }
  const lo = h.length + 1; for (let i = pts.length - 2; i >= 0; i--) { const p = pts[i]; while (h.length >= lo && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }
  h.pop(); if (h.length < 3) return null;
  let best: { c: [number, number][]; a: number; b: number; area: number } | null = null;
  for (let i = 0; i < h.length; i++) {
    const p = h[i], q = h[(i + 1) % h.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1e-6) continue; const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity; for (const v of h) { const s = (v[0] - p[0]) * ux + (v[1] - p[1]) * uy, t = -(v[0] - p[0]) * uy + (v[1] - p[1]) * ux; if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    const ar = (s1 - s0) * (t1 - t0); if (best && ar >= best.area) continue;
    const at = (s: number, t: number): [number, number] => [p[0] + ux * s - uy * t, p[1] + uy * s + ux * t]; let c = [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)], a = s1 - s0, b = t1 - t0;
    if (a < b) { c = [c[1], c[2], c[3], c[0]]; const k = a; a = b; b = k; }
    best = { c, a, b, area: ar };
  }
  return best;
}

// ---------------------------------------------------------------- lines
export function lineLength(c: Line): number { let s = 0; for (let i = 2; i < c.length; i += 2) s += Math.hypot(c[i] - c[i - 2], c[i + 1] - c[i - 1]); return s; }
/** Distances along a line at each of its points. */
export function chain(c: Line): Float64Array { const s = new Float64Array(c.length / 2); for (let i = 1; i < s.length; i++) s[i] = s[i - 1] + Math.hypot(c[2 * i] - c[2 * i - 2], c[2 * i + 1] - c[2 * i - 1]); return s; }
/** The point of a line at a distance along it. */
export function pointAt(c: Line, s: Float64Array, d: number): [number, number] {
  const n = s.length; if (d <= 0) return [c[0], c[1]]; if (d >= s[n - 1]) return [c[2 * n - 2], c[2 * n - 1]];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= d) lo = m; else hi = m; }
  const t = (d - s[lo]) / (s[hi] - s[lo] || 1); return [c[2 * lo] + (c[2 * hi] - c[2 * lo]) * t, c[2 * lo + 1] + (c[2 * hi + 1] - c[2 * lo + 1]) * t];
}
/** The stretch of a line between two distances along it. */
export function subLine(c: Line, s: Float64Array, a: number, b: number): Line {
  const out: number[] = [...pointAt(c, s, a)]; for (let i = 0; i < s.length; i++) if (s[i] > a + 1e-6 && s[i] < b - 1e-6) out.push(c[2 * i], c[2 * i + 1]); out.push(...pointAt(c, s, b)); return Float64Array.from(out);
}
/** The pieces of a line inside a box, each with how far along the line it starts. */
export function clipLine(c: Line, b: Box): { c: Line; s0: number }[] {
  const out: { c: Line; s0: number }[] = []; let cur: number[] | null = null, s0 = 0, s = 0;
  for (let i = 2; i < c.length; i += 2) {
    const x0 = c[i - 2], y0 = c[i - 1], dx = c[i] - x0, dy = c[i + 1] - y0, L = Math.hypot(dx, dy); let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, x0 - b[0]], [dx, b[2] - x0], [-dy, y0 - b[1]], [dy, b[3] - y0]] as const) {
      if (p === 0) { if (q < 0) { ok = false; break; } } else { const r = q / p; if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; } }
    }
    if (ok && t1 > t0) {
      if (!cur || t0 > 0) { if (cur && cur.length >= 4) out.push({ c: Float64Array.from(cur), s0 }); cur = [x0 + dx * t0, y0 + dy * t0]; s0 = s + L * t0; }
      cur.push(x0 + dx * t1, y0 + dy * t1);
      if (t1 < 1) { if (cur.length >= 4) out.push({ c: Float64Array.from(cur), s0 }); cur = null; }
    } else if (cur) { if (cur.length >= 4) out.push({ c: Float64Array.from(cur), s0 }); cur = null; }
    s += L;
  }
  if (cur && cur.length >= 4) out.push({ c: Float64Array.from(cur), s0 });
  return out.filter((p) => lineLength(p.c) > 0.1);
}
/** A line with points added so that none are farther apart than a step. */
export function densify(c: Line, step: number): Line {
  const out: number[] = [c[0], c[1]];
  for (let i = 2; i < c.length; i += 2) { const dx = c[i] - c[i - 2], dy = c[i + 1] - c[i - 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step)); for (let j = 1; j <= n; j++) out.push(c[i - 2] + (dx * j) / n, c[i - 1] + (dy * j) / n); }
  return Float64Array.from(out);
}
/** Douglas and Peucker on an open line. */
export function simplifyLine(c: Line, tol: number): Line {
  const n = c.length / 2; if (n < 3) return c; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st: [number, number][] = [[0, n - 1]];
  while (st.length) {
    const [s, t] = st.pop()!; if (t - s < 2) continue; const ax = c[2 * s], ay = c[2 * s + 1], dx = c[2 * t] - ax, dy = c[2 * t + 1] - ay, L = Math.hypot(dx, dy) || 1; let best = -1, bd = tol;
    for (let k = s + 1; k < t; k++) { const d = Math.abs((c[2 * k] - ax) * dy - (c[2 * k + 1] - ay) * dx) / L; if (d > bd) { bd = d; best = k; } }
    if (best >= 0) { keep[best] = 1; st.push([s, best], [best, t]); }
  }
  const out: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(c[2 * i], c[2 * i + 1]); return Float64Array.from(out);
}

// ---------------------------------------------------------------- rasters
/** A grid of w by h cells from (x0, n0), row 0 the southernmost; a cell is tested at its middle. */
export interface Grid { x0: number; n0: number; cell: number; w: number; h: number }
/** Write v into every cell whose middle lies inside the paths (non-zero rule). */
export function fill(mask: Uint8Array, g: Grid, p: Paths, v: number) {
  const rows: number[][] = [];
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j].x / S, ay = r[j].y / S, bx = r[i].x / S, by = r[i].y / S; if (ay === by) continue;
    const lo = Math.min(ay, by), hi = Math.max(ay, by), j0 = Math.max(0, Math.ceil((lo - g.n0) / g.cell - 0.5)), j1 = Math.min(g.h - 1, Math.ceil((hi - g.n0) / g.cell - 0.5) - 1), d = by > ay ? 1 : -1;
    for (let k = j0; k <= j1; k++) { const y = g.n0 + (k + 0.5) * g.cell; (rows[k] ??= []).push(ax + ((bx - ax) * (y - ay)) / (by - ay), d); }
  }
  for (const k in rows) {
    const c = rows[k], m = c.length / 2, o = Array.from({ length: m }, (_, i) => i).sort((a, b) => c[2 * a] - c[2 * b]); let wn = 0; const row = +k * g.w;
    for (let q = 0; q < m - 1; q++) {
      wn += c[2 * o[q] + 1]; if (!wn) continue;
      const i0 = Math.max(0, Math.ceil((c[2 * o[q]] - g.x0) / g.cell - 0.5)), i1 = Math.min(g.w - 1, Math.ceil((c[2 * o[q + 1]] - g.x0) / g.cell - 0.5) - 1);
      for (let i = i0; i <= i1; i++) mask[row + i] = v;
    }
  }
}
/** Write v into every cell within r metres of a line. */
export function stamp(mask: Uint8Array, g: Grid, c: Line, r: number, v: number) {
  for (let i = 2; i < c.length; i += 2) {
    const ax = c[i - 2], ay = c[i - 1], dx = c[i] - ax, dy = c[i + 1] - ay, L2 = dx * dx + dy * dy || 1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, c[i]) - r - g.x0) / g.cell)), i1 = Math.min(g.w - 1, Math.floor((Math.max(ax, c[i]) + r - g.x0) / g.cell)), j0 = Math.max(0, Math.floor((Math.min(ay, c[i + 1]) - r - g.n0) / g.cell)), j1 = Math.min(g.h - 1, Math.floor((Math.max(ay, c[i + 1]) + r - g.n0) / g.cell));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const px = g.x0 + (k + 0.5) * g.cell - ax, py = g.n0 + (j + 0.5) * g.cell - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / L2)); if (Math.hypot(px - dx * t, py - dy * t) <= r) mask[j * g.w + k] = v; }
  }
}
/** For every cell, the nearest cell where src is set: its index, and how far it is, in cells (8SSEDT, two sweeps). */
export function nearest(src: Uint8Array, w: number, h: number): { idx: Int32Array; dist: Float32Array } {
  const BIG = 1 << 14, dx = new Int16Array(w * h), dy = new Int16Array(w * h);
  for (let i = 0; i < w * h; i++) if (!src[i]) { dx[i] = BIG; dy[i] = BIG; }
  const cmp = (i: number, x: number, y: number, ox: number, oy: number) => {
    const X = x + ox, Y = y + oy; if (X < 0 || Y < 0 || X >= w || Y >= h) return; const j = Y * w + X, nx = dx[j] + ox, ny = dy[j] + oy;
    if (nx * nx + ny * ny < dx[i] * dx[i] + dy[i] * dy[i]) { dx[i] = nx; dy[i] = ny; }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) { const i = y * w + x; cmp(i, x, y, -1, 0); cmp(i, x, y, 0, -1); cmp(i, x, y, -1, -1); cmp(i, x, y, 1, -1); }
    for (let x = w - 1; x >= 0; x--) cmp(y * w + x, x, y, 1, 0);
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) { const i = y * w + x; cmp(i, x, y, 1, 0); cmp(i, x, y, 0, 1); cmp(i, x, y, -1, 1); cmp(i, x, y, 1, 1); }
    for (let x = 0; x < w; x++) cmp(y * w + x, x, y, -1, 0);
  }
  const idx = new Int32Array(w * h), dist = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (dx[i] >= BIG / 2) { idx[i] = -1; dist[i] = 1e9; } else { idx[i] = (y + dy[i]) * w + x + dx[i]; dist[i] = Math.hypot(dx[i], dy[i]); } }
  return { idx, dist };
}
/** A Gaussian blur of sigma cells, edges held. */
export function blur(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma <= 0) return a; const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float32Array(2 * r + 1); let ks = 0;
  for (let i = -r; i <= r; i++) ks += k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma)); for (let i = 0; i < k.length; i++) k[i] /= ks;
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += a[y * w + Math.min(w - 1, Math.max(0, x + i))] * k[i + r]; t[y * w + x] = s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += t[Math.min(h - 1, Math.max(0, y + i)) * w + x] * k[i + r]; o[y * w + x] = s; }
  return o;
}
/** The least value within r cells each way. */
export function minFilter(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = Infinity; for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) m = Math.min(m, a[y * w + i]); t[y * w + x] = m; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = Infinity; for (let i = Math.max(0, y - r); i <= Math.min(h - 1, y + r); i++) m = Math.min(m, t[i * w + x]); o[y * w + x] = m; }
  return o;
}
/** A small repeatable random source. */
export function rng(seed: number): () => number { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
