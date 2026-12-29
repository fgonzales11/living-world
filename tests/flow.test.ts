import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { CITIES, COUNTRIES, HOLIDAYS, HOURS, LANES, REGIONS, WEATHER } from '../web/street/src/flow-data.js';
// @ts-expect-error plain JavaScript
import { easter, flowAt, hireAt, holidayOn, onDay, placeFor } from '../web/street/src/flow.js';

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), named = (n: string) => { const c = CITIES.find((o: any) => o.name === n)!; return { lat: c.lat, lon: c.lon }; };
const at = (city: string, country: string) => placeFor({ ...named(city), country }), flow = (p: any, w: any, weather?: string) => flowAt(p, w, weather), street = (p: any, w: any) => flowAt(p, w).arterial.flow;
const ny = at('New York', 'US'), la = at('Los Angeles', 'US'), sydney = at('Sydney', 'AU'), london = at('London', 'GB'), cruz = at('Santa Cruz', 'US');
describe('the tables of typical traffic', () => {
  it('have hours that add up to a day, and days and months around the average one', () => {
    for (const [r, kinds] of Object.entries(HOURS)) for (const k of ['work', 'free', 'rest'] as const) { const l = (kinds as any)[k]; expect(l, r + k).toHaveLength(24); expect(Math.abs(sum(l) - 100), r + ' ' + k).toBeLessThan(0.3); expect(Math.min(...l)).toBeGreaterThan(0); }
    for (const [n, r] of Object.entries(REGIONS) as any) { expect(HOURS).toHaveProperty(r.hours); expect(r.days, n).toHaveLength(7); expect(r.months, n).toHaveLength(12); expect(Math.abs(sum(r.days) / 7 - 1), n).toBeLessThan(0.01); expect(Math.abs(sum(r.months) / 12 - 1), n).toBeLessThan(0.01); }
  });
  it('know at least sixty countries, each with a region', () => {
    expect(Object.keys(COUNTRIES).length).toBeGreaterThan(60); for (const [c, o] of Object.entries(COUNTRIES) as any) { expect(c).toMatch(/^[A-Z]{2}$/); expect(REGIONS, c).toHaveProperty(o.region); }
    for (const c of Object.keys(HOLIDAYS)) if (c !== '*') expect(COUNTRIES).toHaveProperty(c); expect(REGIONS).toHaveProperty('latin'); expect(REGIONS).toHaveProperty('asia');
  });
  it('name every city once, somewhere on earth, and find it again', () => {
    expect(new Set(CITIES.map((c: any) => c.name)).size).toBe(CITIES.length); expect(CITIES.length).toBeGreaterThanOrEqual(90);
    for (const c of CITIES as any[]) { expect(Math.abs(c.lat), c.name).toBeLessThan(66); expect(Math.abs(c.lon)).toBeLessThanOrEqual(180); expect(c.r).toBeGreaterThanOrEqual(4); expect(c.r).toBeLessThanOrEqual(35); expect(c.jam).toBeGreaterThan(5); expect(c.jam).toBeLessThan(80); if (c.months) expect(Math.abs(sum(c.months) / 12 - 1), c.name).toBeLessThan(0.01); expect(placeFor(c).city).toBe(c.name); }
  });
  it('never make more taxis, trucks, buses and two-wheelers than there are vehicles', () => {
    for (const c of CITIES as any[]) for (const day of [3, 4]) for (let h = 0; h < 24; h++) { const f = flow(placeFor({ ...c, country: 'US' }), onDay(2027, 7, day, h)); expect(f.trucks + f.buses + f.taxis + f.twowheel, `${c.name} ${h}`).toBeLessThanOrEqual(1); }
  });
  it('have holidays that fall where they should', () => {
    const on = (country: string, y: number, m: number, d: number) => holidayOn(placeFor({ country, lat: 1 }), onDay(y, m, d, 12))?.name ?? null;
    expect(easter(2027)).toEqual([3, 28]); expect(on('US', 2027, 11, 25)).toBe('Thanksgiving'); expect(on('US', 2027, 11, 24)).toBe('the eve of Thanksgiving'); expect(on('US', 2030, 11, 29)).toBe('the day after Thanksgiving'); expect(on('US', 2030, 11, 22)).toBeNull();
    expect(on('GB', 2027, 5, 31)).toBe('the spring bank holiday'); expect(on('BR', 2027, 2, 9)).toBe('Carnival'); expect(on('CN', 2028, 1, 25)).toBe('the Spring Festival'); expect(on('SA', 2028, 2, 28)).toBe('Eid al-Fitr'); expect(on('SA', 2027, 12, 25)).toBeNull(); expect(on('SA', 2027, 1, 1)).toBe("New Year's Day");
  });
  it('slow traffic down in bad weather and never speed it up', () => { for (const [n, [out, pace]] of Object.entries(WEATHER) as any) { expect(out, n).toBeLessThanOrEqual(1); expect(pace, n).toBeLessThanOrEqual(1); } expect(LANES.highway.capacity).toBeGreaterThan(LANES.arterial.capacity); });
});
describe('typical traffic', () => {
  it('is busier on a Tuesday at 8 AM than at 3 AM, and than on a Sunday at 8 AM', () => { for (const p of [ny, la, london, sydney, at('Tokyo', 'JP'), at('São Paulo', 'BR')]) { const rush = street(p, onDay(2027, 3, 9, 8)); expect(rush, p.city!).toBeGreaterThan(2 * street(p, onDay(2027, 3, 9, 3))); expect(rush, p.city!).toBeGreaterThan(street(p, onDay(2027, 3, 7, 8))); } });
  it('is light in New York at Christmas', () => { const x = flow(ny, onDay(2028, 12, 25, 14)), usual = flow(ny, onDay(2028, 12, 18, 14)); expect(x.holiday).toBe('Christmas Day'); expect(x.arterial.flow).toBeLessThan(0.85 * usual.arterial.flow); });
  it('rests on Fridays where Friday is a day off, and not in the Emirates', () => {
    for (const [city, c] of [['Riyadh', 'SA'], ['Cairo', 'EG']]) { const p = at(city, c); expect(flow(p, onDay(2027, 6, 11, 8)).day).toBe('free'); expect(flow(p, onDay(2027, 6, 13, 8)).day).toBe('work'); expect(street(p, onDay(2027, 6, 11, 8))).toBeLessThan(0.6 * street(p, onDay(2027, 6, 9, 8))); }
    expect(flow(at('Dubai', 'AE'), onDay(2027, 6, 11, 8)).day).toBe('work');
  });
  it('has its winter in July in Sydney', () => { const july = [2027, 7, 13, 17] as const, december = [2027, 12, 14, 17] as const; expect(street(sydney, onDay(...july))).toBeLessThan(street(sydney, onDay(...december))); expect(street(london, onDay(...july))).toBeGreaterThan(street(london, onDay(...december))); });
  it('fills Santa Cruz on a summer Saturday', () => { expect(cruz.city).toBe('Santa Cruz'); expect(street(cruz, onDay(2027, 7, 17, 12))).toBeGreaterThan(1.3 * street(cruz, onDay(2027, 1, 16, 12))); });
  it('is fuller in Santa Cruz on a Saturday in July than on the Wednesday before', () => { expect(street(cruz, onDay(2027, 7, 17, 12))).toBeGreaterThan(street(cruz, onDay(2027, 7, 14, 12))); expect(street(cruz, onDay(2027, 1, 16, 12))).toBeLessThan(1.1 * street(cruz, onDay(2027, 1, 13, 12))); });
  it('does not make a day off busier because a holiday falls on it', () => { const sunday = onDay(2028, 12, 24, 14), before = onDay(2028, 12, 17, 14); expect(flow(ny, sunday).holiday).toBeTruthy(); expect(street(ny, sunday)).toBeLessThanOrEqual(1.001 * street(ny, before)); });
  it('has more cars for hire in the middle of a city than at its edge', () => { const f = flow(ny, onDay(2027, 3, 9, 14)); expect(hireAt(f, 1).all).toBeGreaterThan(1.8 * hireAt(f, 25).all); });
  it('crawls in the rush hour of Los Angeles, more than in a small town', () => {
    const rush = flow(la, onDay(2027, 3, 9, 17.5)), night = flow(la, onDay(2027, 3, 9, 3)), town = flow(placeFor({ lat: 40.8, lon: -100.7, country: 'US' }), onDay(2027, 3, 9, 17.5));
    expect(rush.highway.speed).toBeLessThan(0.7 * night.highway.speed); expect(rush.highway.speed).toBeLessThan(town.highway.speed); expect(rush.highway.busy).toBeGreaterThan(town.highway.busy);
  });
  it('slows down in snow, more than in rain', () => { const w = onDay(2027, 1, 12, 11), [clear, rain, snow] = ['clear', 'rain', 'snow'].map(x => flow(ny, w, x).arterial); expect(snow.speed).toBeLessThan(rain.speed); expect(rain.speed).toBeLessThan(clear.speed); expect(snow.flow).toBeLessThan(clear.flow); });
});
