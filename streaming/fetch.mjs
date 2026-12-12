/**
 * Streams the Overture Maps tiles that cover a frame -> one NDJSON file a layer, in longitude and latitude.
 *
 *   node streaming/fetch.mjs <south> <west> <north> <east> <out folder>
 *
 * Nothing is downloaded whole. Each theme is one PMTiles archive of up to 180 GB on Overture's CDN, and a tile is
 * read from it by an HTTP range request (the archive's directory first, then the tile). The same archives answer a
 * browser too: they send Access-Control-Allow-Origin: *.
 *
 * A feature that crosses a tile's edge comes in a piece from each tile; every piece keeps its Overture id, and
 * to_layers.py joins the pieces again. Only the properties the bake reads are kept.
 * stats.json beside the layers says how many tiles and bytes each theme took, and how long.
 */
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import fs from 'node:fs';
import path from 'node:path';

const RELEASE = process.env.OVERTURE_RELEASE || '2026-11-18.0';
const [S, W, N, E] = process.argv.slice(2, 6).map(Number), OUT = process.argv[6];
if (!OUT || ![S, W, N, E].every(Number.isFinite) || S >= N || W >= E) { console.error('usage: fetch.mjs <south> <west> <north> <east> <out folder>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

// theme -> zoom read (the deepest each archive holds) and, a layer at a time, which properties to keep
const KEEP = {
  buildings: { z: 14, layers: { building: ['id', 'height', 'num_floors', 'min_height', 'roof_shape', 'subtype', 'class', 'has_parts', '@name', '@geometry_source', 'is_underground'] } },
  transportation: { z: 14, layers: { segment: ['id', 'subtype', 'class', 'subclass', '@name', 'road_flags', 'level_rules', 'rail_flags', 'speed_limits', 'width_rules', 'routes'] } },
  base: { z: 13, layers: {
    water: ['id', 'subtype', 'class', '@name', 'is_salt', 'is_intermittent'],
    land: ['id', 'subtype', 'class', '@name', 'height'],
    land_use: ['id', 'subtype', 'class', '@name'],
    infrastructure: ['id', 'subtype', 'class', '@name', 'height'],
  } },
  divisions: { z: 12, layers: { division: ['id', 'subtype', '@name', 'population', 'class'], division_area: ['id', 'subtype', 'class', '@name', 'division_id', 'is_land'] } },
};
const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };

/** Run jobs with at most n in flight. */
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }

const stats = { release: RELEASE, frame: { S, W, N, E }, themes: {} };
const t0 = performance.now();
for (const [theme, { z, layers }] of Object.entries(KEEP)) {
  const t1 = performance.now(), arch = new PMTiles(`https://tiles.overturemaps.org/${RELEASE}/${theme}.pmtiles`);
  const x0 = lon2x(W, z), x1 = lon2x(E, z), y0 = lat2y(N, z), y1 = lat2y(S, z), jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
  const outs = Object.fromEntries(Object.keys(layers).map((l) => [l, fs.openSync(path.join(OUT, `${l}.ndjson`), 'w')]));
  const count = Object.fromEntries(Object.keys(layers).map((l) => [l, 0]));
  let bytes = 0, missing = 0;
  await pool(jobs, 16, async ([x, y]) => {
    let r;
    for (let a = 0; ; a++) { try { r = await arch.getZxy(z, x, y); break; } catch (e) { if (a === 3) throw e; await new Promise((ok) => setTimeout(ok, 1000 * (a + 1))); } }
    if (!r) { missing++; return; }
    bytes += r.data.byteLength;
    const vt = new VectorTile(new Pbf(new Uint8Array(r.data)));
    for (const [name, keep] of Object.entries(layers)) {
      const l = vt.layers[name]; if (!l) continue;
      let buf = '';
      for (let i = 0; i < l.length; i++) {
        const f = l.feature(i), g = f.toGeoJSON(x, y, z), p = {};
        for (const k of keep) if (f.properties[k] !== undefined) p[k] = f.properties[k];
        buf += JSON.stringify({ g: g.geometry, p }) + '\n';
      }
      count[name] += l.length; fs.writeSync(outs[name], buf);
    }
  });
  for (const fd of Object.values(outs)) fs.closeSync(fd);
  const ms = Math.round(performance.now() - t1);
  stats.themes[theme] = { zoom: z, tiles: jobs.length, missing, bytes, ms, features: count };
  console.log(`${theme}: ${jobs.length} z${z} tiles, ${(bytes / 1e6).toFixed(1)} MB in ${(ms / 1000).toFixed(1)} s`, JSON.stringify(count));
}
stats.ms = Math.round(performance.now() - t0);
fs.writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify(stats, null, 1));
