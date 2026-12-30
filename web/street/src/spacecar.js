// The space car: what flies over the futuristic streets (future-city.js) and what one flies there oneself (key 4). One file holds it three times over
// (models/vehicles/spacecar.glb, made by tools/make-spacecar.py): the one that is flown, with its cabin, fans, yoke and landing legs, and two plainer ones for the traffic in the sky.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OVER } from './style/depth.js';

const FILE = new URL('../models/vehicles/spacecar.glb', import.meta.url).href;
let loading = null;
/** The file's shapes by group: { parts: { body0: [{ geometry, mat }], fan0: …, steer0: … }, x: its measures }. Fetched once; asked for again after it failed. */
export function loadSpacecar() {
  return loading ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(FILE).then(gltf => {
    const parts = {}, v = new THREE.Vector3(); gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => { if (!o.isMesh) return; const [, group, mat] = o.name.match(/^([a-z]+\d)_(\w+)$/) || []; if (!group) return;
      const at = o.geometry.attributes.position, flat = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).toArray(flat, i * 3);      // (a compressed file keeps its corners as whole numbers: here they become metres)
      o.geometry.setAttribute('position', new THREE.BufferAttribute(flat, 3)); o.geometry.computeBoundingSphere(); (parts[group] ??= []).push({ geometry: o.geometry, mat }); });
    return { parts, x: gltf.scene.userData };
  }).catch(error => { loading = null; throw error; });
}

/** Paints of the craft in the sky. The first is the one of the car that is flown. */
export const PAINTS = ['#c7b2be', '#b9c3d6', '#e6e2dc', '#8f86b8', '#5d6f8e', '#d8b48c', '#77718c'];
/** How bright each kind of lamp is: over the threshold of the glow (FUTURE_GRADE). */
const LAMPS = { glowC: 2.1, glowW: 3.4, glowR: 2.6, glowS: 1.15 };
const lamp = (k, more = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(k), ...more });
const EDGE = shader => {                                                    // the canopy: the more slanted one looks at it, the more it mirrors and the less one sees through it
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `{ float edge = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0); vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    diffuseColor.a = clamp(max(diffuseColor.a, 0.1 + 0.7 * edge) + dot(shine, vec3(0.3, 0.6, 0.1)) * 0.5, 0.0, 1.0); }
  #include <opaque_fragment>`);
};
const materials = () => ({
  paint: new THREE.MeshPhysicalMaterial({ color: PAINTS[0], vertexColors: true, roughness: 0.3, metalness: 0.7, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.3, iridescenceIOR: 1.45, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 420, envMapIntensity: 1.8 }),      // a pearl under lacquer: it takes the colours of the sky's ribbons
  dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35, envMapIntensity: 1.2 }),
  trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, side: THREE.DoubleSide }),
  chrome: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 1, envMapIntensity: 1.8 }),
  fan: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.6, side: THREE.DoubleSide }),
  glass: Object.assign(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.02, metalness: 0, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0, transparent: true, depthWrite: false, envMapIntensity: 2 }), { onBeforeCompile: EDGE, customProgramCacheKey: () => 'spacecar-pane' }),
  ...Object.fromEntries(Object.entries(LAMPS).map(([k, v]) => [k, lamp(v)])),
});

