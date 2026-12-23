// How far trees and plants are seen, and in what form.
//  near (within quality.leaves): the trees as built, leaf by leaf, in areas that are hidden when far (cells);
//  beyond that, to quality.trees: each tree as a flat picture of itself that turns to the eye (an impostor), photographed from the tree's own shape when
//  the town is first drawn: colour and the leaves' directions from sixteen sides, so the sun and the sky light it as they light the tree; one draw call.
//  The two change over through a speckle that is fixed on the screen, each dot drawn by exactly one of them, so nothing jumps.
//  Beyond the square stand the trees of the map's own parks, woods and single trees (style/far-green.js), in the places the next square will have them.
// Everything reads `quality` as it is drawn: the reach is changed while one walks, nothing is built again.
import * as THREE from 'three';
import { live } from '../steps.js';
import { quality } from './quality.js';
import { farPlan, capFar } from './far-green.js';
import { chances, hash2 } from '../geo.js';
import { instanced } from '../mesh.js';
import { lifeTime, leafMark, wind } from '../life.js';
import { drift } from './over-time.js';

const COLS = 8, TILTS = [0.14, 0.96], SPAN = 1.34, CENTRE = 0.56, CELL = 56;
const IGN = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy + uDrift, vec2(0.06711056, 0.00583715))))';
const plans = new WeakMap();
/** The green beyond this town's square, read once. */
export function greenBeyond(scene) { if (!scene || typeof scene !== 'object') return null; if (!plans.has(scene)) plans.set(scene, farPlan(scene.far)); return plans.get(scene); }

