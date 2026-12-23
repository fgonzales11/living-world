// The animals of models/animals (Microsoft Rocketbox, MIT; made by tools/make-animals.py), fetched when they are first wanted and drawn in herds: one shape per kind and level of detail,
// however many there are, each with its own row of joints in a small picture that the vertex shader reads.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FILES = {
  horse: () => new URL('../models/animals/horse.glb', import.meta.url), shepherd: () => new URL('../models/animals/shepherd.glb', import.meta.url), beagle: () => new URL('../models/animals/beagle.glb', import.meta.url),
  pigeon: () => new URL('../models/animals/pigeon.glb', import.meta.url), gull: () => new URL('../models/animals/gull.glb', import.meta.url),
  sparrow: () => new URL('../models/animals/sparrow.glb', import.meta.url), mallard: () => new URL('../models/animals/mallard.glb', import.meta.url), goose: () => new URL('../models/animals/goose.glb', import.meta.url),
};
/** Other coats for a body that is already there: only a picture. */
const COATS = { hen: () => new URL('../models/animals/hen.webp', import.meta.url) };
const kept = new Map();
/** { joints: [{ name, parent, at }], levels: [[{ geometry, material }]] } of one kind, finest first. Asked for twice, it is the same one. */
export function loadAnimal(name, { small = false, coat: other = null } = {}) {
  if (other) return Promise.all([loadAnimal(name, { small }), new THREE.TextureLoader().loadAsync(COATS[other]().href)]).then(([model, map]) => { map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; return { ...model, levels: model.levels.map(l => l.map(p => ({ geometry: p.geometry, material: Object.assign(p.material.clone(), { map }) }))) }; });
  if (!kept.has(name)) kept.set(name, new GLTFLoader().loadAsync(FILES[name]().href).then(({ scene }) => {
    const meshes = []; let bones = null; scene.updateMatrixWorld(true); scene.traverse(o => { if (o.isSkinnedMesh) { meshes.push(o); bones = o.skeleton.bones; } });
    const joints = bones.map(b => ({ name: b.name, parent: bones.indexOf(b.parent), at: new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).toArray() })), levels = [];
    for (const m of meshes) { const g = m.geometry; for (const [from, to] of [['skinIndex', 'joints'], ['skinWeight', 'weights']]) { g.setAttribute(to, g.attributes[from]); g.deleteAttribute(from); } (levels[m.userData.level ?? 0] ??= []).push({ geometry: g, material: m.material }); }
    if (small) for (const v of new Set(levels.flat().flatMap(p => [p.material.map, p.material.normalMap, p.material.roughnessMap]))) if (v?.image?.width > 256) { const c = document.createElement('canvas'), i = v.image; c.width = i.width / 2; c.height = i.height / 2; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); i.close?.(); v.source.data = c; v.needsUpdate = true; }        // (a phone: half the size, a quarter of the memory)
    return { joints, levels };
  }).catch(e => { kept.delete(name); throw e; }));
  return kept.get(name);
}

const HEAD = `
uniform highp sampler2D herdJoints; attribute vec4 joints; attribute vec4 weights;
mat4 herdJoint(float j){ int c=int(j+.5)*3; vec4 a=texelFetch(herdJoints,ivec2(c,HERD_ROW),0), b=texelFetch(herdJoints,ivec2(c+1,HERD_ROW),0), d=texelFetch(herdJoints,ivec2(c+2,HERD_ROW),0);
  return mat4(a.x,b.x,d.x,0., a.y,b.y,d.y,0., a.z,b.z,d.z,0., a.w,b.w,d.w,1.); }
`;
/** Makes a material read its joints from a herd's picture. */
function herded(material, uniform, more = null, row = 'gl_InstanceID') {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function (s, r) { before?.call(this, s, r); s.uniforms.herdJoints = uniform;
    s.vertexShader = HEAD.replaceAll('HERD_ROW', row) + s.vertexShader.replace('void main() {', 'void main() {\n  mat4 herdPose = weights.x*herdJoint(joints.x)+weights.y*herdJoint(joints.y)+weights.z*herdJoint(joints.z)+weights.w*herdJoint(joints.w);')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = mat3(herdPose)*objectNormal;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = (herdPose*vec4(transformed,1.)).xyz;');
    more?.(s); };
  material.customProgramCacheKey = () => key + '-herd-' + row + (more ? more.key : ''); return material;
}

/**
 * One kind of animal, as many as `most` at once. dress(material, name): changes the materials. begin(), then put(skeleton, matrix, level, color) for each one, then end().
 */
