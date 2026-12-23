import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JavaScript
import { mergePreset } from '../web/street/src/merge.js';
// @ts-expect-error plain JavaScript
import { buildRails } from '../web/street/src/rails.js';

const load = (name: string): any => { const p = JSON.parse(readFileSync(new URL(`../web/street/presets/${name}.json`, import.meta.url), 'utf8')); return p.extends ? mergePreset(load(p.extends), p) : p; };
/** A tramway 300 m long up a street, and its cars frame by frame. */
function ride(height: (x: number) => number) {
  const scene = { size: 400, roads: [{ kind: 'rail', tram: true, width: 3, points: [[-198, 0], [198, 0]] }], buildings: [], pois: [] }, movers: unknown[] = [];
  const surface = { heightAt: height, groundAt: height, classAt: () => 16, canWalk: () => true, deck: { at: () => 0 }, decks: [], wet: { at: () => 0 }, solids: { movers, circle() {}, segment() {}, hit: () => false, tag() {} } };
  const rails = buildRails(scene as any, load('north-america'), surface as any) as any, car = rails.userData.trainList[0].cars[0], out: { x: number; y: number; tilt: number }[] = [];
  for (let f = 0; f < 60 * 60; f++) { rails.userData.update(1 / 60); if (car.visible) out.push({ x: car.position.x, y: car.position.y, tilt: car.rotation.x }); else if (out.length) break; }
  return out;
}

describe('a streetcar on a hill', () => {
  beforeAll(() => {                                                       // the signs and liveries are painted on canvases, which node has none of
    const ctx: any = new Proxy({} as any, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : /ImageData$/.test(String(k)) ? (a: number, b: number, w?: number, h?: number) => ({ data: new Uint8ClampedArray((w || a) * (h || b) * 4) }) : () => ctx) });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx, style: {} }) }); return () => vi.unstubAllGlobals();
  });
  it('glides up it: the same way each frame, and never a hop', () => {
    const at = ride((x) => x * 0.25); expect(at.length).toBeGreaterThan(500);
    for (let i = 1; i < at.length; i++) { expect(Math.abs(at[i].x - at[i - 1].x)).toBeCloseTo(13 / 60, 2); expect(Math.abs(at[i].y - at[i - 1].y)).toBeCloseTo(13 / 60 * 0.25, 2); }
    for (const p of at) expect(p.y - p.x * 0.25).toBeCloseTo(0.23, 2);
  });
  it('takes a ledge in the street without a jolt', () => {
    const at = ride((x) => x * 0.18 + Math.min(0.35, Math.max(0, x * 0.35))), tenth = 6; expect(at.length).toBeGreaterThan(500);
    const rise = (i: number) => (at[i + tenth].y - at[i].y) * 10; for (let i = 0; i + 2 * tenth < at.length; i++) expect(Math.abs(rise(i + tenth) - rise(i))).toBeLessThan(0.5);
  });
});
