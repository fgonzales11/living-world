import { describe, expect, it } from 'vitest';
import { bridges, carried, paintOf, rig, unsaid, type DeckPoint, type HungProp, type HungSpan, type Tall } from '../web/src/stream/cables.ts';
import { packHung, openHung } from '../web/src/stream/hung.ts';
// @ts-expect-error (plain JavaScript)
import { buildHung } from '../web/street/src/hung-bridges.js';
import { makeFrame } from '../web/src/stream/frame.ts';

type P2 = [number, number];
const box = (x: number, n: number, a: number, b: number): P2[] => [[x - a, n - b], [x + a, n - b], [x + a, n + b], [x - a, n + b]];
/** A bridge along x from -a to a, its deck 60 m up. */
const span = (a: number, o: Partial<HungSpan> = {}): HungSpan => ({ id: 's', kind: 'susp', name: 'Test Bridge', col: '', area: true, cut: false, pts: box(0, 0, a, 14), ...o });
const deck = (a: number, car = true): DeckPoint[] => Array.from({ length: Math.floor((2 * a) / 10) + 1 }, (_, i) => ({ x: -a + i * 10, n: 0, z: 60, hw: 12, ux: 1, un: 0, car }));
const tower = (x: number, top = 220, o: Partial<Tall> = {}): Tall => ({ id: 't' + x, top, whole: false, tower: true, col: '', pts: box(x, 0, 5, 18), ...o });
const prop = (x: number, o: Partial<HungProp> = {}): HungProp => ({ id: 'p' + x, h: 0, pylon: false, col: '', pts: box(x, 0, 5, 15), ...o });

