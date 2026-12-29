// The vehicles of the street as modelled shapes (models/vehicles/*.glb, made by tools/make-vehicles.py): the moving ones of traffic.js, the parked ones of
// scatter.js; and the car one drives oneself, which is a model of its own. One fleet draws them all: each kind in three levels of detail chosen by distance, each level a handful of
// instanced shapes by material (paint that takes the instance's colour, glass, bright metal, dark trim, lamps), and four wheels that turn and steer.
// Nothing here is needed for the street to work: if the files fail, street-life.js and scatter.js draw their plain shapes. Until they are there no
// car is drawn: the plain shapes were seen first and then replaced.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { quality } from './style/quality.js';
import { KINDS, kindFor, paintFor } from './vehicle-kinds.js';
import { loadSeated, cutFor } from './seated.js';
export const SEAT_DROP = 0.05, FLOOR = 0.24;                                  // the hips sit this far below a file's seat mark; no part of who sits comes nearer the road than FLOOR

const FILES = {                                                              // (each written out, so that the build finds and copies them)
  sedan03: new URL('../models/vehicles/sedan03.glb', import.meta.url),
  sedan99: new URL('../models/vehicles/sedan99.glb', import.meta.url),
  sedan98: new URL('../models/vehicles/sedan98.glb', import.meta.url),
  sedan95: new URL('../models/vehicles/sedan95.glb', import.meta.url),
  sedan94: new URL('../models/vehicles/sedan94.glb', import.meta.url),
  sedan91: new URL('../models/vehicles/sedan91.glb', import.meta.url),
  sedan90: new URL('../models/vehicles/sedan90.glb', import.meta.url),
  wagon80: new URL('../models/vehicles/wagon80.glb', import.meta.url),
  hatchback07: new URL('../models/vehicles/hatchback07.glb', import.meta.url),
  hatchback11: new URL('../models/vehicles/hatchback11.glb', import.meta.url),
  compact07: new URL('../models/vehicles/compact07.glb', import.meta.url),
  van92: new URL('../models/vehicles/van92.glb', import.meta.url),
  bus: new URL('../models/vehicles/bus.glb', import.meta.url),
};
const loading = new Map(), RETRY = [800, 2400, 7000];                       // the pauses before a file that failed is asked for again, ms
/** A file's shapes: { lods: [parts, parts, parts], wheels: [parts, parts], driver, sign, steer, x: its measures }, a part being { geometry, mat }. */
export function loadVehicle(file) {
  if (!loading.has(file)) loading.set(file, new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(FILES[file].href).then(gltf => {
    const m = { lods: [[], [], []], wheels: [[], []], driver: [], sign: [], steer: [], x: gltf.scene.userData };
    gltf.scene.updateMatrixWorld(true); const v = new THREE.Vector3(), done = new Set();
    gltf.scene.traverse(o => { if (!o.isMesh) return; const at = o.geometry.attributes.position, flat = new Float32Array(at.count * 3), again = done.has(o.geometry); done.add(o.geometry);   // (two levels can share one shape)   // (a compressed file keeps its corners as whole numbers and the measure in its node: here they become metres again)
      for (let i = 0; i < at.count; i++) v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).toArray(flat, i * 3); if (!again) { o.geometry.setAttribute('position', new THREE.BufferAttribute(flat, 3)); o.geometry.computeBoundingSphere(); }
      const [, group, lod, mat] = o.name.match(/^([a-z]+)(\d?)_(\w+)$/) || []; const part = { geometry: o.geometry, mat }; if (mat === 'plate') part.map = o.material.map;
      if (group === 'body') m.lods[+lod].push(part); else if (group === 'wheel') m.wheels[+lod].push(part); else if (m[group]) m[group].push(part); });
    m.mid = (m.x.axles[0] + m.x.axles[1]) / 2; m.mirrored = m.driver.map(d => ({ ...d, mat: 'trimD' })); return m; }));
  return loading.get(file);
}

