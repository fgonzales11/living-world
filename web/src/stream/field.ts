/**
 * What a place needs before its first tile: the ground's height over the whole frame, where its water lies and how high
 * that water stands, how far each piece of sea is from land, and its named areas. The bake makes these from a 10 m
 * elevation raster and a state's worth of OpenStreetMap; here they come from Mapterhorn's elevation tiles and a few of
 * Overture's low-zoom tiles, which is a second or two of work.
 */
import { CELL, type Frame, type Box, latToTy, lonToTx, tilesOf, toLat, toLon } from './frame.ts';
import { type Paths, type Grid, blur, fill, minFilter, nearest, unite, meet, rectOf, areaOf, polysOf, simplifyRing, inside, ringM2, S } from './poly.ts';
import type { Source } from './source.ts';

export interface Fields {
  /** the ground at each node of the height grid, metres; row 0 is the southernmost. A node under water is no riverbed: it stands where it must for the ground to come down to the waterline at the bank's height (levelShore) */
  hg: Float32Array;
  /** what stands over water stands no lower than this: the height of the bank there; over land, the ground itself */
  lo: Float32Array;
  /** how far each node of water is from land, metres; 0 on land */
  off: Float32Array;
  /** the level water stands at there */
  wl: Float32Array;
  /** 0 land, 1 inland water, 2 sea, at each node */
  wet: Uint8Array;
  /** 1 where a named town or neighbourhood covers the node */
  town: Uint8Array;
}
export interface Hood { n: string; x: number; y: number; a: number; r: [number, number][] }
export interface Place { n: string; k: string; x: number; y: number }
export type Decode = (url: string) => Promise<{ w: number; h: number; data: Uint8ClampedArray | Uint8Array } | null>;
export const ELEVATION = 'https://tiles.mapterhorn.com';

/** The ground's height at every node, from Terrarium tiles of 512 pixels. */
async function elevation(f: Frame, decode: Decode): Promise<{ raw: Float32Array; z: number; tiles: number }> {
  const mpp = (z: number) => (40075016.686 * Math.cos((f.lat0 * Math.PI) / 180)) / (512 * 2 ** z), box: Box = [f.x0 - CELL, f.n0 - CELL, f.x1 + CELL, f.n1 + CELL];
  let z = 13; while (z > 9 && (mpp(z) < 12 || tilesOf(f, box, z).length > 30)) z--;
  const T = tilesOf(f, box, z), X0 = Math.min(...T.map((t) => t[0])), Y0 = Math.min(...T.map((t) => t[1])), nx = Math.max(...T.map((t) => t[0])) - X0 + 1, ny = Math.max(...T.map((t) => t[1])) - Y0 + 1, W = nx * 512, M = new Float32Array(W * ny * 512);
  let k = 0; await Promise.all(Array.from({ length: 8 }, async () => {
    while (k < T.length) {
      const [x, y] = T[k++], im = await decode(`${ELEVATION}/${z}/${x}/${y}.webp`).catch(() => null); if (!im || im.w !== 512) continue;
      const d = im.data, ox = (x - X0) * 512, oy = (y - Y0) * 512; for (let r = 0; r < 512; r++) for (let c = 0; c < 512; c++) { const i = (r * 512 + c) * 4; M[(oy + r) * W + ox + c] = d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768; }
    }
  }));
  const raw = new Float32Array(f.gw * f.gh), H = ny * 512;
  for (let j = 0; j < f.gh; j++) {
    const py = latToTy(toLat(f, f.gn0 + j * CELL), z) * 512 - Y0 * 512 - 0.5, r0 = Math.min(H - 2, Math.max(0, Math.floor(py))), b = Math.min(1, Math.max(0, py - r0));
    for (let i = 0; i < f.gw; i++) {
      const pxx = lonToTx(toLon(f, f.gx0 + i * CELL), z) * 512 - X0 * 512 - 0.5, c0 = Math.min(W - 2, Math.max(0, Math.floor(pxx))), a = Math.min(1, Math.max(0, pxx - c0)), o = r0 * W + c0;
      raw[j * f.gw + i] = (M[o] * (1 - a) + M[o + 1] * a) * (1 - b) + (M[o + W] * (1 - a) + M[o + W + 1] * a) * b;
    }
  }
  return { raw, z, tiles: T.length };
}

