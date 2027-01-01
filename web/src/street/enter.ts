/**
 * Street level, anywhere (street.html). HakoniwaCity's own page, with its map replaced by this site's: the town is built from the
 * Overture tiles the flying map is drawn from (raw.ts), in the dress of its country (region.ts).
 *
 *   street.html?at=48.8570,2.3590&name=Paris     where to stand: latitude, longitude
 *   &size=500                                    the side of the square built at a time, in metres (100 to 1000)
 *   &hour=18.5&weather=rain&season=autumn        the light and the weather to start in; hour=now follows the clock there, season=actual the day's own leaves and grass
 *   &tz=Europe/Paris                             the clock the hour is told by (by the longitude when left out)
 *   &actual=clear                                the weather there is, when the one to start in is a preview
 *   &date=2026-07-04                             the day it is there, for the sun, the leaves and how much traffic there is (today when left out)
 *   &basemap=matrix                              the streets of the Matrix basemap: a wet night written over in code, begun on a motorcycle
 *   &basemap=futuristic                          the streets of the Futuristic basemap: a night under ribbons of light, with lit edges, screens and craft
 *   &wind=gale                                   how hard it blows: calm, breeze, windy, gale, or a number (1 is the usual breeze)
 *   &incident=downed-line&line=38.58,-122.58;38.581,-122.58   a limb has broken off a tree and brought down a wire, which arcs where one enters
 *                                                (street/src/incident.js); line: two points the line runs through, else it follows the nearest street
 *   &ride=giant-dipper                           straight into the front seat of the Giant Dipper on Santa Cruz's Boardwalk (needs no at)
 *   &there=38.58,-122.58                         where the incident is, if one enters elsewhere; else it is where one enters
 *
 * A town is a square, but the walk does not end at its edge: near it, the square around where one is going is fetched and built, and one walks on.
 * Inside the map (ui/enter.ts opens this page in a frame) it tells the map where the walker is, so that going back lands there.
 */
/// <reference types="vite/client" />
import '@fontsource-variable/instrument-sans';
import '@fontsource/newsreader/500.css';
import { boot } from '../../street/src/app.js';
import { registerLandmarks } from '../../street/src/landmarks.js';
import { search } from '../stream/goto.ts';
import { makeFrame, toLat, toLon, toN, toX } from '../stream/frame.ts';
import type { Ask, Town } from './raw.ts';
import { readTown } from './reader.ts';
import { readStart, nextTown, runway, leftIn, fits, easeOff, stickAt, incidentIn, DIPPER, SIDE, SIDE_LITE, type Start } from './walk.ts';
import { PAST } from './plan.ts';
import { createMinimap } from './minimap.ts';
import { isTouch } from '../engine/device.ts';
import { createOverhead, type Row } from './overhead.ts';

const el = (id: string) => document.getElementById(id) as HTMLElement;
/** A phone or a tablet: a smaller square, smaller pictures (HAKONIWA_START.lite), and a stick to walk with. */
const touch = isTouch();
const framed = window.parent !== window, start: Start = readStart(location.search, touch ? SIDE_LITE : SIDE), g = globalThis as Record<string, any>;

// ---------------------------------------------------------------- the files the page reads by name
const json = import.meta.glob<{ default: unknown }>(['../../street/presets/*.json', '../../street/examples/demo-town/raw.json']);
const text = import.meta.glob<string>(['../../street/prompts/AI_BRUSHUP*.md', '../../street/docs/*.md', '../../street/NOTICE.md'], { query: '?raw', import: 'default' });
const packs = import.meta.glob<{ default: { landmarks?: unknown[] } }>('../../street/landmarks/*-landmarks.json', { eager: true });
for (const p of Object.values(packs)) registerLandmarks(p.default.landmarks ?? []);
g.HAKONIWA_ASSETS = {
  ...Object.fromEntries(Object.entries(json).map(([p, load]) => [p.replace('../../street/', ''), async () => structuredClone((await load()).default)])),
  ...Object.fromEntries(Object.entries(text).map(([p, load]) => [p.replace('../../street/', ''), load])),
};