const GLOW = shader => {                                                    // a lamp is lit by its instance's colour, and keeps its own colour whatever that is
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <color_vertex>', 'vColor = color; vGlow = 1.0;\n#ifdef USE_INSTANCING_COLOR\n  vGlow = instanceColor.r;\n#endif');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb * vGlow;');
};
const LAMPLIGHT = { value: 0 };                                               // 0 by day, to 1 at night: how much the street's lamps, which are no lights of the scene, give the bodies from above
const LIT = shader => {
  shader.uniforms.lamplight = LAMPLIGHT;
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float lamplight;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  { float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)); totalEmissiveRadiance += (diffuseColor.rgb * (0.2 + 0.8 * max(up, 0.0)) + vec3(0.5, 0.42, 0.3) * pow(max(up, 0.0), 24.0) * 0.6) * vec3(1.0, 0.86, 0.66) * 0.11 * lamplight; }');
};
const COAT = shader => {
  LIT(shader);                                                    // lacquer: flakes under the clear coat, the faint waviness of the coat itself, and the road's dirt along the sills
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObj = position;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vObj; float carDirt = 0.0;
    float carNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(12.9898, 78.233)), dot(i + vec2(1, 0), vec2(12.9898, 78.233)), dot(i + vec2(0, 1), vec2(12.9898, 78.233)), dot(i + vec2(1, 1), vec2(12.9898, 78.233)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    diffuseColor.rgb *= 0.7 + 0.3 * smoothstep(0.1, 0.48, vObj.y);
    carDirt = smoothstep(0.66, 0.2, vObj.y) * (0.3 + 0.5 * carNoise(vObj.zy * 7.0) * carNoise(vObj.zy * 23.0 + 3.0)) * 0.5;   // (both turned down: by day the bodies are to look as they did without them) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.095), carDirt);`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.95, carDirt);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { vec3 c = floor(vObj * 1500.0), h = fract(sin(vec3(dot(c, vec3(12.9898, 78.233, 37.719)), dot(c, vec3(39.346, 11.135, 83.155)), dot(c, vec3(73.156, 52.235, 9.151)))) * 43758.5453) - 0.5;
      normal = normalize(normal + h * 0.1 * clamp(1.0 - fwidth(vObj.x + vObj.y + vObj.z) * 1100.0, 0.0, 1.0)); }`)
    .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n  #ifdef USE_CLEARCOAT\n    clearcoatNormal = normalize(clearcoatNormal + 0.004 * sin(vObj.zxy * 170.0));\n  #endif')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  #ifdef USE_CLEARCOAT\n    material.clearcoat *= 1.0 - carDirt;\n  #endif');
};
/** What lacquer and glass mirror: a small picture of sky, horizon and street, sharper than the light the scene is lit by. look: 'day', 'grey' (rain, snow, dusk) or 'night'. */
const surroundings = {};
function surroundingsFor(look) {
  if (surroundings[look] || typeof document === 'undefined') return surroundings[look] || null;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), H = 128;
  const [top, low, haze, street, lamps] = { day: ['#2f6fc4', '#9cc6ec', '#e6eef2', '#4b4d50', null], grey: ['#8e979f', '#b9c0c5', '#d5d9db', '#3c3e41', null], night: ['#05070d', '#0d1424', '#1b2233', '#0b0c0e', '#ffcf8a'] }[look];
  let f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, top); f.addColorStop(0.75, low); f.addColorStop(1, haze); g.fillStyle = f; g.fillRect(0, 0, 512, H);
  f = g.createLinearGradient(0, H, 0, 256); f.addColorStop(0, street); f.addColorStop(0.2, street); f.addColorStop(1, '#141516'); g.fillStyle = f; g.fillRect(0, H, 512, H);
  for (let x = 0, k = 7; x < 512; k = (k * 73 + 31) % 97) { const wide = 10 + k % 26, tall = 6 + (k * 7) % 30; g.fillStyle = look === 'night' ? '#090b10' : ['#6f6a66', '#8d8983', '#5c6066', '#a09a90'][k % 4]; g.fillRect(x, H - tall, wide, tall + 2);   // the houses along the street
    if (lamps && k % 3 === 0) { g.fillStyle = lamps; g.fillRect(x + 2, H - tall + 3, 3, 2); g.fillRect(x + wide / 2, H - 5, 2, 2); } x += wide + (k % 5 ? 0 : 14); }
  if (look === 'day') { f = g.createRadialGradient(330, 38, 0, 330, 38, 26); f.addColorStop(0, '#ffffff'); f.addColorStop(0.25, '#fff6dc'); f.addColorStop(1, 'rgba(255,246,220,0)'); g.fillStyle = f; g.fillRect(300, 8, 60, 60); }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return surroundings[look] = t;
}
const PANE = shader => {                                                    // a pane shows what it mirrors however clear it is: the more it mirrors, the less one sees through
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `{ float edge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0); vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    diffuseColor.a = clamp(max(diffuseColor.a, 0.12 + 0.88 * edge) + dot(shine, vec3(0.3, 0.6, 0.1)) * 0.6, 0.0, 1.0); }
  #include <opaque_fragment>`);
};
/** The materials of all vehicles. skin: what the style does to each (the 'code' style marks them). */
export function vehicleMaterials(skin = m => m) {
  const lamp = (color, emissive, k, more = {}) => { const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: k, vertexColors: true, roughness: 0.2, ...more }); m.onBeforeCompile = GLOW; m.customProgramCacheKey = () => 'vehicle-lamp'; return m; };
  const fine = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.0, envMap: surroundingsFor('day'), envMapIntensity: 1.5 });   // a metallic base under lacquer, as the car one drives has
  fine.onBeforeCompile = COAT; fine.customProgramCacheKey = () => 'vehicle-coat';
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.35 }); plain.onBeforeCompile = LIT; plain.customProgramCacheKey = () => 'vehicle-lit';
  const M = { fine, plain,
    glass: new THREE.MeshPhysicalMaterial({ color: '#6f8f8b', vertexColors: true, roughness: 0.0, metalness: 0, ior: 1.52, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0, transparent: true, depthWrite: false, envMap: surroundingsFor('day'), envMapIntensity: 2.4 }),   // each pane and lens has its own tint and clearness, in its corners' colours
    chrome: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 1, envMapIntensity: 1.3 }), trimD: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.05 }),
    lampF: lamp('#f2f5f7', '#fff0cf', 5, { metalness: 0.55, roughness: 0.12 }), lampB: lamp('#9c1512', '#ff2a18', 2.6),
    cabin: lamp('#ffffff', '#ffe6c0', 0.55, { roughness: 0.8 }) };                                  // the inside of a bus: its own colours, and lit from its ceiling when the head lamps are on
  M.plate = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  for (const k of ['trim', 'chrome', 'lampF', 'lampB', 'plate']) Object.assign(M[k], { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });   // seals, shut lines and lenses lie a few millimetres over the paint: far off that is less than the depth buffer tells apart
  M.glass.onBeforeCompile = PANE; M.glass.customProgramCacheKey = () => 'vehicle-pane'; M.chrome.envMap = surroundingsFor('day');
  for (const k of Object.keys(M)) M[k] = skin(M[k]); return M;
}

