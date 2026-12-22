/**
 * Aircraft over any place: community ADS-B receivers, by way of adsb.fi and, when it does not answer, adsb.lol. The rules
 * on who is shown and what is said of them are the baked cities' own (adapters/air/_privacy.ts); what differs is that the
 * place comes with the question, so its airports are looked up and not read from a city file.
 */
import type { Entity } from '../../../shared/model.ts';
import type { RunwayPair } from '../../../shared/city.ts';
import { AIRLINE, CARRIERS, isHeli, notAPlane, privateId, withhold, type Ac } from '../adapters/air/_privacy.ts';
import { classify, runwayEnds, type RunwayEnd } from '../adapters/air/_approach.ts';
import { airlineName, route, warm, type Loader } from '../adapters/air/_routes.ts';
import { distM, FT, MPS_PER_KNOT } from '../core/plain.ts';
import { Failed, Kept, within, type Area, type Env, type Get } from './area.ts';
import table from './airports.json' with { type: 'json' };

export interface Airport { icao: string; iata: string; name: string; lat: number; lon: number; elev: number; runways: RunwayEnd[] }
const ROWS = table as unknown as [string, string, string, number, number, number, RunwayPair[]][];
/** Airports with scheduled flights that lie on the map or whose approaches cross it, the nearest first. */
export function airportsNear(a: Area, km = a.half * 1.42 + 16): Airport[] {
  return ROWS.filter((r) => Math.abs(r[3] - a.lat) < 1 && distM(a.lat, a.lon, r[3], r[4]) < km * 1000)
    .map(([icao, iata, name, lat, lon, elev, runways]) => ({ icao, iata, name, lat, lon, elev, runways: runwayEnds(runways) }))
    .sort((x, y) => distM(a.lat, a.lon, x.lat, x.lon) - distM(a.lat, a.lon, y.lat, y.lon));
}

export type Via = 'adsb.fi' | 'adsb.lol';
/** hex → last time adsb.fi (which carries owners and privacy flags) showed it may be published */
const cleared = new Map<string, number>();
const typeTitle = (s: string) => s.replace(/(?<![\w-])([A-Z])([A-Z]{2,})(?![\w-])/g, (_, a, b) => a + b.toLowerCase()).replace(/\b(Airbus A)-(\d)/, '$1$2');

/** The pressure at sea level, hPa: what crews nearby have set, and otherwise what the page's weather says. */
export function qnhOf(list: Ac[], told?: number): number {
  const q = list.map((a) => a.nav_qnh).filter((v): v is number => !!v && v > 940 && v < 1060 && Math.abs(v - 1013.25) > 0.3).sort((a, b) => a - b);
  return q.length >= 5 ? q[q.length >> 1] : told && told > 900 && told < 1080 ? told : 1013.25;
}

/** What the receivers heard → what the map shows. */
export function aircraft(list: Ac[], o: { area: Area; airports: Airport[]; now: number; via: Via; qnh?: number }): Entity[] {
  const out: Entity[] = [], t0 = Date.now(), qnh = qnhOf(list, o.qnh);
  for (const a of list) {
    if (a.lat == null || a.lon == null || notAPlane(a)) continue;
    const ground = a.alt_baro === 'ground', age = a.seen_pos ?? 0; if (age > (ground ? 120 : 60)) continue;
    if (ground && !within(o.area, a.lat, a.lon, 0)) continue;   // off the map there is no ground to stand on
    const call = a.flight?.trim() || undefined, airline = call && AIRLINE.test(call) ? call : undefined;
    // adsb.lol says nothing of owners, so there only what adsb.fi has cleared or a known carrier flies is shown
    if (withhold(a) || (o.via === 'adsb.lol' && !cleared.has(a.hex) && !(airline && CARRIERS.has(airline.slice(0, 3))))) { cleared.delete(a.hex); continue; }
    if (o.via === 'adsb.fi') cleared.set(a.hex, t0);
    // Height above the sea is pressure height put right for the day's pressure. GPS height is above the ellipsoid, which
    // lies up to 100 m from the sea depending on where one is, so it is used only when there is nothing else.
    const alt = ground ? undefined : typeof a.alt_baro === 'number' ? a.alt_baro * FT + (qnh - 1013.25) * 8.23 : a.alt_geom != null ? a.alt_geom * FT : undefined;
    if (!ground && alt == null) continue;
    const rate = a.baro_rate ?? a.geom_rate, vr = rate == null ? undefined : (rate * FT) / 60, gs = a.gs == null ? undefined : a.gs * MPS_PER_KNOT, heli = isHeli(a);
    let use: { op: 'arr' | 'dep'; rwy: string; at: Airport } | undefined;
    if (alt != null && !heli && gs != null && a.track != null && vr != null) for (const p of o.airports) {
      if (distM(a.lat, a.lon, p.lat, p.lon) > 20e3) continue;
      const r = classify({ lat: a.lat, lon: a.lon, alt: alt - p.elev, track: a.track, gs, vr }, p.runways); if (r) { use = { ...r, at: p }; break; }
    }
    const leg = airline ? route(airline, a.lat, a.lon, use?.op, use?.at.icao) : undefined, name = airline && airlineName(airline), typeName = a.desc ? typeTitle(a.desc) : undefined;
    out.push({
      id: 'aircraft:' + (airline ? a.hex : privateId(a.hex)), kind: heli ? 'helicopter' : 'aircraft', source: 'aircraft', basis: 'observed',
      // a registration used as a callsign identifies its owner, so private aircraft are described by type only
      label: airline ? (name ? `${name} ${AIRLINE.exec(airline)![2]}` : airline) : typeName ?? a.t ?? (heli ? 'Helicopter' : 'Private aircraft'),
      lat: a.lat, lon: a.lon, alt: alt == null ? undefined : Math.round(alt), heading: (ground ? a.true_heading ?? a.track : a.track ?? a.true_heading) ?? undefined, speed: gs == null ? undefined : +gs.toFixed(1), t: o.now - age * 1000,
      expires: t0 + (o.via === 'adsb.fi' ? 60e3 : 200e3),
      props: {
        callsign: airline, type: a.t, typeName, category: a.category, onGround: ground || undefined, vr: vr == null ? undefined : +vr.toFixed(1), airline: name,
        from: leg?.from, to: leg?.to, routeBasis: leg ? 'scheduled' : undefined, runway: use?.rwy, airport: use?.at.iata,
        phase: use ? (use.op === 'arr' ? `Landing at ${use.at.iata}, runway ${use.rwy}` : `Taking off from ${use.at.iata}, runway ${use.rwy}`) : undefined, via: o.via,
      },
    });
  }
  if (cleared.size > 20000) for (const [h, t] of cleared) if (t0 - t > 3600e3) cleared.delete(h);
  return out;
}

