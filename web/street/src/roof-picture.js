// A town's roofs as they are, seen straight from above: one picture of heights, for what flies among them (airspace.js). A house is known by its outline and one height; what stands on it, a plant room, a water
// tank, a gable, is only in the shapes, and those are on the graphics card alone (style/lighten.js). So it is the card that is asked, once for a town, without waiting for its answer.
import * as THREE from 'three';
import { turnDepth } from './style/depth.js';

const NONE = -1e5;
/** Returns (x, z) => the height of the topmost thing built there; NaN until the picture has come, and where there is nothing. */
export function roofPicture(renderer, root, size, lite = false) {
  const n = lite ? 512 : 1024, half = size / 2; let heights = null; const at = (x, z) => { if (!heights) return NaN; const c = Math.floor((x + half) / size * n), r = Math.floor((z + half) / size * n); if (c < 0 || r < 0 || c >= n || r >= n) return NaN; const y = heights[(r * n + c) * 4]; return y > NONE / 2 ? y : NaN; };
  if (!root || !renderer.extensions.has('EXT_color_buffer_float')) return at;
  const target = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), scene = new THREE.Scene(), eye = new THREE.OrthographicCamera(-half, half, half, -half, 1, 3000);
  // straight down, north (-z) at the bottom of the picture, whose first row is the lowest: rows then run as z does
  eye.position.set(0, 2000, 0); eye.up.set(0, 0, 1); eye.lookAt(0, 0, 0); eye.scale.x = -1; turnDepth(renderer, eye); eye.updateMatrixWorld();
  const paint = new THREE.ShaderMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, vertexShader: `varying float high; void main(){ vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
  p=instanceMatrix*p;
#endif
  p=modelMatrix*p; high=p.y; gl_Position=projectionMatrix*viewMatrix*p; }`, fragmentShader: 'precision highp float; varying float high; void main(){ gl_FragColor=vec4(high,0.,0.,1.); }' });
  const was = [renderer.getRenderTarget(), renderer.shadowMap.autoUpdate, renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha(), renderer.autoClear], clear = new THREE.Color(); clear.r = NONE; clear.g = clear.b = 0;
  scene.children = [root]; scene.matrixWorldAutoUpdate = false; scene.overrideMaterial = paint;
  try { renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(target); renderer.setClearColor(clear, 1); renderer.clear(); renderer.autoClear = false; renderer.render(scene, eye); }
  finally { renderer.setRenderTarget(was[0]); renderer.shadowMap.autoUpdate = was[1]; renderer.setClearColor(was[2], was[3]); renderer.autoClear = was[4]; scene.children = []; }
  const buffer = new Float32Array(n * n * 4); renderer.readRenderTargetPixelsAsync(target, 0, 0, n, n, buffer).then(() => { heights = buffer; }).catch(error => console.warn('The roofs are taken to be flat:', error?.message || error)).finally(() => { target.dispose(); paint.dispose(); });
  return at;
}
