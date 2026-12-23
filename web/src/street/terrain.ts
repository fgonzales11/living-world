/**
 * The ground a town stands on: Mapterhorn's elevation tiles, as under the map, and where those cannot be had the Terrain Tiles
 * of AWS Open Data. Both are Terrarium pictures. Outside the countries that publish a survey of the bare ground the heights are
 * of the surface, roofs and trees included, at 30 m: they are smoothed enough that a street does not climb over its houses.
 *
 * Land and water are evened out apart, by the map's own shoreline: taken together a quay three metres high ran down into the
 * harbour over twenty metres, and the houses on it stood in the sea.
 */
import { makeTerrain } from '../../street/src/fetch.js';
import { Grid, fillPolygon, strokeLine, type Pt } from '../../street/src/geo.js';
import { lonToTx, latToTy, toLat, toLon, type Frame } from '../stream/frame.ts';
import { ELEVATION } from '../stream/field.ts';

interface Set_ { url: (z: number, x: number, y: number) => string; px: number; zooms: number[]; far: number; source: string; link: string }
const SETS: Set_[] = [
  { url: (z, x, y) => `${ELEVATION}/${z}/${x}/${y}.webp`, px: 512, zooms: [14, 12], far: 12, source: 'Elevation: Mapterhorn', link: 'https://mapterhorn.com/attribution' },
  { url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, px: 256, zooms: [14], far: 13, source: 'Elevation: Terrain Tiles (Mapzen, AWS Open Data)', link: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' },
];
/** Zoom 14 of Mapterhorn exists only where there is a fine survey. */
const FINE = 13;
/** Metres between the heights of the land beyond the square. */
const AFAR = 25;

async function picture(url: string, px: number): Promise<Uint8ClampedArray | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw new Error('HTTP ' + r.status);
  const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); if (im.width !== px) return null;
  const c = new OffscreenCanvas(px, px).getContext('2d', { willReadFrequently: true })!; c.drawImage(im, 0, 0); return c.getImageData(0, 0, px, px).data;
}
/** Heights at a square grid of N by N points `step` apart about the frame's centre, rows from north to south. */
async function sample(f: Frame, set: Set_, z: number, N: number, step: number): Promise<Float64Array> {
  const tiles = new Map<string, Promise<Uint8ClampedArray | null>>(), at = (tx: number, ty: number) => { const k = tx + '/' + ty; let p = tiles.get(k); if (!p) tiles.set(k, (p = picture(set.url(z, tx, ty), set.px))); return p; };
  const v = new Float64Array(N * N), P = set.px, edge = ((N - 1) * step) / 2, spots: [number, number][] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) spots.push([lonToTx(toLon(f, i * step - edge), z) * P - 0.5, latToTy(toLat(f, edge - j * step), z) * P - 0.5]);
  const h = async (px: number, py: number) => { const d = await at(Math.floor(px / P), Math.floor(py / P)); if (!d) throw new Error('no tile'); const o = ((((py % P) + P) % P) * P + (((px % P) + P) % P)) * 4; return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; };
  await Promise.all(spots.map(async ([px, py], k) => { const x = Math.floor(px), y = Math.floor(py), a = px - x, b = py - y, [q, r, s, t] = await Promise.all([h(x, y), h(x + 1, y), h(x, y + 1), h(x + 1, y + 1)]); v[k] = (q * (1 - a) + r * a) * (1 - b) + (s * (1 - a) + t * a) * b; }));
  return v;
}

export interface Survey { v: Float64Array; n: number; pad: number; step: number; spread: number; fine: boolean; afar: { v: Float64Array; n: number } | null; source: string; link: string }
/** The heights as surveyed, a strip beyond the square included, and those of the land for `reach` metres round it. */
export async function survey(f: Frame, size: number, reach: number): Promise<Survey | null> {
  for (const set of SETS) for (const z of set.zooms) {
    try {
      const fine = set.px === 512 && z >= FINE, spread = fine ? 8 : 40, pad = Math.ceil((spread * 2) / 10), n = Math.min(101, Math.ceil(size / 10) + 1), step = size / (n - 1), far = 2 * Math.ceil((size / 2 + reach) / AFAR) + 1;
      const [v, wide] = await Promise.all([sample(f, set, z, n + 2 * pad, step), sample(f, set, set.far, far, AFAR).catch(() => null)]);
      return { v, n, pad, step, spread, fine, afar: wide && { v: wide, n: far }, source: set.source, link: set.link };
    } catch { /* the next set, or none: a flat town */ }
  }
  return null;
}

