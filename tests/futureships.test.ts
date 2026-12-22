import { describe, expect, it } from 'vitest';
import { MODELS } from '../web/src/live/models.ts';
import { futureForm, shipLight } from '../web/src/live/futureships.ts';
import { hullOf } from '../web/src/live/sizes.ts';

const FORMS = ['container', 'bulk', 'tanker', 'cruise', 'ropax', 'ship', 'ferry', 'tug', 'sail', 'boat', 'fishing'];

describe('the ships of the futuristic basemap', () => {
  it('has a form for every kind of ship there is, and for nothing else', () => {
    for (const c of ['cargo', 'container', 'tanker', 'tug', 'pilot', 'passenger', 'ferry', 'cruise', 'sailing', 'pleasure', 'fishing', 'research', 'other']) for (const L of [8, 30, 120, 400]) expect(futureForm(hullOf(c, L).model), `${c} ${L}`).toBeDefined();
    for (const k of Object.keys(MODELS)) expect(!!futureForm(k), k).toBe(FORMS.includes(k));
  });
  it('is as long and as wide as the natural one, and no taller, so sizes stay true', () => {
    for (const k of FORMS) {
      const f = futureForm(k)!, a = f.geo.boundingBox!, n = MODELS[k].geo.boundingBox!; expect([f.len, f.wide]).toEqual([MODELS[k].len, MODELS[k].wide]);
      expect((a.max.z - a.min.z) / f.len, k + ' length').toBeCloseTo(1, 1); expect(Math.abs(a.max.z - a.min.z - f.len), k + ' length').toBeLessThan(f.len * 0.03); expect(Math.abs(a.max.x - a.min.x - f.wide), k + ' width').toBeLessThan(f.wide * 0.04);
      expect(a.max.y, k + ' height').toBeLessThanOrEqual(n.max.y + 0.01); expect(a.max.y, k + ' height').toBeGreaterThan(n.max.y * 0.7);
    }
  });
  it('carries lines of light and lit rooms', () => { for (const k of FORMS) { const g = new Set(futureForm(k)!.geo.getAttribute('glow').array); expect(g.has(8), k).toBe(true); expect(g.has(9), k).toBe(true); } });
  it('tells trades apart by the colour of their light', () => { expect(shipLight('tanker').equals(shipLight('cargo'))).toBe(false); expect(shipLight('tug').equals(shipLight('cruise'))).toBe(false); expect(shipLight('nonsense')).toBeDefined(); });
});
