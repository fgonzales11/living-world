/**
 * The ground a town stands on: Mapterhorn's elevation tiles, as under the map, and where those cannot be had the Terrain Tiles
 * of AWS Open Data. Both are Terrarium pictures. Outside the countries that publish a survey of the bare ground the heights are
 * of the surface, roofs and trees included, at 30 m: they are smoothed enough that a street does not climb over its houses.
 */
import { makeTerrain } from '../../street/src/fetch.js';
import { lonToTx, latToTy, toLat, toLon, type Frame } from '../stream/frame.ts';
import { ELEVATION } from '../stream/field.ts';

interface Set_ { url: (z: number, x: number, y: number) => string; px: number; zooms: number[]; source: string; link: string }
const SETS: Set_[] = [
  { url: (z, x, y) => `${ELEVATION}/${z}/${x}/${y}.webp`, px: 512, zooms: [14, 12], source: 'Elevation: Mapterhorn', link: 'https://mapterhorn.com/attribution' },
  { url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, px: 256, zooms: [14], source: 'Elevation: Terrain Tiles (Mapzen, AWS Open Data)', link: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' },
];
/** Zoom 14 of Mapterhorn exists only where there is a fine survey. */
const FINE = 13;

async function picture(url: string, px: number): Promise<Uint8ClampedArray | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw new Error('HTTP ' + r.status);
  const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); if (im.width !== px) return null;
  const c = new OffscreenCanvas(px, px).getContext('2d', { willReadFrequently: true })!; c.drawImage(im, 0, 0); return c.getImageData(0, 0, px, px).data;
}

/** Heights of a square grid about the frame's centre, rows from north to south. */
export async function terrain(f: Frame, size: number) {
  for (const set of SETS) for (const z of set.zooms) {
    try {
      const fine = set.px === 512 && z >= FINE, spread = fine ? 8 : 40, pad = Math.ceil((spread * 2) / 10), n = Math.min(101, Math.ceil(size / 10) + 1), step = size / (n - 1), N = n + 2 * pad;
      const tiles = new Map<string, Promise<Uint8ClampedArray | null>>(), at = (tx: number, ty: number) => { const k = tx + '/' + ty; let p = tiles.get(k); if (!p) tiles.set(k, (p = picture(set.url(z, tx, ty), set.px))); return p; };
      const v = new Float64Array(N * N), P = set.px, spots: [number, number][] = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) spots.push([lonToTx(toLon(f, (i - pad) * step - size / 2), z) * P - 0.5, latToTy(toLat(f, size / 2 - (j - pad) * step), z) * P - 0.5]);
      const h = async (px: number, py: number) => { const d = await at(Math.floor(px / P), Math.floor(py / P)); if (!d) throw new Error('no tile'); const o = ((((py % P) + P) % P) * P + (((px % P) + P) % P)) * 4; return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; };
      await Promise.all(spots.map(async ([px, py], k) => { const x = Math.floor(px), y = Math.floor(py), a = px - x, b = py - y, [q, r, s, t] = await Promise.all([h(x, y), h(x + 1, y), h(x, y + 1), h(x + 1, y + 1)]); v[k] = (q * (1 - a) + r * a) * (1 - b) + (s * (1 - a) + t * a) * b; }));
      const g = smooth(v, N, spread / step), out: number[] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(Math.max(-0.5, g[(j + pad) * N + i + pad]));
      return makeTerrain(n, out, set.source, set.link);
    } catch { /* the next set, or none: a flat town */ }
  }
  return null;
}
function smooth(v: Float64Array, n: number, sigma: number): Float64Array {
  const R = Math.max(1, Math.ceil(sigma * 2)), w = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma)));
  const pass = (s: Float64Array, dx: number, dy: number) => { const o = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let k = -R; k <= R; k++) { const x = i + dx * k, y = j + dy * k; if (x < 0 || y < 0 || x >= n || y >= n) continue; a += s[y * n + x] * w[k + R]; b += w[k + R]; } o[j * n + i] = a / b; } return o; };
  return pass(pass(v, 1, 0), 0, 1);
}