/**
 * Where people sit in a vehicle of kind k whose file has the measures x, in the file's own frame: [{ x, y, z: the hips, side: 1 the driver's and -1 the one beside
 * (x is mirrored by the side of the road), row: a bus's seats, low: no part of the figure is kept below this height above the road }]. tools/seat-check.mjs holds every
 * corner of every figure against the body's own outline with this list.
 */
export function seatsOf(k, x) {
  const [sx, sy, sz] = x.seat, y = sy - SEAT_DROP + (k.seatUp || 0), low = x.low ?? FLOOR, most = k.cut ?? 9, list = [{ x: sx, y, z: sz - 0.06, side: 1, low, most }, { x: -sx, y, z: sz - 0.06, side: -1, low, most }];
  if (x.rows) { list.pop(); let row = 0; for (const [rx, ry, rz, rlow] of x.rows) list.push({ x: rx, y: ry, z: rz, side: 1, row: row++, low: rlow ?? low, most: 9 }); }
  return list;
}
/** All vehicles that are drawn as instances. Each frame: begin(camera), add(...) for each, end(). */
export function createFleet({ lite = false, skin = m => m } = {}) {
  const group = new THREE.Group(); group.name = 'Vehicles'; const M = vehicleMaterials(skin), models = {}, batches = new Map(); let ready = false, failed = false, started = false, eye = null, parked = [], warming = null, people = [];
  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), ball = new THREE.Sphere(), B = new THREE.Matrix4(), W = new THREE.Matrix4(), t = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), color = new THREE.Color(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion(), v = new THREE.Vector3();
  /** The kind drawn in place of one whose file did not come: the nearest in length among those that did, no longer than it if there is such a one. */
  const stood = new Map(), standIn = kind => { if (!stood.has(kind)) { const k = KINDS[kind]; let best = null, least = Infinity;
    for (const [name, o] of Object.entries(KINDS)) { if (!models[o.file] || !(o.share || o.parks)) continue; const d = Math.abs(o.long * (o.scale || 1) - k.long * (k.scale || 1)) + (o.long * (o.scale || 1) > k.long * (k.scale || 1) + 0.05 ? 10 : 0); if (d < least) { least = d; best = name; } } stood.set(kind, best); } return stood.get(kind); };
  const plates = new Map(), plateOf = part => { if (!plates.has(part.map)) { const m = M.plate.clone(); m.map = part.map; plates.set(part.map, m); } return plates.get(part.map); };   // a number plate's letters are a picture of the file's own
  function batch(key, part, tinted) {
    let b = batches.get(key); if (b && b.n < b.cap) return b;
    const cap = b ? b.cap * 2 : 8, fine = part.mat === 'paint', mesh = new THREE.InstancedMesh(part.geometry, fine ? M.fine : part.material || (part.map ? plateOf(part) : M[part.mat]), cap); mesh.name = 'Vehicle ' + key; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = !lite && (part.mat === 'paint' || part.mat === 'trim'); mesh.receiveShadow = part.mat !== 'glass'; if (part.mat === 'glass') mesh.renderOrder = 3; if (tinted) mesh.setColorAt(0, color.set('#ffffff'));
    if (b) { mesh.instanceMatrix.array.set(b.mesh.instanceMatrix.array); if (tinted) mesh.instanceColor.array.set(b.mesh.instanceColor.array); group.remove(b.mesh); b.mesh.dispose(); }
    group.add(mesh); b = { mesh, n: b ? b.n : 0, cap, fine }; batches.set(key, b); return b;
  }
  const put = (key, part, matrix, tint = null, glow = null) => { const tinted = part.mat === 'paint' || part.mat === 'lampF' || part.mat === 'lampB' || part.mat === 'cabin', b = batch(key + part.mat, part, tinted), i = b.n++; b.mesh.setMatrixAt(i, matrix); if (tinted) b.mesh.setColorAt(i, part.mat === 'paint' ? tint : color.setScalar(glow ?? 0)); };
  const level = d => { const near = quality.near; return d < near ? 0 : d < near * 3.2 ? 1 : 2; };
  /**
   * One vehicle. at: where it stands (a matrix: on the ground, midway between its axles, facing +z). paint: a THREE.Color. o: { lod: what it was drawn as before (kept in o),
   * spin: how far the wheels have turned, steer, pitch, roll: how the body leans on its springs, head, brake: how brightly the lamps are lit, driver: 1 or -1 for the side where one sits }.
   */
  function add(kind, at, paint, o) {
    let k = KINDS[kind], m = models[k.file]; if (!m) { k = KINDS[standIn(kind)]; m = k && models[k.file]; if (!m) return; } const a = at.elements; ball.center.set(a[12], a[13] + 1, a[14]); ball.radius = k.long + 7; if (!frustum.intersectsSphere(ball)) return;
    const d = eye.distanceTo(ball.center) / (k.long > 4 ? 1.8 : 1); let lod = level(d); if (o.lod != null && lod !== o.lod) lod = level(d * (lod > o.lod ? 0.92 : 1.08)); o.lod = lod;
    const size = k.scale || 1, R = m.x.R * size, key = k.file + lod; B.copy(at); if (size !== 1) B.scale(s.setScalar(size));
    if (lod < 2) for (const [i, z] of m.x.axles.entries()) for (const side of [1, -1]) {
      W.multiplyMatrices(B, t.makeRotationFromEuler(e.set(side * (o.spin || 0), (side > 0 ? 0 : Math.PI) + (i ? 0 : o.steer || 0), 0)).setPosition(side * m.x.track, m.x.R, z - m.mid)); for (const part of m.wheels[lod]) put(key + 'w', part, W); }
    if (o.pitch || o.roll) B.multiply(t.makeRotationFromEuler(e.set(o.pitch || 0, 0, o.roll || 0)).setPosition(0, m.x.R - m.x.R * Math.cos(o.pitch || 0), -m.mid)); else B.multiply(t.makeTranslation(0, 0, -m.mid));
    for (const part of m.lods[lod]) put(key, part, B, paint, part.mat === 'lampB' ? o.brake : o.head);
    if (k.sign) for (const part of m.sign) put(key + 's', part, B, paint, o.head ? 1 : 0.12);
    if (o.driver && lod < 2 && people.length) {                           // someone of people.js at the wheel, and now and then one beside
      o.who ??= Math.floor(Math.random() * people.length); o.mate ??= Math.random() < 0.3 ? Math.floor(Math.random() * people.length) : -1;
      for (const seat of seatsOf(k, m.x)) { const who = seat.row == null ? (seat.side > 0 ? o.who : o.mate) : (seat.row * 7 + o.who * 3) % 5 < 2 ? (seat.row + o.who) % people.length : -1; if (who < 0) continue;      // some of a bus's seats are taken
        W.multiplyMatrices(B, t.makeTranslation(seat.side * o.driver * seat.x, seat.y, seat.z)); for (const part of cutFor(people[who], seat.y * size, seat.low, seat.most)) put('p' + part.id, part, W); }
    } else if (o.driver && lod < 2) { if (o.driver < 0) B.scale(s.set(-1, 1, 1)); for (const part of o.driver < 0 ? m.mirrored : m.driver) put(k.file + 'd', part, B); }
  }
  return { group, add, materials: M, get ready() { return ready; }, /** none of the files came: the plain shapes are all there will be */ get failed() { return failed; }, models, kinds: KINDS, get parked() { return parked; },
    /** What is drawn now: calls and triangles of one pass, and the megabytes its shapes and pictures take on the graphics card. */
    cost() { let calls = 0, triangles = 0, bytes = 0; const seen = new Set();
      for (const b of batches.values()) { const m = b.mesh, g = m.geometry; if (m.count) { calls++; triangles += m.count * (g.index ? g.index.count : g.attributes.position.count) / 3; }
        if (!seen.has(g)) { seen.add(g); for (const a of [...Object.values(g.attributes), g.index]) if (a) bytes += a.array.byteLength; } bytes += m.instanceMatrix.array.byteLength + (m.instanceColor?.array.byteLength || 0); }
      for (const t of plates.keys()) bytes += (t.image?.width || 256) * (t.image?.height || 64) * 4 * 1.33; for (const t of Object.values(surroundings)) bytes += 384 * 512 * 8;
      return { calls, triangles: Math.round(triangles), megabytes: +(bytes / 1048576).toFixed(1) }; },
    /** Fetches the shapes, once, when the street is already on screen. */
    load(warm = null) { if (started) return; started = true; const files = [...new Set(Object.values(KINDS).filter(k => k.share || k.parks).map(k => k.file))];
      // each file on its own: one that does not come is asked for again a few times, after longer and longer pauses, and then left out (its kinds are drawn as the nearest that did come)
      const fetchOne = async f => { for (let turn = 0; ; turn++) { try { models[f] = await loadVehicle(f); return; } catch (error) { loading.delete(f); if (turn >= RETRY.length) { console.warn('A vehicle is left out:', f, error?.message || error); return; } await new Promise(done => setTimeout(done, RETRY[turn])); } } };
      return Promise.all(files.map(fetchOne)).then(async () => {
        const first = files.find(f => models[f]); if (!first) throw new Error('none of their files came');
        if (warm) {                                                        // one of each material, drawn as the fleet draws them, so that their programs are made before the first car and not in its frame
          const g = new THREE.Group(), m = models[first], seen = new Set(), one = (part, material) => { if (seen.has(material)) return; seen.add(material); const i = new THREE.InstancedMesh(part.geometry, material, 1);
            i.setMatrixAt(0, B.identity()); if (['paint', 'lampF', 'lampB', 'cabin'].includes(part.mat)) i.setColorAt(0, color.set('#ffffff')); i.castShadow = part.mat === 'paint' || part.mat === 'trim'; i.receiveShadow = true; g.add(i); };
          for (const part of [...m.lods[0], ...m.wheels[0], ...m.mirrored]) { one(part, part.mat === 'paint' ? M.fine : part.map ? plateOf(part) : M[part.mat]); if (part.mat === 'paint') one(part, M.plain); }
          await warm(g).catch(() => {}); g.scale.setScalar(0.002); for (const i of g.children) i.frustumCulled = false; group.add(g); warming = { g, frames: 3 };   // then three frames before the eye, too small to see: the shadow and mirror passes make theirs, and the shapes go to the card
          await new Promise(done => { warming.done = done; });
        }
        ready = true;
        if (!lite) loadSeated().then(async list => {                        // those who sit in them come after, without holding the vehicles up; plain figures sit there meanwhile
          if (warm) { const g = new THREE.Group(); for (const body of list) for (const part of body[0].parts) { const i = new THREE.InstancedMesh(part.geometry, part.material, 1); i.setMatrixAt(0, B.identity()); g.add(i); } await warm(g).catch(() => {}); for (const i of g.children) i.dispose(); }
          people = list; }).catch(() => {}); }).catch(error => { failed = true; console.warn('The vehicles stay plain:', error?.message || error); }); },
    /** The cars that stand in a town (the list scatter.js made, and those along the kerb), each given a kind that fits its bay and a paint. */
    park(items = []) { parked = items.map(c => { const h = c.tone ?? Math.abs(Math.sin(c.x * 12.9898 + c.z * 78.233) * 43758.5453) % 1,   /* (tone: the number of a car carried in from the last square, where its place had other numbers) */ kind = c.kind || kindFor(h, c.bay || 'sedan'), at = new THREE.Matrix4();
      q.setFromAxisAngle(up, c.rot || 0); if (c.up) q.premultiply(tilt.setFromUnitVectors(up, v.set(c.up[0], c.up[1], c.up[2]))); at.compose(p.set(c.x, c.y - 0.015, c.z), q, s.set(1, 1, 1));
      return { kind, at, paint: new THREE.Color(paintFor(kind, (h * 97) % 1)), o: { lod: null, steer: ((h * 31) % 1 - 0.5) * 0.5 * ((h * 7) % 1 < 0.3 ? 1 : 0), head: 0, brake: 0.05 } }; }); },
    begin(camera) { if (warming) { camera.getWorldDirection(v); warming.g.position.copy(camera.position).addScaledVector(v, 2); if (--warming.frames < 0) { group.remove(warming.g); for (const i of warming.g.children) i.dispose(); warming.done(); warming = null; } }
      eye = camera.position; frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), undefined, camera.reversedDepth); for (const b of batches.values()) b.n = 0; },
    /** night: 0 to 1, for the tail lamps of the parked. */
    end(night = 0) { LAMPLIGHT.value = Math.min(1, night); const round = surroundingsFor(night >= 1 ? 'night' : night ? 'grey' : 'day'); if (round) for (const m of [M.fine, M.glass, M.chrome]) if (m.envMap && m.envMap !== round) m.envMap = round; if (ready) for (const c of parked) { c.o.brake = night ? 0.0 : 0.05; add(c.kind, c.at, c.paint, c.o); }
      const paint = quality.level === 'ultra' || quality.level === 'high' ? M.fine : M.plain;
      for (const b of batches.values()) { const m = b.mesh; m.count = b.n; m.visible = b.n > 0; if (!b.n) continue; if (b.fine && m.material !== paint) m.material = paint; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } },
  };
}

