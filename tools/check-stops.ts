/**
 * Where Overture has the landmarks of the guided tours (web/src/stream/stops.ts): each stop is looked for by name among
 * Overture's places, buildings, land use and infrastructure about it, and the nearest feature of that name is told.
 *
 *   npx tsx tools/check-stops.ts [place …]       a line for each stop: how far off the named thing is, and where
 */
import { PMTiles, FetchSource } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { GUIDES, FLIGHT, type Stop } from '../web/src/stream/stops.ts';
import { SOURCE } from '../web/src/stream/source.ts';
import { latToTy, lonToTx, txToLon, tyToLat } from '../web/src/stream/frame.ts';

const THEMES = ['places', 'buildings', 'base'], Z = 14, arch = new Map(THEMES.map((t) => [t, new PMTiles(new FetchSource(SOURCE.base + t + '.pmtiles'))]));
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯʻ’'.]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !['the', 'of', 'and', 'at', 'de', 'do', 'us'].includes(w));
interface Named { n: string; w: string[]; lat: number; lon: number; from: string }
const tiles = new Map<string, Promise<Named[]>>();
function named(theme: string, x: number, y: number): Promise<Named[]> {
  const k = `${theme}/${x}/${y}`; let p = tiles.get(k); if (p) return p;
  p = (async () => {
    let r: { data: ArrayBuffer } | undefined; for (let i = 0; ; i++) try { r = await arch.get(theme)!.getZxy(Z, x, y); break; } catch (e) { if (i > 3) throw e; await new Promise((ok) => setTimeout(ok, 500 * 2 ** i)); }
    if (!r) return []; const t = new VectorTile(new PbfReader(new Uint8Array(r.data))), out: Named[] = [];
    for (const [layer, l] of Object.entries(t.layers)) for (let i = 0; i < l.length; i++) {
      const f = l.feature(i), n = f.properties['@name'] ?? (() => { try { return JSON.parse(String(f.properties.names)).primary; } catch { return null; } })(); if (!n) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const ring of f.loadGeometry()) for (const q of ring) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      out.push({ n: String(n), w: words(String(n)), lat: tyToLat(y + (y0 + y1) / 2 / l.extent, Z), lon: txToLon(x + (x0 + x1) / 2 / l.extent, Z), from: layer });
    }
    return out;
  })(); tiles.set(k, p); return p;
}
async function check(s: Stop) {
  const [name, , lat, lon] = s, X = Math.floor(lonToTx(lon, Z)), Y = Math.floor(latToTy(lat, Z)), w = words(name), all: Named[] = [];
  for (const b of await Promise.all(THEMES.flatMap((t) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => named(t, X + i, Y + j)))))) all.push(...b);
  const far = (q: Named) => Math.hypot((q.lon - lon) * 111320 * Math.cos((lat * Math.PI) / 180), (q.lat - lat) * 111320);
  const like = all.map((q) => { const hit = w.filter((a) => q.w.includes(a)).length; return { q, k: hit / w.length - 0.12 * Math.max(0, q.w.length - hit), d: far(q) }; }).filter((m) => m.k > 0.4).sort((a, b) => b.k - a.k || a.d - b.d).slice(0, 4);
  return `${name} — ${like.length ? like.map((m) => `${Math.round(m.d)} m ${m.q.n} [${m.q.from}] ${m.q.lat.toFixed(4)},${m.q.lon.toFixed(4)}`).join(' | ') : 'NOT FOUND BY NAME'}`;
}
const ask = process.argv.slice(2);
for (const [id, g] of Object.entries(GUIDES)) {
  if (ask.length && !ask.includes(id)) continue;
  console.log(`\n${id}\n` + (await Promise.all(g.stops.filter((s): s is Stop => s !== FLIGHT).map(check))).join('\n')); tiles.clear();
}
