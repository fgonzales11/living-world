import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
// @ts-expect-error plain JavaScript
import { KERB, kerbSlots, kerbSteps, chooseSlots, keepSlots, kerbMost, lanePaths, along, away, touch } from '../web/street/src/kerb-parking.js';
// @ts-expect-error plain JavaScript
import { carRoutes, track, nearestOn, placeOn, makeTraffic, TRAFFIC } from '../web/street/src/traffic.js';
// @ts-expect-error plain JavaScript
import { buildRoadGraph } from '../web/street/src/road-graph.js';
// @ts-expect-error plain JavaScript
import { KINDS } from '../web/street/src/vehicle-kinds.js';

type Town = { graph: any; side: string; crossings: any[]; clear: any[]; taken: any[]; routes?: any[]; placed?: any[]; driven?: string[] };
const line = (kind: string, width: number, sidewalk: number, ...points: number[][]) => ({ kind, width, sidewalk, points });
/** Blocks of 80 m: streets 7 m wide (two lanes and no more), one avenue of 13 m with four lanes, one wide street of 12 m with two, and a narrow lane. */
function drawn(side = 'right'): Town {
  const roads = [-160, -80, 0, 80, 160].flatMap((a) => [line('street', a === 80 ? 12 : 7, 2.4, [a, -250], [a, 250]), line(a ? 'street' : 'arterial', a ? 7 : 13, 2.4, [-250, a], [250, a])]).concat([line('lane', 3.6, 0, [40, 0], [40, 80])]);
  const graph = buildRoadGraph(roads, 500, { side });
  return { graph, side, crossings: [{ a: [74, 30], b: [86, 30] }], clear: [{ x: 86.5, z: -40, r: KERB.stop }, { x: 73.5, z: 130, r: KERB.hydrant }], taken: [{ x: 84.8, z: 200, heading: 0, long: 2.3, half: 1 }] };
}
/** A town as the street view built it from the map (written by tools/kerb-fixture.mjs): the graph of its roads, its crossings, stops, hydrants and car parks. */
const mapped = (name: string): Town | null => { const p = new URL(`./fixtures/kerb-${name}.json`, import.meta.url); return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null; };

/** Every rule, by arithmetic, for every car that kerbSlots lets stand in a town. Returns how many stand. */
function check(town: Town, given: any[] | null = null) {
  const all = carRoutes(town.graph, { side: town.side }), routes = given && town.driven ? all.filter((l: any) => town.driven!.includes(l.id)).map((l: any) => ({ ...l, next: l.next.filter((n: any) => town.driven!.includes(n.lane.id)) })) : all, slots = given || kerbSlots({ ...town, routes }), road = new Map<string, any>(town.graph.roads.map((r: any) => [r.id, r]));
  const paths = lanePaths(town.graph, routes).map((p: any) => ({ ...p, at: along(p.pts, 0.2) }));
  for (const [i, o] of slots.entries()) {
    const r = road.get(o.road), k = KINDS[o.kind], where = `${o.kind} at ${o.x.toFixed(1)}, ${o.z.toFixed(1)} on ${o.road}`;
    expect(o.long, where).toBeCloseTo(k.long * (k.scale || 1)); expect(o.half, where).toBeCloseTo(k.half * (k.scale || 1)); expect(k.parks, where).toBeGreaterThan(0);
    // no lane's path: neither the lanes of the map at their own width, nor the lines cars follow along them and through the junctions, a bus wide
    for (const p of paths) { if (Math.min(...[p.pts[0], p.pts.at(-1)].map((q: number[]) => Math.hypot(q[0] - o.x, q[1] - o.z))) > 600) continue; for (const [x, z] of p.at) if (Math.abs(x - o.x) < 8 && Math.abs(z - o.z) < 8) expect(away(o, x, z), where + ' in a lane').toBeGreaterThanOrEqual(p.half + p.room - 0.011); }
    // 20 to 30 cm from the kerb, which is half the road's width from its middle line
    const t = track(r.center), n = nearestOn(t, o.x, o.z), gap = r.width / 2 - n.off - o.half; expect(gap, where + ' from the kerb').toBeGreaterThan(0.2 - 0.012); expect(gap, where + ' from the kerb').toBeLessThan(0.3 + 0.012);   // (a file keeps whole centimetres)
    expect(n.at, where).toBeGreaterThan(KERB.corner + o.long - 0.3); expect(n.at, where).toBeLessThan(t.length - KERB.corner - o.long + 0.3);
    // facing the way of the traffic on its side: that of the nearest lane of its own road, and of the country's side of the road where the road goes both ways
    const [a, b] = [placeOn(t, n.at), placeOn(t, n.at + 0.5)], ux = (b[0] - a[0]) / 0.5, uz = (b[1] - a[1]) / 0.5, left = (o.x - a[0]) * uz - (o.z - a[1]) * ux > 0, forward = Math.sin(o.heading) * ux + Math.cos(o.heading) * uz;
    expect(Math.abs(forward), where).toBeGreaterThan(0.99); if (!r.oneway) expect(forward > 0, where + ' against the traffic').toBe(town.side === 'right' ? !left : left);
    let best: any = null; if (!r.shared || r.oneway) for (const l of town.graph.lanes) if (l.road === o.road) { const lt = track(l.center), m = nearestOn(lt, o.x, o.z); if (!best || m.off < best.off) best = { ...m, lt }; }
    if (best) { const [c, d] = [placeOn(best.lt, best.at), placeOn(best.lt, best.at + 0.5)]; expect(Math.sin(o.heading) * (d[0] - c[0]) + Math.cos(o.heading) * (d[1] - c[1]), where + ' against its lane').toBeGreaterThan(0.49); }
    // no crossing, stop, hydrant or way into a car park, nothing that stands already, no other car
    for (const c of town.crossings) for (const [x, z] of along([c.a, c.b], 0.1)) expect(away(o, x, z), where + ' at a crossing').toBeGreaterThanOrEqual(KERB.crossing - 0.05);
    for (const c of town.clear) expect(away(o, c.x, c.z), where + ' where none may stand').toBeGreaterThanOrEqual(c.r);
    for (const c of town.taken) expect(touch(o, { ...c, heading: c.heading ?? c.rot ?? 0 }, KERB.apart - 0.01), where + ' in a car').toBe(false);
    for (let j = 0; j < i; j++) expect(touch(o, slots[j], KERB.apart - 0.01), where + ' in another').toBe(false);
  }
  return slots;
}