// ---------------------------------------------------------------- what is on screen while a town is made
const say = (s: string) => { el('stage').textContent = s; };
const unveil = () => el('veil').classList.add('out');
function placeName(name: string) { el('here').textContent = name; el('going').textContent = name ? `Entering ${name}` : 'Entering'; document.title = name ? `${name}, at street level` : 'Living World, at street level'; }
const fail = (e: unknown) => { say(e instanceof Empty ? 'Nothing is mapped here to walk on. Go back and choose a point on land.' : framed ? 'The map data for this place could not be reached. Go back to the map and try again.' : 'The map data for this place could not be reached. Reload to try again.'); };

/** The first look at an incident: from low down and past one's shoulder, so that the pole tops are in the picture as well as what lies on the ground. */
function lookUp({ camera, controls, player }: { camera: any; controls: any; player: any }, inc: { look: number[]; poles: { x: number; z: number }[] }) {
  const p = player.position, dx = inc.look[0] - p.x, dz = inc.look[1] - p.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, to = controls.target;
  const near = [...inc.poles].sort((a, b) => Math.hypot(a.x - inc.look[0], a.z - inc.look[1]) - Math.hypot(b.x - inc.look[0], b.z - inc.look[1]))[0], side = near && (near.x - p.x) * -uz + (near.z - p.z) * ux < 0 ? -2.6 : 2.6;   // the figure gives way to the nearest pole
  const back = Math.min(5.5, Math.hypot(camera.position.x - to.x, camera.position.z - to.z)); to.set(p.x - uz * side, p.y + 2.1, p.z + ux * side); camera.position.set(to.x - ux * back, p.y + 1.5, to.z - uz * back); controls.update();
}

/** The map a town is built from; raws made here are remembered, so that a town opened from a file is never walked out of into another place. */
const mine = new WeakSet<object>();
class Empty extends Error {}
async function town(ask: Ask): Promise<Town> {
  const raw = await readTown(ask); if (!raw) throw new Empty('Nothing is mapped here'); mine.add(raw); (raw as { origin?: [number, number] }).origin = [0, 0];
  const inc = incidentIn(start.incident, ask.lat, ask.lon, raw.size); if (inc) (raw as { incident?: object }).incident = inc;      // (in every square that holds it, so that walking on does not put it out)
  return raw;
}

