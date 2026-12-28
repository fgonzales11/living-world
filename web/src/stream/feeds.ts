/**
 * What moves over the live map: planes and ships, where they were last reported. The page asks its own site
 * (/feed/air, /feed/sea: server/src/feeds/) while it is in view, and hands the answers to the same store and fleet the
 * baked cities use. A copy of the page on a host with no feeds behind it stays as it was, with nothing moving.
 */
import type { Entity, SourceHealth, SourceRecord } from '../../../shared/model.ts';
import type { Live } from '../live/store.ts';
import { VIEWS, type App } from '../ui/app.ts';
import { toX, toZ } from '../../../shared/geo.ts';

interface Told { now: number; entities: Entity[]; airports?: { iata: string; name: string; lat: number; lon: number }[] }
const FEEDS = [{ kind: 'air', source: 'aircraft', every: 5000, keep: 60e3 }, { kind: 'sea', source: 'openwaters', every: 20e3, keep: 600e3 }] as const;
export const NAMES = [{ id: 'aircraft', name: 'Planes: adsb.fi and adsb.lol' }, { id: 'openwaters', name: 'Ships: Open Waters AIS' }, { id: 'caltrans-cameras', name: 'Road cameras: Caltrans' }, { id: 'alertcalifornia-cameras', name: 'Lookout cameras: ALERTCalifornia' }] as unknown as SourceRecord[];

/** A plain static host has nothing at the feed's address, or its own page: there is no feed to wait for. Any other error page may pass, so is asked again. */
export const noFeed = (r: Pick<Response, 'ok' | 'status' | 'headers'>) => !r.headers.get('content-type')?.includes('json') && (r.ok || [404, 405, 410].includes(r.status));

export function mount(w: { lat: number; lon: number; half: number }, { live, app }: { live: Live; app: App }) {
  app.setNames(NAMES);
  let ahead = -Infinity;   // how far the feeds' clock is ahead of this one; an answer kept a while on its way here reads as behind, so the most is the truest
  for (const f of FEEDS) {
    let fails = 0, good = 0, timer = 0, named = false, last: Entity[] = [], busy = false;
    const health = (state: SourceHealth['state'], error?: string): SourceHealth => ({ id: f.source, state, lastAttempt: Date.now(), lastSuccess: good || undefined, failures: fails, error, entities: last.length, events: 0, intervalMs: f.every });
    const next = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(ask, ms); };
    const ask = async () => {
      if (document.hidden || busy) return;   // coming back into view asks again
      busy = true;
      try {
        const hpa = Math.round(Number(live.get('weather')?.pressureHpa)), q = new URLSearchParams({ at: `${w.lat.toFixed(2)},${w.lon.toFixed(2)}`, half: String(w.half), ...(f.kind === 'air' && hpa ? { qnh: String(hpa) } : {}) });
        const r = await fetch(`/feed/${f.kind}?${q}`, { signal: AbortSignal.timeout(30e3) }); if (noFeed(r)) { live.take(f.source, live.now(), [], health('dormant')); return; }
        const d = r.ok ? await r.json() : await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
        const t = d as Told; fails = 0; good = Date.now(); last = t.entities; ahead = Math.max(ahead, t.now - Date.now()); live.take(f.source, Date.now() + ahead, last, health('ok'));
        if (!named && t.airports) { named = true; for (const a of t.airports) VIEWS.push([a.name, { x: toX(a.lon), z: toZ(a.lat), dist: 5200, az: 20, tilt: 30 }]); }
        next(f.every);
      } catch (e) {
        fails++; const now = Date.now(); if (now - good > f.keep) last = []; else last = last.filter((x) => (x.expires ?? Infinity) > now);
        live.take(f.source, live.now(), last, health('error', e instanceof Error ? e.message : String(e))); next(Math.min(120e3, f.every * 2 ** Math.min(fails, 6)));
      } finally { busy = false; }
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) next(0); });
    void ask();
  }
}
