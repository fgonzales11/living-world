import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { FLIGHT, landingRoute, stepFlight, stepLanding } from '../web/street/src/flight.js';
// @ts-expect-error plain JavaScript
import { createAirspace } from '../web/street/src/airspace.js';
// @ts-expect-error plain JavaScript
import { makeRide } from '../web/street/src/ride.js';
// @ts-expect-error plain JavaScript
import { giveWay } from '../web/street/src/future-city.js';
import { nextTown } from '../web/src/street/walk.ts';

const box = (x0: number, z0: number, x1: number, z1: number) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** Level ground 500 m wide; decks: bridges 10 m wide that run along x at a height. */
const town = (o: { buildings?: any[]; decks?: { z: number; y: number }[]; solids?: any[]; hung?: number[]; raised?: any[]; ground?: (x: number, z: number) => number; roofs?: (x: number, z: number) => number } = {}) => {
  const decks = o.decks ?? [], ground = o.ground ?? (() => 0), on = (x: number, z: number, k: number) => { const hit = decks.map((d, i) => (Math.abs(z - d.z) < 5 ? i + 1 : 0)).filter(Boolean); return hit[k] ?? 0; }, spots: number[][] = [];
  const surface = { half: 250, heightAt: ground, groundAt: ground, wet: { at: () => false }, waterAt: () => NaN, grid: { index: (x: number, z: number) => spots.push([x, z]) - 1 }, deck: { data: new Proxy({}, { get: (_, i) => on(spots[+String(i)][0], spots[+String(i)][1], 0) }) }, deck2: { data: new Proxy({}, { get: (_, i) => on(spots[+String(i)][0], spots[+String(i)][1], 1) }) }, deckHeight: (id: number) => decks[id - 1].y, solids: { list: () => o.solids ?? [], byId: () => null, movers: [] } };
  return createAirspace({ surface, buildings: o.buildings ?? [], baseOf: () => 0, hung: o.hung, raised: o.raised, roofs: o.roofs ?? null });
};
type At = { x: number; y: number; z: number; struck?: boolean };
const go = (ride: any, input: object, seconds: number, at: At, air: any, each?: (at: At) => void) => { let struck = false; for (let t = 0; t < seconds; t += 1 / 60) { at = stepFlight(ride, input, 1 / 60, at, air); struck ||= Boolean(at.struck); each?.(at); } return { ...at, struck }; };
const up = (y: number): At => ({ x: 0, y, z: 0 });

describe('the space car in open air', () => {
  it('lifts off, holds its height, and goes to its top speed, faster with boost', () => {
    const air = town(), r = makeRide(0); let at = go(r, {}, 3, up(0), air); expect(at.y).toBeGreaterThan(FLIGHT.hover - 0.1); expect(at.y).toBeLessThan(FLIGHT.hover + 0.6);
    at = go(r, { lift: 1 }, 5, at, air); expect(at.y).toBeGreaterThan(30); at = go(r, {}, 3, at, air); const high = at.y; at = go(r, { throttle: 1 }, 7, at, air); expect(at.y).toBeCloseTo(high, 1); expect(r.v).toBeCloseTo(FLIGHT.top, 0); expect(at.z).toBeGreaterThan(60);
    go(r, { throttle: 1, boost: true }, 4, { ...at, z: -200 }, air); expect(r.v).toBeGreaterThan(FLIGHT.top + 6); expect(r.v).toBeLessThanOrEqual(FLIGHT.boost);
  });
  it('turns to the right for right and banks into it, also on the spot', () => {
    const air = town(), r = makeRide(0), still = makeRide(1); go(r, { throttle: 1 }, 2, up(40), air); const at = go(r, { throttle: 1, steer: 1 }, 1, up(40), air); expect(at.x).toBeLessThan(0); expect(r.lean).toBeGreaterThan(0.2); expect(r.lean).toBeLessThanOrEqual(FLIGHT.bank);
    go(still, { steer: 1 }, 1, up(40), air); expect(still.heading).toBeLessThan(0.4);
  });
  it('sinks no lower than it hovers, follows a hill, and has a ceiling', () => {
    const hill = (x: number, z: number) => 40 * Math.exp(-((z - 90) ** 2) / 1800), air = town({ ground: hill }), r = makeRide(0); let at = go(r, { lift: -1 }, 8, up(30), air); expect(at.y).toBeGreaterThan(FLIGHT.hover - 0.4);
    at = go(r, { throttle: 1 }, 10, at, air, (p) => expect(p.y).toBeGreaterThanOrEqual(hill(p.x, p.z) - 0.01)); expect(at.z).toBeGreaterThan(100);
    at = go(makeRide(0), { lift: 1, boost: true }, 60, up(10), air); expect(at.y).toBeLessThan(40 + FLIGHT.ceiling + 15);
  });
  it('eases off while the streets ahead are being built, and stops at the edge of what there is', () => {
    const air = town(), r = makeRide(0); go(r, { throttle: 1 }, 4, up(40), air); go(r, { throttle: 1, limit: 7 }, 2, up(40), air); expect(r.v).toBeCloseTo(7, 0);
    const at = go(makeRide(0), { throttle: 1, boost: true }, 14, { x: 0, y: 40, z: 100 }, air); expect(at.z).toBeLessThan(250);
  });
});

