import { describe, expect, it } from 'vitest';
import { outsideMask } from '../web/src/street/outside.ts';

const ring = (x0: number, z0: number, x1: number, z1: number): [number, number][][] => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]];
describe('the water round about a square', () => {
  it('says of each cell whether it is water, and how much of it is', () => {
    const o = outsideMask(50, 50, [ring(-100, 4, 100, 100)], [])!, at = (s: string, c: number, r: number) => s[r * o.n + c];
    expect(o.n).toBe(20); expect(o.shore).toHaveLength(400); expect(at(o.rows, 5, 9) + at(o.rows, 5, 10) + at(o.rows, 5, 11)).toBe('011');
    expect(at(o.shore!, 5, 9)).toBe('0'); expect(at(o.shore!, 5, 11)).toBe('9'); expect(Number(at(o.shore!, 5, 10))).toBeGreaterThan(3); expect(Number(at(o.shore!, 5, 10))).toBeLessThan(8);
  });
  it('leaves out what is built in the water, and is nothing where there is none', () => {
    const o = outsideMask(50, 50, [ring(-100, 0, 100, 100)], [ring(0, 20, 20, 40)])!; expect(o.shore![13 * o.n + 11]).toBe('0'); expect(o.shore![13 * o.n + 5]).toBe('9'); expect(outsideMask(50, 50, [], [])).toBeNull();
  });
});
