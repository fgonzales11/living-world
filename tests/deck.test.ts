import { describe, expect, it } from 'vitest';
import { type Land, type Way, clearance, decks, heightOn } from '../web/src/stream/deck.ts';
import { Ground, levelShore } from '../web/src/stream/field.ts';
import { CELL, makeFrame } from '../web/src/stream/frame.ts';
import { S, chain } from '../web/src/stream/poly.ts';

const way = (pts: [number, number][], over: Partial<Way> = {}): Way => { const c = Float64Array.from(pts.flat()), s = chain(c); return { c, len: s[s.length - 1], cls: 2, rail: '', br: false, lv: over.br ? 1 : 0, w: 12, cutA: false, cutB: false, ...over }; };
/** A strait 1600 m wide between two banks 4 m high. */
const strait: Land = { height: () => 4, level: () => 0, wet: (x) => (Math.abs(x) < 800 ? 2 : 0), offshore: (x) => Math.max(0, 800 - Math.abs(x)) };
const flat: Land = { height: () => 4, level: () => 0, wet: () => 0, offshore: () => 0 };

describe('the height of a bridge', () => {
  it('leaves ships room, the more the farther from land', () => { const w = way([[0, 0], [1, 0]], { br: true }); expect(clearance(10, w)).toBeLessThan(5); expect(clearance(120, w)).toBeCloseTo(10); expect(clearance(1000, w)).toBe(50); expect(clearance(4000, w)).toBe(12); });

  it('stands high over a strait, comes down to the ground at both ends and nowhere breaks, though the map has it in pieces', () => {
    const xs = [-1500, -900, -350, 0, 420, 900, 1500], br = xs.slice(1).map((x, i) => way([[xs[i], 0], [x, 0]], { br: true })), { deck } = decks([way([[-1900, 0], [-1500, 0]]), ...br, way([[1500, 0], [1900, 0]])], strait);
    const line = br.flatMap((w) => { const d = deck.get(w)!; return [...d.z].map((z, i) => [d.p[2 * i], z]); });
    expect(Math.max(...line.map((p) => p[1]))).toBeGreaterThan(35);
    expect(line[0][1]).toBeLessThan(7.1); expect(line[line.length - 1][1]).toBeLessThan(7.1);
    for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][1] - line[i - 1][1])).toBeLessThanOrEqual(0.08 * (line[i][0] - line[i - 1][0]) + 0.01);
    for (let i = 1; i < br.length; i++) expect(heightOn(deck.get(br[i])!, 0)).toBeCloseTo(heightOn(deck.get(br[i - 1])!, br[i - 1].len), 6);
  });

  it('passes over a road with room under it, and raises the roads that lead up to it', () => {
    const over = way([[-60, 0], [60, 0]], { br: true, cls: 5 }), road = way([[0, -200], [0, 200]]), { deck, ramps } = decks([over, road, way([[-400, 0], [-60, 0]]), way([[60, 0], [400, 0]])], flat);
    expect(heightOn(deck.get(over)!, 60) - 4).toBeGreaterThan(5); expect(ramps).toHaveLength(2);
    for (const { d, rise } of ramps) { expect(rise).toBeLessThanOrEqual(3); const z = [...d.z].map((v) => v - 4); expect(Math.min(z[0], z[z.length - 1])).toBeCloseTo(0, 1); expect(Math.max(z[0], z[z.length - 1])).toBeCloseTo(rise, 5); }
  });

  it('keeps a way along a pier low', () => { const w = way([[-700, 0], [-500, 0]], { br: true, quay: true, cls: 6 }), { deck } = decks([w], { ...strait, height: () => 2 }); expect(Math.max(...deck.get(w)!.z)).toBeLessThan(4); });
});

