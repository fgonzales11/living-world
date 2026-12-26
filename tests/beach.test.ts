import { describe, expect, it } from 'vitest';
import { Builder } from '../web/src/stream/build.ts';
import { Ground, makeFields } from '../web/src/stream/field.ts';
import { boxOf, CELL, type Frame, makeFrame, PIER, Q, TILE, tilesOf } from '../web/src/stream/frame.ts';
import { MAT } from '../web/src/stream/mesh.ts';
import { areaOf, boundsOf, meet, type Paths, rectOf, S } from '../web/src/stream/poly.ts';

const ring = (x0: number, y0: number, x1: number, y1: number): Paths => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: Math.round(x * S), y: Math.round(y * S) }))];
/** A straight coast along y = 7: the sea south of it, 100 m of sand west of the middle, and a cliff of 40 m right behind the sand west of x = -1200. A pier begins on the sand, a breakwater further west. */
const C = 7, PIERS = [{ p: ring(-308, -200, -292, C + 60), deck: true }, { p: ring(-808, -200, -792, C + 60), deck: false }], SAND = ring(-1900, C, 0, C + 100);
const land = (x: number, y: number) => (y < C ? 0 : x < -1200 ? 5 + 40 * Math.min(1, (y - C) / 60) : 3 + (y - C) / 40);
/** The map's tiles, without the network: every tile holds its part of that coast. Which tiles were asked for their beaches is kept. */
const source = (f: Frame, asked: string[] = [], broken = false): any => ({
  ground: async (x: number, y: number, z: number) => { const box = boxOf(f, z, x, y), cut = (p: Paths) => meet(p, [rectOf(box)]), sea = cut(ring(-9e3, -9e3, 9e3, C)), sand = cut(SAND); return { x, y, box, area: sand.length ? [{ p: sand, bb: boundsOf(sand), c: 'beach', rnd: 0, whole: false }] : [], water: sea.length ? [{ p: sea, bb: boundsOf(sea), sea: true, whole: false, name: '' }] : [], pier: PIERS.map((q) => ({ ...q, p: cut(q.p) })).filter((q) => q.p.length).map((q) => ({ ...q, bb: boundsOf(q.p) })), tree: [], lamp: [], run: [], hung: { span: [], prop: [] } }; },
  strand: async (x: number, y: number, z: number) => { asked.push(`${z}/${x}/${y}`); if (broken) throw new Error('no answer'); const cut = (p: Paths) => meet(p, [rectOf(boxOf(f, z, x, y))]); return { beach: [cut(SAND)].filter((p) => p.length), pier: PIERS.map((q) => cut(q.p)).filter((p) => p.length), deck: PIERS.filter((q) => q.deck).map((q) => cut(q.p)).filter((p) => p.length) }; },
  divisions: async () => ({ area: [], place: [] }), roads: async (x: number, y: number, z: number) => ({ x, y, box: boxOf(f, z, x, y), r: [] }), hung: async () => ({ span: [], prop: [] }), has: () => false,
});
/** The survey as its tiles give it: heights in the three colours of a picture of 512 by 512. */
const survey = (f: Frame) => async (url: string) => { const [z, x, y] = url.replace('.webp', '').split('/').slice(-3).map(Number), b = boxOf(f, z, x, y), data = new Uint8Array(512 * 512 * 4); for (let r = 0; r < 512; r++) for (let c = 0; c < 512; c++) { const h = land(b[0] + ((c + 0.5) / 512) * (b[2] - b[0]), b[3] - ((r + 0.5) / 512) * (b[3] - b[1])) + 32768, o = (r * 512 + c) * 4; data[o] = h >> 8; data[o + 1] = h & 255; data[o + 2] = (h % 1) * 256; } return { w: 512, h: 512, data }; };
const make = async (broken = false) => { const f = makeFrame(37, -122, 2), asked: string[] = [], src = source(f, asked, broken), { fields } = await makeFields(f, src, survey(f)); return { f, asked, src, fields, g: new Ground(f, fields) }; };