export interface Air { now: number; via: Via; entities: Entity[]; airports: { iata: string; name: string; lat: number; lon: number }[] }
/** adsb.fi takes one request a second from an address, whoever here is asking; adsb.lol 500 a day without a key, 1,000 with a free one. */
const FI_GAP = 1100, LOL_EVERY = { keyless: 175e3, keyed: 90e3 };
const kept = new Kept<Air>(4500, 45e3), slow = new Kept<Air>(LOL_EVERY.keyless, 200e3), st = { fiNext: 0, fiAfter: 0, fiFails: 0, lolAfter: 0 };
const text = new Map<string, unknown>();
const loader: Loader = { cacheGet: (k) => text.get(k) as any, cacheSet: (k, v) => { text.set(k, v); }, text: async (url, o) => { const r = await fetch(url, { signal: AbortSignal.timeout(o?.timeoutMs ?? 15e3) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); } };

export function air(area: Area, env: Env, get: Get, qnh?: number): Promise<Air> {
  const key = `${area.lat},${area.lon},${area.half}`, nm = Math.ceil((area.half * 1.42 + 14) / 1.852), airports = airportsNear(area);
  const make = (d: any, via: Via): Air => {
    const list: Ac[] = d.aircraft ?? d.ac ?? [], at = Number(d.now), now = at > 1e12 ? at : at > 1e9 ? at * 1000 : Date.now(), entities = aircraft(list, { area, airports, now, via, qnh });
    warm(loader, entities.filter((e) => e.props.callsign).sort((x, y) => (x.alt ?? 0) - (y.alt ?? 0)).map((e) => String(e.props.callsign)));
    return { now, via, entities, airports: airports.filter((p) => within(area, p.lat, p.lon, 0)).map(({ iata, name, lat, lon }) => ({ iata, name, lat, lon })) };
  };
  const lol = () => slow.of(key, async () => {
    const t = Date.now(), k = env.ADSB_LOL_API_KEY; if (t < st.lolAfter) throw new Failed(503, 'adsb.fi is not answering, and adsb.lol may be asked again shortly', st.lolAfter - t);
    st.lolAfter = t + (k ? LOL_EVERY.keyed : LOL_EVERY.keyless);
    return make(await get(`https://api.adsb.lol/v2/point/${area.lat}/${area.lon}/${nm}`, k ? { 'x-api-key': k } : {}, 20e3), 'adsb.lol');
  });
  if (env.AIRCRAFT_PROVIDER === 'adsb.lol') return lol();
  return kept.of(key, async () => {
    const t = Date.now(); if (t < st.fiAfter) return lol();
    const at = Math.max(t, st.fiNext); if (at - t > 5000) throw new Failed(503, 'Too many places are being asked about at once', at - t);
    st.fiNext = at + FI_GAP; if (at > t) await new Promise((r) => setTimeout(r, at - t));
    let d: any;
    try { d = await get(`https://opendata.adsb.fi/api/v3/lat/${area.lat}/lon/${area.lon}/dist/${nm}`); }
    // errors count toward adsb.fi's limit, so step well back
    catch (e) { st.fiFails++; st.fiAfter = Date.now() + Math.max(e instanceof Failed ? e.retryAfterMs : 0, Math.min(20e3 * 2 ** st.fiFails, 600e3)); return lol().catch(() => { throw e; }); }
    st.fiFails = 0; return make(d, 'adsb.fi');
  });
}
