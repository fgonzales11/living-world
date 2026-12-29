import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { TRAFFIC, TRAFFIC_LITE, makeTraffic, carRoutes, plan, placeOn, track } from '../web/street/src/traffic.js';
// @ts-expect-error plain JavaScript
import { buildRoadGraph } from '../web/street/src/road-graph.js';

/** The same numbers every time. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const line = (kind: string, width: number, sidewalk: number, ...points: number[][]) => ({ kind, width, sidewalk, points });
/** Blocks of 80 m with pavements, and one narrow lane. */
const roads = [-160, -80, 0, 80, 160].flatMap((a) => [line('street', 7, 2.4, [a, -250], [a, 250]), line(a ? 'street' : 'arterial', a ? 7 : 13, 2.4, [-250, a], [250, a])]).concat([line('lane', 3.6, 0, [40, 0], [40, 80])]);
function town(side = 'right', more: object = {}) {
  const graph = buildRoadGraph(roads, 500, { side });
  return { graph, roads, side, half: 250, ground: (x: number) => x * 0.05, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [], ...more };
}
const me = (x = 40, z = 40, more: object = {}) => ({ x, z, y: x * 0.05, heading: 0, v: 0, half: 0.3, long: 0.3, ...more });
const run = (t: any, seconds: number, who: any, each: () => void = () => {}) => { for (let s = 0; s < seconds; s += 1 / 30) { t.step(1 / 30, who, null, !who.met && (who.met = true)); each(); } };
/** Whether two cars overlap: by the corners and edges of the one inside the other. */
const overlap = (a: any, b: any) => [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 0]].some(([l, w]) => { const s = Math.sin(a.heading), c = Math.cos(a.heading), x = a.x + s * a.long * l + c * 0.8 * w - b.x, z = a.z + c * a.long * l - s * 0.8 * w - b.z, S = Math.sin(b.heading), C = Math.cos(b.heading); return Math.abs(x * S + z * C) < b.long && Math.abs(x * C - z * S) < 0.8; });

describe('the lanes cars use', () => {
  it('leave out lanes too narrow to pass in, tramways, and ways that lead nowhere', () => {
    const t = town(), all = carRoutes(t.graph, t), narrow = t.graph.roads.filter((r: any) => r.kind === 'lane').map((r: any) => r.id);
    expect(all.length).toBeGreaterThan(80); expect(all.some((l: any) => narrow.includes(l.road))).toBe(false); for (const l of all) expect(l.leaves || l.next.length > 0).toBe(true);
    const tram = carRoutes(t.graph, { ...t, rail: (x: number) => Math.abs(x - 80) < 3 }); expect(tram.length).toBeLessThan(all.length); for (const l of tram) for (let d = 0; d < l.track.length; d += 5) { const [a, b] = [placeOn(l.track, d), placeOn(l.track, d + 1)]; if (Math.abs(a[0] - 80) < 3) expect(Math.abs(b[1] - a[1])).toBeLessThan(0.5); }
  });
  it('lie on the side of the road the country drives on', () => {
    for (const side of ['left', 'right']) for (const l of carRoutes(town(side).graph, { side })) { const [a, b] = [l.track.pts[0], l.track.pts.at(-1)]; if (Math.abs(a[0] - 80) > 5 || Math.abs(b[0] - 80) > 5) continue; const south = b[1] > a[1]; expect(a[0] > 80).toBe(side === 'left' ? south : !south); }   // z runs south: going south, east is on the left
  });
});

