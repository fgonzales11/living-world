/**
 * How high a bridge stands. The map says where a bridge is and which level it is on, but not how high; that is worked out here.
 *
 * A bridge is drawn in the map in many pieces: a new one at every junction, name and speed limit. So the pieces are first joined
 * into one net, and the net is given its heights as a whole:
 *
 *   ends       where a deck meets a road on the ground it lies at the ground's height, or a little over it when a road or
 *              the water just beyond leaves too little room to climb; that road then has a ramp up to it
 *   clearance  over water the more the farther it is from land, as ships need it; over a road or a railway enough to pass under; a level more for each
 *              level the map gives
 *   between    a deck is a line drawn tight over all of those, and then eased, so it neither follows the ground under it nor sags
 *
 * Everything here looks no farther than REACH along a net, so that two tiles which both hold a part of a long bridge agree on it.
 */
import type { Box } from './frame.ts';
import { type Line, chain, densify } from './poly.ts';

/** A road or a rail as this needs it. cutA and cutB: does the line go on past that end, in a tile that was not read? */
export interface Way { c: Line; len: number; cls: number; rail: string; br: boolean; /** over water, but no bridge to the map: a way along a pier or a quay, which lies low */ quay?: boolean; /** a bridge somewhere along it, but a part of it was not read and so not where */ vague?: boolean; lv: number; w: number; cutA: boolean; cutB: boolean }
export interface Land { height(x: number, n: number): number; level(x: number, n: number): number; wet(x: number, n: number): number; offshore(x: number, n: number): number }
/** A line with a height at each point, and how far along its way each lies. */
export interface Deck { p: Line; s: Float64Array; z: Float64Array }
export interface Ramp { way: Way; d: Deck; /** the most it stands over the ground */ rise: number }

/** How far a bridge is followed over water, and over land, where its heights are settled nearer by. */
export const REACH = 2500, REACH_LAND = 1200;
const STEP = 10, SPOT = 0.75, RISE = 3, RAMP = 0.05;
/** Room over a road, over a railway and between two levels, deck included. */
const OVER_ROAD = 5.6, OVER_RAIL = 6.8, STOREY = 6;
/** The steepest a deck climbs from its ends. */
const grade = (w: Way) => (w.rail ? 0.03 : w.cls <= 2 ? 0.05 : w.cls <= 6 ? 0.065 : 0.1);
/** Room over water, by how far from land: 6 m on the Seine, 10 m on the Thames, 50 m in the middle of a strait; a causeway miles from land runs low. */
export function clearance(off: number, w: Way): number {
  const h = Math.min(50, 2.2 + off * 0.065), far = Math.min(1, Math.max(0, (off - 1800) / 1500)), v = h + (Math.min(h, 12) - h) * far;
  return w.cls >= 5 && !w.rail && off < 60 ? Math.min(v, 5) : v;
}

/** Points of the plane that count as one when they lie within SPOT of each other. */
class Spots {
  private m = new Map<number, number[]>(); x: number[] = []; y: number[] = [];
  private key(i: number, j: number) { return (i + 1e6) * 4194304 + (j + 1e6); }
  find(x: number, y: number): number { const i0 = Math.floor((x - SPOT) / 4), i1 = Math.floor((x + SPOT) / 4), j0 = Math.floor((y - SPOT) / 4), j1 = Math.floor((y + SPOT) / 4); for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const l = this.m.get(this.key(a, b)); if (l) for (const k of l) if (Math.abs(this.x[k] - x) < SPOT && Math.abs(this.y[k] - y) < SPOT) return k; } return -1; }
  add(x: number, y: number): number { const k = this.x.length; this.x.push(x); this.y.push(y); const q = this.key(Math.floor(x / 4), Math.floor(y / 4)), l = this.m.get(q); if (l) l.push(k); else this.m.set(q, [k]); return k; }
  at(x: number, y: number): number { const k = this.find(x, y); return k < 0 ? this.add(x, y) : k; }
}
/** Spread values along a net, the best first: each neighbour takes what is offered to it, changed by the way there, when that is better. */
function spread(v: Float64Array, link: number[][], step: number[][], sign: 1 | -1, k: Float64Array, stop = Infinity) {
  // sign 1 keeps the least (a height that may be climbed to), -1 the greatest (a height that must be reached)
  const heap: [number, number][] = [], less = (a: number, b: number) => heap[a][0] < heap[b][0], swap = (a: number, b: number) => { const t = heap[a]; heap[a] = heap[b]; heap[b] = t; };
  const push = (c: number, i: number) => { let q = heap.push([c, i]) - 1; while (q && less(q, (q - 1) >> 1)) { swap(q, (q - 1) >> 1); q = (q - 1) >> 1; } };
  const pop = () => { const t = heap[0], e = heap.pop()!; if (heap.length) { heap[0] = e; let q = 0; for (;;) { let c = 2 * q + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(c + 1, c)) c++; if (!less(c, q)) break; swap(c, q); q = c; } } return t; };
  for (let i = 0; i < v.length; i++) if (Number.isFinite(v[i])) push(sign * v[i], i);
  while (heap.length) { const [c, i] = pop(); if (c > sign * v[i] + 1e-9) continue; for (let q = 0; q < link[i].length; q++) { const j = link[i][q], t = c + step[i][q] * Math.min(k[i], k[j]); if (t < stop && t < sign * v[j] - 1e-9) { v[j] = sign * t; push(t, j); } } }
}

