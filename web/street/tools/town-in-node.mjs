// Reads a town's map without a browser: fetchTown (web/src/street/raw.ts) with the two browser things it needs to read elevation pictures put in place.
// Needs `sharp`, which this project does not carry: SHARP=/a/folder/with/node_modules/sharp, or installed where node finds it. Without it a town comes out flat.
import { createRequire } from 'node:module';
import { mergePreset } from '../src/merge.js';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

export function stubPictures() {
  if (globalThis.OffscreenCanvas) return true;
  let sharp; try { sharp = createRequire(process.env.SHARP ? path.resolve(process.env.SHARP, 'x.js') : import.meta.url)('sharp'); } catch { return false; }
  globalThis.createImageBitmap = async blob => { const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { width: info.width, height: info.height, data }; };
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { let im; return { drawImage: i => { im = i; }, getImageData: () => ({ data: new Uint8ClampedArray(im.data) }) }; } };
  return true;
}
/** The raw map of a square, from `cache` where it has been read before. */
export async function rawTown(at, { size = 500, cache = null, fresh = false } = {}) {
  const [lat, lon] = at, file = cache && path.join(cache, `${lat.toFixed(5)},${lon.toFixed(5)}-${size}.json`);
  if (file && !fresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!stubPictures()) throw new Error('sharp is needed to read elevation: SHARP=/folder/with/node_modules');
  const { fetchTown } = await import('../../src/street/raw.ts'); const town = await fetchTown({ lat, lon, size });
  if (town && file) { fs.mkdirSync(cache, { recursive: true }); fs.writeFileSync(file, JSON.stringify(town)); }
  return town && JSON.parse(JSON.stringify(town));
}

export const loadPreset = name => { const p = JSON.parse(fs.readFileSync(path.join(here, `../presets/${name}.json`), 'utf8')); return p.extends ? mergePreset(loadPreset(p.extends), p) : p; };
