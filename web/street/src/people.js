// The people as people: skinned, textured bodies from Microsoft Rocketbox (MIT; made by tools/make-people.py, listed in ASSETS.md), moved by its
// recorded walks, runs and idles. Used for those who walk the pavements (street-life.js) and for the one who is played (play.js). Bodies come one at a
// time after the town is on screen; until one is there nobody is drawn in its place (the simple figures of street-life.js and walker.js used to stand in,
// and were seen to turn into people). In the 'code' style, which has no bodies, the simple figures are the people.
//
// A clip holds, per frame, where the hips are and how each of the 22 bones is turned relative to its parent: that fits every body of the library, whose
// bones differ only in length. A walk is not played by the clock but by the ground covered: one cycle of a clip covers speed * seconds metres, so a
// planted foot stays where it is whatever the pace.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { quality } from './style/quality.js';
import { helmet } from './rider.js';
import { mergeColored } from './mesh.js';
import { makeMood, makeTalk, staying, crowd, nearDanger, KEEP_OFF, STARE } from './manners.js';

const file = name => new URL(`../models/people/${name}`, import.meta.url).href;
const NB = 22, STRIDE = 3 + NB * 4, PLAYER = 'm08';
const frac = v => v - Math.floor(v), clamp01 = v => Math.min(1, Math.max(0, v)), smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** For checks: bodies loaded, loads that failed, bytes fetched and bytes on the graphics card (pictures with their smaller copies, and shapes), how many are drawn at each level of detail, and the time update takes (ms, smoothed). */
export const peopleStats = { bodies: 0, failed: 0, bytes: 0, gpu: 0, drawn: [0, 0, 0], standing: 0, calls: 0, ms: 0 };

let library = null;
/** The list of bodies and the clips: { people, clips: { name: { frames, seconds, speed, data } }, stand: { m, f } }. */
export function loadLibrary() {
  return library ??= (async () => {
    const [info, bin] = await Promise.all([fetch(file('people.json')).then(r => r.ok ? r.json() : Promise.reject(new Error('people.json ' + r.status))), fetch(file('clips.bin')).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('clips.bin ' + r.status)))]);
    const data = new Int16Array(bin), clips = {}; for (const c of info.clips) clips[c.name] = { ...c, data: data.subarray(c.at, c.at + c.frames * STRIDE) };
    return { ...info, clips };
  })();
}
/** A picture as a texture, at a size (0: as it is). into: a texture there is, which gets this picture in place of its own. */
async function picture(name, size, srgb, into = null) {
  const blob = await fetch(file(name)).then(r => r.ok ? r.blob() : Promise.reject(new Error(name + ' ' + r.status))); if (!into) peopleStats.bytes += blob.size;
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' } : {}) });
  const t = into || new THREE.Texture(); if (into) { peopleStats.gpu -= t.userData.bytes; t.dispose(); t.image?.close?.(); }
  t.image = bitmap; t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true;
  peopleStats.gpu += t.userData.bytes = Math.round(bitmap.width * bitmap.height * 4 * 4 / 3); return t;
}
// What the pictures weigh on the graphics card decides how many bodies there can be: every body comes small (a quarter of the points, 5 MB), and only
// the few that are worn nearest are made sharp (15 MB; the normal maps stay at 512, which is all the cloth's weave needs).
const PICTURES = [['body', '_body.webp', true, 1024, 512], ['bodyN', '_body_n.webp', false, 512, 512], ['head', '_head.webp', true, 1024, 512], ['headN', '_head_n.webp', false, 512, 256], ['hair', '_hair.webp', true, 512, 256]];
/** Makes a body's pictures sharp or small again. Resolves when done. */
export async function refine(body, sharp) {
  if (body.busy || body.sharp === sharp) return; body.busy = true;
  try { await Promise.all(PICTURES.map(([k, end, srgb, big, small]) => body.pictures[k] && picture(body.info.id + end, sharp ? big : small, srgb, body.pictures[k]))); body.sharp = sharp; body.tries = 0; } catch { body.tries = (body.tries || 0) + 1; body.wait = performance.now() + 15000 * 4 ** (body.tries - 1); /* it stays as it is: asked again after 15 s, then a minute, and after the third time no more (sharpen) */ } finally { body.busy = false; }
}
// The normal maps hold roughness in blue (the normal's z follows from x and y); the body's picture holds in alpha where it is cloth, and only cloth takes the tint.
// Even black cloth gives back some two hundredths of the light: the pictures go down to nothing, and people in the shade came out as holes.
const NORMAL = THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );');
const ROUGH = 'float roughnessFactor = roughness;\n#ifdef USE_NORMALMAP\n  roughnessFactor *= texture2D( normalMap, vNormalMapUv ).b;\n#endif', CLOTH = '#ifdef USE_MAP\n  vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n  diffuseColor.rgb = sampledDiffuseColor.rgb * mix( vec3( 1.0 ), diffuse, sampledDiffuseColor.a ) * 0.97 + 0.022 * sampledDiffuseColor.a;\n#endif';
// Skin lets light through: a warm band where the sun's light turns to shade, which cloth does not have. (directLight is still the sun here, with its shadow: in the shade of a
// house there is no such band.)
const SKIN = k => `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  { float toSun = dot( normal, directionalLights[ 0 ].direction ); reflectedLight.directDiffuse += ( ${k} ) * diffuseColor.rgb * directLight.color * vec3( 1.0, 0.5, 0.38 ) * saturate( 1.0 - abs( toSun + 0.08 ) * 3.2 ) * 0.045; }
#endif`;
// By night the street is lit by a picture of its lamps and windows (style/street-light.js), not by lights: people take the same picture where they stand, as the
// ground does, and the cool fill a character of one's own gets there (characterFill), so that person and pavement agree.
const light = { peopleNight: { value: 0 }, peopleLux: { value: null }, peopleLuxSize: { value: 1 }, peopleFace: { value: new THREE.Vector2() } };
// The eyeballs take a round patch of the head's picture (the same in every head). A blink draws the skin of the cheek over them for a moment; a glance
// moves the patch a little under the ball, so the iris goes to the side. peopleFace: (lids shut 0..1, glance -1..1), set for each head as it is drawn.
const FACE = `#ifdef USE_MAP
  vec2 faceUv = vMapUv, fromEye = faceUv - vec2( 0.26, 0.935 ); float eyeball = step( length( fromEye ), 0.058 );
  faceUv.x += eyeball * peopleFace.y * 0.011;
  vec4 sampledDiffuseColor = texture2D( map, mix( faceUv, vec2( 0.435, 0.375 ) + fromEye * 0.25, eyeball * peopleFace.x ) );
  sampledDiffuseColor.rgb *= 1.0 - 0.22 * eyeball * peopleFace.x;
  diffuseColor *= sampledDiffuseColor;
#endif`;
const NIGHT = `if ( peopleNight > 0.5 ) {
    vec3 placeW = cameraPosition - inverseTransformDirection( normalize( vViewPosition ), viewMatrix ) * length( vViewPosition ), upW = inverseTransformDirection( normal, viewMatrix );
    vec3 lux = texture2D( peopleLux, placeW.xz / peopleLuxSize + 0.5 ).rgb;
    outgoingLight += diffuseColor.rgb * ( lux * 1.42 + vec3( 0.82, 0.88, 1.0 ) * 0.1 ) * ( 0.68 + 0.32 * upW.y );
  }
  #include <opaque_fragment>`;
/** Whether it is night in a town, and the picture of its lamps. */
export function lightPeople(world) { const on = world?.look === 'night' && world.lightField; light.peopleNight.value = on ? 1 : 0; light.peopleLux.value = on ? world.lightField : null; light.peopleLuxSize.value = world?.scene?.size || 1; }
function lit(m, kind) {
  m.onBeforeCompile = shader => { Object.assign(shader.uniforms, light); let f = shader.fragmentShader.replace('#include <opaque_fragment>', NIGHT);
    if (kind !== 'hair') f = f.replace('#include <roughnessmap_fragment>', ROUGH).replace('#include <normal_fragment_maps>', NORMAL).replace('#include <lights_fragment_end>', SKIN(kind === 'cloth' ? '1.0 - sampledDiffuseColor.a' : '1.0'));
    if (kind === 'cloth') f = f.replace('#include <map_fragment>', CLOTH); if (kind === 'skin') f = f.replace('#include <map_fragment>', FACE);
    shader.fragmentShader = 'uniform float peopleNight, peopleLuxSize; uniform sampler2D peopleLux; uniform vec2 peopleFace;\n' + f; };
  m.customProgramCacheKey = () => 'people-' + kind; return m;
}
// (a normal map's green is bright on what faces the top of its picture; with the flipped v of a glTF that is y turned over, as GLTFLoader does itself)
const surface = (map, normalMap, cloth) => { const k = cloth ? 0.85 : 0.7; return lit(new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(k, -k), roughness: 1, metalness: 0, envMapIntensity: 0.7 }), cloth ? 'cloth' : 'skin'); };

const bodies = new Map();
/** One body: its three shapes, its bones at rest and its pictures (small, or sharp at once). Asked for twice, it is loaded once. */
export function loadBody(lib, id, sharp = false) {
  if (!bodies.has(id)) bodies.set(id, (async () => {
    const info = lib.people.find(p => p.id === id), url = file(id + '.glb');
    const [gltf, body, bodyN, head, headN, hair] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url), ...PICTURES.map(([k, end, srgb, big, small]) => k !== 'hair' || info.hair ? picture(id + end, sharp ? big : small, srgb) : null)]);
    const person = gltf.scene.getObjectByName('Person') || gltf.scene, lods = [], skinned = []; person.updateMatrixWorld(true);
    for (let i = 0; i < 3; i++) { const parts = []; person.getObjectByName('LOD' + i)?.traverse(o => { if (o.isSkinnedMesh) { parts.push({ geometry: o.geometry, kind: o.material.name }); skinned.push(o); } }); lods.push(parts); }
    const skeleton = skinned[0].skeleton, pelvis = skeleton.bones[0];
    const materials = { head: surface(head, headN, false), hair: hair ? lit(new THREE.MeshStandardMaterial({ map: hair, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0, envMapIntensity: 0.4 }), 'hair') : null };
    for (const l of lods) for (const p of l) for (const a of [...Object.values(p.geometry.attributes), p.geometry.index]) peopleStats.gpu += a.count * a.itemSize * (a.array ?? a.data.array).BYTES_PER_ELEMENT;
    peopleStats.bodies++;
    return { info, lods, pelvis, sharp, busy: false, pictures: { body, bodyN, head, headN, hair }, names: skeleton.bones.map(b => b.name), inverses: skeleton.boneInverses, materials, cloth: () => surface(body, bodyN, true), tall: info.hip / lib.stand[info.sex] };
  })());
  return bodies.get(id);
}

