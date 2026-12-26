import { describe, expect, it } from 'vitest';
import { offset, turnFor } from '../web/src/street/minimap.ts';
import { PAST, planCollector, planOf } from '../web/src/street/plan.ts';

describe('the small round map', () => {
  /** Where a point [x, z] from the middle lands on the turned map: x to the right, y down. */
  const seen = (x: number, z: number, turn: number) => [x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn)];
  it('turns so that the way one looks is up', () => {
    for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0], [0.6, -0.8]]) { const [x, y] = seen(dx, dz, turnFor(dx, dz)); expect(x).toBeCloseTo(0); expect(y).toBeCloseTo(-1); }
    const [x, y] = seen(0, -1, turnFor(1, 0)); expect(x).toBeCloseTo(-1); expect(y).toBeCloseTo(0);                   // looking east, north is on the left
  });
  it('lays the next square where it is', () => {
    const [x, z] = offset([40.75, -73.98], [40.751, -73.98])!; expect(x).toBeCloseTo(0); expect(z).toBeGreaterThan(-112); expect(z).toBeLessThan(-110);   // a thousandth of a degree to the north
    expect(offset(undefined, [1, 2])).toBeNull();
  });
  it('goes on past the edge of the square, and no further than it needs', () => {
    const p = planCollector(250); p.road([[0, 0], [2000, 0]], 'primary'); p.road([[0, 5], [90, 5]], 'path', 'sidewalk'); p.road([[0, 9], [90, 9]], 'path');
    p.land([[[-900, -900], [900, -900], [900, 900], [-900, 900]]], 'park'); p.land([[[0, 0], [9, 0], [9, 9]]], 'residential');
    const plan = p.finish(); expect(plan.roads.map((r) => r.slice(1))).toEqual([[0, 9, 90, 9], [0, 0, 250 + PAST, 0]]); expect(plan.green).toHaveLength(1); expect(Math.max(...plan.green[0][0].flat())).toBe(250 + PAST);
  });
  it('makes do with the square itself for a town from a file, without its tunnels', () => {
    const line = (brunnel: string) => ({ points: [[0, 0], [10, 0]], class: 'minor', service: '', brunnel });
    const plan = planOf({ size: 100, roads: [line(''), line('tunnel')], areas: [{ rings: [[[0, 0], [9, 0], [9, 9]]], class: 'pier' }] }); expect(plan.roads).toHaveLength(1); expect(plan.pier).toHaveLength(1); expect(plan.water).toEqual([]);
  });
});
