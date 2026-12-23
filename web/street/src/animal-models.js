// The animals of models/animals (Microsoft Rocketbox, MIT; made by tools/make-animals.py), fetched when they are first wanted and drawn in herds: one shape per kind and level of detail,
// however many there are, each with its own row of joints in a small picture that the vertex shader reads.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FILES = {
  horse: () => new URL('../models/animals/horse.glb', import.meta.url), shepherd: () => new URL('../models/animals/shepherd.glb', import.meta.url), beagle: () => new URL('../models/animals/beagle.glb', import.meta.url),
  sparrow: () => new URL('../models/animals/sparrow.glb', import.meta.url), mallard: () => new URL('../models/animals/mallard.glb', import.meta.url), goose: () => new URL('../models/animals/goose.glb', import.meta.url),
};
const kept = new Map();
/** { joints: [{ name, parent, at }], levels: [[{ geometry, material }]] } of one kind, finest first. Asked for twice, it is the same one. */
export function loadAnimal(name) {
  if (!kept.has(name)) kept.set(name, new GLTFLoader().loadAsync(FILES[name]().href).then(({ scene }) => {
    const meshes = []; let bones = null; scene.updateMatrixWorld(true); scene.traverse(o => { if (o.isSkinnedMesh) { meshes.push(o); bones = o.skeleton.bones; } });
    const joints = bones.map(b => ({ name: b.name, parent: bones.indexOf(b.parent), at: new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).toArray() })), levels = [];
    for (const m of meshes) { const g = m.geometry; for (const [from, to] of [['skinIndex', 'joints'], ['skinWeight', 'weights']]) { g.setAttribute(to, g.attributes[from]); g.deleteAttribute(from); } (levels[m.userData.level ?? 0] ??= []).push({ geometry: g, material: m.material }); }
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
        mesh.customDepthMaterial = herded(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uniform); mesh.setColorAt(0, WHITE); this.group.add(mesh); return mesh; });
      return { data, texture, meshes, n: 0 }; });
  }
  begin() { for (const l of this.levels) l.n = 0; }
  put(sk, matrix, level, color = WHITE) { const l = this.levels[Math.min(level, this.levels.length - 1)]; if (l.n >= this.most) return; sk.write(l.data, l.n * this.width * 4); for (const m of l.meshes) { m.setMatrixAt(l.n, matrix); m.setColorAt(l.n, color); } l.n++; }
  end() { for (const l of this.levels) { if (l.n) l.texture.needsUpdate = true; for (const m of l.meshes) { m.count = l.n; m.visible = l.n > 0; if (l.n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } } }
}
const WHITE = new THREE.Color('#ffffff');
