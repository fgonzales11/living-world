import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JavaScript
import { RIDE, RIDES, fits, makeRide, stepRide } from '../web/street/src/ride.js';
// @ts-expect-error plain JavaScript
import { streetAt, streetGrain } from '../web/street/src/style/code-look.js';
// @ts-expect-error plain JavaScript
import { signPlaces } from '../web/street/src/code-signs.js';
// @ts-expect-error plain JavaScript
import { easeJunctions } from '../web/street/src/surface.js';
// @ts-expect-error plain JavaScript
import { finish, flatNormals } from '../web/street/src/steps.js';
// @ts-expect-error plain JavaScript
import { chances, walkEven } from '../web/street/src/geo.js';
import { easeOff, nextTown, readStart } from '../web/src/street/walk.ts';

const go = (ride: any, input: object, seconds: number, at = { x: 0, z: 0 }, free: (x: number, z: number) => boolean = () => true, c: any = RIDE) => { let hit = false; for (let t = 0; t < seconds; t += 1 / 60) { const r = stepRide(ride, input, 1 / 60, at, free, c); at = { x: r.x, z: r.z }; hit ||= r.struck; } return { ...at, hit }; };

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
  it('eases off to a lower limit without braking hard, and picks up again after it', () => {
    const r = makeRide(0); go(r, { throttle: 1 }, 8); const before = r.v; go(r, { throttle: 1, limit: 8 }, 1 / 60); expect(before - r.v).toBeLessThan(0.3);
    go(r, { throttle: 1, limit: 8 }, 6); expect(r.v).toBeCloseTo(8, 0); go(r, { throttle: 1 }, 8); expect(r.v).toBeCloseTo(RIDE.top, 0);
  });
});

describe('the car and the horse', () => {
  it('turn as they are: the horse on the spot, the car only while it rolls and in a wider bow', () => {
    const horse = makeRide(0), car = makeRide(0); go(horse, { steer: 1 }, 1, undefined, undefined, RIDES.horse); go(car, { steer: 1 }, 1, undefined, undefined, RIDES.car);
    expect(horse.heading).toBeLessThan(-0.5); expect(car.heading).toBe(0); expect(RIDES.car.radius).toBeGreaterThan(RIDES.motorcycle.radius);
  });
  it('gallops with Shift, slower than the machines', () => {
    const r = makeRide(0); go(r, { throttle: 1 }, 8, undefined, undefined, RIDES.horse); expect(r.v).toBeCloseTo(RIDES.horse.top, 0);
    go(r, { throttle: 1, boost: true }, 8, undefined, undefined, RIDES.horse); expect(r.v).toBeCloseTo(RIDES.horse.boost, 0); expect(r.v).toBeLessThan(RIDE.top);
  });
  it('lets the horse and the motorcycle through a passage that is too narrow for the car, and stops the car before its nose is in a wall', () => {
    const alley = (x: number) => Math.abs(x) < 0.6; expect(fits(RIDES.motorcycle, 0, 0, 0, 0, alley)).toBe(true); expect(fits(RIDES.horse, 0, 0, 0, 0, alley)).toBe(true); expect(fits(RIDES.car, 0, 0, 0, 0, alley)).toBe(false);
    const at = go(makeRide(0), { throttle: 1 }, 8, undefined, (_, z) => z < 40, RIDES.car); expect(at.hit).toBe(true); expect(at.z + RIDES.car.reach).toBeLessThanOrEqual(40.01); expect(at.z).toBeGreaterThan(36);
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
  it('asks for the next square early enough to ride on without a stop', () => {
    const v = 20, takes = 9; let x = 0; while (!nextTown(x, 0, [v, 0], 250, takes, true)) x += 1; expect((250 - x) / v).toBeGreaterThan(takes);
    expect(nextTown(0, 0, [0, 0], 250, takes, true)).toBeNull();
  });
  it('eases off, and never stops, while the streets ahead are not ready', () => { expect(easeOff(200)).toBe(Infinity); expect(easeOff(80)).toBeLessThan(20); expect(easeOff(0)).toBe(7); });
});

describe('roads on a hill', () => {
  // two level roads crossing on a slope, one a metre above the other
  const n = 61, step = 2, half = 60, paved = new Uint8Array(n * n), heights = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const i = r * n + c, across = Math.abs(r - 30) <= 3, along = Math.abs(c - 30) <= 3; paved[i] = across || along ? 1 : 0; heights[i] = across ? 0 : along ? 1 + Math.abs(r - 30) * 0.2 : 3; }
  const steepest = (h: Float32Array) => { let m = 0; for (let r = 20; r <= 40; r++) for (let c = 28; c <= 32; c++) m = Math.max(m, Math.abs(h[r * n + c] - h[(r + 1) * n + c])); return m; };
  it('meet without a step, and stay as they were away from the meeting', () => {
    const was = heights.slice(), now = heights.slice(); finish(easeJunctions(now, n, step, half, paved, [[0, 0, 7]]));
    expect(steepest(was)).toBeGreaterThan(1.5); expect(steepest(now)).toBeLessThan(steepest(was) * 0.4); expect(now[2 * n + 30]).toBe(was[2 * n + 30]); expect(now[30 * n + 2]).toBe(was[30 * n + 2]);
    const none = heights.slice(); finish(easeJunctions(none, n, step, half, paved, [])); expect(none).toEqual(heights);
  });
});

describe('building in steps', () => {
  it('gives the same town as building it at once', () => {
    function* job() { let sum = 0; for (let i = 1; i < 5; i++) { sum += i; yield; } return sum; } expect(finish(job())).toBe(10);
    expect([...finish(flatNormals([0, 0, 0, 0, 0, 1, 1, 0, 0]))]).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0]);
  });
});

describe('streets shared by two squares', () => {
  it('have their lamps and trees in the same places in both', () => {
    const line = [[-150, 20], [150, 60]], move = [-90, 12], len = Math.hypot(300, 40), d = [300 / len, 40 / len];
    // the same street from the next square: another middle, and cut off elsewhere
    const other = [[-150 + d[0] * 37, 20 + d[1] * 37], [150 + d[0] * 60, 60 + d[1] * 60]].map(([x, z]) => [x + move[0], z + move[1]]);
    const a = walkEven(line, 25, [0, 0]).map(([x, z, , , , n]: number[]) => [x, z, n]), b = walkEven(other, 25, [-move[0], -move[1]]).map(([x, z, , , , n]: number[]) => [x - move[0], z - move[1], n]);
    let shared = 0; for (const p of b) { const q = a.find((o: number[]) => o[2] === p[2]); if (q) { shared++; expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(0.01); } } expect(shared).toBeGreaterThan(8);
    expect(chances([0, 0])(30, 40)()).toBe(chances([-90, 12])(120, 28)());
  });
});
