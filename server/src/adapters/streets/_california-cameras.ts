import { readFileSync } from 'node:fs';
import { defineAdapter } from '../../core/adapter.ts';
import { userAgent } from '../../core/http.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * California's public cameras that stand inside the city's bounds: the road cameras of Caltrans and the lookout cameras
 * of ALERTCalifornia. Where each camera stands comes from an inventory (tools/camera-catalog.mjs writes the file read
 * here). Whether it works now is asked of the camera's own picture, by its headers alone: the picture is loaded by
 * whoever opens the camera, and nothing of it is kept.
 *
 * A city in California takes both feeds with one line in its adapters folder,
 *   export { default } from '<engine>/server/src/adapters/streets/_california-cameras.ts';
 * a source record for each in its registry, and, to play the road cameras' video, "media" in its city.json.
 */
type Road = [id: string, name: string, lat: number, lon: number, looking: string, still: string, video: string, road: string, place: string];
type Lookout = [key: string, name: string, lat: number, lon: number];
const CAT = JSON.parse(readFileSync(new URL('./_california-cameras.json', import.meta.url), 'utf8')) as { caltrans: { rows: Road[] }; alertcalifornia: { attribution: string; refreshSeconds: number; rows: Lookout[] } };
const ROADS = CAT.caltrans.rows.filter((r) => inBounds(r[2], r[3])), LOOKOUTS = CAT.alertcalifornia.rows.filter((r) => inBounds(r[2], r[3]));
/** a camera whose newest picture is older than this is not a live view */
const FROZEN = 2 * 3600e3, KEEP = 45 * 60e3, HEADING: Record<string, number> = { North: 0, East: 90, South: 180, West: 270 };
/** The list a few at a time: some hundreds of cameras are asked within seconds, without leaning on their server. */
async function each<T>(list: T[], at: number, fn: (x: T) => Promise<void>) { let i = 0; await Promise.all(Array.from({ length: at }, async () => { while (i < list.length) await fn(list[i++]); })); }
const head = (url: string, signal: AbortSignal, redirect: 'manual' | 'error') => fetch(url, { method: 'HEAD', redirect, headers: { 'user-agent': userAgent() }, signal: AbortSignal.any([signal, AbortSignal.timeout(15e3)]) }).catch(() => undefined);

const caltrans = defineAdapter({
  id: 'caltrans-cameras',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const out: Entity[] = [], now = Date.now(); let ok = 0;
    await each(ROADS, 6, async ([id, name, lat, lon, looking, still, video, road, place]) => {
      const image = `https://cwwp2.dot.ca.gov/data/${id.slice(0, id.indexOf('-'))}/cctv/image/${still}/${still}.jpg`, r = await head(image, ctx.signal, 'error');
      const t = r?.ok ? Date.parse(r.headers.get('last-modified') ?? '') : NaN; if (!t) return;
      ok++; if (now - t > FROZEN) return;
      const props: Record<string, unknown> = { image, refresh: 60, attribution: 'Caltrans', url: `https://quickmap.dot.ca.gov/?view=${lat}%2C${lon}%2C15&layers=cameras` };
      // not every camera sends video at every hour: whoever opens it tries the video and keeps the still when there is none
      if (video) props.video = `https://wzmedia.dot.ca.gov/${video}/playlist.m3u8`;
      if (road) props.road = road; if (place) props.place = place; if (looking && !/looking/i.test(name)) props.looking = looking;
      out.push({ id: 'caltrans-cameras:' + id, kind: 'camera', source: 'caltrans-cameras', basis: 'observed', label: name, lat, lon, heading: HEADING[looking], t, expires: now + KEEP, props });
    });
    if (ROADS.length && !ok) throw new Error('no Caltrans camera responded');
    ctx.setEntities(out);
  },
});

const alertcalifornia = defineAdapter({
  id: 'alertcalifornia-cameras',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const out: Entity[] = [], now = Date.now(); let ok = 0;
    await each(LOOKOUTS, 6, async ([key, name, lat, lon]) => {
      // the address of the newest frame answers with the frame's own address, which carries the moment it was taken
      const image = `https://cameras.alertcalifornia.org/public-camera-data/${key}/latest-frame.jpg`, r = await head(image, ctx.signal, 'manual');
      const m = /(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)(?:_\d+)?Z/.exec(r?.headers.get('location') ?? '');
      const t = m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) : r?.ok ? Date.parse(r.headers.get('last-modified') ?? '') : NaN; if (!t) return;
      ok++; if (now - t > FROZEN) return;
      out.push({ id: 'alertcalifornia-cameras:' + key, kind: 'camera', source: 'alertcalifornia-cameras', basis: 'observed', label: name, lat, lon, t, expires: now + KEEP, props: { image, refresh: CAT.alertcalifornia.refreshSeconds, attribution: CAT.alertcalifornia.attribution, url: 'https://cameras.alertcalifornia.org/?id=' + encodeURIComponent(key) } });
    });
    if (LOOKOUTS.length && !ok) throw new Error('no ALERTCalifornia camera responded');
    ctx.setEntities(out);
  },
});

export default [caltrans, alertcalifornia];