export async function makeFields(f: Frame, src: Source, decode: Decode): Promise<{ fields: Fields; shore: ArrayBuffer; hoods: Hood[]; places: Place[]; note: Record<string, number> }> {
  const t0 = performance.now(), box: Box = [f.x0, f.n0, f.x1, f.n1];
  let zb = 11; while (zb > 7 && tilesOf(f, box, zb).length > 6) zb--;
  // the shore is wanted finer than the names are: the ground is brought level with it (levelShore)
  let zw = 12; while (zw > zb && tilesOf(f, box, zw).length > 20) zw--;
  const [el, low, div] = await Promise.all([
    elevation(f, decode),
    Promise.all(tilesOf(f, box, zw).map(([x, y]) => src.ground(x, y, zw))),
    Promise.all(tilesOf(f, box, Math.min(zb, 10)).map(([x, y]) => src.divisions(x, y, Math.min(zb, 10)))),
  ]);
  const t1 = performance.now(), n = f.gw * f.gh, node: Grid = { x0: f.gx0 - CELL / 2, n0: f.gn0 - CELL / 2, cell: CELL, w: f.gw, h: f.gh };
  // The engine's tiles and its height grid hold heights as 16-bit numbers of a sixteenth of a metre, which end at 2,048 m:
  // a place higher than that (Flagstaff, Mexico City, Bogotá) has its heights measured from a level of its own, a little
  // under its lowest ground, and not from the sea. Such a place has no sea in it; relief past the limit is cut level.
  let datum = 0;
  { let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { const v = el.raw[i]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi > TOP && lo > DATUM_UNDER) { datum = Math.floor(lo - DATUM_UNDER); for (let i = 0; i < n; i++) el.raw[i] -= datum; } }
  // water, at the nodes: inland first, so that the sea wins where both are drawn
  const wet = new Uint8Array(n);
  for (const t of low) for (const w of t.water) if (!w.sea && (!w.whole || areaOf(w.p) > 200)) fill(wet, node, w.p, 1);
  for (const t of low) for (const w of t.water) if (w.sea) fill(wet, node, w.p, 2);
  // the level of the water: the least the survey holds nearby, since a surveyed lake is level and a river falls evenly
  const wl = blur(minFilter(el.raw, f.gw, f.gh, 2), f.gw, f.gh, 1.5); for (let i = 0; i < n; i++) wl[i] -= 0.3;
  // Which water is the sea's. A tidal river or a harbour is drawn as a river in the map but stands at the sea's level and
  // is the sea's to draw; judged cell by cell from the survey it comes out a patchwork, so each joined body of water is
  // judged as one: the sea reaches up it from the ocean as far as the water stays low, and a body with no ocean in the
  // frame is the sea's where most of it lies at sea level. A pond beside the harbour stays a pond.
  {
    const lab = new Int32Array(n).fill(-1), W = f.gw, st = new Int32Array(n); let nl = 0;
    for (let s0 = 0; s0 < n; s0++) {
      if (!wet[s0] || lab[s0] >= 0) continue; let top = 0, ocean = false, low = 0, size = 0; st[top++] = s0; lab[s0] = nl; const cells: number[] = [];
      while (top) {
        const i = st[--top], x = i % W; cells.push(i); size++; if (wet[i] === 2) ocean = true; if (wl[i] < SEA_LEVEL) low++;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && wet[j] && lab[j] < 0) { lab[j] = nl; st[top++] = j; }
      }
      nl++;
      if (ocean) {   // flood from the ocean through low water
        top = 0; for (const i of cells) if (wet[i] === 2) st[top++] = i;
        while (top) { const i = st[--top], x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && wet[j] === 1 && wl[j] < TIDAL) { wet[j] = 2; st[top++] = j; } }
      } else if (low > size * 0.5) for (const i of cells) if (wl[i] < TIDAL) wet[i] = 2;
    }
  }
  // the ground: along the water it comes down to a bank of an even height
  const { hg, lo, off } = levelShore(f, low, el.raw, wet, wl); for (const a of [hg, lo]) for (let i = 0; i < n; i++) a[i] = Math.round(Math.min(Math.max(a[i], wet[i] && a === hg ? DEEP : 1.15), TOP) * 16) / 16;

  // how far each cell of sea is from land, for the sea's colour
  const cg: Grid = { x0: f.gx0, n0: f.gn0, cell: CELL, w: f.gw - 1, h: f.gh - 1 }, sm = new Uint8Array(cg.w * cg.h), notSea = new Uint8Array(cg.w * cg.h);
  for (let j = 0; j < cg.h; j++) for (let i = 0; i < cg.w; i++) { const o = j * f.gw + i; if ((wet[o] === 2 ? 1 : 0) + (wet[o + 1] === 2 ? 1 : 0) + (wet[o + f.gw] === 2 ? 1 : 0) + (wet[o + f.gw + 1] === 2 ? 1 : 0) >= 1) sm[j * cg.w + i] = 1; }   // a cell any corner of which is sea: the land hides what is under it, and a shore drawn too far out would widen the surf
  let anySea = false; for (let i = 0; i < sm.length; i++) { notSea[i] = sm[i] ? 0 : 1; if (sm[i]) anySea = true; }
  const shore = new ArrayBuffer(24 + cg.w * cg.h); new Float32Array(shore, 0, 6).set([f.gx0, -(f.gn0 + cg.h * CELL), cg.w * CELL, cg.h * CELL, cg.w, cg.h]);
  if (anySea) { const { dist } = nearest(notSea, cg.w, cg.h); for (let i = 0; i < dist.length; i++) dist[i] = sm[i] ? Math.min(dist[i], 1e4) * CELL : 0; const d = blur(dist, cg.w, cg.h, 25 / CELL), out = new Uint8Array(shore, 24); for (let r = 0; r < cg.h; r++) for (let c = 0; c < cg.w; c++) out[r * cg.w + c] = Math.min(255, Math.max(0, (d[(cg.h - 1 - r) * cg.w + c] / 1800) * 255)); }

  // named areas: the towns and neighbourhoods Overture holds, each put together from its pieces, cut to the frame, the larger first
  const byId = new Map<string, { name: string; p: Paths }>(), frame = [rectOf(box)];
  for (const d of div) for (const a of d.area) { const e = byId.get(a.id); if (e) e.p.push(...a.p); else byId.set(a.id, { name: a.name, p: [...a.p] }); }
  const hoods: Hood[] = [], town = new Uint8Array(n), seen = new Set<string>();
  const cand = [...byId.values()].map((e) => { const p = meet(unite(e.p), frame); return { name: e.name, p, a: areaOf(p) }; }).sort((a, b) => b.a - a.a);
  for (const c of cand) {
    if (seen.has(c.name)) continue; const parts = polysOf(c.p).filter((q) => ringM2(q.outer) > 2e4); if (parts.reduce((s, q) => s + ringM2(q.outer), 0) < 5e5) continue; seen.add(c.name);
    fill(town, node, c.p, 1);
    const big = parts.reduce((a, b) => (ringM2(b.outer) > ringM2(a.outer) ? b : a)), r = simplifyRing(big.outer, 12); let cx = 0, cy = 0; for (const q of r) { cx += q.x; cy += q.y; } cx /= r.length * S; cy /= r.length * S;
    if (!inside([big.outer], cx, cy)) { cx = (r[0].x + r[r.length >> 1].x) / 2 / S; cy = (r[0].y + r[r.length >> 1].y) / 2 / S; }
    hoods.push({ n: c.name, x: Math.round(cx), y: Math.round(cy), a: Math.round(c.a), r: [...r, r[0]].map((q) => [Math.round(q.x / S), Math.round(q.y / S)]) });
  }
  if (!hoods.length) { const R = 2500, r: [number, number][] = []; for (let k = 0; k <= 48; k++) r.push([Math.round(R * Math.cos((k / 48) * 2 * Math.PI)), Math.round(R * Math.sin((k / 48) * 2 * Math.PI))]); hoods.push({ n: '', x: 0, y: 0, a: Math.round(Math.PI * R * R), r }); for (let j = 0; j < f.gh; j++) for (let i = 0; i < f.gw; i++) if (Math.hypot(f.gx0 + i * CELL, f.gn0 + j * CELL) < R) town[j * f.gw + i] = 1; }
  const places: Place[] = []; for (const d of div) for (const p of d.place) if (p.x > f.x0 && p.x < f.x1 && p.n > f.n0 && p.n < f.n1) places.push({ n: p.name, k: p.k, x: Math.round(p.x), y: Math.round(p.n) });
  return { fields: { hg, lo, off, wl, wet, town }, shore, hoods, places, note: { fetchMs: Math.round(t1 - t0), fieldMs: Math.round(performance.now() - t1), elevationZoom: el.z, elevationTiles: el.tiles, lowZoom: zw, hoods: hoods.length, datum } };
}
/** How far under the water a node of the height grid may be set. */
const DEEP = -60;
/** A bank's height over the water it holds, least and most: the sea's, and a river's or a lake's. */
const BANK = { sea: [1.25, 2.4], inland: [0.45, 1.6] } as const;
/**
 * The ground beside the water. The survey's grid is 31 m wide and the shore runs through its cells anywhere, so heights read from it
 * along the shore rise and fall with where the grid happens to lie: a coast comes out as a wall of uneven height. Here the shore itself
 * is walked, a point every 8 m, and the four nodes about each point are moved until the ground read there is the bank's height, which
 * changes only slowly along the shore. The nodes under water, which are never seen, do nearly all of the moving; the land keeps its survey.
 */
