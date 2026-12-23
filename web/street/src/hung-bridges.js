// The towers and cables of suspension and cable-stayed bridges. The map brings them (scene.hung) as triangles whose heights are over the bridge's
// deck: here they are stood on the deck as this town has it, and past the edge of the square on the deck as the map has it (see beyond).
import * as THREE from 'three';

export function* buildHung(scene, surface) {
  const hung = scene.hung || []; if (!hung.length) return null;
  const half = scene.size / 2, at = new Map(), inside = [], zero = scene.terrain?.minElevation ?? 0;
  const key = (x, z) => x + '_' + z;
  for (const { v } of hung) for (let k = 0; k < v.length; k += 6) { const x = v[k + 3], z = v[k + 4], id = key(x, z); if (at.has(id)) continue;
    if (Math.abs(x) < half - 2 && Math.abs(z) < half - 2) { const y = surface.groundAt(x, z, 1e4); at.set(id, y); inside.push([x, z, y, v[k + 5]]); } else at.set(id, null); }
  yield 'hung bridges';
  // Beyond the square the deck goes on from the nearest place inside it, rising and falling as on the map. A bridge with no deck in the square, seen from
  // beside it, stands as high over the sea as on the map. (Stood on the ground at the square's edge, as it was, its cables went up and down with the shore.)
  const beyond = (x, z, map) => { let best = null, d = Infinity; for (const p of inside) { const q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < d) { d = q; best = p; } } return best ? best[2] + map - best[3] : map - zero; };
  const group = new THREE.Group(); group.name = 'Hung bridges';
  for (const { color, v, i } of hung) {
    const pos = new Float32Array(i.length * 3);
    for (let k = 0; k < i.length; k++) { const o = i[k] * 6, id = key(v[o + 3], v[o + 4]); let y = at.get(id); if (y === null) at.set(id, (y = beyond(v[o + 3], v[o + 4], v[o + 5]))); pos[3 * k] = v[o]; pos[3 * k + 1] = v[o + 1] + y; pos[3 * k + 2] = v[o + 2]; }
    yield 'hung bridges';
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  return group;
}
