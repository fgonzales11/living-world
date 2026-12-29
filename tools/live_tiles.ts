/**
 * Tiles of our own for the page that builds its map in the browser (web/src/stream), for the places it is to show where
 * Overture's tile host will not serve it: that host refuses pages on shared hosting addresses such as *.vercel.app.
 *
 *   npx tsx tools/live_tiles.ts                 every place of tools/live_places.json that has no tiles yet
 *   npx tsx tools/live_tiles.ts chicago …       those places, made again
 *   npx tsx tools/live_tiles.ts --all           all of them, made again
 *
 * A place's tiles are read from Overture's archives once, here, and written to .geo/live-tiles/<place>/<theme>.pmtiles
 * with a list of the places in .geo/live-tiles/index.json; web/vite.live.config.ts serves that folder at /tiles and puts
 * it in the built site. They are Overture's own tiles made smaller: the layers, features and attributes the page never
 * reads are left out, and nothing else is changed (geometry is copied byte for byte). Every tile written is checked:
 * the page's own reader (Source, web/src/stream/source.ts) must make the same of it as of Overture's tile.
 */
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zxyToTileId } from 'pmtiles';
import { makeFrame, tilesOf, toLon, toLat, type Box, type Frame } from '../web/src/stream/frame.ts';
import { Source, net, direct, oneWay, RELEASE, RAIL } from '../web/src/stream/source.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, '.geo/live-tiles');
interface Place { name: string; where: string; lat: number; lon: number; half?: number }
const slugOf = (n: string) => n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------- what the page reads (as Source reads it)
/** The OpenStreetMap tags Source looks at, of all that Overture keeps in source_tags. */
const TAGS = ['leisure', 'landuse', 'natural', 'amenity', 'aeroway', 'place', 'highway', 'area', 'water', 'waterway', 'floating', 'width', 'height',
  // of bridges (web/src/stream/cables.ts)
  'bridge:structure', 'bridge:support', 'colour', 'color', 'bridge:colour', 'building:colour'];
const AREA: [string, string][] = [['leisure', 'park'], ['leisure', 'garden'], ['leisure', 'golf_course'], ['leisure', 'pitch'], ['leisure', 'track'], ['leisure', 'playground'], ['leisure', 'nature_reserve'], ['leisure', 'dog_park'], ['leisure', 'swimming_pool'], ['leisure', 'stadium'],
  ['landuse', 'grass'], ['landuse', 'recreation_ground'], ['landuse', 'village_green'], ['landuse', 'meadow'], ['landuse', 'forest'], ['landuse', 'cemetery'], ['landuse', 'residential'], ['landuse', 'commercial'], ['landuse', 'retail'], ['landuse', 'industrial'], ['landuse', 'railway'], ['landuse', 'construction'], ['landuse', 'brownfield'],
  ['landuse', 'farmland'], ['landuse', 'pasture'], ['landuse', 'orchard'], ['landuse', 'peat_cutting'], ['landuse', 'quarry'], ['landuse', 'religious'], ['landuse', 'education'],
  ['natural', 'wood'], ['natural', 'scrub'], ['natural', 'grassland'], ['natural', 'heath'], ['natural', 'moor'], ['natural', 'fell'], ['natural', 'wetland'], ['natural', 'mud'], ['natural', 'beach'], ['natural', 'sand'], ['natural', 'bare_rock'], ['natural', 'scree'], ['natural', 'shingle'],
  ['amenity', 'parking'], ['amenity', 'university'], ['amenity', 'college'], ['amenity', 'school'], ['amenity', 'hospital'], ['amenity', 'grave_yard'], ['aeroway', 'aerodrome'], ['aeroway', 'apron'], ['place', 'square'], ['highway', 'pedestrian'], ['highway', 'footway']];
