import * as THREE from 'three';
import { windowWalls } from './district.js';
import { ringArea, orientedBox, pointInPolygon, tuck, ownHair } from '../geo.js';
// The town round about, from the map (web/src/street/around.ts): each building's own outline at its own height, drawn plainly, one mesh for every 220 m of town.
const CELL = 220;
/** What is to be drawn, with a test for where the map was read; null when nothing came. */
export function aroundPlan(data, most = Infinity) {
  if (!Array.isArray(data?.list) || !Array.isArray(data.tiles) || !data.list.length) return null;
  const list = data.list.slice(0, most).filter(b => Array.isArray(b) && b.length >= 13 && b.length % 2 === 1 && b.every(Number.isFinite));
  return { list, covers: (x, z) => data.tiles.some(([a, b, c, d]) => x >= a && x < c && z >= b && z < d) };
}
/** The colours of the walls of the square itself, so that what stands round it is of the same town: [hex, …], each as often as it is used. */
export function wallColours(group) {
  const out = []; group.traverse(o => { const m = o.isMesh && /^f\|[^|]*\|(#[0-9a-f]{6})/.exec(o.material.name || ''); if (m && out.filter(c => c === m[1]).length < 3) out.push(m[1]); }); return out;
}
class Mesher {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.block = []; this.metric = []; this.idx = []; }
  vertex(x, y, z, n, c, u, v, seed, roof, bays, floors) { this.pos.push(x, y, z); this.nor.push(n[0], n[1], n[2]); this.col.push(c.r, c.g, c.b); this.block.push(u, v, seed, roof); this.metric.push(bays, floors); return this.pos.length / 3 - 1; }
  wall(a, b, y0, y1, foot, c, seed, floors, wide) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.05) return; const n = [dz / l, 0, -dx / l], bays = l < 1.6 ? 0 : Math.max(1, Math.round(l / wide)), v0 = (y0 - foot) / (y1 - foot);
    const p = [this.vertex(a[0], y0, a[1], n, c, 0, v0, seed, bays ? 0 : 1, bays, floors), this.vertex(b[0], y0, b[1], n, c, 1, v0, seed, bays ? 0 : 1, bays, floors), this.vertex(b[0], y1, b[1], n, c, 1, 1, seed, bays ? 0 : 1, bays, floors), this.vertex(a[0], y1, a[1], n, c, 0, 1, seed, bays ? 0 : 1, bays, floors)];
    this.idx.push(p[0], p[2], p[1], p[0], p[3], p[2]);
  }
  /** A convex face, turned so that its front is where its normal points (the material is seen from both sides, and lights each by the way it is turned). */
  face(points, n, c) {
    const [a, b, d] = points, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], front = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] > 0;
    const p = points.map(q => this.vertex(q[0], q[1], q[2], n, c, 0, 1, 0, 1, 1, 1)); for (let i = 2; i < p.length; i++) this.idx.push(p[0], front ? p[i - 1] : p[i], front ? p[i] : p[i - 1]);
  }
  flat(ring, y, c) { const at = this.pos.length / 3; for (const [x, z] of ring) this.vertex(x, y, z, [0, 1, 0], c, 0, 1, 0, 1, 1, 1); for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const [a, b, d] = [ring[i], ring[j], ring[k]], up = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) > 0; this.idx.push(at + i, at + (up ? j : k), at + (up ? k : j)); } }
  box(x, z, ux, uz, w, d, y0, y1, c) { const r = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + ux * w * i - uz * d * j, z + uz * w * i + ux * d * j]); r.forEach((p, i) => { const q = r[(i + 1) % 4], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; this.face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [(q[1] - p[1]) / l, 0, -(q[0] - p[0]) / l], c); }); this.face(r.map(p => [p[0], y1, p[1]]).reverse(), [0, 1, 0], c); }
  mesh(material) {
    const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(a, n)); f('position', new Float32Array(this.pos), 3); f('normal', new Float32Array(this.nor), 3); f('color', new Float32Array(this.col), 3); f('aBlock', new Float32Array(this.block), 4); f('aMetric', new Float32Array(this.metric), 2);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return new THREE.Mesh(g, material);
  }
}
/**
 * o: { half, night, groundAt(x, z), walls: [hex], roofs: [hex], pitched: share of small houses with a pitched roof, haze: Color, storeys(x, z): how built up the near edge is 0..1 }
 */