/** How far up the landing legs go. */
const TUCK = 0.36;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Light that streams from a pod, along -z from 0 to 1: bright and narrow at its mouth. Two crossed sheets, so that it is seen from every side. */
function jetShape() {
  const pos = [], uv = [], idx = []; for (const turn of [0, Math.PI / 3, -Math.PI / 3]) { const o = pos.length / 3, c = Math.cos(turn), s = Math.sin(turn); for (const [w, z] of [[-1, 0], [1, 0], [-1, -1], [1, -1]]) { pos.push(w * c, w * s, z); uv.push(w, -z); } idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const light = (fragment, uniforms, more = {}) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, ...more,
  vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; varying vec2 vU; uniform float power, time; void main(){ ${fragment}
  #include <colorspace_fragment>
}` });

/**
 * The one that is flown: a mount as the others are (mounts.js). update's last argument says how it flies: { high: metres over what lies below, down: whether its legs are out (0..1), climb, v, slope: [pitch, roll] of the ground }.
 */
export function makeSpacecar({ seats = null } = {}) {
  const group = new THREE.Group(), M = materials(), fans = [], legs = [], jets = []; group.name = 'Space car'; let yoke = null, dress = null, clock = 0, thrust = 0, tucked = 0, spin = 0;
  const power = { value: 0 }, near = { value: 0 }, time = { value: 0 }; let pool = null;
  const mesh = part => { const m = new THREE.Mesh(part.geometry, M[part.mat]), solid = !/^glow|glass/.test(part.mat); m.castShadow = solid; m.receiveShadow = solid; if (part.mat === 'glass') m.renderOrder = 3; return m; };
  const piece = (list, ...at) => { const g = new THREE.Group(); g.position.set(...at); for (const p of list || []) g.add(mesh(p)); return g; };
  const ready = loadSpacecar().then(async ({ parts, x }) => {
    const car = piece(parts.body0, 0, 0, 0); car.name = 'body';
    for (const s of [1, -1]) { const f = piece(parts.fan0, s * x.fan[0], x.fan[1], x.fan[2]); fans.push([f, s]); car.add(f); }
    yoke = piece(parts.steer0, ...x.steer); yoke.name = 'steer'; yoke.rotation.order = 'XYZ'; yoke.rotation.x = -0.35; car.add(yoke);
    for (const k of ['legf0', 'legl0', 'legr0']) { const l = piece(parts[k], 0, 0, 0); legs.push(l); car.add(l); }
    const beam = light('float a=1.-abs(vU.x), t=vU.y, core=pow(a,5.), f=pow(1.-t,1.7)*(0.86+0.14*sin(time*61.-t*22.)); vec3 c=mix(vec3(.10,.52,1.),vec3(.72,.95,1.15),core*(1.-t)); gl_FragColor=vec4(c*f*(pow(a,2.)*.55+core*1.6)*power,1.);', { power, time });
    const shape = jetShape(); for (const s of [1, -1]) { const j = new THREE.Mesh(shape, beam); j.position.set(s * x.jet[0], x.jet[1], x.jet[2] + 0.04); j.scale.set(0.19, 0.19, 0.4); j.renderOrder = 4; jets.push(j); car.add(j); }
    group.add(car);
    // the light of its belly on what lies below, when that is near
    pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), light('vec2 p=(vU-.5)*2.; float r=length(p), a=exp(-r*r*5.)*(1.-smoothstep(.8,1.,r)); vec2 q=vec2(abs(p.x)-.33,p.y*.6); a+=.8*exp(-dot(q,q)*22.); gl_FragColor=vec4(vec3(.16,.56,1.)*a*power,1.);', { power: near, time }, OVER)); pool.renderOrder = 2; pool.frustumCulled = false; group.add(pool);
    await dress?.(group); if (seats) Object.assign(seats.spacecar, { y: x.seat[1], z: x.seat[2] });
  });
  const back = new THREE.Quaternion(), lay = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), up = new THREE.Vector3();
  return { group, ready, whenReal(fn) { dress = fn; }, seatX: 0, materials: M, parked() {}, get legs() { return 1 - tucked; },
    update(distance, turn, dt = 0, air = false, how = null) {
      clock += dt; time.value = clock % 100; const v = how ? how.v : 0, ease = 1 - Math.exp(-dt * 3.2), want = how ? 0.42 + Math.min(1, Math.abs(v) / 26) * 0.9 + Math.max(0, how.push || 0) * 0.35 + Math.max(0, how.climb || 0) * 0.03 : 0;
      thrust += (want - thrust) * ease; tucked += ((how ? 1 - how.down : 0) - tucked) * (1 - Math.exp(-dt * 2.6)); spin += dt * (how ? 9 + 26 * thrust : 0);
      for (const [f, s] of fans) f.rotation.z = spin * s; if (yoke) yoke.rotation.z = turn * 0.7;
      for (const l of legs) { l.position.y = tucked * TUCK; l.visible = tucked < 0.97; }
      power.value = thrust * 1.15; for (const j of jets) { j.scale.z = 0.25 + thrust * thrust * 3.4; j.visible = thrust > 0.02; }
      if (!pool) return; const high = how ? how.high : 0, k = how ? (1 - smooth(1.5, 9, high)) * thrust * 0.75 : 0; near.value = k; pool.visible = k > 0.01; if (!pool.visible) return;
      const wide = 5 + high * 0.9; pool.scale.set(wide * 0.8, 1, wide); back.copy(group.quaternion).invert(); lay.setFromEuler(e.set(how.slope?.[0] || 0, group.rotation.y, how.slope?.[1] || 0)); pool.position.copy(up.set(0, 0.16 - high, 0).applyQuaternion(back)); pool.quaternion.copy(back).multiply(lay); } };
}

// ---------------------------------------------------------------------------------------------- the traffic in the sky
let sky = null;
/** The materials of the craft in the sky: few, and the same in every square. Paint takes the colour of each craft; the lamps are one shape. */
const skyMaterials = () => sky ??= {
  paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4, envMapIntensity: 2.8 }), glass: new THREE.MeshStandardMaterial({ color: '#8a5f78', roughness: 0.06, metalness: 0.75, envMapIntensity: 2.2 }),
  dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4, envMapIntensity: 1.2, side: THREE.DoubleSide }), lamp: lamp(1) };
/** One level of the craft (1 near, 2 far) as few shapes: [{ geometry, material, tinted }]. */
const levels = new Map();
export function craftLevel({ parts }, level) {
  if (levels.has(level)) return levels.get(level); const M = skyMaterials(), by = { paint: [], dark: [], glass: [], lamp: [] };
  for (const p of parts['body' + level] || []) by[p.mat === 'paint' ? 'paint' : p.mat === 'glass' ? 'glass' : LAMPS[p.mat] ? 'lamp' : 'dark'].push(p);
  const join = list => { const pos = [], nor = [], col = [], v = new THREE.Vector3(), c = new THREE.Color(); for (const { geometry: g, mat } of list) { const a = g.attributes, k = LAMPS[mat] ? LAMPS[mat] * 1.15 : 1, n = g.index ? g.index.count : a.position.count;
      for (let i = 0; i < n; i++) { const j = g.index ? g.index.getX(i) : i; pos.push(a.position.getX(j), a.position.getY(j), a.position.getZ(j)); v.fromBufferAttribute(a.normal, j).normalize(); nor.push(v.x, v.y, v.z); if (a.color) c.setRGB(a.color.getX(j), a.color.getY(j), a.color.getZ(j)); else c.setRGB(1, 1, 1); col.push(c.r * k, c.g * k, c.b * k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };
  const list = Object.entries(by).filter(([, l]) => l.length).map(([k, l]) => ({ geometry: join(l), material: M[k], tinted: k === 'paint' })); levels.set(level, list); return list;
}
