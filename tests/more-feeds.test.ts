import { describe, expect, it } from 'vitest';
import { docks, near } from '../server/src/feeds/more/bikes.ts';
import { airNow, airWord, quakes } from '../server/src/feeds/more/ground.ts';
import { alerts, plainly } from '../server/src/feeds/more/hazards.ts';
import { radar } from '../server/src/feeds/more/radar.ts';
import { closures, districts, signs } from '../server/src/feeds/more/roads.ts';
import { rivers, tide } from '../server/src/feeds/more/water.ts';
import { nearStates, underRadar } from '../server/src/feeds/more/where.ts';

const SF = { lat: 37.79, lon: -122.4, half: 12 }, now = Date.UTC(2026, 11, 29, 9), s = (ms: number) => String(ms / 1000);

describe('bike share', () => {
  const st = (o: any = {}) => ({ id: 'a', name: 'Market St', latitude: 37.79, longitude: -122.4, free_bikes: 4, empty_slots: 11, timestamp: '2026-12-29T08:59:02.822842+00:00Z', extra: { ebikes: 2, slots: 15 }, ...o });
  const show = (...l: any[]) => docks({ network: { id: 'bay', name: 'Bay Wheels', stations: l } }, SF, now);
  it('reads a dock, and its odd way of writing the time', () => { const [e] = show(st()); expect(e).toMatchObject({ kind: 'bikeshare', label: 'Market St', props: { bikes: 4, ebikes: 2, docks: 11, capacity: 15 } }); expect(now - e.t).toBe(57178); });
  it('leaves out docks off the map and docks silent for a day', () => expect(show(st({ latitude: 38.3 }), st({ timestamp: '2026-12-20T00:00:00Z' }))).toEqual([]));
  it('takes an empty Lime rack for a rack', () => expect(docks({ network: { id: 'lime-san-francisco', name: 'Lime', stations: [st({ free_bikes: 0 }), st({ id: 'b' })] } }, SF, now)).toHaveLength(1));
  it('picks the networks near by, the nearest first', () => { const n = (id: string, latitude: number) => ({ id, name: id, location: { latitude, longitude: -122.4, city: '' } }); expect(near([n('far', 40), n('b', 37.9), n('a', 37.8)], SF).map((x) => x.id)).toEqual(['a', 'b']); });
});

describe('the water', () => {
  it('reads a tide, and takes an empty level for no level', () => { const g = { id: '9414290', name: 'San Francisco', lat: 37.8, lng: -122.46 }; expect(tide(g, { data: [{ t: '2026-12-29 08:54', v: '1.234' }] })).toMatchObject({ t: Date.UTC(2026, 11, 29, 8, 54), props: { readings: [{ name: 'Water level', value: 1.23 }] } }); expect(tide(g, { data: [{ t: '2026-12-29 08:54', v: '' }] })).toBeUndefined(); expect(tide(g, { error: { message: 'No data was found' } })).toBeUndefined(); });
  it('puts a river\'s height and flow on one gauge, in metres', () => {
    const f = (o: any) => ({ geometry: { coordinates: [-122.4, 37.8] }, properties: { monitoring_location_id: 'USGS-1', time: '2026-12-29T08:45:00+00:00', parameter_code: '00065', value: '10', ...o } });
    const l = rivers({ features: [f({}), f({ parameter_code: '00060', value: '100' }), f({ monitoring_location_id: 'USGS-2', time: '2019-01-01T00:00:00Z' })] }, SF, now, { 'USGS-1': 'ISLAIS CREEK AT SAN FRANCISCO, CA' });
    expect(l).toHaveLength(1); expect(l[0].label).toBe('Islais Creek at San Francisco, CA'); expect(l[0].props.readings).toEqual([{ name: 'River height', value: 3.05, unit: 'm on the gauge' }, { name: 'Flow', value: 2.83, unit: 'm³/s' }]);
  });
});

describe('weather alerts', () => {
  const a = (o: any = {}) => ({ id: 'x', properties: { id: 'x', event: 'Flood Watch', status: 'Actual', messageType: 'Alert', severity: 'Severe', certainty: 'Possible', sent: '2026-12-29T08:00:00Z', onset: '2026-12-29T08:00:00Z', ends: '2026-12-30T08:00:00Z', areaDesc: 'San Francisco', description: 'Rain.', ...o } });
  it('shows what is in force, once', () => { const l = alerts({ features: [a(), a({ id: 'y' }), a({ id: 'z', event: 'Gale Warning', severity: 'Moderate' })] }, SF, now); expect(l.map((e) => [e.title, e.kind, e.severity])).toEqual([['Flood Watch', 'flood', 3], ['Gale Warning', 'weather-alert', 2]]); });
  it('leaves out tests, cancellations and what is over', () => expect(alerts({ features: [a({ status: 'Test' }), a({ messageType: 'Cancel' }), a({ ends: '2026-12-29T07:00:00Z' })] }, SF, now)).toEqual([]));
});

