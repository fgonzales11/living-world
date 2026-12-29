/**
 * The small round map at the upper right: the streets about the one who walks or rides, who is always in its middle. It turns with the view, so that what is
 * ahead on the screen is up on the map, and N on its rim shows where north is. Each square is painted once, as a picture; a frame only lays the pictures down.
 */
import { makeFrame, toN, toX } from '../stream/frame.ts';
import { PAST, planOf, type Plan } from './plan.ts';

/** Metres from the middle of the map to its rim. */
export const SIGHT = 125;
const COLOURS = {
  usual: { land: '#1d242b', green: '#2c4a39', water: '#2f5f7d', pier: '#343b43', building: '#46505b', road: '#7c8792', path: '#626d78', rail: '#a8765c', me: '#e9c98c', edge: '#14181d', north: '#f2eee5', name: '#ffffff' },
  matrix: { land: '#030d07', green: '#08301a', water: '#06343a', pier: '#0a2415', building: '#0f4a28', road: '#23914c', path: '#1a6b3b', rail: '#2f8f8a', me: '#e6ffee', edge: '#020604', north: '#5dff93', name: '#c9ffdb' },
  futuristic: { land: '#171022', green: '#1d3a3a', water: '#1c3b6b', pier: '#2a2036', building: '#3b2f55', road: '#c98a5e', path: '#7d5f78', rail: '#4fd8ff', me: '#ffe2b8', edge: '#100b18', north: '#ff9fb8', name: '#fff1e2' },
};
type Raw = { center?: number[]; size: number; buildings?: { rings: [number, number][][] }[]; around?: { buildings: { list: number[][] } }; plan?: Plan };
interface View { player: { position: { x: number; z: number }; rotation: { y: number } }; camera: { position: { x: number; z: number } }; controls: { target: { x: number; z: number } } }

/** How far the map is turned for a view towards [dx, dz] (x east, z south), so that this way is up. */
export const turnFor = (dx: number, dz: number) => -Math.PI / 2 - Math.atan2(dz, dx);
/** Where the middle of another square lies, in the metres of the one that is walked in. */
export function offset(from?: number[], to?: number[]): [number, number] | null {
  if (!from || !to) return null; const f = makeFrame(from[0], from[1], 1); return [toX(f, to[1]), -toN(f, to[0])];
}

/** A place for a street's name: its middle, the way it runs, its length on the map and how wide its street is; all in metres. */
export interface Spot { name: string; x: number; z: number; dx: number; dz: number; long: number; width: number }
/** Where a name `long` metres long can be written along a street: every 10 m, where the street is straight for about its length. */
export function spots({ name, width, line }: Plan['names'][number], long: number): Spot[] {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = s[s.length - 1], span = Math.min(L, long), out: Spot[] = []; if (!(L > 1) || L < long * 0.7) return out;
  const at = (d: number) => { let i = 1; while (i < s.length - 1 && s[i] < d) i++; const t = (d - s[i - 1]) / (s[i] - s[i - 1] || 1); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; };
  const n = Math.floor((L - span) / 10), from = (L - n * 10) / 2;
  for (let k = 0; k <= n; k++) { const m = from + k * 10, a = at(m - span / 2), b = at(m + span / 2), c = at(m), l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; if (l > span * 0.97 && Math.hypot(c[0] - x, c[1] - z) < 5) out.push({ name, x, z, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, long, width }); }
  return out;
}