describe('what it can run into', () => {
  const block = { rings: [box(-20, 40, 20, 70)], height: 30 };
  it('never enters a building, at any speed or angle, and flies over it', () => {
    const inside = (p: At, m = 0) => p.x > -20 + m && p.x < 20 - m && p.z > 40 + m && p.z < 70 - m && p.y < 30;
    for (const heading of [0, 0.2, -0.35, 0.5]) for (const boost of [false, true]) { const air = town({ buildings: [block] }), r = makeRide(heading); go(r, { throttle: 1, boost }, 12, up(12), air, (p) => expect(inside(p, -1)).toBe(false)); }
    const at = go(makeRide(0), { throttle: 1 }, 7, up(33), town({ buildings: [block] })); expect(at.z).toBeGreaterThan(90); expect(at.y).toBeGreaterThanOrEqual(30);
  });
  it('glances off a wall met at a small angle and is stopped by one met head on', () => {
    const wall = { rings: [box(8, -200, 30, 200)], height: 60 }, r = makeRide(0.2), at = go(r, { throttle: 1 }, 6, up(15), town({ buildings: [wall] })); expect(at.z).toBeGreaterThan(60); expect(at.x).toBeLessThan(8); expect(r.v).toBeGreaterThan(12);
    expect(go(makeRide(0), { throttle: 1 }, 5, up(12), town({ buildings: [block] })).struck).toBe(true);
  });
  it('comes down on a roof, not into it, and into a courtyard, which is open', () => {
    const court = { rings: [box(-30, -30, 30, 30), box(-12, -12, 12, 12)], height: 20 }, air = town({ buildings: [court, block] }); expect(go(makeRide(0), { lift: -1 }, 9, up(35), air).y).toBeLessThan(3);
    const on = go(makeRide(0), { lift: -1 }, 9, { x: 0, y: 45, z: 55 }, air); expect(on.y).toBeGreaterThan(30); expect(on.y).toBeLessThan(33);
  });
  it('knows what stands on a roof when it has been seen from above', () => {
    const air = town({ buildings: [block], roofs: (x, z) => (Math.abs(x) < 5 && Math.abs(z - 55) < 5 ? 38 : 30) }); expect(air.floor(0, 55, 60)).toBe(38); expect(air.floor(12, 55, 60)).toBe(30); expect(air.clear(0, 32, 55, 0)).toBe(false); expect(air.clear(-14, 32, 55, 0)).toBe(true);
  });
  it('passes under a bridge and over it, and not through its deck', () => {
    const decks = [{ z: 60, y: 14 }], through = (p: At) => expect(Math.abs(p.z - 60) < 5 && p.y > 12.6 && p.y < 13.9).toBe(false);
    const under = go(makeRide(0), { throttle: 1 }, 6, up(5), town({ decks }), through); expect(under.z).toBeGreaterThan(80); expect(under.y).toBeLessThan(8);
    const over = go(makeRide(0), { throttle: 1 }, 6, up(18), town({ decks }), through); expect(over.z).toBeGreaterThan(80); expect(over.y).toBeGreaterThan(14);
    const rising = go(makeRide(0), { lift: 1 }, 4, { x: 0, y: 4, z: 60 }, town({ decks }), through); expect(rising.y).toBeLessThan(12.5);
  });
  it('is kept from the cables of a bridge, a railway on a viaduct and a lamp post, and clears them higher up', () => {
    const cable = town({ hung: [-40, 20, 50, 40, 20, 50, 0, 24, 50.4] }); expect(cable.clear(0, 21, 50, 0)).toBe(false); expect(cable.clear(0, 10, 50, 0)).toBe(true); expect(cable.clear(0, 27, 50, 0)).toBe(true);
    const rail = town({ raised: [{ points: [[-50, 0], [50, 0]], ys: [7, 7], lift: [6.4, 6.4] }] }); expect(rail.clear(0, 8, 0, 0)).toBe(false); expect(rail.clear(0, 1, 0, 0)).toBe(true); expect(rail.clear(0, 15, 0, 0)).toBe(true);
    const post = town({ solids: [{ id: 0, kind: 'circle', x: 0, z: 1, r: 0.1, base: 0, top: Infinity, type: 'lamp' }] }); expect(post.clear(0, 2, 0, 0)).toBe(false); expect(post.clear(0, 9, 0, 0)).toBe(true);
  });
  it('sees how far the eye may stand behind it', () => {
    const air = town({ buildings: [block] }); expect(air.sight([0, 15, 80], [0, 15, 60])).toBeLessThan(10); expect(air.sight([0, 40, 80], [0, 40, 60])).toBeCloseTo(20);
  });
});

