/**
 * Into the street, in whatever city the map shows: a button that opens street.html at the point the camera looks at, in the map's own light and
 * weather. The map stays mounted behind it and stops drawing, as it does for San Francisco's waterfront (sf-street.ts); coming back, the camera
 * goes to where the walk ended. On a phone or a tablet the two would not fit in what the browser gives one page: there the street takes the map's place,
 * and its ← Map button opens the map again.
 */
import type { Engine } from '../engine/engine.ts';
import type { Clock } from './clock.ts';
import { makeFrame, toLat, toLon } from '../stream/frame.ts';
import { previewed, seasonAt, streetWeather } from '../street/walk.ts';
import { CITY } from '../../../shared/city.ts';
import { isTouch } from '../engine/device.ts';
import { h, svg } from './dom.ts';

const DOOR = 'M5 21V4l9-1.5v19zM14 5h5v16M3 21h18M11 12v1.5';
interface Fly { fly(lon: number, lat: number, dist?: number): void }
let open: HTMLDialogElement | null = null;

export function enterStreet(engine: Engine, clock: Clock, app: Fly, at: { lat: number; lon: number; name?: string }) {
  if (open) return;
  const name = at.name ?? (/°/.test(CITY.name) ? '' : CITY.name), night = engine.basemap === 'matrix' || engine.basemap === 'futuristic', actual = streetWeather(clock.weather()), look = night ? { season: seasonAt(clock.now(), at.lat), weather: actual } : previewed(clock.preview, actual);   // these two have streets of their own, always by night (walk.ts)
  const q = new URLSearchParams({ at: `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`, hour: clock.isLive && clock.lightOffset == null ? 'now' : clock.lightHour().toFixed(2), ...look, actual, tz: CITY.tz, date: new Intl.DateTimeFormat('en-CA', { timeZone: CITY.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(clock.now()) });
  if (name) q.set('name', name); if (night) q.set('basemap', engine.basemap);
  if (isTouch()) { leave(engine); location.href = 'street.html?' + q; return; }
  const frame = h('iframe', { title: name ? `${name} at street level` : 'Street level', allow: 'fullscreen' }), dialog = h('dialog', { class: 'street', 'aria-label': name ? `Walk in ${name}` : 'Walk here' }, frame);
  const wasManual = engine.manual; let last: { lat: number; lon: number } | null = null;
  const heard = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== location.origin) return; const d = e.data as { street?: string; lat?: number; lon?: number };
    if (d?.street === 'close') dialog.close(); else if (d?.street === 'at' && Number.isFinite(d.lat) && Number.isFinite(d.lon)) last = { lat: d.lat!, lon: d.lon! };
  };
  addEventListener('message', heard);
  dialog.onclose = () => { removeEventListener('message', heard); frame.src = 'about:blank'; dialog.remove(); open = null; engine.manual = wasManual; if (last) app.fly(last.lon, last.lat, 700); };
  document.body.append(dialog); open = dialog; dialog.showModal(); engine.manual = true;
  frame.onload = () => frame.focus(); frame.src = 'street.html?' + q;
}
/** The map goes as the street opens. A browser may keep a page it has left, to go back to it at once: what the map holds on the graphics card is given up, and it starts again if it is come back to. */
function leave(engine: Engine) {
  addEventListener('pagehide', () => { engine.r.domElement.addEventListener('webglcontextlost', (e) => e.stopImmediatePropagation(), { capture: true }); engine.r.forceContextLoss(); }, { once: true });
  addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
}
/** The rail's button. The point entered is the one in the middle of the view. */
export function enterButton(engine: Engine, clock: Clock, app: Fly) {
  const label = /°/.test(CITY.name) ? 'Enter this place' : `Enter ${CITY.name}`;
  return h('button', { class: 'ib', id: 'b-enter', title: `${label}  E`, 'aria-label': label, onclick: () => enterHere(engine, clock, app) }, svg(DOOR));
}
export function enterHere(engine: Engine, clock: Clock, app: Fly) {
  const f = makeFrame(CITY.center.lat, CITY.center.lon, 1), p = engine.rig.goal; enterStreet(engine, clock, app, { lat: toLat(f, -p.z), lon: toLon(f, p.x) });
}