const IDENTITY = new THREE.Matrix4(), NOFACE = new THREE.Vector2();
/** A body of its own bones on the shared shapes. only: the one shape to make (the player's), otherwise all three. */
function makeRig(body, { shadow = true, first = 0 } = {}) {
  const root = new THREE.Group(), pelvis = body.pelvis.clone(true), byName = {}; pelvis.traverse(b => { byName[b.name] = b; }); root.add(pelvis);
  const bones = body.names.map(n => byName[n]), skeleton = new THREE.Skeleton(bones, body.inverses), cloth = body.cloth(), hair = [], face = new THREE.Vector2();
  const lods = body.lods.map((parts, i) => { if (i < first) return null; const g = new THREE.Group(); g.visible = false;
    for (const p of parts) { const material = p.kind === 'body' ? cloth : body.materials[p.kind]; if (!material) continue; const m = new THREE.SkinnedMesh(p.geometry, material); m.bind(skeleton, IDENTITY); m.frustumCulled = false; m.castShadow = shadow && i < 2; m.receiveShadow = true; if (p.kind === 'hair') hair.push(m); if (p.kind === 'head') m.onBeforeRender = (_r, _s, _c, _g, material) => { light.peopleFace.value.copy(i ? NOFACE : face); material.uniformsNeedUpdate = true; }; g.add(m); }
    root.add(g); return g; });
  const legs = ['L', 'R'].map(k => [byName[k + '_Thigh'], byName[k + '_Calf'], byName[k + '_Foot']]), toes = ['L', 'R'].map(k => byName[k + '_Toe0']), parts = lods.map(g => g ? g.children.length : 0);
  const rig = { body, root, bones, pelvis, lods, hair, legs, toes, parts, face, tint: cloth.color, rest: pelvis.position.clone(), byName, lod: -1,
    show(i) { i = Math.max(first, i); if (i !== rig.lod) { for (let k = 0; k < 3; k++) if (lods[k]) lods[k].visible = k === i; rig.lod = i; } } };
  return rig;
}

// ------------------------------------------------------------------ poses: Float32Array(STRIDE), hips then turns, in the units of the file
export const hold = () => new Float32Array(STRIDE);
/** The pose of a clip at a phase (0..1, wraps), between its frames. */
export function sample(clip, phase, out) {
  const n = clip.frames, f = frac(phase) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, d = clip.data, a = i * STRIDE, b = ((i + 1) % n) * STRIDE;
  for (let c = 0; c < 3; c++) out[c] = d[a + c] + (d[b + c] - d[a + c]) * k;
  for (let q = 3; q < STRIDE; q += 4) { const s = d[a + q] * d[b + q] + d[a + q + 1] * d[b + q + 1] + d[a + q + 2] * d[b + q + 2] + d[a + q + 3] * d[b + q + 3] < 0 ? -k : k, r = 1 - k; out[q] = d[a + q] * r + d[b + q] * s; out[q + 1] = d[a + q + 1] * r + d[b + q + 1] * s; out[q + 2] = d[a + q + 2] * r + d[b + q + 2] * s; out[q + 3] = d[a + q + 3] * r + d[b + q + 3] * s; }
  return out;
}
/** into becomes into * (1 - w) + other * w. */
export function blend(into, other, w) {
  if (w <= 0) return into; const r = 1 - w;
  for (let c = 0; c < 3; c++) into[c] = into[c] * r + other[c] * w;
  for (let q = 3; q < STRIDE; q += 4) { const s = into[q] * other[q] + into[q + 1] * other[q + 1] + into[q + 2] * other[q + 2] + into[q + 3] * other[q + 3] < 0 ? -w : w; into[q] = into[q] * r + other[q] * s; into[q + 1] = into[q + 1] * r + other[q + 1] * s; into[q + 2] = into[q + 2] * r + other[q + 2] * s; into[q + 3] = into[q + 3] * r + other[q + 3] * s; }
  return into;
}
/** As blend, but only the bones from..to (in the order of the file) take the other pose: an arm that carries something while the rest walks. */
export function overlay(into, other, w, from, to) {
  const r = 1 - w; for (let i = from, q = 3 + from * 4; i <= to; i++, q += 4) { const k = into[q] * other[q] + into[q + 1] * other[q + 1] + into[q + 2] * other[q + 2] + into[q + 3] * other[q + 3] < 0 ? -w : w; for (let c = 0; c < 4; c++) into[q + c] = into[q + c] * r + other[q + c] * k; }
  return into;
}
export function pose(rig, p) {
  const k = 1e-4 * rig.body.tall, bones = rig.bones; rig.pelvis.position.set(rig.rest.x + p[0] * k, rig.rest.y + p[1] * k, rig.rest.z + p[2] * k);
  for (let i = 0, q = 3; i < NB; i++, q += 4) { const x = p[q], y = p[q + 1], z = p[q + 2], w = p[q + 3], l = 1 / Math.hypot(x, y, z, w); bones[i].quaternion.set(x * l, y * l, z * l, w * l); }
}
/** Metres covered by one cycle of a clip, for a body. */
const reach = (clip, rig) => clip.speed * clip.seconds * rig.body.tall;
/** How fast the ground goes by under the standing foot at a phase of a clip, against the clip's average (make-people.py): a clip advanced by ground / (reach * rate) keeps that foot still. */
export function rate(clip, phase) { const p = clip.pace; if (!p) return 1; const f = frac(phase) * p.length, i = Math.min(p.length - 1, Math.floor(f)); return p[i] + (p[(i + 1) % p.length] - p[i]) * (f - i); }

/** The dark under someone's feet: the sun's shadow map is spread over the whole town, far too coarse for a person a street away. */
function shade(count) {
  const n = 32, data = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.hypot(i - 15.5, j - 15.5) / 15.5, o = (j * n + i) * 4; data[o + 3] = Math.round(255 * Math.max(0, 1 - r) ** 1.6); }
  const map = new THREE.DataTexture(data, n, n); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#05070a', map, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), count);
  m.name = 'Shade under people'; m.count = 0; m.frustumCulled = false; m.renderOrder = 1; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m;
}
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vt = new THREE.Vector3(), vh = new THREE.Vector3(), vd = new THREE.Vector3(), vp = new THREE.Vector3(), ve = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), T = new THREE.Vector3(), H = new THREE.Vector3(), F = [new THREE.Vector3(), new THREE.Vector3()], rise = [0, 0];
/** Turns a bone by a rotation given in the world, whatever its parents are doing. */
function turnWorld(bone, r) { bone.parent.getWorldQuaternion(qa); bone.quaternion.premultiply(qb.copy(qa).invert().multiply(r).multiply(qa)); bone.updateWorldMatrix(false, true); }
/** Bends a limb of two bones so that its end comes to `target` (as far as it reaches; a target out of reach is no error), the joint towards `hint`. All in the world. */
function reachFor(upper, lower, end, target, hint) {
  upper.getWorldPosition(va); lower.getWorldPosition(vb); end.getWorldPosition(vc); const l1 = va.distanceTo(vb), l2 = vb.distanceTo(vc);
  vd.subVectors(target, va); const far = vd.length(), d = Math.min(l1 + l2 - 0.004, Math.max(Math.abs(l1 - l2) + 0.004, far)); vd.divideScalar(far || 1);
  vp.subVectors(hint, va); vp.addScaledVector(vd, -vp.dot(vd)); if (vp.lengthSq() < 1e-6) { vp.subVectors(vb, va); vp.addScaledVector(vd, -vp.dot(vd)); } vp.normalize();
  const cos = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))); ve.copy(va).addScaledVector(vd, l1 * cos).addScaledVector(vp, l1 * Math.sqrt(1 - cos * cos));          // where the joint goes
  turnWorld(upper, qr.setFromUnitVectors(vb.sub(va).normalize(), vt.subVectors(ve, va).normalize()));
  end.getWorldPosition(vc); lower.getWorldPosition(vb); vt.copy(va).addScaledVector(vd, d).sub(vb).normalize(); turnWorld(lower, qr.setFromUnitVectors(vc.sub(vb).normalize(), vt));
}
/**
 * Sets the feet on the ground that is under each of them, not under the middle of the body: on a kerb, a step or a slope one foot is higher than the other.
 * ground(x, z, y): the height there; base: the height the body was placed at. The hips go down with the lower foot and the knees bend for the rest.
 * (A difference of more than a step is a wall's foot or a drop, not somewhere to put a foot.)
 */
/** How far before the middle of the seat the hips of this body must be for its back to touch the back rest and not go through it: the body's own points (as posed, every third), arms and all, at the height of the back rest. */
function sitBack(rig, fwd, seat, back, lean) {
  let most = -Infinity; rig.pelvis.getWorldPosition(vc); const size = rig.root.scale.y, hx = vc.x, hz = vc.z, v = va;
  for (const m of rig.lods[0].children) { if (!m.isSkinnedMesh) continue; const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 3) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); const h = v.y - seat; if (h < 0.08 || h > 0.42) continue;
      const ax = v.x - hx, az = v.z - hz, across = ax * fwd.z - az * fwd.x; if (Math.abs(across) > 0.26 * size) continue;
      const need = -(ax * fwd.x + az * fwd.z) - back - lean * (h - 0.1); if (need > most) most = need; } }
  return most > -Infinity ? Math.max(-0.12, Math.min(0.12, most + 0.004)) : undefined;
}
function plant(rig, ground, base) {
  rig.root.updateMatrixWorld(true); let need = false;
  for (let i = 0; i < 2; i++) { rig.legs[i][2].getWorldPosition(F[i]); const g = ground(F[i].x, F[i].z, base + 0.3); rise[i] = Number.isFinite(g) && Math.abs(g - base) < 0.32 ? g - base : 0; if (Math.abs(rise[i]) > 0.012) need = true; }
  if (need) { const low = Math.min(rise[0], rise[1], 0); rig.pelvis.position.y += low / rig.root.scale.y; rig.root.updateMatrixWorld(true); rig.root.getWorldDirection(vh);
    for (let i = 0; i < 2; i++) { const [thigh, calf, foot] = rig.legs[i]; calf.getWorldPosition(H).addScaledVector(vh, 0.3); reachFor(thigh, calf, foot, T.copy(F[i]).setY(F[i].y + rise[i]), H); } }
  // and the sole lies as the ground lies, the more the nearer the foot is to it (a foot in the air keeps the clip's turn)
  rig.root.getWorldDirection(vh); rig.root.getWorldQuaternion(qa); const side = ve.copy(X).applyQuaternion(qa), size = rig.root.scale.y;
  for (let i = 0; i < 2; i++) { const foot = rig.legs[i][2], down = 1 - smooth(0.03, 0.14, (F[i].y - base) / size - 0.1); if (down <= 0) continue;
    const a = ground(F[i].x + vh.x * 0.16, F[i].z + vh.z * 0.16, base + 0.3), b = ground(F[i].x - vh.x * 0.06, F[i].z - vh.z * 0.06, base + 0.3); if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > 0.2) continue;
    const tilt = Math.atan2(a - b, 0.22) * down; if (Math.abs(tilt) > 0.02) turnWorld(foot, qr.setFromAxisAngle(side, -tilt)); }
}