export function createMinimap(canvas: HTMLCanvasElement, look: keyof typeof COLOURS) {
  const g = canvas.getContext('2d')!, c = COLOURS[look], pictures = new Map<Raw, HTMLCanvasElement>(), named = new Map<Raw, Spot[]>();
  const face = (px: number) => `600 ${(canvas.clientWidth < 180 ? 8.5 : 10) * px}px "Instrument Sans Variable", system-ui, sans-serif`;
  let turn = 0, last = '', sight = SIGHT;
  /** A square from above, a pixel of the picture to a pixel of the screen. */
  function paint(raw: Raw, scale: number): HTMLCanvasElement {
    const far = raw.size / 2 + PAST, out = document.createElement('canvas'); out.width = out.height = Math.ceil(far * 2 * scale);
    const p = out.getContext('2d')!, plan = raw.plan ?? planOf(raw as never); p.scale(scale, scale); p.translate(far, far); p.lineJoin = p.lineCap = 'round';
    const ring = (r: ArrayLike<readonly number[]>) => { for (let i = 0; i < r.length; i++) if (i) p.lineTo(r[i][0], r[i][1]); else p.moveTo(r[i][0], r[i][1]); p.closePath(); };
    const areas = (list: [number, number][][][], fill: string) => { p.fillStyle = fill; for (const rings of list) { p.beginPath(); rings.forEach(ring); p.fill('evenodd'); } };
    const lines = (list: number[][], stroke: string) => { p.strokeStyle = stroke; for (const l of list) { p.lineWidth = l[0]; p.beginPath(); for (let i = 1; i < l.length; i += 2) if (i > 1) p.lineTo(l[i], l[i + 1]); else p.moveTo(l[i], l[i + 1]); p.stroke(); } };
    areas(plan.green, c.green); areas(plan.water, c.water); areas(plan.pier, c.pier);
    areas((raw.buildings ?? []).map((b) => b.rings), c.building);
    // the buildings round about: seven numbers, then the outline (around.ts)
    p.beginPath(); for (const b of raw.around?.buildings.list ?? []) if (Math.abs(b[7]) < far && Math.abs(b[8]) < far) { for (let i = 7; i < b.length; i += 2) if (i > 7) p.lineTo(b[i], b[i + 1]); else p.moveTo(b[i], b[i + 1]); p.closePath(); } p.fill();
    lines(plan.rails, c.rail); lines(plan.roads.filter((r) => r[0] < 4), c.path); lines(plan.roads.filter((r) => r[0] >= 4), c.road);
    return out;
  }
  /** The names of the streets, upright whichever way the map is turned: each once, where it is nearest, the wide streets' first; none over another, over oneself or over the N. */
  function names(all: Raw[], raw: Raw, x: number, z: number, scale: number, mid: number, px: number, north: number[]) {
    const cos = Math.cos(turn), sin = Math.sin(turn), rim = mid - 4 * px, list: { s: Spot; u: number; v: number; far: number }[] = [], done = new Set<string>(), taken: number[][] = [[0, 0, 11 * px], [north[0], north[1], 9 * px]];
    g.font = face(px);
    for (const r of all) {
      const at = r === raw ? [0, 0] : offset(raw.center, r.center); if (!at) continue;
      let own = named.get(r); if (!own) named.set(r, (own = (r.plan ?? planOf(r as never)).names.flatMap((n) => spots(n, g.measureText(n.name).width / scale))));
      for (const s of own) { const a = s.x + at[0] - x, b = s.z + at[1] - z, far = Math.hypot(a, b); if (far < sight) list.push({ s, u: (a * cos - b * sin) * scale, v: (a * sin + b * cos) * scale, far }); }
    }
    list.sort((a, b) => b.s.width - a.s.width || a.far - b.far); g.save(); g.translate(mid, mid); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 3 * px; g.strokeStyle = c.edge; g.fillStyle = c.name;
    for (const { s, u, v } of list) {
      if (done.has(s.name)) continue; let dx = s.dx * cos - s.dz * sin, dy = s.dx * sin + s.dz * cos; if (dx < 0) { dx = -dx; dy = -dy; }
      const h = (s.long * scale) / 2; if (Math.hypot(u - dx * h, v - dy * h) > rim || Math.hypot(u + dx * h, v + dy * h) > rim) continue;
      const n = Math.max(1, Math.ceil(h / (4 * px))), dots = Array.from({ length: n + 1 }, (_, i) => { const d = -h + (2 * h * i) / n; return [u + dx * d, v + dy * d, 6 * px]; });
      if (dots.some((p) => taken.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < p[2] + q[2]))) continue;
      taken.push(...dots); done.add(s.name); g.save(); g.translate(u, v); g.rotate(Math.atan2(dy, dx)); g.strokeText(s.name, 0, 0); g.fillText(s.name, 0, 0); g.restore();
    }
    g.restore();
  }
  return {
    clear() { pictures.clear(); named.clear(); last = ''; },
    /** Draws the map. `raw` is the square one is in, `others` those before and after it, which go on where its own plan ends. */
    draw({ player, camera, controls }: View, raw: Raw, others: Raw[], view?: { x: number; z: number; radius: number }) {
      const side = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!side) return;                       // (not shown)
      const radius = view?.radius ?? SIGHT;
      if (radius !== sight) { sight = radius; named.clear(); }
      const scale = side / 2 / sight, { x, z } = view ?? player.position, dx = controls.target.x - camera.position.x, dz = controls.target.z - camera.position.z;
      if (view) turn = 0; else if (Math.hypot(dx, dz) > 0.2) turn = turnFor(dx, dz);                                                                       // looking straight down there is no way ahead: it stays as it was
      const all = [...others, raw], now = [side, sight, player.position.x.toFixed(1), player.position.z.toFixed(1), x.toFixed(1), z.toFixed(1), turn.toFixed(3), player.rotation.y.toFixed(2), all.length, raw.center].join(); if (now === last && pictures.has(raw)) return; last = now;
      if (canvas.width !== side) { canvas.width = canvas.height = side; pictures.clear(); named.clear(); }
      for (const k of pictures.keys()) if (!all.includes(k)) { pictures.delete(k); named.delete(k); }
      const mid = side / 2, px = side / canvas.clientWidth; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, side, side); g.save(); g.beginPath(); g.arc(mid, mid, mid - px, 0, Math.PI * 2); g.clip(); g.fillStyle = view ? c.edge : c.land; g.fillRect(0, 0, side, side);
      g.translate(mid, mid); g.rotate(turn); g.scale(scale, scale); g.translate(-x, -z);
      if (view) {
        const far = raw.size / 2 + PAST;
        g.fillStyle = c.land; g.fillRect(-far, -far, far * 2, far * 2);
      }
      for (const r of all) {
        const at = r === raw ? [0, 0] : offset(raw.center, r.center), far = r.size / 2 + PAST; if (!at || Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) > far + sight) continue;
        let picture = pictures.get(r); if (!picture) pictures.set(r, (picture = paint(r, Math.min(2, scale)))); g.drawImage(picture, at[0] - far, at[1] - far, 2 * far, 2 * far);
      }
      g.restore();
      // north, on the rim
      const a = turn - Math.PI / 2, nx = mid + Math.cos(a) * (mid - 11 * px), ny = mid + Math.sin(a) * (mid - 11 * px); names(all, raw, x, z, scale, mid, px, [nx - mid, ny - mid]); g.beginPath(); g.arc(nx, ny, 8 * px, 0, Math.PI * 2); g.fillStyle = c.edge; g.fill();
      g.fillStyle = c.north; g.font = `700 ${11 * px}px "Instrument Sans Variable", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny + 0.5 * px);
      // oneself, the way one faces
      const u = (player.position.x - x) * scale, v = (player.position.z - z) * scale;
      if (Math.hypot(u, v) > mid - 9 * px) return;
      g.save(); g.translate(mid + u, mid + v); g.rotate(turn - player.rotation.y + Math.PI); g.scale(px, px); g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = c.edge; g.stroke(); g.fillStyle = c.me; g.fill(); g.restore();
    },
  };
}
