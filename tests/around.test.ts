import { describe, expect, it } from 'vitest';
import { buildingsAround, plainer } from '../web/src/street/around.ts';

const rect = (x: number, z: number, w = 20, d = 10): [number, number][][] => [[[x, z], [x + w, z], [x + w, z + d], [x, z + d]]];
const xs = (b: number[]) => b.slice(7).filter((_, i) => i % 2 === 0), zs = (b: number[]) => b.slice(7).filter((_, i) => i % 2 === 1);
describe('the buildings round about a square', () => {
  it('keeps what stands outside it, once, with its height, roof and colours', () => {
    const a = buildingsAround(50, 100); a.tile(-500, -500, 0, 500); a.tile(0, -500, 500, 500);
    a.take(rect(-10, -10), { id: 'in', height: 9 }); a.take(rect(400, 0), { id: 'far', height: 9 });
    a.take(rect(-5, 60, 5), { id: 'cut', height: 12 }); a.take(rect(-5, 60, 25), { id: 'cut', height: 12, num_floors: 4, roof_shape: 'gabled', facade_color: '#102030' });
    const r = a.finish()!; expect(r.tiles).toEqual([[-150, -150, 0, 150], [0, -150, 150, 150]]); expect(r.list).toHaveLength(1);
    expect(r.list[0].slice(0, 6)).toEqual([12, 0, 4, 2, 0x102030, -1]); expect(Math.max(...xs(r.list[0]))).toBe(20);
  });
  it('gives only the part outside of one that lies across the edge', () => {
    const a = buildingsAround(50, 100); a.tile(-500, -500, 500, 500); a.take(rect(40, 0, 30), { id: 'x', height: 9 }); a.take(rect(45, 45, 20, 20), { id: 'corner', height: 9 });
    const list = a.finish()!.list; expect(list.length).toBe(3);
    for (const b of list) expect(xs(b).every((v) => v >= 50) || zs(b).every((v) => v >= 50)).toBe(true);
    const size = (b: number[]) => (Math.max(...xs(b)) - Math.min(...xs(b))) * (Math.max(...zs(b)) - Math.min(...zs(b))); expect(list.reduce((s, b) => s + size(b), 0)).toBeCloseTo(20 * 10 + 20 * 20 - 25, 1);
  });
  it('builds from its parts what has them', () => {
    const a = buildingsAround(50, 100); a.tile(-500, -500, 500, 500); a.take(rect(60, 0), { id: 'w', height: 40, has_parts: true });
    a.take(rect(60, 0, 8), { id: 'p1', building_id: 'w', height: 40 }, true); a.take(rect(68, 0, 12), { id: 'p2', building_id: 'w', height: 12 }, true); a.take(rect(62, 2, 3, 3), { id: 'p3', building_id: 'w', height: 60, min_height: 40 }, true);
    expect(a.finish()!.list.map((b) => [b[0], b[1]]).sort((p, q) => p[0] - q[0])).toEqual([[12, 0], [40, 0], [60, 40]]);
  });
  it('gives no more than asked, and nothing where no tile was read', () => {
    expect(buildingsAround(50).finish()).toBeNull(); const a = buildingsAround(50, 300, 5); a.tile(-500, -500, 500, 500); for (let i = 0; i < 9; i++) a.take(rect(60 + 25 * i, 0), { id: 'b' + i, height: 9 });
    const l = a.finish()!.list; expect(l).toHaveLength(5); expect(Math.min(...xs(l[0]))).toBe(60);
  });
  it('drops the points that say nothing', () => expect(plainer([[0, 0], [5, 0.01], [10, 0], [10, 10], [0, 10], [0, 0]], 0.1)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]));
});
