// The people as people: skinned, textured bodies from Microsoft Rocketbox (MIT; made by tools/make-people.py, listed in ASSETS.md), moved by its
// recorded walks, runs and idles. Used for those who walk the pavements (street-life.js) and for the one who is played (play.js). Bodies come one at a
// time after the town is on screen; until one is there, and if none comes, the simple figures of street-life.js and walker.js stand in.
//
// A clip holds, per frame, where the hips are and how each of the 22 bones is turned relative to its parent: that fits every body of the library, whose
// bones differ only in length. A walk is not played by the clock but by the ground covered: one cycle of a clip covers speed * seconds metres, so a
// planted foot stays where it is whatever the pace.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { quality } from './style/quality.js';
import { helmet } from './rider.js';

const file = name => new URL(`../models/people/${name}`, import.meta.url).href;
const NB = 22, STRIDE = 3 + NB * 4, SIZES = { body: 1024, body_n: 1024, head: 1024, head_n: 512, hair: 512 }, PLAYER = 'm08';
const frac = v => v - Math.floor(v), clamp01 = v => Math.min(1, Math.max(0, v)), smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const peopleStats = { bodies: 0, failed: 0, bytes: 0 };

let library = null;
/** The list of bodies and the clips: { people, clips: { name: { frames, seconds, speed, data } }, stand: { m, f } }. */
export function loadLibrary() {
  return library ??= (async () => {
    const [info, bin] = await Promise.all([fetch(file('people.json')).then(r => r.ok ? r.json() : Promise.reject(new Error('people.json ' + r.status))), fetch(file('clips.bin')).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('clips.bin ' + r.status)))]);
    const data = new Int16Array(bin), clips = {}; for (const c of info.clips) clips[c.name] = { ...c, data: data.subarray(c.at, c.at + c.frames * STRIDE) };
    return { ...info, clips };
  })();
}
async function picture(name, size, srgb) {
  const blob = await fetch(file(name)).then(r => r.ok ? r.blob() : Promise.reject(new Error(name + ' ' + r.status))); peopleStats.bytes += blob.size;
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' } : {}) });
  const t = new THREE.Texture(bitmap); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// The normal maps hold roughness in blue (the normal's z follows from x and y); the body's picture holds in alpha where it is cloth, and only cloth takes the tint.
const NORMAL = THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );');
const ROUGH = 'float roughnessFactor = roughness;\n#ifdef USE_NORMALMAP\n  roughnessFactor *= texture2D( normalMap, vNormalMapUv ).b;\n#endif', CLOTH = '#ifdef USE_MAP\n  vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n  diffuseColor.rgb = sampledDiffuseColor.rgb * mix( vec3( 1.0 ), diffuse, sampledDiffuseColor.a );\n#endif';
function surface(map, normalMap, cloth) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 1, metalness: 0, envMapIntensity: 0.7 });
  m.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', ROUGH).replace('#include <normal_fragment_maps>', NORMAL); if (cloth) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', CLOTH); };
  m.customProgramCacheKey = () => cloth ? 'people-cloth' : 'people-skin'; return m;
}

const bodies = new Map();
/** One body: its three shapes, its bones at rest and its pictures (half the size on a phone). Asked for twice, it is loaded once. */
export function loadBody(lib, id, lite = false) {
  if (!bodies.has(id)) bodies.set(id, (async () => {
    const info = lib.people.find(p => p.id === id), size = k => lite ? SIZES[k] / 2 : 0, url = file(id + '.glb');
    const [gltf, body, bodyN, head, headN, hair] = await Promise.all([new GLTFLoader().loadAsync(url), picture(id + '_body.webp', size('body'), true), picture(id + '_body_n.webp', size('body_n')), picture(id + '_head.webp', size('head'), true), picture(id + '_head_n.webp', size('head_n')), info.hair ? picture(id + '_hair.webp', size('hair'), true) : null]);
    const person = gltf.scene.getObjectByName('Person') || gltf.scene, lods = [], skinned = []; person.updateMatrixWorld(true);
    for (let i = 0; i < 3; i++) { const parts = []; person.getObjectByName('LOD' + i)?.traverse(o => { if (o.isSkinnedMesh) { parts.push({ geometry: o.geometry, kind: o.material.name }); skinned.push(o); } }); lods.push(parts); }
    const skeleton = skinned[0].skeleton, pelvis = skeleton.bones[0];
    const materials = { head: surface(head, headN, false), hair: hair ? new THREE.MeshStandardMaterial({ map: hair, alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, envMapIntensity: 0.5 }) : null };
    peopleStats.bodies++;
    return { info, lods, pelvis, names: skeleton.bones.map(b => b.name), inverses: skeleton.boneInverses, materials, cloth: () => surface(body, bodyN, true), tall: info.hip / lib.stand[info.sex] };
  })());
  return bodies.get(id);
}

