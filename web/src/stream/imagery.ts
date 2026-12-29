/**
 * Aerial photographs under the live map: the ground and the low roofs take their colour from them (engine/env.ts,
 * imagery()), so a town reads as itself from the air and not as a diagram of its land use. Whose photographs a place has,
 * how fine they are and on what terms is in photos.ts.
 *
 * Up to four pictures are kept, each drawn in the place's own metric frame so a tile lands where the buildings are:
 *   the whole place, coarse                (made once)
 *   a window about the camera's focus      (four times finer)
 *   a smaller window about it              (zoom 16, about two metres a pixel)
 *   a close one, half a metre a pixel      (only where a source is that fine, and only once the camera is near)
 * A window moves when the focus nears its edge. A missing tile is asked of the place's next source, and where none has it
 * is left clear: the shader falls back to the coarser picture there, and to the map's own colours where there is none.
 */
import * as THREE from 'three';
import { U } from '../engine/env.ts';
import type { Engine } from '../engine/engine.ts';
import { photosFor, sourcesAt, topOf, type Photos } from './photos.ts';
import { boxOf, latToTy, lonToTx, makeFrame, tilesOf, type Box, type Frame } from './frame.ts';

/** The zoom of the third picture and of the close one, and how near (metres) the camera comes before the close one is asked for. */
const TOP = 16, CLOSE = 18, NEAR = 1900, AT_ONCE = 8;

/** One tile from the first of the sources that has it. A source that sends an empty picture for a place it does not cover counts as not having it. */
async function tile(from: Photos[], z: number, x: number, y: number, px = 256, wait = 60e3): Promise<ImageBitmap | null> {
  for (const s of from) {
    try {
      const r = await fetch(s.url(z, x, y, px), { signal: AbortSignal.timeout(wait) }); if (!r.ok) continue;
      const bmp = await createImageBitmap(await r.blob()); if (!blank(bmp)) return bmp; bmp.close();
    } catch { /* the next one */ }
  }
  return null;
}
let probe: CanvasRenderingContext2D | null = null;
/** Whether a tile is one flat white, black or clear: what tile servers send beyond the edge of a survey. */
function blank(b: ImageBitmap) {
  probe ??= Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true })!;
  probe.clearRect(0, 0, 8, 8); probe.drawImage(b, 0, 0, 8, 8); return isBlank(probe.getImageData(0, 0, 8, 8).data);
}
export function isBlank(d: ArrayLike<number>) {
  let clear = true, white = true, black = true;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 8) clear = false; if (Math.min(d[i], d[i + 1], d[i + 2]) < 252) white = false; if (Math.max(d[i], d[i + 1], d[i + 2]) > 3) black = false; }
  return clear || white || black;
}

// a few fetches at a time, the ones nearest a window's middle first; a slow server has a line of its own, so nothing waits behind it
interface Line { most: number; busy: number; queue: { d: number; run: () => Promise<void> }[] }
const quick: Line = { most: AT_ONCE, busy: 0, queue: [] }, slow: Line = { most: 3, busy: 0, queue: [] };
function pump(l: Line) { while (l.busy < l.most && l.queue.length) { l.queue.sort((a, b) => b.d - a.d); l.busy++; void l.queue.pop()!.run().finally(() => { l.busy--; pump(l); }); } }

