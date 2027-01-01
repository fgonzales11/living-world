import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { clockAt, momentOf, phenology, seasonOf, skyAt } from '../web/street/src/almanac.js';
import { applySky, phenology as onMap } from '../web/src/engine/sky.ts';
import { U } from '../web/src/engine/env.ts';
import { CENTER } from '../shared/model.ts';
// @ts-expect-error plain JavaScript
import { applyConditions } from '../web/street/src/atmosphere.js';
import preset from '../web/street/presets/japan-city.json';

const boston = { lat: 42.3554, lon: -71.0655, tz: 'America/New_York' }, on = (date: [number, number, number], at = boston) => ({ ...at, date });
const dressed = (date: [number, number, number], time: number, more = {}, at = boston) => applyConditions(preset, { time, season: 'actual', place: on(date, at), ...more });
describe('the light and the season of a street', () => {
  it('tells a place\'s clock, summer time and all', () => {
    for (const d of [[2027, 1, 1], [2027, 7, 4], [2027, 3, 14]] as [number, number, number][]) for (const h of [0.5, 4, 16.75]) { const c = clockAt(momentOf(d, h, boston), boston); expect(c.date).toEqual(d); expect(c.hour).toBeCloseTo(h, 3); }
    expect(new Date(momentOf([2027, 7, 4], 12, boston)).getUTCHours()).toBe(16);
  });
  it('has the sun where the map has it', () => {
    const place = { lat: CENTER.lat, lon: CENTER.lon, tz: null };
    for (const d of [[2027, 1, 1], [2027, 6, 21], [2027, 10, 5]] as [number, number, number][]) for (const h of [8, 12, 15.5]) {
      const s = skyAt(h, { ...place, date: d }); applySky(momentOf(d, h, place), {}, { leaf: 1, autumn: 0, spring: 0, grass: 1, snow: 0, wet: 0 }); if (s.phase === 'night') continue;
      const m = U.uSunDir.value; expect(new THREE.Vector3(...s.direction!).distanceTo(m)).toBeLessThan(1e-6); expect(s.lamps).toBeCloseTo(U.uLamps.value, 6);
    }
  });
  it('is dark when the sun has set there', () => {                       // in Boston the sun sets at 16:22 on New Year's Day and at 20:24 at midsummer
    expect(skyAt(16.3, on([2027, 1, 1])).phase).toBe('evening'); expect(skyAt(17.1, on([2027, 1, 1])).phase).toBe('night'); expect(dressed([2027, 1, 1], 17.1).mood.night).toBe(true); expect(skyAt(20, on([2027, 6, 21])).phase).toBe('evening');
    expect(dressed([2027, 1, 1], 12).conditions.lamps).toBe(false); expect(dressed([2027, 1, 1], 16.5).conditions.lamps).toBe(true); expect(dressed([2027, 1, 1], 7.1).conditions.lamps).toBe(true);
    expect(skyAt(12, on([2027, 1, 1], { lat: 69.65, lon: 18.96, tz: 'Europe/Oslo' })).phase).not.toBe('day');                                  // no day at all in Tromso
  });
  it('changes its light without a jump', () => { for (const d of [[2027, 1, 1], [2027, 6, 21]] as [number, number, number][]) { let last: any = null; for (let h = 0; h < 24; h += 0.05) { const s = skyAt(h, on(d)), m = applyConditions(preset, { time: h, season: 'actual', place: on(d) }).mood; if (last && !s.phase.startsWith('night') && !last.night) expect(Math.abs(m.sunIntensity - last.sunIntensity)).toBeLessThan(0.5); last = m; } } });
  it('has the year where the map has it', () => {
    for (const ms of [Date.UTC(2027, 0, 1), Date.UTC(2027, 3, 28), Date.UTC(2027, 9, 10)]) expect(onMap(ms, 42)).toEqual(phenology(ms, 42));
    expect(seasonOf(phenology(Date.UTC(2027, 2, 10), 42))).toBe('winter'); expect(seasonOf(phenology(Date.UTC(2027, 3, 30), 42))).toBe('spring'); expect(seasonOf(phenology(Date.UTC(2027, 0, 10), -34))).toBe('summer'); expect(seasonOf(phenology(Date.UTC(2027, 0, 10), 1.3))).toBe('summer');
  });
  it('bares and turns the trees by degrees', () => {
    const bare = (d: [number, number, number], name = 'broadleaf', at = boston) => dressed(d, 12, {}, at).trees.species[name].bare ?? 0;
    expect(bare([2027, 1, 1])).toBeGreaterThan(0.7); expect(bare([2027, 7, 1])).toBe(0); expect(bare([2027, 11, 12])).toBeGreaterThan(0.1); expect(bare([2027, 11, 12])).toBeLessThan(0.7);
    expect(bare([2027, 1, 1], 'conifer')).toBe(0); expect(bare([2027, 1, 1], 'camphor')).toBeGreaterThan(0.7); expect(bare([2027, 1, 1], 'camphor', { lat: 35.66, lon: 139.7, tz: 'Asia/Tokyo', country: 'JP' } as any)).toBe(0);
    expect(dressed([2027, 7, 1], 12, { season: 'autumn' }).conditions).toMatchObject({ season: 'autumn' }); expect(dressed([2027, 7, 1], 12, { season: 'autumn' }).conditions.year).toBeUndefined();
  });
  it('lets snow lie without falling', () => { const p = dressed([2027, 1, 1], 12, { weather: 'lying' }); expect(p.conditions).toMatchObject({ weather: 'snow', lying: true }); expect(p.mood.precipitation).toBe(''); });
});