export class Herd {
  constructor(model, most, { dress = m => m, shadow = true } = {}) {
    this.model = model; this.most = most; this.group = new THREE.Group(); this.width = model.joints.length * 3;
    this.levels = model.levels.map(parts => { const data = new Float32Array(this.width * most * 4), texture = new THREE.DataTexture(data, this.width, most, THREE.RGBAFormat, THREE.FloatType); texture.needsUpdate = true; const uniform = { value: texture };
      const meshes = parts.map(({ geometry, material }) => { const own = herded(dress(material.clone(), material.name), uniform), mesh = new THREE.InstancedMesh(geometry, own, most); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: own.alphaTest ? own.map : null, alphaTest: own.alphaTest }), extra = own.userData.depth; if (extra) { d.onBeforeCompile = extra; d.customProgramCacheKey = () => 'mane'; } mesh.customDepthMaterial = herded(d, uniform); } mesh.setColorAt(0, WHITE); this.group.add(mesh); return mesh; });
      return { data, texture, meshes, n: 0 }; });
  }
  begin() { for (const l of this.levels) l.n = 0; }
  put(sk, matrix, level, color = WHITE) { const l = this.levels[Math.min(level, this.levels.length - 1)]; if (l.n >= this.most) return; sk.write(l.data, l.n * this.width * 4); for (const m of l.meshes) { m.setMatrixAt(l.n, matrix); m.setColorAt(l.n, color); } l.n++; }
  end() { for (const l of this.levels) { if (l.n) l.texture.needsUpdate = true; for (const m of l.meshes) { m.count = l.n; m.visible = l.n > 0; if (l.n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } } }
}
const WHITE = new THREE.Color('#ffffff');

/** What passes over a coat: fine hair in the painted colour, close by, and a soft light along the edges, so that it does not look like plastic. flow: which way the hair lies on the trunk; fine: hairs a metre. */
const HAIR = `
float hairHash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float hairNoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hairHash(i),hairHash(i+vec3(1,0,0)),f.x),mix(hairHash(i+vec3(0,1,0)),hairHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hairHash(i+vec3(0,0,1)),hairHash(i+vec3(1,0,1)),f.x),mix(hairHash(i+vec3(0,1,1)),hairHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
export function coat(material, { fine = 700, deep = 0.3, edge = 0.35, legs = 0.8 } = {}) {
  const m = material; m.name = 'coat'; m.normalScale.setScalar(0.9);
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vHair;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHair = position;');
    s.fragmentShader = 'varying vec3 vHair;\n' + HAIR + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float hairNear = 1.-smoothstep(3.,9.,length(vViewPosition)); vec3 hairWay = normalize(mix(vec3(0.,-1.,-.12),vec3(0.,-.45,-1.),smoothstep(${(legs * 0.8).toFixed(3)},${legs.toFixed(3)},vHair.y))); float hairA = dot(vHair,hairWay);
      float hair = hairNear<=0. ? .5 : hairNoise((vHair-hairWay*hairA)*${fine.toFixed(1)}+hairWay*hairA*${(fine * 0.09).toFixed(1)})*.65+hairNoise((vHair-hairWay*hairA)*${(fine * 0.42).toFixed(1)}+hairWay*hairA*${(fine * 0.05).toFixed(1)}+7.)*.35;
      diffuseColor.rgb *= 1.+(hair-.5)*${(deep * 2).toFixed(3)}*hairNear;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n      roughnessFactor = clamp(roughnessFactor+(.5-hair)*.3*hairNear,.2,1.);')
      .replace('#include <opaque_fragment>', `float hairRim = pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.); outgoingLight += diffuseColor.rgb*hairRim*${edge.toFixed(3)}*(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse)*2.; outgoingLight -= reflectedLight.indirectSpecular*(1.-metalnessFactor)*.45;\n      #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => `coat-${fine}-${deep}-${edge}-${legs}`; return m;
}
/** Mane and tail: they swing with `sway` (metres at the tips) and stir a little by themselves; they shine less than smooth things do. */
export function mane(material, sway, time) {
  const m = material; m.name = 'hair'; const depth = s => { s.uniforms.hairSway = sway; s.uniforms.hairTime = time; s.vertexShader = 'uniform vec3 hairSway; uniform float hairTime;\n' + s.vertexShader.replace('#include <project_vertex>', 'float hairTip = uv.y*uv.y; transformed += hairTip*(hairSway+.012*vec3(sin(hairTime*1.7+position.z*9.),.3*sin(hairTime*2.3+position.z*13.),sin(hairTime*1.3+position.y*11.)));\n  #include <project_vertex>'); };
  m.onBeforeCompile = s => { depth(s); s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', 'vec2 hairX = dFdx(vMapUv)*vec2(textureSize(map,0)), hairY = dFdy(vMapUv)*vec2(textureSize(map,0)); diffuseColor.a *= 1.+.4*max(0.,.5*log2(max(dot(hairX,hairX),dot(hairY,hairY))));   // (smaller pictures are thinner: from afar the tips would fall into specks)\n  #include <alphatest_fragment>').replace('#include <opaque_fragment>', 'outgoingLight -= reflectedLight.indirectSpecular*.75+reflectedLight.directSpecular*.4;\n  #include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'mane'; m.userData.depth = depth; return m;
}

/** Feathers. The blue of the second picture marks what shimmers: a pigeon's neck goes from green to purple with the way one looks at it. */
export function plumage(material, kind) {
  const m = material; m.name = 'plumage'; m.normalScale.setScalar(0.8); if (kind !== 'pigeon') { m.metalness = 0; return m; }
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', 'float shimmer = metalnessFactor; metalnessFactor = 0.; float shimmerTurn = dot(normal,normalize(vViewPosition)); vec3 shimmerHue = mix(vec3(.30,.10,.34),vec3(.06,.30,.20),smoothstep(.25,.8,shimmerTurn+.25*normal.y)); diffuseColor.rgb = mix(diffuseColor.rgb,shimmerHue*(.25+dot(diffuseColor.rgb,vec3(1.1))),shimmer*.5);\n  #include <lights_physical_fragment>'); }; m.customProgramCacheKey = () => 'pigeon'; return m;
}
