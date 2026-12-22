import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { answer } from '../server/src/feeds/answer.ts';
import { aircraft, airportsNear } from '../server/src/feeds/air.ts';
import { areaOf, Kept, within, type Get } from '../server/src/feeds/area.ts';
import { ships } from '../server/src/feeds/sea.ts';
import { shipSize } from '../server/src/adapters/sea/_ships.ts';
import { aircraftModel, aircraftSize, hullOf, skyY, TRUE_SKY } from '../web/src/live/sizes.ts';
import { MODELS } from '../web/src/live/models.ts';

const LA = { lat: 33.94, lon: -118.41, half: 12 }, now = Date.now();
/** 5 km out on the approach to 25L at Los Angeles, on the glide path, and one just off the end of 25R. */
const landing = { hex: 'a1b2c3', flight: 'DAL123  ', t: 'A321', desc: 'AIRBUS A-321', lat: 33.9445, lon: -118.325, alt_baro: 1000, alt_geom: 860, gs: 140, track: 263, baro_rate: -700, category: 'A3', seen_pos: 1 };
const climbing = { hex: 'a1b2c4', flight: 'UAL9', t: 'B77W', lat: 33.9365, lon: -118.44, alt_baro: 900, gs: 170, track: 263, baro_rate: 2200, category: 'A5', seen_pos: 0 };

describe('the question a map asks', () => {
  it('needs a place on earth and a map of a size there is', () => { const a = (s: string) => areaOf(new URLSearchParams(s)); expect(a('at=33.9412,-118.4089&half=12')).toEqual({ lat: 33.94, lon: -118.41, half: 12 }); for (const s of ['', 'at=', 'at=,', 'at=95,0', 'at=1,2,3', 'at=x,y', 'at=1,2&half=99', 'at=1,2&half=0']) expect(a(s)).toBeUndefined(); });
  it('keeps to the square, across the date line too', () => { expect(within(LA, 33.94, -118.3)).toBe(true); expect(within(LA, 34.2, -118.41)).toBe(false); expect(within({ lat: -17, lon: 179.98, half: 12 }, -17, -179.95)).toBe(true); });
  it('answers 400 to nonsense and 502 when the provider is down, never throwing', async () => { expect((await answer('air', new URLSearchParams(), {})).status).toBe(400); expect((await answer('x', new URLSearchParams('at=1,2'), {})).status).toBe(400); const down: Get = async () => { throw new Error('no'); }; const r = await answer('sea', new URLSearchParams('at=1,2'), {}, down); expect(r.status).toBe(502); expect(r.headers['cache-control']).toBe('no-store'); });
  it('asks a provider once for many who ask together, and keeps the last answer through a short outage', async () => { const k = new Kept<number>(1000, 60e3); let n = 0; const make = async () => ++n; expect(await Promise.all([k.of('a', make), k.of('a', make), k.of('a', make)])).toEqual([1, 1, 1]); expect(await k.of('a', async () => { throw new Error(); }, Date.now() + 5000)).toBe(1); await expect(k.of('a', async () => { throw new Error(); }, Date.now() + 120e3)).rejects.toThrow(); });
});