// ---------------------------------------------------------------- what one rides: a button for each in About, one at the top to get on and off, and a word when it does not go as asked
if (start.matrix) document.body.classList.add('matrix'); if (start.future) document.body.classList.add('future');
/** The basemap whose streets these are, as the address has it; '' for the ordinary ones. */
const basemap = start.matrix ? 'matrix' : start.future ? 'futuristic' : '';
type Kind = 'motorcycle' | 'car' | 'horse' | 'spacecar'; type Ridden = 'loading' | 'failed' | 'riding' | 'walking' | 'near' | 'tight' | 'landing' | 'nowhere';
interface Ride { on: boolean; kind: Kind; /** those that are there in these streets */ kinds: Kind[]; bike: object | null; toggle(): void; choose(kind: Kind): boolean; onRide: (what: Ridden, kind: Kind) => void }
const RIDES: Record<Kind, string> = { motorcycle: 'Motorcycle', car: 'Car', horse: 'Horse', spacecar: 'Space car' }, SAID: Record<Kind, string> = { motorcycle: 'motorcycle', car: 'car', horse: 'horse', spacecar: 'space car' };
let noticeEnds = 0, flown = 0;
/** A few words at the top, gone after four seconds. */
function notice(text: string, seconds = 4) { clearTimeout(noticeEnds); el('notice').classList.remove('plane'); el('notice').textContent = text; el('notice').hidden = !text; if (text) noticeEnds = window.setTimeout(() => notice(''), seconds * 1000); }
function rideButton(ride: Ride) {
  const back = (act: () => void) => () => { act(); el('view').querySelector('canvas')?.focus(); }, key = (k: string) => Object.assign(document.createElement('kbd'), { textContent: k });
  const buttons = (Object.keys(RIDES) as Kind[]).filter((k) => ride.kinds.includes(k)).map((kind, i) => { const b = document.createElement('button'); b.type = 'button'; b.append(RIDES[kind], key(String(i + 1))); b.onclick = back(() => { showAbout(false); ride.choose(kind); }); return { kind, b }; });
  const show = (what: Ridden, kind: Kind) => {
    const on = ride.on, name = SAID[kind], fly = on && ride.kind === 'spacecar'; for (const { kind: k, b } of buttons) b.setAttribute('aria-pressed', String(on && k === ride.kind));
    el('ride').hidden = !ride.bike; el('ride').replaceChildren(fly ? 'Land' : on ? 'Get off' : 'Get on', key('F')); document.body.classList.toggle('flying', fly);
    if (what === 'riding' && fly && flown++ < 2) notice(touch ? 'Stick: fly. Up and Down: higher and lower. Land: come down' : 'W: fly. A D: turn. Space: up. Q: down. Shift: faster. F: land', 9);
    else notice(what === 'loading' ? `Loading ${name}…` : what === 'failed' ? `Could not load the ${name}. Try again.` : what === 'tight' ? `There is no room for the ${name} here` : what === 'near' ? `Your ${name} is here` : what === 'landing' ? 'Coming down to land' : what === 'nowhere' ? 'There is nowhere to land near here' : '');
    el('hop').textContent = fly ? 'Up' : on && ride.kind !== 'horse' ? 'Brake' : 'Jump';
  };
  el('rides').replaceChildren(...buttons.map(({ b }) => b)); el('ride').onclick = back(() => ride.toggle()); ride.onRide = show; show(ride.on ? 'riding' : 'walking', ride.kind);
}

// ---------------------------------------------------------------- the Giant Dipper on Santa Cruz's Boardwalk (web/street/src/boardwalk): a button where one can get on it, and what one needs aboard
interface Coaster { here: boolean; on: boolean; outside: boolean; far: number; near: number; gate: [number, number] | null; board(): boolean; leave(): void; view(): boolean; onChange: (what: 'aboard' | 'left' | 'view') => void }
let boarded = !start.ride;                                                                                                       // (whether the ride the address asks for has been given)
function dipperButtons(coaster: Coaster) {
  const get = el('dipper') as HTMLButtonElement, view = el('dipper-view') as HTMLButtonElement, key = (k: string) => Object.assign(document.createElement('kbd'), { textContent: k }), focus = () => el('view').querySelector('canvas')?.focus(); let was = '';
  const draw = () => {
    const now = coaster.on ? (coaster.outside ? 'out' : 'in') : coaster.here && coaster.far < coaster.near ? 'near' : ''; if (now === was) return; was = now; document.body.classList.toggle('aboard', coaster.on);
    get.hidden = !now; get.setAttribute('aria-pressed', String(coaster.on)); get.replaceChildren(coaster.on ? 'Get off' : 'Ride the Giant Dipper', key(coaster.on ? 'F' : 'R')); view.hidden = !coaster.on; view.replaceChildren(coaster.outside ? 'Front seat' : 'See the train', key('C'));
  };
  get.onclick = () => { if (coaster.on) coaster.leave(); else { showAbout(false); coaster.board(); } draw(); focus(); }; view.onclick = () => { coaster.view(); draw(); focus(); };
  coaster.onChange = (what) => { draw(); if (what === 'aboard') { showAbout(false); show(false); notice(touch ? 'Drag to look around' : 'Drag to look around. C: see the train. F: get off'); } }; clearInterval(dipperTimer); dipperTimer = window.setInterval(draw, 300); draw();
}
let dipperTimer = 0;