// ------------------------------------------------------------------ what people have in their hands
/** Umbrellas, cups, bags and telephones, each kind one instanced shape. put(kind, matrix, colour) while drawing, done() after it. */
function things() {
  const M = (x, y, z, rx = 0, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1));
  const canopy = new THREE.LatheGeometry([[0.5, 0.62], [0.47, 0.655], [0.36, 0.735], [0.2, 0.79], [0.001, 0.815]].map(p => new THREE.Vector2(...p)), 8), rod = new THREE.CylinderGeometry(0.006, 0.006, 0.94, 6), loop = new THREE.TorusGeometry(0.055, 0.004, 4, 10, Math.PI);
  const shapes = {
    umbrella: mergeColored([{ geometry: canopy, color: '#ffffff' }, { geometry: rod, color: '#8b8f94', matrix: M(0, 0.36, 0) }, { geometry: new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), color: '#3a2a20', matrix: M(0, -0.03, 0) }]),
    cup: mergeColored([{ geometry: new THREE.CylinderGeometry(0.041, 0.031, 0.11, 12), color: '#f1eee8', smooth: true }, { geometry: new THREE.CylinderGeometry(0.0405, 0.035, 0.05, 12), color: '#a9794d', matrix: M(0, 0.004, 0).scale(new THREE.Vector3(1.04, 1, 1.04)), smooth: true }, { geometry: new THREE.CylinderGeometry(0.039, 0.044, 0.014, 12), color: '#2b2522', matrix: M(0, 0.06, 0), smooth: true }]),
    bag: mergeColored([{ geometry: new THREE.BoxGeometry(0.11, 0.3, 0.27), color: '#ffffff', matrix: M(0, -0.27, 0) }, ...[-0.04, 0.04].map(x => ({ geometry: loop, color: '#6b5a48', matrix: M(x, -0.12, 0, 0, Math.PI / 2).multiply(new THREE.Matrix4().makeScale(1, 2.1, 1)) }))]),
    phone: mergeColored([{ geometry: new THREE.BoxGeometry(0.068, 0.14, 0.009), color: '#15171a' }]),
  };
  const group = new THREE.Group(); group.name = 'In hand'; const list = {}, white = new THREE.Color('#ffffff');
  for (const [k, g] of Object.entries(shapes)) { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: k === 'umbrella' ? THREE.DoubleSide : THREE.FrontSide, roughness: k === 'phone' ? 0.25 : k === 'umbrella' ? 0.55 : 0.8, metalness: k === 'phone' ? 0.3 : 0 }), 48); m.name = `In hand: ${k}`; m.count = 0; m.frustumCulled = false; m.castShadow = k === 'umbrella' || k === 'bag'; m.setColorAt(0, white); group.add(m); list[k] = m; }
  return { group, list, put(kind, matrix, color) { const m = list[kind]; if (m.n < 48) { m.setMatrixAt(m.n, matrix); m.setColorAt(m.n++, color ? tone.set(color) : white); } }, begin() { for (const m of Object.values(list)) m.n = 0; }, done() { for (const m of Object.values(list)) { m.count = m.n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } };
}
const tone = new THREE.Color(), UMBRELLAS = ['#17191c', '#17191c', '#1f2b40', '#3a3f46', '#5b1f27', '#274436', '#8a8f96', '#b8a27a'], BAGS = ['#b08a5c', '#e8e4da', '#1e2023', '#2a3550', '#7d2f34', '#c9b48c'];
// the arms in the order of the file: collar bone, upper arm, forearm, hand
const ARM = { L: [6, 9], R: [14, 17] }, HOLDS = { umbrella: ['L', 'umbrella'], bag: ['L', 'bag'], cup: ['R', 'cup'], call: ['R', 'call'], phone: ['R', 'phone'] }, SAME = { cup: 'cup', call: 'call', phone: 'phone' };

// ------------------------------------------------------------------ those who walk the pavements, and those who stand about
const TINTS = [[1, 1, 1], [0.68, 0.77, 1], [1, 0.8, 0.66], [0.7, 0.92, 0.75], [0.56, 0.56, 0.6], [1, 0.92, 0.6], [0.9, 0.68, 0.84]], STAND = 0.22, BUSY = 0.7;   // standing (or sitting) and walking people for each one of quality.people: most of those who are out are on their way
/**
 * The pavements' edges where someone may stand, from the routes people walk (traffic.js walkRoutes: the road is on the right of each): every few metres one
 * place, by the houses. A place is taken or not, and by whom, by its own coordinates, so a town has the same people each time.
 */
/** A number 0..1 for a spot and a purpose, the same in every square that shows the spot: counted from the origin all squares share (town.origin, as scatter.js
 *  does), to the nearest `grain` metres, so that the last digit of a coordinate cannot change who stands there. */
export function chance(town, x, z, k, grain = 0.5) {
  const o = town?.origin || [0, 0]; let h = Math.imul(Math.round((x + o[0]) / grain) | 0, 0x9e3779b1) ^ Math.imul(Math.round((z + o[1]) / grain) | 0, 0x85ebca6b) ^ Math.imul(k | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const LATTICE = 7;
export function standingPlaces(walks, town) {
  const out = [], [ox, oz] = town.origin || [0, 0], hash = (x, z, k) => chance(town, x, z, k);
  // someone may stand where a route goes over a line of a lattice that is laid out from the common origin: the same spots in every square, wherever its routes begin
  const spot = (w, cx, cz, ux, uz) => { const h = hash(cx, cz, 1); if (h > 0.2) return;          // (few: a pavement is for walking)
    const side = 1.4 * (w.wide || 0) + 0.55 + hash(cx, cz, 3) * 0.5, x = cx + uz * side, z = cz - ux * side;          // (+: away from the road) by the houses, beyond the band the walkers of traffic.js keep to: 0.6 wide to the road's side of the line, 1.4 wide to the other
    if (Math.max(Math.abs(x), Math.abs(z)) > town.half - 4 || !town.walkable(x, z, null)) return; const along0 = Math.atan2(ux, uz), k = hash(cx, cz, 4);
    if (k < 0.55) { const dx = ux * 0.42, dz = uz * 0.42; out.push({ x: x - dx, z: z - dz, heading: along0, kind: 'talk', look: hash(cx, cz, 5) }, { x: x + dx, z: z + dz, heading: along0 + Math.PI, kind: 'listen', look: hash(cx, cz, 6) }); }   // two, face to face
    else out.push({ x, z, heading: along0 + (k < 0.85 ? -Math.PI / 2 : (hash(cx, cz, 7) - 0.5) * 2.4 - Math.PI / 2), kind: k < 0.85 ? 'phone' : 'look', look: hash(cx, cz, 5) }); };   // back to the wall
  for (const w of walks) { const pts = w.pts; let along = 0;
    for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1e-3) continue; const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, at = [];
      for (const [p, q, o] of [[a[0], b[0], ox], [a[1], b[1], oz]]) { if (Math.abs(q - p) < 1e-6) continue; const lo = Math.min(p, q) + o, hi = Math.max(p, q) + o; for (let n = Math.ceil(lo / LATTICE); n * LATTICE < hi; n++) at.push((n * LATTICE - o - p) / (q - p) * len); }
      for (const t of at.sort((m, n) => m - n)) if (along + t > 6 && w.length - along - t > 6) spot(w, a[0] + ux * t, a[1] + uz * t, ux, uz);          // (not at a corner, where people cut across)
      along += len; } }
  return out;
}
// Nobody stands, waits, talks or sits in the road. The classes of the ground people may stand on (surface.js): a lot, grass, sand, a plaza, a cemetery,
// a playground, a footpath, a pavement, a promenade; not a roadway, an alley or a track (with them their crossings, cycle lanes and parking bays).
const AFOOT = new Set([0, 1, 3, 4, 5, 6, 10, 12, 13]);
/** Whether a place and everything `margin` metres round it is ground to stand on. town.kind(x, z): the class there (without it nothing is known, and all is allowed). */
export function afoot(town, x, z, margin = 0.5) {
  if (!town.kind) return true; if (!AFOOT.has(town.kind(x, z))) return false;
  for (let k = 0; k < 8; k++) if (!AFOOT.has(town.kind(x + Math.sin(k * Math.PI / 4) * margin, z + Math.cos(k * Math.PI / 4) * margin))) return false;
  let open = 0; for (let k = 0; k < 8; k++) { const c = town.kind(x + Math.sin(k * Math.PI / 4) * 3, z + Math.cos(k * Math.PI / 4) * 3); if (c !== 9 && !(c >= 14 && c <= 17)) open++; }
  return open >= 3;          // (not an island or a strip between two carriageways: three metres on, the roadway is all round but for the strip itself)
}
/** Where people sit and where they wait for a bus: the benches and stops scatter.js has put down (userData.seats, userData.stops of what it built). */
export function sittingPlaces(city, town) {
  const out = [], ok = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < town.half - 4;          // (who sits where is decided by the bench or the stop and the seat's number: chance, the same in every square)
  city?.traverse(o => {
    for (const b of o.userData.seats || []) { const c = Math.cos(b.rot), s = Math.sin(b.rot);          // one or two on a bench, not on every bench
      for (const side of [-1, 1]) { const x = b.x + c * side * b.wide * 0.27, z = b.z - s * side * b.wide * 0.27;          /* (the middle of the seat: how far before the back the hips come to lie is each body's own matter, see sitBack) */ if (chance(town, b.x, b.z, side + 2) < 0.5 && ok(x, z)) out.push({ x, z, heading: b.rot, kind: 'sit', up: b.up, base: b.y, back: b.back ?? 0.2, lean: b.lean || 0, look: chance(town, b.x, b.z, side + 12) }); } }
    for (const p of o.userData.stops || []) { const c = Math.cos(p.rot), s = Math.sin(p.rot);          // beside the pole, looking the way the bus comes
      for (const [lx, lz, k] of [[0.9, -0.2, 1], [1.7, -0.45, 2], [-2.5, -0.3, 3]]) { const x = p.x + c * lx + s * lz, z = p.z - s * lx + c * lz; if (chance(town, p.x, p.z, 20 + k) < 0.6 && ok(x, z) && town.walkable(x, z, null)) out.push({ x, z, heading: p.rot + (chance(town, p.x, p.z, 30 + k) - 0.3) * 0.9, kind: k === 2 ? 'phone' : 'wait', look: chance(town, p.x, p.z, 40 + k) }); } }
  });
  for (const a of town.awnings || []) for (const k of a.len > 4.5 ? [-0.27, 0.27] : [0]) { const [nx, nz] = a.facing, x = a.x + nx * 0.55 + nz * a.len * k, z = a.z + nz * 0.55 - nx * a.len * k; if (ok(x, z) && town.walkable(x, z, null)) out.push({ x, z, heading: Math.atan2(nx, nz) + (chance(town, x, z, 50) - 0.5) * 0.9, kind: 'shelter', dry: true, look: chance(town, x, z, 51) }); }          // under an awning, back to the shop, when it rains
  return out;
}
/** Whether a place is out of the way of everyone who walks: half a metre and more from the band of each route (any route: at a corner and where paths meet another's runs by). */
export function clearOf(walks, x, z, berth = 0.5) {
  for (const w of walks) { const wide = w.wide || 0, lo = -(0.6 * wide + berth), hi = 1.4 * wide + berth, pts = w.pts; if (w.box && (x < w.box[0] || x > w.box[2] || z < w.box[1] || z > w.box[3])) continue;
    if (!w.box) { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q[0]); z0 = Math.min(z0, q[1]); x1 = Math.max(x1, q[0]); z1 = Math.max(z1, q[1]); } w.box = [x0 - 3, z0 - 3, x1 + 3, z1 + 3]; if (x < w.box[0] || x > w.box[2] || z < w.box[1] || z > w.box[3]) continue; }
    for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 1e-3) continue; const ux = dx / len, uz = dz / len, t = (x - a[0]) * ux + (z - a[1]) * uz, side = (x - a[0]) * uz - (z - a[1]) * ux;
      if (t > -berth && t < len + berth && side > lo && side < hi) return false; } }
  return true;
}
/** Every place to stand or sit in a town: those of the routes and of the benches and stops, less whatever is not ground to stand on or lies in a parking bay. */
export function placesIn(town, walks, city = null) {
  const parked = []; city?.traverse(o => { if (o.userData.parked) parked.push(...o.userData.parked); });
  return [...sittingPlaces(city, town), ...standingPlaces(walks, town)].filter(p => afoot(town, p.x, p.z, p.kind === 'wait' ? 0.4 : 0.5) && (p.kind === 'shelter' || clearOf(walks, p.x, p.z)) && !parked.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 2.6));
}
/** Who stood about in the last square goes on doing so in the next (shift: from its places to the new ones), but for those who are no longer on a pavement or
    a lawn there. Whoever sits keeps the seat only where the next square has it too: without it they sat on air. */
