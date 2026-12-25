// Shrubs, hedges and beds. A shrub is a few dozen sprays of leaves standing out of a dark heart, turned outwards and lit as the round thing they make
// together; it is one of three kinds — loose, clipped, in flower — told apart by where it stands, so it is the same one in every square. (Far off they go
// on as pictures of themselves: foliage.js.) A hedge keeps its body (scatter.js) and gets its leaves here, as does a bed: single cards, instanced by
// area, all of them close by and fewer and fewer with distance, so that a level of quality changes nothing that was built.
import * as THREE from 'three';
import { live } from '../steps.js';
import { quality } from './quality.js';
import { rng, hash2, chances } from '../geo.js';
import { shade, toTexture } from '../textures.js';
import { mixHex } from '../lot.js';
import { pointInPolygon } from '../geo.js';
import { leafMark } from '../life.js';
import { wildShrubs } from './wild.js';

/** Sorts a town's shrubs into kinds. Before their shapes are made (buildTrees in scatter.js). */
export function shrubKinds(bySpecies, spec, preset, origin = [0, 0], surface = null, clear = null) {
  const list = bySpecies.shrub || [], base = spec.species.shrub, open = preset.natural && surface ? wildShrubs(surface, spec, clear) : []; if (!preset.natural || !base || !list.length && !open.length) return;
  const season = preset.conditions?.season, snow = preset.conditions?.weather === 'snow', leaves = (...tones) => tones.map(t => snow ? mixHex(t, '#eef2f4', 0.45) : mixHex(t, base.leaves[0], 0.12)), of = chances(origin, 31);
  const kinds = { shrub: { ...base, leaves: season === 'autumn' ? leaves('#6b6a33', '#7d6231', '#55602f') : season === 'winter' ? leaves('#56603a', '#62633f', '#4a5333') : leaves('#5b7434', '#6b803c', '#4b642d') },
    'shrub clipped': { ...base, habit: 'clipped', leaves: leaves('#3f5a2b', '#4a6530', '#365026') },
    'shrub flowering': { ...base, habit: 'flowering', bloom: snow || season === 'winter' ? null : season === 'autumn' ? ['#9a5b4b', '#a8705a'] : ['#c77a9d', '#e6dfe2', '#b65b83'], leaves: season === 'autumn' ? leaves('#7b5430', '#6a5f30', '#84452c') : leaves('#4f6b32', '#5d7a3a', '#435c2b') } };
  const sorted = { shrub: [], 'shrub clipped': [], 'shrub flowering': [] };
  for (const t of list) { const roll = of(t.x, t.z)(); sorted[roll < 0.56 ? 'shrub' : roll < 0.8 ? 'shrub clipped' : 'shrub flowering'].push(t); }
  for (const { tint, solid, ...t } of open) { sorted.shrub.push({ ...t, color: new THREE.Color(...tint) }); (surface.treeList ||= []).push({ x: t.x, z: t.z, height: t.sy, crown: t.sx, kind: 'shrub', solid }); }     // (those of open land, style/wild.js)
  if (!sorted.shrub.length) sorted.shrub.push((sorted['shrub clipped'].length ? sorted['shrub clipped'] : sorted['shrub flowering']).pop());     // (the land beyond the square asks for plain shrubs by name)
  for (const [name, items] of Object.entries(sorted)) { spec.species[name] = { ...kinds[name], shape: 'bush' }; if (items.length) bySpecies[name] = items; else delete bySpecies[name]; }
}

