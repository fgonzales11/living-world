/**
 * A map with no bake behind it. The page is given a point on Earth; the engine's files for the country around it are
 * made here, in the browser, as the camera asks for them: Overture Maps for the buildings, streets, water and land
 * (read in place from Overture's own archives), Mapterhorn for the ground's height. There is no server and nothing kept.
 *
 * install() starts the workers, makes the frame's fields, and then stands where the server would:
 *   fetch('/city/meta.json'), height.bin, shore.bin, places.json, shapes.json   answered from memory
 *   globalThis.liveCity.tile('/city/g/3_-4.bin')                                 a tile, built by a worker (engine/tiles.ts asks)
 */
import type { Packed } from './hung.ts';
import { makeFrame, CELL, PIER, TILE } from './frame.ts';
import type { Fields, Hood, Place } from './field.ts';
import type { Shown } from './guide.ts';

export interface Where { lat: number; lon: number; half: number; /** the folder of this place's own tiles, when the page keeps them; Overture's archives otherwise */ tiles?: string; /** every building as its footprint alone, without the parts the map gives the tall ones */ whole?: boolean; /** its hung bridges, where its own tiles leave them out */ hung?: Packed; /** the place's guided tour, when it has one */ guide?: Shown | null }
interface Decoded { id: number; head: any; s: Record<string, any>; bytes: number }
export interface LiveCity {
  tile(url: string): Promise<Decoded>;
  stats(): Promise<Record<string, unknown>>;
  note: Record<string, number>;
  /** the level of the river or lake at a point of the map (engine metres), or nothing where there is none within a few steps */
  water(x: number, z: number): number | null;
}

