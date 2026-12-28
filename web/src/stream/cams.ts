/**
 * California's road and lookout cameras on the map of any place there. They are put on it at once as the inventory has
 * them, and the page asks its own site which of them work now (/feed/cams: server/src/feeds/cams.ts), which can take
 * twenty seconds. Where no feed stands behind the page, or a camera's owner did not answer it,
 * the cameras are shown as the inventory has them, unchecked: the pictures come to the visitor's browser from the
 * cameras' owners either way, and the window says so when one does not come.
 */
import { LOOKOUTS, lookoutCamera, nearCalifornia, ROADS, roadCamera, type Catalog } from '../../../shared/cameras.ts';
import type { Entity, SourceHealth } from '../../../shared/model.ts';
import type { Live } from '../live/store.ts';
import { noFeed } from './feeds.ts';

const EVERY = 10 * 60e3, SOURCES = [ROADS, LOOKOUTS];
interface Where { lat: number; lon: number; half: number }

/** Is a point on the map? The feed answers for a square a little larger than it. */
export const onMap = (w: Where, lat: number, lon: number) => Math.abs(lat - w.lat) * 111.32 <= w.half && Math.abs(lon - w.lon) * 111.32 * Math.cos((w.lat * Math.PI) / 180) <= w.half;
/** The inventory's cameras on this map. */
export function listed(c: Catalog, w: Where): Entity[] {
  const on = (lat: number, lon: number) => onMap(w, lat, lon);
  return [...c.caltrans.rows.filter((r) => on(r[2], r[3])).map((r) => roadCamera(r, Date.parse(c.caltrans.indexedAt))),
    ...c.alertcalifornia.rows.filter((r) => on(r[2], r[3])).map((r) => lookoutCamera(r, c.alertcalifornia, Date.parse(c.alertcalifornia.indexedAt)))];
}

export function mount(w: Where, live: Live) {
  if (!nearCalifornia(w.lat, w.lon, w.half)) return;
  let timer = 0, busy = false, due = 0, inventory: Promise<Entity[]> | undefined; const has = new Set<string>();
  const book = () => (inventory ??= import('../../../server/src/adapters/streets/_california-cameras.json').then((m) => listed(m.default as unknown as Catalog, w)).catch(() => { inventory = undefined; return []; }));
  const show = (source: string, list: Entity[], state: SourceHealth['state'], error?: string) => {
    if (!list.length && !has.has(source)) return;   // a place with none of them has no such feed
    has.add(source); const now = Date.now(); live.take(source, live.now(), list, { id: source, state, lastAttempt: now, lastSuccess: state === 'ok' ? now : undefined, failures: state === 'ok' ? 0 : 1, error, entities: list.length, events: 0, intervalMs: EVERY });
  };
  const ask = async () => {
    if (document.hidden || busy) return;   // coming back into view asks again
    busy = true; if (!due) { const l = await book(); for (const s of SOURCES) show(s, l.filter((e) => e.source === s), 'ok'); }
    let told: { entities: Entity[]; silent: string[] } | undefined, none = false;
    try {
      const r = await fetch(`/feed/cams?at=${w.lat.toFixed(2)},${w.lon.toFixed(2)}&half=${w.half}`, { signal: AbortSignal.timeout(40e3) });
      none = noFeed(r); if (r.ok && !none) told = await r.json();
    } catch { /* as one that did not answer */ }
    for (const s of SOURCES) {
      const checked = told && !told.silent.includes(s), list = checked ? told!.entities : await book();
      show(s, list.filter((e) => e.source === s && onMap(w, e.lat, e.lon)), checked ? 'ok' : none ? 'dormant' : 'error', checked || none ? undefined : 'Not checked: the cameras are shown as last listed');
    }
    busy = false; if (none) return;
    due = Date.now() + EVERY; clearTimeout(timer); timer = window.setTimeout(ask, EVERY);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() >= due && due) void ask(); });
  if (document.hidden) document.addEventListener('visibilitychange', () => void ask(), { once: true }); else void ask();
}