const tagsOf = (s: unknown): Record<string, string> => { if (typeof s !== 'string' || s.length < 3) return {}; try { return JSON.parse(s); } catch { return {}; } };
type Props = Record<string, unknown>;
/** The attributes of a feature the page reads, or nothing when it reads no such feature. A feature it might read is kept. */
function used(theme: string, layer: string, type: number, q: Props): string[] | null {
  if (theme === 'buildings') {
    if (type !== 3 || q.is_underground) return null;
    if (layer === 'building') return ['id', 'height', 'num_floors', 'class', 'subtype', '@name', 'has_parts', 'min_height', 'roof_shape', 'roof_height', 'facade_material', ...(q.class === 'bridge_structure' ? ['facade_color'] : [])];
    return layer === 'building_part' && typeof q.building_id === 'string' ? ['id', 'building_id', 'height', 'num_floors', 'min_height', 'roof_shape', 'roof_height', 'facade_material'] : null;
  }
  if (theme === 'transportation') {
    if (layer !== 'segment' || type !== 2) return null;
    if (q.subtype === 'road') return ['id', 'subtype', 'class', 'subclass', 'road_flags', 'level_rules', '@name', ...(oneWay(q.access_restrictions) ? ['access_restrictions'] : [])];
    return q.subtype === 'rail' && RAIL[String(q.class)] ? ['id', 'subtype', 'class', 'subclass', 'rail_flags', 'level_rules', '@name'] : null;
  }
  if (theme === 'divisions') {
    if (layer === 'division_area') return type === 3 && q.class === 'land' && q['@name'] ? ['id', '@name', 'subtype', 'class'] : null;
    return layer === 'division' && type === 1 && q['@name'] ? ['@name', 'subtype', 'class', 'population'] : null;
  }
  if (theme !== 'base') return null;
  const t = tagsOf(q.source_tags), area = AREA.some(([k, v]) => t[k] === v);
  if (layer === 'land_use' || layer === 'land') {
    if (type === 1) return q.class === 'tree' ? ['class', 'source_tags'] : null;
    return type === 3 && (area || (q.class === 'pedestrian' && t.area === 'yes')) ? ['id', 'class', 'source_tags'] : null;
  }
  if (layer === 'water') {
    if (type !== 3 || q.is_intermittent) return null; if (q.subtype === 'ocean') return ['id', 'subtype', '@name'];
    const wet = t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock' || t.landuse === 'reservoir' || t.landuse === 'basin' || !Object.keys(t).length;
    return area || wet ? ['id', 'subtype', 'source_tags', '@name'] : null;
  }
  if (layer === 'infrastructure') {
    if (type !== 1 && q.subtype === 'bridge') return q.class === 'bridge_support' || /suspension|cable-stayed/.test(t['bridge:structure'] ?? '') ? ['id', 'subtype', 'class', 'height', '@name', 'source_tags'] : null;
    if (type === 1) return q.class === 'street_lamp' ? ['class'] : null;
    if (type === 3) return ['pier', 'breakwater', 'quay', 'groyne'].includes(String(q.class)) ? ['class', 'source_tags'] : null;
    return type === 2 && (q.class === 'runway' || q.class === 'taxiway') ? ['class', 'source_tags'] : null;
  }
  return null;
}

