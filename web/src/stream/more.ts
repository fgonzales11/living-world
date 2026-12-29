/**
 * The further live layers of the map of any place: bike share, buses and trains, tides and rivers, weather alerts, air
 * quality and earthquakes, California's road closures and message signs, and the rain radar. The page asks its own site
 * (/feed/<kind>: server/src/feeds/more/) and hands the answers to the store the baked cities use, so the same marks,
 * vehicles and panels show them. A layer is offered only where its source reaches, and asked for only while it is on and
 * the page is in view.
 */
import { nearCalifornia } from '../../../shared/cameras.ts';
import type { CityEvent, SourceHealth, SourceRecord } from '../../../shared/model.ts';
import type { More } from '../../../server/src/feeds/more/kinds.ts';
import { hasTransit } from '../../../server/src/feeds/more/transit-where.ts';
import { nearStates, underRadar } from '../../../server/src/feeds/more/where.ts';
import { layer, onLayers } from '../live/layers.ts';
import type { Live } from '../live/store.ts';
import type { App } from '../ui/app.ts';
import { noFeed } from './feeds.ts';

interface Where { lat: number; lon: number; half: number }
interface Kind { kind: string; layers: string[]; /** a layer of another feed that this one adds to: it is a reason to ask, but its note is not this feed's */ also?: string; sources: string[]; every: number; /** how long an answer is still shown when no newer one comes */ keep: number; here: (w: Where) => boolean }
export const KINDS: Kind[] = [
  { kind: 'transit', layers: ['rail', 'commuter', 'bus'], also: 'sea', sources: ['transit'], every: 15e3, keep: 120e3, here: (w) => hasTransit(w.lat, w.lon, w.half) },
  { kind: 'bikes', layers: ['bikes'], sources: ['citybikes'], every: 60e3, keep: 15 * 60e3, here: () => true },
  { kind: 'hazards', layers: ['weatheralerts'], sources: ['nws-alerts'], every: 2 * 60e3, keep: 30 * 60e3, here: (w) => nearStates(w.lat, w.lon) },
  { kind: 'water', layers: ['buoys'], sources: ['noaa-tides', 'usgs-rivers'], every: 6 * 60e3, keep: 3600e3, here: (w) => nearStates(w.lat, w.lon) },
  { kind: 'ground', layers: ['air-sensors'], sources: ['air-quality', 'usgs-quakes'], every: 10 * 60e3, keep: 3 * 3600e3, here: () => true },
  { kind: 'roads', layers: ['roads', 'speed'], sources: ['caltrans-closures', 'caltrans-signs'], every: 3 * 60e3, keep: 30 * 60e3, here: (w) => nearCalifornia(w.lat, w.lon, w.half) },
  { kind: 'radar', layers: ['radar'], sources: ['radar'], every: 5 * 60e3, keep: 20 * 60e3, here: (w) => underRadar(w.lat, w.lon) },
];
const NAMES = [['transit', 'Buses and trains: the agency’s own feed'], ['citybikes', 'Bike share: CityBikes'], ['nws-alerts', 'Weather alerts: National Weather Service'], ['noaa-tides', 'Tides: NOAA'], ['usgs-rivers', 'Rivers: U.S. Geological Survey'], ['air-quality', 'Air quality: Open-Meteo and Copernicus'], ['usgs-quakes', 'Earthquakes: U.S. Geological Survey'], ['caltrans-closures', 'Road closures: Caltrans'], ['caltrans-signs', 'Message signs: Caltrans'], ['radar', 'Radar: Iowa Environmental Mesonet']].map(([id, name]) => ({ id, name })) as unknown as SourceRecord[];

export function mount(w: Where, { live, app }: { live: Live; app: App }) {
  app.setNames(NAMES); const clocks: (() => void)[] = [];
  for (const k of KINDS) {
    if (!k.here(w)) continue;
    const ls = k.layers.map(layer), asked = k.also ? [...ls, layer(k.also)] : ls, on = () => asked.some((l) => l.on), note = (s?: string) => { let moved = false; for (const l of ls) if (l.note !== s) { l.note = s; moved = true; } if (moved) app.layersChanged(); };
    for (const l of ls) l.remote = true;   // fetched while switched on, so listed though it holds nothing yet
    let timer = 0, due = 0, busy = false, good = 0, fails = 0, gone = false; const heard = new Map<string, number>();
    /** Put an answer on the map, in place of the one before. */
    const show = (m: More | null, state: SourceHealth['state'], error?: string) => {
      const now = Date.now(), silent = new Set(m?.silent ?? []);
      for (const s of k.sources) {
        const quiet = silent.has(s) && now - (heard.get(s) ?? 0) < k.keep;   // one of two sources is silent: what it last said stays a while
        const list = quiet ? [...live.entities.values()].filter((e) => e.source === s) : (m?.entities ?? []).filter((e) => e.source === s);
        const bad = state === 'ok' && silent.has(s); if (state === 'ok' && !bad) heard.set(s, now);
        live.take(s, live.now(), list, { id: s, state: bad ? 'error' : state, lastAttempt: now, lastSuccess: heard.get(s), failures: fails, error, entities: list.length, events: 0, intervalMs: k.every });
        if (!quiet) events(live, s, (m?.events ?? []).filter((e) => e.source === s));
      }
      if (k.kind === 'radar') { const p = m?.picture; if (p) live.env.set('radar', { key: 'radar', value: { url: p.url, bounds: p.bounds }, t: p.t, source: 'radar', basis: 'observed' }); else live.env.delete('radar'); live.onEnv.forEach((f) => f('radar')); }
      if (k.layers.length === 1) ls[0].text = m?.text;
    };
    const next = (ms: number) => { due = Date.now() + ms; clearTimeout(timer); timer = window.setTimeout(ask, ms); };
    const ask = async () => {
      if (gone || busy || document.hidden || !on()) return;   // coming back into view, or switching the layer on, asks again
      busy = true;
      try {
        const r = await fetch(`/feed/${k.kind}?at=${w.lat.toFixed(2)},${w.lon.toFixed(2)}&half=${w.half}`, { signal: AbortSignal.timeout(35e3) });
        if (noFeed(r)) { gone = true; show(null, 'dormant'); note('not on this copy of the site'); return; }
        const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
        fails = 0; good = Date.now(); if (on()) show(d as More, 'ok');
        note(k.sources.every((s) => d.silent?.includes(s)) ? 'no answer' : undefined); app.layersChanged(); next(d.silent?.length ? Math.min(45e3, k.every) : k.every);
      } catch (e) {
        fails++; const msg = e instanceof Error ? e.message : String(e);
        // what was last heard stays on the map until it is too old to be believed
        if (Date.now() - good > k.keep) show(null, 'error', msg); else for (const s of k.sources) { const h = live.health.get(s); if (h) live.health.set(s, { ...h, state: 'error', error: msg, failures: fails }); }
        note('no answer'); next(Math.min(10 * 60e3, k.every * 2 ** Math.min(fails, 5)));
      } finally { busy = false; }
    };
    const look = () => { if (on() && !document.hidden && Date.now() >= due) void ask(); };
    clocks.push(look); look();
  }
  onLayers.push(() => clocks.forEach((f) => f()));
  document.addEventListener('visibilitychange', () => clocks.forEach((f) => f()));
}
/** Everything one source has to tell, in place of what it told before. */
function events(live: Live, source: string, list: CityEvent[]) {
  let moved = list.length > 0; for (const e of live.events.values()) if (e.source === source) { live.events.delete(e.id); moved = true; }
  for (const e of list) live.events.set(e.id, e);
  if (moved) live.onEvents.forEach((f) => f([], true));
}