/** The shape of one, a metre tall and wide: what treeGeometry returns, for a mergeColored that is handed in. */
export function shrubShape(spec, merge, puff) {
  const random = rng(spec.habit === 'clipped' ? 77 : spec.habit === 'flowering' ? 133 : 41), clipped = spec.habit === 'clipped', cards = [], centre = new THREE.Vector3(0, 0.44, 0), v = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tone = new THREE.Color();
  const lobes = clipped ? [[0, 0.44, 0, 0.47, 0.45, 0.47]] : [[0, 0.5, 0, 0.36, 0.42, 0.36], [0.24, 0.38, 0.1, 0.27, 0.32, 0.27], [-0.22, 0.4, -0.12, 0.28, 0.33, 0.27], [0.03, 0.34, 0.27, 0.27, 0.28, 0.24], [-0.06, 0.36, -0.28, 0.26, 0.3, 0.24], [0.12, 0.68, -0.08, 0.2, 0.24, 0.2], [-0.2, 0.62, 0.14, 0.16, 0.24, 0.16], [0.3, 0.52, -0.2, 0.16, 0.22, 0.17]];
  const card = (at, out, size, hex, lift = 0) => {                                       // one spray: lies in the skin of the bush, tipped outwards, lit as the skin is
    a.crossVectors(out, Math.abs(out.y) > 0.92 ? n.set(1, 0, 0) : up).normalize(); b.crossVectors(a, out).normalize(); const turn = clipped ? random() * 6.28 : (random() - 0.5) * 1.7, c = Math.cos(turn), s = Math.sin(turn), x = a.clone().multiplyScalar(c).addScaledVector(b, s), y = b.clone().multiplyScalar(c).addScaledVector(a, -s).addScaledVector(out, lift).normalize();
    const p = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([i, j]) => at.clone().addScaledVector(x, i * size / 2).addScaledVector(y, j * size / 2)), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 2, 1, 2, 3, 1].flatMap(i => p[i].toArray()), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1], 2));
    const skin = at.clone().sub(centre).normalize().multiplyScalar(1.4).add(out).add(new THREE.Vector3(0, 0.35, 0)).normalize(); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 6 }, () => skin.toArray()).flat(), 3)); cards.push({ geometry: g, color: hex, smooth: true }); };
  const total = clipped ? 190 : 170;
  for (let k = 0; k < total; k++) { const [x, y, z, rx, ry, rz] = lobes[clipped ? 0 : Math.floor(random() ** 1.25 * lobes.length)], u = 1 - (k + 0.5) / total * 1.72, t = k * 2.39996 + random() * 0.4, r = Math.sqrt(Math.max(0, 1 - u * u));
    v.set(Math.cos(t) * r, u, Math.sin(t) * r); if (clipped) { const m = Math.pow(Math.abs(v.x) ** 3 + Math.abs(v.y) ** 3 + Math.abs(v.z) ** 3, 1 / 3); v.multiplyScalar(0.55 + 0.45 / m); }    // (a clipped bush is squarer than a ball)
    const deep = clipped ? 0.95 + random() * 0.07 : 0.72 + random() * 0.42, at = new THREE.Vector3(x + v.x * rx * deep, Math.max(0.05, y + v.y * ry * deep), z + v.z * rz * deep), out = v.clone().normalize(); if (!clipped) out.set(out.x + (random() - 0.5) * 0.7, out.y + random() * 0.6 - 0.1, out.z + (random() - 0.5) * 0.7).normalize();
    // the lower and the deeper, the darker: light comes in from above and from outside
    const far = Math.min(1, at.distanceTo(centre) / 0.5), light = (0.45 + 0.55 * Math.min(1, at.y / 0.62)) * (0.4 + 0.6 * far) * (0.8 + 0.4 * random()); tone.set(spec.leaves[k % spec.leaves.length]).multiplyScalar(light * 2.1);
    card(at, out, clipped ? 0.17 + random() * 0.09 : 0.23 + random() * 0.17, '#' + tone.getHexString(), clipped ? 0.1 : 0.35); }
  if (spec.bloom) for (let k = 0; k < 84; k++) { const [x, y, z, rx, ry, rz] = lobes[k % lobes.length], u = 0.98 - random() * 1.15, t = random() * 6.283, r = Math.sqrt(Math.max(0, 1 - u * u)), at = new THREE.Vector3(x + Math.cos(t) * r * rx * 1.05, y + u * ry * 1.05, z + Math.sin(t) * r * rz * 1.05); card(at, new THREE.Vector3(Math.cos(t) * r, u + 0.2, Math.sin(t) * r).normalize(), 0.085 + random() * 0.05, spec.bloom[k % spec.bloom.length], 0.1); }
  const dark = shade(spec.leaves[0], -0.62), heart = lobes.map(([x, y, z, rx, ry, rz], i) => { const q = clipped ? 0.86 : 0.64; return { geometry: puff(i + 3, 9, 6), gradient: [shade(dark, -0.3), dark], matrix: new THREE.Matrix4().makeScale(rx * q, ry * q, rz * q).setPosition(x, y, z), smooth: true }; });
  const stems = Array.from({ length: 5 }, (_, k) => { const t = k * 1.257 + random(), foot = new THREE.Vector3(Math.cos(t) * 0.05, -0.05, Math.sin(t) * 0.05), tip = new THREE.Vector3(Math.cos(t) * 0.24, 0.42 + random() * 0.15, Math.sin(t) * 0.24), way = tip.clone().sub(foot), l = way.length();
    return { geometry: new THREE.CylinderGeometry(0.008, 0.016, l, 5), color: shade(spec.trunk, -0.25), matrix: new THREE.Matrix4().compose(foot.clone().add(tip).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, way.normalize()), new THREE.Vector3(1, 1, 1)), smooth: true }; });
  return { core: merge([...heart, ...stems]), trunk: null, fringe: merge(cards) };
}

