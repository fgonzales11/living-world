// The towers and cables of suspension and cable-stayed bridges. The map brings them (scene.hung) as triangles whose heights are over the bridge's
// deck: here they are stood on the deck as this town has it. What lies past the edge of the square stands as high as the deck does at the edge.
import * as THREE from 'three';

export function* buildHung(scene, surface) {
  const hung = scene.hung || []; if (!hung.length) return null;
  const half = scene.size / 2, at = new Map(), inside = [];
  const key = (x, z) => x + '_' + z;
  for (const { v } of hung) for (let k = 0; k < v.length; k += 5) { const x = v[k + 3], z = v[k + 4], id = key(x, z); if (at.has(id)) continue;
    if (Math.abs(x) < half - 2 && Math.abs(z) < half - 2) { const y = surface.groundAt(x, z, 1e4); at.set(id, y); inside.push([x, z, y]); } else at.set(id, null); }
  yield 'hung bridges';
  // (a bridge seen from beside it has no deck in the square: it is stood on the water or the ground nearest to it)
  const edge = (x, z) => { let best = null, d = Infinity; for (const p of inside) { const q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < d) { d = q; best = p[2]; } }
    if (best !== null) return best; const c = t => Math.max(-half + 2, Math.min(half - 2, t)); return surface.groundAt(c(x), c(z), 1e4); };
  const group = new THREE.Group(); group.name = 'Hung bridges';
  for (const { color, v, i } of hung) {
    const pos = new Float32Array(i.length * 3);
    for (let k = 0; k < i.length; k++) { const o = i[k] * 5, id = key(v[o + 3], v[o + 4]); let y = at.get(id); if (y === null) at.set(id, (y = edge(v[o + 3], v[o + 4]))); pos[3 * k] = v[o]; pos[3 * k + 1] = v[o + 1] + y; pos[3 * k + 2] = v[o + 2]; }
    yield 'hung bridges';
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  return group;
}
