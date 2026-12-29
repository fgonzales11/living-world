/**
 * The engine's tiles, made in the browser when they are asked for. This is cities/tampa/bake/bake.py for one tile at a
 * time: the same ground cut to the same grid, the same roads, decks, buildings, roofs, trees and lamps, in the same
 * bytes. What differs is where the inputs come from (Overture's tiles and Mapterhorn, see source.ts and field.ts) and
 * what cannot be known without the whole region at hand:
 *
 *   water      stands at the level the elevation survey holds for it, and is the sea's where that is the sea's level;
 *              the bake measures each lake's shore and asks whether it touches the sea
 *   bridges    a road is a bridge where Overture says so, and also where it has water on both sides
 *              how high it stands is worked out in deck.ts
 *              the towers and cables of those that hang are worked out in cables.ts
 *   landmarks' materials and the region's 32 km tiles are a local's work (bake.json) and are not made
 */
import { TILE, type Box, type Frame, tilesOf, toLon, toLat, lonToTx, latToTy } from './frame.ts';
import { type Line, type Paths, type Poly, S, areaOf, boundsOf, boxesMeet, chain, clipLine, densify, fill, inside, less, lineLength, meet, obb, pointAt, polysOf, rectOf, ringM2, rng, simplify, simplifyLine, simplifyRing, stamp, subLine, triangulate, unite, type Grid } from './poly.ts';
import { BMesh, MAT, Mesh, STYLES, drape, ribbon, skirt, type Sections } from './mesh.ts';
import { type BPiece, type BTile, type Flag, type GTile, type RPiece, type Source, type TTile } from './source.ts';
import { type Ground } from './field.ts';
import { type Deck, type Ramp, type Way, REACH, REACH_LAND, decks, heightOn } from './deck.ts';
import { type DeckPoint, type Paint, type Rig, type Shape, type Tall, type Tower, block as slab, bridges, cablePaint, carried, onBridge, portal, rig, tube } from './cables.ts';

export interface Out { head: Record<string, unknown>; s: Sections }
const STY: Record<string, number> = Object.fromEntries(STYLES.map((k, i) => [k, i]));
/** The tint that marks a roof with a shape of its own, so that its steep faces are drawn as roof and not as wall. */
const ROOFED = 10;
/** Roofs a whole building is built with as the map says; a house's pitched roof is left to the builder's own judgement of houses. */
const SHAPED = new Set(['flat', 'pyramidal', 'dome', 'onion', 'spherical']);
const ROADC: Record<string, number> = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, residential: 5, unclassified: 5, living_street: 5, service: 6, pedestrian: 7, footway: 8, cycleway: 8, path: 8, steps: 8, busway: 4, track: 9, unknown: 5, bridleway: 8, sidewalk: 8, crosswalk: 8 };
const WIDTH = [3.7, 3.6, 3.5, 3.4, 3.2, 3.0, 2.8, 3.0, 2.0, 2.4], DEFL = [2, 2, 2, 2, 2, 2, 1, 2, 1, 1], RMAT = ['highway', 'highway', 'avenue', 'avenue', 'street', 'street', 'service', 'plaza', 'footpath', 'footpath'];
const AREA_ORDER = ['residential', 'commercial', 'industrial', 'campus', 'aerodrome', 'railyard', 'cemetery', 'reserve', 'park', 'golf', 'wetland', 'wood', 'scrub', 'grass', 'beach', 'rock', 'construction', 'parking', 'apron', 'plaza', 'track', 'pitch', 'playground', 'pool'];
const CANOPY: Record<string, number> = { wood: 18, park: 28, reserve: 34, golf: 48, scrub: 42, cemetery: 38 };
const rnd01 = (x: number, n: number) => { const v = (Math.sin(x * 12.9898 + n * 78.233) * 43758.5453) % 1; return v < 0 ? v + 1 : v; };
const grow = (b: Box, m: number): Box => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
const lineBox = (c: Line): Box => { let a = Infinity, b = Infinity, x = -Infinity, y = -Infinity; for (let i = 0; i < c.length; i += 2) { if (c[i] < a) a = c[i]; if (c[i] > x) x = c[i]; if (c[i + 1] < b) b = c[i + 1]; if (c[i + 1] > y) y = c[i + 1]; } return [a, b, x, y]; };

/** A road or a rail, whole or as much of it as the tiles at hand hold, of one kind from end to end: on the ground, or a bridge. */
interface Road { id: string; c: Line; s: Float64Array; len: number; bb: Box; cls: number; mat: number; w: number; n: number; link: boolean; rail: string; svc: boolean; br: boolean; quay: boolean; vague: boolean; lv: number; cutA: boolean; cutB: boolean; name: string; /** driven one way: along the line (1) or against it (-1) */ one?: 1 | -1 }
/** A part of a building, as the map records it: its outline, where its walls start and stop, and its roof. */
interface Part { p: Paths; h: number | null; fl: number | null; lo: number; roof: string; rh: number; mat: string }
interface Bld extends Part { col: string; id: string; cls: string; sub: string; name: string; x: number; n: number; area: number; parts: Part[] }
/** One block to stand on the ground or on another: from lo to top above the building's foot z0, under a roof rh tall. wall is the height the walls are drawn for (the whole building's). */
interface Solid { poly: Poly; z0: number; lo: number; top: number; wall: number; sty: number; r: number; area: number; roof: string; rh: number; part: boolean }
const WALLS: Record<string, string> = { glass: 'glass', brick: 'brick', stone: 'stone', sandstone: 'stone', limestone: 'stone', marble: 'stone', granite: 'stone', concrete: 'concrete', cement_block: 'concrete', plaster: 'concrete', stucco: 'concrete', metal: 'modern', steel: 'modern', wood: 'wood', timber_framing: 'wood' };

/** What the engine is told of a road beside its width: its lanes, whether it is driven one way (16, and 64 against its line) and whether it is a slip road (32). */
const infoOf = (r: Road) => Math.min(r.n, 15) | (r.one ? 16 : 0) | (r.link ? 32 : 0) | (r.one === -1 ? 64 : 0);
/**
 * Where the distance along each road starts, metres. Traffic is worked out from that distance (engine/traffic.ts), so if every road began at nothing, roads side by side
 * would carry the same cars; and where one road goes on as the next, the distance goes on too, so that cars drive through the joint. A chain of roads is followed
 * back to a joint that chance picks out by its place, so that every tile that sees the chain starts it alike.
 */
export function starts(roads: { c: Line; len: number; mat: number; n: number; link: boolean; rail: string; name: string; one?: 1 | -1 }[]): Map<unknown, number> {
  type R = (typeof roads)[number]; const kind = (r: R) => `${r.mat}/${r.n}/${r.link}/${r.one ?? 0}/${r.name}/`, spot = (x: number, y: number) => Math.round(x) + '_' + Math.round(y), first = (r: R) => spot(r.c[0], r.c[1]), out = new Map<unknown, number>(), into = new Map<string, R[]>(), from = new Map<string, number>();
  const chance = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h ^ (h >>> 13)) >>> 0) % 4000; };
  for (const r of roads) if (!r.rail) { const m = r.c.length, k = kind(r) + spot(r.c[m - 2], r.c[m - 1]), l = into.get(k), a = kind(r) + first(r); if (l) l.push(r); else into.set(k, [r]); from.set(a, (from.get(a) ?? 0) + 1); }
  for (const r of roads) if (!r.rail) {
    let q = r, back = 0; for (let k = 0; k < 14; k++) { const at = first(q), key = kind(q) + at, p = into.get(key); if (chance(at) % 7 === 0 || p?.length !== 1 || from.get(key) !== 1 || p[0] === r || back + p[0].len > 3500) break; q = p[0]; back += q.len; }
    out.set(r, Math.max(0, Math.min(chance(first(q)) + back, 8150 - r.len)));   // (a strip counts to 8190 m)
  }
  return out;
}

export class Builder {
  constructor(private f: Frame, private g: Ground, private src: Source) {}
  private frame(b: Box): Box { const f = this.f; return [Math.max(b[0], f.x0 - 1500), Math.max(b[1], f.n0 - 1500), Math.min(b[2], f.x1 + 1500), Math.min(b[3], f.n1 + 1500)]; }

