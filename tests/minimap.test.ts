import { describe, expect, it } from 'vitest';
import { offset, spots, turnFor } from '../web/src/street/minimap.ts';
import { PAST, joined, planCollector, planOf, shorter } from '../web/src/street/plan.ts';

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
  it('shortens a name as English signs do, and leaves others alone', () => expect(['West 44th Street', 'West Street', '7th Avenue', 'Broadway', 'Rue de Rivoli', 'Avenue Victoria'].map(shorter)).toEqual(['W 44th St', 'West St', '7th Ave', 'Broadway', 'Rue de Rivoli', 'Avenue Victoria']));
  it('joins the stretches of a street, whichever way they were drawn', () => {
    const s = (name: string, ...line: [number, number][]) => ({ name, width: 8, line });
    const out = joined([s('A', [0, 0], [10, 0]), s('A', [30, 0], [20, 0]), s('A', [10, 0], [20, 0]), s('B', [30, 0], [40, 0]), s('A', [90, 90], [99, 90])]);
    expect(out.map((o) => `${o.name}${o.line.length}`).sort()).toEqual(['A2', 'A4', 'B2']);
  });
  it('writes a name where the street is long and straight enough for it', () => {
    const on = (...line: [number, number][]) => spots({ name: 'A', width: 8, line }, 50);
    expect(on([0, 0], [30, 0])).toEqual([]); expect(on([0, 0], [55, 0])).toMatchObject([{ x: 27.5, z: 0, dx: 1, dz: 0 }]); expect(on([0, 0], [80, 0]).map((p) => p.x)).toEqual([25, 35, 45, 55]);
    for (const p of on([0, 0], [100, 0], [100, 100])) expect(Math.abs(p.dx) > 0.99 || Math.abs(p.dz) > 0.99).toBe(true);                         // not round the corner
  });
  it('makes do with the square itself for a town from a file, without its tunnels', () => {
    const line = (brunnel: string) => ({ points: [[0, 0], [10, 0]], class: 'minor', service: '', brunnel });
    const plan = planOf({ size: 100, roads: [line(''), line('tunnel')], areas: [{ rings: [[[0, 0], [9, 0], [9, 9]]], class: 'pier' }] }); expect(plan.roads).toHaveLength(1); expect(plan.pier).toHaveLength(1); expect(plan.water).toEqual([]);
  });
});