export function carryOver(standing, places, next, shift) {
  for (let i = standing.length - 1; i >= 0; i--) { const o = standing[i]; o.x += shift[0]; o.z += shift[1]; o.y += shift[2] || 0; o.place = { taken: true };
    const seat = o.kind === 'sit' && places.find(p => p.kind === 'sit' && !p.taken && Math.hypot(p.x - o.x, p.z - o.z) < 0.5); if (seat) { seat.taken = true; Object.assign(o, { x: seat.x, z: seat.z, heading: seat.heading, up: seat.up, place: seat }); }
    if ((o.kind === 'sit' && !seat) || Math.max(Math.abs(o.x), Math.abs(o.z)) > next.half - 3 || !afoot(next, o.x, o.z, 0.4)) standing.splice(i, 1); }
}
/** lite: a phone. Returns { group, has(o), most(cap), enter(town, walks, shift), blocks(x, z, y, from, body), update(dt, people, camera, frustum, me) }: see street-life.js. */
export function createPeople({ lite = false, warm = null, sim = null, random = Math.random } = {}) {
  const group = new THREE.Group(); group.name = 'People'; const states = new Map(), spare = new Map(), loaded = [], failed = new Set(), A = hold(), B = hold(), ball = new THREE.Sphere(new THREE.Vector3(), 1.6);
  const shades = shade(96), spot = new THREE.Matrix4(), turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), wide = new THREE.Vector3(); group.add(shades);
  const hands = things(); group.add(hands.group); const D = hold(), E = hold(), S = [new THREE.Vector3(), new THREE.Vector3()], stood = new THREE.Vector3(), sat = new THREE.Vector3(), was = { x: 0, z: 0, still: 0 }, bound = new Map();          // (bound: the places people are on their way to)
  let lib = null, loading = false, off = false, serial = 0, town = null, places = [], standing = [], tick = 0, focus = 0, names = 0;
  let cast = [];                                                             // the bodies there are to choose from: all but the one who is played
  loadLibrary().then(l => { lib = l; cast = l.people.filter(p => p.id !== PLAYER); }, () => { off = true; });
  const want = () => Math.min(cast.length, lite ? 3 : Math.max(6, quality.people)), wish = o => cast[Math.floor(frac(o.look * 7.13) * want())].id;
  /** The bodies worn nearest are sharp, as many as the level allows (none on a phone): one becomes sharp when someone in it comes close, and the one
   *  whose wearers are all far off gives its place up. One change at a time; nothing is fetched again that the browser has kept. */
  function sharpen() {
    const room = lite || quality.people <= 10 ? 0 : quality.people >= 24 ? 7 : 6; if (loaded.some(b => b.busy)) return;
    for (const b of loaded) b.nearest = Infinity; for (const s of states.values()) if (s.rig.root.visible && s.far < s.rig.body.nearest) s.rig.body.nearest = s.far;
    const sharp = loaded.filter(b => b.sharp), most = sharp.reduce((a, b) => !a || b.nearest > a.nearest ? b : a, null), next = loaded.filter(b => !b.sharp && b.nearest < 12 && !(b.tries >= 3) && !(b.wait > performance.now())).reduce((a, b) => !a || b.nearest < a.nearest ? b : a, null);
    if (sharp.length > room) refine(most, false); else if (next && sharp.length < room) refine(next, true); else if (next && most && most.nearest > Math.max(25, next.nearest * 3)) refine(most, false);
  }
  function fetchNext(people, eye) {   // the body wished for by whoever is nearest and has not got it
    if (loading || off || !lib || loaded.length + failed.size >= want()) return; let id = null, near = Infinity;
    for (const list of [people, standing]) for (const o of list) { const w = wish(o), d = Math.hypot(o.x - eye.x, o.z - eye.z); if (d < near && !failed.has(w) && !loaded.some(b => b.info.id === w)) { near = d; id = w; } }
    id ??= cast.slice(0, want()).find(p => !failed.has(p.id) && !loaded.some(b => b.info.id === p.id))?.id; if (!id) return;
    loading = true; loadBody(lib, id).then(async b => { if (warm) { const rig = makeRig(b, { shadow: !lite, first: lite ? 1 : 0 }); try { await warm(rig.root); } catch { /* shown all the same */ } spare.set(b, [rig]); } loaded.push(b); },   // (its programs are made before anyone wears it, not in the frame they appear in)
      () => { failed.add(id); peopleStats.failed++; }).finally(() => { loading = false; });
  }
  function retire(s) { group.remove(s.rig.root); if (!spare.has(s.rig.body)) spare.set(s.rig.body, []); spare.get(s.rig.body).push(s.rig); }
  /** The body for someone: the one wished for unless another of it is within sight, otherwise the one whose nearest wearer is furthest; and a tint no wearer near by has. */
  function choose(o, self = null) {
    let best = null, most = -1, tints = 0; const w = wish(o);
    for (const b of loaded) { let near = 80; for (const s of states.values()) if (s !== self && s.rig.body === b) near = Math.min(near, Math.hypot(s.o.x - o.x, s.o.z - o.z)); const score = Math.min(near, 45) + (b.info.id === w ? 0.5 : 0) + frac(o.look * 3.3 + b.info.height * 7) * 0.3; if (score > most) { most = score; best = b; } }
    for (const s of states.values()) if (s !== self && s.rig.body === best && Math.hypot(s.o.x - o.x, s.o.z - o.z) < 60) tints |= 1 << s.tint;
    let tint = Math.floor(frac(o.look * 29.3) * TINTS.length); for (let k = 0; k < TINTS.length && tints & (1 << tint); k++) tint = (tint + 1) % TINTS.length;
    return { body: best, tint };
  }
  /** Whether someone within 25 m wears the same body in the same colour. */
  const twin = (o, self) => { for (const s of states.values()) if (s !== self && s.rig.body === self.rig.body && s.tint === self.tint && Math.hypot(s.o.x - o.x, s.o.z - o.z) < 25) return true; return false; };
  function enlist(o, self = null) {
    if (!loaded.length) return null; const { body, tint } = choose(o, self); if (loaded.length < 3 && loaded.length + failed.size < want()) for (const s of states.values()) if (s.rig.body === body && Math.hypot(s.o.x - o.x, s.o.z - o.z) < 4) return null;          // (two who are out together do not look the same: the second waits for another body to come)
    const rig = spare.get(body)?.pop() || makeRig(body, { shadow: !lite, first: lite ? 1 : 0 }), sex = body.info.sex, C = lib.clips;
    const high = 1 + (frac(o.look * 3.71) - 0.5) * 0.12, build = high * (1 + (frac(o.look * 9.17) - 0.5) * 0.1);          // six in a hundred taller or shorter, and broader or slighter
    rig.tint.setRGB(...TINTS[tint]); rig.root.scale.set(build, high, build); group.add(rig.root);
    return { o, rig, tint, bodies: loaded.length, far: 0, walk: gaitOf(o, body, high), mood: makeMood(o.look, random), cur: null, old: null, x: 1, hold: 0, talk: 0, phase: frac(o.look * 37.9), move: o.v > 0.3 ? 1 : 0, down: o.kind === 'sit' && !o.came ? 1 : 0, seen: 0, turn: Math.floor(frac(o.look * 61.7) * 45), lids: 1 + 4 * frac(o.look * 23.9), glance: 0, gaze: 0, eyes: 0, jog: 0, owed: 0, C };
  }
  /** The recorded walk for someone's pace, and among those that fit equally well one of their own. */
  function gaitOf(o, body, high) {
    const v = o.pace || 1.2, sex = body.info.sex, off = ['slow', 'stroll', 'walk', 'walk2', 'brisk'].map(k => lib.clips[`${sex}_${k}`]).filter(Boolean).map(c => [c, Math.abs(c.speed * body.tall * high - v)]).sort((a, b) => a[1] - b[1]), near = off.filter(q => q[1] < off[0][1] + 0.12);
    return near[Math.floor(frac(o.look * 83.1) * near.length)][0];
  }
  /** Goes over to a movement: from the one there is, within half a second. A pose comes out in `into`. */
  function play(s, name, dt, into) {
    const sex = s.rig.body.info.sex, clip = s.C[`${sex}_${name}`] || s.C[`${sex}_idle`], step = q => { q.t += dt / (q.clip.seconds || 1); };
    if (!s.cur || s.cur.clip !== clip) { s.old = s.cur; s.x = s.old ? 0 : 1; s.cur = { clip, t: name === s.mood.once ? 0 : frac(s.o.look * 11.3) }; }
    step(s.cur); sample(s.cur.clip, s.cur.t, into); if (s.x < 1) { s.x = Math.min(1, s.x + dt / 0.55); step(s.old); blend(into, sample(s.old.clip, s.old.t, D), 1 - smooth(0, 1, s.x)); } return into;
  }
  /** What someone is doing who does not walk: the kinds of manners.js. */
  const doing = o => { if (o.talk && o.mate) return o.talk.who === o.id ? 'talk' : 'listen'; const a = o.act; if (a) return a.kind === 'chat' ? (o.with || o).chat?.who === o.id ? 'talk' : 'listen' : a.show || a.kind; return o.kind === 'talk' || o.kind === 'listen' ? 'idle' : o.kind || 'idle'; };
  /** Someone new in a place, or two who talk there. */
  function take(p, y, more = null) {
    p.taken = true; const o = { id: 'at' + (++names), x: p.x, y, z: p.z, heading: p.heading, look: p.look, kind: p.kind, up: p.up || 0, v: 0, place: p, carry: null, stay: staying(p.kind, random()) * (0.3 + 0.7 * random()), ...more };
    if (!more) { const k = frac(o.look * 19.3), wet = town.weather === 'rain'; if (o.kind === 'sit') { if (frac(o.look * 83.7) < 0.5) o.carry = 'phone'; } else if (wet && !p.dry && k < 0.75) o.carry = 'umbrella'; else if (o.kind === 'phone' && k < 0.3) o.kind = 'call'; else if (['idle', 'look', 'wait'].includes(o.kind)) { if (k < 0.2) o.kind = 'cup'; else if (k < 0.42) o.carry = 'bag'; } }
    if (o.kind === 'cup' || o.kind === 'call' || o.kind === 'phone') { if (o.carry !== 'umbrella') o.carry = o.kind; } standing.push(o); return o;
  }
  const wire = () => town.danger?.() || null, full = () => off || !loaded.length ? 0 : Math.round((quality.people * (lite ? 0.25 : STAND) + (town.weather === 'rain' && town.awnings?.length ? 2 : 0)) * crowd(town.hour, town.weather)), fair = p => !(p.kind === 'sit' && (town.weather === 'rain' || town.weather === 'snow')) && !(p.kind === 'shelter' && town.weather !== 'rain') && !nearDanger(wire(), p.x, p.z, KEEP_OFF + 1);
  const front = o => [o.place.x + Math.sin(o.place.heading) * 0.5, o.place.z + Math.cos(o.place.heading) * 0.5];          // (where someone stands who is about to sit down, or has just got up)
  /** The ways round a bench from its front to behind it, by either end. */
  const round = (o, back = false) => { const { x, z, heading } = o.place, s = Math.sin(heading), c = Math.cos(heading); return [1.6, -1.6, 2.4, -2.4].map(k => { const l = [0.9, -0.95].map(f => [x + c * k + s * f, z - s * k + c * f]); return back ? l.reverse() : l; }); };
  /** Those who have stood long enough walk on, and some who walk stay for a while where there is room: the same person all along. */
  function comeAndGo(people) {
    if (!sim) return; const hot = wire();
    for (const [p, place] of bound) { if (p.arrived) { bound.delete(p); sim.leave(p); take(place, p.y, { id: p.id, x: place.kind === 'sit' ? place.x : p.x, z: place.kind === 'sit' ? place.z : p.z, heading: p.heading, look: p.look, carry: p.carry, came: true, kind: p.carry === 'call' || p.carry === 'cup' ? p.carry : place.kind }); } else if (p.gone || !p.goal) { bound.delete(p); place.taken = false; } }
    for (let i = standing.length - 1; i >= 0; i--) { const o = standing[i], s = states.get(o.id); o.stay -= 0.3;
      if (hot && o.kind !== 'sit' && nearDanger(hot, o.x, o.z, STARE)) { if (!o.stare) { o.stare = true; const k = frac(o.look * 43.7); o.want = Math.atan2(hot[0][0] - o.x, hot[0][1] - o.z) + (k - 0.5) * 0.3; if (!o.carry) o.kind = k < 0.3 ? 'photo' : k < 0.45 ? 'call' : 'look'; if (o.mate) part(o); } }
      if (hot && nearDanger(hot, o.x, o.z, KEEP_OFF)) o.stay = Math.min(o.stay, random() * 3);
      if (o.stay > 0) continue; const [x, z] = o.kind === 'sit' ? front(o) : [o.x, o.z], ways = o.kind === 'sit' ? round(o) : []; if (o.kind === 'sit' && s?.down > 0.02 && s.rig.root.visible && (o.rise || sim.join({ ...o, x, z, round: ways }, true))) { o.rise = true; continue; }
      const p = sim.join({ ...o, x, z, round: ways }); if (!p) { o.rise = false; o.stay = 40 + random() * 60; continue; }
      if (o.carry && o.carry !== p.carry && p.carry !== 'umbrella') p.carry = o.carry; else if (!o.carry && p.carry && p.carry !== 'phone' && p.carry !== 'call') p.carry = null;          // (nothing comes out of the air as one sets off)
      const m = o.mate; if (m) { part(o); m.stay = Math.min(m.stay, 3 + random() * 25); const q = states.get(m.id); if (q && random() < 0.5 && !m.carry) q.mood.ask('wave', q.C[`${q.rig.body.info.sex}_wave`]?.seconds || 2.8); }
      o.place.taken = false; standing.splice(i, 1); }
    if (standing.length + bound.size < full()) for (const p of people) { if (p.dog || p.with || p.goal || p.act || p.met || p.running || p.nerves?.fear || random() > 0.4) continue; const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      const to = places.find(q => { if (q.taken || q.mate || (q.kind === 'sit' && p.carry === 'umbrella') || p.needs && p.needs.wants(q.kind) < (q.kind === 'shelter' ? 0.3 : 0.75)) return false; const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); return d > 1 && d < 6.5 && dx * fx + dz * fz > d * 0.35 && fair(q) && !standing.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 0.8); }); if (!to) continue;
      const [x, z] = to.kind === 'sit' ? front({ place: to }) : [to.x, to.z]; if (sim.settle(p, x, z, to.kind === 'sit' ? round({ place: to }, true) : [])) { to.taken = true; bound.set(p, to); p.needs?.had(to.kind); break; } }          // (each thing of the street is there for a need, manners.js OFFERS: whoever has it goes over)
  }
  const part = o => { const m = o.mate; o.mate = o.talk = null; if (m) { m.mate = m.talk = null; if (m.kind === 'talk' || m.kind === 'listen') m.kind = 'look'; } };
  /** Who stands about now: the nearest places, as many as there may be; someone new comes only out of sight or far off, and stays until left well behind. */
  function gather(me, frustum) {
    const most = full();
    for (let i = standing.length - 1; i >= 0; i--) { const o = standing[i], d = Math.hypot(o.x - me.x, o.z - me.z); if (d > 115 || (standing.length > most && (d > 60 || !frustum.intersectsSphere(ball.set(va.set(o.x, o.y + 1, o.z), 1.6))))) { part(o); o.place.taken = false; standing.splice(i, 1); } }
    if (standing.length >= most) return; let tries = 0;
    for (const p of places) { if (p.taken || p.mate?.taken || !fair(p)) continue; const d = Math.hypot(p.x - me.x, p.z - me.z); if (d > 100 || d < 5) continue; const y = town.ground(p.x, p.z, me.y); if (!Number.isFinite(y) || Math.abs(y - me.y) > 12) continue;
      if (d < 78 && frustum.intersectsSphere(ball.set(va.set(p.x, y + 1, p.z), 1.6))) continue; if (standing.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 0.6)) continue;
      const o = take(p, y); if (p.mate) { const m = take(p.mate, town.ground(p.mate.x, p.mate.z, me.y)); o.mate = m; m.mate = o; m.stay = o.stay; o.talk = m.talk = makeTalk(o.id, random); } if (standing.length >= most || ++tries > 6) break; }
  }
  return { group, get bodies() { return loaded.length; }, get states() { return states; }, get standing() { return standing; }, get places() { return places; },
    /** Whether this one is drawn here (then street-life.js leaves it out). */
    has: o => states.has(o.id),
    /** How many may walk about: as the level says once a body is there; until then no more than the simple figures can show. (About half as many again stand: STAND.) */
    most: cap => loaded.length ? Math.round(quality.people * (lite ? 1 : BUSY)) : Math.min(cap, quality.people),
    /** Into a town (see enter in street-life.js). With a shift, those who stand go on standing where they are until they are left behind. */
    enter(next, walks, shift = null, city = null) {
      town = next; bound.clear(); places = placesIn(next, walks, city);
      for (let i = 0; i < places.length; i++) { const p = places[i]; if (p.kind !== 'talk' && p.kind !== 'listen') continue; const q = places[i + 1]; if (p.kind === 'talk' && q?.kind === 'listen' && Math.hypot(p.x - q.x, p.z - q.z) < 1) { p.mate = q; q.mate = p; i++; } else p.kind = 'look'; }          // (nobody talks to the air: where there is room for only one of two, one stands and looks about)
      if (!shift) { standing.length = 0; return; }
      carryOver(standing, places, next, shift); for (const o of standing) if (o.mate && !standing.includes(o.mate)) part(o);
    },
    /** Whether someone who stands is in the way at (x, z); one may always move away. */
    blocks(x, z, y, from, body = 0.3) { for (const o of standing) { if (!states.has(o.id) || Math.abs(o.x - x) > 2 || Math.abs(o.z - z) > 2 || (y != null && Math.abs(y - o.y) > 1.8)) continue; const d = Math.hypot(o.x - x, o.z - z); if (d < body + 0.22 && !(from && d >= Math.hypot(o.x - from.x, o.z - from.z))) { if (from) sim?.bump(o); return true; } } return false; },
    update(dt, people, camera, frustum, me = camera.position) {
      if (off || !town) return; const t0 = performance.now(), near = quality.near, eye = camera.position, drawn = peopleStats.drawn; fetchNext(people, eye); serial++; let dark = 0, calls = 0; hands.begin(); drawn[0] = drawn[1] = drawn[2] = 0;
      if ((tick -= dt) <= 0) { tick = 0.3; comeAndGo(people); gather(me, frustum); }
      const speed = Math.hypot(me.x - was.x, me.z - was.z) / Math.max(dt, 1e-3), hot = wire(); was.still = speed < 0.2 ? was.still + dt : 0; was.x = me.x; was.z = me.z;
      for (const o of standing) { if (o.talk && o.talk.who !== undefined && o.id < o.mate.id) o.talk.step(dt, o.id, o.mate.id); if (o.want == null) o.want = o.place.heading ?? o.heading; const to = Math.atan2(Math.sin(o.want - o.heading), Math.cos(o.want - o.heading)); o.heading += Math.max(-2 * dt, Math.min(2 * dt, to * Math.min(1, dt * 5))); if (o.came && Math.abs(to) < 0.1) o.came = false; }
      for (const o of people) if (o.with && o.rank !== 2) (o.with.chat ??= makeTalk(o.id, random)).step(dt, o.id, o.with.id);
      if ((focus -= dt) <= 0) { focus = 0.7; sharpen(); }
      for (const list of [people, standing]) for (const o of list) {
        let s = states.get(o.id);
        if (s && s.bodies !== loaded.length && (!s.rig.root.visible || s.far > 25)) { s.bodies = loaded.length; if (choose(o, s).body !== s.rig.body) { retire(s); states.delete(o.id); s = null; } }   // a body that has come since may suit better: changed where it is not noticed
        if (s && (serial + s.turn) % 45 === 0 && (!s.rig.root.visible || s.far > 30) && loaded.length > 1 && twin(o, s)) { retire(s); states.delete(o.id); s = null; }          // two alike have come near each other: the one nobody looks at changes
        if (!s) { s = enlist(o); if (!s) continue; states.set(o.id, s); }
        if (s.o !== o) { s.o = o; s.walk = gaitOf(o, s.rig.body, s.rig.root.scale.y); }          // (who stood walks now, or the other way about)
        s.seen = serial; const rig = s.rig, size = rig.root.scale.y; rig.root.position.set(o.x, o.y, o.z); rig.root.rotation.y = o.heading;
        s.move += (smooth(0.05, 0.45, Math.abs(o.v)) - s.move) * (1 - Math.exp(-dt * 7)); s.jog += ((o.running && o.v > 1.7 ? 1 : 0) - s.jog) * (1 - Math.exp(-dt * 5)); { const jog = s.C[`${rig.body.info.sex}_run`]; s.phase = frac(s.phase + dt * o.v / ((reach(s.walk, rig) * rate(s.walk, s.phase) * (1 - s.jog) + (s.jog > 0.01 ? reach(jog, rig) * rate(jog, s.phase) * s.jog : 0)) * size)); }
        ball.center.set(o.x, o.y + 1, o.z); const d = s.far = eye.distanceTo(ball.center), seen = frustum.intersectsSphere(ball); rig.root.visible = seen || d < 30;          // (near by, its shadow may still fall into the picture)
        if (!rig.root.visible) continue; if (d < 70 && dark < 96) shades.setMatrixAt(dark++, spot.compose(va.set(o.x, o.y + 0.03, o.z), turn.setFromAxisAngle(UP, o.heading), wide.set(0.62 * size, 1, (0.62 + 0.3 * s.move) * size)));
        const lod = d < near ? 0 : d < near * 2.2 ? 1 : 2; rig.show(lod); drawn[rig.lod]++; calls += rig.parts[rig.lod] * (rig.lod < 2 && !lite ? 2 : 1);
        const kind = doing(o), sex = rig.body.info.sex, sits = o.kind === 'sit' && s.down > 0.5, carry = o.carry && kind !== 'photo' ? o.carry : null, w = HOLDS[carry];
        if (o.kind === 'sit') s.down = Math.max(0, Math.min(1, s.down + (o.rise ? -dt : o.came ? 0 : dt) / 1.3));
        // far off, or only its shadow in the picture: the limbs move at a third of the pictures (the place at every one)
        const idle = (lod === 2 || !seen) && o.kind !== 'sit' && (serial + s.turn) % 3 !== 0; s.owed += dt; const other = o.with || (o.v > 0.3 && o.led && people.find(q => q.with === o)) || null; if (!idle) { const dt = s.owed; s.owed = 0;
        s.mood.step(o.kind === 'sit' && !sits ? 'idle' : kind, dt, { hands: !carry || carry === kind, hour: town.hour, seconds: n => Math.min(16, s.C[`${sex}_${n}`]?.seconds || 4) });
        if (s.move > 0.005) { sample(s.walk, s.phase, A); if (s.jog > 0.01) blend(A, sample(s.C[`${sex}_run`], s.phase, B), s.jog); } if (s.move < 0.995) { play(s, s.mood.once || s.mood.rest, dt, B); if (s.move > 0.005) blend(A, B, 1 - s.move); else A.set(B); }
        s.time = (s.time ?? o.look * 30) + dt; const speaks = other && ((o.with || o).chat?.who === o.id);
        s.hold += ((w && (o.kind !== 'sit' || sits && carry === 'phone') ? SAME[carry] === kind ? s.move : 1 : 0) - s.hold) * (1 - Math.exp(-dt * 6)); if (w && s.hold > 0.01) overlay(A, sample(s.C[`${sex}_${w[1]}`], s.time / s.C[`${sex}_${w[1]}`].seconds, E), s.hold, ...ARM[w[0]]);          // the arm that holds something keeps holding it as one walks
        s.talk += ((speaks && s.move > 0.5 ? 0.75 : 0) - s.talk) * (1 - Math.exp(-dt * 2.5)); if (s.talk > 0.01 && w?.[0] !== 'R') overlay(A, sample(s.C[`${sex}_talk`], s.time / s.C[`${sex}_talk`].seconds, E), s.talk, ...ARM.R);          // (and the free one speaks with them)
        pose(rig, A); }
        const part = o.kind === 'sit' && s.down < 1 ? smooth(0, 1, s.down) : 1, F0 = S; if (part < 1) { const [x, z] = front(o); stood.set(x, o.y, z); }
        if (o.kind === 'sit' && part <= 0) { rig.root.position.copy(stood); if (d < Math.min(near, 25) && seen) plant(rig, town.ground, o.y); }
        else if (o.kind === 'sit') {          // on the seat, the back against the back rest, the feet on the ground that is under them: the shins take up what the bench is lower or higher than the chair of the clip
          const P = o.place || o, base = Number.isFinite(P.base) ? P.base : o.y, seat = base + o.up;          // (the bench stands level on its own ground, which on a slope is not the ground under the sitter)
          rig.root.updateMatrixWorld(true); rig.pelvis.getWorldPosition(vc); rig.root.position.y += seat + 0.09 * size - vc.y; rig.root.getWorldDirection(vh);
          if (lod === 0 && rig.lods[0] && s.sat !== size) { s.sat = size; rig.root.updateMatrixWorld(true); s.fore = sitBack(rig, vh, seat, P.back ?? 0.2, P.lean || 0); }          // (measured once on the body itself, so that a thick one sits further forward than a thin one)
          const fore = s.fore ?? Math.max(-0.12, Math.min(0.12, 0.24 * size - (P.back ?? 0.2) - 0.4 * (P.lean || 0)));          // (from afar: what the bodies measure on the average)
          rig.root.updateMatrixWorld(true); rig.pelvis.getWorldPosition(vc); rig.root.position.x += o.x + vh.x * fore - vc.x; rig.root.position.z += o.z + vh.z * fore - vc.z;          // the hips themselves on the place (the clip's chair is not under the middle of the body)
          if (d < near) { rig.root.updateMatrixWorld(true);          // the thighs lie on the seat (the knee no lower than their thickness above it), and the shins go from there to the ground: forward where the seat is low for the legs, never through the slats
            for (const [thigh, calf, foot] of rig.legs) { calf.getWorldPosition(H); foot.getWorldPosition(T); const shin = H.distanceTo(T); let out = 0.1, floor = base, knee = 0, drop = 0;
              for (let k = 0; k < 2; k++) { const g = town.ground(H.x + vh.x * out, H.z + vh.z * out, seat); floor = Math.min(seat, Number.isFinite(g) && g > base - 0.6 ? g : base) + 0.1 * size;          /* (ground that rises before the bench lifts the feet, at most to the seat) */ knee = Math.max(seat + 0.03 * size, Math.min(Math.max(H.y, seat + 0.06 * size), floor + shin)); drop = knee - floor; out = drop < shin ? Math.sqrt(shin * shin - drop * drop) : 0; }
              const fx = H.x + vh.x * out, fz = H.z + vh.z * out; T.set(fx, knee - Math.min(drop, shin), fz); H.y = knee + 0.3; H.addScaledVector(vh, 0.3); reachFor(thigh, calf, foot, T, H);
              if (drop <= shin + 0.02) { const a = town.ground(fx + vh.x * 0.16, fz + vh.z * 0.16, seat), b = town.ground(fx - vh.x * 0.06, fz - vh.z * 0.06, seat), toe = rig.toes[rig.legs[0][2] === foot ? 0 : 1]; let tilt = Math.atan2(a - b, 0.22); if (!Number.isFinite(tilt) || Math.abs(tilt) > 0.35) tilt = 0;          // the sole lies as the ground lies, and the toes do not dip into it
                if (toe) { thigh.updateMatrixWorld(true); toe.getWorldPosition(vd); const g = town.ground(vd.x, vd.z, seat), reach = Math.hypot(vd.x - fx, vd.z - fz) || 0.15, low = (Number.isFinite(g) ? g : floor - 0.1 * size) + 0.022 * size - (vd.y + Math.tan(tilt) * reach); if (low > 0) tilt += Math.min(0.5, low / reach); }
                if (Math.abs(tilt) > 0.02) { rig.root.getWorldQuaternion(qa); turnWorld(foot, qr.setFromAxisAngle(ve.copy(X).applyQuaternion(qa).normalize(), -tilt)); } } } }
          if (part < 1) {          // sitting down or getting up: the hips go between where they are standing before the seat and on it, the feet stay on the ground
            rig.root.updateMatrixWorld(true); rig.legs.forEach((l, i) => l[2].getWorldPosition(F0[i])); sat.copy(rig.root.position); const seated = E; seated.set(A); sample(s.C[`${sex}_idle`], frac(o.look * 11.3), B);
            pose(rig, B); rig.root.position.copy(stood); rig.root.updateMatrixWorld(true); rig.legs.forEach((l, i) => l[2].getWorldPosition(F[i])); pose(rig, blend(B, seated, part)); rig.root.position.lerpVectors(stood, sat, part); rig.root.updateMatrixWorld(true); rig.root.getWorldQuaternion(qa); turnWorld(rig.byName.Spine, qr.setFromAxisAngle(ve.copy(X).applyQuaternion(qa).normalize(), 0.55 * Math.sin(Math.PI * part)));          /* (the chest goes forward over the feet) */ rig.root.getWorldDirection(vh);
            rig.legs.forEach(([thigh, calf, foot], i) => { T.lerpVectors(F[i], F0[i], part); calf.getWorldPosition(H).addScaledVector(vh, 0.3); reachFor(thigh, calf, foot, T, H); }); } }
        else if (d < Math.min(near, 25) && seen) plant(rig, town.ground, o.y);
        if (d < 24 && seen) {          // a face that lives: the lids shut for a moment every few seconds, whoever one talks with is looked at now and then, and whoever comes close for a while
          if ((s.lids -= dt) < -0.13) s.lids = 1.6 + 4 * frac(s.lids * 91.7 + o.look * 13); rig.face.x = s.lids < 0 ? 1 : 0;
          const to = (x, z) => { const a = Math.atan2(x - o.x, z - o.z) - o.heading; return Math.atan2(Math.sin(a), Math.cos(a)); }, by = Math.hypot(me.x - o.x, me.z - o.z), yaw = to(me.x, me.z), busy = kind === 'phone' || kind === 'photo' || carry === 'phone' && s.move > 0.5; let aim = 0;
          if (s.move > 0.5 && !s.met && !busy && !other && kind !== 'call' && speed < 2.4 && by < 2.8 && Math.abs(yaw) < 1.2) { s.met = true; if (frac(o.look * 57.9) < 0.3) { s.glance = 1.6; sim?.speak(o, 'greet'); } }          // (now and then someone who comes by says good day)
          if ((s.glance -= dt) < -5 && by < (speed > 4 ? 14 : 4.5) && Math.abs(yaw) < 1.5 && !busy) s.glance = 1.5 + 2 * frac(o.look * 5.3 + serial * 0.01);
          if (was.still > 1.6 && by < 3.4 && by > 0.6 && Math.abs(yaw) < 1 && s.move < 0.1 && !s.met && !busy && kind !== 'call' && !o.mate && !sits && o.kind !== 'sit') { s.met = true; s.glance = 3.5; const n = frac(o.look * 71.3) < 0.4 && !carry ? 'wave' : 'nod'; s.mood.ask(n, s.C[`${sex}_${n}`]?.seconds || 3); if (frac(o.look * 91.1) < 0.6) sim?.speak(o, 'greet'); }          // (someone who stops before them is greeted, once)
          const friend = o.mate || other; if ((s.eyes -= dt) < -1.5 - 3 * frac(o.look * 7.9 + s.phase)) s.eyes = 1.2 + 2.5 * frac(o.look * 3.1 + serial * 0.013);
          if (s.glance > 0 && by < 15) aim = yaw; else if (friend && s.eyes > 0) aim = to(friend.x, friend.z); else if (hot && !busy && s.eyes > -1 && nearDanger(hot, o.x, o.z, STARE)) aim = to(hot[0][0], hot[0][1]);
          else if (s.move > 0.5 && !busy) { const a = Math.atan2(Math.sin(o.toward - o.heading), Math.cos(o.toward - o.heading)); if (Math.abs(a) > 0.25) aim = a; else { if ((s.about = (s.about ?? 3) - dt) < 0) { s.about = 2.5 + 5 * frac(s.about * 57.3 + o.look * 17 + serial * 0.007); s.aside = frac(serial * 0.137 + o.look * 41) < 0.55 ? (frac(serial * 0.271 + o.look * 23) - 0.5) * 1.7 : 0; } aim = s.about > 1.6 ? 0 : s.aside || 0; } }          // (who walks looks round the corner before they turn, and now and then at the shops)
          if (o.regard) aim = to(o.regard[0], o.regard[1]); if (Math.abs(aim) > 2.2) aim = o.regard ? Math.sign(aim) * 1.3 : 0; const far = o.regard ? 1.35 : 1.1;
          s.gaze += (Math.max(-far, Math.min(far, aim)) - s.gaze) * (1 - Math.exp(-dt * 5));
          if (Math.abs(s.gaze) > 0.01) { turnWorld(rig.byName.Neck, qr.setFromAxisAngle(UP, s.gaze * 0.25)); turnWorld(rig.byName.Head, qr.setFromAxisAngle(UP, s.gaze * 0.4)); } rig.face.y = Math.max(-1, Math.min(1, s.gaze * 1.6));
        } else rig.face.set(0, 0);
        // what they hold: a telephone in the higher hand, its face to the eyes; a cup upright; a bag that hangs; an umbrella over the head
        const screen = kind === 'phone' || kind === 'photo' || kind === 'call' ? kind : carry === 'phone' || carry === 'call' ? carry : null;
        if (screen && d < 40 && (SAME[screen] !== kind || s.x > 0.6)) { rig.root.updateMatrixWorld(true); const L = rig.byName.L_Hand, R = rig.byName.R_Hand, h = carry !== 'umbrella' && carry !== 'bag' && L.getWorldPosition(va).y > R.getWorldPosition(vb).y ? L : R;
          h.getWorldPosition(va); h.parent.getWorldPosition(vb); va.addScaledVector(vb.subVectors(va, vb).normalize(), 0.1); rig.byName.Head.getWorldPosition(vc); vc.y += 0.06; hands.put('phone', spot.lookAt(va, vc, UP).setPosition(va)); }
        if (d < 40 && (carry === 'cup' || kind === 'cup') && o.kind !== 'sit') { const h = rig.byName.R_Hand; h.updateWorldMatrix(true, false); h.getWorldPosition(va); h.parent.getWorldPosition(vb); va.addScaledVector(vb.subVectors(va, vb).normalize(), 0.085); h.getWorldQuaternion(qb); vd.set(0, 0, 1).applyQuaternion(qb); vd.y += 0.7; vd.normalize(); turn.setFromUnitVectors(UP, vd); va.addScaledVector(vd, 0.02); hands.put('cup', spot.compose(va, turn, wide.set(1, 1, 1))); }
        if (carry === 'bag' && d < 90 && o.kind !== 'sit') { const h = rig.byName.L_Hand; h.updateWorldMatrix(true, false); h.getWorldPosition(va); va.y -= 0.05; turn.setFromAxisAngle(UP, o.heading); hands.put('bag', spot.compose(va, turn, wide.set(1, 1, 1).multiplyScalar(0.8 + 0.35 * frac(o.look * 47.9))), BAGS[Math.floor(frac(o.look * 67.3) * BAGS.length)]); }
        if (carry === 'umbrella' && o.kind !== 'sit') { const h = rig.byName.L_Hand; h.updateWorldMatrix(true, false); h.getWorldPosition(va); rig.byName.Head.getWorldPosition(vc); h.parent.getWorldPosition(vb); va.addScaledVector(vb.subVectors(va, vb).normalize(), 0.07); vd.set((vc.x - va.x) * 0.75, 0.86, (vc.z - va.z) * 0.75).normalize(); turn.setFromUnitVectors(UP, vd); hands.put('umbrella', spot.compose(va, turn, wide.set(1, 1, 1)), UMBRELLAS[Math.floor(frac(o.look * 67.3) * UMBRELLAS.length)]); }
      }
      hands.done();
      shades.count = dark; shades.instanceMatrix.needsUpdate = true;
      for (const [id, s] of states) if (s.seen !== serial) { states.delete(id); retire(s); }
      peopleStats.standing = standing.length; peopleStats.calls = calls; peopleStats.ms += (performance.now() - t0 - peopleStats.ms) * 0.1;
    } };
}

