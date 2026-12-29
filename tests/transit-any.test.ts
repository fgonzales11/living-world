import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vehiclePositions } from '../server/src/adapters/transit/_gtfs.ts';
import type { Area, Get } from '../server/src/feeds/area.ts';
import type { GetBytes } from '../server/src/feeds/more/kinds.ts';
import table from '../server/src/feeds/more/_transit.json' with { type: 'json' };
import boxes from '../server/src/feeds/more/_transit-where.json' with { type: 'json' };
import { agenciesAt, hasTransit } from '../server/src/feeds/more/transit-where.ts';
import { vehicles, type Agency } from '../server/src/feeds/more/transit.ts';

/** GTFS-realtime written by hand: a field is its number, how it is written, and its bytes. */
const varint = (n: number): number[] => (n < 128 ? [n] : [(n % 128) | 128, ...varint(Math.floor(n / 128))]);
const whole = (no: number, n?: number) => (n == null ? [] : [...varint(no * 8), ...varint(n)]);
const real = (no: number, n?: number) => { if (n == null) return []; const b = Buffer.alloc(4); b.writeFloatLE(n); return [...varint(no * 8 + 5), ...b]; };
const part = (no: number, body?: number[] | string) => { if (body == null) return []; const b = typeof body === 'string' ? [...Buffer.from(body)] : body; return [...varint(no * 8 + 2), ...varint(b.length), ...b]; };
interface V { id: string; route?: string; lat: number; lon: number; bearing?: number; speed?: number; t?: number; occ?: number; label?: string }
const written = (t: number, ...l: V[]) => Buffer.from([...part(1, [...part(1, '2.0'), ...whole(3, Math.floor(t / 1000))]), ...l.flatMap((v) => part(2, [...part(1, 'e' + v.id), ...part(4, [
  ...part(1, part(5, v.route ?? '109999')), ...part(2, [...real(1, v.lat), ...real(2, v.lon), ...real(3, v.bearing), ...real(5, v.speed)]), ...whole(5, v.t && Math.floor(v.t / 1000)), ...part(8, [...part(1, v.id), ...part(2, v.label)]), ...whole(9, v.occ),
])]))]);

const SEATTLE: Area = { lat: 47.61, lon: -122.33, half: 12 }, now = Date.now(), at = { lat: 47.61, lon: -122.33 };
const agency = (id: string) => (table as unknown as Agency[]).find((a) => a.id === id)!;
const show = (id: string, area: Area, ...l: V[]) => vehicles(agency(id), vehiclePositions(written(now, ...l)), area, now);

