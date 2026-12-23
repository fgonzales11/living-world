/**
 * Meshes in the engine's own form: SNORM16 x 4 positions and UNORM8 x 4 attributes, as cities/tampa/bake/bake.py writes them.
 * drape, skirt and ribbon are that file's functions of the same names.
 */
import { Q, type Box } from './frame.ts';
import { type Line, type Paths, type Grid, S, fill, meet, polysOf, rectOf, triangulate } from './poly.ts';

export const MAT: Record<string, number> = Object.fromEntries(['land', 'park', 'wood', 'grass', 'pitch', 'cemetery', 'golf', 'beach', 'wetland', 'rock', 'residential', 'commercial', 'industrial', 'campus', 'railyard', 'construction', 'parking', 'plaza', 'aerodrome', 'apron', 'pier', 'seawall', 'track', 'playground', 'scrub', 'reserve', 'pool', 'sidewalk', 'footpath', 'service', 'street', 'avenue', 'highway', 'runway', 'taxiway', 'rail', 'breakwater', 'water', 'deckside', 'busway', 'concourse', 'steel', 'vermilion', 'amber', 'skyblue', 'palegreen', 'offwhite', 'granite', 'darksteel'].map((k, i) => [k, i]));
export const STYLES = ['wood', 'brick', 'brownstone', 'stone', 'concrete', 'glass', 'industrial', 'civic', 'structure', 'modern'];
export type Sections = Record<string, Int16Array | Uint8Array | Uint16Array | Uint32Array>;
const c16 = (v: number) => (v > 32767 ? 32767 : v < -32767 ? -32767 : v);

/** A mesh of the ground: x, n, z and a fourth number (the distance along a road) for each corner, then four bytes. */
export class Mesh {
  v: number[] = []; a: number[] = []; i: number[] = []; n = 0;
  /** Add corners (x, n, z, w each), their attributes (four each) and triangles that count from this call's first corner. */
  add(v: number[], a: number[], i: number[]) { for (const x of v) this.v.push(x); for (const x of a) this.a.push(x); for (const x of i) this.i.push(x + this.n); this.n += v.length / 4; }
  secs(pre: string, ox: number, on: number): Sections {
    if (!this.n) return {}; const n = this.n, p = new Int16Array(n * 4), v = this.v;
    for (let k = 0; k < n; k++) { p[4 * k] = c16(Math.round((v[4 * k] - ox) * Q)); p[4 * k + 1] = c16(Math.round(v[4 * k + 2] * Q)); p[4 * k + 2] = c16(Math.round(-(v[4 * k + 1] - on) * Q)); p[4 * k + 3] = c16(Math.trunc(v[4 * k + 3])); }
    return { [pre + 'p']: p, [pre + 'a']: Uint8Array.from(this.a), [pre + 'i']: n < 65536 ? Uint16Array.from(this.i) : Uint32Array.from(this.i) };
  }
}
/** A mesh of buildings: the fourth number is the height above the building's foot, and the bytes are its style, a random shade, its height and a tint. */
export class BMesh {
  p: number[] = []; a: number[] = []; i: number[] = []; n = 0;
  constructor(private ox: number, private on: number) {}
  /** v holds x, n, z for each corner. */
  add(v: number[], base: number, sty: number, rnd: number, idx: number[], top: number, tint = 0) {
    const h = Math.min(255, Math.round(top - base)), r = Math.floor(rnd * 255);
    for (let k = 0; k < v.length; k += 3) { this.p.push(c16(Math.round((v[k] - this.ox) * Q)), c16(Math.round(v[k + 2] * Q)), c16(Math.round(-(v[k + 1] - this.on) * Q)), c16(Math.round((v[k + 2] - base) * 8))); this.a.push(sty, r, h, tint); }
    for (const x of idx) this.i.push(x + this.n); this.n += v.length / 3;
  }
  secs(): Sections { return this.n ? { p: Int16Array.from(this.p), a: Uint8Array.from(this.a), i: this.n < 65536 ? Uint16Array.from(this.i) : Uint32Array.from(this.i) } : {}; }
}