export function* townAround(plan, o) {
  const group = new THREE.Group(), cells = new Map(), c = new THREE.Color(), rc = new THREE.Color(), c2 = new THREE.Color(), plant = new THREE.Color('#9b9d99'), TALL = ['#aab4bb', '#c4c5c1', '#8f9ca6', '#b9b2a6', '#9aa19f', '#ccd0d0'], ease = t => t * t * (3 - 2 * t); group.name = 'Town round about'; let n = 0;
  const material = windowWalls(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), o.night, '\n      block=aBlock; metric=aMetric;\n'), patch = material.onBeforeCompile;
  material.onBeforeCompile = s => { patch(s); s.vertexShader = 'attribute vec4 aBlock; attribute vec2 aMetric;\n' + s.vertexShader; };
  for (const b of plan.list) {
    const [h0, foot, floors0, roof, wall, top, seed] = b, own = ownHair(n), raw = []; for (let i = 7; i < b.length; i += 2) raw.push([b[i], b[i + 1]]);
    const ring = tuck([raw], own)[0];
    let cx = 0, cz = 0, low = Infinity, high = -Infinity, sunk = 0, spots = 0; for (const p of ring) { cx += p[0] / ring.length; cz += p[1] / ring.length; }
    // (its walls go down to the lowest ground along them, not only at the corners: between two of them there may be a bank or the edge of a canal; and further down on a slope and far off, where the ground is drawn in large pieces)
    for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], k = Math.min(12, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 5)) || 1; for (let j = 0; j < k; j++) { const x = p[0] + (q[0] - p[0]) * j / k, z = p[1] + (q[1] - p[1]) * j / k, g = o.groundAt(x, z); low = Math.min(low, g); high = Math.max(high, g); spots++; if (o.wet?.(x, z)) sunk++; } }
    const area = Math.abs(ringArea(ring)), d = Math.max(0, Math.max(Math.abs(cx), Math.abs(cz)) - o.half), r = k => ((seed * (k * 2 + 1) * 40503) >>> 5 & 1023) / 1023;
    const h = h0 || 3.2 * (floors0 || (area < 45 ? 1 : 1 + Math.floor(r(1) * 1.5 + o.storeys(cx, cz) * 3 + Math.min(2, area / 420)))) + 0.5, y = Math.max(o.groundAt(cx, cz), foot ? -Infinity : high + 2.2 - h), y1 = y + h - own, floors = Math.max(1, floors0 || Math.round(h / (h > 40 ? 3.7 : 3.2)));
    const id = Math.floor(cx / CELL) + ',' + Math.floor(cz / CELL); let m = cells.get(id); if (!m) cells.set(id, m = Object.assign(new Mesher(), { near: Infinity })); m.near = Math.min(m.near, d);
    const pale = ease(Math.min(1, d / 640)) * 0.42, tone = o.walls.length ? o.walls[Math.floor(r(2) * o.walls.length) % o.walls.length] : '#cfc7b4';
    c.set(wall >= 0 ? wall : h > 32 ? TALL[Math.floor(r(2) * 6) % 6] : tone).offsetHSL(0, 0, (r(3) - 0.5) * 0.07).lerp(o.haze, pale); rc.set(top >= 0 ? top : o.roofs[Math.floor(r(4) * o.roofs.length) % o.roofs.length]).lerp(o.haze, pale);
    const box = orientedBox(ring), full = area / (box.long * box.short), gable = h < 15 && full > 0.86 && box.short > 3 && box.short < 17 && (roof === 2 || (!roof && area < 260 && r(5) < o.pitched)), y0 = foot ? y + foot : low - 0.8 - (high - low) * 0.5 - d * 0.003, seen = 0.02 + r(6) * 0.96, wide = h > 40 ? 1.7 : 2.3 + r(7) * 1.2;
    if (!foot && sunk > spots * 0.6) m.box(box.cx, box.cz, box.ux, box.uz, box.long / 2 + 1.6, box.short / 2 + 1.6, y - 2.4, y + 0.25, c2.set('#8f8b80').lerp(o.haze, pale));    // one that the map has in the water stands on a quay of its own
    if (gable) {   // eaves at three quarters of the height, and a ridge along the longer side
      const [ux, uz] = [box.ux, box.uz], rise = Math.min(h * 0.4, box.short * 0.36), e = y1 - rise, w = box.long / 2, s = box.short / 2, at = (i, j) => [box.cx + ux * w * i - uz * s * j, box.cz + uz * w * i + ux * s * j], R = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], k = Math.hypot(rise, s), out = 1 + 0.35 / s, P = (i, j, yy) => { const q = at(i * (1 + 0.3 / w), j); return [q[0], yy, q[1]]; };
      if (ringArea(R) < 0) R.reverse(); R.forEach((p, i) => m.wall(p, R[(i + 1) % 4], y0, e, y, c, seen, Math.max(1, Math.round((e - y) / 3.1)), wide));
      for (const j of [-1, 1]) m.face([P(-1, j * out, e - rise * (out - 1)), P(1, j * out, e - rise * (out - 1)), P(1, 0, y1), P(-1, 0, y1)], [-uz * j * rise / k, s / k, ux * j * rise / k], rc);
      for (const i of [-1, 1]) { const a = at(i, -1), q = at(i, 1), t = at(i, 0); m.face([[a[0], e, a[1]], [q[0], e, q[1]], [t[0], y1, t[1]]], [ux * i, 0, uz * i], c); }
    } else {
      for (let i = 0; i < ring.length; i++) m.wall(ring[i], ring[(i + 1) % ring.length], y0, y1, y, c, seen, floors, wide);
      const lip = area > 70 && d < 320 ? 0.55 : 0; m.flat(ring, y1 - lip, rc); if (foot > 3) m.flat(ring, y0, c);          // the wall stands up round a flat roof as a parapet
      if (area > 170 && d < 420 && !foot && pointInPolygon(cx, cz, [ring])) { const s = Math.min(3.4, box.short * 0.16); m.box(cx + (r(8) - 0.5) * box.short * 0.25, cz + (r(9) - 0.5) * box.short * 0.25, box.ux, box.uz, s * (1.1 + r(8) * 0.9), s, y1 - lip, y1 + 1.9 + r(9) * 1.5, rc.clone().lerp(plant, 0.6)); }
    }
    if (++n % 60 === 0) yield 'round about';
  }
  for (const m of cells.values()) { const mesh = m.mesh(material); mesh.name = 'Town round about'; mesh.castShadow = mesh.receiveShadow = !!o.shadows && m.near < 110; group.add(mesh); yield 'round about'; }
  group.userData.count = n; return group;
}