describe('landing by itself', () => {
  it('rises over what is in between and stands where it was to, turned as it was to', () => {
    const block = { rings: [box(-20, 10, 20, 40)], height: 25 }, air = town({ buildings: [block] }), r = makeRide(0), to: any = [0, 0, 60, 1.2]; let at: any = up(12), n = 0;
    while (!at.done && n++ < 60 * 40) { at = stepLanding(r, to, 1 / 60, at, air); expect(at.x > -20 && at.x < 20 && at.z > 10 && at.z < 40 && at.y < 25).toBe(false); }
    expect(at.done).toBe(true); expect(n / 60).toBeLessThan(28); expect([at.x, at.y, at.z]).toEqual([0, 0, 60]); expect(Math.abs(r.heading - 1.2)).toBeLessThan(0.13); expect(r.v).toBe(0);
  });
  it('goes out from under a bridge or a railway before it climbs, and through neither', () => {
    const rail = [{ points: [[-90, 0], [90, 0]], ys: [9, 9], lift: [8, 8] }], cases: [any, At, number[], number][] = [[town({ decks: [{ z: 0, y: 14 }] }), up(5), [0, 0, 15, 0], 0], [town({ decks: [{ z: 0, y: 14 }] }), up(5), [30, 0, 40, 2], 1.5], [town({ raised: rail }), up(3), [-10, 0, 30, 1], 0.8], [town({ decks: [{ z: 0, y: 14 }] }), { x: 0, y: 9, z: 3 }, [0, 0, -25, 3], -2]];
    for (const [air, from, to, heading] of cases) {
      const r = makeRide(heading); let at: any = from, n = 0; while (!at.done && n++ < 60 * 60) { at = stepLanding(r, to, 1 / 60, at, air); expect(air.body(at.x, at.y, at.z, r.heading)).toBeNull(); }
      expect(at.done).toBe(true); expect([at.x, at.y, at.z]).toEqual(to.slice(0, 3));
    }
  });
  it('says so when there is no way out upwards', () => { const air = town({ decks: Array.from({ length: 50 }, (_, i) => ({ z: (i - 25) * 9, y: 14 })) }); expect(landingRoute(makeRide(0), [0, 0, 180, 0], up(5), air)).toBeNull(); });
  it('touches down gently', () => { const r = makeRide(0), to: any = [0, 0, 0, 0]; let at: any = up(40), last = at, n = 0; while (!at.done && n++ < 3000) { last = at; at = stepLanding(r, to, 1 / 60, at, town()); } expect(at.done).toBe(true); expect((last.y - at.y) * 60).toBeLessThan(2.2); });
});

describe('those it meets', () => {
  it('let it by on the side they are on, and stay out of the streams above and below', () => {
    for (const over of [-3, -1, 0, 1, 3]) { const way = over >= 0 ? 1 : -1; expect(Math.abs(over + giveWay(0, over, way))).toBeGreaterThan(3); expect(Math.abs(giveWay(0, over, way))).toBeLessThanOrEqual(3.5); } expect(giveWay(40, 0, 1)).toBe(0);
  });
  it('asks for the next streets sooner the faster it goes', () => { expect(nextTown(0, 0, [34, 0], 250, 9, true)).not.toBeNull(); expect(nextTown(-200, 0, [14, 0], 250, 9, true)).toBeNull(); });
});