// ---------------------------------------------------------------- a vector tile, read and written at the level of its bytes
class In {
  p = 0; constructor(public b: Uint8Array, public end = b.length) {}
  varint() { let v = 0, s = 1; for (;;) { const c = this.b[this.p++]; v += (c & 127) * s; if (c < 128) return v; s *= 128; } }
  /** The next field: its number, and its value (a number, or the bytes of a length-delimited one). */
  field(): [number, number | Uint8Array] {
    const k = this.varint(), n = Math.floor(k / 8), w = k % 8;
    if (w === 0) return [n, this.varint()];
    if (w === 2) { const l = this.varint(), s = this.b.subarray(this.p, this.p + l); this.p += l; return [n, s]; }
    if (w === 5 || w === 1) { const l = w === 5 ? 4 : 8, s = this.b.subarray(this.p, this.p + l); this.p += l; return [n, s]; }
    throw new Error('vector tile: wire type ' + w);
  }
}
class Out {
  a: number[] = [];
  varint(v: number) { while (v > 127) { this.a.push((v % 128) | 128); v = Math.floor(v / 128); } this.a.push(v); }
  bytes(n: number, b: Uint8Array | number[]) { this.varint(n * 8 + 2); this.varint(b.length); for (let i = 0; i < b.length; i++) this.a.push(b[i]); }
  num(n: number, v: number) { this.varint(n * 8); this.varint(v); }
}
const utf8 = new TextDecoder(), toUtf8 = new TextEncoder();
/** A tile value as the page's reader gives it. */
function valueOf(b: Uint8Array): unknown {
  const r = new In(b); let v: unknown = null;
  while (r.p < r.end) {
    const [n, x] = r.field();
    if (n === 1) v = utf8.decode(x as Uint8Array);
    else if (n === 2) v = new DataView((x as Uint8Array).buffer, (x as Uint8Array).byteOffset, 4).getFloat32(0, true);
    else if (n === 3) v = new DataView((x as Uint8Array).buffer, (x as Uint8Array).byteOffset, 8).getFloat64(0, true);
    else if (n === 4 || n === 5) v = x as number;
    else if (n === 6) v = (x as number) % 2 ? -((x as number) + 1) / 2 : (x as number) / 2;
    else if (n === 7) v = (x as number) !== 0;
  }
  return v;
}
/** A tile with only what the page reads; nothing at all when that is nothing. */
export function slim(theme: string, tile: Uint8Array): Uint8Array | null {
  const out = new Out(), top = new In(tile); let kept = 0;
  while (top.p < top.end) {
    const [n, lb] = top.field(); if (n !== 3) continue;
    const L = new In(lb as Uint8Array), feats: Uint8Array[] = [], keys: string[] = [], vals: Uint8Array[] = []; let name = '', extent = 4096, version = 1;
    while (L.p < L.end) { const [k, v] = L.field(); if (k === 1) name = utf8.decode(v as Uint8Array); else if (k === 2) feats.push(v as Uint8Array); else if (k === 3) keys.push(utf8.decode(v as Uint8Array)); else if (k === 4) vals.push(v as Uint8Array); else if (k === 5) extent = v as number; else if (k === 15) version = v as number; }
    const seen: unknown[] = [], val = (i: number) => (i in seen ? seen[i] : (seen[i] = valueOf(vals[i])));
    const nk = new Map<string, number>(), nv = new Map<string, number>(), outVals: Uint8Array[] = [], lo = new Out(); let any = 0;
    const keyAt = (k: string) => { let i = nk.get(k); if (i === undefined) nk.set(k, (i = nk.size)); return i; };
    const valAt = (id: string, make: () => Uint8Array) => { let i = nv.get(id); if (i === undefined) { nv.set(id, (i = outVals.length)); outVals.push(make()); } return i; };
    for (const fb of feats) {
      const F = new In(fb); let type = 0, geom: Uint8Array | null = null; const tags: number[] = [];
      while (F.p < F.end) { const [k, v] = F.field(); if (k === 2) { const T = new In(v as Uint8Array); while (T.p < T.end) tags.push(T.varint()); } else if (k === 3) type = v as number; else if (k === 4) geom = v as Uint8Array; }
      const q: Props = {}, at: Record<string, number> = {}; for (let i = 0; i + 1 < tags.length; i += 2) { q[keys[tags[i]]] = val(tags[i + 1]); at[keys[tags[i]]] = tags[i + 1]; }
      const keep = used(theme, name, type, q); if (!keep || !geom) continue;
      const nt = new Out();
      for (const k of keep) {
        if (!(k in at)) continue;
        if (k !== 'source_tags') { nt.varint(keyAt(k)); nt.varint(valAt('o' + at[k], () => vals[at[k]])); continue; }
        // of the tags, only those the page reads
        const t = tagsOf(q[k]), s: Record<string, string> = {}; for (const g of TAGS) if (g in t) s[g] = t[g]; if (!Object.keys(s).length) continue;
        const js = JSON.stringify(s); nt.varint(keyAt(k)); nt.varint(valAt('s' + js, () => { const o = new Out(); o.bytes(1, toUtf8.encode(js)); return Uint8Array.from(o.a); }));
      }
      const fo = new Out(); if (nt.a.length) fo.bytes(2, nt.a); fo.num(3, type); fo.bytes(4, geom); lo.bytes(2, fo.a); any++;
    }
    if (!any) continue; kept += any;
    const head = new Out(); head.num(15, version); head.bytes(1, toUtf8.encode(name));
    const tail = new Out(); for (const k of nk.keys()) tail.bytes(3, toUtf8.encode(k)); for (const v of outVals) tail.bytes(4, v); tail.num(5, extent);
    const body = Uint8Array.from([...head.a, ...lo.a, ...tail.a]); out.bytes(3, body);
  }
  return kept ? Uint8Array.from(out.a) : null;
}