  // ------------------------------------------------------------------ roads
  private chains(tiles: TTile[]): { c: Line; cutA: boolean; cutB: boolean; r: RPiece }[] {
    const by = new Map<string, RPiece[]>(); for (const t of tiles) for (const r of t.r) { const l = by.get(r.id); if (l) l.push(r); else by.set(r.id, [r]); }
    const out: { c: Line; cutA: boolean; cutB: boolean; r: RPiece }[] = [], near = (ax: number, ay: number, bx: number, by_: number) => Math.abs(ax - bx) < 1.5 && Math.abs(ay - by_) < 1.5;
    for (const ps of by.values()) {
      if (ps.length === 1) { out.push({ c: ps[0].c, cutA: ps[0].cutA, cutB: ps[0].cutB, r: ps[0] }); continue; }
      const rest = ps.slice();
      while (rest.length) {
        const cur = rest.pop()!; let c = Array.from(cur.c), cutA = cur.cutA, cutB = cur.cutB, grew = true;
        while (grew) {
          grew = false;
          for (let i = 0; i < rest.length; i++) {
            const q = rest[i], m = q.c.length;
            if (cutB && q.cutA && near(c[c.length - 2], c[c.length - 1], q.c[0], q.c[1])) { for (let k = 2; k < m; k++) c.push(q.c[k]); cutB = q.cutB; rest.splice(i, 1); grew = true; break; }
            if (cutA && q.cutB && near(c[0], c[1], q.c[m - 2], q.c[m - 1])) { c = Array.from(q.c).slice(0, m - 2).concat(c); cutA = q.cutA; rest.splice(i, 1); grew = true; break; }
          }
        }
        out.push({ c: Float64Array.from(c), cutA, cutB, r: cur });
      }
    }
    return out;
  }
  /** Is this point of a line over water: wet under it and to both sides of it? */
  private over(c: Line, s: Float64Array, d: number): boolean {
    const [x, y] = pointAt(c, s, d), [x2, y2] = pointAt(c, s, Math.min(s[s.length - 1], d + 4)), [x1, y1] = pointAt(c, s, Math.max(0, d - 4)), L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = (-(y2 - y1) / L) * 26, ny = ((x2 - x1) / L) * 26;
    return this.g.wet(x, y) > 0 && this.g.wet(x + nx, y + ny) > 0 && this.g.wet(x - nx, y - ny) > 0;
  }
  private wetRuns(c: Line, s: Float64Array, a: number, b: number): [number, number][] {
    const runs: [number, number][] = []; let st = -1;
    for (let d = a; ; d += 10) { const e = Math.min(d, b), w = this.over(c, s, e); if (w && st < 0) st = e; if (!w && st >= 0) { if (e - st >= 20) runs.push([Math.max(a, st - 12), Math.min(b, e + 2)]); st = -1; } if (d >= b) { if (st >= 0 && b - st >= 20) runs.push([Math.max(a, st - 12), b]); break; } }
    return runs;
  }
  /** The roads and rails about a box. With whole set, the tiles that a bridge about the box runs on into are read too, piece after piece as far as REACH, so that every tile along it sees the same bridge. */
  private async roads(box: Box, z: number, whole: boolean): Promise<Road[]> {
    const f = this.f, keys = new Map<string, Promise<TTile>>(), add = (x: number, y: number) => { const k = x + '_' + y; if (!keys.has(k)) keys.set(k, this.src.roads(x, y, z)); };
    for (const [x, y] of tilesOf(f, this.frame(box), z)) add(x, y);
    let ch: ReturnType<Builder['chains']> = []; const lim = grow(box, REACH), dry = grow(box, REACH_LAND), spot = (x: number, y: number) => Math.round(x) + '_' + Math.round(y);
    for (let round = 0; round < 10; round++) {
      ch = this.chains(await Promise.all(keys.values())); if (!whole || round === 9) break; const before = keys.size;
      const spans = ch.filter((q) => { if (q.r.flags.some((fl) => fl.values?.includes('is_bridge'))) return true; if (!q.cutA && !q.cutB) return false; const s = chain(q.c); return this.wetRuns(q.c, s, 0, s[s.length - 1]).length > 0; });
      // the pieces about the box, and those that hang together with them
      const at = new Map<string, number[]>(), seen = new Uint8Array(spans.length), st: number[] = [], tips = (c: Line) => [spot(c[0], c[1]), spot(c[c.length - 2], c[c.length - 1])];
      spans.forEach((q, i) => { for (let k = 0; k < q.c.length; k += 2) { const p = spot(q.c[k], q.c[k + 1]), l = at.get(p); if (l) l.push(i); else at.set(p, [i]); } if (boxesMeet(lineBox(q.c), box)) { seen[i] = 1; st.push(i); } });
      while (st.length) { const q = spans[st.pop()!]; for (const p of tips(q.c)) for (const j of at.get(p) ?? []) if (!seen[j]) { seen[j] = 1; st.push(j); } }
      for (let i = 0; i < spans.length; i++) {
        if (!seen[i]) continue; const q = spans[i], n = q.c.length;
        for (const [cut, ex, ey, px, py] of [[q.cutA, q.c[0], q.c[1], q.c[2], q.c[3]], [q.cutB, q.c[n - 2], q.c[n - 1], q.c[n - 4], q.c[n - 3]]] as const) {
          if (!cut) continue; const L = Math.hypot(ex - px, ey - py) || 1, x = ex + ((ex - px) / L) * 3, y = ey + ((ey - py) / L) * 3; if (x < Math.max(lim[0], f.x0 - 3000) || x > Math.min(lim[2], f.x1 + 3000) || y < Math.max(lim[1], f.n0 - 3000) || y > Math.min(lim[3], f.n1 + 3000)) continue; if ((x < dry[0] || x > dry[2] || y < dry[1] || y > dry[3]) && !this.g.wet(x, y)) continue;
          add(Math.floor(lonToTx(toLon(f, x), z)), Math.floor(latToTy(toLat(f, y), z)));
        }
      }
      if (keys.size === before) break;
    }
    const out: Road[] = [];
    for (const q of ch) {
      const r = q.r, cls = r.rail ? 2 : ROADC[r.cls]; if (cls === undefined) continue;
      const s = chain(q.c), L = s[s.length - 1]; if (L < 0.5) continue; const complete = !q.cutA && !q.cutB;
      // cut where a flag begins or ends (streaming/stream_inputs.py pieces); a flag whose place along a cut road is not known counts when it covers most of the road
      const cuts = new Set<number>([0, 1]); if (complete) for (const fl of r.flags) if (fl.between) { cuts.add(Math.min(1, Math.max(0, fl.between[0]))); cuts.add(Math.min(1, Math.max(0, fl.between[1]))); }
      if (complete && r.flags.some((fl) => fl.values?.includes('is_bridge'))) for (const l of r.levels) if (l.between) for (const v of l.between) if (v > 0.002 && v < 0.998 && ![...cuts].some((o) => Math.abs(o - v) < 0.002)) cuts.add(v);
      const cs = [...cuts].sort((a, b) => a - b);
      for (let k = 0; k + 1 < cs.length; k++) {
        const a = cs[k], b = cs[k + 1]; if (b - a < 1e-6) continue; const on = (name: string) => r.flags.some((fl: Flag) => fl.values?.includes(name) && (!fl.between || (complete ? fl.between[0] <= a + 1e-9 && fl.between[1] >= b - 1e-9 : fl.between[1] - fl.between[0] >= 0.5)));
        if (on('is_tunnel')) continue; const lv = r.levels.find((l) => !l.between || (complete ? l.between[0] <= (a + b) / 2 && l.between[1] >= (a + b) / 2 : l.between[1] - l.between[0] >= 0.5))?.value ?? 0;
        const parts: [number, number, boolean][] = [];
        if (on('is_bridge')) parts.push([a * L, b * L, true]);
        else if (cls <= 7) { let at = a * L; for (const [u, v] of this.wetRuns(q.c, s, a * L, b * L)) { if (u - at > 0.5) parts.push([at, u, false]); if (lv >= 0) parts.push([u, v, true]); /* below the ground there: a tunnel the map does not call one */ at = v; } if (b * L - at > 0.5) parts.push([at, b * L, false]); }
        else parts.push([a * L, b * L, false]);
        for (const [u, v, br] of parts) {
          const c = u <= 0 && v >= L ? q.c : subLine(q.c, s, u, v), len = v - u; if (len < 0.5 || (r.cls === 'footway' && len < 4)) continue;
          let w = 3, n = 1, mat = MAT.rail;
          if (!r.rail) { n = r.link ? 1 : DEFL[cls]; w = n * WIDTH[cls]; if (cls === 5) w = Math.max(w, 6.4) + 1.4; if (cls >= 2 && cls <= 4 && !r.link) w += 1.4; if (cls <= 1) w += 2; if (cls === 6) w = ['driveway', 'parking_aisle', 'alley'].includes(r.sub) ? 3 : 4.2; if (cls === 8) w = r.cls === 'cycleway' ? 2.4 : 1.8; if (cls === 7) w = 5; mat = MAT[RMAT[cls]]; }
          out.push({ id: r.id + ':' + k + ':' + Math.round(u), c, s: chain(c), len, bb: lineBox(c), cls, mat, w, n, link: r.link, rail: r.rail, svc: false, br, quay: br && !r.flags.some((fl) => fl.values?.includes('is_bridge')), vague: !complete && !br && r.flags.some((fl) => fl.values?.includes('is_bridge')), lv, cutA: u <= 0.01 && q.cutA, cutB: v >= L - 0.01 && q.cutB, name: r.name, one: r.one });
        }
      }
    }
    // a bridge the map marks a little short of the next one: a scrap of road between two decks is a deck
    const tip = new Map<string, number>(), at = (r: Road, e: 0 | 1) => { const n = r.c.length - 2; return spot(r.c[e * n], r.c[e * n + 1]); }; for (const r of out) if (r.br && r.cls <= 4) for (const e of [0, 1] as const) tip.set(at(r, e), (tip.get(at(r, e)) ?? 0) + 1);
    for (const r of out) if (!r.br && !r.rail && r.cls <= 2 && r.len < 90 && tip.has(at(r, 0)) && tip.has(at(r, 1))) r.br = true;
    return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  /** The part of a deck inside a box, with its heights and how far along the way it starts. */
  private within(d: Deck, box: Box): Deck[] { return clipLine(d.p, box).map(({ c, s0 }) => { const s = chain(c).map((v) => v + s0); return { p: c, s: s.map((v) => v + d.s[0]), z: s.map((v) => heightOn({ p: d.p, s: d.s.map((q) => q - d.s[0]), z: d.z }, v)) }; }); }
  private spans = new Map<string, Promise<{ roads: Road[] } & ReturnType<typeof decks>>>();
  /** The roads about one square kilometre and the decks of its bridges: asked for by its ground and again by its lamps. */
  private crossings(tx: number, ty: number) {
    const k = tx + '_' + ty; let p = this.spans.get(k);
    if (!p) { p = this.roads(grow([tx * TILE, ty * TILE, tx * TILE + TILE, ty * TILE + TILE], 450), 14, true).then((roads) => ({ roads, ...decks(roads, this.g, grow([tx * TILE, ty * TILE, tx * TILE + TILE, ty * TILE + TILE], 80)) })); this.spans.set(k, p); p.catch(() => this.spans.delete(k)); if (this.spans.size > 6) this.spans.delete(this.spans.keys().next().value!); }
    return p;
  }
  /** Columns under a deck: on land wherever they do not stand in a road, in the water near its banks. Farther out a high deck hangs from the towers the map draws. */
  private piers(mesh: Mesh, r: Road, d: Deck, box: Box, under: ReturnType<typeof decks>['under'], hung: { r: Rig }[]) {
    const g = this.g, L = d.s[d.s.length - 1], hw = Math.max(0.7, r.w * 0.3), t = r.cls <= 2 || r.rail ? 1 : 0.6;
    for (let k = 1, gap = 42; k * gap < L - 12; k++) {
      const s = k * gap, [x, y] = pointAt(d.p, d.s, s); if (x < box[0] || x >= box[2] || y < box[1] || y >= box[3]) continue;
      const wet = g.wet(x, y), foot = wet ? -2 : g.height(x, y) - 2, top = heightOn(d, s) - (r.cls < 6 ? 1.1 : 0.4); if (top - g.height(x, y) < 2.6) continue;
      if (wet ? top > 25 && g.offshore(x, y) > 180 : under.near(x, y, 2.5)) continue; if (hung.some((h) => carried(h.r, x, y))) continue;
      const [x1, y1] = pointAt(d.p, d.s, Math.max(0, s - 2)), [x2, y2] = pointAt(d.p, d.s, s + 2), q = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / q, uy = (y2 - y1) / q, V: number[] = [], A: number[] = [], I: number[] = [];
      for (const z of [foot, top]) for (const [a, b] of [[-t, -hw], [t, -hw], [t, hw], [-t, hw]]) { V.push(x + ux * a - uy * b, y + uy * a + ux * b, z, 0); A.push(MAT.deckside, 128, 0, 0); }
      for (let a = 0; a < 4; a++) { const j = (a + 1) % 4; I.push(a, j, 4 + a, j, 4 + j, 4 + a); } mesh.add(V, A, I);
    }
  }

  // ------------------------------------------------------------------ hung bridges
  private rigs = new Map<string, Promise<{ r: Rig; b: Map<string, Bld> } | null>>();
  /** The bridges about a box that hang from cables. Each is worked out once, as a whole. */
  private async hung(box: Box) {
    const h = await this.src.hung(box); if (!h.span.length) return []; const near = grow(box, 120), out: { r: Rig; b: Map<string, Bld> }[] = [];
    for (const g of bridges(h.span)) {
      let bb: Box = [Infinity, Infinity, -Infinity, -Infinity]; for (const s of g) for (const [x, n] of s.pts) bb = [Math.min(bb[0], x), Math.min(bb[1], n), Math.max(bb[2], x), Math.max(bb[3], n)]; if (!boxesMeet(bb, near)) continue;
      const k = g.reduce((a, s) => (s.id < a ? s.id : a), g[0].id); let p = this.rigs.get(k);
      if (!p) { p = this.rigOf(g, h.prop, bb); this.rigs.set(k, p); p.catch(() => this.rigs.delete(k)); } const r = await p; if (r && boxesMeet(r.r.bb, near)) out.push(r);
    }
    return out;
  }
  private async rigOf(g: Parameters<typeof rig>[0], props: Parameters<typeof rig>[1], bb: Box): Promise<{ r: Rig; b: Map<string, Bld> } | null> {
    if (Math.max(bb[2] - bb[0], bb[3] - bb[1]) < 40) return null;
    const about = grow(bb, 60), on = onBridge(g), [roads, blds] = await Promise.all([this.roads(about, 14, true), this.buildings(about)]), { deck } = decks(roads, this.g, bb), pts: DeckPoint[] = [], b = new Map<string, Bld>(), tall: Tall[] = [];
    for (const r of roads) { const d = deck.get(r); if (!d || r.quay) continue; const car = r.cls <= 6 || !!r.rail, hw = (r.rail ? 3.6 : r.w) / 2 + 0.6;
      for (let i = 0; i + 1 < d.z.length; i++) { const x = d.p[2 * i], n = d.p[2 * i + 1], dx = d.p[2 * i + 2] - x, dn = d.p[2 * i + 3] - n, L = Math.hypot(dx, dn) || 1, m = Math.max(1, Math.ceil(L / 12)); for (let k = i ? 1 : 0; k <= m; k++) { const u = k / m, px = x + dx * u, pn = n + dn * u; if (on(px, pn, 7)) pts.push({ x: px, n: pn, z: d.z[i] + (d.z[i + 1] - d.z[i]) * u, hw, ux: dx / L, un: dn / L, car }); } } }
    for (const q of blds) {
      const long = q.parts.length > 2 && ((o) => Math.max(o[2] - o[0], o[3] - o[1]) > 90)(boundsOf(q.p));
      if (!(long || on(q.x, q.n, 16)) || (q.h == null && !q.parts.some((o) => o.h != null))) continue; const { boxes } = this.solids(q); if (!boxes.length) continue;
      b.set(q.id, q); const big = (p: Paths) => p.reduce((a, o) => (Math.abs(ringM2(o)) > Math.abs(ringM2(a)) ? o : a)).map((o) => [o.x / S, o.y / S] as [number, number]), kin = { id: q.id, whole: q.parts.length > 2, tower: q.cls === 'bridge_structure', col: q.col };
      // one building may hold both towers of a bridge as its parts
      if (long) for (const o of this.solids(q).list) tall.push({ ...kin, top: o.z0 + o.top, pts: big([o.poly.outer]) }); else tall.push({ ...kin, top: Math.max(...boxes.map((o) => o.top)), pts: big(q.p) });
    }
    const r = rig(g, props.map((o) => (o.h ? { ...o, h: o.h + Math.max(0, this.g.height(o.pts[0][0], o.pts[0][1])) } : o)), tall, pts); return r && { r, b };
  }
  /** The buildings that are drawn as towers of bridges. */
  private static towers(hung: { r: Rig }[]): Set<string> { return new Set(hung.flatMap(({ r }) => r.towers.flatMap((t) => (t.asIs ? [] : t.of)))); }
  /** The shapes of a bridge's towers, cables and hangers whose middle is where they are asked for. From far they are thicker, and without hangers. */
  private *shapes({ r, b }: { r: Rig; b: Map<string, Bld> }, here: (x: number, n: number) => boolean, far: boolean): Generator<{ o: Shape; paint: Paint; tower: Tower | null }> {
    const paint = cablePaint(r), drawn = new Set<string>();
    for (const t of r.towers) {
      if (t.asIs) continue; const own = t.of.map((id) => b.get(id)).filter((q): q is Bld => !!q);
      if (own.length > 1 || own.some((q) => q.parts.length > 2)) {
        for (const q of own) if (!drawn.has(q.id) && here(q.x, q.n)) { drawn.add(q.id); for (const s of this.solids(q).list) { const o = this.solid(s, false); if (!o) continue; if (o.v.length) yield { o, paint: t.paint, tower: t }; if (o.cap) yield { o: o.cap, paint: t.paint, tower: t }; } }
      } else if (here(t.x, t.n)) for (const o of portal(t, this.g.wet(t.x, t.n) ? -3 : this.g.height(t.x, t.n) - 3)) yield { o, paint: t.paint, tower: t };
    }
    for (const c of r.cables) for (let i = 0; i + 1 < c.p.length; ) {
      // a run of pieces with their middles here is one tube
      const inside = (k: number) => here((c.p[k][0] + c.p[k + 1][0]) / 2, (c.p[k][1] + c.p[k + 1][1]) / 2); if (!inside(i)) { i++; continue; } let j = i; while (j + 1 < c.p.length && inside(j)) j++;
      yield { o: tube(c.p.slice(i, j + 1), c.p.length === 2 ? (far ? 0.6 : 0.24) : far ? 2 : 0.8), paint, tower: null }; i = j;
    }
    if (!far) for (const [x, n, z0, z1] of r.hangers) if (here(x, n)) yield { o: slab(x, n, 1, 0, 0.42, 0.42, z0, z1), paint, tower: null };
  }
  private rigging(mesh: Mesh, hung: { r: Rig; b: Map<string, Bld> }[], box: Box, far: boolean) {
    for (const h of hung) for (const { o, paint } of this.shapes(h, (x, n) => x >= box[0] && x < box[2] && n >= box[1] && n < box[3], far)) {
      const m = o.v.length / 3, V: number[] = [], A: number[] = []; for (let i = 0; i < m; i++) { V.push(o.v[3 * i], o.v[3 * i + 1], o.v[3 * i + 2], 0); A.push(MAT[paint], 128, 0, 0); } if (m) mesh.add(V, A, o.i);
    }
  }
  /**
   * The hung bridges about a point for the street view, which gives its decks heights of its own: every vertex is x, n, its height over the deck, and
   * the place on the deck (x, n) that height is over. `towers` are the buildings the shapes take the place of.
   */
  async rigsAbout(x: number, n: number, square: number, reach: number) {
    const h = square / 2, out: { paint: Paint; v: number[]; i: number[] }[] = [], towers: string[] = [], by = new Map<Paint, (typeof out)[0]>(), into = (p: Paint) => { let m = by.get(p); if (!m) { m = { paint: p, v: [], i: [] }; by.set(p, m); out.push(m); } return m; };
    for (const q of await this.hung([x - h, n - h, x + h, n + h])) {
      // (of two decks only the upper is drawn there: what holds the lower one ends at the beams of the upper)
      const { r } = q, line = (a: number, b: number) => r.way(a, b), put = (o: Shape, paint: Paint, at?: DeckPoint | null) => { const m = into(paint), k = m.v.length / 6; for (let i = 0; i < o.v.length; i += 3) { const d = at ?? line(o.v[i], o.v[i + 1]); if (!d) { m.v.push(o.v[i], o.v[i + 1], 0, o.v[i], o.v[i + 1], o.v[i + 2]); continue; } m.v.push(o.v[i], o.v[i + 1], at ? o.v[i + 2] - d.z : Math.max(-3, o.v[i + 2] - d.z), d.x, d.n, d.z); } for (const i of o.i) m.i.push(k + i); };
      towers.push(...Builder.towers([q])); for (const { o, paint, tower } of this.shapes(q, (a, b) => Math.hypot(a - x, b - n) < reach, false)) put(o, paint, tower && line(tower.x, tower.n));
      // past the square's edge the street view draws no roads: a plain deck goes on there
      const [a, b] = [r.from, r.to], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, un = (b[1] - a[1]) / L, w = Math.max(3, r.held.reduce((m, o) => Math.max(m, o[2]), 0) - 6);
      for (let t = 0; t < L; t += 12) { const px = a[0] + ux * (t + 6), pn = a[1] + un * (t + 6); if ((Math.abs(px - x) < h && Math.abs(pn - n) < h) || Math.hypot(px - x, pn - n) > reach) continue; const d = line(px, pn); if (!d) continue; put(slab(px, pn, ux, un, 12.05, 2 * w, d.z - 0.5, d.z), 'darksteel', d); put(slab(px, pn, ux, un, 12.05, 2 * w - 1, d.z - 3, d.z - 0.5), cablePaint(r), d); }
    }
    return { mesh: out, towers };
  }

  // ------------------------------------------------------------------ land and water
  /** The piers about a square that stand over a beach: those under which the ground lies well below a deck's height. (A breakwater of stone has no deck.) */
  private overSand(gt: GTile[], box: Box): Paths {
    const out: Paths = [], bx = [rectOf(box)];
    for (const t of gt) for (const { p, bb, deck } of t.pier) if (deck && boxesMeet(bb, box) && this.g.overSand(p)) out.push(...meet(p, bx));
    return unite(out);
  }
  private landWater(box: Box, gt: GTile[], simp = 0) {
    const bx = [rectOf(box)], sea: Paths = [], inl: Paths = [], pier: Paths = [];
    for (const t of gt) {
      for (const w of t.water) {
        if (!boxesMeet(w.bb, box) || (!w.sea && w.whole && areaOf(w.p) <= 200)) continue; const q = meet(w.p, bx); if (!q.length) continue;
        let isSea = w.sea;
        // a river or harbour is the sea's where the frame's water mask says so (field.ts judges each joined body of water as one)
        if (!isSea) { let a = 0, b = 0; for (const r of q) { const m = r.length, st = Math.max(1, Math.floor(m / 24)); for (let i = 0; i < m; i += st) { const o = r[(i + (m >> 1)) % m]; for (const v of [this.g.wet(r[i].x / S, r[i].y / S), this.g.wet((r[i].x + o.x) / 2 / S, (r[i].y + o.y) / 2 / S)]) if (v === 2) a++; else if (v === 1) b++; } } isSea = a > b; }
        for (const r of q) (isSea ? sea : inl).push(r);
      }
      for (const p of t.pier) if (boxesMeet(p.bb, box)) for (const r of meet(p.p, bx)) pier.push(r);
    }
    let oc = unite(sea), inland = less(unite(inl), oc); const pr = unite(pier);
    if (simp) { oc = unite(simplify(oc, simp)); inland = unite(simplify(inland, simp)); }
    return { land: less(less(bx, oc), inland), oc, inl: inland, pr };
  }
  private groundTiles(box: Box, z: number) { return Promise.all(tilesOf(this.f, this.frame(box), z).map(([x, y]) => this.src.ground(x, y, z))); }

  /** g: the ground of one square kilometre. */
  async ground(tx: number, ty: number): Promise<Out> {
    const x0 = tx * TILE, n0 = ty * TILE, box: Box = [x0, n0, x0 + TILE, n0 + TILE], g = this.g, H = g.land;
    const [gt, { roads, deck, ramps, under }, hung] = await Promise.all([this.groundTiles(box, 13), this.crossings(tx, ty), this.hung(box)]);
    const { land, inl, pr } = this.landWater(box, gt), landA = areaOf(land);
    const spans = roads.filter((r) => r.br && boxesMeet(r.bb, box)), start = starts(roads), s0 = (r: Road) => start.get(r) ?? 0;
    if (landA <= 1 && areaOf(pr) <= 1 && areaOf(inl) < 1 && !spans.length && !hung.length) return { head: {}, s: {} };
    const base = new Mesh(), ov = new Mesh(), st = new Mesh(), wa = new Mesh();
    drape(base, land, x0, n0, TILE, 32, MAT.land, H); skirt(base, land, box, H, 7, MAT.seawall);
    const po = less(pr, land), pz = g.deckOver;
    if (po.length) { drape(base, po, x0, n0, TILE, 32, MAT.pier, pz); skirt(base, po, box, pz, 1.6, MAT.pier); }
    // a pier begins on the sand: its deck goes on over the beach, which runs down to the water under it
    const over = this.overSand(gt, box), ps = over.length ? meet(over, land) : [], sz = g.deck;
    if (ps.length) { drape(base, ps, x0, n0, TILE, 128, MAT.pier, sz); skirt(base, ps, box, sz, 1.6, MAT.pier); }
    const within = (v: number, k: number) => Math.min(Math.max(v, box[k] + 0.02), box[k + 2] - 0.02);   // (a road is cut a little outside the square, where the decks end)
    const way = pr.length ? (x: number, n: number) => { const u = within(x, 0), v = within(n, 1); return ps.length && inside(ps, u, v) ? sz(u, v) + 0.06 : po.length && inside(po, u, v) ? pz(u, v) : g.height(x, n); } : g.height;
    drape(wa, inl, x0, n0, TILE, 32, MAT.water, g.level);
    const cut = landA < TILE * TILE - 1, bx = [rectOf(box)], areas = gt.flatMap((t) => t.area.filter((a) => boxesMeet(a.bb, box) && (!a.whole || areaOf(a.p) > 20))).map((a) => ({ a, o: AREA_ORDER.indexOf(a.c), m: -areaOf(a.p) })).sort((p, q) => p.o - q.o || p.m - q.m);
    for (const { a } of areas) { let q = meet(a.p, bx); if (cut && q.length) q = meet(q, land); if (ps.length && q.length) q = less(q, ps); drape(ov, q, x0, n0, TILE, 32, MAT[a.c], H, a.rnd); }
    const near = grow(box, 20), surf = roads.filter((r) => !r.br && !r.rail && boxesMeet(r.bb, near)).sort((a, b) => b.cls - a.cls), cb = grow(box, 0.01);
    const pieces = new Map<Road, { c: Line; s0: number }[]>(); for (const r of surf) pieces.set(r, clipLine(r.c, cb).map((p) => ({ c: densify(p.c, ps.length ? 6 : 24), s0: p.s0 })));
    const zs = (c: Line) => { const z = new Float64Array(c.length / 2); for (let i = 0; i < z.length; i++) z[i] = way(c[2 * i], c[2 * i + 1]); return z; };
    for (const r of surf) if (r.cls >= 2 && r.cls <= 5 && !r.link) for (const p of pieces.get(r)!) ribbon(ov, p.c, r.w + (r.cls < 5 ? 3.6 : 2.6), MAT.sidewalk, zs(p.c));
    for (const r of surf) { const info = infoOf(r); for (const p of pieces.get(r)!) ribbon(ov, p.c, r.w, r.mat, zs(p.c), info, true, p.s0 + s0(r)); }
    const runs = gt.flatMap((t) => t.run), far = grow(box, 40);
    for (const kind of ['taxiway', 'runway'] as const) for (const r of runs) if (r.kind === kind && boxesMeet(lineBox(r.c), far)) for (const p of clipLine(r.c, box)) { const c = densify(p.c, 24); if (kind === 'taxiway') ribbon(ov, c, r.w, MAT.taxiway, zs(c)); else ribbon(ov, c, Math.max(r.w, 30), MAT.runway, zs(c), 0, false, p.s0); }
    for (const r of roads) if (r.rail && !r.br && boxesMeet(r.bb, box)) for (const p of clipLine(r.c, box)) { const c = densify(p.c, 24); ribbon(ov, c, 3, MAT.rail, zs(c), r.rail === 'light_rail' || r.rail === 'tram' ? 1 : 0, false, p.s0); }
    for (const r of spans) {
      const d = deck.get(r); if (!d) continue; const sw = !r.rail && r.cls >= 2 && r.cls <= 5, w = r.rail ? 3.6 : r.w, cl = r.rail ? 2 : r.cls, [mx, my] = pointAt(d.p, d.s, d.s[d.s.length - 1] / 2);
      // the side of a painted bridge is in its paint
      const coat = hung.find((h) => h.r.paint && h.r.paint !== 'granite' && h.r.on(mx, my, 7))?.r, side = coat ? MAT[coat.paint!] : MAT.deckside, deep = coat && coat.kind === 'susp' && cl < 6 ? 3 : cl < 6 ? 1.2 : 0.5;
      for (const { p, z, s } of this.within(d, box)) {
        ribbon(st, p, w + (sw ? 2.4 : 0.8), sw ? MAT.sidewalk : side, z.map((v) => v - 0.06), 0, false, 0, deep, cl < 6 || coat ? side : null);
        ribbon(st, p, w, r.mat, z.map((v) => v + 0.05), r.rail ? 0 : infoOf(r), false, s[0] + s0(r));
      }
      this.piers(st, r, d, box, under, hung);
    }
    this.rigging(st, hung, box, false);
    for (const { way, d, rise } of ramps) {
      const r = way as Road, sw = !r.rail && r.cls >= 2 && r.cls <= 5 && !r.link, w = r.rail ? 3 : r.w;
      for (const { p, z, s } of this.within(d, box)) {
        ribbon(st, p, w + (sw ? 3.6 : 0.8), sw ? MAT.sidewalk : MAT.deckside, z.map((v) => v - 0.06), 0, false, 0, rise + 1);
        ribbon(st, p, w, r.rail ? MAT.rail : r.mat, z.map((v) => v + 0.05), r.rail ? 0 : infoOf(r), false, s[0] + s0(r));
      }
    }
    return { head: {}, s: { ...base.secs('b', x0 + 500, n0 + 500), ...ov.secs('o', x0 + 500, n0 + 500), ...st.secs('s', x0 + 500, n0 + 500), ...wa.secs('w', x0 + 500, n0 + 500) } };
  }

  /** f: the ground of sixteen square kilometres, for the distance. */
  async far(tx: number, ty: number): Promise<Out> {
    const SZ = 4000, x0 = tx * SZ, n0 = ty * SZ, f = this.f, box: Box = [Math.max(x0, f.x0), Math.max(n0, f.n0), Math.min(x0 + SZ, f.x1), Math.min(n0 + SZ, f.n1)], H = this.g.land; if (box[2] <= box[0] || box[3] <= box[1]) return { head: {}, s: {} };
    const [gt, roads] = await Promise.all([this.groundTiles(box, 12), this.roads(grow(box, REACH), 12, false)]), { deck } = decks(roads, this.g, box);
    const { land, inl } = this.landWater(box, gt, 6), main = roads.filter((r) => !r.rail && r.cls <= 4 && boxesMeet(r.bb, box)), hung = await this.hung(box);
    if (!land.length && !inl.length && !main.length && !hung.length) return { head: {}, s: {} };
    const base = new Mesh(), ov = new Mesh(), wa = new Mesh(), bx = [rectOf(box)];
    drape(base, land, x0, n0, SZ, 32, MAT.land, H); skirt(base, land, box, H, 7, MAT.seawall);
    drape(wa, inl.filter((r) => Math.abs(ringM2(r)) >= 3000), x0, n0, SZ, 32, MAT.water, this.g.level);
    const areas = gt.flatMap((t) => t.area.filter((a) => boxesMeet(a.bb, box))).map((a) => ({ a, o: AREA_ORDER.indexOf(a.c), m: areaOf(a.p) })).filter(({ a, m }) => (m > 4000 && !['parking', 'pitch', 'track', 'playground', 'pool'].includes(a.c)) || m > 15000 || !a.whole).sort((p, q) => p.o - q.o);
    for (const { a } of areas) drape(ov, meet(meet(unite(simplify(a.p, 8)), bx), land), x0, n0, SZ, 32, MAT[a.c], H, a.rnd);
    const zs = (c: Line) => { const z = new Float64Array(c.length / 2); for (let i = 0; i < z.length; i++) z[i] = this.g.height(c[2 * i], c[2 * i + 1]); return z; };
    // a bridge at the height it has close to, its line made plain only where that bends neither way
    const spans = (r: Road, w: number, mat: number, info: number) => { const d = deck.get(r); if (d) for (const { p, z } of this.within(d, box)) { const c: number[] = [], h: number[] = []; for (let i = 0, last = -1e9, s = 0; i < z.length; i++) { if (i) s += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); if (s - last < 45 && i < z.length - 1) continue; last = s; c.push(p[2 * i], p[2 * i + 1]); h.push(z[i]); } ribbon(base, Float64Array.from(c), w, mat, h, info, false); } };
    for (const r of main.sort((a, b) => b.cls - a.cls)) if (r.br) spans(r, r.w + (r.cls < 4 ? 2.5 : 1), r.mat, infoOf(r)); else for (const p of clipLine(simplifyLine(r.c, 4), box)) { const c = densify(p.c, 125); ribbon(ov, c, r.w + (r.cls < 4 ? 2.5 : 1), r.mat, zs(c), infoOf(r), false); }
    for (const r of roads) if (r.rail && r.len >= 40 && boxesMeet(r.bb, box)) if (r.br) spans(r, 4, MAT.rail, 0); else for (const p of clipLine(simplifyLine(r.c, 4), box)) { const c = densify(p.c, 125); ribbon(ov, c, 4, MAT.rail, zs(c), 0, false); }
    this.rigging(base, hung, box, true);
    return { head: {}, s: { ...base.secs('b', x0 + 2000, n0 + 2000), ...ov.secs('o', x0 + 2000, n0 + 2000), ...wa.secs('w', x0 + 2000, n0 + 2000) } };
  }

