import { describe, expect, it } from 'vitest';
import { away, board, feedOf, held, height, says, type Plane } from '../web/src/ui/flights.ts';

const mi = 1609.344;
const plane = (id: string, props: Record<string, unknown> = {}, o: { x?: number; z?: number; alt?: number; label?: string; kind?: Plane['kind'] } = {}): Plane => ({ kind: o.kind ?? 'aircraft', x: o.x ?? 0, z: o.z ?? 0, e: { id, label: o.label ?? id, alt: o.alt, props: props as Plane['e']['props'] } });
const ids = (l: Plane[]) => Object.fromEntries(board(l).map((g) => [g.id, g.rows.map((r) => r.id)]));

describe('the list of planes', () => {
  it('puts each plane in one group, and shows no empty ones', () => {
    expect(board([])).toEqual([]);
    const l = [plane('g', { onGround: true }), plane('o'), plane('d', { phase: 'Taking off from BOS, runway 9' }), plane('a', { phase: 'Landing at BOS, runway 4R' }), plane('h', {}, { kind: 'helicopter' }), plane('ship', {}, { kind: 'vessel' })];
    expect(board(l).map((g) => [g.name, g.rows.map((r) => r.id)])).toEqual([['Landing', ['a']], ['Taking off', ['d']], ['Overhead and nearby', ['h', 'o']], ['On the ground', ['g']]]);
  });
  it('knows the baked cities\' words for a runway too', () => { const [a, b] = board([plane('a', { phase: 'Landing runway 4R' }), plane('b', { phase: 'Departing runway 9' })]); expect([a.id, a.rows[0].where]).toEqual(['landing', 'Runway 4R · over the middle']); expect([b.id, b.rows[0].where]).toEqual(['leaving', 'Runway 9 · over the middle']); });
  it('lists the next to land first, and the rest of the sky by distance', () => { const L = { phase: 'Landing at BOS, runway 4R' }; expect(ids([plane('high', L, { alt: 900 }), plane('low', L, { alt: 90 }), plane('far', {}, { x: 9000, alt: 100 }), plane('near', {}, { z: -200, alt: 11000 })])).toEqual({ landing: ['low', 'high'], over: ['near', 'far'] }); });
  it('says what a row needs and nothing twice', () => {
    const [g] = board([plane('a', { phase: 'Landing at BOS, runway 4R', typeName: 'Boeing 737-800', from: 'Chicago (ORD)', to: 'Boston (BOS)', vr: -3.4 }, { label: 'United 523', alt: 975, x: 3 * mi, z: -3 * mi })]);
    expect(g.rows[0]).toEqual({ id: 'a', name: 'United 523', height: '3,200 ft, descending', what: 'Boeing 737-800 · Chicago (ORD) to Boston (BOS)', where: 'BOS, runway 4R · 4.2 mi northeast' });
    const [p] = board([plane('p', { typeName: 'Cessna 172' }, { label: 'Cessna 172' })])[0].rows; expect([p.what, p.height]).toEqual(['', '']);
    expect(board([plane('q', { type: 'A320', to: 'Boston (BOS)' })])[0].rows[0].what).toBe('A320 · to Boston (BOS)');
  });
  it('gives no height to a plane on the ground', () => expect(board([plane('a', { onGround: true, vr: 3 }, { alt: 5 })])[0].rows[0].height).toBe(''));
  it('rounds heights, and calls a slow drift level', () => { expect(height(undefined, 5)).toBe(''); expect(height(-12, 0)).toBe('0 ft'); expect(height(11000, 1.4)).toBe('36,100 ft'); expect(height(1000, 2)).toBe('3,300 ft, climbing'); });
  it('points the right way: z runs south', () => { expect(away(0, -2 * mi)).toBe('2.0 mi north'); expect(away(0, 12 * mi)).toBe('12 mi south'); expect(away(-9.97 * mi, 0)).toBe('10 mi west'); expect(away(100, 100)).toBe('over the middle'); });
  it('keeps its order while it is being pointed at, with new planes last', () => { const g = board([plane('a', {}, { x: 3000 }), plane('b', {}, { x: 2000 }), plane('c', {}, { x: 1000 }), plane('n', {}, { x: 500 })]); expect(g[0].rows.map((r) => r.id)).toEqual(['n', 'c', 'b', 'a']); expect(held(g, ['a', 'gone', 'b', 'c'])[0].rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'n']); expect(held(g, [])).toEqual(g); });
});

describe('what the list says of itself', () => {
  it('reads how the feed stands', () => { expect(feedOf(undefined)).toBe('asking'); for (const [s, f] of [['starting', 'asking'], ['ok', 'ok'], ['stale', 'down'], ['error', 'down'], ['dormant', 'none']] as const) expect(feedOf({ state: s })).toBe(f); expect(feedOf({ state: 'ok' }, false)).toBe('down'); });
  it('tells an empty sky from a feed that is silent or missing', () => {
    expect(says(1, 'ok', 'Boston')).toBe('1 plane over or near Boston now.'); expect(says(0, 'ok', 'Boston')).toMatch(/^No planes are reported over or near Boston just now/); expect(says(0, 'down', 'Boston')).toMatch(/not answering/); expect(says(3, 'down', 'Boston')).toMatch(/not answering.*last heard/); expect(says(0, 'none', 'Boston')).toMatch(/no plane feed on this site/); expect(says(0, 'asking', 'Boston')).toMatch(/^Asking/);
    expect(says(4, 'down', 'Boston', true)).toBe('4 planes over or near Boston at the time being played back.'); expect(says(0, 'ok', 'Boston', true)).toMatch(/recorded/);
  });
});