export type HF = (x: number, n: number) => number;
/** Lay a shape on the ground: cut along the k by k cells of a tile, so that it bends where the ground does. */
export function drape(mesh: Mesh, P: Paths, x0: number, n0: number, size: number, k: number, mat: number, hf: HF, rnd = 0) {
  if (!P.length) return; const s = size / k, edge = new Uint8Array(k * k), g: Grid = { x0, n0, cell: s, w: k, h: k };
  // the cells an outline passes through: each edge is cut where it crosses a line of the grid, and the cell under the middle of each
  // piece is marked; a piece that runs along a line of the grid marks the cells on both sides of it
  let j0 = k, j1 = -1;
  const mark = (u: number, v: number) => {
    const iu = Math.floor(u), jv = Math.floor(v), fu = u - iu, fv = v - jv, E = 1e-4;
    for (let j = fv < E ? jv - 1 : jv; j <= (fv > 1 - E ? jv + 1 : jv); j++) for (let i = fu < E ? iu - 1 : iu; i <= (fu > 1 - E ? iu + 1 : iu); i++) if (i >= 0 && j >= 0 && i < k && j < k) { edge[j * k + i] = 1; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  };
  for (const r of P) for (let a = r.length - 1, b = 0; b < r.length; a = b++) {
    const u0 = (r[a].x / S - x0) / s, v0 = (r[a].y / S - n0) / s, du = (r[b].x / S - x0) / s - u0, dv = (r[b].y / S - n0) / s - v0, ts = [0, 1];
    if (du) for (let q = Math.ceil(Math.min(u0, u0 + du)); q <= Math.floor(Math.max(u0, u0 + du)); q++) ts.push((q - u0) / du);
    if (dv) for (let q = Math.ceil(Math.min(v0, v0 + dv)); q <= Math.floor(Math.max(v0, v0 + dv)); q++) ts.push((q - v0) / dv);
    ts.sort((p, q) => p - q);
    for (let q = 1; q < ts.length; q++) { const t = (ts[q - 1] + ts[q]) / 2; mark(u0 + du * t, v0 + dv * t); }
  }
  const full = new Uint8Array(k * k); fill(full, g, P, 1);
  // the cells that lie whole inside: one grid of them, each corner written once and shared by the cells around it
  const at = new Int32Array((k + 1) * (k + 1)).fill(-1), v: number[] = [], a: number[] = [], idx: number[] = [];
  const corner = (i: number, j: number) => { const q = j * (k + 1) + i; if (at[q] < 0) { at[q] = v.length / 4; const x = x0 + i * s, n = n0 + j * s; v.push(x, n, hf(x, n), 0); a.push(mat, 128, 0, rnd); } return at[q]; };
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) if (full[j * k + i] && !edge[j * k + i]) { const c0 = corner(i + 1, j), c1 = corner(i + 1, j + 1), c2 = corner(i, j + 1), c3 = corner(i, j); idx.push(c0, c1, c2, c0, c2, c3); }
  if (idx.length) mesh.add(v, a, idx);
  // the cells an outline crosses: the shape is cut to each, a row of cells at a time
  for (let j = Math.max(0, j0 - 1); j <= Math.min(k - 1, j1 + 1); j++) {
    let any = false; for (let i = 0; i < k; i++) if (edge[j * k + i]) { any = true; break; } if (!any) continue;
    const row = meet(P, [rectOf([x0, n0 + j * s, x0 + size, n0 + (j + 1) * s])]); if (!row.length) continue;
    for (let i = 0; i < k; i++) {
      if (!edge[j * k + i]) continue;
      for (const poly of polysOf(meet(row, [rectOf([x0 + i * s, n0 + j * s, x0 + (i + 1) * s, n0 + (j + 1) * s])]))) {
        const { v: c, t } = triangulate(poly); if (!t.length) continue; const V: number[] = [], A: number[] = [];
        for (let q = 0; q < c.length; q += 2) { V.push(c[q], c[q + 1], hf(c[q], c[q + 1]), 0); A.push(mat, 128, 0, rnd); }
        mesh.add(V, A, t);
      }
    }
  }
}
/** A wall down from every edge of a shape that is not the tile's own edge: the bank of the land, the side of a pier. */
export function skirt(mesh: Mesh, P: Paths, b: Box, hf: HF, depth: number, mat: number) {
  const e = 0.02;
  for (const r of P) {
    const V: number[] = [], A: number[] = [], I: number[] = []; let o = 0;
    for (let i = 0; i < r.length; i++) {
      const ax = r[i].x / S, ay = r[i].y / S, q = r[(i + 1) % r.length], bx = q.x / S, by = q.y / S, mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (Math.abs(mx - b[0]) < e || Math.abs(mx - b[2]) < e || Math.abs(my - b[1]) < e || Math.abs(my - b[3]) < e) continue;
      const za = hf(ax, ay), zb = hf(bx, by); V.push(ax, ay, za, 0, bx, by, zb, 0, ax, ay, za - depth, 0, bx, by, zb - depth, 0); for (let k = 0; k < 4; k++) A.push(mat, 128, 0, 0); I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); o += 4;
    }
    if (o) mesh.add(V, A, I);
  }
}
/** A road, a rail or a deck: a strip w metres wide along a line, at the heights z, with round ends and, for a deck, sides. */
export function ribbon(mesh: Mesh, c0: Line, w: number, mat: number, z0: ArrayLike<number>, info = 0, cap = true, along0 = 0, skirtD = 0, skmat: number | null = null) {
  const X: number[] = [c0[0]], Y: number[] = [c0[1]], Z: number[] = [z0[0]];
  for (let i = 1; i < c0.length / 2; i++) if (Math.hypot(c0[2 * i] - X[X.length - 1], c0[2 * i + 1] - Y[Y.length - 1]) > 0.02) { X.push(c0[2 * i]); Y.push(c0[2 * i + 1]); Z.push(z0[i]); }
  const N = X.length; if (N < 2) return;
  const ux: number[] = [], uy: number[] = [], sd: number[] = [along0];
  for (let i = 0; i < N - 1; i++) { const dx = X[i + 1] - X[i], dy = Y[i + 1] - Y[i], L = Math.hypot(dx, dy); ux.push(dx / L); uy.push(dy / L); sd.push(sd[i] + L); }
  let sv = sd.map((s) => (((s % 8000) + 8000) % 8000) * 4); if (sd[N - 1] - sd[0] < 8000 && sv[N - 1] < sv[0]) sv = sd.map((s) => s * 4 - Math.floor(sd[0] / 8000) * 32000);
  const hw = w / 2, w8 = Math.min(255, Math.round(w * 4)), lx: number[] = [], ly: number[] = [], rx: number[] = [], ry: number[] = [], V: number[] = [], A: number[] = [], I: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N - 2, i), ax = -uy[a], ay = ux[a], bx = -uy[b], by = ux[b]; let mx = ax + bx, my = ay + by; const ml = Math.hypot(mx, my);
    if (ml < 0.3) { mx = bx; my = by; } else { mx /= ml; my /= ml; }
    const kk = Math.min(1.8, Math.max(1, 1 / Math.max(mx * bx + my * by, 0.5))) * hw;
    lx.push(X[i] + mx * kk); ly.push(Y[i] + my * kk); rx.push(X[i] - mx * kk); ry.push(Y[i] - my * kk);
    V.push(lx[i], ly[i], Z[i], sv[i], rx[i], ry[i], Z[i], sv[i]); A.push(mat, 0, w8, info, mat, 255, w8, info);
    if (i < N - 1) { const o = 2 * i; I.push(o + 1, o + 3, o, o, o + 3, o + 2); }
  }
  mesh.add(V, A, I);
  if (cap) for (const [e, sg] of [[0, -1], [N - 1, 1]] as const) {
    const q = e === 0 ? 0 : N - 2, dx = ux[q] * sg, dy = uy[q] * sg, nx = -dy, ny = dx, cv: number[] = [], ca: number[] = [];
    for (let t = 0; t < 5; t++) { const th = (t / 4) * Math.PI, co = Math.cos(th), si = Math.sin(th); cv.push(X[e] + hw * (-co * nx + si * dx), Y[e] + hw * (-co * ny + si * dy), Z[e], sv[e]); ca.push(mat, Math.min(255, Math.max(0, 127.5 - 127.5 * co)), w8, info); }
    mesh.add(cv, ca, [0, 1, 2, 0, 2, 3, 0, 3, 4]);
  }
  if (skirtD) {
    const sm = skmat ?? MAT.deckside, up = skmat != null ? 0.75 : 0;
    for (const [sx, sy, sg] of [[lx, ly, 1], [rx, ry, -1]] as const) {
      const sV: number[] = [], sA: number[] = [], sI: number[] = [];
      for (let i = 0; i < N; i++) { sV.push(sx[i], sy[i], Z[i] + up, 0, sx[i], sy[i], Z[i] - skirtD, 0); sA.push(sm, 128, 0, 0, sm, 128, 0, 0); if (i < N - 1) { const j = 2 * i; if (sg > 0) sI.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); else sI.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); } }
      mesh.add(sV, sA, sI);
    }
    const uV: number[] = [], uA: number[] = [], uI: number[] = [];
    for (let i = 0; i < N; i++) { uV.push(lx[i], ly[i], Z[i] - skirtD, 0, rx[i], ry[i], Z[i] - skirtD, 0); uA.push(MAT.deckside, 128, 0, 0, MAT.deckside, 128, 0, 0); if (i < N - 1) { const j = 2 * i; uI.push(j, j + 3, j + 1, j, j + 2, j + 3); } }
    mesh.add(uV, uA, uI);
  }
}
