import { describe, expect, it } from 'vitest';
import { settle, type Survey } from '../web/src/street/terrain.ts';

/** A survey of 41 by 41 points, 10 m apart: a town rising to the north at 1 in 20 from `shore`, and over the southern part what `bed` says. */
const survey = (shore: number, bed: number): Survey => {
  const n = 41, pad = 2, N = n + 2 * pad, v = new Float64Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const z = (j - pad) * 10 - 200; v[j * N + i] = z > 100 ? bed : shore + (100 - z) / 20; }
  return { v, n, pad, step: 10, spread: 8, fine: true, afar: null, source: '', link: '' };
};
const water: [number, number][][][] = [[[[-300, 100], [300, 100], [300, 300], [-300, 300]]]];
const cover = { water, roofs: [], bridges: [] };
const relief = (t: any) => Math.max(...t.heights) - Math.min(...t.heights);

describe('the ground under the level of the oceans', () => {
  it('keeps the relief of a town by a sea that lies at -28 m', () => {
    const deep = settle(survey(-27.5, -28), 400, cover), high = settle(survey(2.5, 2), 400, cover);
    expect(relief(high)).toBeGreaterThan(12); expect(relief(deep)).toBeCloseTo(relief(high), 1);
    expect(deep.minElevation).toBeLessThan(-26);
  });
  it('still cuts the bed of the sea off before a town that stands above it', () => {
    const t = settle(survey(1, -60), 400, cover);
    expect(t.minElevation).toBeGreaterThanOrEqual(-12.01); expect(Math.min(...t.water) + t.minElevation).toBeGreaterThanOrEqual(-12.01);
  });
});