describe('air and ground', () => {
  it('names the step of the index', () => { expect([20, 51, 101, 151, 201, 301].map(airWord)).toEqual(['Good', 'Moderate', 'Unhealthy for sensitive groups', 'Unhealthy', 'Very unhealthy', 'Hazardous']); expect(airNow({ current: { us_aqi: 42, pm2_5: 5, time: now / 1000 } }, SF, now)).toMatchObject({ basis: 'estimated', label: 'Air quality: good' }); });
  it('marks earthquakes on the map and tells of the strongest near by', () => { const q = (id: string, mag: number, lat: number) => ({ id, properties: { type: 'earthquake', mag, place: id, time: now - 3600e3 }, geometry: { coordinates: [-122.4, lat, 8] } }), r = quakes({ features: [q('Here', 2.6, 37.8), q('Away', 4.1, 38.5)] }, SF, now); expect(r.events.map((e) => e.place)).toEqual(['Here']); expect(r.text).toContain('strongest 4.1 (Away)'); });
});

describe('California\'s highways', () => {
  const c = (o: any = {}, index = 'C1') => ({ lcs: { index, recordTimestamp: { recordEpoch: s(now) }, location: { travelFlowDirection: 'East', begin: { beginLocationName: 'First St', beginNearbyPlace: 'San Francisco', beginLatitude: '37.79', beginLongitude: '-122.4', beginRoute: 'I-80' }, end: { endLocationName: 'Fremont St', endLatitude: '37.8', endLongitude: '-122.39' } }, closure: { closureTimestamp: { closureStartEpoch: s(now - 3600e3), closureEndEpoch: s(now + 3600e3), isClosureEndIndefinite: 'false' }, facility: 'Mainline', typeOfClosure: 'Lane', typeOfWork: 'Paving', lanesClosed: '1', totalExistingLanes: '4', estimatedDelay: 'Not Reported', ...o } } });
  it('knows the districts of a map', () => { expect(districts(SF)).toEqual([4]); expect(districts({ lat: 40.7, lon: -74, half: 12 })).toEqual([]); });
  it('shows a closure in force and draws its length', () => expect(closures({ data: [c()] }, SF, now)[0]).toMatchObject({ title: 'I-80 east: lanes closed', detail: 'Paving. First St to Fremont St', severity: 1, basis: 'scheduled', props: { lanes: '1 of 4', path: [[37.79, -122.4], [37.8, -122.39]] } }));
  it('says since when a long closure stands', () => expect(closures({ data: [c({ closureTimestamp: { closureStartEpoch: s(Date.UTC(2023, 5, 23, 5)), isClosureEndIndefinite: 'true' } })] }, SF, now)[0].detail).toBe('Paving. First St to Fremont St. In force since June 2023'));
  it('leaves out what is to come, over, called off or finished', () => { const t = (a: number, b: number) => ({ closureTimestamp: { closureStartEpoch: s(now + a), closureEndEpoch: s(now + b) } }); expect(closures({ data: [c(t(1e6, 2e6)), c(t(-2e6, -1e6), 'C2'), c({ code1022: { isCode1022: 'true' } }, 'C3'), c({ code1098: { isCode1098: 'true' } }, 'C4')] }, SF, now)).toEqual([]); });
  it('reads a sign\'s two pages, and leaves out dark ones', () => { const g = (display: string, a = '') => ({ cms: { index: '1', inService: 'true', location: { district: '4', latitude: '37.79', longitude: '-122.4', route: 'I-80', direction: 'West' }, message: { display, phase1: { phase1Line1: a, phase1Line2: 'CLOSED' }, phase2: { phase2Line1: 'USE I-880' } } } }); expect(signs({ data: [g('2 Page (Normal)', 'TUBE'), g('Blank')] }, SF, now).map((e) => e.label)).toEqual(['TUBE CLOSED / USE I-880']); });
});

describe('the radar', () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  it('gives a picture and where it lies', async () => { const r = await radar(SF, {}, async () => ({}), async () => png); expect(r.picture!.url).toMatch(/^data:image\/png;base64,iVBOR/); expect(r.picture!.bounds[0]).toBeLessThan(-122.6); });
  it('takes a page of words for a failure', () => expect(radar({ ...SF, lat: 37 }, {}, async () => ({}), async () => Buffer.from('<ServiceException>'))).rejects.toThrow('no picture'));
});

it('offers American layers in America alone', () => { expect(nearStates(21.3, -157.86)).toBe(true); expect(underRadar(21.3, -157.86)).toBe(false); expect(nearStates(38.7, -9.14)).toBe(false); expect(underRadar(40.7, -74)).toBe(true); });

it('an alert is told in plain words, without the where and when the panel already gives', () => {
  expect(plainly('* WHAT...South winds 20 to 30 mph.\n\n* WHERE...The Bay\nArea.\n\n* WHEN...From 1 PM.\n\n* IMPACTS...Damaging winds.')).toBe('South winds 20 to 30 mph. Impacts: Damaging winds.');
  expect(plainly('* WHAT...For the High Surf Advisory, large waves. For the Coastal Flood Watch, up to 2 feet of water. * IMPACTS...Closed roads.', 'Coastal Flood Watch')).toBe('up to 2 feet of water. Impacts: Closed roads.');
  expect(plainly('Minor flooding\nis possible.')).toBe('Minor flooding is possible.');
});