describe('planes over any place', () => {
  const airports = airportsNear(LA), show = (list: any[], via: 'adsb.fi' | 'adsb.lol' = 'adsb.fi', qnh?: number) => aircraft(list, { area: LA, airports, now, via, qnh });
  it('finds the airports of the place', () => { expect(airports[0].iata).toBe('LAX'); expect(airports[0].runways.length).toBe(8); expect(airportsNear({ lat: 0, lon: -140, half: 12 })).toEqual([]); });
  it('tells a landing from a take-off, and at which runway', () => { const [a, b] = show([landing, climbing]); expect(a.props.phase).toMatch(/^Landing at LAX, runway 25/); expect(b.props.phase).toMatch(/^Taking off from LAX, runway 25/); });
  it('knows a runway high above the sea', () => { const D = { lat: 39.86, lon: -104.67, half: 12 }, ap = airportsNear(D), r = ap[0].runways.find((q) => q.id === '35L')!; expect(ap[0].iata).toBe('DEN'); const e = aircraft([{ ...landing, lat: r.lat - 0.045, lon: r.lon, track: r.hdg, alt_baro: Math.round((ap[0].elev + 270) / 0.3048) }], { area: D, airports: ap, now, via: 'adsb.fi' }); expect(e[0].props.phase).toBe('Landing at DEN, runway 35L'); });
  it('measures height by the day\'s pressure', () => { expect(show([landing])[0].alt).toBe(305); expect(show([landing], 'adsb.fi', 1023)[0].alt).toBe(385); });
  it('withholds the military, the anonymous and what a source cannot vouch for', () => { expect(show([{ ...landing, hex: 'ae1234' }, { ...landing, hex: '~abc' }, { ...landing, dbFlags: 8 }])).toEqual([]); expect(show([{ hex: 'a00001', t: 'C172', flight: 'N123AB', lat: 33.95, lon: -118.4, alt_baro: 2000 }], 'adsb.lol')).toEqual([]); const [p] = show([{ hex: 'a00001', t: 'C172', flight: 'N123AB', lat: 33.95, lon: -118.4, alt_baro: 2000 }]); expect(JSON.stringify(p)).not.toMatch(/N123AB|a00001/); });
  it('takes no control tower or airport van for a plane', () => { const g = { ...landing, alt_baro: 'ground' }; expect(show([{ ...g, t: 'TWR' }, { ...g, category: 'C2' }])).toEqual([]); });
  it('leaves out planes parked off the map', () => { expect(show([{ ...landing, alt_baro: 'ground' }, { ...landing, hex: 'a1b2c9', alt_baro: 'ground', lat: 34.2 }])).toHaveLength(1); });
});

describe('ships', () => {
  const f = (p: any, at = [-118.4, 33.93]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { mmsi: 366999712, seen: new Date(now - 30e3).toISOString(), type: 70, name: 'EVER GIVEN', length: 400, beam: 59, sog: 10, cog: 90, ...p } });
  const show = (...l: any[]) => ships({ type: 'FeatureCollection', features: l }, LA, now);
  it('reads size, speed and kind', () => { const [e] = show(f({})); expect(e).toMatchObject({ kind: 'vessel', label: 'Ever Given', props: { class: 'container', length: 400, beam: 59 } }); expect(e.speed).toBeCloseTo(5.14, 1); });
  it('drops shore stations, what is off the map and what has gone quiet', () => expect(show(f({ mmsi: 3669997 }), f({ mmsi: 366999713 }, [-117, 33.9]), f({ mmsi: 366999714, seen: new Date(now - 40 * 60e3).toISOString() }))).toEqual([]));
  it('tells a container ship of no known line from a bulk carrier by its proportions', () => { const c = (length: number, beam: number) => show(f({ name: 'AMBITION', length, beam }))[0].props.class; expect(c(366, 48)).toBe('container'); expect(c(292, 45)).toBe('cargo'); expect(c(362, 65)).toBe('cargo'); });
  it('takes a 130 m yacht of no known beam for a slip of the finger', () => { expect(shipSize(130, undefined, 'pleasure').length).toBeUndefined(); expect(shipSize(72, 16, 'pleasure').length).toBe(72); });
  it('puts the hull, not the antenna, where the ship is', () => {
    const p = { heading: 90, to_bow: 320, to_stern: 80, to_port: 20, to_starboard: 39 }, [a] = show(f(p)), [b] = show(f({ ...p, to_bow: 0, to_stern: 400 }));
    expect((a.lon + 118.4) * 111200 * Math.cos((33.93 * Math.PI) / 180)).toBeCloseTo(120, 0); expect((33.93 - a.lat) * 111200).toBeCloseTo(9.5, 0); expect(b.lon).toBe(-118.4);
  });
  it('refuses an answer that is not a collection', () => expect(() => ships({ error: 'x' }, LA)).toThrow());
  it('does not believe an impossible size', () => { expect(shipSize(1022, 126)).toEqual({ length: undefined, beam: undefined }); expect(shipSize(200, 0)).toEqual({ length: 200, beam: undefined }); expect(shipSize(20, 60)).toEqual({ length: 20, beam: undefined }); expect(show(f({ type: 52, length: 210, beam: 32 }))[0].props.length).toBeUndefined(); expect(show(f({ type: 80, length: 333, beam: 60 }))[0].props.length).toBe(333); });
});

