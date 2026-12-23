import type { Decode } from './field.ts';

/** How much of the elevation has been fetched. */
export const elev = { tiles: 0, wire: 0 };
/** An elevation tile's pixels, exactly as stored (no colour management, no premultiplied alpha). */
export const decode: Decode = async (url) => {
  const r = await fetch(url); if (!r.ok) return null;
  const blob = await r.blob(), bm = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bm, 0, 0);
  const d = g.getImageData(0, 0, bm.width, bm.height); bm.close(); elev.tiles++; elev.wire += blob.size; return { w: d.width, h: d.height, data: d.data };
};