// ---------------------------------------------------------------- the planes overhead (overhead.ts): L looks up at one, and at the next; About lists them
let overhead: ReturnType<typeof createOverhead> | null = null, skyTimer = 0; const planeRows = new Map<string, HTMLButtonElement>();
/** While one is watched its name stands at the top, where the short notices are. */
function captioned(row: Row | null) { clearTimeout(noticeEnds); el('notice').classList.toggle('plane', Boolean(row)); el('notice').hidden = !row; el('notice').textContent = row ? `${row.name} · ${row.more}${row.seen ? '' : ' · behind the buildings'}` : ''; el('notice').title = el('notice').textContent!; }
function lookAtPlane(id?: string) {
  const sky = overhead; if (!sky || current?.game.coaster.on) return; const was = sky.watching;
  if (sky.watch(id)) { showAbout(false); el('view').querySelector('canvas')?.focus(); return; } if (was) return;      // (that was the last of them)
  const rows = sky.rows(), n = rows.length; notice(sky.state === 'none' ? 'There are no live planes on this copy of the site' : sky.state === 'error' ? 'The plane feed is not answering just now' : sky.state === 'asking' ? 'Asking which planes are near' : n ? `${n === 1 ? 'One plane is' : `${n} planes are`} near, but none can be seen from here` : 'No plane is reported near here just now');
}
/** The list in About. A row stays where it is while the list is open, so that it does not slip from under a finger. */
function listPlanes() {
  const sky = overhead; if (!sky || about.hidden) return; el('sky').hidden = sky.state === 'none'; const rows = sky.rows().slice(0, 8), told = new Set(rows.map((r) => r.id));
  for (const [id, b] of planeRows) if (!told.has(id)) { b.remove(); planeRows.delete(id); }
  for (const r of rows) { let b = planeRows.get(r.id); if (!b) { b = document.createElement('button'); b.type = 'button'; b.onclick = () => lookAtPlane(r.id); planeRows.set(r.id, b); el('planes').append(b); } const words = r.more + (r.seen ? '' : ' · cannot be seen from here'); b.disabled = !r.seen; if (b.title !== r.name + words) { b.title = r.name + words; b.replaceChildren(r.name, Object.assign(document.createElement('small'), { textContent: words })); } }
  el('sky-note').textContent = sky.state === 'error' ? 'The plane feed is not answering just now.' : sky.state === 'asking' ? 'Asking which planes are near.' : rows.length ? 'Real planes, where receivers on the ground last heard them. Choose one to look up at it.' : 'No plane is reported near here just now.';
}
function openSky(game: any) {
  if (overhead) return; overhead = createOverhead(game.scene, () => current?.state.raw as Town | null, captioned); game.sky = (m: any) => overhead!.draw(m.dt, m); game.planeHeard = () => overhead!.heard;
  game.canvas.addEventListener('pointerdown', () => overhead!.stop()); clearInterval(skyTimer); skyTimer = window.setInterval(listPlanes, 1500);
  window.addEventListener('keydown', (e) => { const t = e.target; if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) return; if (e.code === 'KeyL') lookAtPlane(); else if (e.code === 'Escape') overhead!.stop(); });
}

// ---------------------------------------------------------------- a thumb on the stick, a button to jump or to brake, and in the space car two, up and down
if (touch) {
  document.body.classList.add('touch');
  const pad = el('stick'), knob = pad.firstElementChild as HTMLElement; let held: number | null = null;
  const put = (x: number, y: number) => { knob.style.transform = `translate(${x * 38}px, ${-y * 38}px)`; current?.game.setStick(x, y); };
  const move = (e: PointerEvent) => { if (e.pointerId !== held) return; const r = pad.getBoundingClientRect(), s = stickAt(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, r.width / 2 - 10); put(s.x, s.y); };
  const drop = (e: PointerEvent) => { if (e.pointerId === held) { held = null; put(0, 0); } };
  pad.onpointerdown = (e) => { if (held !== null) return; held = e.pointerId; pad.setPointerCapture(held); move(e); }; pad.onpointermove = move; pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = drop;
  for (const [id, code] of [['hop', 'Space'], ['sink', 'KeyQ']]) { const b = el(id); b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); current?.game.press(code, true); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => current?.game.press(code, false); }
}