// ---------------------------------------------------------------- the check: the page's reader makes the same of both
const plain = (v: unknown) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? Array.from(x as unknown as ArrayLike<number>) : x));
export async function same(f: Frame, theme: string, z: number, x: number, y: number, a: Uint8Array, b: Uint8Array | null): Promise<boolean> {
  const read = (bytes: Uint8Array | null) => {
    const s = new Source(f, 2); net.get = async () => bytes;
    return theme === 'buildings' ? s.buildings(x, y, z) : theme === 'transportation' ? s.roads(x, y, z) : theme === 'base' ? s.ground(x, y, z) : s.divisions(x, y, z);
  };
  const [pa, pb] = [read(a), read(b)];
  return plain(await pa) === plain(await pb);
}

// ---------------------------------------------------------------- a PMTiles archive (version 3), small enough for one directory
function archive(tiles: { z: number; x: number; y: number; data: Uint8Array }[], box: [number, number, number, number], meta: Record<string, unknown>): Uint8Array {
  const T = tiles.map((t) => ({ id: zxyToTileId(t.z, t.x, t.y), z: t.z, data: t.data })).sort((a, b) => a.id - b.id), dir = new Out();
  dir.varint(T.length); let last = 0; for (const t of T) { dir.varint(t.id - last); last = t.id; }
  for (let i = 0; i < T.length; i++) dir.varint(1); for (const t of T) dir.varint(t.data.length);
  let off = 0; T.forEach((t, i) => { dir.varint(i ? 0 : 1); off += t.data.length; });
  const root = gzipSync(Uint8Array.from(dir.a), { level: 9 }), md = gzipSync(JSON.stringify(meta), { level: 9 });
  if (127 + root.length > 16384) throw new Error(`too many tiles for one directory (${T.length}): leaf directories are not written here`);
  const out = new Uint8Array(127 + root.length + md.length + off), v = new DataView(out.buffer), u64 = (p: number, n: number) => v.setBigUint64(p, BigInt(n), true), e7 = (p: number, n: number) => v.setInt32(p, Math.round(n * 1e7), true);
  out.set(toUtf8.encode('PMTiles')); out[7] = 3;
  u64(8, 127); u64(16, root.length); u64(24, 127 + root.length); u64(32, md.length); u64(40, 0); u64(48, 0); u64(56, 127 + root.length + md.length); u64(64, off); u64(72, T.length); u64(80, T.length); u64(88, T.length);
  out[96] = 1; out[97] = 2; out[98] = 2; out[99] = 1; out[100] = Math.min(...T.map((t) => t.z)); out[101] = Math.max(...T.map((t) => t.z));
  e7(102, box[0]); e7(106, box[1]); e7(110, box[2]); e7(114, box[3]); out[118] = out[101]; e7(119, (box[0] + box[2]) / 2); e7(123, (box[1] + box[3]) / 2);
  out.set(root, 127); out.set(md, 127 + root.length); let p = 127 + root.length + md.length; for (const t of T) { out.set(t.data, p); p += t.data.length; }
  return out;
}

