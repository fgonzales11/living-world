// Small things are kept in areas, and an area is left out when it is far away (world.js, `cull`). Left at that, a whole street front changes its windows from one step to
// the next. So what is in an area thins out over the last quarter of the way and is gone before its area is: glass by its transparency, solid things by covering fewer of
// a pixel's samples (which needs no sorting; where a picture has one sample to a pixel they go at once, as before).
import * as THREE from 'three';
// With coverage three.js also softens the cut of a clipping plane, by how fast the distance to it changes from pixel to pixel. The mirrors' idle plane (play.js) lies a million
// metres off, where that is 0 or rounding, and a step of no width is undefined: solid things came out in shreds.
THREE.ShaderChunk.clipping_planes_fragment = THREE.ShaderChunk.clipping_planes_fragment.replace(/= fwidth\( distanceToPlane \) \/ 2\.0;/g, '= max( fwidth( distanceToPlane ) / 2.0, 0.00001 );');
const reach = { value: { x: 1, y: 0 } };
/** How far small things are drawn: 1 = as designed. Below 1 an area's half diagonal is no longer allowed for in full, hence the metres in y. */
export function setReach(k) { reach.value.x = k; reach.value.y = 34 * Math.max(0, 1 - k); }
export const fadeEnd = range => range * reach.value.x - reach.value.y;
export function farFade(material, range) {
  const before = material.onBeforeCompile, own = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null, text = before.toString();
  if (!material.transparent) material.alphaToCoverage = true;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer); shader.uniforms.uFadeRange = { value: range }; shader.uniforms.uFadeReach = reach;
    shader.fragmentShader = 'uniform float uFadeRange;\nuniform vec2 uFadeReach;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float end = uFadeRange * uFadeReach.x - uFadeReach.y; gl_FragColor.a *= 1.0 - smoothstep(end * 0.75, end, length(vViewPosition)); }`);
  };
  material.customProgramCacheKey = () => 'far|' + (own ? own.call(material) : text);
  return material;
}
