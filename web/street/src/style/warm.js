// What is made late (people, animals, vehicles, a mount) has its programs made before it is shown, on the graphics card's own time: a program first met while a
// frame is drawn stops that frame until it is linked (0.15 s each on a fast computer). Every way the thing will be drawn is asked for: into the picture's own
// target, lit and fogged as the scene is, and as the sun's shadow map draws it (three.js makes that material itself, so one that asks for the same program stands in).
import * as THREE from 'three';

const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
/** Returns warm(group): a promise that is kept when the group can be shown without a program being made in its first frame. It never fails. */
export function createWarm(renderer, pipeline, scene, camera) {
  const stands = new WeakMap(), plain = new Map(), target = new THREE.WebGLRenderTarget(4, 4);          // (kept: a program lives as long as a material that uses it)
  const depth = (m, side) => { const d = new THREE.MeshDepthMaterial({ side }); if (m) { d.map = m.map; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest; } return d; };
  function shadowOf(o, m) {                                                      // as getDepthMaterial of three's WebGLShadowMap chooses
    if (o.customDepthMaterial) return o.customDepthMaterial;
    const side = m.shadowSide ?? SHADOW_SIDE[m.side];
    if ((m.alphaMap && m.alphaTest > 0) || (m.map && m.alphaTest > 0) || m.alphaToCoverage) { if (!stands.has(m)) stands.set(m, depth(m, side)); return stands.get(m); }
    if (!plain.has(side)) plain.set(side, depth(null, side)); return plain.get(side);
  }
  const pause = () => new Promise(done => setTimeout(done, 0));
  function one(o, waits) {                                                       // one thing, in both ways
    const into = renderer.getRenderTarget(), was = o.material, kids = o.children;
    try {
      o.children = []; waits.push(pipeline.precompile(o, camera, scene));        // (its children are made ready in their own turn)
      if (renderer.shadowMap.enabled && o.isMesh && o.castShadow) { o.material = Array.isArray(was) ? was.map(m => shadowOf(o, m)) : shadowOf(o, was); renderer.setRenderTarget(target); waits.push(renderer.compileAsync(o, camera, scene).catch(() => {})); }
    } catch { /* then it is made when it is first drawn, as before */ } finally { o.material = was; o.children = kids; renderer.setRenderTarget(into); }
  }
  /** A thing at a time, and the page's turn given back whenever four milliseconds have gone: a body of forty parts took 60 ms in one piece, between two frames. */
  return async function warm(group) {
    const list = [], waits = []; group.updateMatrixWorld(true); group.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) list.push(o); });
    let t = performance.now(); for (const o of list) { one(o, waits); if (performance.now() - t > 4) { await pause(); t = performance.now(); } }
    return Promise.all(waits);
  };
}