export async function install(w: Where, say: (s: string) => void = () => {}): Promise<LiveCity> {
  const t0 = performance.now(), f = makeFrame(w.lat, w.lon, w.half);
  const mk = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const N = Math.min(6, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)), netW = mk(), build = Array.from({ length: N }, mk);
  const chans = build.map(() => new MessageChannel()); netW.postMessage({ type: 'net', ports: chans.map((c) => c.port1), base: w.tiles }, chans.map((c) => c.port1));

  // jobs out, tiles back
  const jobs = new Map<number, { ok: (d: Decoded) => void; no: (e: unknown) => void; kind: string; t: number }>(); let jid = 0;
  const tally: Record<string, { n: number; build: number; wait: number; bytes: number; worst: number }> = {}, fails: string[] = [];
  let first!: (m: any) => void, firstNo!: (e: unknown) => void; const fieldsMsg = new Promise<any>((ok, no) => { first = ok; firstNo = no; });
  for (const wk of build) wk.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'fields') first(m);
    else if (m.type === 'error') { firstNo(new Error(m.error)); console.error('[live]', m.error); }
    else if (m.type === 'done' || m.type === 'fail') {
      const j = jobs.get(m.id); jobs.delete(m.id); if (!j) return;
      if (m.type === 'fail') { if (fails.length < 20) fails.push(m.error); console.warn('[live] tile failed', m.error); j.no(m.error); return; }
      const a = (tally[j.kind] ??= { n: 0, build: 0, wait: 0, bytes: 0, worst: 0 }), wait = performance.now() - j.t; a.n++; a.build += m.ms; a.wait += wait; a.bytes += m.bytes; a.worst = Math.max(a.worst, wait);
      j.ok({ id: m.id, head: m.head, s: m.s, bytes: m.bytes });
    }
  };
  let sid = 0; const asks = new Map<number, (s: any) => void>();
  netW.onmessage = (e) => { if (e.data.type === 'stats') { asks.get(e.data.id)?.(e.data.stats); asks.delete(e.data.id); } };

  say('Reading the land');
  const place = { type: 'init', lat: w.lat, lon: w.lon, half: w.half, whole: w.whole === true, hung: w.hung };
  build[0].postMessage({ ...place, port: chans[0].port2 }, [chans[0].port2]);
  const fm = await fieldsMsg, F: Fields = fm.fields, hoods: Hood[] = fm.hoods, places: Place[] = fm.places;
  build.slice(1).forEach((wk, i) => wk.postMessage({ ...place, port: chans[i + 1].port2, fields: F }, [chans[i + 1].port2]));
  const note: Record<string, number> = { ...fm.note, workers: N, readyMs: Math.round(performance.now() - t0) };

  // the files a baked city has beside its tiles
  const all: [number, number][] = [], far: [number, number][] = [];
  for (let ty = -w.half; ty < w.half; ty++) for (let tx = -w.half; tx < w.half; tx++) all.push([tx, ty]);
  for (let ty = -w.half / 4; ty < w.half / 4; ty++) for (let tx = -w.half / 4; tx < w.half / 4; tx++) far.push([tx, ty]);
  const version = 'live' + Math.round(w.lat * 1e4) + '_' + Math.round(w.lon * 1e4) + '_' + w.half;
  const meta = { v: version, lat0: f.lat0, lon0: f.lon0, mLat: f.mLat, mLon: f.mLon, tile: TILE, cell: CELL, gx0: f.gx0, gn0: f.gn0, gw: f.gw, gh: f.gh, mats: fm.mats, styles: fm.styles, tiles: { g: all, b: all, m: all, t: all, f: far, l: far }, hoods, floor: true, piers: fm.decks.length ? PIER : undefined, built: new Date().toISOString().slice(0, 10), city: 'live', decks: [] };
  const i16 = (a: Float32Array) => Int16Array.from(a, (v) => Math.max(-32767, Math.min(32767, Math.round(v * 16)))).buffer as ArrayBuffer;
  const json = (o: unknown) => () => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } }), bin = (b: ArrayBuffer) => () => new Response(b.slice(0), { headers: { 'content-type': 'application/octet-stream' } });
  const files: Record<string, () => Response> = { 'meta.json': json(meta), 'height.bin': bin(i16(F.hg)), 'floor.bin': bin(i16(F.low ?? F.lo)), 'piers.bin': bin(fm.decks.buffer), 'shore.bin': bin(fm.shore), 'places.json': json({ places, poi: w.guide?.poi ?? [], streets: [] }), 'shapes.json': json({ rail: {}, bus: {} }) };
  if (w.guide) files['tours/tours.json'] = json({ tours: [w.guide.tour] });
  const local = (url: string) => { try { const u = new URL(url, location.href); return u.origin === location.origin ? u.pathname : null; } catch { return null; } };
  const net = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const p = local(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (p?.startsWith('/city/')) { const make = files[p.slice(6)]; return make ? make() : new Response(null, { status: 404 }); }
    if (p?.startsWith('/api/')) return new Response(null, { status: 404 });   // no server stands behind this page
    return net(input, init);
  };

  // neighbouring tiles go to different workers, and a tile's own kinds to the same one (they are made together)
  const a = Math.ceil(Math.sqrt(N)), b = Math.ceil(N / a), mod = (v: number, m: number) => ((v % m) + m) % m;
  const pick = (kind: string, tx: number, ty: number) => (kind === 'f' || kind === 'l' ? mod(tx, a) + a * mod(ty, b) : mod(tx >> 1, a) + a * mod(ty >> 1, b)) % N;
  const live: LiveCity = {
    note,
    tile(url) {
      const m = /\/city\/([a-z])\/(-?\d+)_(-?\d+)\.bin/.exec(url); if (!m) return Promise.reject(new Error('404'));
      const kind = m[1], tx = +m[2], ty = +m[3];
      return new Promise((ok, no) => { const id = ++jid; jobs.set(id, { ok, no, kind, t: performance.now() }); build[pick(kind, tx, ty)].postMessage({ type: 'job', id, kind, tx, ty }); });
    },
    water(x, z) {
      const i0 = Math.round((x - f.gx0) / CELL), j0 = Math.round((-z - f.gn0) / CELL); let best: number | null = null, bd = Infinity;
      // a ship's fix can fall on the bank: the nearest water within 100 m is the water it is on
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = i0 + di, j = j0 + dj, d = di * di + dj * dj; if (i < 0 || j < 0 || i >= f.gw || j >= f.gh || d >= bd) continue; const o = j * f.gw + i; if (F.wet[o]) { bd = d; best = F.wet[o] === 2 ? 0 : Math.max(F.wl[o], 0.75); } }
      return best;
    },
    async stats() {
      const netS = await new Promise((ok) => { const id = ++sid; asks.set(id, ok); netW.postMessage({ type: 'stats', id }); });
      return { note, net: netS, tiles: tally, waiting: jobs.size, fails };
    },
  };
  (globalThis as { liveCity?: LiveCity }).liveCity = live;
  return live;
}
