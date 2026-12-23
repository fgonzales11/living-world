// Pictures at half their size, for a device that has little memory (createGame's `lite`). A town's pictures are drawn on canvases, each kept by the
// page and copied to the graphics card with its smaller versions: half the size is a quarter of both. Done once, before the first is sent.
const done = new WeakSet();
const half = n => Math.max(1, Math.round(n / 2));

/** Four bytes a pixel, each new pixel the mean of the ones it stands for. */
export function halve({ data, width, height }) {
  const w = half(width), h = half(height), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.min(width - 1, x * 2), y0 = Math.min(height - 1, y * 2), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    for (let k = 0; k < 4; k++) out[(y * w + x) * 4 + k] = (data[(y0 * width + x0) * 4 + k] + data[(y0 * width + x1) * 4 + k] + data[(y1 * width + x0) * 4 + k] + data[(y1 * width + x1) * 4 + k] + 2) >> 2;
  }
  return { data: out, width: w, height: h };
}

/** Whether a picture is large enough to be worth it. The lettering on a shop sign is not, and has to stay legible; relief and gloss are only shading. */
export const large = (slot, width, height) => width * height > 65536 || (slot !== 'map' && width * height === 65536);

function shrink(texture, slot) {
  const source = texture?.isTexture && texture.source, image = source?.data;
  if (!image?.width || texture.userData.painted || done.has(source)) return;
  if (!large(slot, image.width, image.height)) return;
  if (image.data) {
    if (!(image.data instanceof Uint8Array) || image.data.length !== image.width * image.height * 4) return;
    source.data = halve(image);
  } else if (typeof image.getContext === 'function') {
    const small = document.createElement('canvas'); small.width = half(image.width); small.height = half(image.height);
    const ctx = small.getContext('2d'); if (!ctx) return; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, 0, 0, small.width, small.height);
    source.data = small;
  } else return;
  done.add(source); source.needsUpdate = true;
}

/** Halves the large pictures of a town. One that is painted again later says so (userData.painted) and is left alone. */
export function* slimSteps(...roots) {
  const met = new Set();
  for (const root of roots) { const all = []; root.traverse(o => { for (const m of [o.material].flat()) if (m && !met.has(m)) { met.add(m); all.push(m); } });
    for (const m of all) {
      for (const slot of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'aoMap']) shrink(m[slot], slot);
      shrink(m.map?.userData.lit, 'lit'); shrink(m.map?.userData.normal, 'normal'); shrink(m.map?.userData.rough, 'rough'); yield 'slim';
    } }
}