// ------------------------------------------------------------------ a gait at any pace
const G1 = hold(), G2 = hold();
/** The lowest a toe comes in a clip, on a body (found once). */
function lowest(clip, rig) {
  const key = rig.body.info.id; clip.lows ??= {}; if (clip.lows[key] != null) return clip.lows[key]; let low = Infinity; const y = rig.root.getWorldPosition(vt).y, n = Math.max(24, clip.frames * 2);
  for (let i = 0; i < n; i++) { pose(rig, sample(clip, i / n, G1)); rig.root.updateMatrixWorld(true); for (const t of rig.toes) low = Math.min(low, t.getWorldPosition(vc).y - y); }
  return clip.lows[key] = low / rig.root.scale.y;
}
/**
 * Walking, striding out, running and sprinting as one: the pose for a speed over the ground, into `out`. g: { phase, brisk, run, sprint }, kept from call to call.
 * A cycle covers what the clips in the blend cover. While a foot stands, the cycle goes on exactly as fast as that foot goes back under the body in the pose
 * there is (measured: the pose a little later, less the pose now), so it stays where it was put at any pace and in any mix of gaits. Between two steps of a
 * run nobody stands, and there the faster runner is longer in the air: the stride grows, not only the number of steps. Returns how much longer (1: not).
 */
