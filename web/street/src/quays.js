// The edge of built-up land and of piers at the water. The height grid has a point every two metres, so a quay used to run down into the water as a row of
// sloping teeth. In the squares of the grid that a built-up shore runs through (surface.terrain.split) the ground is cut along the shoreline itself: land up to it, the bed
// beyond it, and between them a wall. shoreCut gives the pieces (ground.js lays the top and the bed), buildQuays the walls, the coping and the piles.
import * as THREE from 'three';
import { Batch } from './mesh.js';
import { C, isRoad } from './surface.js';
import { castConcreteTexture } from './textures.js';

const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]];
/** cell(i): { faces: triangles of [x, y, z] with their normal up, edges: [ax, az, ya, bx, bz, yb, nx, nz] along the shoreline, n pointing at the water, skirts: the same where the cut ground meets ground that is not }. */
export function shoreCut(surface) {
  if (surface.shoreCells) return surface.shoreCells;
  const { n, step, heights, land, bed, split } = surface.terrain, half = surface.half, wet = surface.wet, lim = half - 0.01, made = new Map(), M = 2, q = step / M;
  const damp = (x, z) => { let s = 0; for (const dx of [-0.25, 0.25]) for (const dz of [-0.25, 0.25]) s += wet.at(Math.max(-lim, Math.min(lim, x + dx)), Math.max(-lim, Math.min(lim, z + dz))) ? 1 : 0; return s / 4; };
  const cell = i => { if (made.has(i)) return made.get(i); const c = i % n, r = (i - c) / n, x0 = c * step - half, z0 = r * step - half, faces = [], edges = [], skirts = [];
    const y = (f, x, z) => { const a = (x - x0) / step, b = (z - z0) / step, tl = f[i], tr = f[i + 1], bl = f[i + n], br = f[i + n + 1]; return a + b <= 1 ? tl + (tr - tl) * a + (bl - tl) * b : br + (bl - br) * (1 - a) + (tr - br) * (1 - b); };
    const V = []; for (let b = 0; b <= M; b++) for (let a = 0; a <= M; a++) { const x = x0 + a * q, z = z0 + b * q; V.push([x, z, damp(x, z)]); }
    const put = (f, list) => { for (let k = 1; k + 1 < list.length; k++) faces.push([list[0], list[k], list[k + 1]].map(p => [p[0], y(f, p[0], p[1]), p[1]])); };
    const across = (p, o) => { const t = (0.5 - p[2]) / (o[2] - p[2]); return [p[0] + (o[0] - p[0]) * t, p[1] + (o[1] - p[1]) * t, 0.5]; };
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) { const k = b * (M + 1) + a; for (const t of [[k, k + M + 1, k + 1], [k + 1, k + M + 1, k + M + 2]]) { const P = t.map(j => V[j]), dry = P.filter(p => p[2] < 0.5).length; if (dry === 3) { put(land, P); continue; } if (!dry) { put(bed, P); continue; }
      // (turned so that the odd corner comes first, the order round the triangle kept)
      const odd = P.findIndex(p => (p[2] < 0.5) === (dry === 1)), A = P[odd], B = P[(odd + 1) % 3], D = P[(odd + 2) % 3], u = across(A, B), v = across(A, D); put(dry === 1 ? land : bed, [A, u, v]); put(dry === 1 ? bed : land, [u, B, D, v]);
      const L = Math.hypot(v[0] - u[0], v[1] - u[1]); if (L < 0.01) continue; let nx = (v[1] - u[1]) / L, nz = -(v[0] - u[0]) / L; if (((A[0] - u[0]) * nx + (A[1] - u[1]) * nz > 0) === (dry === 1)) { nx = -nx; nz = -nz; } edges.push([u[0], u[1], y(land, u[0], u[1]), v[0], v[1], y(land, v[0], v[1]), nx, nz]); } }
    for (const [ok, j, at, nx, nz] of [[r > 0, i - n, k => k, 0, -1], [r < n - 2, i + n, k => M * (M + 1) + k, 0, 1], [c > 0, i - 1, k => k * (M + 1), -1, 0], [c < n - 2, i + 1, k => k * (M + 1) + M, 1, 0]]) { if (!ok || split[j]) continue; for (let k = 0; k < M; k++) { let p = V[at(k)], o = V[at(k + 1)]; if (p[2] >= 0.5 && o[2] >= 0.5) continue; if (p[2] >= 0.5) p = across(p, o); else if (o[2] >= 0.5) o = across(o, p);
      const ya = y(land, p[0], p[1]), yb = y(land, o[0], o[1]), ha = y(heights, p[0], p[1]), hb = y(heights, o[0], o[1]); if (Math.max(Math.abs(ya - ha), Math.abs(yb - hb)) > 0.03) skirts.push([p[0], p[1], ya, o[0], o[1], yb, nx, nz, ha, hb]); } }
    const out = { faces, edges, skirts }; made.set(i, out); return out; };
  return surface.shoreCells = { cell, split };
}

