/**
 * Overture Maps, read in place: one PMTiles archive a theme in Overture's public bucket, a tile at a time by HTTP range request
 * (the archives send Access-Control-Allow-Origin: *). A tile's features are turned into the frame's metres here and kept
 * for the engine tiles around it. What a feature is (a park, a pier, a bridge) is told as cities/tampa/bake/osm_extract.py
 * and streaming/stream_inputs.py tell it, from the OpenStreetMap tags Overture keeps in source_tags.
 */
import { PMTiles, FetchSource } from 'pmtiles';
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { type Box, type Frame, toX, toN, txToLon, tyToLat, boxOf, tilesOf } from './frame.ts';
import { amend, boardwalkIn } from '../../street/src/boardwalk/clearing.js';
import { type Line, type Paths, type Path, S, clipLine, boundsOf } from './poly.ts';
import { area as ringArea } from 'clipper2-ts';
import { type Hung, UNSAID, unsaid } from './cables.ts';

export const RELEASE = '2026-11-18.0';
/** Where the archives are: Overture's own, unless the page keeps tiles of this place beside itself (tools/live_tiles.ts), which the net worker is then told.
 *  This is the address Overture publishes for reading them over HTTP (docs.overturemaps.org/examples/overture-tiles): a public bucket that answers a
 *  page on any site. The same files are behind tiles.overturemaps.org, but that host is the Overture Explorer's own and refuses pages on shared
 *  hosting addresses (*.vercel.app, *.netlify.app, *.pages.dev) with 403. Overture keeps a release for about two months: see RELEASE when this goes 404. */
export const SOURCE = { base: `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${RELEASE}/` };
/** How far a tile's features run past its edge, in tile units (Overture's tiles: 64 of 4096). */
const BUF = 64;
/** What has been read: tiles, their bytes as sent (compressed) and unpacked, and the time spent waiting. */
export const stats = { tiles: 0, wire: 0, bytes: 0, ms: 0, miss: 0, by: {} as Record<string, { tiles: number; wire: number }> };

const arch = new Map<string, PMTiles>();
/** One tile's bytes from Overture's archive, unpacked; nothing where the archive has no such tile. */
export async function direct(theme: string, z: number, x: number, y: number): Promise<Uint8Array | null> {
  let a = arch.get(theme);
  if (!a) {
    const f = new FetchSource(SOURCE.base + theme + '.pmtiles');
    // every range asked for is counted, which is what the tiles and their directories cost on the wire
    arch.set(theme, a = new PMTiles({ getKey: () => f.getKey(), getBytes: (o: number, l: number, sig?: AbortSignal, etag?: string) => { stats.wire += l; (stats.by[theme] ??= { tiles: 0, wire: 0 }).wire += l; return f.getBytes(o, l, sig, etag); } }));
  }
  const t0 = performance.now();
  for (let k = 0; ; k++) {
    try { const r = await a.getZxy(z, x, y); stats.ms += performance.now() - t0; if (!r?.data) { stats.miss++; return null; } stats.tiles++; (stats.by[theme] ??= { tiles: 0, wire: 0 }).tiles++; stats.bytes += r.data.byteLength; return new Uint8Array(r.data); }
    catch (e) { if (k === 2) throw e; await new Promise((ok) => setTimeout(ok, 600 * (k + 1))); }
  }
}
/** Where tiles come from. A page with several workers points this at the one that does the fetching, so no tile is fetched twice. */
export const net = { get: direct };
async function raw(theme: string, z: number, x: number, y: number): Promise<VectorTile | null> { const b = await net.get(theme, z, x, y); return b ? new VectorTile(new PbfReader(b)) : null; }

