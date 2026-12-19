/**
 * Aerial photographs under the live map: the ground and the low roofs take their colour from them (engine/env.ts,
 * imagery()), so a town reads as itself from the air and not as a diagram of its land use.
 *
 * The photographs are the U.S. Geological Survey's orthoimagery tiles (The National Map; mostly USDA NAIP), which are in
 * the public domain, need no key, and answer any page. They cover the United States and its territories and stop at
 * zoom 16, about two metres a pixel; anywhere else the tiles are missing and the map stays as it was.
 *
 * Three pictures are kept, each drawn in the place's own metric frame so a tile lands where the buildings are:
 *   the whole place, coarse                (made once)
 *   a window about the camera's focus      (four times finer)
 *   a smaller window about it              (zoom 16)
 * A window moves when the focus nears its edge. A missing tile is left clear, and the shader falls back to the coarser
 * picture there, and to the map's own colours where there is none.
 */
import * as THREE from 'three';
import { U } from '../engine/env.ts';
import type { Engine } from '../engine/engine.ts';
import { boxOf, latToTy, lonToTx, makeFrame, tilesOf, type Box, type Frame } from './frame.ts';

const SRC = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile', TOP = 16, AT_ONCE = 8;

// a few fetches at a time, the ones nearest a window's middle first
const queue: { d: number; run: () => Promise<void> }[] = []; let busy = 0;
function pump() { while (busy < AT_ONCE && queue.length) { queue.sort((a, b) => b.d - a.d); busy++; void queue.pop()!.run().finally(() => { busy--; pump(); }); } }

class Level {
  readonly cv = document.createElement('canvas'); readonly tex: THREE.CanvasTexture; private g: CanvasRenderingContext2D;
  /** the tiles of the picture as it stands: a bitmap, or null while one is on its way or when there is none */
  private tiles = new Map<string, ImageBitmap | null>(); private box: Box | null = null; private dirty = false; private age = 0;
  constructor(private f: Frame, private z: number, size: number, private mpp: number, private where: THREE.Vector4, private fixed: boolean, private seen: (ok: boolean) => void) {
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
    this.g.clearRect(0, 0, this.cv.width, this.cv.height); this.dirty = true;
    for (const [k, [tx, ty]] of want) {
      if (this.tiles.has(k)) { this.draw(tx, ty, this.tiles.get(k)!); continue; }
      this.tiles.set(k, null);
      const tb = boxOf(f, this.z, tx, ty), d = Math.hypot((tb[0] + tb[2]) / 2 - cx, (tb[1] + tb[3]) / 2 - cn) * (this.fixed ? 0.05 : 1);
      queue.push({ d, run: async () => {
        if (this.tiles.get(k) !== null) return;   // the window has moved on
        try {
          const r = await fetch(`${SRC}/${this.z}/${ty}/${tx}`); if (!r.ok) { this.seen(false); return; }
          const bmp = await createImageBitmap(await r.blob());
          if (this.tiles.get(k) !== null || !this.tiles.has(k)) { bmp.close(); return; }
          this.tiles.set(k, bmp); this.draw(tx, ty, bmp); this.seen(true);
        } catch { this.seen(false); }
      } });
    }
    pump();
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

export function mount(w: { lat: number; lon: number; half: number }) {
  const en = (window as { lb?: { e?: Engine } }).lb?.e; if (!en || en.tier === 'mini') return;
  const f = makeFrame(w.lat, w.lon, w.half), wide = f.x1 - f.x0, m16 = (f.mLon * 360) / 2 ** TOP / 256, mppOf = (z: number) => m16 * 2 ** (TOP - z);
  // the whole place in about a thousand pixels, then windows four and sixteen times finer, as far as the tiles go
  const zFar = Math.max(4, Math.min(TOP, TOP - Math.round(Math.log2(wide / 1024 / m16)))), zMid = Math.min(TOP, zFar + 2), zNear = Math.min(TOP, zFar + 4);
  let got = 0, missed = 0, there = false; const seen = (ok: boolean) => { if (ok) got++; else missed++; };
  const far = new Level(f, zFar, 1024, wide / 1024, U.uImgBox0.value, true, seen);
  const mid = zMid > zFar ? new Level(f, zMid, 1024, mppOf(zMid), U.uImgBox1.value, false, seen) : null;
  const near = zNear > zMid ? new Level(f, zNear, en.tier === 'low' ? 1024 : 2048, mppOf(zNear), U.uImgBox2.value, false, seen) : null;
  const levels = [far, mid, near].filter((l): l is Level => !!l);
  U.uImg0.value = far.tex; U.uImg1.value = mid?.tex ?? null; U.uImg2.value = near?.tex ?? null;
  if (!mid) U.uImgBox1.value.set(0, 0, 0, 0); if (!near) U.uImgBox2.value.set(0, 0, 0, 0);

  const q = new URLSearchParams(location.search).get('aerial');
  let on = q === '0' ? false : q === '1' ? true : (() => { try { return JSON.parse(localStorage.getItem('lb.aerial') ?? 'true') !== false; } catch { return true; } })();
  // one tile at the middle says whether the place has photographs at all: if so the switch appears in Settings (and the pictures are asked for, when it is on)
  void fetch(`${SRC}/${zFar}/${Math.floor(latToTy(w.lat, zFar))}/${Math.floor(lonToTx(w.lon, zFar))}`).then((r) => { if (r.ok) { there = true; announce(); } }, () => {});
  const announce = () => { en.aerial = { get on() { return on; }, set(v: boolean) { on = v; try { localStorage.setItem('lb.aerial', JSON.stringify(v)); } catch { /* ignore */ } } }; };
  en.onFrame.push((dt) => {
    const to = on && got > 0 ? 1 : 0, v = U.uImgOn.value; if (v !== to) U.uImgOn.value = to > v ? Math.min(1, v + dt / 0.9) : Math.max(0, v - dt / 0.4);
    if (!on) { if (v > 0 && U.uImgOn.value === 0) for (const l of levels) l.drop(); return; }   // switched off: once faded out, the pictures are let go
    if (en.basemap === 'cyberpunk') return;   // the neon map shows none of it
    if (!there) return;
    const { x, z } = en.rig.pose; far.look(x, -z); if (got) { mid?.look(x, -z); near?.look(x, -z); }
    for (const l of levels) l.tick(dt);
  });
  (globalThis as Record<string, unknown>).liveImagery = { stats: () => ({ on, there, got, missed, waiting: queue.length + busy, zooms: [zFar, mid ? zMid : null, near ? zNear : null] }) };
}