describe('cars along the kerb', () => {
  it('stand only where a whole car fits between kerb and lane, in a town drawn by hand', () => {
    for (const side of ['right', 'left']) {
      const town = drawn(side), slots = check(town), road = new Map<string, any>(town.graph.roads.map((r: any) => [r.id, r])), widths = new Set(slots.map((o: any) => road.get(o.road).width));
      expect(slots.length).toBeGreaterThan(40); expect([...widths]).toEqual([12]);          // the 7 m streets, the avenue full of lanes and the narrow lane get none
      expect(new Set(slots.map((o: any) => o.kind)).size).toBeGreaterThan(4);
    }
  });
  it('keep every rule in San Francisco, New York and London', () => {
    const count: Record<string, number> = {};
    for (const name of ['san-francisco', 'new-york', 'london']) { const town = mapped(name); expect(town, `tests/fixtures/kerb-${name}.json`).not.toBeNull(); count[name] = check(town!).length; if (town!.placed) count[name + ', as the street view placed them'] = check(town!, town!.placed).length; }   // (placed: with the ground known, see tools/kerb-fixture.mjs)
    console.log('cars that may stand along the kerb:', JSON.stringify(count)); expect(Object.values(count).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
  it('are as many near the one who plays as the level allows', () => {
    const slots = kerbSlots({ ...drawn(), routes: [] });
    for (const [level, most] of [['ultra', 40], ['high', 24], ['medium', 12], ['low', 6]] as const) {
      expect(kerbMost(level)).toBe(most); const shown = chooseSlots(slots, 80, 0, kerbMost(level)); expect(shown.length).toBe(most); for (const o of shown) expect(Math.hypot(o.x - 80, o.z)).toBeLessThanOrEqual(150);
    }
    expect(kerbMost('ultra', true)).toBeLessThanOrEqual(6); expect(chooseSlots(slots, 5000, 5000, 40)).toEqual([]);
  });
  it('never come or go in plain view as one walks the streets of San Francisco, New York and a town drawn by hand', () => {
    // as the review walked: along the six longest streets and back, 12 m and 3 m at a time, looking the way one walks; with the level falling and rising on the way
    for (const [name, town] of [['san-francisco', mapped('san-francisco')!], ['new-york', mapped('new-york')!], ['drawn', drawn()]] as const) {
      const slots = kerbSlots({ ...town, routes: carRoutes(town.graph, { side: town.side }) }), streets = town.graph.roads.slice().sort((a: any, b: any) => b.length - a.length).slice(0, 6); expect(slots.length, name).toBeGreaterThan(20);
      for (const first of [40, 24, 6]) for (const stride of [12, 3]) {
        let most = first, shown: any[] = [], changes = 0, steps = 0, full = 0;
        for (const r of streets) for (const way of [1, -1]) { const t = track(way > 0 ? r.center : r.center.slice().reverse());
          for (let d = 0; d <= t.length; d += stride, steps++) {
            const [x, z] = placeOn(t, d), [ax, az] = placeOn(t, d + 1), ux = ax - x, uz = az - z, dist = (o: any) => Math.hypot(o.x - x, o.z - z);
            const sees = (o: any) => { const l = dist(o); return l < 1 || ((o.x - x) * ux + (o.z - z) * uz) / l > Math.cos(Math.PI * 0.37); };      // a view 133 degrees wide
            if (steps === 30) most = 6; if (steps === 60) most = first;
            const before = shown; shown = steps ? keepSlots(shown, slots, x, z, most, sees) : chooseSlots(slots.filter((o: any) => dist(o) > KERB.near), x, z, most); if (!steps) continue;
            for (const o of shown) if (!before.includes(o)) { changes++; const l = dist(o), where = `${name}, ${first} cars, step ${steps}: one came ${l.toFixed(1)} m off`; expect(l, where).toBeGreaterThan(KERB.near); expect(l, where).toBeLessThanOrEqual(KERB.within); if (l <= KERB.far) expect(sees(o), where + ' in view').toBe(false); }
            for (const o of before) if (!shown.includes(o)) { changes++; const l = dist(o), where = `${name}, ${first} cars, step ${steps}: one went ${l.toFixed(1)} m off`; if (l <= KERB.far) expect(sees(o), where + ' in view').toBe(false); }
            if (shown !== before) expect(new Set(shown).size).toBe(shown.length);
            const could = slots.filter((o: any) => dist(o) <= KERB.within).length; if (most === first && steps > 75) { expect(shown.length, `${name}, step ${steps}`).toBeLessThanOrEqual(most); if (shown.length >= Math.min(most, could) - 2) full++; }
          } }
        expect(changes, name).toBeGreaterThan(0); expect(full / Math.max(1, steps - 76), `${name}, ${first} cars: the kerbs are as full as the level allows most of the way`).toBeGreaterThan(0.7);
      }
    }
  });
  it('are worked out in small pieces, to the same end as in one go', () => {
    for (const town of [mapped('new-york')!, drawn()]) { const routes = carRoutes(town.graph, { side: town.side }), whole = kerbSlots({ ...town, routes }), job = kerbSteps({ ...town, routes }); let steps = 0, longest = 0, r;
      for (;;) { const t = performance.now(); r = job.next(); longest = Math.max(longest, performance.now() - t); if (r.done) break; steps++; }
      expect(r.value.map((o: any) => [o.x, o.z, o.kind])).toEqual(whole.map((o: any) => [o.x, o.z, o.kind])); expect(steps).toBeGreaterThan(whole.length); expect(longest).toBeLessThan(40); console.log('kerb places:', whole.length, 'in', steps, 'pieces, the longest', longest.toFixed(1), 'ms'); }
  });
  it('are in the way of cars and of whoever walks, as all that is solid', () => {
    // one left where it should never be, in both lanes of a street, so that the cars of the town must meet it
    const roads = [-160, -80, 0, 80, 160].flatMap((a) => [line('street', 7, 2.4, [a, -250], [a, 250]), line('street', 7, 2.4, [-250, a], [250, a])]), graph = buildRoadGraph(roads, 500, { side: 'right' });
    const standing = [{ x: 80, z: 40, y: 0, heading: 0, long: 2.2, half: 3.2 }]; let seed = 7, held = 0, near = 0; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const t = makeTraffic({ ...TRAFFIC, cars: 16, people: 0 }, random), me = { x: 40, z: 40, y: 0, heading: 0, v: 0, half: 0.3, long: 0.3 };
    t.enter({ graph, roads, side: 'right', half: 250, ground: () => 0, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [], standing });
    for (let i = 0; i < 30 * 150; i++) { t.step(1 / 30, me, null, i === 0);
      for (const c of t.cars) { const d = Math.hypot(c.x - 80, c.z - 40); if (d > 12 || Math.abs(c.x - 80) > 3) continue; near++; if (i > 60) expect(touch(c, standing[0], 0), `a car drove into the one that stands, at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`).toBe(false); if (c.v < 0.05) held++; } }
    expect(near).toBeGreaterThan(0); expect(held).toBeGreaterThan(0);
    expect(t.blocks(80, 40, 0, null)).toBe(true); expect(t.blocks(82.9, 41, 0, null)).toBe(true); expect(t.blocks(80, 46, 0, null)).toBe(false);
    const open = makeTraffic({ ...TRAFFIC, cars: 0, people: 0 }, random); open.enter({ graph, roads, side: 'right', half: 250, ground: () => 0, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [] }); expect(open.blocks(80, 40, 0, null)).toBe(false);
  });
});