// ---------------------------------------------------------------- a place
/** The tiles the page asks for about a frame: what it draws reaches 1.5 km past the frame's edge, and a bridge is followed up to 3 km past it. */
function wanted(f: Frame): Record<string, [number, number, number][]> {
  const grown = (m: number): Box => [f.x0 - m, f.n0 - m, f.x1 + m, f.n1 + m], at = (z: number, m: number) => tilesOf(f, grown(m), z).map(([x, y]) => [z, x, y] as [number, number, number]);
  const low = [7, 8, 9, 10, 11].flatMap((z) => at(z, 0));
  return { buildings: at(14, 1600), transportation: [...at(12, 1600), ...at(14, 3200)], base: [...low, ...at(12, 1600), ...at(13, 1600)], divisions: low.filter((t) => t[0] <= 10) };
}
async function make(p: Place) {
  const half = p.half ?? 12, f = makeFrame(p.lat, p.lon, half), slug = slugOf(p.name), dir = join(OUT, slug), want = wanted(f), t0 = Date.now(); mkdirSync(dir, { recursive: true });
  const box: [number, number, number, number] = [toLon(f, f.x0), toLat(f, f.n0), toLon(f, f.x1), toLat(f, f.n1)], sizes: Record<string, number> = {}; let before = 0, after = 0, count = 0;
  for (const [theme, list] of Object.entries(want)) {
    const tiles: { z: number; x: number; y: number; data: Uint8Array }[] = []; let k = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (k < list.length) {
        const [z, x, y] = list[k++], raw = await direct(theme, z, x, y); if (!raw) continue;
        const s = slim(theme, raw); if (!(await same(f, theme, z, x, y, raw, s))) throw new Error(`${slug}: ${theme} ${z}/${x}/${y} reads differently once made smaller`);
        before += gzipSync(raw, { level: 6 }).length; if (!s) continue; const data = gzipSync(s, { level: 9 }); after += data.length; tiles.push({ z, x, y, data }); count++;
      }
    }));
    const a = archive(tiles, box, { name: `${p.name}: ${theme}`, description: `Overture Maps ${RELEASE}, ${theme}, the parts read by the page that builds its map in the browser`, attribution: '© OpenStreetMap contributors, Overture Maps Foundation', vector_layers: [] });
    writeFileSync(join(dir, theme + '.pmtiles'), a); sizes[theme] = a.length;
  }
  console.log(`${p.name.padEnd(16)} ${String(count).padStart(4)} tiles  ${(before / 1e6).toFixed(1).padStart(6)} MB as Overture sends them -> ${(after / 1e6).toFixed(1).padStart(5)} MB  (${Object.entries(sizes).map(([t, n]) => `${t} ${(n / 1e6).toFixed(1)}`).join(', ')})  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return { slug, name: p.name, where: p.where, lat: p.lat, lon: p.lon, half, bytes: Object.values(sizes).reduce((a, b) => a + b, 0) };
}

async function main() {
  const places: Place[] = JSON.parse(readFileSync(join(ROOT, 'tools/live_places.json'), 'utf8')), args = process.argv.slice(2), all = args.includes('--all'), named = args.filter((a) => !a.startsWith('--'));
  for (const n of named) if (!places.some((p) => slugOf(p.name) === n)) throw new Error(`no place "${n}" in tools/live_places.json`);
  const indexFile = join(OUT, 'index.json'), index: { release: string; places: Awaited<ReturnType<typeof make>>[] } = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : { release: RELEASE, places: [] };
  if (index.release !== RELEASE && !all) throw new Error(`the tiles there are of Overture ${index.release} and the page reads ${RELEASE}: make them all again with --all`);
  for (const p of places) {
    const slug = slugOf(p.name), have = index.places.some((q) => q.slug === slug) && existsSync(join(OUT, slug, 'buildings.pmtiles')) && statSync(join(OUT, slug, 'buildings.pmtiles')).size > 0;
    if (!(all || named.includes(slug) || (!named.length && !have))) continue;
    const made = await make(p); index.places = index.places.filter((q) => q.slug !== made.slug); index.places.push(made);
    // in the order of the list, which is the order the page offers them in
    index.release = RELEASE; index.places.sort((a, b) => places.findIndex((q) => slugOf(q.name) === a.slug) - places.findIndex((q) => slugOf(q.name) === b.slug));
    mkdirSync(OUT, { recursive: true }); writeFileSync(indexFile, JSON.stringify(index, null, 1));
  }
  console.log(`${index.places.length} places, ${(index.places.reduce((a, p) => a + p.bytes, 0) / 1e6).toFixed(0)} MB in all, in ${OUT}`);
}
// run as a program, not when its parts are borrowed
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