  // ------------------------------------------------------------------ buildings
  /** The buildings whose middle lies in a box, each put together from its pieces in the tiles it crosses. */
  private async buildings(box: Box): Promise<Bld[]> {
    const f = this.f, z = 14, keys = new Map<string, Promise<BTile>>(), add = (x: number, y: number) => { const k = x + '_' + y; if (!keys.has(k)) keys.set(k, this.src.buildings(x, y, z)); };
    for (const [x, y] of tilesOf(f, this.frame(grow(box, 60)), z)) add(x, y);
    const out: Bld[] = [], wide = grow(box, 400);
    for (let round = 0; ; round++) {
      const tiles = await Promise.all(keys.values()), by = new Map<string, { t: BTile; b: BPiece }[]>(), before = keys.size, parts = new Map<string, Part[]>(); out.length = 0;
      for (const t of tiles) for (const b of t.b) { const l = by.get(b.id); if (l) l.push({ t, b }); else by.set(b.id, [{ t, b }]); }
      for (const ps of by.values()) {
        const one = ps.length === 1, p = one ? ps[0].b.p : unite(ps.flatMap((q) => q.b.p)), bb = boundsOf(p); if (!boxesMeet(bb, wide)) continue;
        // a part waits for its building, which is cut where the part is and so brings the same tiles in
        if (ps[0].b.of) { const q = ps[0].b, l = parts.get(q.of); if (l) l.push({ p, h: q.h, fl: q.fl, lo: q.lo, roof: q.roof, rh: q.rh, mat: q.mat }); else parts.set(q.of, [{ p, h: q.h, fl: q.fl, lo: q.lo, roof: q.roof, rh: q.rh, mat: q.mat }]); continue; }
        let a = 0, cx = 0, cy = 0; for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const k = r[j].x * r[i].y - r[i].x * r[j].y; a += k; cx += (r[j].x + r[i].x) * k; cy += (r[j].y + r[i].y) * k; }
        if (Math.abs(a) < 1) continue; const x = cx / (3 * a) / S, n = cy / (3 * a) / S;
        // a piece that reaches the edge of its tile's margin goes on in the next tile: read that one too, if the building may be ours
        if (round < 3 && x > wide[0] && x < wide[2] && n > wide[1] && n < wide[3]) for (const { t, b } of ps) { if (b.cut & 1) add(t.x - 1, t.y); if (b.cut & 2) add(t.x + 1, t.y); if (b.cut & 4) add(t.x, t.y - 1); if (b.cut & 8) add(t.x, t.y + 1); }
        if (x < box[0] || x >= box[2] || n < box[1] || n >= box[3]) continue;
        const b = ps[0].b; out.push({ col: b.col, id: b.id, p, h: b.h, fl: b.fl, lo: b.lo, roof: b.roof, rh: b.rh, mat: b.mat, cls: b.cls, sub: b.sub, name: b.name, x, n, area: a / 2 / (S * S), parts: [] });
      }
      for (const b of out) b.parts = parts.get(b.id) ?? [];
      if (keys.size === before) break;
    }
    return out.sort((a, b) => a.x - b.x || a.n - b.n);
  }
  private style(town: boolean, h: number, area: number, cls: string, sub: string, r: number): string {
    if (['industrial', 'warehouse', 'factory', 'hangar', 'farm_auxiliary', 'barn', 'cowshed', 'shed'].includes(cls) || sub === 'industrial' || sub === 'agricultural') return 'industrial';
    if (['church', 'cathedral', 'chapel', 'abbey', 'castle', 'civic', 'government', 'library', 'museum', 'courthouse', 'university', 'college', 'school', 'hospital', 'public', 'train_station'].includes(cls) || ['civic', 'religious', 'education', 'medical'].includes(sub)) return ['church', 'cathedral', 'chapel', 'abbey', 'castle', 'courthouse', 'museum'].includes(cls) ? 'stone' : h > 16 && r < 0.4 ? 'modern' : 'civic';
    if (h > 22) return r < 0.5 ? 'modern' : r < 0.8 ? 'glass' : 'stone';
    if (town) { if (area > 1200 && h < 13) return r < 0.4 ? 'industrial' : 'modern'; if (h > 11) return r < 0.45 ? 'stone' : r < 0.75 ? 'brick' : 'modern'; return r < 0.55 ? 'wood' : r < 0.82 ? 'stone' : 'brick'; }
    if (area > 900 && h < 11) return r < 0.7 ? 'industrial' : 'concrete';
    if (h < 12 && area < 450) return r < 0.88 ? 'wood' : 'stone';
    return r < 0.5 ? 'stone' : r < 0.8 ? 'modern' : 'brick';
  }
  /** The height a building stands to: what is recorded, or what its floors, its kind or its size suggest. */
  private tall(b: Bld): number {
    let h: number | null = b.h != null && b.h > 2 ? b.h : null; if (h == null && b.fl) h = b.fl * 3.2 + 1.2;
    if (h == null) {
      const t = b.name + ' ' + b.cls;
      if (/windmill|lighthouse/i.test(b.name)) h = 21; else if (/cathedral|church|abbey/i.test(t)) h = 19; else if (/castle/i.test(t)) h = 16; else if (['hospital', 'university', 'college', 'hotel'].includes(b.cls)) h = 14;
      else if (['industrial', 'warehouse', 'retail', 'supermarket', 'commercial'].includes(b.cls)) h = b.area < 1200 ? 7.5 : 9.5;
      else if (b.area < 45) h = 3.3; else if (b.area < 600) h = 4.2 + rnd01(b.x, b.n) * 1.2; else if (b.area < 1500) h = 6; else h = 8;
    }
    return Math.min(600, Math.max(2.6, h));
  }
  /** Walls and a flat roof on a footprint: x, n, z for each corner, and triangles. */
  private extrude(p: Poly, z0: number, z1: number, below = 4, under = false): { v: number[]; i: number[] } {
    const v: number[] = [], i: number[] = []; let n = 0;
    for (const r of [p.outer, ...p.holes]) {
      const k = r.length; for (const q of r) v.push(q.x / S, q.y / S, z0 - below); for (const q of r) v.push(q.x / S, q.y / S, z1);
      for (let a = 0; a < k; a++) { const j = (a + 1) % k; i.push(n + a, n + j, n + k + a, n + j, n + k + j, n + k + a); } n += 2 * k;
    }
    const { v: c, t } = triangulate(p); for (let q = 0; q < c.length; q += 2) v.push(c[q], c[q + 1], z1); for (const x of t) i.push(x + n);
    if (under) { n += c.length / 2; for (let q = 0; q < c.length; q += 2) v.push(c[q], c[q + 1], z0 - below); for (const x of t) i.push(x + n); }
    return { v, i };
  }
  /** A roof that draws in to a point or a rounded top: rings of the outline, each smaller and higher than the last, and the tip. */
  private taper(ring: { x: number; y: number }[], z0: number, z1: number, shape: string): { v: number[]; i: number[] } {
    const k = ring.length, v: number[] = [], i: number[] = []; let cx = 0, cy = 0; for (const q of ring) { cx += q.x / S; cy += q.y / S; } cx /= k; cy /= k;
    const steps: [number, number][] = shape === 'pyramidal' ? [[1, 0]] : shape === 'onion' ? [[1, 0], [1.22, 0.16], [1.12, 0.36], [0.72, 0.58], [0.3, 0.76], [0.08, 0.9]] : [[1, 0], [0.94, 0.34], [0.77, 0.64], [0.5, 0.87], [0.2, 0.98]];
    for (const [s, f] of steps) for (const q of ring) v.push(cx + (q.x / S - cx) * s, cy + (q.y / S - cy) * s, z0 + (z1 - z0) * f);
    for (let l = 0; l + 1 < steps.length; l++) for (let a = 0; a < k; a++) { const j = (a + 1) % k, u = l * k, w = u + k; i.push(u + a, u + j, w + a, u + j, w + j, w + a); }
    const u = (steps.length - 1) * k, tip = v.length / 3; v.push(cx, cy, z1); for (let a = 0; a < k; a++) i.push(u + a, u + (a + 1) % k, tip);
    return { v, i };
  }
  /** A block as the engine draws it: walls, with an underside where it stands on nothing, and its roof, which is given apart when it is a shape of its own. */
  private solid(s: Solid, plain: boolean): { v: number[]; i: number[]; cap: { v: number[]; i: number[] } | null } | null {
    const foot = plain ? this.mid(s.poly, s.area) : { outer: simplifyRing(s.poly.outer, 0.35), holes: s.poly.holes }; if (!foot || foot.outer.length < 3) return null;
    const air = s.lo > 0.5, zb = s.z0 + (air ? s.lo : 0), below = air ? 0 : plain ? 3 : 4, zt = s.z0 + s.top, o = obb(foot.outer), span = zt - zb;
    if (o && !foot.holes.length && (s.roof === 'pyramidal' || s.roof === 'dome' || s.roof === 'onion' || s.roof === 'spherical') && s.area / o.area > 0.5) {
      const rh = Math.min(span, s.rh || (s.roof === 'onion' ? o.b : o.b * 0.5)), eave = zt - rh, cap = this.taper(foot.outer, eave, zt, s.roof);
      return eave - zb > 0.3 ? { ...this.extrude(foot, zb, eave, below, air), cap } : { v: [], i: [], cap };
    }
    if (o && !foot.holes.length && (s.roof === 'gabled' || s.roof === 'hipped' || s.roof === 'half-hipped' || s.roof === 'gambrel' || s.roof === 'saltbox') && s.area / o.area > 0.8 && o.b > 3) {
      const rh = Math.min(span - 0.5, s.rh || Math.min(o.b * 0.38, 4.5)); if (rh > 0.6) return { ...this.gable(o.c, zb, zt - rh, zt, s.roof === 'hipped' ? Math.min(0.4, (o.b / o.a) * 0.5) : 0, below), cap: null };
    }
    return { ...this.extrude(foot, zb, zt, below, air), cap: null };
  }
  private gable(c: [number, number][], z0: number, eave: number, ridge: number, hip: number, below = 4): { v: number[]; i: number[] } {
    let m1 = [(c[1][0] + c[2][0]) / 2, (c[1][1] + c[2][1]) / 2], m2 = [(c[3][0] + c[0][0]) / 2, (c[3][1] + c[0][1]) / 2]; const d = [m2[0] - m1[0], m2[1] - m1[1]];
    m1 = [m1[0] + d[0] * hip, m1[1] + d[1] * hip]; m2 = [m2[0] - d[0] * hip, m2[1] - d[1] * hip];
    const v: number[] = [], i: number[] = []; for (const q of c) v.push(q[0], q[1], z0 - below); for (const q of c) v.push(q[0], q[1], eave); v.push(m1[0], m1[1], ridge, m2[0], m2[1], ridge);
    for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; i.push(k, j, 4 + k, j, 4 + j, 4 + k); } i.push(4, 5, 8, 4, 8, 9, 6, 7, 9, 6, 9, 8, 5, 6, 8, 7, 4, 9);
    return { v, i };
  }
  private rectPoly(c: [number, number][]): Poly { return { outer: c.map(([x, y]) => ({ x: Math.round(x * S), y: Math.round(y * S) })), holes: [] }; }
  /** A building's simple form, for the middle and far distance: its box, or its outline made plain. */
  private mid(foot: Poly, area: number): Poly | null {
    const o = obb(foot.outer); if (!o) return null; if (area / Math.max(o.area, 1) > 0.72 || area < 350) return this.rectPoly(o.c);
    const s = simplifyRing(foot.outer, 2.5); return s.length >= 3 ? { outer: s, holes: [] } : this.rectPoly(o.c);
  }
  /** What a building is built of: its footprint, or the parts the map gives it (and what of the footprint they leave uncovered), with a box for each piece of the footprint. */
  private solids(b: Bld): { list: Solid[]; boxes: { bb: Box; z0: number; top: number }[] } {
    const g = this.g, h = this.tall(b), r = rnd01(b.x, b.n), town = g.town(b.x, b.n), list: Solid[] = [], boxes: { bb: Box; z0: number; top: number }[] = [], polys = polysOf(b.p);
    const foot = (poly: Poly) => g.foot([poly.outer, ...poly.holes].flat().map((q) => [q.x / S, q.y / S]));
    const m2 = (poly: Poly) => ringM2(poly.outer) + poly.holes.reduce((s, q) => s + ringM2(q), 0), bbOf = (poly: Poly): Box => { const [x0, n0, x1, n1] = boundsOf([poly.outer]); return [x0, n0, x1, n1]; };
    const sty = (hh: number, area: number, mat: string) => STY[WALLS[mat] ?? this.style(town, hh, area, b.cls, b.sub, r)];
    if (!b.parts.length) {
      for (const poly of polys) { const z0 = foot(poly), area = m2(poly), st = sty(h, area, b.mat); list.push({ poly, z0, lo: 0, top: h, wall: h, sty: st, r, area, roof: b.roof, rh: b.rh, part: false }); boxes.push({ bb: bbOf(poly), z0, top: z0 + (st ? h : h * 0.9) }); }
      return { list, boxes };
    }
    // every part stands on the one foot and shares the one kind of wall, so that a tower and its podium read as a building
    let z0 = Infinity; for (const poly of polys) z0 = Math.min(z0, foot(poly));
    const raw: { p: Part; lo: number; top: number }[] = []; let high = 0, floor = Infinity;
    for (const p of b.parts) {
      const top = Math.min(600, p.h != null && p.h > 0.5 ? p.h : p.fl ? p.fl * 3.2 + 1.2 : h), lo = Math.min(p.lo, 590); if (top - lo < 0.4) continue;
      raw.push({ p, lo, top }); high = Math.max(high, top); floor = Math.min(floor, lo > 0.5 ? lo : top);
    }
    if (!raw.length) { b.parts = []; return this.solids(b); }
    const base = sty(high, b.area, b.mat);
    for (const { p, lo, top } of raw) for (const poly of polysOf(p.p)) { const area = m2(poly); if (area < 1) continue; list.push({ poly, z0, lo, top, wall: high, sty: p.mat in WALLS ? STY[WALLS[p.mat]] : base, r, area, roof: p.roof, rh: p.rh, part: true }); }
    // what the parts leave of the footprint stands as high as the lowest of them, and no higher than the building
    const rest = less(b.p, unite(raw.flatMap((q) => q.p.p)));
    if (areaOf(rest) > Math.max(20, b.area * 0.05)) for (const poly of polysOf(rest)) { const area = m2(poly); if (area >= 8) list.push({ poly, z0, lo: 0, top: Math.max(2.6, Math.min(h, floor)), wall: high, sty: base, r, area, roof: '', rh: 0, part: true }); }
    for (const poly of polys) boxes.push({ bb: bbOf(poly), z0, top: z0 + high });
    return { list, boxes };
  }

  /** b, m and t of one square kilometre: buildings in full and in plain, trees and street lamps. They share their inputs, so they are made together. */
  async block(tx: number, ty: number): Promise<{ b: Out; m: Out; t: Out }> {
    const x0 = tx * TILE, n0 = ty * TILE, ox = x0 + 500, on = n0 + 500, box: Box = [x0, n0, x0 + TILE, n0 + TILE], g = this.g;
    const [blds, gt, { roads, deck }, hung] = await Promise.all([this.buildings(box), this.groundTiles(box, 13), this.crossings(tx, ty), this.hung(box)]), towers = Builder.towers(hung);
    const B = new BMesh(ox, on), M = new BMesh(ox, on), names = new Map<string, number>(), info: number[] = [], foot: Paths = [];
    for (const b of blds) {
      if (b.area < 12) continue; for (const r of b.p) foot.push(r);
      const { list, boxes } = this.solids(b); let k = 0; if (b.name) { k = names.get(b.name) ?? 0; if (!k) names.set(b.name, k = names.size + 1); }
      for (const { bb, z0, top } of boxes) info.push(Math.round((bb[0] - ox) * 4), Math.round((bb[1] - on) * 4), Math.round((bb[2] - ox) * 4), Math.round((bb[3] - on) * 4), Math.round(z0 * 4), Math.round(top * 4), k);
      if (towers.has(b.id)) continue;   // drawn with the bridge
      for (const s of list) {
        const { poly, z0, top: h, sty, r, area } = s, o = obb(poly.outer); if (!o) continue;
        if (s.part || SHAPED.has(s.roof)) {
          // a block the map describes: built as it is described, and in plain for the middle distance when it is large enough to be seen there
          const full = this.solid(s, false); if (full) { if (full.v.length) B.add(full.v, z0, sty, r, full.i, z0 + s.wall); if (full.cap) B.add(full.cap.v, z0, sty, r, full.cap.i, z0 + s.wall, ROOFED); }
          const far = s.area >= 20 || !s.part ? this.solid(s, true) : null; if (far) { if (far.v.length) M.add(far.v, z0, sty, r, far.i, z0 + s.wall); if (far.cap) M.add(far.cap.v, z0, sty, r, far.cap.i, z0 + s.wall, ROOFED); }
          continue;
        }
        if ((sty === 0 || sty === 1 || sty === 3) && area < 500 && area / o.area > 0.58 && h > 4 && h < 14.5 && o.b > 3.8) {
          let rise = Math.min(o.b * 0.38, h * 0.38, 3.6) * (0.65 + r * 0.35); rise = Math.min(rise, Math.max(1, h - 2.6)); const hip = r < 0.65 ? 0 : Math.min(0.28, (o.b / o.a) * 0.38);
          if (area / o.area > 0.82) { const { v, i } = this.gable(o.c, z0, z0 + h - rise, z0 + h, hip); B.add(v, z0, sty, r, i, z0 + h); }
          else {
            const ps = simplifyRing(poly.outer, 0.6), w = this.extrude({ outer: ps, holes: poly.holes }, z0, z0 + h - rise), mx = (o.c[0][0] + o.c[1][0] + o.c[2][0] + o.c[3][0]) / 4, my = (o.c[0][1] + o.c[1][1] + o.c[2][1] + o.c[3][1]) / 4;
            const top = this.gable(o.c.map(([x, y]) => [x * 0.86 + mx * 0.14, y * 0.86 + my * 0.14] as [number, number]), z0, z0 + h - rise - 0.1, z0 + h, hip), nv = w.v.length / 3;
            B.add(w.v.concat(top.v), z0, sty, r, w.i.concat(top.i.map((q) => q + nv)), z0 + h);
          }
        } else { const { v, i } = this.extrude({ outer: simplifyRing(poly.outer, 0.35), holes: poly.holes }, z0, z0 + h); B.add(v, z0, sty, r, i, z0 + h); }
        const mp = this.mid(poly, area), top = z0 + (sty ? h : h * 0.9); if (mp) { const { v, i } = this.extrude(mp, z0, top, 3); M.add(v, z0, sty, r, i, top); }
      }
    }
    const nl: string[] = ['']; for (const [k, v] of names) nl[v] = k;
    const bOut: Out = B.n ? { head: { names: nl }, s: { ...B.secs(), info: Int16Array.from(info, (v) => Math.max(-32767, Math.min(32767, v))) } } : { head: {}, s: {} };

    // ---- trees: the trees the map holds, and a scatter of them through woods and parks, clear of buildings, water and roads
    const pts: number[] = [], bx = [rectOf(box)], areas = gt.flatMap((t) => t.area.filter((a) => boxesMeet(a.bb, box)));
    for (const t of gt) for (const [x, n, h] of t.tree) if (x >= box[0] && x < box[2] && n >= box[1] && n < box[3]) pts.push(x - x0, n - n0, Math.min(26, Math.max(3, h || 7.5 + rnd01(x, n) * 6.5)));
    const canopy = areas.filter((a) => a.c in CANOPY);
    if (canopy.length) {
      const kg: Grid = { x0, n0, cell: 4, w: 250, h: 250 }, kill = new Uint8Array(250 * 250); fill(kill, kg, foot, 1);
      for (const t of gt) { for (const w of t.water) if (boxesMeet(w.bb, box)) fill(kill, kg, w.p, 1); for (const r of t.run) stamp(kill, kg, r.c, r.w / 2 + 30, 1); }
      for (const a of areas) if (['aerodrome', 'pitch', 'apron', 'beach', 'parking'].includes(a.c)) fill(kill, kg, a.p, 1);
      for (const r of roads) if (boxesMeet(r.bb, box)) { if (r.rail) stamp(kill, kg, r.c, 5, 1); else if (r.cls <= 5) stamp(kill, kg, r.c, r.w / 2 + 2.5, 1); }
      const rand = rng((tx + 500) * 1009 + ty + 500);
      scatter: for (const a of canopy) {
        const step = CANOPY[a.c], q = meet(a.p, bx); if (areaOf(q) < step * step * 0.4) continue; const [bx0, bn0, bx1, bn1] = boundsOf(q);
        for (let y = bn0 + step * 0.5; y < bn1; y += step) for (let x = bx0 + step * 0.5; x < bx1; x += step) {
          const px = x + (rand() * 2 - 1) * step * 0.38, py = y + (rand() * 2 - 1) * step * 0.38, th = (a.c === 'wood' ? 8.5 : a.c !== 'scrub' ? 6.5 : 4.2) + rand() * (a.c === 'wood' ? 6.5 : 4);
          if (px < box[0] || px >= box[2] || py < box[1] || py >= box[3] || !inside(q, px, py) || kill[Math.min(249, Math.floor((py - n0) / 4)) * 250 + Math.min(249, Math.floor((px - x0) / 4))]) continue;
          pts.push(px - x0, py - n0, th); if (pts.length >= 3200 * 3) break scatter;
        }
      }
    }
    const tr = new Int16Array((pts.length / 3) * 4), c16 = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v)));
    for (let i = 0; i < pts.length / 3; i++) { tr[4 * i] = c16((pts[3 * i] - 500) * 16); tr[4 * i + 1] = c16(g.height(pts[3 * i] + x0, pts[3 * i + 1] + n0) * 16); tr[4 * i + 2] = c16(-(pts[3 * i + 1] - 500) * 16); tr[4 * i + 3] = Math.max(20, Math.min(350, Math.round(pts[3 * i + 2] * 10))); }
    // ---- lamps: the ones the map holds, and more along the streets of a town, so that built-up places glow at night
    const lamps: number[] = []; for (const t of gt) for (const [x, n] of t.lamp) if (x >= box[0] && x < box[2] && n >= box[1] && n < box[3] && !g.wet(x, n)) lamps.push(x, n, g.height(x, n));
    for (const r of roads) {
      if (r.rail || r.cls > 5 || r.link || r.len < 15 || !boxesMeet(r.bb, box)) continue; const [mx, my] = pointAt(r.c, r.s, r.len / 2); if (!g.town(mx, my)) continue;
      const on = deck.get(r), step = r.cls <= 3 ? 44 : 56; for (let d = step * 0.5; d < r.len; d += step) { const [x, n] = pointAt(r.c, r.s, d); if (x >= box[0] && x < box[2] && n >= box[1] && n < box[3]) lamps.push(x, n, on ? heightOn(on, d) : g.height(x, n)); }
    }
    const nlamp = Math.min(1200, lamps.length / 3), la = new Int16Array(nlamp * 4); for (let i = 0; i < nlamp; i++) { la[4 * i] = c16((lamps[3 * i] - ox) * 16); la[4 * i + 1] = c16(lamps[3 * i + 2] * 16); la[4 * i + 2] = c16(-(lamps[3 * i + 1] - on) * 16); }
    const ts: Sections = {}; if (tr.length) ts.t = tr; if (la.length) ts.l = la;
    return { b: bOut, m: { head: {}, s: M.secs() }, t: { head: tr.length ? { ord: 1 } : {}, s: ts } };
  }

  /** l: the skyline of sixteen square kilometres: every building of some height or size, in its plain form. */
  async skyline(tx: number, ty: number): Promise<Out> {
    const SZ = 4000, f = this.f, box: Box = [Math.max(tx * SZ, f.x0), Math.max(ty * SZ, f.n0), Math.min(tx * SZ + SZ, f.x1), Math.min(ty * SZ + SZ, f.n1)]; if (box[2] <= box[0] || box[3] <= box[1]) return { head: {}, s: {} };
    const L = new BMesh(tx * SZ + 2000, ty * SZ + 2000);
    const towers = Builder.towers(await this.hung(box));
    for (const b of await this.buildings(box)) {
      if (b.area < 12 || towers.has(b.id)) continue;
      for (const s of this.solids(b).list) {
        const { poly, z0, top: h, sty, r, area } = s;
        if (s.part || SHAPED.has(s.roof)) { if (!(area >= 60 && (h > 10 || area > 320))) continue; const far = this.solid(s, true); if (far) { if (far.v.length) L.add(far.v, z0, sty, r, far.i, z0 + s.wall); if (far.cap) L.add(far.cap.v, z0, sty, r, far.cap.i, z0 + s.wall, ROOFED); } continue; }
        const top = z0 + (sty ? h : h * 0.9); if (!(top - z0 > 10 || area > 320)) continue; const mp = this.mid(poly, area); if (mp) { const { v, i } = this.extrude(mp, z0, top, 3); L.add(v, z0, sty, r, i, top); }
      }
    }
    return { head: {}, s: L.secs() };
  }
}
export { lineLength };
