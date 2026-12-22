import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JavaScript
import { RIDE, makeRide, stepRide } from '../web/street/src/ride.js';
// @ts-expect-error plain JavaScript
import { streetAt, streetGrain } from '../web/street/src/style/code-look.js';
// @ts-expect-error plain JavaScript
import { signPlaces } from '../web/street/src/code-signs.js';
import { nextTown, readStart } from '../web/src/street/walk.ts';

const go = (ride: any, input: object, seconds: number, at = { x: 0, z: 0 }, free: (x: number, z: number) => boolean = () => true) => { let hit = false; for (let t = 0; t < seconds; t += 1 / 60) { const r = stepRide(ride, input, 1 / 60, at, free); at = { x: r.x, z: r.z }; hit ||= r.struck; } return { ...at, hit }; };

describe('the motorcycle of the Matrix streets', () => {
  it('goes the way it faces, up to its top speed, and faster with boost', () => {
    const r = makeRide(0), at = go(r, { throttle: 1 }, 8); expect(at.z).toBeGreaterThan(60); expect(Math.abs(at.x)).toBeLessThan(1e-6); expect(r.v).toBeCloseTo(RIDE.top, 0);
    go(r, { throttle: 1, boost: true }, 8); expect(r.v).toBeGreaterThan(RIDE.top + 3); expect(r.v).toBeLessThanOrEqual(RIDE.boost);
  });
  it('steers right to the right and leans into it, and does not turn on the spot', () => {
    const r = makeRide(0); go(r, { throttle: 1 }, 1); const at = go(r, { throttle: 1, steer: 1 }, 0.6); expect(at.x).toBeLessThan(0); expect(r.lean).toBeGreaterThan(0.1);   // facing +z, right is -x
    const still = makeRide(1); go(still, { steer: 1 }, 2); expect(still.heading).toBe(1);
  });
  it('brakes to a stand, then backs up slowly', () => {
    const r = makeRide(0); go(r, { throttle: 1 }, 3); go(r, { stop: true }, 1.5); expect(r.v).toBe(0); go(r, { throttle: -1 }, 3); expect(r.v).toBeCloseTo(-RIDE.reverse);
  });
  it('stops at a wall instead of passing through it, at any speed, and can leave again', () => {
    const r = makeRide(0), wall = (_: number, z: number) => z < 40; const at = go(r, { throttle: 1, boost: true }, 9, undefined, wall);
    expect(at.z).toBeLessThan(40); expect(at.hit).toBe(true); expect(go(r, { throttle: -1 }, 3, at, wall).z).toBeLessThan(at.z - 1);
  });
  it('glances off a wall it meets at a small angle', () => {
    const r = makeRide(0.2), at = go(r, { throttle: 1 }, 6, undefined, (x) => x < 4); expect(at.hit).toBe(false); expect(at.z).toBeGreaterThan(40); expect(at.x).toBeLessThan(4);
  });
});

describe('the look', () => {
  const roads = [{ kind: 'street', points: [[-100, 0], [100, 0]] }, { kind: 'street', points: [[50, -40], [50, 40]] }, { kind: 'rail', points: [[0, 5], [90, 60]] }];
  it('finds the way the nearest street runs, whichever way it was drawn, and leaves railways out', () => {
    expect(streetAt(roads, 0, 4)).toEqual([1, 0]); expect(streetAt([{ points: [[100, 0], [-100, 0]] }], 0, 4).map(Math.abs)).toEqual([1, 0]); expect(Math.abs(streetAt(roads, 52, 30)[1])).toBe(1); expect(streetAt([], 0, 0, [0, 1])).toEqual([0, 1]);
    expect(streetGrain(roads).map((v: number) => Math.round(Math.abs(v) * 100) / 100)).toEqual([1, 0]); expect(streetGrain([])).toEqual([1, 0]);
  });
  it('hangs signs only on tall, wide fronts, apart from each other and always the same', () => {
    const lots = Array.from({ length: 80 }, (_, i) => ({ index: i, front: { x: i * 5, z: 0, nx: 0, nz: 1, dx: 1, dz: 0, len: 8, y: 0 } })), b = lots.map((_, i) => ({ height: i % 2 ? 12 : 4 })), p = signPlaces(lots, b);
    expect(p.length).toBeGreaterThan(5); expect(p).toEqual(signPlaces(lots, b)); for (const a of p) for (const c of p) if (a !== c) expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeGreaterThanOrEqual(9);
    expect(signPlaces([{ index: 0, front: null }], b)).toEqual([]);
  });
});

describe('entering from the map', () => {
  it('makes the Matrix streets a wet night, and leaves the others at the hour of the map', () => {
    expect(readStart('?at=1,2&hour=9&weather=snow&basemap=matrix')).toMatchObject({ matrix: true, hour: 22, weather: 'after' });
    for (const b of ['', '&basemap=holo', '&basemap=natural']) expect(readStart('?at=1,2&hour=9&weather=snow' + b)).toMatchObject({ matrix: false, hour: 9, weather: 'snow' });
    expect(readFileSync('web/src/ui/enter.ts', 'utf8')).toContain("engine.basemap === 'matrix'");
  });
  it('fetches the next square sooner for a motorcycle', () => { expect(nextTown(140, 0, 250)).toBe('stay'); expect(nextTown(140, 0, 250, true)).toBe('fetch'); expect(nextTown(240, 0, 250, true)).toBe('cross'); });
});
