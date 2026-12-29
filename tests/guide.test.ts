import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guideFor } from '../web/src/stream/guide.ts';
import { GUIDES } from '../web/src/stream/stops.ts';

const PLACES = JSON.parse(readFileSync(new URL('../tools/live_places.json', import.meta.url), 'utf8')) as { name: string; lat: number; lon: number }[];
const names = (lat: number, lon: number, half = 12) => guideFor(lat, lon, half)!.views.map((s) => s[0]);

describe('the landmarks of a place', () => {
  it('is there for every place the site keeps, with all its stops on the map', () => {
    expect(Object.keys(GUIDES).length).toBe(PLACES.length);
    for (const p of PLACES) { const g = guideFor(p.lat, p.lon, 12), own = Object.values(GUIDES).find((q) => q.lat === p.lat && q.lon === p.lon)!; expect(g, p.name).not.toBeNull(); expect(own, p.name).toBeDefined(); expect(g!.views.length, p.name).toBe(own.stops.length); expect(g!.views.length, p.name).toBeGreaterThanOrEqual(8); }
  });
  it('has the stops that were asked for', () => {
    expect(names(37.7936, -122.3965)).toEqual(expect.arrayContaining(['Alcatraz Island', 'Golden Gate Bridge']));
    expect(names(34.0522, -118.2437)).toEqual(expect.arrayContaining(['Olvera Street', 'Downtown Los Angeles', 'University of Southern California', 'Hollywood Sign', 'Hollywood Walk of Fame']));
  });
  it('names no landmark twice in a place, and says something of each', () => { for (const [id, g] of Object.entries(GUIDES)) { const s = g.stops; expect(new Set(s.map((q) => q[0])).size, id).toBe(s.length); for (const q of s) { expect(q[6].length, q[0]).toBeGreaterThan(20); expect(q[4]).toBeGreaterThanOrEqual(400); } } });
  it('leaves out what a smaller map does not reach, and other places altogether', () => { const s = names(37.7936, -122.3965, 4); expect(s).toContain('Ferry Building'); expect(s).not.toContain('Golden Gate Bridge'); expect(guideFor(35.68, 139.76, 12)).toBeNull(); });
  it('puts a landmark east and north of the middle where it is', () => { const s = guideFor(37.7936, -122.3965, 12)!.views.find((q) => q[0] === 'Alcatraz Island')![1]; expect(s.x).toBeLessThan(-2200); expect(s.x).toBeGreaterThan(-2450); expect(s.z).toBeLessThan(-3550); expect(s.z).toBeGreaterThan(-3800); });
});