export function stepGait(g, rig, C, speed, dt, out) {
  const sex = rig.body.info.sex, walk = C[sex + '_walk'], fast = C[sex + '_brisk'], jog = C[sex + '_run'], dash = C[sex + '_sprint'], ease = 1 - Math.exp(-dt * 9), tall = rig.body.tall;
  g.brisk += (smooth(walk.speed * tall, fast.speed * tall, speed) - g.brisk) * ease; g.run += (smooth(1.9, 2.9, speed) - g.run) * ease; g.sprint += (smooth(jog.speed * tall, 4.2, speed) - g.sprint) * ease;   // (from a jog on, the long stride alone)
  const b = g.brisk * (1 - g.run), j = g.run * (1 - g.sprint), d = g.run * g.sprint, w = 1 - b - j - d, stride = reach(walk, rig) * w + reach(fast, rig) * b + reach(jog, rig) * j + reach(dash, rig) * d;
  const gait = (at, into) => { sample(walk, at, into); if (g.brisk > 0.005) blend(into, sample(fast, at, G1), g.brisk); if (g.run > 0.005) { sample(jog, at, G1); if (g.sprint > 0.005) blend(G1, sample(dash, at, G2), g.sprint); blend(into, G1, g.run); } return into; };
  const long = 1 + 0.5 * smooth(dash.speed * tall * 0.8, 10, speed) * d;
  if (speed > 0.3) {
    const floor = (lowest(walk, rig) * w + lowest(fast, rig) * b + lowest(jog, rig) * j + lowest(dash, rig) * d) * rig.root.scale.y, toes = rig.toes, base = rig.root.getWorldPosition(vt).y; rig.root.getWorldDirection(vh);
    let left = dt; for (let n = 0; n < 16 && left > 1e-5; n++) {          // in short steps: a sprinter's foot stands for less than a picture
      const pace = rate(walk, g.phase) * w + rate(fast, g.phase) * b + rate(jog, g.phase) * j + rate(dash, g.phase) * d; let turn = speed / (stride * pace * long); const E = 0.006;
      pose(rig, gait(g.phase, out)); rig.root.updateMatrixWorld(true); const y0 = toes[0].getWorldPosition(F[0]).y, y1 = toes[1].getWorldPosition(F[1]).y, k = y0 < y1 ? 0 : 1, y = Math.min(y0, y1) - base, z = F[k].dot(vh);
      pose(rig, gait(g.phase + E, out)); rig.root.updateMatrixWorld(true); const back = (z - toes[k].getWorldPosition(vc).dot(vh)) / E;          // metres the standing toe goes back for a whole cycle
      const stands = back > 0.2 * stride ? 1 - smooth(floor + 0.02, floor + 0.05, y) : 0; if (stands > 0) turn += (Math.min(turn * 2.5, Math.max(turn * 0.4, speed / back)) - turn) * stands;
      const step = n === 15 ? left : Math.min(left, 0.008 / turn); g.phase = frac(g.phase + step * turn); left -= step; }
  }
  gait(g.phase, out); return long;
}

