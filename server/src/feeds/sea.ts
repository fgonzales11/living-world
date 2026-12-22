/** Ships on the water of any place: Open Waters AIS, which volunteers' receivers, coastal authorities and partner networks supply. */
import { createHash, randomBytes } from 'node:crypto';
import type { Entity } from '../../../shared/model.ts';
import { clean, vessel } from '../adapters/sea/_ships.ts';
import { ts } from '../core/plain.ts';
import { Failed, Kept, within, type Area, type Env, type Get } from './area.ts';

export interface Sea { now: number; via: 'openwaters'; entities: Entity[] }
const salt = randomBytes(12), hide = (mmsi: string) => createHash('sha1').update(salt).update(mmsi).digest('hex').slice(0, 12);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function ships(d: any, area: Area, now = Date.now()): Entity[] {
  if (d?.type !== 'FeatureCollection' || !Array.isArray(d.features)) throw new Failed(502, 'Open Waters AIS sent something unexpected');
  const out = new Map<string, Entity>();
  for (const f of d.features) {
    const p = f?.properties, c = f?.geometry?.coordinates; if (!p || !Array.isArray(c) || (p.kind && p.kind !== 'vessel')) continue;
    const mmsi = String(p.mmsi ?? f.id ?? '').padStart(9, '0'), t = Math.min(ts(p.seen) ?? 0, now), lat = +c[1], lon = +c[0]; if (!t || !within(area, lat, lon, 0)) continue;
    const e = vessel({ mmsi, lat, lon, sog: num(p.sog), cog: num(p.cog), hdg: num(p.heading), nav: num(p.nav_status), t },
      { name: clean(p.name), type: num(p.type), length: num(p.length), beam: num(p.beam), dest: clean(p.destination), call: clean(p.callsign), imo: num(p.imo), draught: num(p.draught), ant: [num(p.to_bow) ?? 0, num(p.to_stern) ?? 0, num(p.to_port) ?? 0, num(p.to_starboard) ?? 0] }, 'openwaters', hide(mmsi));
    if (e && e.expires! > now && (out.get(e.id)?.t ?? 0) < t) out.set(e.id, e);
  }
  return [...out.values()];
}

const kept = new Kept<Sea>(18e3, 180e3);
export function sea(area: Area, env: Env, get: Get): Promise<Sea> {
  return kept.of(`${area.lat},${area.lon},${area.half}`, async () => {
    const r = area.half / 111.2, e = r / Math.cos((area.lat * Math.PI) / 180), key = env.OPENWATERS_TOKEN;
    const box = [area.lat - r, Math.max(-180, area.lon - e), area.lat + r, Math.min(180, area.lon + e)].map((v) => v.toFixed(4)).join(',');
    const d = await get(`https://ais.openwaters.io/v1/vessels?bbox=${box}&max_age=60m&kind=vessel`, key ? { authorization: 'Bearer ' + key } : {});
    const now = Date.now(); return { now, via: 'openwaters', entities: ships(d, area, now) };
  });
}
