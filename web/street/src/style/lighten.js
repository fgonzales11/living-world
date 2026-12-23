// A town's shapes are numbers twice: on the graphics card, which draws them, and on the page, which made them. The page's copy of the big ones (walls, small
// details, the town round about: 0.6 GB and more for a square of midtown) is let go once the card has them; nothing reads it afterwards but saving a GLB, and
// for that it is read back from the card (restore) and let go again.
import { Box3, Sphere, Vector3 } from 'three';
const seen = new WeakSet();
const HEAVY = /^(Fine detail|c\|colours|Town round about|w\|)/, MIN = 65536;
// The box and the ball round a shape, read straight from its numbers (three.js reads them one corner at a time through a vector: slow, and garbage by the 100 MB).
function bounds(g, a) {
  if (g.boundingSphere && g.boundingBox) return;
  const p = a.array; if (a.itemSize !== 3 || a.normalized || !p.length) { if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox(); return; }
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2; let far = 0;
  for (let i = 0; i < p.length; i += 3) { const x = p[i] - cx, y = p[i + 1] - cy, z = p[i + 2] - cz, d = x * x + y * y + z * z; if (d > far) far = d; }
  if (!g.boundingBox) g.boundingBox = new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));
  if (!g.boundingSphere) g.boundingSphere = new Sphere(new Vector3(cx, cy, cz), Math.sqrt(far));
}
/** Marks the heavy shapes under the roots: each array is dropped when it has been sent to the graphics card. gl: the renderer's context. */
export function lighten(gl, ...roots) {
  for (const root of roots) root.traverse(o => {
    const g = o.geometry; if (!o.isMesh || o.isInstancedMesh || !g || !HEAVY.test(o.name) || g.morphAttributes?.position) return;
    if (!seen.has(o)) { seen.add(o); g.addEventListener('dispose', () => { if (Object.values(g.attributes).some(a => a.sent && !a.array)) o.visible = false; }); }   // taken apart while still in the scene: it cannot be sent again, so it is not drawn again
    if (g.userData.light) return; g.userData.light = true;
    for (const [name, a] of [...Object.entries(g.attributes), ['index', g.index]]) {
      if (!a || !a.isBufferAttribute || a.isInterleavedBufferAttribute || !a.array || a.array.byteLength < MIN) continue;
      const target = name === 'index' ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER, binding = name === 'index' ? gl.ELEMENT_ARRAY_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING;
      a.onUpload(function () {                                            // (three.js calls this with the buffer still bound)
        if (name === 'position') bounds(g, this);
        this.sent = { buffer: gl.getParameter(binding), target, make: this.array.constructor, length: this.array.length }; this.array = null; });
    }
  });
}
/** The pictures of numbers under the roots that still wait to be sent. */
export function unsentPictures(...roots) {
  const list = new Set();
  for (const root of roots) root.traverse(o => { for (const m of [o.material].flat()) if (m?.map?.userData.shed && m.map.source.data?.data) list.add(m.map); });
  return [...list];
}
/** The marked shapes under the roots that the graphics card has not been sent yet (those nobody has looked at). */
export function unsent(...roots) {
  const list = [];
  for (const root of roots) root.traverse(o => { const g = o.geometry; if (o.isMesh && g?.userData.light && [...Object.values(g.attributes), g.index].some(a => a?.array && !a.sent && a.array.byteLength >= MIN)) list.push(o); });
  return list;
}
// Pictures made of numbers (a wall's picture is 1 MB, a square of midtown has well over a hundred) are let go the same way once the card has them. One
// that is taken off the card again has nothing left to be sent from: it is taken out of the cache that keeps it, and painted anew when next wanted.
let card = null;
/** The renderer whose card the pictures are on. Without one (a test, a page with no picture) nothing is let go. */
export const setCard = renderer => { card = renderer; };
/** texture: a picture of numbers kept in `cache` under `key` (named so, not by a function of the painter's: that would hold all the painter had in hand). */
export function shed(texture, cache, key) {
  texture.userData.shed = true;
  texture.onUpdate = () => { const image = texture.source.data; if (card && image?.data && !card.getContext().isContextLost()) texture.source.data = { data: null, width: image.width, height: image.height }; };
  texture.addEventListener('dispose', () => { if (!texture.source.data?.data && cache.get(key) === texture) cache.delete(key); });
  return texture;
}
function readBack(gl, texture) {
  const image = texture.source.data, t = card?.properties.get(texture).__webglTexture; if (!t) return null;
  const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING), fb = gl.createFramebuffer(), out = new Uint8Array(image.width * image.height * 4);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const ok = gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; if (ok) gl.readPixels(0, 0, image.width, image.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack); gl.deleteFramebuffer(fb);
  return ok ? out : null;
}
/** Brings the arrays back for as long as `during` runs (an export), then lets them go again. */
export async function restored(renderer, root, during) {
  const gl = renderer.getContext(), back = [], list = [];
  root.traverse(o => { const g = o.geometry; if (g?.userData.light) for (const a of [...Object.values(g.attributes), g.index]) if (a?.sent && !a.array) list.push(a); });
  if (list.length) {                                                      // (what was bound is bound again afterwards: three.js keeps its own account of it)
    const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), arrays = gl.getParameter(gl.ARRAY_BUFFER_BINDING); gl.bindVertexArray(null); const elements = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
    for (const a of list) { const array = new a.sent.make(a.sent.length); gl.bindBuffer(a.sent.target, a.sent.buffer); gl.getBufferSubData(a.sent.target, 0, array); a.array = array; back.push(a); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements); gl.bindBuffer(gl.ARRAY_BUFFER, arrays); gl.bindVertexArray(vao);
  }
  const pictures = [];                                                    // and the pictures of numbers, read back from the card the same way
  root.traverse(o => { for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture && v.userData.shed && v.source.data && !v.source.data.data && !pictures.includes(v)) pictures.push(v); });
  const empty = pictures.map(v => v.source.data);
  for (const v of pictures) { const data = readBack(gl, v); if (data) v.source.data = { data, width: v.source.data.width, height: v.source.data.height }; }
  // (three.js's writer draws a relief onto a canvas to turn it, and cannot draw one made of numbers, as the bark's is: such a one is a canvas meanwhile)
  const reliefs = new Map(); root.traverse(o => { for (const m of [o.material].flat()) { const v = m?.normalMap; if (!v?.source.data?.data || reliefs.has(v.source)) continue; const image = v.source.data, c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0); reliefs.set(v.source, image); v.source.data = c; } });
  try { return await during(); } finally { for (const a of back) a.array = null; for (const [source, image] of reliefs) source.data = image; pictures.forEach((v, i) => { v.source.data = empty[i]; }); }
}
