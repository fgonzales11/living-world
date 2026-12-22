import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guideFor } from '../web/src/stream/guide.ts';
import { FLIGHT, GUIDES, type Stop } from '../web/src/stream/stops.ts';
import { dwell, pickPlane } from '../web/src/live/tours.ts';

const PLACES = JSON.parse(readFileSync(new URL('../tools/live_places.json', import.meta.url), 'utf8')) as { name: string; lat: number; lon: number }[];
const names = (lat: number, lon: number, half = 12) => guideFor(lat, lon, half)!.tour.stops.map((s) => s.n);

describe('the guided tour of a place', () => {
  it('is there for every place the site keeps, with all its stops on the map and a flight', () => {
    expect(Object.keys(GUIDES).length).toBe(PLACES.length);
    for (const p of PLACES) { const g = guideFor(p.lat, p.lon, 12), own = Object.values(GUIDES).find((q) => q.lat === p.lat && q.lon === p.lon)!; expect(g, p.name).not.toBeNull(); expect(own, p.name).toBeDefined(); expect(g!.tour.stops.length, p.name).toBe(own.stops.length); expect(g!.views.length, p.name).toBeGreaterThanOrEqual(8); expect(own.stops.filter((s) => s === FLIGHT).length, p.name).toBe(1); }
  });
  it('has the stops that were asked for', () => {
    expect(names(37.7936, -122.3965)).toEqual(expect.arrayContaining(['Alcatraz Island', 'Golden Gate Bridge', 'A plane overhead']));
    expect(names(34.0522, -118.2437)).toEqual(expect.arrayContaining(['Olvera Street', 'Downtown Los Angeles', 'University of Southern California', 'Hollywood Sign', 'Hollywood Walk of Fame']));
  });
  it('names no landmark twice in a place, and says something of each', () => { for (const [id, g] of Object.entries(GUIDES)) { const s = g.stops.filter((q): q is Stop => q !== FLIGHT); expect(new Set(s.map((q) => q[0])).size, id).toBe(s.length); for (const q of s) { expect(q[6].length, q[0]).toBeGreaterThan(20); expect(q[4]).toBeGreaterThanOrEqual(400); } } });
  it('leaves out what a smaller map does not reach, and other places altogether', () => { const s = names(37.7936, -122.3965, 4); expect(s).toContain('Ferry Building'); expect(s).not.toContain('Golden Gate Bridge'); expect(guideFor(35.68, 139.76, 12)).toBeNull(); });
  it('puts a landmark east and north of the middle where it is', () => { const s = guideFor(37.7936, -122.3965, 12)!.tour.stops.find((q) => q.n === 'Alcatraz Island')!; expect(s.x).toBeLessThan(-2200); expect(s.x).toBeGreaterThan(-2450); expect(s.z).toBeLessThan(-3550); expect(s.z).toBeGreaterThan(-3800); });
});

describe('the plane a tour follows', () => {
  const t = (id: string, x: number, y: number, props = {}, kind = 'aircraft') => ({ kind, x, y, z: 0, e: { id, props } }) as any;
  it('is one in the air over the map, best one landing', () => {
    expect(pickPlane([t('a', 100, 3000), t('b', 6000, 700), t('c', 9000, 900, { phase: 'Landing at SFO, runway 28R' })], 12000)?.e.id).toBe('c');
    expect(pickPlane([t('a', 100, 3000), t('b', 6000, 700)], 12000)?.e.id).toBe('b');
  });
  it('is none when all are parked, past the edge or not planes', () => { expect(pickPlane([t('a', 0, 0, { onGround: true }), t('b', 20000, 500), t('c', 0, 200, {}, 'helicopter')], 12000)).toBeNull(); });
});

it('gives a longer text longer to be read', () => { const s = { n: '', x: 0, z: 0 }; expect(dwell({ ...s, t: 'x'.repeat(250) })).toBeGreaterThan(dwell({ ...s, t: 'x'.repeat(40) })); });