interface At { f: Frame; z: number; x: number; y: number; ext: number }
const px = (a: At, u: number) => toX(a.f, txToLon(a.x + u / a.ext, a.z)), py = (a: At, v: number) => toN(a.f, tyToLat(a.y + v / a.ext, a.z));
/** A feature's rings as paths of the frame: outer rings counter-clockwise, holes clockwise. cut says which edges of the tile's buffer it reaches (1 west, 2 east, 4 north, 8 south). */
function polygon(a: At, ft: VectorTileFeature): { p: Paths; cut: number; whole: boolean } {
  const p: Paths = []; let cut = 0, whole = true, first = 0;
  for (const ring of ft.loadGeometry()) {
    let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j].x - ring[i].x) * (ring[i].y + ring[j].y);
    const out: Path = []; let lx = NaN, ly = NaN;
    for (const q of ring) {
      if (q.x <= -BUF + 1) cut |= 1; if (q.x >= a.ext + BUF - 1) cut |= 2; if (q.y <= -BUF + 1) cut |= 4; if (q.y >= a.ext + BUF - 1) cut |= 8; if (q.x < 0 || q.y < 0 || q.x > a.ext || q.y > a.ext) whole = false;
      const X = Math.round(px(a, q.x) * S), Y = Math.round(py(a, q.y) * S); if (X !== lx || Y !== ly) out.push({ x: X, y: Y }); lx = X; ly = Y;
    }
    if (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
    if (out.length < 3) continue;
    // a feature's first ring is an outer one, and every ring that turns the same way in the tile is too; in the frame an outer ring runs counter-clockwise
    if (!first) first = Math.sign(s) || 1;
    const outer = Math.sign(s) === first, pos = ringArea(out) > 0; if (outer !== pos) out.reverse(); p.push(out);
  }
  return { p, cut, whole };
}
/** A feature's lines cut at the tile's own edge, in metres, each with whether its two ends are cuts. */
function lines(a: At, ft: VectorTileFeature): { c: Line; cutA: boolean; cutB: boolean }[] {
  const out: { c: Line; cutA: boolean; cutB: boolean }[] = [], E = a.ext, on = (u: number, v: number) => u < 1e-6 || v < 1e-6 || u > E - 1e-6 || v > E - 1e-6;
  for (const part of ft.loadGeometry()) {
    const t = new Float64Array(part.length * 2); part.forEach((q, i) => { t[2 * i] = q.x; t[2 * i + 1] = q.y; });
    for (const { c } of clipLine(t, [0, 0, E, E])) { const n = c.length, m = new Float64Array(n); for (let i = 0; i < n; i += 2) { m[i] = px(a, c[i]); m[i + 1] = py(a, c[i + 1]); } out.push({ c: m, cutA: on(c[0], c[1]), cutB: on(c[n - 2], c[n - 1]) }); }
  }
  return out;
}
const tags = (s: unknown): Record<string, string> => { if (typeof s !== 'string' || s.length < 3) return {}; try { return JSON.parse(s); } catch { return {}; } };
const num = (v: unknown): number | null => { const m = /[\d.]+/.exec(String(v ?? '')); if (!m) return null; const f = parseFloat(m[0]); return Number.isFinite(f) ? f : null; };
/** A bridge that hangs from cables, or a support of one (cables.ts makes towers and cables of them). */
function hungFrom(a: At, ft: VectorTileFeature, q: Record<string, any>, out: Hung) {
  const t = tags(q.source_tags), st = t['bridge:structure'] ?? '', kind = /suspension/.test(st) ? 'susp' as const : /cable-stayed/.test(st) ? 'stay' as const : null, prop = q.class === 'bridge_support'; if (!kind && !prop) return;
  const col = t.colour ?? t['bridge:colour'] ?? t['building:colour'] ?? t.color ?? '';
  for (const ring of ft.loadGeometry()) {
    const pts = ring.map((p) => [Math.round(px(a, p.x) * 10) / 10, Math.round(py(a, p.y) * 10) / 10] as [number, number]); if (ft.type === 3 && pts.length > 3) pts.pop(); if (pts.length < 2) continue;
    if (prop) out.prop.push({ id: String(q.id), h: typeof q.height === 'number' ? q.height : num(t.height) ?? 0, pylon: t['bridge:support'] === 'pylon', col, pts });
    else out.span.push({ id: String(q.id), kind: kind!, name: q['@name'] ?? '', col, area: ft.type === 3, cut: ring.some((p) => p.x < 0 || p.y < 0 || p.x > a.ext || p.y > a.ext), pts });
    if (ft.type === 3) break;   // the outline alone
  }
}
/** A repeatable number 0..255 from a feature's id, so that the pieces of one area in two tiles take the same shade. */
const shade = (id: unknown) => { const s = String(id ?? ''); let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return (h >>> 0) % 256; };