// ------------------------------------------------------------------ the one who is played
/**
 * The walker of play.js as a person. fallback: what makeHelmeted gives (it is never shown, so no other figure stands there first while the body is on its way, but it keeps being moved: where its hands,
 * feet and hips are when it sits is where this body's are brought, so a seat is described once, in SEATS of walker.js, and may change there).
 * ground(x, z, y): the height of the ground, for setting each foot on it.
 */
export function makePlayer(fallback, { lite = false, id = PLAYER, ground = null, mount = null, warm = null } = {}) {
  const group = new THREE.Group(); group.add(fallback.group); fallback.group.visible = false;   /* never seen: it only carries the joints a seat is described by */ const A = hold(), B = hold(), J = fallback.joints, lid = helmet(); lid.visible = false;
  let rig = null, lib = null, asked = false, still = 0, move = 0, up = 0, lids = 2, capped = false; const sides = [], G = { phase: 0, brisk: 0, run: 0, sprint: 0 };
  function begin() {
    asked = true; loadLibrary().then(l => { lib = l; return loadBody(l, l.people.some(p => p.id === id) ? id : l.people[0].id, !lite); }).then(async body => {
      const made = makeRig(body, { first: lite ? 1 : 0 }); try { await warm?.(made.root); } catch { /* shown all the same */ } rig = made; rig.show(0); group.add(rig.root); fallback.group.visible = false; rig.root.updateMatrixWorld(true);
      const head = rig.byName.Head, at = new THREE.Matrix4().makeTranslation(0, body.info.height - 0.118, 0.012).scale(new THREE.Vector3(0.93, 0.93, 0.93));          // the helmet: upright on the head as it is at rest
      head.add(lid); new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(rig.root.matrixWorld).multiply(at).decompose(lid.position, lid.quaternion, lid.scale);
      for (const s of ['L', 'R']) { const b = n => rig.byName[`${s}_${n}`], left = rig.root.worldToLocal(b('UpperArm').getWorldPosition(va)).x > 0, pick = list => list.find(l => (l.s > 0) === left);   // (the simple figure's left is its +x)
        sides.push({ arm: [b('UpperArm'), b('Forearm'), b('Hand')], leg: [b('Thigh'), b('Calf'), b('Foot')], to: { arm: pick(J.arms), leg: pick(J.legs) } }); }
      api.helmetOn(capped);
    }, () => { peopleStats.failed++; fallback.group.visible = true; });   // no body will come: the simple figure after all
  }
  let lastMount = null, lastWheel = null, look = 0;
  function wheelOf(g) {
    if (!g) return null; if (g !== lastMount || (!lastWheel && --look < 0)) { lastMount = g; look = 40; lastWheel = g.getObjectByName('steer') || null;
      if (lastWheel && !lastWheel.userData.reach) { const far = []; lastWheel.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(lastWheel.matrixWorld).invert();          // the rim: where most of its points are, about the hub
        lastWheel.traverse(o => { if (!o.isMesh) return; const at = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < at.count; i += 3) { va.fromBufferAttribute(at, i).applyMatrix4(m); far.push(Math.hypot(va.x, va.y)); } });
        far.sort((a, b) => a - b); const rim = far.filter(r => r > far[far.length - 1] * 0.55); lastWheel.userData.reach = Math.min(0.22, rim[rim.length >> 1] || 0.17); } }
    return lastWheel;
  }
  const api = { group, get body() { return rig; },
    helmetOn(on) { capped = on; fallback.helmetOn?.(on); lid.visible = on; if (rig) for (const h of rig.hair) h.visible = !on; },
    /** As update of walker.js. */
    update(dt, speed, air = false, seat = 0, steer = 0, seatPose) {
      fallback.update(dt, speed, air, seat, steer, seatPose); if (!asked && dt > 0) begin(); if (!rig) return;
      if (seat) speed *= 1 - seat; const sex = rig.body.info.sex, C = lib.clips, jog = C[sex + '_run'], ease = 1 - Math.exp(-dt * 9);
      move += (smooth(0.05, 0.5, speed) - move) * ease; up += ((air ? 1 : 0) - up) * (1 - Math.exp(-dt * 12)); still = frac(still + dt / C[sex + '_idle'].seconds);
      const long = stepGait(G, rig, C, seat > 0.001 ? 0 : speed, dt, A);
      if (move < 0.995) blend(A, sample(C[sex + '_idle'], still, B), 1 - move); if (up > 0.005) blend(A, sample(jog, 0.42, B), up * 0.85);
      if (seat > 0.001) blend(A, sample(C[sex + '_sit'], 0, B), seat); pose(rig, A);
      if ((lids -= dt) < -0.13) lids = 2 + 3.5 * Math.random(); rig.face.x = lids < 0 ? 1 : 0;
      if (long > 1.01 && seat <= 0.001) { rig.root.updateMatrixWorld(true); rig.root.getWorldQuaternion(qa); turnWorld(rig.byName.Spine, qr.setFromAxisAngle(vh.copy(X).applyQuaternion(qa), (long - 1) * 0.3)); }          // (and leans into it)
      if (seat <= 0.001) { if (ground && !air && up < 0.2) { group.updateWorldMatrix(true, false); plant(rig, ground, group.getWorldPosition(ve).y); } return; }
      const wheel = seat > 0.5 ? wheelOf(mount?.()) : null;          // a wheel to hold, where what is driven has one (vehicles.js: 'steer', about its hub)
      // in the saddle: hips where the simple figure's are, leaning as it leans, then hands and feet brought to where its are
      group.updateWorldMatrix(true, true); rig.pelvis.position.lerp(vt.copy(J.hips.position).setY(J.hips.position.y + 0.02), seat); rig.root.updateMatrixWorld(true);
      rig.root.getWorldQuaternion(qa); const lean = (seatPose?.chest ?? 0) * seat, axis = vh.copy(X).applyQuaternion(qa);
      turnWorld(rig.byName.Spine, qr.setFromAxisAngle(axis, lean * 0.5)); turnWorld(rig.byName.Spine1, qr.setFromAxisAngle(axis, lean * 0.5)); turnWorld(rig.byName.Head, qr.setFromAxisAngle(axis, (seatPose?.head ?? 0) * seat));
      for (const side of sides) for (const limb of ['leg', 'arm']) { const [upper, lower, end] = side[limb], to = side.to[limb];
        if (limb === 'arm') { to.elbow.localToWorld(T.set(0, -0.265, 0.006)); to.elbow.getWorldPosition(H); if (wheel) { rig.byName.Spine2.getWorldPosition(vt); wheel.getWorldPosition(vc); wheel.localToWorld(T.set((to.s > 0 ? 1 : -1) * wheel.userData.reach, wheel.userData.reach * 0.12, 0)).addScaledVector(vt.sub(vc).normalize(), 0.05); H.y -= 0.12; } } else { to.foot.getWorldPosition(T); to.knee.getWorldPosition(H); }
        end.getWorldPosition(vc); lower.getWorldPosition(vb); reachFor(upper, lower, end, T.lerpVectors(vc, T, seat), H.lerpVectors(vb, H, seat)); }
    } };
  return api;
}

