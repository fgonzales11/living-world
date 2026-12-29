/** Planes over the street (web/src/street/sightline.ts): where one is, whether it can be seen, and what is said of it. */
import { describe, expect, it } from 'vitest';
import type { Entity } from '../shared/model.ts';
import { livery } from '../web/src/live/liveries.ts';
import { makeFrame } from '../web/src/stream/frame.ts';
import { drawn, hidden, onShell, SHELL, spotOf, tell, wayTo, type Wall } from '../web/src/street/sightline.ts';

const f = makeFrame(40, -105, 1), eye = { x: 0, y: 1.7, z: 0 };
const plane = (o: Partial<Entity> = {}, props: Entity['props'] = {}): Entity => ({ id: 'aircraft:1', kind: 'aircraft', source: 'aircraft', basis: 'observed', label: 'United 523', lat: 40, lon: -105, alt: 2600, heading: 90, speed: 100, t: 0, props, ...o }) as Entity;

describe('where a plane is', () => {
  it('counts its height from the ground of a high town, and goes on as it was heard', () => {
    const p = spotOf(plane({}, { vr: -5 }), f, 1600, 10);
    expect(p.x).toBeCloseTo(1000); expect(p.z).toBeCloseTo(0); expect(p.y).toBeCloseTo(950);
    expect(spotOf(plane({ heading: 0 }), f, 1600, 10).z).toBeCloseTo(-1000);            // north is where z grows less
  });
  it('is not carried on for ever, nor back', () => { expect(spotOf(plane(), f, 0, 900).x).toBeCloseTo(2500); expect(spotOf(plane(), f, 0, -9).x).toBeCloseTo(0); });
  it('is drawn nearer and as much smaller when it is far, and in its own place when it is near', () => {
    const far = onShell({ x: 12000, y: 9001.7, z: 0 }, eye); expect(far.far).toBeCloseTo(15000); expect(Math.hypot(far.x, far.y - 1.7, far.z)).toBeCloseTo(SHELL); expect(40 * far.k / SHELL).toBeCloseTo(40 / 15000); expect(far.y - 1.7).toBeCloseTo(far.x * 0.75);
    expect(onShell({ x: 500, y: 300, z: 20 }, eye)).toMatchObject({ x: 500, y: 300, z: 20, k: 1 });
  });
});

describe('whether it can be seen', () => {
  const house: Wall = { top: 20, ring: [[30, -10], [40, -10], [40, 10], [30, 10]] };
  it('is hidden by a house before it, and not by one behind, beside or below the line of sight', () => {
    expect(hidden({ x: 5000, y: 1000, z: 0 }, eye, [house])).toBe(true); expect(hidden({ x: -5000, y: 1000, z: 0 }, eye, [house])).toBe(false);
    expect(hidden({ x: 0, y: 1000, z: 5000 }, eye, [house])).toBe(false); expect(hidden({ x: 5000, y: 4000, z: 0 }, eye, [house])).toBe(false);
  });
  it('is hidden at the horizon', () => { expect(hidden({ x: 28000, y: 120, z: 0 }, eye, [])).toBe(true); expect(hidden({ x: 28000, y: 900, z: 0 }, eye, [])).toBe(false); });
});

describe('what is said of it', () => {
  it('names the flight, its make, its route and where to look', () => {
    expect(wayTo({ x: 0, y: 0, z: -9 }, eye)).toBe('north'); expect(wayTo({ x: -9, y: 0, z: 0 }, eye)).toBe('west'); expect(wayTo({ x: 9, y: 0, z: 9 }, eye)).toBe('southeast');
    expect(tell(plane({ alt: 1000 }, { typeName: 'Airbus A320', from: 'Denver', to: 'Boston' }), { x: 3000, y: 1000, z: 0 }, eye)).toEqual({ name: 'United 523', more: 'Airbus A320 · Denver to Boston · 3,300 ft · 3.2 km to the east' });
  });
  it('says what it is doing rather than its route, and does not say the make of a private plane twice', () => {
    expect(tell(plane({ label: 'Cessna 172' }, { typeName: 'Cessna 172', phase: 'Landing at BOS, runway 27', from: 'A', to: 'B' }), { x: 0, y: 700, z: -14000 }, eye).more).toBe('Landing at BOS, runway 27 · 8,500 ft · 14 km to the north');
  });
  it('knows the colour of an airline', () => { expect(livery('KLM982')).toBe('#2f9fd0'); expect(livery('N123')).toBeUndefined(); });
});

describe('which are drawn when there are many', () => {
  const at = (id: string, far: number, onGround = false) => ({ far, e: { id, props: { onGround } } }), ids = (l: { e: { id: string } }[]) => l.map((t) => t.e.id);
  it('does not let planes parked at an airport take the place of one in the air', () => {
    const parked = Array.from({ length: 30 }, (_, i) => at(`g${i}`, 3000 + i, true)), close = Array.from({ length: 30 }, (_, i) => at(`c${i}`, 1000 + i, true));
    expect(ids(drawn([...parked, at('air', 5000)], 30e3, 30, null))).toEqual(['air']); expect(ids(drawn([...close, at('air', 5000)], 30e3, 30, null))[0]).toBe('air');
  });
  it('always draws the one being watched', () => { const air = Array.from({ length: 40 }, (_, i) => at(`a${i}`, 1000 + i)), l = ids(drawn(air, 30e3, 30, 'a39')); expect(l).toHaveLength(30); expect(l[0]).toBe('a39'); });
});