// ---------------------------------------------------------------- buildings
/** A building, or a part of one (a tower on its podium, a setback, a spire): `of` names the building a part belongs to, `has` marks a building that has parts.
 *  lo is the height its walls start at, roof and rh the shape of its roof and how tall that is, mat what its walls are made of. */
export interface BPiece { col: string; id: string; p: Paths; cut: number; h: number | null; fl: number | null; cls: string; sub: string; name: string; of: string; has: boolean; lo: number; roof: string; rh: number; mat: string }
export interface BTile { x: number; y: number; box: Box; b: BPiece[] }
// ---------------------------------------------------------------- roads and rails
export interface Flag { values: string[]; between?: [number, number] }
export interface RPiece { id: string; c: Line; cutA: boolean; cutB: boolean; rail: string; cls: string; link: boolean; sub: string; flags: Flag[]; /** which level it runs on, where that is not the ground's */ levels: { value: number; between?: [number, number] }[]; name: string; /** driven one way: along its line (1) or against it (-1) */ one?: 1 | -1 }
export interface TTile { x: number; y: number; box: Box; r: RPiece[] }
// ---------------------------------------------------------------- land, water and what stands on them
export interface Area { p: Paths; bb: Box; c: string; rnd: number; whole: boolean }
export interface Strand { beach: Paths[]; pier: Paths[]; /** those of the piers that have a deck: no breakwater, quay or groyne */ deck?: Paths[] }
export interface Water { p: Paths; bb: Box; sea: boolean; whole: boolean; name: string }
export interface GTile { x: number; y: number; box: Box; area: Area[]; water: Water[]; pier: { p: Paths; bb: Box; deck: boolean }[]; tree: [number, number, number][]; lamp: [number, number][]; run: { c: Line; kind: 'runway' | 'taxiway'; w: number }[]; hung: Hung }

const AREA: [string, string, string | null][] = [['leisure', 'park', 'park'], ['leisure', 'garden', 'park'], ['leisure', 'golf_course', 'golf'], ['leisure', 'pitch', 'pitch'], ['leisure', 'track', 'track'], ['leisure', 'playground', 'playground'],
  ['leisure', 'nature_reserve', 'reserve'], ['leisure', 'dog_park', 'park'], ['leisure', 'swimming_pool', 'pool'], ['leisure', 'marina', null], ['leisure', 'stadium', 'campus'],
  ['landuse', 'grass', 'grass'], ['landuse', 'recreation_ground', 'park'], ['landuse', 'village_green', 'park'], ['landuse', 'meadow', 'grass'], ['landuse', 'forest', 'wood'], ['landuse', 'cemetery', 'cemetery'],
  ['landuse', 'residential', 'residential'], ['landuse', 'commercial', 'commercial'], ['landuse', 'retail', 'commercial'], ['landuse', 'industrial', 'industrial'], ['landuse', 'railway', 'railyard'], ['landuse', 'construction', 'construction'], ['landuse', 'brownfield', 'construction'],
  ['landuse', 'farmland', 'grass'], ['landuse', 'pasture', 'grass'], ['landuse', 'orchard', 'wood'], ['landuse', 'peat_cutting', 'wetland'], ['landuse', 'quarry', 'rock'], ['landuse', 'religious', 'campus'], ['landuse', 'education', 'campus'],
  ['natural', 'wood', 'wood'], ['natural', 'scrub', 'scrub'], ['natural', 'grassland', 'grass'], ['natural', 'heath', 'scrub'], ['natural', 'moor', 'scrub'], ['natural', 'fell', 'scrub'], ['natural', 'wetland', 'wetland'], ['natural', 'mud', 'wetland'], ['natural', 'beach', 'beach'], ['natural', 'sand', 'beach'], ['natural', 'bare_rock', 'rock'], ['natural', 'scree', 'rock'], ['natural', 'shingle', 'beach'],
  ['amenity', 'parking', 'parking'], ['amenity', 'university', 'campus'], ['amenity', 'college', 'campus'], ['amenity', 'school', 'campus'], ['amenity', 'hospital', 'campus'], ['amenity', 'grave_yard', 'cemetery'],
  ['aeroway', 'aerodrome', 'aerodrome'], ['aeroway', 'apron', 'apron'], ['place', 'square', 'plaza'], ['highway', 'pedestrian', 'plaza'], ['highway', 'footway', 'plaza']];