describe('the kinds of vehicle', () => {
  it('are mostly cars in white, black, grey and silver, with a few buses and taxis, and fit the bays they park in', async () => {
    // @ts-expect-error plain JavaScript
    const { KINDS, PAINTS, kindFor, paintFor } = await import('../web/street/src/vehicle-kinds.js'); const n: Record<string, number> = {}; for (let i = 0; i < 1000; i++) { const k = kindFor(i / 1000); n[k] = (n[k] || 0) + 1; }
    expect(Object.entries(n).filter(([k]) => /^(sedan|hatch|suv|wagon|compact)/.test(k)).reduce((s, [, v]) => s + v, 0)).toBeGreaterThan(650); expect(n.bus).toBeLessThan(80); expect(n.bus).toBeGreaterThan(20); expect(n.kei).toBeUndefined(); expect(kindFor(0.5, 'kei')).toBe('kei');
    for (let i = 0; i < 50; i++) { const k = KINDS[kindFor(i / 50, 'sedan')]; expect(k.long).toBeLessThan(2.7); expect(k.half).toBeLessThan(1); }
    const plain = PAINTS.filter((c: string) => { const [r, g, b] = [1, 3, 5].map((j) => parseInt(c.slice(j, j + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) < 24; }); expect(plain.length / PAINTS.length).toBeGreaterThan(0.6);
    expect(paintFor('taxi', 0.3)).toBe(KINDS.taxi.paint); expect(PAINTS).toContain(paintFor('sedan', 0.42));
  });
});

describe('cars', () => {
  it('drive about without touching each other, on the ground, and only near the one who plays', () => {
    const t = makeTraffic(TRAFFIC, dice(5)); t.enter(town()); let went = 0; const who = me();
    run(t, 240, who, () => { for (const c of t.cars) { went += c.v / 30; expect(Math.abs(c.y - c.x * 0.05)).toBeLessThan(0.3); expect(Math.hypot(c.x - who.x, c.z - who.z)).toBeLessThan(TRAFFIC.carsGone + 5); for (const o of t.cars) if (o !== c) expect(overlap(c, o)).toBe(false); } });
    expect(t.cars.length).toBe(TRAFFIC.cars); expect(went / 240 / TRAFFIC.cars).toBeGreaterThan(3);
  }, 60_000);   // four minutes of driving, each car checked thirty times a second: eleven seconds of work on a free computer
  it('stop for someone in the road, and go on when they have left', () => {
    const t = makeTraffic({ ...TRAFFIC, people: 0, cars: 1 }, dice(3)); t.enter(town()); run(t, 1, me()); const c = t.cars[0]; for (let i = 0; i < 900 && (c.legs[0].turn || c.legs[0].track.length - c.s < 27); i++) t.step(1 / 30, me(), null);
    const [x, z] = [c.x + Math.sin(c.heading) * 22, c.z + Math.cos(c.heading) * 22];
    run(t, 12, me(x, z)); expect(c.v).toBeLessThan(0.05); expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(c.long + 0.5); run(t, 6, me(x + 30, z + 30)); expect(c.v).toBeGreaterThan(1);
  });
  it('wait at a red light', () => {
    const red = town('right', { signals: () => { const s = []; for (const x of [-160, -80, 0, 80, 160]) for (const z of [-160, -80, 0, 80, 160]) s.push({ x, z, approaches: [[0, 1], [0, -1], [1, 0], [-1, 0]].map((from) => ({ from, car: 'red' })) }); return s; } });
    const t = makeTraffic({ ...TRAFFIC, people: 0 }, dice(9)); t.enter(red); run(t, 40, me()); for (const c of t.cars) if (Math.max(Math.abs(c.x), Math.abs(c.z)) < 150) { expect(c.v).toBeLessThan(0.1); for (const a of [-80, 0, 80]) for (const b of [-80, 0, 80]) expect(Math.max(Math.abs(c.x - a), Math.abs(c.z - b))).toBeGreaterThan(5); }
  });
  it('stop for a light that turns red after they took the junction, while there is still room to', () => {
    let car = 'green'; const lit = town('right', { signals: () => [-160, -80, 0, 80, 160].flatMap((x) => [-160, -80, 0, 80, 160].map((z) => ({ x, z, approaches: [[0, 1], [0, -1], [1, 0], [-1, 0]].map((from) => ({ from, car })) }))) });
    let tried = 0; for (let seed = 1; seed < 181; seed++) { car = 'green'; const t = makeTraffic({ ...TRAFFIC, people: 0, cars: 1 }, dice(seed)); t.enter(lit); run(t, 1, me()); const c = t.cars[0], left = () => c.legs[0].track.length - c.s;
      for (let i = 0; i < 3000 && (c.legs[0].turn || c.v < 5 || left() > 14.5 || left() < 13.5); i++) t.step(1 / 30, me(), null); if (c.legs[0].turn || !t.cars.includes(c) || !c.legs[0].lamp || c.v ** 2 / 7 > left() - Math.max(c.long, 2.3) - 0.8 - c.v * 0.25) continue;   // (no light there, or too fast to stop: it drives on)
      tried++; car = 'red'; const lane = c.legs[0]; run(t, 8, me()); expect(c.legs[0]).toBe(lane); expect(c.v).toBeLessThan(0.1); car = 'green'; run(t, 6, me()); expect(c.legs[0]).not.toBe(lane); }
    expect(tried).toBeGreaterThan(3);
  });
  it('drive on beneath someone on a bridge', () => {
    const t = makeTraffic({ ...TRAFFIC, people: 0, cars: 1 }, dice(3)); t.enter(town()); run(t, 1, me()); const c = t.cars[0]; for (let i = 0; i < 900 && (c.legs[0].turn || c.legs[0].track.length - c.s < 27); i++) t.step(1 / 30, me(), null);
    const [x, z] = [c.x + Math.sin(c.heading) * 18, c.z + Math.cos(c.heading) * 18]; let least = 9; run(t, 2.5, me(x, z, { y: x * 0.05 + 6 }), () => { least = Math.min(least, c.v); }); expect(least).toBeGreaterThan(2); expect(c.why).not.toMatchObject({ long: 0.3 });
  });
  it('carry on into the next square from where they are', () => {
    const t = makeTraffic(TRAFFIC, dice(5)); t.enter(town()); run(t, 20, me()); const before = t.cars.map((c: any) => [c, c.x, c.z, c.heading]);
    const next = { ...town(), graph: buildRoadGraph(roads.map((r) => ({ ...r, points: r.points.map(([x, z]) => [x - 40, z]) })), 500, { side: 'right' }) }; t.enter(next, [-40, 0, 0], plan(next));
    expect(t.cars.length).toBeGreaterThan(TRAFFIC.cars / 2); for (const [c, x, z, h] of before) if (t.cars.includes(c)) { expect(Math.hypot(c.x - x + 40, c.z - z)).toBeLessThan(1.7); expect(Math.abs(Math.sin(c.heading - h))).toBeLessThan(0.5); }
  });
});

describe('people', () => {
  it('go round whoever stands in their way, and past each other, without stopping for good', () => {
    // someone stands on every other pavement, in the very line people walk along
    const where = town(), ways = plan(where), next = dice(5), still: any[] = [];
    for (const w of ways.walks) if (next() < 0.5) { const tr = track(w.pts), d = 5 + next() * Math.max(0, tr.length - 10), a = placeOn(tr, d), b = placeOn(tr, d + 0.5), side = (next() - 0.5) * 0.8; still.push({ x: a[0] + (b[1] - a[1]) * 2 * side, z: a[1] - (b[0] - a[0]) * 2 * side, y: a[0] * 0.05, heading: next() * 6, v: 0 }); }
    expect(still.length).toBeGreaterThan(20);
    const t = makeTraffic({ ...TRAFFIC, cars: 0, people: 60, peopleNear: 0, peopleFar: 240, peopleGone: 400, peopleFull: Infinity }, dice(11)); t.enter({ ...where, still }, null, ways);
    let through = 0, each = 0, seen = 0, speed = 0; const close = (x: number, z: number) => x < 0.3 && x > -0.3 && x * x + z * z < 0.09;   // (nearer than 0.3 m; millions of pairs, for which Math.hypot took a quarter of the test's time)
    run(t, 300, me(44, 40), () => { const P = t.people; for (let a = 0; a < P.length; a++) { seen++; speed += P[a].v; const { x, z } = P[a]; for (const o of still) if (close(x - o.x, z - o.z)) through++; for (let b = a + 1; b < P.length; b++) if (close(x - P[b].x, z - P[b].z)) each++; } });
    expect(t.people.length).toBeGreaterThan(30); expect(seen).toBeGreaterThan(200000);
    expect(through / seen, 'walking through someone who stands').toBeLessThan(2e-5); expect(each / seen, 'walking through each other').toBeLessThan(5e-5);   // (before: about 2e-3 and 2e-4)
    expect(speed / seen).toBeGreaterThan(1.05);                              // and nobody is held up by it
  }, 60_000);   // five minutes of walking, sixty people: 8 to 14 seconds of work on GitHub's machines
  it('walk on the pavements, step aside, and are never walked through', () => {
    const t = makeTraffic({ ...TRAFFIC, cars: 0 }, dice(7)); t.enter(town()); run(t, 120, me(), () => { for (const p of t.people) { const to = Math.min(...[-160, -80, 0, 80, 160].flatMap((a) => [Math.abs(p.x - a), Math.abs(p.z - a)])); expect(to).toBeGreaterThan(2.6); } });
    expect(t.people.length).toBe(TRAFFIC.people); const p = t.people[0], at = me(p.x + Math.sin(p.heading) * 3, p.z + Math.cos(p.heading) * 3); expect(t.blocks(p.x, p.z, p.y, at)).toBe(true); expect(t.blocks(at.x, at.z, p.y, at)).toBe(false);
    run(t, 6, at, () => expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeGreaterThan(0.4));
  });
  it('are few on a small device, and nobody where there are no streets', () => {
    const t = makeTraffic(TRAFFIC_LITE, dice(1)); t.enter(town()); run(t, 10, me()); expect(t.cars.length).toBeLessThanOrEqual(3); expect(t.people.length).toBeLessThanOrEqual(4);
    const none = { ...town(), graph: buildRoadGraph([], 500), roads: [] }; t.enter(none); run(t, 5, me()); expect(t.cars.length + t.people.length).toBe(0); expect(track([[0, 0], [3, 4]]).length).toBe(5);
  });
});

// @ts-expect-error plain JavaScript
import { placesIn, sittingPlaces } from '../web/street/src/people.js';
describe('people and the roadway', () => {
  /** The class of the ground of the made-up town (surface.js): street 16 or lane 15 on a carriageway, pavement 12 beside it, a plaza 4, lots 0. */
  const kind = (x: number, z: number) => { let best = 0; for (const r of roads) { const [a, b] = r.points, dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < r.width / 2) return r.kind === 'lane' ? 15 : 16; if (d < r.width / 2 + r.sidewalk) best = 12; } return best || (Math.abs(x - 120) < 25 && Math.abs(z - 120) < 25 ? 4 : 0); };
  const road = (x: number, z: number) => kind(x, z) >= 14;
  it('nobody stands, and no walker stops, on a roadway in five minutes: streets with pavements, a lane without, a plaza', () => {
    const t = makeTraffic({ ...TRAFFIC, people: 60, peopleNear: 0, peopleFar: 240, peopleGone: 400, peopleFull: Infinity }, dice(11)), where = town('right', { kind }), who = me(44, 40, { v: 0 }); t.enter(where, null, plan(where));
    const places = placesIn(where, t.walks); expect(places.length).toBeGreaterThan(100); for (const p of places) expect(road(p.x, p.z), `${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false);
    const slow = new Map<any, number>(); let on = 0, deep = 0, seen = 0, worst = 0;
    run(t, 300, who, () => { for (const p of t.people) { seen++; if (!road(p.x, p.z)) { slow.delete(p); continue; } on++;
      if (![[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([a, b]) => !road(p.x + a, p.z + b))) deep++;
      const s = p.v < 0.2 ? (slow.get(p) || 0) + 1 / 30 : 0; slow.set(p, s); worst = Math.max(worst, s); } });
    expect(t.people.length).toBeGreaterThan(30); expect(seen).toBeGreaterThan(100000);
    expect(worst).toBeLessThan(1);          // (someone new has no speed yet for a moment)
    expect(deep).toBe(0);                   // nobody walks on a roadway, not along its edge either
    // and after walking on into the next square (the same streets, one block on): the same holds from the first moment
    const before = t.people.length; t.enter(where, [80, 0], plan(where)); who.x -= 80; expect(t.people.length).toBeGreaterThan(before * 0.4); slow.clear(); worst = 0; deep = 0;
    run(t, 60, who, () => { for (const p of t.people) { if (!road(p.x, p.z)) { slow.delete(p); continue; } if (![[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([a, b]) => !road(p.x + a, p.z + b))) deep++;
      const s = p.v < 0.2 ? (slow.get(p) || 0) + 1 / 30 : 0; slow.set(p, s); worst = Math.max(worst, s); } });
    expect(worst).toBeLessThan(1); expect(deep).toBe(0);
  }, 60000);
  it('walkers give those who stand, wait or sit a berth: ten minutes, every place taken, no pass under 0.45 m between middles', () => {
    const t = makeTraffic({ ...TRAFFIC, people: 36, peopleNear: 0, peopleFar: 240, peopleGone: 400, peopleFull: Infinity }, dice(5)), where = town('right', { kind }), who = me(44, 40, { v: 0 }); t.enter(where, null, plan(where));
    const places = placesIn(where, t.walks), cell = new Map<string, any[]>(); for (const p of places) { const k = `${Math.floor(p.x / 2)},${Math.floor(p.z / 2)}`; (cell.get(k) || cell.set(k, []).get(k)!).push(p); }
    let close = 0, least = 9; const kinds: Record<string, number> = {};
    run(t, 600, who, () => { for (const p of t.people) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of cell.get(`${Math.floor(p.x / 2) + a},${Math.floor(p.z / 2) + b}`) || []) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < 0.45) { close++; kinds[q.kind] = (kinds[q.kind] || 0) + 1; } least = Math.min(least, d); } });
    console.log(`walkers and those who stand: ${places.length} places, ${close} moments under 0.45 m`, kinds, `nearest ${least.toFixed(2)} m`);
    expect(close).toBe(0);
  }, 120000);
  it('the same ground offers the same places, looks and kinds in two squares cut from one town', () => {
    // streets every 80 m of a town larger than a square; each square shows what lies within 250 m of its own middle, and knows where the common origin is
    const cut = (mx: number, mz: number) => { const xs = []; for (let a = -800; a <= 800; a += 80) xs.push(a);
      const rs = [...xs.filter((a) => Math.abs(a - mx) < 245).map((a) => line('street', 7, 2.4, [a - mx, -250], [a - mx, 250])), ...xs.filter((a) => Math.abs(a - mz) < 245).map((a) => line('street', 7, 2.4, [-250, a - mz], [250, a - mz]))];
      const classOf = (x: number, z: number) => { let best = 0; for (const r of rs) { const [a, b] = r.points, d = a[0] === b[0] ? Math.abs(x - a[0]) : Math.abs(z - a[1]); if (d < 3.5) return 16; if (d < 5.9) best = 12; } return best; };
      const where = { graph: buildRoadGraph(rs, 500, { side: 'right' }), roads: rs, side: 'right', half: 250, origin: [mx, mz], ground: () => 0, walkable: () => true, kind: classOf, rail: () => false, signals: () => [], crossings: () => [], movers: [] };
      const city = { traverse: (f: (o: any) => void) => f({ userData: { seats: [{ x: 2 - mx, z: 10 - mz, rot: 0, wide: 1.5, up: 0.455 }, { x: 31 - mx, z: -52 - mz, rot: 1, wide: 1.3, up: 0.455 }], stops: [{ x: 12 - mx, z: 44 - mz, rot: 0.3 }] } }) };
      const all = placesIn(where, plan(where).walks, city), key = (p: any) => `${(p.x + mx).toFixed(2)},${(p.z + mz).toFixed(2)},${p.kind},${p.look.toFixed(6)},${(((p.heading % 6.2832) + 6.2832) % 6.2832).toFixed(3)}`;
      return { all, shared: (mx2: number, mz2: number) => new Set(all.filter((p: any) => Math.max(Math.abs(p.x), Math.abs(p.z)) < 150 && Math.max(Math.abs(p.x + mx - mx2), Math.abs(p.z + mz - mz2)) < 150).map(key)), sits: sittingPlaces(city, where).map(key).sort() }; };
    const a = cut(0, 0), b = cut(100, 0), c = cut(-37, 61);
    expect(a.sits.length).toBeGreaterThan(0); expect(b.sits).toEqual(a.sits); expect(c.sits).toEqual(a.sits);
    for (const [p, q, mp, mq] of [[a, b, [0, 0], [100, 0]], [a, c, [0, 0], [-37, 61]]] as any) { const one = p.shared(...mq), two = q.shared(...mp); expect(one.size).toBeGreaterThan(60); expect([...one].filter((k: string) => !two.has(k))).toEqual([]); expect([...two].filter((k: string) => !one.has(k))).toEqual([]); }
  });
});