describe('which agencies run at a place', () => {
  it('picks those whose stops are on the map', () => { expect(agenciesAt(47.6062, -122.3321, 12)).toEqual(['kcm', 'commtrans', 'soundtransit']); expect(agenciesAt(42.36, -71.06, 12)).toEqual(['mbta']); expect(agenciesAt(38.72, -9.14, 12)).toEqual(['carris-metropolitana']); });
  it('counts one just over the edge of the map', () => { const n = boxes.bigbluebus[2]; expect(agenciesAt(n + 0.1, -118.4, 12)).toContain('bigbluebus'); expect(agenciesAt(n + 0.12, -118.4, 12)).not.toContain('bigbluebus'); });
  it('knows where there are none', () => { expect(hasTransit(47.6, -122.3, 12)).toBe(true); expect(hasTransit(0, -140, 16)).toBe(false); });
  it('has a believable box and an address for each', () => { for (const a of table) { expect(a.vehicles).toMatch(/^https?:\/\//); expect(a.box).toEqual((boxes as any)[a.id]); const [s, w, n, e] = a.box; expect(n - s, a.id).toBeGreaterThan(0.05); expect(n - s, a.id).toBeLessThan(1.5); expect(e - w, a.id).toBeGreaterThan(0.05); expect(e - w, a.id).toBeLessThan(2); } expect(Object.keys(boxes)).toEqual(table.map((a) => a.id)); });
});

describe('the vehicles of an agency', () => {
  it('reads place, route, colour, speed and crowding', () => {
    const [e] = show('kcm', SEATTLE, { id: '7001', label: '7001', route: '100001', ...at, bearing: 90, speed: 8, t: now - 20e3, occ: 2 });
    expect(e).toMatchObject({ id: 'transit:kcm:7001', kind: 'bus', source: 'transit', basis: 'observed', label: '1', heading: 90, speed: 8, expires: now + 120e3, props: { route: '1', agency: 'King County Metro', vehicle: '7001', color: '#FDB71A', occupancy: 'FEW_SEATS_AVAILABLE' } });
    expect(e.t).toBe(Math.floor((now - 20e3) / 1000) * 1000); expect(e.lat).toBeCloseTo(47.61, 4);
  });
  it('says nothing of crowding when the agency does not, and tells empty from unknown', () => { const o = (occ?: number) => show('kcm', SEATTLE, { id: '1', ...at, occ })[0].props.occupancy; expect(o()).toBeUndefined(); expect(o(0)).toBe('EMPTY'); expect(o(5)).toBe('FULL'); expect(o(7)).toBeUndefined(); });
  it('leaves out one on no route and no trip', () => expect(show('kcm', SEATTLE, { id: '1', route: '', ...at }, { id: '2', ...at }).map((e) => e.props.vehicle)).toEqual(['2']));
  it('drops old fixes and what is off the map', () => expect(show('kcm', SEATTLE, { id: '1', ...at, t: now - 11 * 60e3 }, { id: '2', ...at, t: now - 9 * 60e3 }, { id: '3', lat: 47.9, lon: -122.33, t: now }).map((e) => e.props.vehicle)).toEqual(['2']));
  it('dates a fix without a time by its feed, and none in the future', () => { const d = vehiclePositions(written(now - 11 * 60e3, { id: '1', ...at })); expect(vehicles(agency('kcm'), d, SEATTLE, now)).toEqual([]); expect(show('kcm', SEATTLE, { id: '1', ...at, t: now + 90e3 })[0].t).toBe(now); });
  it('keeps the newer of two fixes of one vehicle', () => { const l = show('kcm', SEATTLE, { id: '1', ...at, t: now - 60e3, speed: 1 }, { id: '1', ...at, t: now - 5e3, speed: 2 }, { id: '1', ...at, t: now - 90e3, speed: 3 }); expect(l).toHaveLength(1); expect(l[0].speed).toBe(2); });
  it('names lines as riders do', () => {
    const say = (id: string, route: string) => { const [s, w, n, e] = (boxes as any)[id], lat = (s + n) / 2, lon = (w + e) / 2, [v] = show(id, { lat, lon, half: 12 }, { id: '1', route, lat, lon }); return [v.kind, v.label]; };
    expect(say('mbta', 'Red')).toEqual(['subway', 'Red Line']); expect(say('mbta', 'CR-Fitchburg')).toEqual(['commuter', 'Fitchburg Line']); expect(say('rtd', 'A')).toEqual(['commuter', 'A Line']); expect(say('marta', '26984')).toEqual(['subway', 'Blue Line']); expect(say('prt-rail', 'SLVR')).toEqual(['lightrail', 'Silver Line']);
    expect(say('kcm', '100340')).toEqual(['lightrail', 'South Lake Union Streetcar']); expect(say('kcm', '100336')).toEqual(['ferry', 'West Seattle Water Taxi']); expect(say('marc', '11705')).toEqual(['commuter', 'Penn Line']); expect(say('nywaterway', '11')).toEqual(['ferry', 'Port Imperial - Midtown/W39th']);
  });
  it('does not put an inner number on a label', () => { expect(show('kcm', SEATTLE, { id: '1', route: '109999', ...at })[0]).toMatchObject({ label: 'King County Metro', props: { route: undefined } }); expect(show('commtrans', SEATTLE, { id: '1', route: '999', ...at })[0].label).toBe('999'); });
});

describe('the feed', () => {
  const noJson: Get = async () => { throw new Error('not asked for'); };
  // each test with a feed that has kept nothing yet
  let ask: (area: Area, bytes: GetBytes) => Promise<any>;
  beforeEach(async () => { vi.resetModules(); const { transit } = await import('../server/src/feeds/more/transit.ts'); ask = (area, bytes) => transit(area, {}, noJson, bytes); });
  afterEach(() => { vi.useRealTimers(); });
  const only = (l: Record<string, Buffer>): GetBytes => async (url) => { for (const [k, b] of Object.entries(l)) if (url.includes(k)) return b; throw new Error('down'); };
  it('tells which agencies were silent and shows the rest', async () => { const m = await ask(SEATTLE, only({ kcm: written(now, { id: '1', route: '100001', ...at, t: now }), commtrans: Buffer.from('<html>') })); expect(m.entities).toHaveLength(1); expect(m.silent).toEqual(['Community Transit', 'Sound Transit']); expect(m.text).toBe('King County Metro'); });
  it('fails when all are', async () => { await expect(ask(SEATTLE, only({}))).rejects.toMatchObject({ status: 502 }); });
  it('takes an empty street at night for an answer', async () => expect(await ask(SEATTLE, only({ '': written(now) }))).toEqual({ now: expect.any(Number), entities: [] }));
  it('asks nobody where nobody runs', async () => { const b = vi.fn(); expect(await ask({ lat: 0, lon: -140, half: 12 }, b)).toEqual({ now: expect.any(Number), entities: [] }); expect(b).not.toHaveBeenCalled(); });
  it('shows once a bus that is in two feeds, but two buses of one number', async () => { const b = (lat: number) => written(now, { id: '9', ...at, lat, t: now }); expect((await ask(SEATTLE, only({ kcm: b(47.61), commtrans: b(47.6101) }))).entities).toHaveLength(1); vi.resetModules(); const { transit } = await import('../server/src/feeds/more/transit.ts'); expect((await transit(SEATTLE, {}, noJson, only({ kcm: b(47.61), commtrans: b(47.65) }))).entities).toHaveLength(2); });
  it('asks an agency once in 15 seconds for all parts of its city, and keeps its last answer through two minutes of silence', async () => {
    vi.useFakeTimers({ now, toFake: ['Date'] }); let up = true; const b = vi.fn(async () => { if (!up) throw new Error('down'); return written(now, { id: '1', ...at, t: now }); });
    await ask(SEATTLE, b); await ask({ ...SEATTLE, lat: 47.6 }, b); expect(b).toHaveBeenCalledTimes(3);
    up = false; vi.setSystemTime(now + 20e3); expect((await ask(SEATTLE, b)).entities).toHaveLength(1); expect(b).toHaveBeenCalledTimes(6);
    vi.setSystemTime(now + 25e3); await ask(SEATTLE, b); expect(b).toHaveBeenCalledTimes(6);
    vi.setSystemTime(now + 130e3); await expect(ask(SEATTLE, b)).rejects.toThrow();
  });
});