function areaClass(t: Record<string, string>): string | null { for (const [k, v, c] of AREA) if (t[k] === v) return c; return null; }
export const RAIL: Record<string, string> = { standard_gauge: 'rail', subway: 'subway', light_rail: 'light_rail', tram: 'tram', narrow_gauge: 'narrow_gauge', funicular: 'rail', monorail: 'light_rail' };

/** Whether a road is driven one way: one of its two headings is closed to everyone, over most of it. */
export function oneWay(s: unknown): 1 | -1 | undefined {
  if (typeof s !== 'string' || !s.includes('heading')) return; let l: any[] = []; try { l = JSON.parse(s); } catch { return; }
  for (const r of l) { const w = r?.when; if (r?.access_type !== 'denied' || !w?.heading || Object.keys(w).length > 1 || (r.between && r.between[1] - r.between[0] < 0.5)) continue; return w.heading === 'backward' ? 1 : -1; }
}

export class Source {
  private kept = new Map<string, Promise<unknown>>();
  /** parts: whether a building's parts are read, or every building is left as its footprint alone. */
  constructor(private f: Frame, private cap = 90, private parts = true) {}
  private keep<T>(key: string, make: () => Promise<T>): Promise<T> {
    let p = this.kept.get(key) as Promise<T> | undefined;
    if (p) { this.kept.delete(key); this.kept.set(key, p); return p; }
    p = make(); this.kept.set(key, p); p.catch(() => this.kept.delete(key));
    if (this.kept.size > this.cap) this.kept.delete(this.kept.keys().next().value!);
    return p;
  }
  /** The hung bridges of a place whose own tiles leave them out (tools/live_bridges.ts), or nothing where the tiles have them. */
  private apart: Hung | null = null;
  setHung(h: Hung | null) { this.apart = h; }
  /** The pieces of hung bridges about a box, each bridge followed into the tiles it runs on into. */
  async hung(box: Box): Promise<Hung> {
    if (this.apart) return this.apart; const have = new Map<string, GTile>(), out: Hung = { span: [], prop: [] }; let want = tilesOf(this.f, box, 13);
    for (const u of UNSAID) { const x = toX(this.f, u.at[1]), n = toN(this.f, u.at[0]); if (x > box[0] - 1500 && x < box[2] + 1500 && n > box[1] - 1500 && n < box[3] + 1500) for (const q of tilesOf(this.f, [x - 800, n - 800, x + 800, n + 800], 13)) if (!want.some((w) => w[0] === q[0] && w[1] === q[1])) want.push(q); }
    for (let round = 0; round < 5 && want.length && have.size < 20; round++) {
      await Promise.all(want.map(async ([x, y]) => have.set(x + '_' + y, await this.ground(x, y, 13)))); const more = new Map<string, [number, number]>();
      for (const t of have.values()) for (const s of t.hung.span) if (s.cut) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of s.pts) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } for (const q of tilesOf(this.f, [a - 5, b - 5, c + 5, d + 5], 13)) if (!have.has(q[0] + '_' + q[1])) more.set(q[0] + '_' + q[1], q); }
      want = [...more.values()];
    }
    const seen = new Set<string>(); for (const t of have.values()) { out.span.push(...t.hung.span); for (const p of t.hung.prop) { const k = p.id + Math.round(p.pts[0][0]) + '_' + Math.round(p.pts[0][1]); if (!seen.has(k)) { seen.add(k); out.prop.push(p); } } }
    out.span.push(...unsaid(out.prop, (lat, lon) => [toX(this.f, lon), toN(this.f, lat)])); return out;
  }
  has(kind: string, z: number, x: number, y: number) { return this.kept.has(`${kind}/${z}/${x}/${y}`); }

  buildings(x: number, y: number, z = 14): Promise<BTile> {
    return this.keep(`b/${z}/${x}/${y}`, async () => {
      const vt = await raw('buildings', z, x, y), out: BTile = { x, y, box: boxOf(this.f, z, x, y), b: [] }, walk = boardwalkIn(this.f.lat0, this.f.lon0, this.f.half * 1000 + 6000);
      for (const l of [vt?.layers.building, this.parts ? vt?.layers.building_part : undefined]) {
        if (!l) continue; const a: At = { f: this.f, z, x, y, ext: l.extent }, part = l.name === 'building_part';
        for (let i = 0; i < l.length; i++) {
          const ft = l.feature(i), q = ft.properties as Record<string, any>; if (ft.type !== 3 || q.is_underground || (part && typeof q.building_id !== 'string')) continue;
          const { p, cut } = polygon(a, ft); if (!p.length) continue;
          if (walk && !amend(q, part ? q.building_id : q.id, [p[0].map((v) => [v.x / S, -v.y / S])], walk, (r: [number, number][]) => { p[0] = r.map(([x2, z2]) => ({ x: Math.round(x2 * S), y: Math.round(-z2 * S) })); })) continue;   // the Boardwalk's own model stands there (web/street/src/boardwalk)
          out.b.push({ col: q.class === 'bridge_structure' && typeof q.facade_color === 'string' ? q.facade_color : '', id: String(q.id), p, cut, h: typeof q.height === 'number' ? q.height : null, fl: typeof q.num_floors === 'number' ? q.num_floors : null, cls: part ? '' : q.class ?? '', sub: part ? '' : q.subtype ?? '', name: part ? '' : q['@name'] ?? '',
            of: part ? q.building_id : '', has: !part && this.parts && (q.has_parts === true || q.has_parts === 'true'), lo: typeof q.min_height === 'number' && q.min_height > 0 ? q.min_height : 0, roof: typeof q.roof_shape === 'string' ? q.roof_shape : '', rh: typeof q.roof_height === 'number' && q.roof_height > 0 ? q.roof_height : 0, mat: typeof q.facade_material === 'string' ? q.facade_material : '' });
        }
      }
      return out;
    });
  }
  roads(x: number, y: number, z = 14): Promise<TTile> {
    return this.keep(`t/${z}/${x}/${y}`, async () => {
      const vt = await raw('transportation', z, x, y), l = vt?.layers.segment, out: TTile = { x, y, box: boxOf(this.f, z, x, y), r: [] }; if (!l) return out;
      const a: At = { f: this.f, z, x, y, ext: l.extent };
      for (let i = 0; i < l.length; i++) {
        const ft = l.feature(i), q = ft.properties as Record<string, any>; if (ft.type !== 2) continue;
        const rail = q.subtype === 'rail' ? RAIL[q.class] ?? '' : ''; if (q.subtype !== 'road' && !rail) continue;
        let flags: Flag[] = []; const fs = q.subtype === 'road' ? q.road_flags : q.rail_flags; if (typeof fs === 'string') try { flags = JSON.parse(fs); } catch { /* none */ }
        let levels: RPiece['levels'] = []; if (typeof q.level_rules === 'string') try { levels = JSON.parse(q.level_rules); } catch { /* none */ }
        for (const g of lines(a, ft)) out.r.push({ id: String(q.id), ...g, rail, cls: q.class ?? '', link: q.subclass === 'link', sub: q.subclass ?? '', flags, levels, name: q['@name'] ?? '', one: rail ? undefined : oneWay(q.access_restrictions) });
      }
      return out;
    });
  }
  ground(x: number, y: number, z = 13): Promise<GTile> {
    return this.keep(`g/${z}/${x}/${y}`, async () => {
      const vt = await raw('base', z, x, y), out: GTile = { x, y, box: boxOf(this.f, z, x, y), area: [], water: [], pier: [], tree: [], lamp: [], run: [], hung: { span: [], prop: [] } }; if (!vt) return out;
      const at = (l: { extent: number }): At => ({ f: this.f, z, x, y, ext: l.extent });
      for (const name of ['land_use', 'land'] as const) {
        const l = vt.layers[name]; if (!l) continue; const a = at(l);
        for (let i = 0; i < l.length; i++) {
          const ft = l.feature(i), q = ft.properties as Record<string, any>;
          if (ft.type === 1) { if (q.class === 'tree') { const g = ft.loadGeometry()[0][0]; if (g.x >= 0 && g.y >= 0 && g.x < a.ext && g.y < a.ext) out.tree.push([px(a, g.x), py(a, g.y), /"height"/.test(q.source_tags ?? '') ? num(tags(q.source_tags).height) ?? 0 : 0]); } continue; }
          if (ft.type !== 3) continue;
          const t = tags(q.source_tags); let c = areaClass(t); if (c == null && q.class === 'pedestrian' && t.area === 'yes') c = 'plaza'; if (!c) continue;
          const { p, whole } = polygon(a, ft); if (p.length) out.area.push({ p, bb: boundsOf(p), c, rnd: shade(q.id), whole });
        }
      }
      const w = vt.layers.water;
      if (w) { const a = at(w); for (let i = 0; i < w.length; i++) {
        const ft = w.feature(i), q = ft.properties as Record<string, any>; if (ft.type !== 3 || q.is_intermittent) continue;
        const sea = q.subtype === 'ocean', t = sea ? {} : tags(q.source_tags), c = sea ? null : areaClass(t);
        const wet = sea || t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock' || t.landuse === 'reservoir' || t.landuse === 'basin' || (!Object.keys(t).length && ['lake', 'pond', 'reservoir', 'river', 'canal', 'water'].includes(q.subtype));
        if (c !== 'pool' && (!wet || t.water === 'wastewater')) continue;
        const { p, whole } = polygon(a, ft); if (!p.length) continue;
        if (c === 'pool') out.area.push({ p, bb: boundsOf(p), c, rnd: shade(q.id), whole }); else out.water.push({ p, bb: boundsOf(p), sea, whole, name: q['@name'] ?? '' });
      } }
      const inf = vt.layers.infrastructure;
      if (inf) { const a = at(inf); for (let i = 0; i < inf.length; i++) {
        const ft = inf.feature(i), q = ft.properties as Record<string, any>;
        if (ft.type === 1) { if (q.class === 'street_lamp') { const g = ft.loadGeometry()[0][0]; if (g.x >= 0 && g.y >= 0 && g.x < a.ext && g.y < a.ext) out.lamp.push([px(a, g.x), py(a, g.y)]); } continue; }
        if (ft.type === 3 && ['pier', 'breakwater', 'quay', 'groyne'].includes(q.class)) { const t = tags(q.source_tags); if (t.floating === 'yes') continue; const { p } = polygon(a, ft); if (p.length) out.pier.push({ p, bb: boundsOf(p), deck: q.class === 'pier' }); }
        else if (ft.type === 2 && (q.class === 'runway' || q.class === 'taxiway')) { const t = tags(q.source_tags), wd = num(t.width); for (const g of lines(a, ft)) out.run.push({ c: g.c, kind: q.class, w: wd ?? (q.class === 'runway' ? 45 : 22) }); }
        else if (q.subtype === 'bridge') hungFrom(a, ft, q, out.hung);
      } }
      return out;
    });
  }
  /** The beaches and the piers of a tile, and nothing else of it. The tiles from farther out leave the smaller ones out, and a town's own beach is often one of those. */
  async strand(x: number, y: number, z = 13): Promise<Strand> {
    const vt = await raw('base', z, x, y), deck: Paths[] = [], out: Strand = { beach: [], pier: [], deck }; if (!vt) return out;
    const read = (name: string, into: Paths[], is: (q: Record<string, any>) => boolean) => { const l = vt.layers[name]; if (l) for (let i = 0; i < l.length; i++) { const ft = l.feature(i); if (ft.type !== 3 || !is(ft.properties)) continue; const { p } = polygon({ f: this.f, z, x, y, ext: l.extent }, ft); if (p.length) into.push(p); } };
    read('land', out.beach, (q) => ['beach', 'sand', 'shingle'].includes(q.class) && areaClass(tags(q.source_tags)) === 'beach'); read('infrastructure', out.pier, (q) => ['pier', 'breakwater', 'quay', 'groyne'].includes(q.class) && tags(q.source_tags).floating !== 'yes'); read('infrastructure', deck, (q) => q.class === 'pier' && tags(q.source_tags).floating !== 'yes');
    return out;
  }
  /** Towns and neighbourhoods: their outlines and their name points. */
  async divisions(x: number, y: number, z: number): Promise<{ area: { id: string; name: string; p: Paths; sub: string }[]; place: { x: number; n: number; k: string; name: string; pop: number }[] }> {
    const vt = await raw('divisions', z, x, y), out = { area: [] as { id: string; name: string; p: Paths; sub: string }[], place: [] as { x: number; n: number; k: string; name: string; pop: number }[] }; if (!vt) return out;
    const la = vt.layers.division_area, lp = vt.layers.division, KIND: Record<string, string> = { locality: 'town', localadmin: 'town', borough: 'suburb', macrohood: 'suburb', neighborhood: 'neighbourhood', microhood: 'quarter' };
    if (la) { const a: At = { f: this.f, z, x, y, ext: la.extent }; for (let i = 0; i < la.length; i++) { const ft = la.feature(i), q = ft.properties as Record<string, any>; if (ft.type !== 3 || q.class !== 'land' || !q['@name'] || !['locality', 'localadmin', 'borough', 'neighborhood'].includes(q.subtype)) continue; const { p } = polygon(a, ft); if (p.length) out.area.push({ id: String(q.id), name: q['@name'], p, sub: q.subtype }); } }
    if (lp) { const a: At = { f: this.f, z, x, y, ext: lp.extent }; for (let i = 0; i < lp.length; i++) {
      const ft = lp.feature(i), q = ft.properties as Record<string, any>; if (ft.type !== 1 || !q['@name'] || !(q.subtype in KIND)) continue; const g = ft.loadGeometry()[0][0]; if (g.x < 0 || g.y < 0 || g.x >= a.ext || g.y >= a.ext) continue;
      const pop = +q.population || 0; let k = KIND[q.subtype]; if (q.subtype === 'locality') k = pop >= 100000 || q.class === 'city' ? 'city' : pop >= 5000 || q.class === 'town' ? 'town' : q.class === 'hamlet' ? 'hamlet' : 'village';
      out.place.push({ x: px(a, g.x), n: py(a, g.y), k, name: q['@name'], pop });
    } }
    return out;
  }
}