class Level {
  readonly cv = document.createElement('canvas'); readonly tex: THREE.CanvasTexture; private g: CanvasRenderingContext2D;
  /** the tiles of the picture as it stands: a bitmap, or null while one is on its way or when there is none */
  private tiles = new Map<string, ImageBitmap | null>(); private box: Box | null = null; private dirty = false; private age = 0;
  private from: Photos[]; /** the zoom of the squares asked for, and their width in pixels: a source drawn on request is asked for squares of four by four tiles */ private z: number; private px: number;
  constructor(live: Photos[], private f: Frame, zoom: number, size: number, private mpp: number, private where: THREE.Vector4, private fixed: boolean, private seen: (ok: boolean) => void) {
    this.from = sourcesAt(live, zoom); const big = this.from[0]?.big ? 2 : 0; this.z = zoom - big; this.px = 256 << big;
    this.cv.width = this.cv.height = size; this.g = this.cv.getContext('2d')!;
    const t = (this.tex = new THREE.CanvasTexture(this.cv)); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  }
  private get wide() { return this.cv.width * this.mpp; }
  /** Keep the picture about a point of the frame (metres east and north). */
  look(x: number, n: number) {
    const w = this.wide, b = this.box;
    if (b && (this.fixed || (Math.abs(x - (b[0] + b[2]) / 2) < w / 4 && Math.abs(n - (b[1] + b[3]) / 2) < w / 4))) return;
    const cx = this.fixed ? (this.f.x0 + this.f.x1) / 2 : Math.round(x / this.mpp) * this.mpp, cn = this.fixed ? (this.f.n0 + this.f.n1) / 2 : Math.round(n / this.mpp) * this.mpp;
    const box: Box = (this.box = [cx - w / 2, cn - w / 2, cx + w / 2, cn + w / 2]); this.where.set(box[0], -box[3], 1 / w, 1 / w);
    // only what lies inside the place is asked for
    const f = this.f, clip: Box = [Math.max(box[0], f.x0), Math.max(box[1], f.n0), Math.min(box[2], f.x1), Math.min(box[3], f.n1)];
    const want = new Map<string, [number, number]>(); if (clip[0] < clip[2] && clip[1] < clip[3]) for (const [tx, ty] of tilesOf(f, clip, this.z)) want.set(tx + '_' + ty, [tx, ty]);
    for (const [k, bmp] of this.tiles) if (!want.has(k)) { bmp?.close(); this.tiles.delete(k); }
    this.g.clearRect(0, 0, this.cv.width, this.cv.height); this.dirty = true; const line = this.from[0]?.slow ? slow : quick;
    for (const [k, [tx, ty]] of want) {
      if (this.tiles.has(k)) { this.draw(tx, ty, this.tiles.get(k)!); continue; }
      this.tiles.set(k, null);
      const tb = boxOf(f, this.z, tx, ty), d = Math.hypot((tb[0] + tb[2]) / 2 - cx, (tb[1] + tb[3]) / 2 - cn) * (this.fixed ? 0.05 : 1);
      line.queue.push({ d, run: async () => {
        if (this.tiles.get(k) !== null) return;   // the window has moved on
        try {
          const bmp = await tile(this.from, this.z, tx, ty, this.px); if (!bmp) { this.seen(false); return; }
          if (this.tiles.get(k) !== null || !this.tiles.has(k)) { bmp.close(); return; }
          this.tiles.set(k, bmp); this.draw(tx, ty, bmp); this.seen(true);
        } catch { this.seen(false); }
      } });
    }
    pump(line);
  }
  /** A tile goes where its corners fall in the frame, to whole pixels, so neighbours meet without a seam. */
  private draw(tx: number, ty: number, bmp: ImageBitmap | null) {
    if (!bmp || !this.box) return;
    const b = boxOf(this.f, this.z, tx, ty), o = this.box, x0 = Math.round((b[0] - o[0]) / this.mpp), x1 = Math.round((b[2] - o[0]) / this.mpp), y0 = Math.round((o[3] - b[3]) / this.mpp), y1 = Math.round((o[3] - b[1]) / this.mpp);
    this.g.drawImage(bmp, x0, y0, x1 - x0, y1 - y0); this.dirty = true;
  }
  /** Send the picture to the graphics card, at most a few times a second while tiles arrive. */
  tick(dt: number) { this.age += dt; if (this.dirty && this.age > 0.25) { this.tex.needsUpdate = true; this.dirty = false; this.age = 0; } }
  drop() { for (const b of this.tiles.values()) b?.close(); this.tiles.clear(); this.box = null; this.g.clearRect(0, 0, this.cv.width, this.cv.height); this.tex.needsUpdate = true; }
}