export function levelShore(f: Frame, tiles: { box: Box; water: { p: Paths; whole: boolean; sea: boolean }[] }[], raw: Float32Array, wet: Uint8Array, wl: Float32Array): { hg: Float32Array; lo: Float32Array; off: Float32Array } {
  const W = f.gw, H = f.gh, n = W * H, dry = new Uint8Array(n); let nd = 0; for (let i = 0; i < n; i++) nd += dry[i] = wet[i] ? 0 : 1;
  const hg = Float32Array.from(raw), off = new Float32Array(n); if (nd === n || !nd) { const h = blur(hg, W, H, 0.45); return { hg: h, lo: h.slice(), off: nd ? off : off.fill(1e4) }; }
  const land = nearest(dry, W, H), water = nearest(wet, W, H); for (let i = 0; i < n; i++) { off[i] = wet[i] ? land.dist[i] * CELL : 0; hg[i] = raw[land.idx[i]]; }
  const g = blur(hg, W, H, 0.45);
  // the bank: what the survey has beside the water, within limits, evened out along the shore
  const sum = new Float32Array(n), cnt = new Float32Array(n), base = new Float32Array(n), sea = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const j = water.idx[i]; sea[i] = wet[j] === 2 ? 1 : 0; base[i] = sea[i] ? 0 : Math.max(wl[j], 0.75);
    if (dry[i] && water.dist[i] < 1.5) { const [a, b] = sea[i] ? BANK.sea : BANK.inland; sum[i] = Math.min(b, Math.max(a, raw[i] - base[i])); cnt[i] = 1; }
  }
  const sb = blur(sum, W, H, 3), cb = blur(cnt, W, H, 3), bank = new Float32Array(n);
  for (let i = 0; i < n; i++) bank[i] = base[i] + (cb[i] > 1e-4 ? sb[i] / cb[i] : (sea[i] ? BANK.sea : BANK.inland)[0]);
  for (let i = 0; i < n; i++) if (wet[i]) g[i] = bank[i];
  const lo = new Float32Array(n); for (let i = 0; i < n; i++) lo[i] = wet[i] ? bank[i] : Math.min(bank[i], g[i]);
  // the shore: the outline of all the water of a tile as one, without what lies past the tile's own edge
  const P: number[] = [];
  for (const t of tiles) for (const r of unite(t.water.filter((w) => w.sea || !w.whole || areaOf(w.p) > 200).flatMap((w) => w.p))) {
    if (Math.abs(ringM2(r)) < 200) continue;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = r[j].x / S, ay = r[j].y / S, dx = r[i].x / S - ax, dy = r[i].y / S - ay, m = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));
      for (let k = 0; k < m; k++) { const x = ax + (dx * k) / m, y = ay + (dy * k) / m; if (x > t.box[0] && x < t.box[2] && y > t.box[1] && y < t.box[3] && x > f.gx0 && y > f.gn0 && x < f.x1 && y < f.n1) { const u = (x - f.gx0) / CELL, v = (y - f.gn0) / CELL; if (water.dist[Math.round(v) * W + Math.round(u)] < 2) P.push(u, v); } }   // a pond too small for the grid has no level of its own there
    }
  }
  const N = P.length / 2, at = new Int32Array(N), w = new Float32Array(N * 4), want = new Float32Array(N), o = [0, 1, W, W + 1];
  for (let k = 0; k < N; k++) {
    const i = Math.min(W - 2, P[2 * k] | 0), j = Math.min(H - 2, P[2 * k + 1] | 0), a = P[2 * k] - i, b = P[2 * k + 1] - j, q = j * W + i; at[k] = q;
    w[4 * k] = (1 - a) * (1 - b); w[4 * k + 1] = a * (1 - b); w[4 * k + 2] = (1 - a) * b; w[4 * k + 3] = a * b; for (let c = 0; c < 4; c++) want[k] += w[4 * k + c] * bank[q + o[c]];
  }
  for (let round = 0; round < 60; round++) for (let s = 0; s < N; s++) {
    const k = round & 1 ? N - 1 - s : s, q = at[k]; let h = 0, m = 0; for (let c = 0; c < 4; c++) { const v = w[4 * k + c]; h += v * g[q + o[c]]; m += v * v * (dry[q + o[c]] ? 0.06 : 1); }
    const e = (0.8 * (want[k] - h)) / (m + 0.01); for (let c = 0; c < 4; c++) { const i = q + o[c]; g[i] = Math.max(DEEP, g[i] + e * w[4 * k + c] * (dry[i] ? 0.06 : 1)); }
  }
  return { hg: g, lo, off };
}
/** The highest ground the engine's 16-bit heights can hold, with room above it for what stands on the ground, and how far under a high place's lowest ground its heights are measured from. */
const TOP = 1900, DATUM_UNDER = 40;
/** Water whose level is under this stands at the sea's level and is drawn by the sea. */
export const SEA_LEVEL = 0.9;
/** How high the sea is followed up a river that joins it. */
export const TIDAL = 2.5;

