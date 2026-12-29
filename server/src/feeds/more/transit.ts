/**
 * Buses, trains, trams and ferries of any place, from the agencies that publish GTFS-realtime vehicle positions for
 * anyone to read. tools/transit-feeds.mjs picks the agencies and writes down their routes.
 */
import type { Entity } from '../../../../shared/model.ts';
import { kindOf, OCC, vehiclePositions, type RtVehicle } from '../../adapters/transit/_gtfs.ts';
import { Failed, Kept, within, type Area } from '../area.ts';
import type { Feed, GetBytes } from './kinds.ts';
import table from './_transit.json' with { type: 'json' };
import { agenciesAt } from './transit-where.ts';

type Route = [short: string, name: string, type: number, color: string];
export interface Agency { id: string; name: string; vehicles: string; routes: Record<string, Route> }
type Heard = { t?: number; vehicles: RtVehicle[] };
const AGENCIES = new Map((table as unknown as Agency[]).map((a) => [a.id, a])), OLD = 10 * 60e3, AGAIN = 15e3;

/** Some agencies number their routes as riders know them, others by an inner number that would only mislead on a label. */
const plain = new Map<string, boolean>();
function tells(a: Agency): boolean {
  let p = plain.get(a.id);
  if (p === undefined) { const l = Object.entries(a.routes), bare = (s: string) => s.replace(/^0+(?=.)/, ''); plain.set(a.id, (p = l.filter(([id, r]) => bare(id) === bare(r[0])).length * 2 > l.length)); }
  return p;
}
/** What riders call a line on rails: its name when it has one, not the two ends it runs between. */
function line([short, name]: Route): string {
  if (!short || /\b(line|rail|railway|streetcar|tram|trolley|star|incline|route)\b/i.test(name)) return name;
  if (/^[A-Z]{3,}$/.test(short)) return `${short[0]}${short.slice(1).toLowerCase()} Line`;
  return /^\w{1,2}$/.test(short) ? `${short} Line` : short;
}

const bare = (s: string) => s.replace(/^\[\w+\]/, '');
export function vehicles(a: Agency, d: Heard, area: Area, now = Date.now()): Entity[] {
  const out = new Map<string, Entity>();
  for (const v of d.vehicles) {
    // on no route and no trip it stands in a garage or drives back to one: at night that is most of what some agencies send
    if (!v.route && !v.trip) continue;
    const t = Math.min(v.t ?? d.t ?? now, now), id = `transit:${a.id}:${v.id}`;
    if (!v.id || now - t > OLD || !within(area, v.lat, v.lon) || (out.get(id)?.t ?? 0) >= t) continue;
    // a route newer than the table is named only where its id is what riders know it by
    // (Lisbon puts the timetable's number before both the route and the bus: [LA77N]1211_0)
    const r = v.route ? a.routes[v.route] ?? a.routes[bare(v.route)] : undefined, kind = kindOf(r?.[2]), short = r ? r[0] : v.route && tells(a) ? v.route : '', name = r?.[1] || short;
    out.set(id, {
      id, kind, source: 'transit', basis: 'observed', label: (kind === 'bus' ? short || name : kind === 'ferry' ? name : r && line(r)) || a.name,
      lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 120e3,
      props: { route: (kind === 'bus' ? short : v.route) || undefined, routeName: name || undefined, agency: a.name, vehicle: bare(v.label || v.id), color: r?.[3] ? '#' + r[3] : undefined, occupancy: v.occupancy == null ? undefined : OCC[v.occupancy] },
    });
  }
  return [...out.values()];
}

/** One answer an agency, whichever part of its city is looked at. One that failed is left alone for as long as one that answered. */
const kept = new Kept<Heard>(AGAIN, 120e3), failed = new Map<string, number>();
const hear = (a: Agency, bytes: GetBytes) => kept.of(a.id, async () => {
  if (Date.now() - (failed.get(a.id) ?? 0) < AGAIN) throw new Failed(502, `${a.name} did not answer a moment ago`);
  try {
    const d = vehiclePositions(await bytes(a.vehicles, 8000));
    if (!d.t && !d.vehicles.length) throw new Failed(502, `${a.name} sent something unexpected`);
    failed.delete(a.id); return d;
  } catch (e) { failed.set(a.id, Date.now()); throw e; }
});

export const transit: Feed = async (area, _env, _get, bytes) => {
  const here = agenciesAt(area.lat, area.lon, area.half).map((id) => AGENCIES.get(id)!), heard = await Promise.allSettled(here.map((a) => hear(a, bytes)));
  const now = Date.now(), silent: string[] = [], names: string[] = [], entities: Entity[] = [], seen = new Map<string, Entity[]>();
  heard.forEach((h, i) => {
    if (h.status === 'rejected') { silent.push(here[i].name); return; }
    const mine = vehicles(here[i], h.value, area, now); if (mine.length) names.push(here[i].name);
    for (const e of mine) {
      // a bus that one agency drives for another can be in the feeds of both
      const no = String(e.props.vehicle), same = seen.get(no) ?? [];
      if (same.some((o) => o.props.agency !== e.props.agency && within({ lat: o.lat, lon: o.lon, half: 0.5 }, e.lat, e.lon, 0))) continue;
      seen.set(no, [...same, e]); entities.push(e);
    }
  });
  if (here.length && silent.length === here.length) throw new Failed(502, `${silent.join(', ')} did not answer`);
  return { now, entities, ...(silent.length ? { silent } : {}), ...(names.length ? { text: names.join(', ') } : {}) };
};