export function* buildQuays(scene, preset, surface) {
  const T = surface.terrain; if (!T.split?.some?.(v => v)) return null; const shore = shoreCut(surface), batch = new Batch(), sea = (scene.water || []).some(w => w.kind === 'ocean'), stone = 'stone', cap = 'c|#c4c0b4', beam = 'c|#85775f', plank = 'c|#a08f76', dark = 'c|#1d2325';
  const keeps = (scene.pois || []).filter(q => q.class === 'castle'), at = (x, z) => surface.classAt(x, z); let made = 0;
  const quad = (key, a, b, c, d, nx, ny, nz) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], dot = (u[1] * v[2] - u[2] * v[1]) * nx + (u[2] * v[0] - u[0] * v[2]) * ny + (u[0] * v[1] - u[1] * v[0]) * nz, L = Math.hypot(...u), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), s = (a[0] + a[2]) / 2.4; if (dot >= 0) batch.quad(key, a, b, c, d, [s, 0, s + L / 2.4, h / 2.4]); else batch.quad(key, b, a, d, c, [s, 0, s + L / 2.4, h / 2.4]); };
  for (let i = 0; i < T.split.length; i++) { if (!T.split[i]) continue; if (++made % 60 === 0) yield 'quay'; const { edges, skirts } = shore.cell(i), bed = Math.min(T.heights[i], T.heights[i + 1], T.heights[i + T.n], T.heights[i + T.n + 1]) - 0.6;
    for (const [ax, az, ya, bx, bz, yb, nx, nz, ha, hb] of skirts) quad(stone, [ax, Math.min(ya, ha), az], [bx, Math.min(yb, hb), bz], [bx, Math.max(yb, hb), bz], [ax, Math.max(ya, ha), az], ya >= ha ? nx : -nx, 0, ya >= ha ? nz : -nz);
    for (const [ax, az, ya, bx, bz, yb, nx, nz] of edges) { const mx = (ax + bx) / 2, mz = (az + bz) / 2, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, A = (o, y, e = 0) => [ax + nx * o - ux * e, y, az + nz * o - uz * e], B = (o, y, e = 0) => [bx + nx * o + ux * e, y, bz + nz * o + uz * e];
      const inland = at(mx - nx * 0.8, mz - nz * 0.8), pier = surface.pierAt?.(mx - nx * 0.4, mz - nz * 0.4) || 0; if (inland === C.BUILDING) { quad(stone, A(0, bed), B(0, bed), B(0, yb), A(0, ya), nx, 0, nz); continue; }
      if (pier) { // a deck on piles: the edge beam, the dark beneath it, a pile here and there and a low rail of timber along the edge
        const thick = pier === 2 ? 0.3 : 0.45; quad(beam, A(0.02, ya - thick), B(0.02, yb - thick), B(0.02, yb), A(0.02, ya), nx, 0, nz); quad(dark, A(-0.45, bed, 0.12), B(-0.45, bed, 0.12), B(-0.02, yb - thick + 0.05, 0.12), A(-0.02, ya - thick + 0.05, 0.12), nx, 0, nz);
        if (surface.deck.at(mx, mz)) continue; quad(plank, A(0.02, ya + 0.14, 0.03), B(0.02, yb + 0.14, 0.03), B(-0.2, yb + 0.14, 0.03), A(-0.2, ya + 0.14, 0.03), 0, 1, 0); quad(beam, A(0.02, ya, 0.03), B(0.02, yb, 0.03), B(0.02, yb + 0.14, 0.03), A(0.02, ya + 0.14, 0.03), nx, 0, nz); quad(beam, A(-0.2, ya - 0.02), B(-0.2, yb - 0.02), B(-0.2, yb + 0.14), A(-0.2, ya + 0.14), -nx, 0, -nz);
        if (pier !== 2 && L > 0.6 && (Math.floor(mx / 2) + Math.floor(mz / 2)) % 2 === 0) batch.prism(beam, mx - nx * 0.12, bed, Math.min(ya, yb) - 0.3, mz - nz * 0.12, 0.17, 7); continue; }
      // (on squares and vacant ground buildShore in scatter.js puts its own revetment here)
      const far = at(mx - nx * 2.8, mz - nz * 2.8), revetted = !isRoad(inland) && inland !== C.WATER && !surface.deck.at(mx - nx * 0.9, mz - nz * 0.9) && (far === C.LOT || far === C.PLAZA || isRoad(far)) && !keeps.some(k => Math.hypot(k.x - mx, k.z - mz) <= 450);
      quad(stone, A(-0.04, bed, 0.03), B(-0.04, bed, 0.03), B(-0.04, yb, 0.03), A(-0.04, ya, 0.03), nx, 0, nz); if (revetted || surface.deck.at(mx, mz) || surface.deck.at(mx + nx, mz + nz)) continue;
      quad(cap, A(0.05, ya + 0.09, 0.04), B(0.05, yb + 0.09, 0.04), B(-0.42, yb + 0.09, 0.04), A(-0.42, ya + 0.09, 0.04), 0, 1, 0); quad(cap, A(0.05, ya - 0.22, 0.04), B(0.05, yb - 0.22, 0.04), B(0.05, yb + 0.09, 0.04), A(0.05, ya + 0.09, 0.04), nx, 0, nz); quad(cap, A(-0.42, ya - 0.04), B(-0.42, yb - 0.04), B(-0.42, yb + 0.09), A(-0.42, ya + 0.09), -nx, 0, -nz); } }
  yield 'quays'; const group = new THREE.Group(); group.name = 'Quays'; for (const m of batch.meshes(key => new THREE.MeshStandardMaterial(key === stone ? { map: castConcreteTexture(), color: '#b3aea2', roughness: 0.95 } : { color: key.slice(2), roughness: 0.92 }))) { m.receiveShadow = true; group.add(m); }
  return group;
}