const IDENTITY = new THREE.Matrix4();
/** A body of its own bones on the shared shapes. only: the one shape to make (the player's), otherwise all three. */
function makeRig(body, { shadow = true, first = 0 } = {}) {
  const root = new THREE.Group(), pelvis = body.pelvis.clone(true), byName = {}; pelvis.traverse(b => { byName[b.name] = b; }); root.add(pelvis);
  const bones = body.names.map(n => byName[n]), skeleton = new THREE.Skeleton(bones, body.inverses), cloth = body.cloth(), hair = [];
  const lods = body.lods.map((parts, i) => { if (i < first) return null; const g = new THREE.Group(); g.visible = false;
    for (const p of parts) { const material = p.kind === 'body' ? cloth : body.materials[p.kind]; if (!material) continue; const m = new THREE.SkinnedMesh(p.geometry, material); m.bind(skeleton, IDENTITY); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; if (p.kind === 'hair') hair.push(m); g.add(m); }
    root.add(g); return g; });
  const rig = { body, root, bones, pelvis, lods, hair, tint: cloth.color, rest: pelvis.position.clone(), byName, lod: -1,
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
export function pose(rig, p) {
  const k = 1e-4 * rig.body.tall, bones = rig.bones; rig.pelvis.position.set(rig.rest.x + p[0] * k, rig.rest.y + p[1] * k, rig.rest.z + p[2] * k);
  for (let i = 0, q = 3; i < NB; i++, q += 4) { const x = p[q], y = p[q + 1], z = p[q + 2], w = p[q + 3], l = 1 / Math.hypot(x, y, z, w); bones[i].quaternion.set(x * l, y * l, z * l, w * l); }
}
/** Metres covered by one cycle of a clip, for a body. */
const reach = (clip, rig) => clip.speed * clip.seconds * rig.body.tall;

/** The dark under someone's feet: the sun's shadow map is spread over the whole town, far too coarse for a person a street away. */
function shade(count) {
  const n = 32, data = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.hypot(i - 15.5, j - 15.5) / 15.5, o = (j * n + i) * 4; data[o + 3] = Math.round(255 * Math.max(0, 1 - r) ** 1.6); }
  const map = new THREE.DataTexture(data, n, n); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#05070a', map, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), count);
  m.name = 'Shade under people'; m.count = 0; m.frustumCulled = false; m.renderOrder = 1; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m;
}
// ------------------------------------------------------------------ those who walk the pavements
/** lite: a phone. Returns { group, has(o), most(cap), update(dt, people, camera, frustum) }: see street-life.js. */
export function createPeople({ lite = false } = {}) {
  const group = new THREE.Group(); group.name = 'People'; const states = new Map(), spare = new Map(), loaded = [], failed = new Set(), A = hold(), B = hold(), ball = new THREE.Sphere(new THREE.Vector3(), 1.6);
  const shades = shade(64), spot = new THREE.Matrix4(), turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), wide = new THREE.Vector3(); group.add(shades);
  let lib = null, loading = false, off = false, serial = 0; loadLibrary().then(l => { lib = l; cast = l.people.filter(p => p.id !== PLAYER); }, () => { off = true; });
  let cast = [];                                                             // the bodies there are to choose from: all but the one who is played
  const want = () => Math.min(cast.length, lite ? 3 : Math.max(5, quality.people)), wish = o => cast[Math.floor(frac(o.look * 7.13) * want())].id;
  function fetchNext(people, eye) {   // the body of whoever is nearest and has none yet
    if (loading || off || !lib || loaded.length + failed.size >= want()) return; let id = null, near = Infinity;
    for (const o of people) { const w = wish(o), d = Math.hypot(o.x - eye.x, o.z - eye.z); if (d < near && !failed.has(w) && !loaded.some(b => b.info.id === w)) { near = d; id = w; } }
    id ??= cast.slice(0, want()).find(p => !failed.has(p.id) && !loaded.some(b => b.info.id === p.id))?.id; if (!id) return;
    loading = true; loadBody(lib, id, lite).then(b => { loaded.push(b); }, () => { failed.add(id); peopleStats.failed++; }).finally(() => { loading = false; });
  }
  function retire(s) { group.remove(s.rig.root); if (!spare.has(s.rig.body)) spare.set(s.rig.body, []); spare.get(s.rig.body).push(s.rig); }
  function enlist(o) {
    if (!loaded.length) return null; const w = wish(o), body = loaded.find(b => b.info.id === w) || loaded[Math.floor(frac(o.look * 91.7) * loaded.length)], rig = spare.get(body)?.pop() || makeRig(body, { shadow: !lite, first: lite ? 1 : 0 });
    const sex = body.info.sex, walks = ['stroll', 'walk', 'brisk'].map(k => lib.clips[`${sex}_${k}`]), walk = walks.reduce((best, c) => Math.abs(c.speed * body.tall - o.pace) < Math.abs(best.speed * body.tall - o.pace) ? c : best);
    rig.tint.setHSL(frac(o.look * 29.3), 0.08 + 0.3 * frac(o.look * 53.1), 0.74 + 0.24 * frac(o.look * 71.9)); rig.root.scale.setScalar(1 + ((o.tall ?? 1) - 0.99) * 0.45); group.add(rig.root);
    return { rig, wish: w, bodies: loaded.length, far: 0, walk, idle: lib.clips[`${sex}_${frac(o.look * 17.7) < 0.5 ? 'idle' : 'look'}`], phase: frac(o.look * 37.9), still: frac(o.look * 11.3), move: o.v > 0.3 ? 1 : 0, seen: 0 };
  }
  return { group, get bodies() { return loaded.length; }, get states() { return states; },
    /** Whether this one is drawn here (then street-life.js leaves it out). */
    has: o => states.has(o.id),
    /** How many may be about: as the level says once a body is there; until then no more than the simple figures can show. */
    most: cap => loaded.length ? quality.people : Math.min(cap, quality.people),
    update(dt, people, camera, frustum) {
      if (off) return; fetchNext(people, camera.position); serial++; const near = quality.near, eye = camera.position; let dark = 0;
      for (const o of people) {
        let s = states.get(o.id);
        if (s && s.bodies !== loaded.length && s.rig.body.info.id !== s.wish && (!s.rig.root.visible || s.far > 25)) { s.bodies = loaded.length; if (loaded.some(b => b.info.id === s.wish)) { retire(s); s = null; } }   // whoever stood in for a body that has now come gives way, where it is not noticed
        if (!s) { s = enlist(o); if (!s) continue; states.set(o.id, s); }
        s.seen = serial; const rig = s.rig, size = rig.root.scale.x; rig.root.position.set(o.x, o.y, o.z); rig.root.rotation.y = o.heading;
        s.move += (smooth(0.05, 0.45, o.v) - s.move) * (1 - Math.exp(-dt * 7)); s.phase = frac(s.phase + dt * o.v / (reach(s.walk, rig) * size)); s.still = frac(s.still + dt / s.idle.seconds);
        ball.center.set(o.x, o.y + 1, o.z); const d = s.far = eye.distanceTo(ball.center), seen = frustum.intersectsSphere(ball); rig.root.visible = seen || d < 30;          // (near by, its shadow may still fall into the picture)
        if (!rig.root.visible) continue; if (d < 70 && dark < 64) shades.setMatrixAt(dark++, spot.compose(va.set(o.x, o.y + 0.03, o.z), turn.setFromAxisAngle(UP, o.heading), wide.set(0.62 * size, 1, (0.62 + 0.3 * s.move) * size)));
        rig.show(d < near ? 0 : d < near * 2.2 ? 1 : 2);
        sample(s.walk, s.phase, A); if (s.move < 0.995) blend(A, sample(s.idle, s.still, B), 1 - s.move); pose(rig, A);
      }
      shades.count = dark; shades.instanceMatrix.needsUpdate = true;
      for (const [id, s] of states) if (s.seen !== serial) { states.delete(id); retire(s); }
    } };
}