describe('true sizes', () => {
  const box = (k: string) => { const g = MODELS[k].geo; g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()); };
  it('every miniature is as long and as wide as it says', () => { for (const [k, m] of Object.entries(MODELS)) { if (['subway', 'trolley', 'coach', 'loco', 'bus', 'artic', 'shuttle'].includes(k)) continue; const s = box(k); expect(s.z / m.len, k + ' length').toBeGreaterThan(0.94); expect(s.z / m.len, k + ' length').toBeLessThan(1.06); expect(s.x / m.wide, k + ' width').toBeGreaterThan(0.94); expect(s.x / m.wide, k + ' width').toBeLessThan(1.06); } });
  it('draws a ship at the size it reports', () => { expect(hullOf('container', 400, 59)).toMatchObject({ model: 'container', len: 400, beam: 59, told: true }); expect(hullOf('sailing', 11)).toMatchObject({ model: 'sail', len: 11 }); });
  it('gives a likely size to one that reports none, and a likely beam', () => {
    expect(hullOf('tug')).toMatchObject({ len: 28, beam: 10, told: false }); expect(hullOf('nonsense').len).toBe(18);
    for (const c of ['cargo', 'container', 'tanker', 'cruise', 'ferry', 'fishing', 'other', 'sailing', 'pleasure']) for (const L of [8, 30, 120, 250, 400]) { const b = hullOf(c, L).beam; expect(L / b, `${c} ${L}`).toBeGreaterThan(1.55); expect(L / b, `${c} ${L}`).toBeLessThan(10); }
    expect(hullOf('container', 400).beam).toBeGreaterThan(48); expect(hullOf('container', 400).beam).toBeLessThan(64);
  });
  it('keeps every ship a believable height above the water', () => { for (const [c, L, lo, hi] of [['container', 400, 55, 90], ['cruise', 340, 50, 80], ['tanker', 330, 40, 70], ['cargo', 90, 10, 25], ['tug', 28, 9, 18], ['sailing', 12, 11, 20], ['ferry', 30, 6, 13], ['ferry', 180, 25, 45], ['other', 110, 20, 40], ['pleasure', 12, 3, 7]] as const) { const h = hullOf(c, L), m = MODELS[h.model]; m.geo.computeBoundingBox(); const top = m.geo.boundingBox!.max.y * (h.len / m.len); expect(top, `${c} ${L}`).toBeGreaterThan(lo); expect(top, `${c} ${L}`).toBeLessThan(hi); } });
  it('draws planes as large as they are built', () => { expect(aircraftSize('B738')).toEqual({ len: 39.5, span: 35.8 }); expect(aircraftSize('A388')!.span).toBeGreaterThan(79); expect(aircraftSize('ZZZZ')).toBeUndefined(); for (const t of ['A19N', 'E295', 'E190', 'BCS3']) expect(aircraftModel(t)).toBe('narrow'); expect(aircraftModel('B350')).toBe('prop'); });
  it('flies them at their true height until well clear of the ground', () => { expect(skyY(1400)).toBe(1400); expect(skyY(1700, 1600)).toBe(1700); expect(skyY(1600 + TRUE_SKY + 1000, 1600)).toBeCloseTo(1600 + TRUE_SKY + 220); });
});

describe('a page without its feed', () => {
  const r = (status: number, type: string) => new Response('', { status, headers: { 'content-type': type } });
  it('gives up only where there is no feed, not on a passing error page', async () => {
    const { noFeed } = await import('../web/src/stream/feeds.ts');
    expect(noFeed(r(200, 'text/html'))).toBe(true); expect(noFeed(r(404, 'text/html'))).toBe(true);
    for (const s of [429, 500, 502, 503, 504]) expect(noFeed(r(s, 'text/html')), String(s)).toBe(false); expect(noFeed(r(502, 'application/json'))).toBe(false); expect(noFeed(r(200, 'application/json; charset=utf-8'))).toBe(false);
  });
});
