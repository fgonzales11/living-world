import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { TRAFFIC, makeTraffic, carRoutes } from '../web/street/src/traffic.js';
// @ts-expect-error plain JavaScript
import { buildRoadGraph } from '../web/street/src/road-graph.js';
// @ts-expect-error plain JavaScript
import { KINDS } from '../web/street/src/vehicle-kinds.js';

const line = (kind: string, width: number, sidewalk: number, ...points: number[][]) => ({ kind, width, sidewalk, points });
/** One straight two-way road of a width, between two ordinary streets, watched all the time (so that nobody who waits is taken away unseen). */
function watch(kind: string, width: number, seed: number, minutes = 10) {
  const roads = [line(kind, width, 0, [0, -250], [0, 250]), line('street', 7, 2, [-250, -240], [250, -240]), line('street', 7, 2, [-250, 240], [250, 240])], graph = buildRoadGraph(roads, 500, { side: 'right' });
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, t = makeTraffic({ ...TRAFFIC, cars: 12, people: 0 }, random);
  const me = { x: 30, z: 0, y: 0, heading: 0, v: 0, half: 0.3, long: 0.3 }, eye = { x: 30, z: 0, sees: () => true }, kinds = new Set<string>(); let longest = 0, who = '', met = 0;
  t.enter({ graph, roads, side: 'right', half: 250, ground: () => 0, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [] });
  expect(carRoutes(graph, { side: 'right' }).some((l: any) => Math.abs(l.track.pts[0][0]) < 4 && Math.abs(l.track.pts.at(-1)[0]) < 4), `cars use a ${kind} ${width} m wide`).toBe(true);
  for (let i = 0; i < 30 * 60 * minutes; i++) { t.step(1 / 30, me, eye, i === 0);
    for (const c of t.cars) { if (Math.abs(c.x) < 4 && Math.abs(c.z) < 200) { kinds.add(c.kind); if (i % 30 === 0) for (const o of t.cars) if (o !== c && Math.abs(o.x) < 4 && Math.cos(o.heading - c.heading) < -0.7 && Math.abs(o.z - c.z) < 1 && c.v > 1 && o.v > 1) met++; }
      if (c.why?.kind && c.waited > longest) { longest = c.waited; who = `${c.kind} for ${c.why.kind} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`; } } }
  return { longest, who, met, kinds };
}

describe('two-way roads as narrow as cars are let into', () => {
  it('never hold two that come towards each other: in ten minutes nobody waits for another vehicle longer than half a minute', () => {
    let met = 0; const seen = new Set<string>();
    for (const [kind, width] of [['lane', 4.8], ['lane', 4.9], ['lane', 5.0], ['lane', 5.2], ['street', 5.0], ['street', 5.4]] as const) for (const seed of [7919, 15838, 55433]) {
      const r = watch(kind, width, seed); expect(r.longest, `${kind} ${width} m, seed ${seed}: ${r.who}`).toBeLessThan(30); met += r.met; for (const k of r.kinds) seen.add(k); }
    expect(met).toBeGreaterThan(50);                                         // (they did meet, moving, side by side)
    expect([...seen].some((k) => KINDS[k].half > 1)).toBe(true);             // and wide ones were among them where there was no other way
  }, 120000);
  it('send the wide kinds elsewhere where they have the choice', () => {
    let wide = 0, all = 0; for (let seed of [7919, 15838, 55433]) { const roads = [-80, 0, 80].flatMap((a) => [line(a ? 'street' : 'lane', a ? 7 : 4.9, 0, [a, -250], [a, 250]), line('street', 7, 0, [-250, a], [250, a])]), graph = buildRoadGraph(roads, 500, { side: 'right' });
      const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, t = makeTraffic({ ...TRAFFIC, cars: 14, people: 0 }, random), me = { x: 30, z: 30, y: 0, heading: 0, v: 0, half: 0.3, long: 0.3 };
      t.enter({ graph, roads, side: 'right', half: 250, ground: () => 0, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [] });
      for (let i = 0; i < 30 * 300; i++) { t.step(1 / 30, me, null, i === 0); if (i % 30 === 0) for (const c of t.cars) if (Math.abs(c.x) < 2.4 && Math.abs(c.z) > 12 && Math.abs(Math.abs(c.z) - 80) > 12) { all++; if (c.half > 1.1) wide++; } } }
    expect(all).toBeGreaterThan(100); expect(wide / all).toBeLessThan(0.01);
  }, 60000);
});
