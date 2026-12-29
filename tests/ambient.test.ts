import { describe, expect, it } from 'vitest';
import { dwell, inTurn, pickPlane, Programme, type Now, type Shot, type Spot } from '../web/src/ui/ambient.ts';

const SPOTS: Spot[] = [['The city', {}], ['A bridge', {}, 'Opened in 1937.'], ['A tower', {}, 'The tallest here.']];
/** A programme over a world in which these things are there now. */
const over = (now: Partial<Record<Now, string[]>>, spots = SPOTS) => new Programme(inTurn(spots), (k, seen) => now[k]?.find((id) => !seen.includes(id)) ?? null, () => 0.5);
const said = (s: Shot | null) => (!s ? 'nothing' : s.k === 'spot' ? s.i : s.id);

describe('what ambient mode shows', () => {
  it('goes through the landmarks with a text first, then the plain views, and round again', () => {
    expect(inTurn(SPOTS).map((s) => s[0])).toEqual(['A bridge', 'A tower', 'The city']); const p = over({}); expect([1, 2, 3, 4].map(() => said(p.next()))).toEqual([0, 1, 2, 0]);
  });
  it('shows something live after each landmark, and not the same kind twice when there is another', () => {
    const p = over({ plane: ['p1', 'p2', 'p3'], boat: ['b1', 'b2', 'b3'] }); expect([1, 2, 3, 4, 5, 6, 7].map(() => said(p.next()))).toEqual([0, 'p1', 1, 'b1', 2, 'p2', 0]);
  });
  it('does not keep coming back to the only plane there is', () => { const p = over({ plane: ['p1'] }); expect([1, 2, 3, 4, 5].map(() => said(p.next()))).toEqual([0, 'p1', 1, 2, 0]); });
  it('goes back over what was shown, passing by what has gone, and on from there', () => {
    const p = over({ plane: ['p1', 'p2'] }); for (let i = 0; i < 5; i++) p.next(); expect(p.here).toEqual({ k: 'spot', i: 2 }); expect(p.canBack).toBe(true);
    expect(said(p.back(() => false))).toBe(1); expect(said(p.back(() => true))).toBe('p1'); expect(said(p.next())).toBe(1);
  });
  it('cannot go back from the first', () => { const p = over({}); p.next(); expect(p.canBack).toBe(false); expect(p.back(() => true)).toBeNull(); expect(said(p.here)).toBe(0); });
  it('has nothing to show where there are neither views nor anything live', () => { expect(over({}, []).next()).toBeNull(); expect(said(over({ boat: ['b1'] }, []).next())).toBe('b1'); });
  it('gives a longer text longer to be read', () => { const s: Shot = { k: 'spot', i: 0 }; expect(dwell(s, 'x'.repeat(250))).toBeGreaterThan(dwell(s, 'x'.repeat(40))); });
});

describe('the plane it follows', () => {
  const t = (id: string, x: number, y: number, props = {}, kind = 'aircraft') => ({ kind, x, y, z: 0, e: { id, props } }) as any;
  it('is one in the air over the map, best one landing', () => {
    expect(pickPlane([t('a', 100, 3000), t('b', 6000, 700), t('c', 9000, 900, { phase: 'Landing at SFO, runway 28R' })], 12000)?.e.id).toBe('c');
    expect(pickPlane([t('a', 100, 3000), t('b', 6000, 700)], 12000)?.e.id).toBe('b');
  });
  it('is none when all are parked, past the edge or not planes', () => { expect(pickPlane([t('a', 0, 0, { onGround: true }), t('b', 20000, 500), t('c', 0, 200, {}, 'helicopter')], 12000)).toBeNull(); });
});