// ------------------------------------------------------------------ the one who is played
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vt = new THREE.Vector3(), vh = new THREE.Vector3(), vd = new THREE.Vector3(), vp = new THREE.Vector3(), ve = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), T = new THREE.Vector3(), H = new THREE.Vector3();
/** Turns a bone by a rotation given in the world, whatever its parents are doing. */
function turnWorld(bone, r) { bone.parent.getWorldQuaternion(qa); bone.quaternion.premultiply(qb.copy(qa).invert().multiply(r).multiply(qa)); bone.updateWorldMatrix(false, true); }
/** Bends a limb of two bones so that its end comes to `target` (as far as it reaches), the joint towards `hint`. All in the world. */
function reachFor(upper, lower, end, target, hint) {
  upper.getWorldPosition(va); lower.getWorldPosition(vb); end.getWorldPosition(vc); const l1 = va.distanceTo(vb), l2 = vb.distanceTo(vc);
  vd.subVectors(target, va); const far = vd.length(), d = Math.min(l1 + l2 - 0.004, Math.max(Math.abs(l1 - l2) + 0.004, far)); vd.divideScalar(far || 1);
  vp.subVectors(hint, va); vp.addScaledVector(vd, -vp.dot(vd)); if (vp.lengthSq() < 1e-6) { vp.subVectors(vb, va); vp.addScaledVector(vd, -vp.dot(vd)); } vp.normalize();
  const cos = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))); ve.copy(va).addScaledVector(vd, l1 * cos).addScaledVector(vp, l1 * Math.sqrt(1 - cos * cos));          // where the joint goes
  turnWorld(upper, qr.setFromUnitVectors(vb.sub(va).normalize(), vt.subVectors(ve, va).normalize()));
  end.getWorldPosition(vc); lower.getWorldPosition(vb); vt.copy(va).addScaledVector(vd, d).sub(vb).normalize(); turnWorld(lower, qr.setFromUnitVectors(vc.sub(vb).normalize(), vt));
}
/**
 * The walker of play.js as a person. fallback: what makeHelmeted gives (it is shown until the body is there, and it keeps being moved: where its hands,
 * feet and hips are when it sits is where this body's are brought, so a seat is described once, in SEATS of walker.js).
 */