describe('a beach on the map', async () => {
  const { f, asked, src, fields, g } = await make(), bare = (await make(true)).g;
  it('comes down to the water, and has its bank again where the map cannot say that it is a beach', () => {
    for (let x = -1100; x <= -100; x += 20) if (Math.abs(x + 300) > 20 && Math.abs(x + 800) > 20) { expect(g.height(x, C)).toBeGreaterThan(0.05); expect(g.height(x, C)).toBeLessThan(0.55); for (let y = C; y < C + 130; y += 5) expect(g.height(x, y + 5) - g.height(x, y)).toBeLessThan(1.3); }
    for (let x = -1100; x <= -100; x += 20) expect(bare.height(x, C)).toBeGreaterThan(1.1);
    for (let x = 200; x <= 1800; x += 40) expect(g.height(x, C)).toBeCloseTo(bare.height(x, C), 1);   // where it is no beach
  });
  it('leaves a cliff behind the sand standing', () => { for (let x = -1800; x <= -1300; x += 50) for (const y of [C + 40, C + 60, C + 90, C + 130]) expect(bare.height(x, y) - g.height(x, y)).toBeLessThan(4.6); expect(g.height(-1500, C + 90)).toBeGreaterThan(35); });
  it('asks for the beaches of the shore alone', () => { const all = tilesOf(f, [f.x0, f.n0, f.x1, f.n1], 13).length, shore = tilesOf(f, [f.x0, C - 1, f.x1, C + 1], 13).map(([x, y]) => `13/${x}/${y}`); expect(new Set(asked)).toEqual(new Set(shore)); expect(asked.length).toBeLessThan(all); });
  it('says to the page how high what stands on a pier over the sand stands, and that beside it there is only the sand', () => {
    const d = g.decks(), at = new Map<number, number>(); expect(d.length).toBeGreaterThan(20); for (let i = 0; i < d.length; i += 2) at.set(d[i], d[i + 1] / 16);
    const cell = (x: number, y: number) => Math.floor(((y - f.gn0) / CELL + 0.5) * PIER) * f.gw * PIER + Math.floor(((x - f.gx0) / CELL + 0.5) * PIER);
    expect(at.get(cell(-300, C + 4))!).toBeGreaterThan(1.1); expect(g.height(-300, C + 4)).toBeGreaterThan(1.1); expect(g.land(-300, C + 4)).toBeLessThan(1); expect(at.has(cell(-250, C + 4))).toBe(false); expect(g.height(-250, C + 4)).toBeLessThan(1);
  });
  it('runs out under the deck of a pier, which goes on over it at one height; a breakwater has no deck', async () => {
    const s = (await new Builder(f, g, src).ground(-1, 0)).s as any, p = s.bp as Int16Array, a = s.ba as Uint8Array, deck: number[][] = []; for (let k = 0; k < p.length / 4; k++) if (a[4 * k] === MAT.pier) deck.push([p[4 * k] / Q - TILE / 2, -p[4 * k + 2] / Q + TILE / 2, p[4 * k + 1] / Q]);
    const over = deck.filter(([, y]) => y > C + 1); expect(over.length).toBeGreaterThan(20); for (const [x] of over) expect(Math.abs(x + 300)).toBeLessThan(9);   // (none at the breakwater)
    const top = over.filter(([x, y, z]) => z > g.land(x, y) + 0.3).map((q) => q[2]); expect(Math.max(...top)).toBeLessThan(5.2); expect(Math.min(...top)).toBeGreaterThan(0.85); expect(top.some((z) => Math.abs(z - 2.5) < 0.1)).toBe(true);
    expect(areaOf(PIERS[0].p)).toBeGreaterThan(4000); expect(fields.low).toBeDefined();
  });
  it('gives the page the height of the deck as it is drawn, over the sand and over the water, and none on a breakwater but over water', async () => {
    const s = (await new Builder(f, g, src).ground(-1, -1)).s as any, t = (await new Builder(f, g, src).ground(-1, 0)).s as any, d = g.decks(), at = new Map<number, number>(); for (let i = 0; i < d.length; i += 2) at.set(d[i], d[i + 1] / 16);
    const cell = (x: number, y: number) => Math.floor(((y - f.gn0) / CELL + 0.5) * PIER) * f.gw * PIER + Math.floor(((x - f.gx0) / CELL + 0.5) * PIER); let sand = 0, sea = 0;
    for (const [q, up] of [[s, -1], [t, 1]] as const) for (let k = 0; k < q.bp.length / 4; k++) if (q.ba[4 * k] === MAT.pier) {
      const x = q.bp[4 * k] / Q - TILE / 2, y = -q.bp[4 * k + 2] / Q + (up * TILE) / 2, z = q.bp[4 * k + 1] / Q; if (Math.abs(x + 300) > 7 || y < -198 || y > C + 58 || z < 2.4) continue;
      expect(Math.abs(Math.max(g.land(x, y), at.get(cell(x, y)) ?? -Infinity) - z)).toBeLessThan(0.35); expect(Math.abs(g.height(x, y) - z)).toBeLessThan(0.15); if (y > C + 1) sand++; else sea++;
    }
    expect(sand).toBeGreaterThan(5); expect(sea).toBeGreaterThan(5); expect(at.has(cell(-800, C + 20))).toBe(false); expect(at.has(cell(-800, C - 40))).toBe(true);
  });
  it('lets the sand down, but not the house behind it: that keeps its foot, and a hut on the sand comes down', () => {
    const house = (y0: number, y1: number, h = g) => (new Builder(f, h, src) as any).solids({ p: ring(-600, y0, -588, y1), x: -594, n: (y0 + y1) / 2, area: 12 * (y1 - y0), h: 7, parts: [], col: '', id: 'a', cls: '', sub: '', name: '' }).list[0].z0 as number;
    expect(g.height(-594, C + 14)).toBeLessThan(bare.height(-594, C + 14) - 1); expect(house(C + 14, C + 44)).toBeGreaterThan(house(C + 14, C + 44, bare) - 0.3);
    expect(house(C + 2, C + 8)).toBeLessThan(house(C + 2, C + 8, bare) - 1); expect(house(C + 2, C + 8)).toBeLessThan(g.height(-594, C + 8) + 0.1); expect(house(C + 90, C + 102)).toBeCloseTo(house(C + 90, C + 102, bare), 1);
  });
});
