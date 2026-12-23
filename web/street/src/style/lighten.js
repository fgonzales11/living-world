// A town's shapes are numbers twice: on the graphics card, which draws them, and on the page, which made them. The page's copy of the big ones (walls, small
// details, the town round about: 0.6 GB and more for a square of midtown) is let go once the card has them; nothing reads it afterwards but saving a GLB, and
// for that it is read back from the card (restore) and let go again.
const seen = new WeakSet();
const HEAVY = /^(Fine detail|c\|colours|Town round about|w\|)/, MIN = 65536;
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
        if (name === 'position') { if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox(); }
        this.sent = { buffer: gl.getParameter(binding), target, make: this.array.constructor, length: this.array.length }; this.array = null; });
    }
  });
}
/** The marked shapes under the roots that the graphics card has not been sent yet (those nobody has looked at). */
export function unsent(...roots) {
  const list = [];
  for (const root of roots) root.traverse(o => { const g = o.geometry; if (o.isMesh && g?.userData.light && [...Object.values(g.attributes), g.index].some(a => a?.array && !a.sent && a.array.byteLength >= MIN)) list.push(o); });
  return list;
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
  try { return await during(); } finally { for (const a of back) a.array = null; }
}