describe('hung bridges', () => {
  it('hangs a cable between two towers, down to just over the deck, and anchors it on both sides', () => {
    const r = rig([span(1000)], [], [tower(-640), tower(640)], deck(1000))!, main = r.cables.filter((c) => c.main);
    expect(r.towers.map((t) => Math.round(t.x))).toEqual([-640, 640]); expect(main).toHaveLength(2); expect(r.cables).toHaveLength(6);
    for (const c of main) { const z = c.p.map((p) => p[2]); expect(z[0]).toBeGreaterThan(215); expect(Math.min(...z)).toBeGreaterThan(61); expect(Math.min(...z)).toBeLessThan(66); }
    for (const c of r.cables.filter((q) => !q.main)) expect(c.p[c.p.length - 1][2]).toBeLessThan(63);
    for (const [, , z0, z1] of r.hangers) { expect(z1).toBeGreaterThan(z0); expect(z0).toBeCloseTo(59.6); }
    expect(carried(r, 0, 0)).toBe(true); expect(carried(r, 0, 80)).toBe(false);
  });
  it('gives a cable-stayed bridge straight stays from each tower to the deck', () => {
    const r = rig([span(400, { kind: 'stay' })], [], [tower(-200, 160), tower(200, 160)], deck(400))!;
    expect(r.cables.length).toBeGreaterThan(30); expect(r.hangers).toHaveLength(0); for (const c of r.cables) { expect(c.p).toHaveLength(2); expect(c.p[0][2]).toBeGreaterThan(c.p[1][2]); expect(c.p[1][2]).toBeCloseTo(60.4); }
  });
  it('takes the supports of the widest gap for towers where the map has none, and draws nothing on the tag alone', () => {
    const p = [-300, -200, 200, 300].map((x) => prop(x)), r = rig([span(400)], p, [], deck(400))!; expect(r.towers.map((t) => Math.round(t.x))).toEqual([-200, 200]); expect(r.towers[0].top).toBeGreaterThan(85);
    expect(rig([span(400)], [], [], deck(400))).toBeNull(); expect(rig([span(400)], p, [], deck(400, false))).toBeNull();
  });
  it('paints a bridge as the map says, and the Golden Gate orange whatever it says', () => {
    expect(paintOf('#8eb4d2')).toBe('skyblue'); expect(paintOf('orange')).toBe('vermilion'); expect(paintOf('#f04a00')).toBe('vermilion'); expect(paintOf('#d8d5ca')).toBe('granite'); expect(paintOf('')).toBeNull(); expect(paintOf('rainbow')).toBeNull();
    const t = [tower(-640), tower(640)]; expect(rig([span(1000, { col: '#8eb4d2' })], [], t, deck(1000))!.paint).toBe('skyblue');
    const g = rig([span(1000, { name: 'Golden Gate Bridge' })], [], t, deck(1000))!; expect(g.paint).toBe('vermilion'); expect(g.towers.every((q) => q.paint === 'vermilion')).toBe(true);
  });
  it('leaves Tower Bridge without cables', () => expect(rig([span(130, { name: 'Tower Bridge' })], [], [tower(-40, 110), tower(40, 110)], deck(130))).toBeNull());
  it('keeps two bridges side by side apart, and joins the pieces of one', () => {
    expect(bridges([span(200), span(200, { id: 'b', pts: box(0, 70, 200, 14) })])).toHaveLength(2); expect(bridges([span(200), span(200, { id: 'b', pts: box(405, 0, 200, 14) })])).toHaveLength(1);
  });
  it('knows a great bridge by its towers where the map does not say that it hangs', () => {
    const pl = (lat: number, lon: number): P2 => [(lon + 73.9964) * 84000, (lat - 40.7057) * 111000], s = unsaid([prop(-243, { h: 83 }), prop(243, { h: 83 })], pl); expect(s.map((q) => q.name)).toEqual(['Brooklyn Bridge']); expect(unsaid([prop(-243, { h: 83 })], pl)).toHaveLength(0);
  });
  it('stands everything on the upper of two decks, not on each by turns', () => {
    const two = deck(1000).flatMap((d, i) => [d, { ...d, x: d.x + (i % 2 ? 3 : -3), z: 50 }]), r = rig([span(1000)], [], [tower(-640), tower(640)], two)!;
    for (let x = -600; x <= 600; x += 7) expect(r.way(x, 0)!.z).toBe(60);
  });
  it('goes on over the deck of the map past the edge of a town, and stands on it alone where no deck is in the town', () => {
    const v: number[] = [], i: number[] = []; for (let x = 0; x <= 400; x += 20) { v.push(x, 5, 0, x, 0, 40 + x / 10); i.push(x / 20); }
    const heights = (hung: unknown, y: number) => { const it = buildHung({ size: 200, terrain: { minElevation: 2 }, hung }, { groundAt: () => y }); let s = it.next(); while (!s.done) s = it.next(); const p = (s.value as any).children[0].geometry.attributes.position; return Array.from({ length: p.count }, (_, k) => p.getY(k)); };
    const mesh = (dx: number) => [{ color: '#a9adad', v: v.map((q, k) => (k % 6 === 0 || k % 6 === 3 ? q + dx : q)), i }];
    const a = heights(mesh(0), 12); expect(a[0]).toBeCloseTo(17); expect(a[4]).toBeCloseTo(17); expect(a[20]).toBeCloseTo(17 + 32); for (let k = 5; k < 20; k++) expect(a[k + 1] - a[k]).toBeCloseTo(2);
    const b = heights(mesh(500), 12); b.forEach((y, k) => expect(y).toBeCloseTo(5 + 40 + 2 * k - 2));
  });
  it('comes back from hung.json as it went in', () => {
    const f = makeFrame(37.8, -122.4, 12), h = { span: [span(500)], prop: [prop(20, { h: 12, pylon: true })] }, o = openHung(f, packHung(f, h));
    expect(o.span[0].name).toBe('Test Bridge'); o.span[0].pts.forEach((p, i) => { expect(p[0]).toBeCloseTo(h.span[0].pts[i][0], 0); expect(p[1]).toBeCloseTo(h.span[0].pts[i][1], 0); }); expect(o.prop[0].pylon).toBe(true);
  });
});
