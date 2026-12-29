/**
 * The feeds behind the map of any place:
 *
 *   /feed/air?at=33.94,-118.41&half=12[&qnh=1016]     aircraft, and the airports on the map
 *   /feed/sea?at=33.74,-118.26&half=12                ships
 *   /feed/cams?at=34.05,-118.24&half=12               California's road and lookout cameras
 *   /feed/bikes, transit, water, hazards, ground, roads, radar     the further layers, see more/kinds.ts
 *
 * A browser cannot ask the providers itself (they do not answer pages on other sites, and their limits are per address),
 * so this stands between: on the development server by way of web/vite.live.config.ts, on Vercel as live/api/feed.ts.
 */
import { air } from './air.ts';
import { userAgent } from '../core/plain.ts';
import { areaOf, Failed, get as fetchJson, type Env, type Get } from './area.ts';
import { cams, type Head } from './cams.ts';
import { sea } from './sea.ts';
import { bikes } from './more/bikes.ts';
import { ground } from './more/ground.ts';
import { hazards } from './more/hazards.ts';
import type { Feed, GetBytes } from './more/kinds.ts';
import { radar } from './more/radar.ts';
import { roads } from './more/roads.ts';
import { transit } from './more/transit.ts';
import { water } from './more/water.ts';

/** The further layers, and for how many seconds the site's own cache may hand out an answer. */
const MORE: Record<string, { feed: Feed; hold: number }> = { bikes: { feed: bikes, hold: 45 }, transit: { feed: transit, hold: 12 }, water: { feed: water, hold: 300 }, hazards: { feed: hazards, hold: 60 }, ground: { feed: ground, hold: 300 }, roads: { feed: roads, hold: 120 }, radar: { feed: radar, hold: 240 } };
const fetchBytes: GetBytes = async (url, timeoutMs = 12e3) => {
  const r = await fetch(url, { headers: { 'user-agent': userAgent() }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Failed(r.status, `${new URL(url).host} answered ${r.status}`); return Buffer.from(await r.arrayBuffer());
};

export interface Answer { status: number; headers: Record<string, string>; body: string }
export async function answer(kind: string, q: URLSearchParams, env: Env, get: Get = fetchJson, head?: Head, bytes: GetBytes = fetchBytes): Promise<Answer> {
  const say = (status: number, o: unknown, cache = 'no-store'): Answer => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache }, body: JSON.stringify(o) });
  const more = Object.hasOwn(MORE, kind) ? MORE[kind] : undefined;
  const area = areaOf(q); if (!(more || ['air', 'sea', 'cams'].includes(kind)) || !area) return say(400, { error: `Ask for /feed/air, sea, cams, ${Object.keys(MORE).join(', ')} with at=lat,lon and half=1 to 16` });
  try {
    // where nobody answered the page should not wait ten minutes to ask again, nor the next page be told the same
    if (kind === 'cams') { const c = await cams(area, head); return say(200, c, c.silent.length ? 'public, max-age=0, s-maxage=30' : 'public, max-age=0, s-maxage=600'); }
    if (more) { const d = await more.feed(area, env, get, bytes); return say(200, d, `public, max-age=0, s-maxage=${d.silent?.length ? Math.min(30, more.hold) : more.hold}`); }
    const d = kind === 'air' ? await air(area, env, get, Number(q.get('qnh')) || undefined) : await sea(area, env, get);
    // held by the site's own cache for as long as it is news, so many visitors to one place cost one request
    return say(200, d, kind === 'air' ? 'public, max-age=0, s-maxage=4' : 'public, max-age=0, s-maxage=15');
  } catch (e) { return say(502, { error: e instanceof Failed ? e.message : 'The feed could not be reached' }); }
}