let current: { game: any; state: any } | null = null;
/** The graphics card took the picture away and gave it back (a phone that slept, a driver that restarted). The town's big shapes are no longer on the page
 *  (style/lighten.js), so it cannot be sent again: the page is opened afresh where one stands, at the hour chosen. Once: a card that keeps failing is left alone. */
function comeBack() {
  const now = Date.now(), last = Number(sessionStorage.getItem('lb.street.back') || 0); if (now - last < 60000) return; sessionStorage.setItem('lb.street.back', String(now));
  reopenStreet(where());
}
function reopenStreet(w: ReturnType<typeof where>, destination = false) {
  const q = new URLSearchParams(location.search); q.delete('ride');
  if (destination) q.set('arrive', '1'); else q.delete('arrive');
  const light = g.hakoniwa?.light?.() as { hour: number; live: boolean; weather: string; season: string } | undefined;
  if (w) { q.set('at', `${w.lat.toFixed(5)},${w.lon.toFixed(5)}`); if (w.raw.name) q.set('name', w.raw.name); } if (light && !basemap) { q.set('hour', light.live ? 'now' : String(light.hour)); q.set('weather', light.weather); q.set('season', light.season); if (!q.has('actual') && start.weather) q.set('actual', start.weather); }
  if (start.incident) q.set('there', `${start.incident.at.lat},${start.incident.at.lon}`);                                          // what has happened stays where it was
  location.replace(`${location.pathname}?${q}`);
}
let shown = new URLSearchParams(location.search).has('there');                                                                   // (come back to: one stays where one stood)
g.HAKONIWA_START = {
  lang: new URLSearchParams(location.search).get('lang') === 'ja' ? 'ja' : 'en',
  ...(start.at ? { lat: start.at.lat, lon: start.at.lon, size: start.size } : {}),
  style: start.matrix ? 'code' : start.future ? 'future' : null, lite: touch,
  look: { time: start.hour, weather: start.weather, season: start.season },
  ...(start.live ? { live: true } : {}), ...(start.tz ? { tz: start.tz } : {}), ...(start.actual ? { actual: start.actual } : {}),
  ...(start.wind != null ? { wind: start.wind } : {}), ...(start.date ? { date: start.date } : {}),
  source: {
    async fetchRaw(ask: Ask) {
      const name = ask.name || (start.at && Math.abs(ask.lat - start.at.lat) < 1e-6 && Math.abs(ask.lon - start.at.lon) < 1e-6 ? start.name : '');
      placeName(name || `${ask.lat.toFixed(4)}, ${ask.lon.toFixed(4)}`); say('Reading the map');
      try { const raw = await town({ ...ask, name, log: say, near: touch }); say('Building the streets'); return raw; } catch (e) { fail(e); throw e; }
    },
    async geocode(q: string) {
      const near = start.at ?? { lat: 0, lon: 0 }, hits = await search(q, near, () => false, AbortSignal.timeout(12000));
      return hits.map((h) => ({ name: [h.name, h.where].filter(Boolean).join(', '), lat: h.lat, lon: h.lon }));
    },
  },
  onTown(at: { game: any; state: any }) {
    if (!current && new URLSearchParams(location.search).has('arrive')) at.game.goTo(0, 0);
    if (!current) at.game.canvas.addEventListener('webglcontextrestored', comeBack);
    current = at; unveil(); openSky(at.game); rideButton(at.game.ride); dipperButtons(at.game.coaster);
    if (!boarded && at.game.coaster.gate) { boarded = true; at.game.goTo(...at.game.coaster.gate); at.game.coaster.board(); }
    // where something has happened one arrives beside it, looking at it: once, not again when the hour or the weather is changed
    const inc = at.state.world?.incident; if (inc && !shown) { shown = true; if (at.game.goTo(inc.stand[0], inc.stand[1])) { const p = at.game.player.position; at.game.face(inc.look[0] - p.x, inc.look[1] - p.z, true); lookUp(at.game, inc); } }   // (true: the camera comes round behind, so that the view is of it too)
  },
};