/** What stands on the ground or covers it: the water, the roofs and the bridges of the map. */
export interface Cover { water: Pt[][][]; roofs: Pt[][][]; bridges: { points: Pt[]; width: number }[] }
/**
 * The survey as a town's terrain. `heights` is the land, carried on under the water from its shore; `water` the level the survey gives for the water, carried
 * on under the land; `afar` the same land beyond the square. Bridges are left out of the land, and roofs where the survey is of the surface.
 */
export function settle(s: Survey, size: number, { water, roofs, bridges }: Cover) {
  const { v, n, pad, step, spread, fine } = s, N = n + 2 * pad, side = size + 2 * (pad + 1) * step, cell = 5, wet = new Grid(side, cell), over = new Grid(side, cell);
  for (const w of water) if (w[0]?.length > 2) fillPolygon(wet, w, 1); for (const b of bridges) strokeLine(over, b.points, b.width + 6, 1); if (!fine) for (const r of roofs) fillPolygon(over, r, 1);
  const land = new Float64Array(N * N), sea = new Float64Array(N * N); let anySea = false;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i - pad) * step - size / 2, z = (j - pad) * step - size / 2; let damp = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) damp += wet.at(x + a * cell, z + b * cell);
    const k = j * N + i; if (damp === 9) { sea[k] = 1; anySea = true; } land[k] = (wet.at(x, z) ? 1e-9 : damp ? 0.08 : 1) * (over.at(x, z) ? 0.04 : 1);        // (the survey's shore is a few metres off the map's: what lies right at it counts for little)
  }
  let g = smooth(v, land, N, spread / step);
  // A survey of the surface shows a town as a plateau of roofs and trees with streets cut into it. What stands well above the evened ground is given less and less say, so that it settles among the streets.
  if (!fine) for (let pass = 0; pass < 4; pass++) { const w = land.map((q, k) => q * (v[k] > g[k] + 1 ? 0.15 : 1)); g = smooth(v, w, N, spread / step); }
  const lake = anySea ? smooth(v, sea.map((q) => q + 1e-9), N, 12 / step) : null, inner = (a: Float64Array) => { const out: number[] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(a[(j + pad) * N + i + pad]); return out; };
  // Land behind dykes lies below the sea (Rotterdam, New Orleans): it is left there. Only the bed of the sea, which some surveys carry on into, is not land.
  // The bed is told from land by its depth, below the town's own ground where that itself lies under the sea (Baku and the whole shore of the Caspian, at -28 m).
  const dry = v.filter((_, k) => land[k] >= 1).sort(), floor = Math.min(-12, (dry.length ? dry[dry.length >> 1] : 0) - 12);
  const heights = inner(g).map((h) => Math.max(floor, h)), t: any = makeTerrain(n, heights, s.source, s.link), min = t.minElevation, cm = (h: number) => Math.round((h - min) * 100) / 100;
  if (lake) t.water = inner(lake).map((h) => cm(Math.max(floor, h)));
  if (s.afar) { const { v: a, n: m } = s.afar, q = smooth(a, null, m, 0.8); t.afar = { count: m, step: AFAR, heights: Array.from(q, cm) }; }
  return t;
}
/** Evens out by a bell of the given width (in cells), each point counting for its weight. */
function smooth(v: Float64Array, weight: Float64Array | null, n: number, sigma: number): Float64Array {
  const R = Math.max(1, Math.ceil(sigma * 2)), w = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma)));
  const pass = (s: Float64Array, dx: number, dy: number) => { const o = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let k = -R; k <= R; k++) { const x = i + dx * k, y = j + dy * k; if (x < 0 || y < 0 || x >= n || y >= n) continue; a += s[y * n + x] * w[k + R]; b += w[k + R]; } o[j * n + i] = a / b; } return o; };
  const twice = (s: Float64Array) => pass(pass(s, 1, 0), 0, 1); if (!weight) return twice(v);
  const top = twice(v.map((q, i) => q * weight[i])), low = twice(weight); return top.map((q, i) => (low[i] > 1e-7 ? q / low[i] : v[i]));
}
