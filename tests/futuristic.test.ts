import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { dress, hasGarden, route, streets, type Way } from '../web/src/engine/futuristic.ts';
import { Mesh, BMesh, MAT, STYLES, ribbon } from '../web/src/stream/mesh.ts';

const way = (cost: number, ...p: number[]): Way => ({ p: Float32Array.from(p), cost });
const along = (r: number[]) => { let s = 0; for (let i = 2; i < r.length; i += 2) s += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]); return s; };

describe('the futuristic basemap', () => {
  it('reads streets back from a ground tile, without the points a straight line does not need', () => {
    const m = new Mesh(); ribbon(m, Float64Array.from([100, 200, 200, 200, 300, 200, 300, 400]), 12, MAT.avenue, [5, 5, 5, 5]); ribbon(m, Float64Array.from([0, 0, 50, 0]), 3, MAT.service, [5, 5]);
    const w = streets(m.secs('o', 500, 500), 500, -500); expect(w).toHaveLength(1); expect(w[0].cost).toBe(1);
    const p = Array.from(w[0].p, (v) => Math.round(v)); expect(p.slice(0, 2)).toEqual([100, -200]); expect(p.slice(-2)).toEqual([300, -400]); expect(p).toHaveLength(6);
  });
  it('routes along streets that cross without sharing a point, and prefers main ones', () => {
    const r = route([way(1, 0, 0, 1000, 0), way(1, 800, -300, 800, 900)], { x: 0, z: 0 }, { x: 800, z: 900 })!;
    expect(r.slice(0, 2)).toEqual([0, 0]); expect(r.slice(-2)).toEqual([800, 900]); expect(along(r)).toBeCloseTo(1700, 0);
    const main = route([way(2.2, 0, 0, 1000, 0), way(1, 0, 0, 0, 100, 1000, 100, 1000, 0)], { x: 0, z: 0 }, { x: 1000, z: 0 })!; expect(along(main)).toBeCloseTo(1200, 0);
  });
  it('gives up where streets do not meet or the way round is long', () => {
    expect(route([way(1, 0, 0, 400, 0), way(1, 600, 0, 1000, 0)], { x: 0, z: 0 }, { x: 1000, z: 0 })).toBeNull();
    expect(route([way(1, 0, 0, 0, 340, 500, 340, 500, 0)], { x: 0, z: 0 }, { x: 500, z: 0 })).toBeNull();
  });
  it('puts trees on a garden roof and screens outside the walls, the same each time', () => {
    const sty = STYLES.indexOf('modern'); let trees = 0, screens = 0;
    for (let r = 0; r < 256; r++) {
      const b = new BMesh(0, 0), H = 60, c = [[0, 0], [40, 0], [40, 30], [0, 30]], v: number[] = [], i: number[] = [];
      for (const z of [-4, H]) for (const [x, n] of c) v.push(x, n, z); for (let a = 0; a < 4; a++) { const j = (a + 1) % 4; i.push(a, j, 4 + a, j, 4 + j, 4 + a); } i.push(4, 5, 6, 4, 6, 7);
      b.add(v, 0, sty, (r + 0.5) / 255, i, H); const s = b.secs(), tree = new THREE.IcosahedronGeometry(1, 0), out = dress(s, tree), again = dress(s, tree);
      const g = out.find((o) => o.userData.future === 'garden') as THREE.Mesh | undefined, q = out.find((o) => o.userData.future === 'screen') as THREE.Mesh | undefined;
      expect(!!g).toBe(hasGarden((s.a as Uint8Array)[1], H, sty)); expect(again.length).toBe(out.length);
      if (g) { trees++; const t = g.geometry.getAttribute('inst').array; for (let k = 0; k < t.length; k += 4) { expect(t[k] / 16).toBeGreaterThan(0); expect(t[k] / 16).toBeLessThan(40); expect(-t[k + 2] / 16).toBeGreaterThan(0); expect(-t[k + 2] / 16).toBeLessThan(30); } }
      if (q) { screens++; const p = q.geometry.getAttribute('position'); for (let k = 0; k < p.count; k++) { const x = p.getX(k), n = -p.getZ(k); expect(x < 0 || x > 40 || n < 0 || n > 30).toBe(true); expect(p.getY(k)).toBeLessThan(H); } }
    }
    expect(trees).toBeGreaterThan(60); expect(screens).toBeGreaterThan(20);
  });
});
