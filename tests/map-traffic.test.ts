import { describe, expect, it } from 'vitest';
import { CELL, DIM, KIND, T, carsOn, dense, fromKerb, join, laneDir, strips } from '../web/src/engine/traffic.ts';
import { longShare, momentFor } from '../web/src/live/traffic.ts';
import { shapes } from '../web/src/engine/vehicles.ts';
import { Mesh, MAT, ribbon } from '../web/src/stream/mesh.ts';
import { starts } from '../web/src/stream/build.ts';
import { oneWay } from '../web/src/stream/source.ts';

const all = (c: number, d: number, len = 7000, ln = 0) => { const l: { s: number; kind: number; h: number; show: number }[] = []; carsOn(c, 0, len, ln, 0, 1, 1, () => d, (q) => l.push({ s: q.s, kind: q.kind, h: q.h, show: q.show })); return l; };
const line = (...p: number[]) => Float64Array.from(p);

describe('the cars of a lane', () => {
  it('are as dense as asked, at night and in a jam, and never stand in one another', () => {
    for (const c of [0, 1, 2]) { T.uMixT.value[c].set(longShare(0.06, 0.03, CELL[c]), 0.25, 0.05, 0.02); for (const d of [0.004, 0.02, 0.045]) { let n = 0; for (let ln = 0; ln < 10; ln++) n += all(c, d, 7000, ln).length; expect(n / 70000 / d).toBeGreaterThan(0.8); expect(n / 70000 / d).toBeLessThan(1.2); const l = all(c, d); for (let i = 1; i < l.length; i++) expect(l[i].s - l[i - 1].s).toBeGreaterThan((DIM[l[i].kind][0] + DIM[l[i - 1].kind][0]) / 2 + 1); } }
  });
  it('move with their lane, the same ones, over the end of the count of cells too', () => {
    const go = T.uGo.value[8], was = go.clone(); go.set(4090, 0.25); const a = all(2, 0.03); go.set(4, 0.5); const b = all(2, 0.03), by = 10.25 * CELL[2]; go.copy(was);
    const seen = new Set(b.map((q) => q.h + '/' + Math.round(q.s * 10))); let n = 0; for (const q of a) if (q.s + by < 6900) { n++; expect(seen.has(q.h + '/' + Math.round((q.s + by) * 10))).toBe(true); } expect(n).toBeGreaterThan(100);
  });
  it('are found alike whether a road is asked for whole or in pieces', () => { const l = all(1, 0.03).length; let n = 0; for (let s = 0; s < 7000; s += 35) carsOn(1, s, s + 35, 0, 0, 1, 1, () => 0.03, () => n++); expect(n).toBe(l); });
  it('hold the share of long vehicles they are given', () => { T.uMixT.value[2].set(longShare(0.12, 0.03, CELL[2]), 0, 0, 0); let n = 0, k = 0; for (let ln = 0; ln < 9; ln++) for (const q of all(2, 0.03, 7000, ln)) { n++; if (q.kind === KIND.truck || q.kind === KIND.artic) k++; } expect(k / n).toBeGreaterThan(0.08); expect(k / n).toBeLessThan(0.16); });
  it('are more on the way in than on the way out when the tide runs in, and fewer at the edge', () => {
    T.uHub.value.set(0, 0, 9000, 0); T.uFlowD.value[2].set(0.04, 0.02, 0.02, 0.01); expect(dense(2, 5000, 0, -1, 0)).toBeGreaterThan(dense(2, 5000, 0, 1, 0) * 1.5); expect(dense(2, 25000, 0, 1, 0)).toBeCloseTo(0.01, 3); expect(dense(2, 0, 0, 1, 0)).toBeCloseTo(0.03, 5);
  });
});
describe('lanes', () => {
  it('run on the side the country drives on, or all one way', () => {
    expect([0, 1, 2, 3].map((l) => laneDir(l, 4, 4, false))).toEqual([-1, -1, 1, 1]); expect([0, 1].map((l) => laneDir(l, 2, 2, true))).toEqual([1, -1]); expect(laneDir(0, 3, 3 | 16, false)).toBe(1); expect(laneDir(2, 3, 3 | 16 | 64, true)).toBe(-1);
    expect(fromKerb(3, 4, 4, 1, false)).toBe(0); expect(fromKerb(0, 3, 3 | 16, 1, false)).toBe(2); expect(fromKerb(0, 3, 3 | 16, 1, true)).toBe(0);
  });
  it('are read back from a tile, each road by itself, and joined where one goes on as the next', () => {
    const m = new Mesh(); ribbon(m, line(100, 200, 200, 200, 300, 200), 9, MAT.avenue, [5, 6, 7], 2, true, 40); ribbon(m, line(300, 200, 420, 200), 9, MAT.avenue, [7, 9], 2, true, 240); ribbon(m, line(100, 300, 200, 300), 9, MAT.avenue, [5, 5], 2, true, 500); ribbon(m, line(0, 0, 50, 0), 3, MAT.service, [5, 5]);
    const l = strips(m.secs('o', 500, 500), 500, -500); expect(l).toHaveLength(3); join(l); expect(l[0].on).toEqual([false, true]); expect(l[1].on).toEqual([true, false]); expect(l[2].on).toEqual([false, false]);
    const v = l[0].v; expect([v[0], v[1], v[2], v[3]].map((q) => Math.round(q))).toEqual([100, 5, -200, 40]); expect(Math.hypot(v[4], v[5])).toBeCloseTo(4.5, 1); expect(v[5]).toBeGreaterThan(4); expect(l[0].w).toBe(9);   // (driving east, the right is the south)
  });
  it('are not driven under a ramp that stands on them', () => {
    const g = new Mesh(), r = new Mesh(), c = line(100, 200, 200, 200, 300, 200); ribbon(g, c, 9, MAT.avenue, [5, 5, 5], 2); ribbon(r, line(200, 200, 300, 200), 9, MAT.avenue, [5.05, 8], 2, false, 100);
    const l = strips({ ...g.secs('o', 500, 500), ...r.secs('s', 500, 500) }, 500, -500); const u = l.find((s) => s.under)!.under!; expect([5, 20, 40].map((k) => u[k])).toEqual([0, 0, 0]); expect([55, 75, 95].map((k) => u[k])).toEqual([1, 1, 1]);   // (two metres each)
    ribbon(g, line(200, 203, 300, 203), 9, MAT.avenue, [5, 5], 2, false, 700); const q = strips({ ...g.secs('o', 500, 500), ...r.secs('s', 500, 500) }, 500, -500); expect(q.filter((s) => s.under)).toHaveLength(1);   // the road beside it is another
  });
});
describe('the roads of a place read as it is looked at', () => {
  const road = (name: string, ...p: number[]) => ({ c: line(...p), len: Math.hypot(p[2] - p[0], p[3] - p[1]), mat: MAT.avenue, n: 2, link: false, rail: '', name });
  it('carry their distance on through a joint, and do not all start alike', () => {
    const l = Array.from({ length: 12 }, (_, i) => road('A', i * 100, 0, i * 100 + 100, 0)), s = starts(l); let on = 0; for (let i = 1; i < 12; i++) if (Math.abs(s.get(l[i])! - s.get(l[i - 1])! - 100) < 1e-6) on++; expect(on).toBeGreaterThan(6);
    const half = starts(l.slice(0, 9)); expect(half.get(l[5])).toBe(s.get(l[5])); const side = Array.from({ length: 10 }, (_, i) => road('S' + i, 0, i * 80, 300, i * 80)); expect(new Set(starts(side).values()).size).toBeGreaterThan(7);
  });
  it('know which way they are driven', () => { expect(oneWay('[{"access_type":"denied","when":{"heading":"backward"}}]')).toBe(1); expect(oneWay('[{"access_type":"denied","when":{"heading":"forward"}}]')).toBe(-1); expect(oneWay('[{"access_type":"denied","when":{"heading":"backward","mode":["bicycle"]}}]')).toBeUndefined(); expect(oneWay(undefined)).toBeUndefined(); });
});
describe('the bodies and the hour', () => {
  it('have the size the road gives them, and faces that look outward', () => {
    shapes().forEach((g, k) => { g.computeBoundingBox(); const b = g.boundingBox!, [L, W, H] = DIM[k]; expect(b.max.x - b.min.x).toBeCloseTo(L, 0); expect(b.max.z - b.min.z).toBeLessThan(W + 0.1); expect(b.max.y).toBeLessThan(H + 0.2); expect(b.max.y).toBeGreaterThan(H - 0.1); expect(b.min.y).toBeGreaterThan(-0.01);
      // the volume inside its faces, which is a good part of the box about it only if they are wound outward
      const p = g.getAttribute('position'), I = g.index!.array; let V = 0; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map((q) => [p.getX(q), p.getY(q), p.getZ(q)]); V += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } expect(V / (L * W * H)).toBeGreaterThan(k === 3 ? 0.12 : 0.4); });
  });
  it('take a season by the hemisphere: summer in Sydney is January, and near the equator the month stays', () => {
    const t = Date.UTC(2026, 9, 14, 2), at = (season: string, tz: string, lat: number) => { const { w } = momentFor(t, tz, season, 'clear', lat); return [w.month, w.dow]; }, dow = momentFor(t, 'Australia/Sydney', null, 'clear', -33.87).w.dow;
    expect(['spring', 'summer', 'autumn', 'snow'].map((s) => at(s, 'Australia/Sydney', -33.87))).toEqual([[10, dow], [1, dow], [4, dow], [7, dow]]);
    expect(['summer', 'snow'].map((s) => at(s, 'Asia/Singapore', 1.35)[0])).toEqual([10, 10]); expect(at('summer', 'Europe/London', 51.5)[0]).toBe(7);
  });
  it('take a season chosen for the light as its month, on the same day of the week', () => { const t = Date.UTC(2026, 11, 29, 13), a = momentFor(t, 'America/New_York', null, 'rain', 40.7), b = momentFor(t, 'America/New_York', 'summer', 'rain', 40.7); expect([a.w.month, a.w.dow, a.w.hour, a.wx]).toEqual([12, 2, 8, 'rain']); expect([b.w.month, b.w.dow, b.wx]).toEqual([7, 2, 'clear']); });
});
