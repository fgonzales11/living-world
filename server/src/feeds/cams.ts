/**
 * The public cameras of any place in California. Where each stands comes from an inventory (tools/camera-catalog.mjs
 * writes the file read here). Whether it works now is asked of the camera's own picture, by its headers alone: the
 * picture is loaded by whoever opens the camera, and nothing of it is kept.
 */
import type { Entity } from '../../../shared/model.ts';
import { LOOKOUTS, lookoutCamera, lookoutStill, ROADS, roadCamera, roadStill, type Catalog, type Lookout, type Road } from '../../../shared/cameras.ts';
import { userAgent } from '../core/plain.ts';
import { Kept, within, type Area } from './area.ts';
import table from '../adapters/streets/_california-cameras.json' with { type: 'json' };

export const CATALOG = table as unknown as Catalog;
/** a camera whose newest picture is older than this is not a live view */
const FROZEN = 2 * 3600e3, KEEP = 45 * 60e3;

export type Head = (url: string, signal: AbortSignal, redirect: 'manual' | 'error') => Promise<Response | undefined>;
const ask: Head = (url, signal, redirect) => fetch(url, { method: 'HEAD', redirect, headers: { 'user-agent': userAgent() }, signal: AbortSignal.any([signal, AbortSignal.timeout(5e3)]) }).catch(() => undefined);
/** how many answered, and those to show */
export interface Checked { ok: number; shown: Entity[] }

/**
 * The list a few at a time: some hundreds of cameras are asked within seconds, without leaning on their server. A picture
 * that is gone or old takes its camera off the map. No answer at all says nothing of the camera (from some networks one
 * connection in two to Caltrans fails), nor does running out of time to ask: those are shown as the inventory has them,
 * as long as some other camera answered.
 */
async function check<T>(list: T[], signal: AbortSignal, taken: (x: T) => Promise<number | undefined>, entity: (x: T, t: number, expires: number) => Entity): Promise<Checked> {
  const now = Date.now(), shown: Entity[] = [], late: T[] = []; let ok = 0, i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < list.length) {
      const x = list[i++], t = signal.aborted ? undefined : await taken(x);
      if (t === undefined) late.push(x); else if (t) { ok++; if (now - t <= FROZEN) shown.push(entity(x, t, now + KEEP)); }
    }
  }));
  if (ok) for (const x of late) shown.push(entity(x, now, now + KEEP));
  return { ok, shown };
}

export const checkRoads = (list: Road[], signal: AbortSignal, head: Head = ask) => check(list, signal, async (r) => {
  const a = await head(roadStill(r), signal, 'error'); return !a ? undefined : a.ok ? Date.parse(a.headers.get('last-modified') ?? '') : NaN;
}, roadCamera);

export const checkLookouts = (list: Lookout[], signal: AbortSignal, head: Head = ask) => check(list, signal, async (r) => {
  // the address of the newest frame answers with the frame's own address, which carries the moment it was taken
  const a = await head(lookoutStill(r), signal, 'manual'); if (!a) return;
  const m = /(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)(?:_\d+)?Z/.exec(a.headers.get('location') ?? '');
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) : a.ok ? Date.parse(a.headers.get('last-modified') ?? '') : NaN;
}, (r, t, expires) => lookoutCamera(r, CATALOG.alertcalifornia, t, expires));

export interface Cams { now: number; entities: Entity[]; /** the feeds none of whose cameras here answered */ silent: string[] }
const kept = new Kept<Cams>((c) => (c.silent.length ? 30e3 : 10 * 60e3), KEEP);
/** The working cameras on a map. A page waits for this, so it is given 20 seconds. */
export const cams = (a: Area, head: Head = ask): Promise<Cams> => kept.of(`${a.lat},${a.lon},${a.half}`, async () => {
  const roads = CATALOG.caltrans.rows.filter((r) => within(a, r[2], r[3])), lookouts = CATALOG.alertcalifornia.rows.filter((r) => within(a, r[2], r[3])), signal = AbortSignal.timeout(20e3);
  const [r, l] = await Promise.all([checkRoads(roads, signal, head), checkLookouts(lookouts, signal, head)]), silent: string[] = [];
  if (roads.length && !r.ok) silent.push(ROADS); if (lookouts.length && !l.ok) silent.push(LOOKOUTS);
  return { now: Date.now(), entities: [...r.shown, ...l.shown], silent };
});
