import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { TRAFFIC, makeTraffic } from '../web/street/src/traffic.js';
// @ts-expect-error plain JavaScript
import { buildRoadGraph } from '../web/street/src/road-graph.js';
// @ts-expect-error plain JavaScript
import { townFlow, dayFor } from '../web/street/src/town-flow.js';

const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
/** Blocks of 80 m in Manhattan, with two avenues. */
const roads = [-160, -80, 0, 80, 160].flatMap((a) => [[[a, -250], [a, 250]], [[-250, a], [250, a]]].map((points, i) => ({ kind: a === 0 || (i && a === 80) ? 'arterial' : 'street', width: a === 0 || (i && a === 80) ? 13 : 7, sidewalk: 2.4, points })));
const graph = buildRoadGraph(roads, 500, { side: 'right' });
const flowOf = (hour: number, more: object = {}) => townFlow({ center: [40.7549, -73.984], country: 'US', roads, conditions: { hour, date: [2026, 6, 9], weather: 'clear', ...more } });
const town = (flow: any) => ({ graph, roads, side: 'right', half: 250, ground: () => 0, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [], flow });
const me = { x: 40, z: 40, y: 0, heading: 0, v: 0, half: 0.3, long: 0.3 };
/** A minute and a half of it, counting how many there are and how fast they go. */
function watch(flow: any, cars = 36, seed = 5) {
  const t = makeTraffic({ ...TRAFFIC, cars, people: 0 }, dice(seed)); t.enter(town(flow)); let n = 0, v = 0, k = 0, stood = 0;
  for (let i = 0; i < 90 * 20; i++) { t.step(1 / 20, me, null, i === 0); if (i > 200) { k++; n += t.cars.length; for (const c of t.cars) { v += c.v; if (c.v < 0.1) stood++; } } }
  return { t, cars: n / k, speed: v / Math.max(1, n), stood: stood / Math.max(1, n) };
}

describe('traffic of a town by what is usual there', () => {
  it('has many more vehicles in the rush hour than at night, and more on a working day than at Christmas', () => {
    const rush = watch(flowOf(17.5)), night = watch(flowOf(3)), feast = watch(flowOf(8, { date: [2026, 12, 25] }));
    expect(rush.cars).toBeGreaterThan(night.cars * 4); expect(night.cars).toBeLessThan(8); expect(feast.cars).toBeLessThan(rush.cars * 0.5);
    expect(rush.stood).toBeLessThan(0.6);                                    // (it is dense, not stuck)
  });
  it('comes near the usual number, and never beyond what the device may draw', () => {
    const free = watch(flowOf(22)); expect(Math.abs(free.cars - 36 * Math.tanh(free.t.usual / 36))).toBeLessThan(5); expect(watch(flowOf(17.5)).cars).toBeGreaterThan(watch(flowOf(22)).cars); expect(watch(flowOf(17.5), 8).cars).toBeLessThanOrEqual(8);
  });
  it('fills the avenues more than the side streets', () => {
    const { t } = watch(flowOf(12)), kind = (c: any) => roads[(c.legs[0].turn ? c.legs[0].lane : c.legs[0]).source].kind, metres = (k: string) => t.lanes.filter((l: any) => roads[l.source].kind === k).reduce((s: number, l: any) => s + l.track.length, 0);
    let a = 0, b = 0; for (let i = 0; i < 1200; i++) { t.step(1 / 20, me, null); for (const c of t.cars) kind(c) === 'arterial' ? a++ : b++; } expect(a / metres('arterial')).toBeGreaterThan(1.5 * b / metres('street'));
  });
  it('is slower in the snow', () => { const l = { source: 0, track: { pts: [[0, 0], [0, 80]] } }; expect(flowOf(12, { weather: 'snow' }).pace(l)).toBeLessThan(flowOf(12).pace(l)); });
  it('gives every number a kind, taxis their colour, and buses to big roads only', () => {
    const f = flowOf(12), wide = { source: 4, track: { pts: [[0, 0], [0, 80]] } }, seen = new Set<string>(); for (let r = 0; r < 1; r += 0.002) seen.add(f.kind(r, wide)); for (const k of ['bus', 'van', 'taxi', 'sedan', 'hatch']) expect(seen).toContain(k);
    expect(f.paint('taxi')).toMatch(/^#/); expect(f.paint('sedan')).toBeNull(); expect(townFlow({ center: [1, 1], conditions: {} })).toBeNull();
  });
  it('keeps the day of the week when another season is chosen', () => { expect(dayFor([2026, 1, 13], 'summer', 40)).toEqual([2026, 7, 14]); expect(dayFor([2026, 1, 13], 'winter', 40)).toEqual([2026, 1, 13]); expect(dayFor([2026, 1, 13], 'summer', -34)).toEqual([2026, 1, 13]); });
});
