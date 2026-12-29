/**
 * California's highways as Caltrans reports them: the closures in force now and what the message signs over the road
 * say. Both come as one file a district (the largest is 7 MB), so each is read once for everybody and then cut to the
 * map asked about. Which districts a map lies in is told by the cameras that stand on it.
 */
import type { CityEvent, Entity } from '../../../../shared/model.ts';
import { CATALOG } from '../cams.ts';
import { Failed, Kept, within, type Area, type Get } from '../area.ts';
import type { Feed } from './kinds.ts';

export const CLOSURES = 'caltrans-closures', SIGNS = 'caltrans-signs';
const say = (v: unknown) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s && s !== 'Not Reported' ? s : ''; };
/** Caltrans' camera ids begin with the district: d7-… */
export const districts = (a: Area): number[] => [...new Set(CATALOG.caltrans.rows.filter((r) => within(a, r[2], r[3], 4)).map((r) => +/^d(\d+)/.exec(r[0])![1]))].sort((x, y) => x - y);

/** Closures that have begun and not ended. A planned one that was called off, or whose crew has reported leaving, is over. */
export function closures(d: any, area: Area, now: number): CityEvent[] {
  if (!Array.isArray(d?.data)) throw new Failed(502, 'Caltrans sent something unexpected');
  const out = new Map<string, CityEvent>();
  for (const { lcs } of d.data) {
    const c = lcs?.closure, a = lcs?.location?.begin, b = lcs?.location?.end; if (!c || !a) continue;
    const lat = +a.beginLatitude, lon = +a.beginLongitude; if (!lat || !lon || !within(area, lat, lon, 0)) continue;
    const at = c.closureTimestamp ?? {}, start = +at.closureStartEpoch * 1000, end = at.isClosureEndIndefinite === 'true' ? undefined : +at.closureEndEpoch * 1000 || undefined;
    if (!(start <= now) || (end && end <= now) || c.code1022?.isCode1022 === 'true' || c.code1098?.isCode1098 === 'true') continue;
    const under = c.code1097?.isCode1097 === 'true', full = c.typeOfClosure === 'Full', way = say(a.beginRoute), lanes = say(c.lanesClosed), from = say(a.beginLocationName), to = say(b?.endLocationName), shoulder = /^[LR]?Shoulder$/i.test(lanes);
    const la = +b?.endLatitude, lo = +b?.endLongitude, what = full ? 'closed' : c.typeOfClosure === 'Lane' ? (shoulder ? 'shoulder closed' : 'lanes closed') : `${say(c.typeOfClosure).toLowerCase() || 'closure'}`;
    out.set(lcs.index, {
      id: `${CLOSURES}:${lcs.index}`, kind: 'road-closure', source: CLOSURES, title: `${way} ${say(lcs.location.travelFlowDirection).toLowerCase()}${c.facility && c.facility !== 'Mainline' ? ' ' + say(c.facility).toLowerCase() : ''}: ${what}`.replace(/\s+/g, ' '),
      detail: [say(c.typeOfWork), from && (to && to !== from ? `${from} to ${to}` : from),
        // the panel gives a day without its year, and some closures have stood for years
        now - start > 180 * 864e5 && 'In force since ' + new Date(start).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/Los_Angeles' })].filter(Boolean).join('. '), place: say(a.beginNearbyPlace) || undefined,
      lat, lon, t: Math.min(now, +lcs.recordTimestamp?.recordEpoch * 1000 || now), start, end, severity: full ? 2 : shoulder ? 0 : 1, basis: under ? 'observed' : 'scheduled', url: 'https://quickmap.dot.ca.gov/', expires: end,
      props: { ...(lanes ? { lanes: `${lanes}${+c.totalExistingLanes ? ` of ${c.totalExistingLanes}` : ''}` } : {}), ...(say(c.estimatedDelay) && +c.estimatedDelay ? { delay: `${say(c.estimatedDelay)} minutes` } : {}), crew: under ? 'At work' : 'Not yet reported on site', ...(la && lo && (la !== lat || lo !== lon) ? { path: [[lat, lon], [la, lo]] } : {}) },
    });
  }
  return [...out.values()];
}

/** The signs that say something. A dark one is left out. */
export function signs(d: any, area: Area, now: number): Entity[] {
  if (!Array.isArray(d?.data)) throw new Failed(502, 'Caltrans sent something unexpected');
  const out: Entity[] = [];
  for (const { cms } of d.data) {
    const l = cms?.location, m = cms?.message; if (!l || !m || cms.inService !== 'true' || m.display === 'Blank') continue;
    const lat = +l.latitude, lon = +l.longitude; if (!lat || !lon || !within(area, lat, lon, 0)) continue;
    const page = (n: 1 | 2) => [1, 2, 3].map((i) => say(m[`phase${n}`]?.[`phase${n}Line${i}`])).filter(Boolean).join(' '), pages = [page(1), page(2)].filter(Boolean); if (!pages.length) continue;
    out.push({ id: `${SIGNS}:${l.district}-${cms.index}`, kind: 'sign', source: SIGNS, basis: 'observed', label: pages.join(' / '), lat, lon, t: now, props: { road: `${say(l.route)} ${say(l.direction).toLowerCase()}`.trim(), near: say(l.nearbyPlace), url: 'https://quickmap.dot.ca.gov/' } });
  }
  return out;
}

const kept = new Kept<any>(5 * 60e3, 60 * 60e3, 30);
const file = (n: number, what: 'lcs' | 'cms', get: Get) => kept.of(`${what}${n}`, async () => {
  const url = `https://cwwp2.dot.ca.gov/data/d${n}/${what}/${what}StatusD${String(n).padStart(2, '0')}.json`;
  // from some networks one connection in two to Caltrans fails, so ask again before giving up
  try { return await get(url, {}, 9e3); } catch { return get(url, {}, 14e3); }
});
export const roads: Feed = async (area, _env, get) => {
  const now = Date.now(), ds = districts(area), one = async <T>(what: 'lcs' | 'cms', read: (d: any, a: Area, now: number) => T[]) => { const l = await Promise.allSettled(ds.map(async (n) => read(await file(n, what, get), area, now))); return { ok: !ds.length || l.some((r) => r.status === 'fulfilled'), list: l.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])) }; };
  const [c, s] = await Promise.all([one('lcs', closures), one('cms', signs)]); if (!c.ok && !s.ok) throw new Failed(502, 'Caltrans did not answer');
  return { now, events: c.list, entities: s.list, silent: [...(c.ok ? [] : [CLOSURES]), ...(s.ok ? [] : [SIGNS])] };
};
