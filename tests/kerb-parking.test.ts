import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
// @ts-expect-error plain JavaScript
import { KERB, kerbSteps, kerbSlots, chooseSlots, kerbMost, carryKerb, joinKerb, toneAt, lanePaths, along, away, touch } from '../web/street/src/kerb-parking.js';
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
      const moved = chooseSlots(slots, 80, 10, kerbMost(level)); expect(moved.filter((o: any) => shown.includes(o)).length).toBeGreaterThanOrEqual(most - 3);      // a few steps on, the same cars stand
    }
    expect(kerbMost('ultra', true)).toBeLessThanOrEqual(6); expect(chooseSlots(slots, 5000, 5000, 40)).toEqual([]);
  });
  it('do not come or go before one\'s eyes on a walk through a town', () => {
    const slots = kerbSlots({ ...drawn(), routes: [] });
    for (const most of [40, 12]) {
      let shown: any[] = chooseSlots(slots, 80, -200, most), came = 0, went = 0; expect(shown.length).toBeGreaterThan(0);
      for (let z = -190; z <= 200; z += 10) {                                // down the wide street, a look every ten metres
        const next = chooseSlots(slots, 80, z, most, undefined, shown); expect(next.length).toBeLessThanOrEqual(most);
        for (const o of next) if (!shown.includes(o)) { came++; expect(Math.hypot(o.x - 80, o.z - z), 'a car came close by').toBeGreaterThanOrEqual(KERB.fresh); expect(Math.hypot(o.x - 80, o.z - z)).toBeLessThanOrEqual(KERB.within); }
        for (const o of shown) if (!next.includes(o)) { went++; expect(Math.hypot(o.x - 80, o.z - z), 'a car went close by').toBeGreaterThan(KERB.within + KERB.keep - 10); }
        shown = next;
      }
      expect(came).toBeGreaterThan(0); expect(went).toBeGreaterThan(0);
      // standing still, nothing changes; and when fewer may stand, the furthest go
      expect(chooseSlots(slots, 80, 200, most, undefined, shown)).toEqual(shown); const fewer = chooseSlots(slots, 80, 200, 3, undefined, shown), far = (o: any) => Math.hypot(o.x - 80, o.z - 200);
      expect(fewer.length).toBe(Math.min(3, shown.length)); for (const o of shown) if (!fewer.includes(o)) for (const k of fewer) expect(far(o)).toBeGreaterThanOrEqual(far(k));
    }
  });
  it('are the same cars in the same places after one walks on into the next square', () => {
    const town = drawn(), slots = kerbSlots({ ...town, routes: [] }), me = [80, 150], most = 40, shown = chooseSlots(slots, me[0], me[1], most); expect(shown.length).toBeGreaterThan(5);
    // the next square: the same streets, seen from a middle 80 m further south (so a place at z is now at z - 80), with half a block of new ground beyond the old edge
    const shift = [0, -80, 0.5], carried = carryKerb(shown.map((o: any) => ({ ...o, y: 1 })), shift, 250), own = kerbSlots({ ...town, routes: [] }), next = joinKerb(carried, own, me[0] + shift[0], me[1] + shift[1], shift, 250);
    expect(carried.length).toBe(shown.filter((o: any) => Math.abs(o.z - 80) < 250 - o.long - 1).length); expect(carried.length).toBeGreaterThan(5);
    for (const c of carried) { const o = shown.find((s: any) => Math.abs(s.x - c.x) < 1e-9 && Math.abs(s.z - 80 - c.z) < 1e-9); expect(o, 'a carried car has moved').toBeDefined(); expect(c.kind).toBe(o.kind); expect(c.heading).toBe(o.heading); expect(c.tone).toBe(toneAt(o.x, o.z)); expect(c.y).toBe(1.5); }
    // carried once more, a car keeps the paint it had
    expect(carryKerb(carried, [10, 0, 0], 250).every((c: any, i: number) => c.tone === carried[i].tone)).toBe(true);
    // none of the town's own places stands on the ground one saw before, near where one is; none touches a carried car; beyond the old edge they may stand at once
    const fresh = next.filter((o: any) => o.fresh); for (const o of next) { if (carried.includes(o)) continue; const known = Math.abs(o.z + 80) < 249 && Math.abs(o.x) < 249; expect(Boolean(o.fresh)).toBe(!known); if (known) expect(Math.hypot(o.x - me[0], o.z - (me[1] - 80))).toBeGreaterThan(KERB.within + KERB.keep);
      for (const c of carried) expect(touch(o, c, KERB.apart - 0.01)).toBe(false); }
    // the first look in the new square: every carried car stands on, and only fresh ground gives new ones
    const first = chooseSlots(next, me[0], me[1] - 80, most, undefined, carried); for (const c of carried) expect(first.includes(c)).toBe(true); for (const o of first) if (!carried.includes(o)) expect(o.fresh || Math.hypot(o.x - me[0], o.z - (me[1] - 80)) >= KERB.fresh).toBe(true);
    expect(fresh.length).toBeGreaterThanOrEqual(0); expect(carryKerb(shown, shift, 250, () => false)).toEqual([]);
  });
  it('stand on through a walk and into the next square, as the street view itself keeps them (street-life.js, without a picture)', async () => {
    // @ts-expect-error plain JavaScript
    const { createStreetLife } = await import('../web/street/src/street-life.js'), { C } = await import('../web/street/src/surface.js'), THREE = await import('three');
    // the streets of the world in its own coordinates; a square sees them from its middle
    const all = [-320, -240, -160, -80, 0, 80, 160, 240, 320].flatMap((a) => [line('street', a === 80 ? 12 : 7, 2.4, [a, -400], [a, 400]), line(a ? 'street' : 'arterial', a ? 7 : 13, 2.4, [-400, a], [400, a])]);
    const world = (cx: number, cz: number) => {
      const clip = (v: number) => Math.max(-250, Math.min(250, v)), roads = all.map((r) => ({ ...r, points: r.points.map(([x, z]) => [clip(x - cx), clip(z - cz)]) })).filter((r) => !(r.points[0][0] === r.points[1][0] && Math.abs(r.points[0][0]) >= 250) && !(r.points[0][1] === r.points[1][1] && Math.abs(r.points[0][1]) >= 250));
      const graph = buildRoadGraph(roads, 500, { side: 'right' }), classAt = (x: number, z: number) => { let best = 0; for (const r of roads) { const [a, b] = r.points, d = a[0] === b[0] ? Math.abs(x - a[0]) : Math.abs(z - a[1]); if (d < r.width / 2) return C.STREET; if (d < r.width / 2 + r.sidewalk) best = C.SIDEWALK; } return best; };
      const city = new THREE.Group(); city.userData.parked = [];
      return { city, scene: { roads, region: { side: 'right' } }, roadGraph: () => graph, signals: () => [], levelCrossings: () => [], pedestrianCrossings: [], look: 'day',
        surface: { half: 250, classAt, groundAt: (x: number) => 2 + (x + cx) * 0.01, levelOn: null, canWalk: () => true, railAt: () => false, deck: { at: () => false }, solids: { hit: () => false, movers: [] } } };
    };
    const life = createStreetLife({ code: true }); Object.defineProperty(life.fleet, 'ready', { get: () => true });   // (no files are fetched here: the cars count as drawable, or none would stand, see stand in street-life.js)
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000), me = { x: 80, z: 60, y: 2.8, heading: 0, v: 1.4, half: 0.3, long: 0.3 };
    const look = () => { camera.position.set(me.x, me.y + 1.6, me.z - 4); camera.lookAt(me.x, me.y + 1.5, me.z + 50); life.update(1 / 30, me, camera); }, key = (o: any, dz = 0) => `${o.x.toFixed(2)},${(o.z + dz).toFixed(2)},${o.kind}`, far = (k: string) => { const [x, z] = k.split(',').map(Number); return Math.hypot(x - me.x, z - me.z); };
    life.enter(world(0, 0)); look(); let last = new Set<string>(life.kerb.shown.map((o: any) => key(o))), came = 0, went = 0; expect(last.size).toBeGreaterThan(10);
    for (; me.z < 150; me.z += 1) { for (let i = 0; i < 4; i++) look(); const now = new Set<string>(life.kerb.shown.map((o: any) => key(o)));
      for (const k of now) if (!last.has(k)) { came++; expect(far(k), 'a car came beside one').toBeGreaterThan(KERB.near - 1); if (Number(k.split(',')[1]) > me.z - 4) expect(far(k), 'a car came close by, in view').toBeGreaterThan(KERB.fresh - 13); }   /* (behind one's back, where the camera does not look, one may come nearer) */ for (const k of last) if (!now.has(k)) { went++; expect(far(k), 'a car went close by').toBeGreaterThan(KERB.within); } last = now; }
    expect(came + went).toBeGreaterThan(0);
    // the next square, its middle 100 m further on: what stood near stands on, at the same height; nothing new on ground one had seen, unless far off
    const before = life.kerb.shown.map((o: any) => ({ k: key(o, -100), y: o.y })), moving = life.sim.cars.length; life.enter(world(0, 100), [0, -100, 0]); me.z -= 100; look();
    const after = new Map<string, any>(life.kerb.shown.map((o: any) => [key(o), o])); let kept = 0;
    for (const b of before) { const o = after.get(b.k); if (o) { kept++; expect(o.y).toBeCloseTo(b.y, 1); } else if (far(b.k) < KERB.within + KERB.keep - 13) { const [x, z] = b.k.split(',').map(Number); expect(Math.max(Math.abs(x), Math.abs(z)), 'a car that stood near was lost: ' + b.k).toBeGreaterThan(240); } }
    expect(kept).toBeGreaterThan(before.length * 0.8);
    for (const [k, o] of after) if (!before.some((b: any) => b.k === k) && Math.abs(o.z + 100) < 249 && Math.abs(o.x) < 249) expect(far(k), 'a new car near, on ground one had seen').toBeGreaterThanOrEqual(KERB.fresh);
    expect(life.sim.cars.length).toBeGreaterThanOrEqual(moving - 2); for (let i = 0; i < 30; i++) look();
  });
  it('never come or go in view as one walks the streets of San Francisco, New York and a town drawn by hand, the level falling and rising on the way', () => {
    // as the review walked: along the six longest streets and back, 12 m and 3 m at a time, looking the way one walks (a view 133 degrees wide)
    for (const [name, town] of [['san-francisco', mapped('san-francisco')!], ['new-york', mapped('new-york')!], ['drawn', drawn()]] as const) {
      const slots = kerbSlots({ ...town, routes: carRoutes(town.graph, { side: town.side }) }), streets = town.graph.roads.slice().sort((a: any, b: any) => b.length - a.length).slice(0, 6); expect(slots.length, name).toBeGreaterThan(20);
      for (const first of [40, 24, 6]) for (const stride of [12, 3]) {
        let most = first, shown: any[] = [], changes = 0, steps = 0, full = 0, counted = 0;
        for (const r of streets) for (const way of [1, -1]) { const t = track(way > 0 ? r.center : r.center.slice().reverse());
          for (let d = 0; d <= t.length; d += stride, steps++) {
            const [x, z] = placeOn(t, d), [ax, az] = placeOn(t, d + 1), ux = ax - x, uz = az - z, dist = (o: any) => Math.hypot(o.x - x, o.z - z);
            const sees = (o: any) => { const l = dist(o); return l < 1 || ((o.x - x) * ux + (o.z - z) * uz) / l > Math.cos(Math.PI * 0.37); };
            if (steps === 30) most = 6; if (steps === 60) most = first;
            const before = shown; shown = chooseSlots(steps ? slots : slots.filter((o: any) => dist(o) > KERB.near), x, z, most, undefined, steps ? shown : null, sees); if (!steps) continue;
            for (const o of shown) if (!before.includes(o)) { changes++; const l = dist(o), where = `${name}, ${first} cars, step ${steps}: one came ${l.toFixed(1)} m off`; expect(l, where).toBeGreaterThan(KERB.near); expect(l, where).toBeLessThanOrEqual(KERB.within); if (l < KERB.fresh) expect(sees(o), where + ' in view').toBe(false); }
            for (const o of before) if (!shown.includes(o)) { changes++; const l = dist(o), where = `${name}, ${first} cars, step ${steps}: one went ${l.toFixed(1)} m off`; if (l < KERB.fresh) expect(sees(o), where + ' in view').toBe(false); }
            if (shown.length !== before.length) expect(new Set(shown).size).toBe(shown.length);
            if (most === first && steps > 75) { counted++; expect(shown.length, `${name}, step ${steps}`).toBeLessThanOrEqual(most); if (shown.length >= Math.min(most, slots.filter((o: any) => dist(o) <= KERB.within).length) - 2) full++; }
          } }
        expect(changes, name).toBeGreaterThan(0); expect(full / Math.max(1, counted), `${name}, ${first} cars: the kerbs are as full as the level allows most of the way`).toBeGreaterThan(0.7);
      }
    }
  });
  it('are worked out in small pieces, to the same end as in one go', () => {
    for (const town of [mapped('new-york')!, drawn()]) { const routes = carRoutes(town.graph, { side: town.side }), whole = kerbSlots({ ...town, routes }), job = kerbSteps({ ...town, routes }); let steps = 0, longest = 0, r;
      for (;;) { const t = performance.now(); r = job.next(); longest = Math.max(longest, performance.now() - t); if (r.done) break; steps++; }
      expect(r.value.map((o: any) => [o.x, o.z, o.kind])).toEqual(whole.map((o: any) => [o.x, o.z, o.kind])); expect(steps).toBeGreaterThan(whole.length); expect(longest).toBeLessThan(40); }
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