/** The short pieces of lines by the 40 m squares they pass, to ask which lie under a deck. */
class Under {
  private m = new Map<string, number[]>(); private g: number[] = [];
  constructor(ways: Way[]) {
    for (const w of ways) { if (w.br || (w.cls > 6 && !w.rail)) continue; const c = densify(w.c, 40); for (let i = 2; i < c.length; i += 2) { const k = this.g.length; this.g.push(c[i - 2], c[i - 1], c[i], c[i + 1], w.rail ? OVER_RAIL : OVER_ROAD, w.w / 2); for (let a = Math.floor(Math.min(c[i - 2], c[i]) / 40); a <= Math.floor(Math.max(c[i - 2], c[i]) / 40); a++) for (let b = Math.floor(Math.min(c[i - 1], c[i + 1]) / 40); b <= Math.floor(Math.max(c[i - 1], c[i + 1]) / 40); b++) { const q = a + '_' + b, l = this.m.get(q); if (l) l.push(k); else this.m.set(q, [k]); } } }
  }
  /** The room a deck needs where its piece a-b crosses one of them, or 0. */
  crossed(ax: number, ay: number, bx: number, by: number): number {
    let r = 0; const seen = new Set<string>(); for (const [x, y] of [[ax, ay], [bx, by]]) seen.add(Math.floor(x / 40) + '_' + Math.floor(y / 40));
    for (const q of seen) for (const k of this.m.get(q) ?? []) {
      const [cx, cy, dx, dy, room] = this.g.slice(k, k + 5), ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy, D = ux * vy - uy * vx; if (Math.abs(D) < 0.2 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) continue;
      const t = ((cx - ax) * vy - (cy - ay) * vx) / D, u = ((cx - ax) * uy - (cy - ay) * ux) / D; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) r = Math.max(r, room);
    }
    return r;
  }
  /** Does one of them pass within r metres of a point? */
  near(x: number, y: number, r: number): boolean {
    for (let a = Math.floor((x - r) / 40); a <= Math.floor((x + r) / 40); a++) for (let b = Math.floor((y - r) / 40); b <= Math.floor((y + r) / 40); b++) for (const k of this.m.get(a + '_' + b) ?? []) { const g = this.g, dx = g[k + 2] - g[k], dy = g[k + 3] - g[k + 1], t = Math.min(1, Math.max(0, ((x - g[k]) * dx + (y - g[k + 1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(g[k] + dx * t - x, g[k + 1] + dy * t - y) < r + g[k + 5]) return true; }
    return false;
  }
}

/** The bridges that meet a box, and those joined to them. */
function joined(br: Way[], box: Box): Way[] {
  const sp = new Spots(), at: Way[][] = [], ids = new Map<Way, number[]>(), keep = new Set<Way>(), st: Way[] = [];
  for (const w of br) {
    const l: number[] = []; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < w.c.length; i += 2) { const x = w.c[i], y = w.c[i + 1], k = sp.at(x, y); (at[k] ??= []).push(w); l.push(k); a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
    ids.set(w, l); if (a <= box[2] && c >= box[0] && b <= box[3] && d >= box[1]) { keep.add(w); st.push(w); }
  }
  while (st.length) for (const k of ids.get(st.pop()!)!) for (const w of at[k]) if (!keep.has(w)) { keep.add(w); st.push(w); }
  return br.filter((w) => keep.has(w));
}
/** The decks of every bridge that hangs together with one in the box about, and the ramps up to them. */
export function decks(ways: Way[], g: Land, about?: Box): { deck: Map<Way, Deck>; ramps: Ramp[]; under: Under } {
  const deck = new Map<Way, Deck>(), ramps: Ramp[] = [], under = new Under(ways), br = about ? joined(ways.filter((w) => w.br && w.len > 0.5), about) : ways.filter((w) => w.br && w.len > 0.5); if (!br.length) return { deck, ramps, under };
  // the net: a node at every point of every bridge. Pieces meet where they share a point and are on one level, or where one of them ends
  const flat = new Spots(), ends = new Spots(), nodes: { x: number; y: number }[] = [], link: number[][] = [], step: number[][] = [], G: number[] = [], K: number[] = [], own = new Map<Way, number[]>(), byLevel = new Map<string, number>();
  for (const w of br) { const c = w.c, n = c.length; ends.at(c[0], c[1]); ends.at(c[n - 2], c[n - 1]); }
  const lines = new Map<Way, Line>(), /** tips that do not come to the ground there: the line goes on, or it is a path to a lookout */ open = new Set<number>(), tips: number[] = [];
  for (const w of br) {
    const c = densify(w.c, STEP), ids: number[] = [], k = grade(w); lines.set(w, c);
    for (let i = 0; i < c.length; i += 2) {
      const x = c[i], y = c[i + 1], spot = flat.at(x, y), key = ends.find(x, y) >= 0 ? spot + '' : spot + ':' + w.lv; let id = byLevel.get(key);
      if (id === undefined || id === ids[ids.length - 1]) { id = nodes.length; nodes.push({ x, y }); link.push([]); step.push([]); G.push(g.height(x, y)); K.push(k); byLevel.set(key, id); } else K[id] = Math.max(K[id], k);
      const last = ids[ids.length - 1]; if (last !== undefined) { const L = Math.max(0.1, Math.hypot(x - nodes[last].x, y - nodes[last].y)); link[last].push(id); step[last].push(L); link[id].push(last); step[id].push(L); } ids.push(id);
    }
    own.set(w, ids); const path = w.cls >= 7 && !w.rail; if (w.cutA || path) open.add(ids[0]); if (w.cutB || path) open.add(ids[ids.length - 1]); tips.push(ids[0], ids[ids.length - 1]);
  }
  const N = nodes.length, k = Float64Array.from(K), z = new Float64Array(N), hold = new Uint8Array(N);
  // the ends: where a piece's tip is on a road of the ground, or goes no farther on land
  // (a path about a tower's foot far out over water is not the ground, whatever the map leaves unsaid)
  const near = new Set<string>(); for (const i of tips) near.add(Math.round(nodes[i].x / 50) + '_' + Math.round(nodes[i].y / 50));
  const ground = new Spots(), maybe = new Spots(); for (const w of ways) if (!w.br) for (let i = 0; i < w.c.length; i += 2) { const x = w.c[i], y = w.c[i + 1], a = Math.round(x / 50), b = Math.round(y / 50); if (near.has(a + '_' + b) || near.has(Math.round((x - 2) / 50) + '_' + Math.round((y - 2) / 50)) || near.has(Math.round((x + 2) / 50) + '_' + Math.round((y + 2) / 50))) (w.vague ? maybe : ground).at(x, y); }
  for (const i of tips) { const { x, y } = nodes[i]; if (g.wet(x, y) && g.offshore(x, y) > 40) continue; if (ground.find(x, y) >= 0 || (link[i].length === 1 && !open.has(i) && maybe.find(x, y) < 0)) hold[i] = 1; }
  // what each point needs: soft is the room a deck likes to have, hard what it must have
  const soft = new Float64Array(N).fill(-Infinity), hard = new Float64Array(N).fill(-Infinity), wetAt = new Uint8Array(N);
  for (const w of br) {
    const ids = own.get(w)!, more = (Math.max(1, Math.min(3, w.lv)) - 1) * STOREY;
    for (let q = 0; q < ids.length; q++) {
      const i = ids[q], { x, y } = nodes[i]; if (w.quay) { soft[i] = Math.max(soft[i], (g.wet(x, y) === 2 ? Math.max(G[i], 2.5) : G[i]) + 0.2); continue; } let need = G[i] + (w.cls >= 7 && !w.rail ? OVER_ROAD : OVER_RAIL) + more;
      if (g.wet(x, y)) { wetAt[i] = 1; const v = Math.max(g.wet(x, y) === 2 ? 0 : g.level(x, y), 0) + clearance(g.offshore(x, y), w) + Math.min(more, STOREY); need = v; if (!hold[i]) hard[i] = Math.max(hard[i], v); }
      soft[i] = Math.max(soft[i], need);
      if (q) { const a = ids[q - 1], r = under.crossed(nodes[a].x, nodes[a].y, x, y); if (r) for (const e of [a, i]) hard[e] = Math.max(hard[e], G[e] + r + more); }
    }
  }
  // an end stands over the ground by what the climb to the nearest of those leaves wanting
  const up = Float64Array.from(hard); for (let i = 0; i < N; i++) if (hold[i]) up[i] = -Infinity; spread(up, link, step, -1, k);
  const reach = new Float64Array(N).fill(Infinity); for (let i = 0; i < N; i++) if (hold[i]) { const e = Math.min(RISE, Math.max(0, up[i] - G[i])); reach[i] = z[i] = G[i] + (e < 0.3 ? 0.1 : e); }
  // no point is higher than can be climbed to from every end
  const top = Float64Array.from(reach); spread(top, link, step, 1, k);
  const need = new Float64Array(N); for (let i = 0; i < N; i++) { need[i] = Math.max(Math.min(Math.max(soft[i], hard[i]), top[i]), G[i] + (wetAt[i] ? 0.8 : 0.3)); if (!hold[i]) z[i] = need[i]; }
  // the line drawn tight: every point at the mean of its neighbours or at what it needs, the higher
  // (over-relaxed, one bridge at a time: a footbridge is done in a few rounds, a strait's in some hundreds)
  const from = new Int32Array(N + 1); for (let i = 0; i < N; i++) from[i + 1] = from[i] + link[i].length; const to = new Int32Array(from[N]), pull = new Float64Array(from[N]);
  for (let i = 0; i < N; i++) { let b = 0; for (const l of step[i]) b += 1 / l; for (let q = 0; q < link[i].length; q++) { to[from[i] + q] = link[i][q]; pull[from[i] + q] = 1 / step[i][q] / b; } }
  const bridges: Int32Array[] = [], of = new Int32Array(N).fill(-1); for (let i = 0; i < N; i++) { if (of[i] >= 0) continue; const all = [i]; of[i] = bridges.length; for (let q = 0; q < all.length; q++) for (const j of link[all[q]]) if (of[j] < 0) { of[j] = of[i]; all.push(j); } bridges.push(Int32Array.from(all.filter((j) => !hold[j] && link[j].length).sort((p, q) => p - q))); }
  const order = bridges.flatMap((o) => [...o]);
  const tighten = (o: Int32Array) => { const n = o.length, om = Math.min(1.98, 2 / (1 + Math.sin(Math.PI / (n + 1)))); for (let r = 0; r < 1200; r++) { let ch = 0; for (let t = 0; t < n; t++) { const i = o[t]; let a = 0; for (let q = from[i], e = from[i + 1]; q < e; q++) a += pull[q] * z[to[q]]; const v = Math.max(need[i], z[i] + om * (a - z[i])), d = Math.abs(v - z[i]); if (d > ch) ch = d; z[i] = v; } if (ch < 0.004) break; } };
  { const start = z.slice(); spread(start, link, step, -1, new Float64Array(N).fill(0.01)); for (const i of order) z[i] = start[i]; }   // not far off to begin with
  for (const o of bridges) tighten(o);
  // roadways and paths that cross water side by side on one level are one bridge: the lower are brought up to the highest of them
  { const cell = new Map<string, number[]>(), lvl = new Int8Array(N); for (const w of br) for (const i of own.get(w)!) { if (!wetAt[i]) continue; lvl[i] = w.lv; const q = Math.floor(nodes[i].x / 25) + '_' + Math.floor(nodes[i].y / 25), l = cell.get(q); if (l) l.push(i); else cell.set(q, [i]); }
    const again = new Set<number>(), want = need.slice();
    for (const l of cell.values()) for (const i of l) { if (hold[i]) continue; const { x, y } = nodes[i], a = Math.floor(x / 25), b = Math.floor(y / 25); let h = z[i]; for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const j of cell.get(u + '_' + v) ?? []) if (lvl[j] === lvl[i] && z[j] > h && z[j] - h < 25 && Math.hypot(nodes[j].x - x, nodes[j].y - y) < 24) h = z[j]; h = Math.min(h, top[i]); if (h > z[i] + 0.3) { want[i] = h; again.add(of[i]); } }
    need.set(want); for (const b of again) { const o = bridges[b]; for (const i of o) z[i] = Math.max(z[i], need[i]); tighten(o); } }
  // and eased, so that a deck bends over its highest place and does not break there
  for (let r = 0; r < 24; r++) { const o = z.slice(); for (const i of order) { let a = 0, b = 0; for (let q = 0; q < link[i].length; q++) { const v = 1 / Math.max(3, step[i][q]); a += v * o[link[i][q]]; b += v; } z[i] = Math.max(o[i] + 0.6 * (a / b - o[i]), G[i] + 0.3, wetAt[i] ? 0 : Math.min(o[i], hard[i] - 0.4)); } }   // a short one keeps the room over its road
  for (const w of br) { const p = lines.get(w)!, ids = own.get(w)!; deck.set(w, { p, s: chain(p), z: Float64Array.from(ids, (i) => z[i]) }); }

  // the ramps: from each raised end down the roads that meet there, to the ground
  const raised = new Map<number, number>(); for (let i = 0; i < N; i++) if (hold[i] && z[i] - G[i] > 0.3) { const q = ground.find(nodes[i].x, nodes[i].y); if (q >= 0) raised.set(q, Math.max(raised.get(q) ?? 0, z[i] - G[i])); }
  if (!raised.size) return { deck, ramps, under };
  const far = RISE / RAMP + 10, rx = [...raised.keys()].map((q) => [ground.x[q], ground.y[q]]), close = (w: Way) => { for (let i = 2; i < w.c.length; i += 2) { const x0 = Math.min(w.c[i - 2], w.c[i]) - far, x1 = Math.max(w.c[i - 2], w.c[i]) + far, y0 = Math.min(w.c[i - 1], w.c[i + 1]) - far, y1 = Math.max(w.c[i - 1], w.c[i + 1]) + far; for (const [x, y] of rx) if (x > x0 && x < x1 && y > y0 && y < y1) return true; } return false; };
  const sp = new Spots(), rl: number[][] = [], rs: number[][] = [], paths: { w: Way; c: Line; ids: number[] }[] = [];
  for (const w of ways) {
    if (w.br || !close(w)) continue; const c = densify(w.c, 6), ids: number[] = [];
    for (let i = 0; i < c.length; i += 2) { const id = sp.at(c[i], c[i + 1]); if (id === rl.length) { rl.push([]); rs.push([]); } const last = ids[ids.length - 1]; if (last !== undefined && last !== id) { const L = Math.hypot(c[i] - sp.x[last], c[i + 1] - sp.y[last]); rl[last].push(id); rs[last].push(L); rl[id].push(last); rs[id].push(L); } ids.push(id); }
    paths.push({ w, c, ids });
  }
  const rise = new Float64Array(rl.length).fill(-Infinity); for (const [q, e] of raised) { const i = sp.find(ground.x[q], ground.y[q]); if (i >= 0) rise[i] = Math.max(rise[i], e); }
  spread(rise, rl, rs, -1, new Float64Array(rl.length).fill(RAMP), 0);
  for (const { w, c, ids } of paths) {
    const s = chain(c);
    for (let a = 0; a < ids.length; a++) {
      if (!(rise[ids[a]] > 0.02)) continue; let b = a; while (b + 1 < ids.length && rise[ids[b + 1]] > 0.02) b++;
      // one point more at each end, on the ground, so that the ramp starts from nothing
      const u = Math.max(0, a - 1), v = Math.min(ids.length - 1, b + 1); let most = 0; const zz = new Float64Array(v - u + 1);
      for (let i = u; i <= v; i++) { const e = Math.max(0, rise[ids[i]]); most = Math.max(most, e); zz[i - u] = g.height(c[2 * i], c[2 * i + 1]) + e; }
      if (v > u && most > 0.15) ramps.push({ way: w, d: { p: c.slice(2 * u, 2 * v + 2), s: s.slice(u, v + 1), z: zz }, rise: most }); a = b + 1;
    }
  }
  return { deck, ramps, under };
}
/** The height of a deck at a distance along its way. */
export function heightOn(d: Deck, s: number): number { const S = d.s, n = S.length; if (s <= S[0]) return d.z[0]; if (s >= S[n - 1]) return d.z[n - 1]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; } return d.z[lo] + ((d.z[hi] - d.z[lo]) * (s - S[lo])) / (S[hi] - S[lo] || 1); }