export function mount(w: { lat: number; lon: number; half: number }, credit: (from: Photos[]) => void = () => {}) {
  const en = (window as { lb?: { e?: Engine } }).lb?.e; if (!en || en.tier === 'mini') return;
  // a tile at the middle from each says who answers here; where nobody does the map keeps its own colours and Settings has no switch.
  // The map starts with those that answer in a few seconds, and is laid again if a better one was only slow
  const all = photosFor(w.lat, w.lon), live = new Set(all.filter((s) => s.slow)); let begun = false, stop = () => {};
  const again = () => { const from = all.filter((s) => live.has(s)); if (!from.some((s) => !s.slow)) return; stop(); credit(from); stop = lay(en, w, from); };
  void Promise.race([new Promise((r) => setTimeout(r, 4000)), Promise.all(all.filter((s) => !s.slow).map(async (s) => {
    const z = Math.min(s.top, Math.max(s.min, 14)), b = await tile([s], z, Math.floor(lonToTx(w.lon, z)), Math.floor(latToTy(w.lat, z)), 256, 30e3); if (!b) return;
    b.close(); live.add(s); if (begun) again();
  }))]).then(() => { begun = true; again(); });
}
function lay(en: Engine, w: { lat: number; lon: number; half: number }, from: Photos[]): () => void {
  const f = makeFrame(w.lat, w.lon, w.half), wide = f.x1 - f.x0, m16 = (f.mLon * 360) / 2 ** TOP / 256, mppOf = (z: number) => m16 * 2 ** (TOP - z);
  const top = topOf(from, TOP);
  // the whole place in about a thousand pixels, then windows four and sixteen times finer, as far as the tiles go
  const zFar = Math.max(4, Math.min(top, TOP - Math.round(Math.log2(wide / 1024 / m16)))), zMid = Math.min(top, zFar + 2), zNear = Math.min(top, zFar + 4);
  let got = 0, missed = 0; const seen = (ok: boolean) => { if (ok) got++; else missed++; };
  const far = new Level(from, f, zFar, 1024, wide / 1024, U.uImgBox0.value, true, seen);
  const mid = zMid > zFar ? new Level(from, f, zMid, 1024, mppOf(zMid), U.uImgBox1.value, false, seen) : null;
  const near = zNear > zMid ? new Level(from, f, zNear, en.tier === 'low' ? 1024 : 2048, mppOf(zNear), U.uImgBox2.value, false, seen) : null;
  // the close picture costs some 40 MB, so it is made the first time the camera comes near
  const fine = topOf(from, CLOSE) === CLOSE && zNear === TOP && en.tier !== 'low'; let close: Level | null = null;
  const nearer = () => { if (!close) { close = new Level(from, f, CLOSE, 2048, mppOf(CLOSE), U.uImgBox3.value, false, seen); levels.push(close); U.uImg3.value = close.tex; } return close; };
  const levels = [far, mid, near].filter((l): l is Level => !!l);
  U.uImg0.value = far.tex; U.uImg1.value = mid?.tex ?? null; U.uImg2.value = near?.tex ?? null; U.uImg3.value = null;
  if (!mid) U.uImgBox1.value.set(0, 0, 0, 0); if (!near) U.uImgBox2.value.set(0, 0, 0, 0); U.uImgBox3.value.set(0, 0, 0, 0);
  // where the tiles stop short of two metres a pixel, the photograph turns to a wash from farther away
  U.uImgSoft.value = 2 ** (TOP - Math.max(zFar, zMid, zNear));

  // satellite pictures alone, ten metres a pixel, tint the map's own colours and do not take their place
  const full = U.uImgSoft.value > 2 ? 0.6 : 1;

  const q = new URLSearchParams(location.search).get('aerial');
  let on = q === '0' ? false : q === '1' ? true : (() => { try { return JSON.parse(localStorage.getItem('lb.aerial') ?? 'true') !== false; } catch { return true; } })();
  en.aerial = { get on() { return on; }, set(v: boolean) { on = v; try { localStorage.setItem('lb.aerial', JSON.stringify(v)); } catch { /* ignore */ } } };
  const frame = (dt: number) => {
    const to = on && got > 0 ? full : 0, v = U.uImgOn.value; if (v !== to) U.uImgOn.value = to > v ? Math.min(full, v + dt / 0.9) : Math.max(0, v - dt / 0.4);
    if (!on) { if (v > 0 && U.uImgOn.value === 0) for (const l of levels) l.drop(); return; }   // switched off: once faded out, the pictures are let go
    if (en.basemap !== 'natural') return;   // the night maps show none of it
    const { x, z, dist } = en.rig.pose; far.look(x, -z); if (got) { mid?.look(x, -z); near?.look(x, -z); if (fine && dist < NEAR) nearer().look(x, -z); }
    for (const l of levels) l.tick(dt);
  };
  en.onFrame.push(frame);
  (globalThis as Record<string, unknown>).liveImagery = { stats: () => ({ on, there: true, got, missed, waiting: quick.queue.length + quick.busy, slow: slow.queue.length + slow.busy, from: from.map((s) => s.id), zooms: [zFar, mid ? zMid : null, near ? zNear : null, fine ? CLOSE : null] }) };
  return () => { const i = en.onFrame.indexOf(frame); if (i >= 0) en.onFrame.splice(i, 1); for (const l of levels) { l.drop(); l.tex.dispose(); } U.uImgOn.value = 0; };
}