/** How a moving car of traffic.js is drawn: where it stands, how its wheels turn and steer, how it dips when braking and leans in a bend. Kept on the car itself. */
const stand = new THREE.Matrix4(), sp = new THREE.Vector3(), sq = new THREE.Quaternion(), se = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), tint = new THREE.Color();
export function drawCar(fleet, c, dt, { night = 0, code = false, side = 'right' } = {}) {
  const k = KINDS[c.kind] || KINDS.sedan, o = c.look || (c.look = { lod: null, spin: 0, steer: 0, pitch: 0, roll: 0, v: c.v, h: c.heading, paint: !code && c.paint || paintFor(c.kind, c.tint, code) }), ease = 1 - Math.exp(-dt * 5);
  if (dt > 0) { const acc = Math.max(-6, Math.min(4, (c.v - o.v) / dt)), turn = Math.atan2(Math.sin(c.heading - o.h), Math.cos(c.heading - o.h)) / dt; o.v = c.v; o.h = c.heading; o.spin += c.v * dt / (fleet.models[k.file]?.x.R || 0.34);
    o.pitch += (-acc * 0.0065 - o.pitch) * ease; o.roll += (Math.max(-0.045, Math.min(0.045, turn * c.v * 0.011)) - o.roll) * ease; o.steer += (Math.max(-0.6, Math.min(0.6, Math.atan(k.axle * 2 * turn / Math.max(1.5, c.v)))) - o.steer) * Math.min(1, dt * 8); }
  o.head = night >= 1 ? 1 : night ? 0.5 : 0.0; o.brake = c.brake ? 1 : night ? 0.3 : 0.05; o.driver = side === 'right' ? 1 : -1;
  fleet.add(c.kind in KINDS ? c.kind : 'sedan', stand.compose(sp.set(c.x, c.y, c.z), sq.setFromEuler(se.set(c.pitch, c.heading, 0)), one), tint.set(o.paint), o);
}

