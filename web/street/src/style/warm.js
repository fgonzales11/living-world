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
  return function warm(group) {
    const into = renderer.getRenderTarget(), waits = [], swapped = [];
    try {
      group.updateMatrixWorld(true); waits.push(pipeline.precompile(group, camera, scene));
      if (renderer.shadowMap.enabled) {
        group.traverse(o => { if (!o.isMesh || !o.castShadow || !o.material) return; swapped.push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map(m => shadowOf(o, m)) : shadowOf(o, o.material); });
        renderer.setRenderTarget(target); if (swapped.length) waits.push(renderer.compileAsync(group, camera, scene).catch(() => {}));
      }
    } catch { /* then it is made when it is first drawn, as before */ } finally { for (const [o, m] of swapped) o.material = m; renderer.setRenderTarget(into); }
    return Promise.all(waits);
  };
}
