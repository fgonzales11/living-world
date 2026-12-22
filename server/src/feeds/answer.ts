/**
 * The two feeds behind the map of any place:
 *
 *   /feed/air?at=33.94,-118.41&half=12[&qnh=1016]     aircraft, and the airports on the map
 *   /feed/sea?at=33.74,-118.26&half=12                ships
 *
 * A browser cannot ask the providers itself (they do not answer pages on other sites, and their limits are per address),
 * so this stands between: on the development server by way of web/vite.live.config.ts, on Vercel as live/api/feed.ts.
 */
import { air } from './air.ts';
import { areaOf, Failed, get as fetchJson, type Env, type Get } from './area.ts';
import { sea } from './sea.ts';

export interface Answer { status: number; headers: Record<string, string>; body: string }
export async function answer(kind: string, q: URLSearchParams, env: Env, get: Get = fetchJson): Promise<Answer> {
  const say = (status: number, o: unknown, cache = 'no-store'): Answer => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache }, body: JSON.stringify(o) });
  const area = areaOf(q); if ((kind !== 'air' && kind !== 'sea') || !area) return say(400, { error: 'Ask for /feed/air or /feed/sea with at=lat,lon and half=1 to 16' });
  try {
    const d = kind === 'air' ? await air(area, env, get, Number(q.get('qnh')) || undefined) : await sea(area, env, get);
    // held by the site's own cache for as long as it is news, so many visitors to one place cost one request
    return say(200, d, kind === 'air' ? 'public, max-age=0, s-maxage=4' : 'public, max-age=0, s-maxage=15');
  } catch (e) { return say(502, { error: e instanceof Failed ? e.message : 'The feed could not be reached' }); }
}