/** How one sits in the concept car: low and leaning back, in the middle, hands on a wheel close before the chest. It takes the place of SEATS.car (walker.js) once the car is there. */
export const CONCEPT_SEAT = { x: 0, y: 0.25, z: 0.45, apart: 0.09, in: 0.04, hip: -1.42, knee: 0.5, foot: 0.25, shoulder: -1.0, arms: -0.1, elbow: -0.75, chest: -0.42, head: 0.3 };
/**
 * The car one drives oneself, in place of the plain one (mounts.js) once its shapes are there: the Khronos "Car Concept" (CC-BY 4.0; see ASSETS.md and
 * tools/make-concept-car.mjs), a low glazed car with one seat in the middle at the front. plain: the mount whose calls it answers to meanwhile, unseen (it is shown only if this car's file does not come).
 * seats: SEATS of walker.js, whose `car` is rewritten for this car when it has come.
 */
export function makeConcept(plain, { dark = false, skin = m => m, seats = null } = {}) {
  const group = new THREE.Group(), wheels = []; let rim = null, seatX = plain.seatX || 0; group.add(plain.group); plain.group.visible = false; group.name = 'Concept car';   // (not seen meanwhile: it was seen to turn into this car)
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('../models/vehicles/concept.glb', import.meta.url).href).then(gltf => {
    const x = gltf.scene.userData, W = x.wheels, mid = (W.WheelFrontL.at[2] + W.WheelRearL.at[2]) / 2, car = new THREE.Group(), named = name => gltf.scene.children.find(o => o.name === name), seen = new Set(); car.position.z = -mid;
    gltf.scene.traverse(o => { if (!o.isMesh) return; const m = o.material, glass = m.name === 'Glass'; o.castShadow = !glass; o.receiveShadow = !glass; if (glass) o.renderOrder = 3; if (seen.has(m)) return; seen.add(m);
      if (m.name === 'Dashboard') m.emissive.set('#000000');                 // (its display's picture was a logo and is gone: the dash is dark)
      if (glass) Object.assign(m, { transparent: true, opacity: 0.3, depthWrite: false, metalness: 0.6, roughness: 0.04, envMapIntensity: 1.3 }), m.color.set('#8d9aa2');
      if (m.name === 'Headlight') m.emissiveIntensity = 5; if (m.name === 'Brakelight') m.emissiveIntensity = 2.6; if (m.name === 'Signallight') m.emissiveIntensity = 0.25;
      if (dark && /^Paint 1/.test(m.name)) m.color.set('#0b0c0e'); if (dark && /^Interior 3/.test(m.name)) m.color.set('#8b9299'); skin(m); });
    car.add(named('body'), ...['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'].map(name => { const steer = new THREE.Group(), w = named(name), fixed = named(name + '_fixed'); steer.position.fromArray(W[name].at); w.position.set(0, 0, 0); steer.add(w); if (fixed) { fixed.position.set(0, 0, 0); steer.add(fixed); }
      wheels.push({ steer, w, front: /Front/.test(name), R: W[name].R }); return steer; }));
    rim = named('steer'); if (rim) car.add(rim); group.remove(plain.group); group.add(car); seatX = 0; if (seats) Object.assign(seats.car, CONCEPT_SEAT);
  }).catch(error => { plain.group.visible = true; console.warn('The car stays plain:', error?.message || error); });
  return { group, get seatX() { return seatX; }, parked() {}, update(distance, turn, ...more) { if (!wheels.length) return plain.update(distance, turn, ...more);
    for (const { steer, w, front, R } of wheels) { w.rotation.x += distance / R; if (front) steer.rotation.y = -turn * 0.45; } if (rim) rim.rotation.z = turn * 1.4; } };
}