/** Sprays for hedges and beds: two of small leaves above, two heads of flowers below. */
let sprays = null;
function sprayPicture() {
  if (sprays) return sprays; const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 2; const ctx = c.getContext('2d'), random = rng(17);
  const leafy = (cx, cy, count, long, wide) => { ctx.save(); ctx.beginPath(); ctx.rect(cx - S / 2 + 3, cy - S / 2 + 3, S - 6, S - 6); ctx.clip();
    for (let i = 0; i < count; i++) { const f = i / count, a = random() * 6.283, d = Math.sqrt(random()) * S * 0.41, r = long * (0.75 + random() * 0.5), v = Math.round(92 + f * 105 + random() * 50), g = ctx.createLinearGradient(0, -r * wide, 0, r * wide); for (const [q, m] of [[0, 1], [0.47, 0.92], [0.53, 0.74], [1, 0.86]]) { const t = Math.round(v * m); g.addColorStop(q, `rgb(${t},${t},${t})`); }
      ctx.save(); ctx.translate(cx + Math.cos(a) * d, cy + Math.sin(a) * d); ctx.rotate(a + (random() - 0.5) * 2.4); ctx.fillStyle = 'rgba(20,20,20,0.35)'; ctx.beginPath(); ctx.ellipse(2, 4, r, r * wide, 0, 0, 6.3); ctx.fill(); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r * 0.4, -r * wide * 1.5, r * 0.5, -r * wide * 1.2, r, 0); ctx.bezierCurveTo(r * 0.5, r * wide * 1.2, -r * 0.4, r * wide * 1.5, -r, 0); ctx.fill(); ctx.restore(); } ctx.restore(); };
  const flowery = (cx, cy, heads, size, petals) => { for (let i = 0; i < heads; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.4) / heads) * S * 0.38, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d; for (let k = 0; k < petals; k++) { const t = k / petals * 6.283 + i, v = Math.round(200 + random() * 55); ctx.save(); ctx.translate(x, y); ctx.rotate(t); ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.beginPath(); ctx.ellipse(size * 0.55, 0, size * 0.58, size * 0.36, 0, 0, 6.3); ctx.fill(); ctx.strokeStyle = 'rgba(60,60,60,0.28)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); } ctx.fillStyle = 'rgb(120,112,70)'; ctx.beginPath(); ctx.arc(x, y, size * 0.2, 0, 6.3); ctx.fill(); } };
  leafy(S / 2, S / 2, 190, 19, 0.46); leafy(S * 1.5, S / 2, 130, 27, 0.36); flowery(S / 2, S * 1.5, 13, 25, 5); flowery(S * 1.5, S * 1.5, 26, 16, 6);
  sprays = toTexture(c, { repeat: false }); sprays.userData.painted = true; return sprays;
}