/** Bilinear reads of the fields. */
export class Ground {
  constructor(public f: Frame, public F: Fields) {}
  private at(G: Float32Array, x: number, n: number): number {
    const f = this.f, fx = Math.min(Math.max((x - f.gx0) / CELL, 0), f.gw - 1.001), fn = Math.min(Math.max((n - f.gn0) / CELL, 0), f.gh - 1.001), i = fx | 0, j = fn | 0, a = fx - i, b = fn - j, o = j * f.gw + i;
    return (G[o] * (1 - a) + G[o + 1] * a) * (1 - b) + (G[o + f.gw] * (1 - a) + G[o + f.gw + 1] * a) * b;
  }
  height = (x: number, n: number) => Math.max(this.at(this.F.hg, x, n), this.at(this.F.lo, x, n));
  /** Metres from land, over water. */
  offshore = (x: number, n: number) => this.at(this.F.off, x, n);
  level = (x: number, n: number) => Math.max(this.at(this.F.wl, x, n), 0.75);
  rawLevel = (x: number, n: number) => this.at(this.F.wl, x, n);
  private cell(M: Uint8Array, x: number, n: number): number { const f = this.f, i = Math.min(f.gw - 1, Math.max(0, Math.round((x - f.gx0) / CELL))), j = Math.min(f.gh - 1, Math.max(0, Math.round((n - f.gn0) / CELL))); return M[j * f.gw + i]; }
  wet = (x: number, n: number) => this.cell(this.F.wet, x, n);
  town = (x: number, n: number) => this.cell(this.F.town, x, n) === 1;
}