export function makePlayer(fallback, { lite = false, id = PLAYER } = {}) {
  const group = new THREE.Group(); group.add(fallback.group); const A = hold(), B = hold(), J = fallback.joints, lid = helmet(); lid.visible = false;
  let rig = null, lib = null, asked = false, phase = 0, still = 0, move = 0, run = 0, brisk = 0, up = 0, capped = false; const sides = [];
  function begin() {
    asked = true; loadLibrary().then(l => { lib = l; return loadBody(l, l.people.some(p => p.id === id) ? id : l.people[0].id, lite); }).then(body => {
      rig = makeRig(body, { first: lite ? 1 : 0 }); rig.show(0); group.add(rig.root); fallback.group.visible = false; rig.root.updateMatrixWorld(true);
      const head = rig.byName.Head, at = new THREE.Matrix4().makeTranslation(0, body.info.height - 0.118, 0.012).scale(new THREE.Vector3(0.93, 0.93, 0.93));          // the helmet: upright on the head as it is at rest
      head.add(lid); new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(rig.root.matrixWorld).multiply(at).decompose(lid.position, lid.quaternion, lid.scale);
      for (const s of ['L', 'R']) { const b = n => rig.byName[`${s}_${n}`], left = b('UpperArm').getWorldPosition(va).x > 0, pick = list => list.find(l => (l.s > 0) === left);   // (the simple figure's left is its +x)
        sides.push({ arm: [b('UpperArm'), b('Forearm'), b('Hand')], leg: [b('Thigh'), b('Calf'), b('Foot')], to: { arm: pick(J.arms), leg: pick(J.legs) } }); }
      api.helmetOn(capped);
    }, () => { peopleStats.failed++; });
  }
  const api = { group, get body() { return rig; },
    helmetOn(on) { capped = on; fallback.helmetOn?.(on); lid.visible = on; if (rig) for (const h of rig.hair) h.visible = !on; },
    /** As update of walker.js. */
    update(dt, speed, air = false, seat = 0, steer = 0, seatPose) {
      fallback.update(dt, speed, air, seat, steer, seatPose); if (!asked && dt > 0) begin(); if (!rig) return;
      if (seat) speed *= 1 - seat; const sex = rig.body.info.sex, C = lib.clips, walk = C[sex + '_walk'], fast = C[sex + '_brisk'], jog = C[sex + '_run'], ease = 1 - Math.exp(-dt * 9);
      move += (smooth(0.05, 0.5, speed) - move) * ease; brisk += (smooth(walk.speed, fast.speed, speed) - brisk) * ease; run += (smooth(1.9, 3.1, speed) - run) * ease; up += ((air ? 1 : 0) - up) * (1 - Math.exp(-dt * 12)); still = frac(still + dt / C[sex + '_idle'].seconds);
      // one cycle covers what the clips cover, so the feet hold; beyond a run's own pace the stride lengthens too (legs cannot turn over three times as fast)
      const stride = (reach(walk, rig) * (1 - brisk) + reach(fast, rig) * brisk) * (1 - run) + reach(jog, rig) * run * Math.max(1, speed / (jog.speed * rig.body.tall)) ** 0.55;
      phase = frac(phase + dt * speed / stride);
      sample(walk, phase, A); if (brisk > 0.005) blend(A, sample(fast, phase, B), brisk); if (run > 0.005) blend(A, sample(jog, phase, B), run);
      if (move < 0.995) blend(A, sample(C[sex + '_idle'], still, B), 1 - move); if (up > 0.005) blend(A, sample(jog, 0.42, B), up * 0.85);
      if (seat > 0.001) blend(A, sample(C[sex + '_sit'], 0, B), seat); pose(rig, A); if (seat <= 0.001) return;
      // in the saddle: hips where the simple figure's are, leaning as it leans, then hands and feet brought to where its are
      group.updateWorldMatrix(true, true); rig.pelvis.position.lerp(vt.copy(J.hips.position).setY(J.hips.position.y + 0.02), seat); rig.root.updateMatrixWorld(true);
      rig.root.getWorldQuaternion(qa); const lean = (seatPose?.chest ?? 0) * seat, axis = vh.copy(X).applyQuaternion(qa);
      turnWorld(rig.byName.Spine, qr.setFromAxisAngle(axis, lean * 0.5)); turnWorld(rig.byName.Spine1, qr.setFromAxisAngle(axis, lean * 0.5)); turnWorld(rig.byName.Head, qr.setFromAxisAngle(axis, (seatPose?.head ?? 0) * seat));
      for (const side of sides) for (const limb of ['leg', 'arm']) { const [upper, lower, end] = side[limb], to = side.to[limb];
        if (limb === 'arm') { to.elbow.localToWorld(T.set(0, -0.265, 0.006)); to.elbow.getWorldPosition(H); } else { to.foot.getWorldPosition(T); to.knee.getWorldPosition(H); }
        end.getWorldPosition(vc); lower.getWorldPosition(vb); reachFor(upper, lower, end, T.lerpVectors(vc, T, seat), H.lerpVectors(vb, H, seat)); }
    } };
  return api;
}