// ---------------------------------------------------------------- the small round map
const minimap = createMinimap(el('minimap').querySelector('canvas')!, basemap || 'usual'); let here: Town | null = null, behind: Town | null = null;
function drawMap() {
  requestAnimationFrame(drawMap); const raw = current?.state.raw as Town | null | undefined; el('minimap').hidden = !raw; if (!raw || !current!.game.player) return;      // (a scene from a file has no map)
  if (raw !== here) { behind = here && mine.has(here) && mine.has(raw) ? here : null; here = raw; }
  if (mapDialog.open) { explorer.draw(current!.game, raw, [], viewport); return; }
  minimap.draw(current!.game, raw, [behind, ahead?.raw].filter((r): r is Town => Boolean(r) && r !== raw));
}

// The larger map stays north-up while the player or camera moves.
const mapDialog = el('map-dialog') as HTMLDialogElement, large = el('map-large') as HTMLCanvasElement;
const explorer = createMinimap(large, basemap || 'usual'), viewport = { x: 0, z: 0, radius: 175 };
const hint = el('map-hint'), instructions = hint.textContent;
let destination: { x: number; z: number } | null = null;
let drag: { id: number; x: number; y: number; east: number; south: number; moved: boolean } | null = null;
const limit = () => (here?.size ?? start.size) / 2 + (here && mine.has(here) ? PAST : -1);
const bound = (n: number) => Math.max(-limit(), Math.min(limit(), n));
function clearPick() {
  destination = null;
  el('map-pin').hidden = el('map-ask').hidden = true;
  el('map-tools').hidden = false;
  hint.textContent = instructions;
}
function centerMap() {
  const p = current?.game.player.position; if (!p) return;
  viewport.x = p.x; viewport.z = p.z;
}
el('minimap').onclick = () => {
  if (!here || swapping) return;
  clearPick(); centerMap(); viewport.radius = Math.min(175, limit());
  mapDialog.showModal();
};
mapDialog.onclose = () => { drag = null; explorer.clear(); current?.game.canvas.focus(); };
mapDialog.onkeydown = e => {
  e.stopPropagation();
  if (e.key === 'Escape' && destination) { e.preventDefault(); clearPick(); }
};
el('map-close').onclick = () => mapDialog.close();
el('map-center').onclick = centerMap;
function zoom(factor: number) {
  if (!destination) viewport.radius = Math.max(45, Math.min(limit(), viewport.radius * factor));
}
el('map-in').onclick = () => zoom(0.75);
el('map-out').onclick = () => zoom(1 / 0.75);
large.onwheel = e => { e.preventDefault(); zoom(Math.exp(Math.sign(e.deltaY) * 0.16)); };
large.onpointerdown = e => {
  if (destination || e.button !== 0 || drag) return;
  large.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, east: viewport.x, south: viewport.z, moved: false };
};
large.onpointermove = e => {
  if (drag?.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, scale = 2 * viewport.radius / large.clientWidth;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  drag.moved = true;
  viewport.x = bound(drag.east - dx * scale);
  viewport.z = bound(drag.south - dy * scale);
};
large.onlostpointercapture = e => { if (drag?.id === e.pointerId) drag = null; };
large.onpointerup = e => {
  if (drag?.id !== e.pointerId) return;
  const moved = drag.moved; drag = null;
  if (moved) return;
  const r = large.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
  if (Math.hypot(u - 0.5, v - 0.5) > 0.5) return;
  const x = viewport.x + (2 * u - 1) * viewport.radius, z = viewport.z + (2 * v - 1) * viewport.radius;
  const p = current?.game.player.position; if (!p) return;
  if (Math.max(Math.abs(x), Math.abs(z)) > limit()) { hint.textContent = 'Choose a point inside the mapped area'; return; }
  const distance = Math.hypot(x - p.x, z - p.z);
  if (distance < 2) { hint.textContent = 'You are here'; return; }
  destination = { x, z };
  hint.textContent = Math.round(distance) + ' m away';
  const pin = el('map-pin');
  pin.style.left = u * 100 + '%'; pin.style.top = v * 100 + '%';
  pin.hidden = el('map-ask').hidden = false;
  el('map-tools').hidden = true;
  el('map-no').focus();
};
el('map-no').onclick = clearPick;
el('map-yes').onclick = () => {
  const w = where(); if (!destination || !here || !current) return;
  const { x, z } = destination, game = current.game;
  mapDialog.close();
  if (game.coaster.on) game.coaster.leave();
  if (w && Math.max(Math.abs(x), Math.abs(z)) > half(w.raw) - 1) {
    reopenStreet({ ...w, lat: toLat(w.f, -z), lon: toLon(w.f, x) }, true);
  } else if (!game.goTo(x, z)) notice('Could not reach this location');
};

// ---------------------------------------------------------------- walking on, and telling the map where one is
const half = (raw: { size: number }) => raw.size / 2;
type Ahead = { from: object; at: [number, number]; raw?: Town; shift?: [number, number]; built?: boolean };
/** The next square, from the moment it is asked for. While `built` is unknown it is on its way; false: it could not be made in the background, and is built when one gets to the edge. */
let ahead: Ahead | null = null, waitUntil = 0, swapping = false, takes = 9;
// two towns are held at once while one is built: not on a phone or a tablet, which would close the page (Safari does not say how much memory there is)
const roomy = !touch && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) >= 4;
function where() {
  const raw = current?.state.raw, p = current?.game.player?.position; if (!raw?.center || !p) return null;
  const f = makeFrame(raw.center[0], raw.center[1], 1); return { raw, f, x: p.x as number, z: p.z as number, lat: toLat(f, -p.z), lon: toLon(f, p.x) };
}
async function bring(mine: Ahead, name: string, size: number, f: ReturnType<typeof makeFrame>, center: [number, number]) {
  const began = performance.now();
  try {
    const lat = toLat(f, -mine.at[1]), lon = toLon(f, mine.at[0]), raw = await town({ lat, lon, size, name, near: touch }), to = makeFrame(lat, lon, 1);
    if (ahead !== mine) return;
    mine.shift = [toX(to, center[1]), -toN(to, center[0])];
    // what stands along the streets is counted from the middle of the first square, so that it does not move when one crosses into this one
    const o = (mine.from as { origin?: [number, number] }).origin ?? [0, 0]; (raw as { origin?: [number, number] }).origin = [o[0] - mine.shift[0], o[1] - mine.shift[1]]; mine.raw = raw;
    mine.built = roomy && (await g.hakoniwa.prepare(raw, mine.shift));
    if (mine.built) takes = Math.min(30, Math.max(3, takes * 0.4 + ((performance.now() - began) / 1000) * 0.6));
  } catch (e) { console.warn('the next streets could not be reached', e); waitUntil = performance.now() + 15000; if (ahead === mine) ahead = null; }
}
async function walkOn() {
  const w = where(); if (mapDialog.open || !w || !mine.has(w.raw) || swapping || current!.game.coaster.on) return;      // (aboard the roller coaster one comes back to where one got on)
  const game = current!.game, h = half(w.raw), riding = Boolean(game.ride.on), going = game.going as [number, number], left = runway(w.x, w.z, going, h);
  if (ahead && ahead.from !== w.raw) ahead = null;
  // it was asked for where one was going then: turned round since, one would be out of it
  if (ahead && leftIn(w.x - ahead.at[0], w.z - ahead.at[1], h) < Math.min(25, h * 0.15)) ahead = null;
  if (!ahead && performance.now() > waitUntil) {
    const at = nextTown(w.x, w.z, going, h, takes, riding);
    if (at) { ahead = { from: w.raw, at }; void bring(ahead, w.raw.name, w.raw.size, w.f, w.raw.center); }
  }
  const pending = ahead !== null && ahead.built === undefined; game.hurry = pending && left < Math.max(90, Math.hypot(going[0], going[1]) * 7);
  game.ride.limit = pending ? easeOff(left) : Infinity;
  if (!ahead?.raw || !ahead.shift || pending) return;
  if (ahead.built ? fits(w.x, w.z, w.x + ahead.shift[0], w.z + ahead.shift[1], h) : leftIn(w.x, w.z, h) < Math.min(18, h * 0.12)) {
    const next = ahead; ahead = null; swapping = true; try { await g.hakoniwa.enter(next.raw, next.shift); } finally { swapping = false; }
  }
}
setInterval(() => void walkOn(), 100); requestAnimationFrame(drawMap);
setInterval(() => { if (framed) { const w = where(); if (w) parent.postMessage({ street: 'at', lat: w.lat, lon: w.lon }, location.origin); } }, 400);

