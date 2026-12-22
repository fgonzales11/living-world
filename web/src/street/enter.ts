/**
 * Street level, anywhere (street.html). HakoniwaCity's own page, with its map replaced by this site's: the town is built from the
 * Overture tiles the flying map is drawn from (raw.ts), in the dress of its country (region.ts).
 *
 *   street.html?at=48.8570,2.3590&name=Paris     where to stand: latitude, longitude
 *   &size=500                                    the side of the square built at a time, in metres (100 to 1000)
 *   &hour=18.5&weather=rain&season=autumn        the light and the weather to start in
 *   &basemap=matrix                              the streets of the Matrix basemap: a wet night written over in code, and a motorcycle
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
import { fetchTown, type Ask, type Town } from './raw.ts';
import { readStart, nextTown, type Start } from './walk.ts';

const el = (id: string) => document.getElementById(id) as HTMLElement;
const framed = window.parent !== window, start: Start = readStart(location.search), g = globalThis as Record<string, any>;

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

/** The map a town is built from; raws made here are remembered, so that a town opened from a file is never walked out of into another place. */
const mine = new WeakSet<object>();
class Empty extends Error {}
async function town(ask: Ask): Promise<Town> { const raw = await fetchTown(ask); if (!raw) throw new Empty('Nothing is mapped here'); mine.add(raw); return raw; }

// ---------------------------------------------------------------- the motorcycle of the Matrix streets: what the keys do, and a button for the same
if (start.matrix) document.body.classList.add('matrix');
const HINT = { riding: ['Get off', 'W A S D to ride, Shift for more speed, Space to brake'], walking: ['Get on', 'W A S D to walk, Shift to run, Space to jump'], near: ['Get on', 'Your motorcycle is here'] } as const;
function rideButton(ride: { on: boolean; toggle(): void; onRide: (s: keyof typeof HINT) => void }) {
  const show = (s: keyof typeof HINT) => { el('ride').replaceChildren(HINT[s][0], Object.assign(document.createElement('kbd'), { textContent: 'F' })); el('keys').textContent = HINT[s][1]; };
  el('ride').hidden = el('keys').hidden = false; el('ride').onclick = () => { ride.toggle(); el('view').querySelector('canvas')?.focus(); }; ride.onRide = show; show(ride.on ? 'riding' : 'walking');
}

let current: { game: any; state: any } | null = null;
g.HAKONIWA_START = {
  lang: new URLSearchParams(location.search).get('lang') === 'ja' ? 'ja' : 'en',
  ...(start.at ? { lat: start.at.lat, lon: start.at.lon, size: start.size } : {}),
  style: start.matrix ? 'code' : null,
  look: { time: start.hour, weather: start.weather, season: start.season },
  source: {
    async fetchRaw(ask: Ask) {
      const name = ask.name || (start.at && Math.abs(ask.lat - start.at.lat) < 1e-6 && Math.abs(ask.lon - start.at.lon) < 1e-6 ? start.name : '');
      placeName(name || `${ask.lat.toFixed(4)}, ${ask.lon.toFixed(4)}`); say('Reading the map');
      try { const raw = await town({ ...ask, name, log: say }); say('Building the streets'); return raw; } catch (e) { fail(e); throw e; }
    },
    async geocode(q: string) {
      const near = start.at ?? { lat: 0, lon: 0 }, hits = await search(q, near, () => false, AbortSignal.timeout(12000));
      return hits.map((h) => ({ name: [h.name, h.where].filter(Boolean).join(', '), lat: h.lat, lon: h.lon }));
    },
  },
  onTown(at: { game: any; state: any }) { current = at; unveil(); if (at.game.ride) rideButton(at.game.ride); },
};

// ---------------------------------------------------------------- walking on, and telling the map where one is
const half = (raw: { size: number }) => raw.size / 2;
let ahead: { from: object; raw: Town; shift: [number, number] } | null = null, asking = false, waitUntil = 0, swapping = false;
function where() {
  const raw = current?.state.raw, p = current?.game.player?.position; if (!raw?.center || !p) return null;
  const f = makeFrame(raw.center[0], raw.center[1], 1); return { raw, f, x: p.x as number, z: p.z as number, lat: toLat(f, -p.z), lon: toLon(f, p.x) };
}
async function walkOn() {
  const w = where(); if (!w || !mine.has(w.raw) || swapping) return;
  if (ahead && ahead.from !== w.raw) ahead = null;
  const step = nextTown(w.x, w.z, half(w.raw), Boolean(current?.game.ride?.on));
  if (step === 'stay') { ahead = null; return; }
  // the square ahead was fetched around a point that is now out of reach (one turned along the edge): ask again
  if (ahead && Math.hypot(w.x + ahead.shift[0], w.z + ahead.shift[1]) > half(w.raw) * 0.55) ahead = null;
  if (!ahead && !asking && performance.now() > waitUntil) {
    asking = true;
    try {
      const raw = await town({ lat: w.lat, lon: w.lon, size: w.raw.size, name: w.raw.name });
      const f = makeFrame(w.lat, w.lon, 1); ahead = { from: w.raw, raw, shift: [toX(f, w.raw.center[1]), -toN(f, w.raw.center[0])] };
    } catch (e) { console.warn('the next streets could not be reached', e); waitUntil = performance.now() + 15000; }
    finally { asking = false; }
    return;
  }
  if (ahead && step === 'cross') { const next = ahead; ahead = null; swapping = true; try { await g.hakoniwa.enter(next.raw, next.shift); } finally { swapping = false; } }
}
setInterval(() => { void walkOn(); if (framed) { const w = where(); if (w) parent.postMessage({ street: 'at', lat: w.lat, lon: w.lon }, location.origin); } }, 400);

el('back').onclick = () => {
  if (framed) { parent.postMessage({ street: 'close' }, location.origin); return; }
  const w = where(), at = w ? `${w.lat.toFixed(5)},${w.lon.toFixed(5)}` : start.at ? `${start.at.lat},${start.at.lon}` : '', name = w?.raw.name || start.name;
  location.href = './' + (at ? `?at=${at}${name ? '&name=' + encodeURIComponent(name) : ''}` : '');
};
const panel = el('panel'), open = el('open');
const show = (on: boolean) => { panel.classList.toggle('closed', !on); open.setAttribute('aria-expanded', String(on)); };
open.onclick = () => show(panel.classList.contains('closed'));

// the faces of the signs, before the first sign is painted
await Promise.race([Promise.all([document.fonts.load('650 40px "Instrument Sans Variable"'), document.fonts.load('500 40px "Newsreader"')]).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
if (!start.at) { say('Search for a city, or build the sample town'); show(true); unveil(); }
try { await boot(); } catch (e) { console.error(e); say('This browser could not draw the street. ' + (e as Error).message); }
// the panel's own close button does the same as the one at the top
el('toggle').onclick = () => show(false);