describe('the ground along the shore', () => {
  it('stands at one even height over the water, wherever the shore runs through the grid', () => {
    // a coast at a slant to the grid; the survey rises inland at 1 in 8 and is noisy at the water
    const f = makeFrame(0, 0, 1), n = f.gw * f.gh, coast = (x: number) => 0.37 * x + 11, raw = new Float32Array(n), wet = new Uint8Array(n), wl = new Float32Array(n);
    for (let j = 0; j < f.gh; j++) for (let i = 0; i < f.gw; i++) { const q = j * f.gw + i, x = f.gx0 + i * CELL, d = f.gn0 + j * CELL - coast(x); wet[q] = d < 0 ? 2 : 0; raw[q] = d < 0 ? 0 : 1.5 + d / 8 + ((q * 7919) % 13) / 6; }
    const p = (x: number, y: number) => ({ x: Math.round(x * S), y: Math.round(y * S) }), water: any = [[p(-1000, -1000), p(1000, -1000), p(1000, coast(1000)), p(-1000, coast(-1000))]];
    const lv = levelShore(f, [{ box: [f.x0, f.n0, f.x1, f.n1], water: [{ p: water, whole: false, sea: true }] }], raw, wet, wl), g = new Ground(f, { ...lv, wl, wet, town: new Uint8Array(n) });
    const h: number[] = []; for (let x = -900; x <= 900; x += 10) h.push(g.height(x, coast(x)));
    expect(Math.min(...h)).toBeGreaterThan(1.1); expect(Math.max(...h)).toBeLessThan(2.9);
    for (let i = 1; i < h.length; i++) expect(Math.abs(h[i] - h[i - 1])).toBeLessThan(0.3);
    expect(g.height(0, 600)).toBeGreaterThan(60);   // and the land keeps its hills
  });

  it('comes down to the water where it is a beach, and keeps its bank where it is a quay and under a pier', () => {
    // a straight coast, the sea to the south; sand to the west of the middle, 80 m deep, a quay to the east, and a pier that begins on the sand
    const f = makeFrame(0, 0, 1), n = f.gw * f.gh, raw = new Float32Array(n), wet = new Uint8Array(n), wl = new Float32Array(n), C = 7;
    for (let j = 0; j < f.gh; j++) for (let i = 0; i < f.gw; i++) { const q = j * f.gw + i, d = f.gn0 + j * CELL - C; wet[q] = d < 0 ? 2 : 0; raw[q] = d < 0 ? 0 : 3 + d / 40; }
    const ring = (x0: number, y0: number, x1: number, y1: number): any => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: Math.round(x * S), y: Math.round(y * S) }))], tiles = [{ box: [f.x0, f.n0, f.x1, f.n1] as any, water: [{ p: ring(-1000, -1000, 1000, C), whole: false, sea: true }] }];
    const ground = (strands?: any) => { const lv = levelShore(f, tiles, raw, wet, wl, strands); return { lv, g: new Ground(f, { ...lv, wl, wet, town: new Uint8Array(n) }) }; }, bare = ground().g, { lv, g } = ground([{ beach: [ring(-1000, C, 0, C + 80)], pier: [ring(-508, -200, -492, C + 60)] }]);
    for (let x = -900; x <= -100; x += 10) if (Math.abs(x + 500) > 12) { expect(g.height(x, C)).toBeGreaterThan(0.1); expect(g.height(x, C)).toBeLessThan(0.5); for (let y = C; y < C + 120; y += 4) expect(g.height(x, y + 4) - g.height(x, y)).toBeLessThan(1); }
    expect(g.height(-300, C + 200)).toBeCloseTo(bare.height(-300, C + 200), 1);   // the land behind it as it was
    for (let x = 150; x <= 900; x += 10) { expect(g.height(x, C)).toBeCloseTo(bare.height(x, C), 1); expect(g.height(x, C)).toBeGreaterThan(1.1); }
    expect(g.height(-500, C)).toBeGreaterThan(1.1); expect(g.land(-500, C)).toBeLessThan(0.5);   // what stands on the pier stands over the sand
    const at = (x: number, y: number) => Math.round((y - f.gn0) / CELL) * f.gw + Math.round((x - f.gx0) / CELL); expect(lv.lo[at(-500, C)]).toBeGreaterThan(1.1); expect(lv.lo[at(-300, C)]).toBeLessThan(0.5); expect(ground([{ beach: [], pier: [] }]).lv.low).toBeUndefined();
  });
});