el('back').onclick = () => {
  if (framed) { parent.postMessage({ street: 'close' }, location.origin); return; }
  const w = where(), at = w ? `${w.lat.toFixed(5)},${w.lon.toFixed(5)}` : start.at ? `${start.at.lat},${start.at.lon}` : '', name = w?.raw.name || start.name;
  location.href = './' + (at ? `?at=${at}${name ? '&name=' + encodeURIComponent(name) : ''}${basemap && '&basemap=' + basemap}` : '');
};
const panel = el('panel'), open = el('open'), about = el('about'), openAbout = el('open-about');
// Town and About open in the same place: one at a time
const show = (on: boolean) => { if (on) showAbout(false); panel.classList.toggle('closed', !on); open.setAttribute('aria-expanded', String(on)); };
function showAbout(on: boolean) { if (on) show(false); about.hidden = !on; openAbout.setAttribute('aria-expanded', String(on)); if (on) { planeRows.clear(); el('planes').replaceChildren(); listPlanes(); } }
open.onclick = () => show(panel.classList.contains('closed'));
openAbout.onclick = () => showAbout(about.hidden === true); el('close-about').onclick = () => { showAbout(false); openAbout.focus(); };
about.addEventListener('keydown', (e) => { if (e.key === 'Escape') { showAbout(false); openAbout.focus(); } });
const RIDE_NOTE: [string, string][] = start.at && Math.hypot((start.at.lat - DIPPER.lat) * 111, (start.at.lon - DIPPER.lon) * 89) < 12 ? [[touch ? 'Ride' : 'R', 'Ride the Giant Dipper, from the Boardwalk in front of its station']] : [];
const FLY_NOTE: [string, string][] = !start.future ? [] : touch ? [['Up Down', 'Higher and lower in the space car'], ['Land', 'Bring the space car down and step out']] : [['4', 'Space car: W A S D to fly, Space or E up, Q down, Shift faster, F to land']];
const CONTROLS: [string, string][] = touch
  ? [['Stick', 'Walk or ride; push it all the way to run'], ['Drag', 'Look around'], ['Jump', 'Jump, or brake on the motorcycle and in the car'], ...FLY_NOTE, ...RIDE_NOTE]
  : [['W A S D', 'Walk, ride or drive (arrow keys too)'], ['Shift', 'Run, gallop or go faster'], ['Space', 'Jump, or brake on the motorcycle and in the car'], ['Drag', 'Look around'], ['1 2 3', 'Motorcycle, car, horse'], ...FLY_NOTE, ['F', 'Get on or off'], ['L', 'Look up at a plane, then at the next'], ...RIDE_NOTE];
el('controls').replaceChildren(...CONTROLS.flatMap(([a, b]) => [Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b })]));

// the faces of the signs, before the first sign is painted
await Promise.race([Promise.all([document.fonts.load('650 40px "Instrument Sans Variable"'), document.fonts.load('500 40px "Newsreader"')]).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
if (!start.at) { say('Search for a city, or build the sample town'); show(true); unveil(); }
try { await boot(); } catch (e) { console.error(e); say('This browser could not draw the street. ' + (e as Error).message); }
// the panel's own close button does the same as the one at the top
el('toggle').onclick = () => show(false);