/** One for a town's trees. scatter.js hands it every kind of tree as it is made; world.js then calls beyond() and, each frame, update() and bake(). */
export function treeLod() {
  const U = { eye: { value: new THREE.Vector3() }, reach: { value: new THREE.Vector4(160, 24, 1500, 120) }, mid: { value: new THREE.Vector2(64, 10) }, guest: { value: 1 } }, cells = [], pools = [], kinds = [], rows = [], GUESTS = quality.lite ? 0 : 2500;
  /** Lets a material of the plants thin out to nothing with distance. how: undefined, to the end of what is drawn leaf by leaf; 'near', to the end of the whole
   *  tree (two fifths of that); 'mid', the reduced tree, from there to the leaves' end; 'whole', to the end of what is drawn at all (the shade on the ground). */
  const fade = (material, how = '') => {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey;
    const gate = how === 'mid' ? '1.0 - smoothstep(uLodMid.x - uLodMid.y, uLodMid.x, lodAway)' : '0.0';
    const out = how === 'near' ? 'smoothstep(uLodMid.x - uLodMid.y, uLodMid.x, lodAway)' : how === 'whole' ? 'smoothstep(uLodReach.z - uLodReach.w, uLodReach.z, lodAway)' : 'smoothstep(uLodReach.x - uLodReach.y, uLodReach.x, lodAway)';
    material.onBeforeCompile = (shader, renderer) => { before?.call(material, shader, renderer); shader.uniforms.uLodEye = U.eye; shader.uniforms.uLodReach = U.reach; shader.uniforms.uLodMid = U.mid; shader.uniforms.uDrift = drift;
      shader.vertexShader = 'uniform vec3 uLodEye; uniform vec4 uLodReach; uniform vec2 uLodMid; varying vec2 vLodFade;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float lodAway = distance(instanceMatrix[3].xyz, uLodEye); vLodFade = vec2(${gate}, 1.0 - ${out});
        #else
          vLodFade = vec2(0.0, 1.0);
        #endif`);
      shader.fragmentShader = 'uniform vec2 uDrift; varying vec2 vLodFade;\n' + shader.fragmentShader.replace(/void main\(\) \{/, `void main() {\n  { float speck = ${IGN}; if (vLodFade.x > speck || (vLodFade.y < 1.0 && vLodFade.y <= speck)) discard; }`); };
    material.customProgramCacheKey = () => (key ? key.call(material) : '') + '|lod' + how;
    return material;
  };
  /** The same as instancedByArea, in areas this hides where their band of distance ends ('near', 'mid', or to the leaves' end). */
  const split = (geometry, material, items, name, band = '') => {
    const by = new Map(); for (const t of items) { const id = Math.floor(t.x / CELL) + ',' + Math.floor(t.z / CELL); (by.get(id) || by.set(id, []).get(id)).push(t); }
    return [...by.entries()].map(([id, list]) => { const [i, j] = id.split(',').map(Number), mesh = instanced(geometry, material, list, name);
      mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 1.2; mesh.frustumCulled = true; cells.push({ mesh, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, band }); return mesh; });
  };
  /** All of one shape in one draw call: each time the eye has gone a few steps, those within the band of distance are put at the front of the list and only they are drawn. */
  const pool = (geometry, material, items, name, band = '') => {
    const mesh = instanced(geometry, material, items, name), src = mesh.instanceMatrix.array.slice(), col = mesh.instanceColor ? mesh.instanceColor.array.slice() : null;
    mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; pools.push({ mesh, src, col, n: items.length, band }); return mesh;
  };
  /** A kind of tree: its three shapes and what they are drawn with, and where it stands in the square. */
  const kind = (name, parts, items) => { kinds.push({ name, parts, row: kinds.length }); for (const t of items) rows.push([t.x, t.y, t.z, t.rot || 0, t.sx, t.sy, kinds.length - 1 + 0.5, t.color ? (t.color.r + t.color.g + t.color.b) / 3 : 1]); };

  let guests = 0, halfSide = 0, nearest = [], hidden = [], hiddenWas = [], ground = null, guestFrom = 0, filled = null, mesh = null, blobs = null, carpet = null, spare = null, far = null, inside = 0, baked = 0, atlas = null, stage = null;
  const group = new THREE.Group(); group.name = 'Trees far';

  /** Stands the trees beyond the square and makes the far picture of every tree. A generator: it yields often. */
  function* beyond(scene, preset, surface, spec) {
    const half = halfSide = scene.size / 2, plan = greenBeyond(scene), out = [], index = {};
    // kinds the land beyond has and the square has not: grown now, so that a wood past the edge is not left out for want of a spruce within it
    if (plan && api.absent) { const want = new Set([...Object.values(spec.mix || {}).flat(), ...plan.trees.map(t => t[2])]); for (const name of want) if (name && spec.species[name] && !kinds.some(k => k.name.replace(/ \d$/, '') === name)) yield* api.absent(name); }
    inside = rows.length; for (const k of kinds) (index[k.name.replace(/ \d$/, '')] ||= []).push(k.row);   // (a kind grown as several individuals has a row for each: style/tree-model.js)
    const edge = v => Math.max(-half + 1, Math.min(half - 1, v)); ground = (x, z) => (surface.beyondHeight ? surface.beyondHeight(x, z) : surface.heightAt(edge(x), edge(z))) - 0.04;
    if (plan && kinds.length) {
      const origin = scene.origin || [0, 0], here = chances(origin, 5), cell = 3, names = { 1: 'grass', 2: 'wood', 3: 'cemetery' };
      const put = (name, x, z, size, d) => { const s = spec.species[name]; if (!s || index[name] == null) return; const random = here(x, z), h = (s.height[0] + random() * (s.height[1] - s.height[0])) * size, tone = 0.86 + random() * 0.24, wide = h * (0.9 + random() * 0.25);
        out.push([x, ground(x, z), z, random() * Math.PI * 2, wide, h, index[name][hash2(Math.round(x + origin[0]) * 1.3, Math.round(z + origin[1]) * 1.7) % index[name].length], tone * 0.97, d]); };
      const away = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(z) - half));
      const lo = Math.ceil((-plan.extent + origin[0]) / cell), hi = Math.floor((plan.extent + origin[0]) / cell), lz = Math.ceil((-plan.extent + origin[1]) / cell), hz = Math.floor((plan.extent + origin[1]) / cell), per = plan.cell / cell;
      // the lattice of buildTrees (scatter.js), counted from the same point on the map, with the same dice: what stands here is what the next square plants
      for (let cj = 0; cj < plan.n; cj++) { if (cj % 6 === 0) yield 'trees beyond';
        for (let ci = 0; ci < plan.n; ci++) { const v = plan.coarse[cj * plan.n + ci]; if (!v || v === 255) continue;
          const x0 = -plan.extent + ci * plan.cell, z0 = -plan.extent + cj * plan.cell;
          for (let b = Math.max(lz, Math.ceil((z0 + origin[1]) / cell)), bn = 0; bn < per && b <= hz; b++, bn++) { const z = b * cell - origin[1]; if (z >= z0 + plan.cell) break;
            for (let a = Math.max(lo, Math.ceil((x0 + origin[0]) / cell)), an = 0; an < per && a <= hi; a++, an++) { const x = a * cell - origin[0]; if (x >= x0 + plan.cell) break;
              if (Math.abs(x) < half && Math.abs(z) < half) continue;
              const random = here(x, z), px = x + (random() - 0.5) * cell, pz = z + (random() - 0.5) * cell, name = names[plan.kind(px, pz)];
              if (!name || random() > (spec.density?.[name] || 0) * cell * cell || !spec.mix?.[name]) continue;
              const sp = spec.mix[name][Math.floor(random() * spec.mix[name].length)], d = away(px, pz);
              if ((Math.abs(px) < half && Math.abs(pz) < half) || plan.blocked(px, pz) || (d > 250 && spec.species[sp]?.shape === 'bush')) continue;
              if (d > 350 && (hash2(px * 3.1, pz * 2.7) % 1000) / 1000 > Math.max(0.4, 1 - (d - 350) / 1900) * Math.min(1, (plan.reach - d) / 220)) continue;                  // thinner with distance, where one cannot count them
              put(sp, px, pz, 1, d);
            } } } }
      let n = 0; for (const [x, z, species, height] of plan.trees) { if (++n % 2000 === 0) yield 'trees beyond'; if (plan.kind(x, z) === 255) continue;
        const s = spec.species[species], name = s && index[species] != null ? species : index.broadleaf != null ? 'broadleaf' : kinds.find(k => !/^potted|shrub/.test(k.name))?.name; if (!name) continue;
        put(name, x, z, s && height ? Math.min(1.7, Math.max(0.5, height * 2 / (s.height[0] + s.height[1]))) : 1, away(x, z)); }
    }
    yield 'trees beyond'; let list = out.sort((p, q) => p[8] - q[8]); const most = quality.lite ? 5000 : 70000;
    // too many: those past the reach drawn now give way first (capFar, style/far-green.js). All are kept in one plain list, so that a longer reach chosen later brings them (update)
    if (list.length > most) { spare = { most, at: new Float32Array(list.length * 8), d: Float32Array.from(list, t => t[8]), reach: quality.trees }; list.forEach((t, i) => spare.at.set(t.slice(0, 8), i * 8));
      list = capFar(spare.d, most, spare.reach, i => (hash2(spare.at[i * 8], spare.at[i * 8 + 2]) % 1000) / 1000).map(i => list[i]); }
    far = Float32Array.from(list, t => t[8]);
    nearest = list.slice(0, 300).map(t => ({ x: t[0], z: t[2], height: t[5], kind: kinds[Math.floor(t[6])]?.name.replace(/ \d$/, '') }));   // (for checking against the next square)
    const total = inside + GUESTS + (spare ? spare.most : list.length); if (!(inside + list.length) || !kinds.length) return group;
    const pos = new Float32Array(total * 4), dim = new Float32Array(total * 4);
    rows.forEach((t, i) => { pos.set(t.slice(0, 4), i * 4); dim.set(t.slice(4, 8), i * 4); }); list.forEach((t, i) => { pos.set(t.slice(0, 4), (inside + GUESTS + i) * 4); dim.set(t.slice(4, 8), (inside + GUESTS + i) * 4); });   // (between the two, room for the next square's own trees: adopt)
    rows.length = 0; yield 'trees beyond';
    const aPos = new THREE.InstancedBufferAttribute(pos, 4), aDim = new THREE.InstancedBufferAttribute(dim, 4), quad = new THREE.PlaneGeometry(1, 1);
    const shape = g => { const out2 = new THREE.InstancedBufferGeometry(); out2.index = g.index; out2.setAttribute('position', g.attributes.position); out2.setAttribute('normal', g.attributes.normal); out2.setAttribute('uv', g.attributes.uv); out2.setAttribute('aPos', aPos); out2.setAttribute('aDim', aDim); out2.instanceCount = 0; return out2; };
    const size = quality.lite ? 64 : kinds.length > 10 ? 96 : 128;
    atlas = { size, colour: new THREE.WebGLRenderTarget(COLS * size, kinds.length * TILTS.length * size, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true }),
      normal: new THREE.WebGLRenderTarget(COLS * size, kinds.length * TILTS.length * size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true }) };
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    material.userData.detail = { dispose() { atlas?.colour.dispose(); atlas?.normal.dispose(); stage?.material.dispose(); } };                 // (disposeSteps in world.js frees what a material names so)
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uLodEye: U.eye, uLodReach: U.reach, uGuest: U.guest, uLifeTime: lifeTime, uWind: wind, uLeafMark: leafMark, uDrift: drift, uAtlas: { value: atlas.colour.texture }, uAtlasN: { value: atlas.normal.texture }, uCell: { value: new THREE.Vector2(1 / COLS, 1 / (kinds.length * TILTS.length)) } });
      shader.vertexShader = `attribute vec4 aPos; attribute vec4 aDim; uniform vec3 uLodEye; uniform vec4 uLodReach; uniform float uLifeTime; uniform float uWind; uniform float uGuest;
        varying vec2 vQuad; varying vec4 vView; varying vec4 vFade; varying vec2 vTurn; varying vec3 vRight; varying vec3 vUpB; varying vec3 vDir;\n` + shader.vertexShader
        .replace('#include <begin_vertex>', `
          float guest = step(0.6, fract(aDim.z)), lone = step(0.25, fract(aDim.z)) * (1.0 - guest), away = distance(aPos.xyz, uLodEye);
          vec3 ctr = aPos.xyz + vec3(0.0, ${CENTRE} * aDim.y, 0.0), toEye = uLodEye - ctr;
          float tilt = clamp(asin(clamp(toEye.y / max(length(toEye), 0.001), -1.0, 1.0)), 0.0, 1.25);
          vec2 flat2 = normalize(toEye.xz + vec2(1e-4, 0.0));
          vec3 dir = vec3(flat2.x * cos(tilt), sin(tilt), flat2.y * cos(tilt)), right = vec3(flat2.y, 0.0, -flat2.x), upB = cross(dir, right);
          vec3 transformed = ctr + right * position.x * ${SPAN} * aDim.x + upB * position.y * ${SPAN} * mix(aDim.y, aDim.x, sin(tilt) * sin(tilt));
          float gust = 0.55 + 0.45 * sin(uLifeTime * 0.55 - aPos.x * 0.045 - aPos.z * 0.03);
          transformed.xz += vec2(sin(uLifeTime * 1.25 + aPos.x * 0.31 + aPos.z * 0.27), cos(uLifeTime * 1.05 + aPos.x * 0.4)) * max(0.0, position.y + 0.28) * gust * uWind * 0.034 * aDim.y;
          float cr = cos(aPos.w), sr = sin(aPos.w), az = fract(atan(dir.x * cr - dir.z * sr, dir.x * sr + dir.z * cr) / 6.2831853) * ${COLS}.0;
          vView = vec4(floor(az), mod(floor(az) + 1.0, ${COLS}.0), fract(az), floor(aDim.z) * ${TILTS.length}.0);
          vFade = vec4(lone * (1.0 - smoothstep(uLodReach.x - uLodReach.y, uLodReach.x, away)), (1.0 - smoothstep(uLodReach.z - uLodReach.w, uLodReach.z, away)) * mix(1.0, uGuest, guest), aDim.w, clamp((tilt - ${TILTS[0]}) / ${TILTS[1] - TILTS[0]}, 0.0, 1.0));
          vQuad = position.xy + 0.5; vTurn = vec2(cr, sr); vRight = right; vUpB = upB; vDir = dir;`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n  if (vFade.x >= 1.0 || vFade.y <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      shader.fragmentShader = `uniform sampler2D uAtlas; uniform sampler2D uAtlasN; uniform vec2 uCell, uDrift; uniform float uLeafMark;
        varying vec2 vQuad; varying vec4 vView; varying vec4 vFade; varying vec2 vTurn; varying vec3 vRight; varying vec3 vUpB; varying vec3 vDir;
        vec4 treeAt(sampler2D t, vec2 q) { vec2 a = vec2(vView.x, vView.w), b = vec2(vView.y, vView.w), up = vec2(0.0, 1.0);
          return mix(mix(texture2D(t, (a + q) * uCell), texture2D(t, (b + q) * uCell), vView.z), mix(texture2D(t, (a + up + q) * uCell), texture2D(t, (b + up + q) * uCell), vView.z), vFade.w); }\n` + shader.fragmentShader
        .replace(/void main\(\) \{/, `void main() {\n  float speck = ${IGN}; if (vFade.x > speck || vFade.y <= fract(speck + 0.37)) discard;`)
        .replace('#include <map_fragment>', `vec2 quad = clamp(vQuad, 0.012, 0.988); vec4 leafy = treeAt(uAtlas, quad);
          if (leafy.a < 0.4) discard;
          // lit as the leaves are: darker within and below the crown, lighter at its top and rim
          diffuseColor.rgb *= leafy.rgb / leafy.a * vFade.z * mix(0.6, 1.05, smoothstep(0.1, 0.9, quad.y)) * 0.94;`)
        .replace('#include <normal_fragment_maps>', `vec4 way = treeAt(uAtlasN, quad); vec3 nl = way.xyz / max(way.a, 0.4) * 2.0 - 1.0, nw = vec3(nl.x * vTurn.x + nl.z * vTurn.y, nl.y, -nl.x * vTurn.y + nl.z * vTurn.x);
          vec2 ball = (quad - vec2(0.5, 0.56)) * 2.5; vec3 round2 = vRight * ball.x + vUpB * ball.y + vDir * sqrt(max(0.05, 1.0 - dot(ball, ball)));
          normal = normalize((viewMatrix * vec4(normalize(nw) * 0.55 + normalize(round2), 0.0)).xyz);`)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a = uLeafMark;');
    };
    mesh = new THREE.Mesh(shape(quad), material); mesh.name = 'Trees far'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false;
    // the shade under each tree beyond the square (within it the trees have their own): a soft dark patch on the ground
    const dark = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false });
    dark.onBeforeCompile = shader => { Object.assign(shader.uniforms, { uLodEye: U.eye, uLodReach: U.reach });
      shader.vertexShader = 'attribute vec4 aPos; attribute vec4 aDim; uniform vec3 uLodEye; uniform vec4 uLodReach; varying vec3 vBlob;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', `vec3 transformed = aPos.xyz + vec3(position.x * aDim.x * 1.25, 0.22, position.y * aDim.x * 1.25);
          vBlob = vec3(position.xy * 2.0, (1.0 - step(0.25, fract(aDim.z))) * (1.0 - smoothstep(uLodReach.z - uLodReach.w, uLodReach.z, distance(aPos.xyz, uLodEye))));`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n  if (vBlob.z <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      shader.fragmentShader = 'varying vec3 vBlob;\n' + shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= 0.5 * vBlob.z * (1.0 - smoothstep(0.25, 1.0, length(vBlob.xy)));'); };
    blobs = new THREE.Mesh(shape(quad), dark); blobs.name = 'Shade far'; blobs.frustumCulled = false; blobs.renderOrder = -2; blobs.visible = false;
    group.add(mesh, blobs);
    if (plan) { yield 'trees beyond'; carpet = greenCarpet(plan, preset, half, ground, U); if (carpet) group.add(carpet); }
    return group;
  }

  /** Photographs one kind of tree a call, until all are done; then the far trees show. */
  function bake(renderer) {
    if (!mesh || baked >= kinds.length) return;
    if (!stage) { stage = { scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0.1, 12),
      material: new THREE.ShaderMaterial({ vertexColors: true, side: THREE.DoubleSide, uniforms: { map: { value: null }, cut: { value: 0 }, way: { value: 0 } },
        vertexShader: 'varying vec3 vTone; varying vec2 vAt; varying vec3 vWay;\nvoid main() { vTone = color; vAt = uv; vWay = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform float cut; uniform float way; varying vec3 vTone; varying vec2 vAt; varying vec3 vWay;
          void main() { vec4 t = texture2D(map, vAt); if (cut > 0.0 && t.a * 2.4 < cut) discard;                     // (so small, a card shows the small copies of its picture, which are thin)
            if (way > 0.5) { gl_FragColor = vec4(normalize(vWay) * 0.5 + 0.5, 1.0); return; }
            gl_FragColor = vec4(vTone * t.rgb, 1.0);
            #include <colorspace_fragment>
          }` }) }; stage.part = new THREE.Mesh(new THREE.BufferGeometry(), stage.material); stage.part.frustumCulled = false; stage.scene.add(stage.part); }
    const k = kinds[baked], was = { target: renderer.getRenderTarget(), auto: renderer.autoClear, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() }, s = atlas.size, u = stage.material.uniforms;
    renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
    for (const [target, way] of [[atlas.colour, 0], [atlas.normal, 1]]) {
      target.scissorTest = true; u.way.value = way;
      for (let e = 0; e < TILTS.length; e++) for (let c = 0; c < COLS; c++) {
        const az = c / COLS * Math.PI * 2, el = TILTS[e], d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        stage.camera.position.set(0, CENTRE, 0).addScaledVector(d, 5); stage.camera.up.set(0, 1, 0); stage.camera.lookAt(0, CENTRE, 0); stage.camera.updateMatrixWorld();
        target.viewport.set(c * s, (k.row * TILTS.length + e) * s, s, s); target.scissor.copy(target.viewport); renderer.setRenderTarget(target); renderer.clear();
        for (const [geometry, material] of k.parts) { if (!geometry || !material.map) continue; stage.part.geometry = geometry; u.map.value = material.map; u.cut.value = material.alphaTest || 0; stage.material.uniformsNeedUpdate = true; renderer.render(stage.scene, stage.camera); }
      }
      target.scissorTest = false; target.viewport.set(0, 0, target.width, target.height);
    }
    renderer.setRenderTarget(was.target); renderer.autoClear = was.auto; renderer.setClearColor(was.colour, was.alpha);
    if (++baked >= kinds.length) { stage.part.geometry = new THREE.BufferGeometry(); mesh.visible = blobs.visible = true; }
  }

  /** Each frame: where the eye is, and how far the level and the person's own choice let trees be seen. */
  function update(eye) {
    if (!eye) return;
    const leaves = Math.max(8, Math.min(quality.leaves, quality.trees)), trees = Math.max(leaves, quality.trees);
    U.eye.value.copy(eye); U.reach.value.set(leaves, Math.min(24, leaves * 0.3), trees, Math.max(10, trees * 0.12));
    const whole = leaves * 0.4, band = Math.min(10, whole * 0.3), slack = CELL * 0.71 + 2; U.mid.value.set(whole, band);
    for (const c of cells) { const d = Math.hypot(c.x - eye.x, c.z - eye.z); c.mesh.visible = c.band === 'near' ? d < whole + slack : d < leaves + slack && (c.band !== 'mid' || d > whole - band - slack); }
    U.guest.value = Math.min(1, (performance.now() - guestFrom) / 2500);
    if (!filled || Math.hypot(eye.x - filled.x, eye.z - filled.z) > 2.5 || filled.leaves !== leaves) { filled = { x: eye.x, z: eye.z, leaves };
      for (const p of pools) { const lo = p.band === 'mid' ? Math.max(0, whole - band - 3.5) : 0, hi = (p.band === 'near' ? whole : leaves) + 3.5, a = p.mesh.instanceMatrix.array, c = p.col && p.mesh.instanceColor.array; let k = 0;
        for (let i = 0; i < p.n; i++) { const dx = p.src[i * 16 + 12] - eye.x, dz = p.src[i * 16 + 14] - eye.z, d = dx * dx + dz * dz; if (d > hi * hi || d < lo * lo) continue;
          for (let q = 0; q < 16; q++) a[k * 16 + q] = p.src[i * 16 + q]; if (c) { c[k * 3] = p.col[i * 3]; c[k * 3 + 1] = p.col[i * 3 + 1]; c[k * 3 + 2] = p.col[i * 3 + 2]; } k++; }
        p.mesh.count = k; p.mesh.visible = k > 0; p.mesh.instanceMatrix.needsUpdate = true; if (c) p.mesh.instanceColor.needsUpdate = true; } }
    if (mesh && spare && spare.reach !== trees) { spare.reach = trees;                      // the person chose another reach: which of the too many stand is settled again
      const keep = capFar(spare.d, spare.most, trees, i => (hash2(spare.at[i * 8], spare.at[i * 8 + 2]) % 1000) / 1000), P = mesh.geometry.attributes.aPos, D = mesh.geometry.attributes.aDim, first = inside + GUESTS;
      far = new Float32Array(keep.length); hidden.length = hiddenWas.length = 0;
      keep.forEach((i, k) => { far[k] = spare.d[i]; for (let q = 0; q < 4; q++) { P.array[(first + k) * 4 + q] = spare.at[i * 8 + q]; D.array[(first + k) * 4 + q] = spare.at[i * 8 + 4 + q]; } });
      P.needsUpdate = D.needsUpdate = true; }
    if (mesh && far) { let lo = 0, hi = far.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (far[mid] <= trees) lo = mid + 1; else hi = mid; } mesh.geometry.instanceCount = blobs.geometry.instanceCount = inside + GUESTS + lo; }
  }
  /** What the next square holds, once it is built and before one walks into it: its own trees are shown here as their far pictures, in their own places, so that at the
   *  step across nothing appears or moves. Where one of them stands on a tree guessed here, the guess stays; a guess that has no such tree goes. */
  function adopt(next, shift) {
    const from = next?.rowsOf?.(); if (!mesh || !from || !GUESTS || !ground) return;
    const P = mesh.geometry.attributes.aPos.array, D = mesh.geometry.attributes.aDim.array, row = Object.fromEntries(kinds.map(k => [k.name, k.row])), first = inside + GUESTS, at = new Map(), key = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2);
    for (let i = 0; i < hidden.length; i++) D[hidden[i] * 4] = hiddenWas[i]; hidden.length = hiddenWas.length = 0;
    for (let i = 0; i < from.n; i++) { const x = from.pos[i * 4] - shift[0], z = from.pos[i * 4 + 2] - shift[1], r = row[from.names[Math.floor(from.dim[i * 4 + 2])]]; if (r == null || (Math.abs(x) < halfSide && Math.abs(z) < halfSide)) continue; const k = key(x, z); (at.get(k) || at.set(k, []).get(k)).push([x, z, i, r, false]); }
    for (let j = first; j < first + far.length; j++) { const x = P[j * 4], z = P[j * 4 + 2]; if (Math.abs(x + shift[0]) >= from.half || Math.abs(z + shift[1]) >= from.half) continue;
      let met = false; for (let a = -1; a <= 1 && !met; a++) for (let b = -1; b <= 1 && !met; b++) for (const g of at.get(key(x + a * 2, z + b * 2)) || []) if (!g[4] && Math.hypot(g[0] - x, g[1] - z) < 1.5) { g[4] = met = true; break; }
      if (!met) { hidden.push(j); hiddenWas.push(D[j * 4]); D[j * 4] = 0; } }
    let n = 0; for (const list of at.values()) for (const [x, z, i, r, met] of list) { if (met || n >= GUESTS) continue; const j = inside + n++;
      P[j * 4] = x; P[j * 4 + 1] = ground(x, z); P[j * 4 + 2] = z; P[j * 4 + 3] = from.pos[i * 4 + 3]; D[j * 4] = from.dim[i * 4]; D[j * 4 + 1] = from.dim[i * 4 + 1]; D[j * 4 + 2] = r + 0.75; D[j * 4 + 3] = from.dim[i * 4 + 3]; }
    for (let j = inside + n; j < first; j++) D[j * 4] = 0;
    mesh.geometry.attributes.aPos.needsUpdate = mesh.geometry.attributes.aDim.needsUpdate = true; guestFrom = performance.now(); return guests = n;
  }
  const api = { fade, split, pool, kind, beyond, bake, update, adopt, group, absent: null,
    rowsOf: () => mesh ? { pos: mesh.geometry.attributes.aPos.array, dim: mesh.geometry.attributes.aDim.array, n: inside, names: kinds.map(k => k.name), half: halfSide, here: halfSide } : null };
  live(api, { count: () => far ? far.length : 0, nearest: () => nearest, guests: () => guests, gone: () => hidden.length, ready: () => !mesh || baked >= kinds.length });   // (read afresh, and not kept by the shape: steps.js)
  return api;
}

/** The ground of the parks and woods beyond the square: the apron there is one plain tone, and trees on it stood on bare earth. */
function greenCarpet(plan, preset, half, ground, U) {
  const n = plan.n, px = new Uint8Array(n * n * 4); let any = false;
  for (let i = 0; i < n * n; i++) { const v = plan.coarse[i]; if (v >= 1 && v <= 3) { px[i * 4] = 255; px[i * 4 + 1] = v === 2 ? 255 : 0; any = true; } else if (v === 255) px[i * 4 + 2] = 255; px[i * 4 + 3] = 255; }
  if (!any) return null;
  const map = new THREE.DataTexture(px, n, n); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const ways = new THREE.DataTexture(plan.fine.map(v => v ? 255 : 0), plan.fineN, plan.fineN, THREE.RedFormat); ways.magFilter = ways.minFilter = THREE.LinearFilter; ways.unpackAlignment = 1; ways.needsUpdate = true;   // roads, paths and buildings: the ground beneath shows there
  const step = 48, m = Math.ceil(2 * plan.extent / step), pos = [], idx = [], at = new Map(), green = (x, z) => { for (let dz = -step; dz <= step; dz += 12) for (let dx = -step; dx <= step; dx += 12) { const v = plan.kind(x + dx, z + dz); if (v) return true; } return false; };
  const vertex = (i, j) => { const key = j * (m + 1) + i; if (!at.has(key)) { let x = -plan.extent + i * step, z = -plan.extent + j * step;
      if (Math.abs(x) < half && Math.abs(z) < half) { if (half - Math.abs(x) < half - Math.abs(z)) x = Math.sign(x) * half; else z = Math.sign(z) * half; }   // (the inner rim lies on the square's own edge)
      at.set(key, pos.length / 3); pos.push(x, ground(x, z) + 0.16, z); } return at.get(key); };
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = -plan.extent + (i + 0.5) * step, z = -plan.extent + (j + 0.5) * step; if ((Math.abs(x) < half - step / 2 && Math.abs(z) < half - step / 2) || !green(x, z)) continue;
    const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
  if (!idx.length) { map.dispose(); return null; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const G = preset.ground || {}, material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, transparent: true, depthWrite: false, map, alphaMap: ways });   // (as the square's own ground is: lit by the sky's picture too, or the two part ways at dusk)
  material.onBeforeCompile = shader => { Object.assign(shader.uniforms, { uLodEye: U.eye, uLodReach: U.reach, uGrass: { value: new THREE.Color(G.grass || '#6f9a4f') }, uWood: { value: new THREE.Color(G.wood || G.grass || '#5d7f47') }, uSpan: { value: plan.extent } });
    shader.vertexShader = 'varying vec3 vLand;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLand = position;');
    shader.fragmentShader = 'uniform vec3 uLodEye; uniform vec4 uLodReach; uniform vec3 uGrass; uniform vec3 uWood; uniform float uSpan; varying vec3 vLand;\n' + shader.fragmentShader.replace('#include <alphamap_fragment>', '').replace('#include <map_fragment>', `
      vec2 landAt = (vLand.xz + uSpan) / (2.0 * uSpan); vec4 land = texture2D(map, landAt);
      float mow = sin(vLand.x * 0.021 + sin(vLand.z * 0.013) * 2.0) * sin(vLand.z * 0.017 + 1.3), way = smoothstep(0.3, 0.6, texture2D(alphaMap, landAt).r), wet = smoothstep(0.4, 0.6, land.b);   // broad lighter and darker reaches, so it is not one green
      vec3 lawn = mix(uGrass, uWood, land.g) * (1.0 + 0.1 * mow);   // the square's own green, in its own light: seen from 250 m up the two agree (they did not while the land out there wrote no depth and was finished as sky: world.js)
      diffuseColor.rgb = lawn;   // (water out there is the far sea's own, style/water.js: painted here in one flat tone it lay on the sea as turquoise patches)
      // soft where the park ends and where what is known ends; open over the roads and paths, which the land beneath shows
      float rim = 1.0 - smoothstep(0.84, 0.99, max(abs(vLand.x), abs(vLand.z)) / uSpan);
      diffuseColor.a = (1.0 - wet) * smoothstep(0.15, 0.85, land.r) * (1.0 - way) * rim * (1.0 - smoothstep(uLodReach.z * 0.9, uLodReach.z * 1.15 + 60.0, distance(vLand.xz, uLodEye.xz)));`); };
  const mesh = new THREE.Mesh(g, material); mesh.name = 'Green beyond'; mesh.frustumCulled = false; mesh.renderOrder = -3; mesh.receiveShadow = false;
  return mesh;
}
