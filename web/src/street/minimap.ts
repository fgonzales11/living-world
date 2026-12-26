/**
 * The small round map at the lower left: the streets about the one who walks or rides, who is always in its middle. It turns with the view, so that what is
 * ahead on the screen is up on the map, and N on its rim shows where north is. Each square is painted once, as a picture; a frame only lays the pictures down.
 */
import { makeFrame, toN, toX } from '../stream/frame.ts';
import { PAST, planOf, type Plan } from './plan.ts';

/** Metres from the middle of the map to its rim. */
export const SIGHT = 125;
const COLOURS = {
  usual: { land: '#1d242b', green: '#2c4a39', water: '#2f5f7d', pier: '#343b43', building: '#46505b', road: '#b4bcc4', path: '#7d8791', rail: '#a8765c', me: '#e9c98c', edge: '#14181d', north: '#f2eee5' },
  matrix: { land: '#030d07', green: '#08301a', water: '#06343a', pier: '#0a2415', building: '#0f4a28', road: '#3fcf74', path: '#1f8048', rail: '#2f8f8a', me: '#e6ffee', edge: '#020604', north: '#5dff93' },
};
type Raw = { center?: number[]; size: number; buildings?: { rings: [number, number][][] }[]; around?: { buildings: { list: number[][] } }; plan?: Plan };
interface View { player: { position: { x: number; z: number }; rotation: { y: number } }; camera: { position: { x: number; z: number } }; controls: { target: { x: number; z: number } } }

/** How far the map is turned for a view towards [dx, dz] (x east, z south), so that this way is up. */
export const turnFor = (dx: number, dz: number) => -Math.PI / 2 - Math.atan2(dz, dx);
/** Where the middle of another square lies, in the metres of the one that is walked in. */
export function offset(from?: number[], to?: number[]): [number, number] | null {
  if (!from || !to) return null; const f = makeFrame(from[0], from[1], 1); return [toX(f, to[1]), -toN(f, to[0])];
}

export function createMinimap(canvas: HTMLCanvasElement, matrix: boolean) {
  const g = canvas.getContext('2d')!, c = matrix ? COLOURS.matrix : COLOURS.usual, pictures = new Map<Raw, HTMLCanvasElement>();
  let turn = 0, last = '';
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
  return {
    /** Draws the map. `raw` is the square one is in, `others` those before and after it, which go on where its own plan ends. */
    draw({ player, camera, controls }: View, raw: Raw, others: Raw[]) {
      const side = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!side) return;                       // (not shown)
      const scale = side / 2 / SIGHT, { x, z } = player.position, dx = controls.target.x - camera.position.x, dz = controls.target.z - camera.position.z;
      if (Math.hypot(dx, dz) > 0.2) turn = turnFor(dx, dz);                                                                       // looking straight down there is no way ahead: it stays as it was
      const all = [...others, raw], now = [side, x.toFixed(1), z.toFixed(1), turn.toFixed(3), player.rotation.y.toFixed(2), all.length, raw.center].join(); if (now === last && pictures.has(raw)) return; last = now;
      if (canvas.width !== side) { canvas.width = canvas.height = side; pictures.clear(); }
      for (const k of pictures.keys()) if (!all.includes(k)) pictures.delete(k);
      const mid = side / 2, px = side / canvas.clientWidth; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, side, side); g.save(); g.beginPath(); g.arc(mid, mid, mid - px, 0, Math.PI * 2); g.clip(); g.fillStyle = c.land; g.fillRect(0, 0, side, side);
      g.translate(mid, mid); g.rotate(turn); g.scale(scale, scale); g.translate(-x, -z);
      for (const r of all) {
        const at = r === raw ? [0, 0] : offset(raw.center, r.center), far = r.size / 2 + PAST; if (!at || Math.max(Math.abs(x - at[0]), Math.abs(z - at[1])) > far + SIGHT) continue;
        let picture = pictures.get(r); if (!picture) pictures.set(r, (picture = paint(r, scale))); g.drawImage(picture, at[0] - far, at[1] - far, picture.width / scale, picture.height / scale);
      }
      g.restore();
      // north, on the rim
      const a = turn - Math.PI / 2, nx = mid + Math.cos(a) * (mid - 11 * px), ny = mid + Math.sin(a) * (mid - 11 * px); g.beginPath(); g.arc(nx, ny, 8 * px, 0, Math.PI * 2); g.fillStyle = c.edge; g.fill();
      g.fillStyle = c.north; g.font = `700 ${11 * px}px "Instrument Sans Variable", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny + 0.5 * px);
      // oneself, the way one faces
      g.save(); g.translate(mid, mid); g.rotate(turn - player.rotation.y + Math.PI); g.scale(px, px); g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = c.edge; g.stroke(); g.fillStyle = c.me; g.fill(); g.restore();
    },
  };
}