const CELL = 32;
/** Gathers cards — hedge(), bed() — and makes one instanced mesh for each patch of land that has any. */
export function leafCloud(preset) {
  const cells = new Map(), meshes = [], snow = preset.conditions?.weather === 'snow', season = preset.conditions?.season, tone = new THREE.Color(), few = quality.lite ? 0.3 : 1;
  const put = (x, y, z, nx, ny, nz, size, hex, light, cell, roll) => { const id = Math.floor(x / CELL) + ',' + Math.floor(z / CELL); (cells.get(id) || cells.set(id, []).get(id)).push({ x, y, z, nx, ny, nz, size, hex, light, cell, roll }); };
  const greens = (season === 'autumn' ? ['#55602f', '#66662f', '#4b572b'] : season === 'winter' ? ['#4c5735', '#575b39', '#424d2e'] : ['#4a6530', '#587337', '#3e5829']).map(h => snow ? mixHex(h, '#eef2f4', 0.4) : h);
  /** A stretch of hedge from a to b: h high, t to either side of its middle; (dx, dz) along it. */
  const hedge = (ax, az, bx, bz, ya, yb, ha, hb, t, dx, dz, len, [ox, oz] = [0, 0]) => { const n = Math.max(4, Math.round(len * 110 * few)), random = rng(hash2(ax + ox, az + oz) ^ hash2(bz + oz, bx + ox));
    for (let q = 0; q < n; q++) { const f = (q + random()) / n, r = random(), h = ha + (hb - ha) * f, over = 2 * t / (2 * t + 1.8 * h), top = random() < over, side = random() < 0.5 ? -1 : 1, hy = top ? h + 0.015 : 0.07 + (h - 0.08) * random(), out = top ? (r * 2 - 1) * t * 0.95 : t * (hy > h * 0.8 ? 1 : 1.13) * side, x = ax + (bx - ax) * f - dz * out, z = az + (bz - az) * f + dx * out, jx = (random() - 0.5) * 0.7, jz = (random() - 0.5) * 0.7;
      put(x, ya + (yb - ya) * f + hy, z, (top ? 0 : -dz * side) + jx, (top ? 1 : 0.28) + random() * 0.3, (top ? 0 : dx * side) + jz, (0.19 + random() * 0.15) / Math.sqrt(few), greens[Math.floor(random() * 3)], top ? 1.6 : 0.78 + 0.8 * hy / h, 0, random()); } };
  /** Bedding plants over a piece of ground the map calls a flower bed: leaves below, one colour of flower to a drift. */
  const bed = (rings, surface, origin = [0, 0]) => { const r = rings[0]; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } const step = Math.max(0.3, Math.min(0.6, Math.sqrt((x1 - x0) * (z1 - z0) / 3600))); x0 = Math.max(x0, -surface.half); x1 = Math.min(x1, surface.half); z0 = Math.max(z0, -surface.half); z1 = Math.min(z1, surface.half); if ((x1 - x0) * (z1 - z0) > 6000) return;
    const colours = snow || season === 'winter' ? [] : season === 'autumn' ? ['#b0512c', '#c98f2f', '#7c3f63'] : ['#c8455a', '#e3dcd6', '#d9a02f', '#8a5aa8', '#d77ba0'];
    for (let j = Math.ceil((z0 + origin[1]) / step); j * step - origin[1] < z1; j++) for (let i = Math.ceil((x0 + origin[0]) / step); i * step - origin[0] < x1; i++) { const random = rng(hash2(i, j) + 9), x = (i + random() - 0.5) * step - origin[0], z = (j + random() - 0.5) * step - origin[1]; if (!pointInPolygon(x, z, rings) || surface.classAt(x, z) !== 1) continue;
      const drift = Math.floor((Math.sin(i * 0.19 + Math.sin(j * 0.11) * 2) + Math.sin(j * 0.23)) * 1.3 + 2.6), y = surface.heightAt(x, z); const wide = step / 0.3; for (let k = 0; k < 3; k++) put(x + (random() - 0.5) * step, y + 0.07 + k * 0.05 + random() * 0.08, z + (random() - 0.5) * step, (random() - 0.5) * 1.5, 0.75, (random() - 0.5) * 1.5, (0.26 + random() * 0.12) * wide, greens[k], 0.55 + k * 0.28 + random() * 0.3, 1, random());
      for (let k = 0; k < 2; k++) if (colours.length && random() < 0.72) put(x + (random() - 0.5) * step, y + 0.25 + random() * 0.12, z + (random() - 0.5) * step, (random() - 0.5) * 0.9, 1, (random() - 0.5) * 0.9, (0.1 + random() * 0.07) * wide, colours[drift % colours.length], 0.85 + random() * 0.35, 2 + (drift & 1), random()); } };
  const material = () => { const m = new THREE.MeshStandardMaterial({ map: sprayPicture(), alphaTest: 0.42, roughness: preset.mood.wet ? 0.45 : 0.78, side: THREE.DoubleSide });
    m.onBeforeCompile = shader => { shader.uniforms.uLeafMark = leafMark; shader.vertexShader = 'attribute float aPick;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = (uv + vec2(mod(aPick, 2.0), 1.0 - floor(aPick / 2.0))) * 0.5;');
      shader.fragmentShader = 'uniform float uLeafMark;\n' + shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a = uLeafMark;'); }; m.customProgramCacheKey = () => 'leaf-cloud-1'; return m; };
  function* build(group) {
    if (!cells.size) return; const quad = new THREE.PlaneGeometry(1, 1), m = material(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), N = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(), T = new THREE.Quaternion();
    for (const [id, list] of cells) { yield 'hedge leaves'; list.sort((p, q) => p.roll - q.roll); const g = quad.clone(), pick = new Float32Array(list.length), mesh = new THREE.InstancedMesh(g, m, list.length);           // (in no order, so that leaving out the last ones thins all of it evenly)
      list.forEach((c, i) => { Q.setFromUnitVectors(Z, N.set(c.nx, c.ny, c.nz).normalize()).multiply(T.setFromAxisAngle(Z, c.roll * 6.283)); mesh.setMatrixAt(i, M.compose(P.set(c.x, c.y, c.z), Q, S.setScalar(c.size))); mesh.setColorAt(i, tone.set(c.hex).multiplyScalar(c.light * (0.86 + 0.28 * ((c.roll * 97) % 1)))); pick[i] = c.cell; });
      g.setAttribute('aPick', new THREE.InstancedBufferAttribute(pick, 1)); const [i, j] = id.split(',').map(Number); mesh.computeBoundingSphere(); mesh.name = 'Hedge leaves'; mesh.receiveShadow = true; mesh.castShadow = false; meshes.push({ mesh, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, n: list.length }); group.add(mesh); }
    cells.clear(); group.userData.leaves = update;
  }
  const update = eye => { const reach = Math.min(110, quality.leaves * 0.75), amount = { ultra: 1, high: 0.85, medium: 0.6, low: 0.35 }[quality.level] ?? 1;
    for (const { mesh, x, z, n } of meshes) { const d = Math.max(0, Math.hypot(x - eye.x, z - eye.z) - CELL * 0.7), k = d >= reach ? 0 : Math.min(1, 1.25 - d / reach) * amount; mesh.count = Math.ceil(n * k); mesh.visible = mesh.count > 0; } };
  return live({ hedge, bed, build }, { any: () => cells.size > 0 });
}
