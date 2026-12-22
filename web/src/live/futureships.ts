import * as THREE from 'three';
import { B, MODELS, type Miniature } from './models.ts';

/**
 * The ships of the futuristic basemap: one form for each of the natural map's (models.ts), exactly as long and as wide, and no taller,
 * so a ship keeps its true size and its clearance under a bridge whichever map is chosen. The forms are imagined; where a ship is, how
 * it lies and how large it is are not. `glow` 8 is a line of light in the ship's accent colour, 9 a wall of lit windows, 10 the plain body, which the night city's glow keeps from going black.
 */
const HULL = '#1b2433', SIDE = '#2b3850', DECK = '#141a24', PEARL = '#aebace', PANEL = '#4d5b73', LIGHT = '#8fb4ff', GLASS = '#10161f', LEAF = '#2f6a3c';
const LINE = 8, ROOMS = 9, STROBE = 6;

/** One level of a lofted body: height, half its width, how far its nose stands back, and what the wall below it is. */
interface Row { y: number; w: number; nose?: number; hex?: string; glow?: number }
/** A body pointed forward and square aft, skinned over its rows from the bottom up and closed on top. */
function loft(b: B, z0: number, z1: number, bow: number, rows: Row[], top: string) {
  const n = 7, line = (r: Row) => { const z = z0 + (r.nose ?? 0), p: number[][] = []; for (let i = 0; i <= n; i++) { const t = i / n; p.push([r.w * Math.sqrt(1 - (1 - t) ** 2), r.y, z + (z0 + bow - z) * t]); } p.push([r.w, r.y, z1]); return p; };
  const col = (h: string) => { const k = new THREE.Color(h); return [k.r, k.g, k.b]; }, m = (q: number[]) => [-q[0], q[1], q[2]];
  for (let i = 1; i < rows.length; i++) {
    const lo = line(rows[i - 1]), hi = line(rows[i]), c = col(rows[i].hex ?? HULL), g = rows[i].glow ?? 0;
    for (let k = 0; k <= n; k++) { b.quad(hi[k], hi[k + 1], lo[k + 1], lo[k], c, 0, g); b.quad(m(hi[k + 1]), m(hi[k]), m(lo[k]), m(lo[k + 1]), c, 0, g); }
    b.quad(hi[n + 1], m(hi[n + 1]), m(lo[n + 1]), lo[n + 1], c, 0, g);
  }
  const t = line(rows[rows.length - 1]), c = col(top); for (let k = 0; k <= n; k++) b.quad(t[k], m(t[k]), m(t[k + 1]), t[k + 1], c);
}
/** A wave-piercing hull: the stem leans back from the water, the sides lean in, and a line of light runs along the belly and the rail. */
function hull(b: B, L: number, W: number, H: number, hex = HULL, bow = 0.3) {
  const s = H * 0.09, w = W / 2; loft(b, -L / 2, L / 2, L * bow, [{ y: -1.5, w: w * 0.8, nose: L * 0.015 }, { y: H * 0.3, w, hex }, { y: H * 0.3 + s, w, nose: L * 0.004, hex: LIGHT, glow: LINE }, { y: H - s * 0.8, w: w * 0.93, nose: L * 0.045, hex: SIDE }, { y: H, w: w * 0.92, nose: L * 0.05, hex: LIGHT, glow: LINE }], DECK);
}
/** A deck house: windows between a pale sill and a pale brow, its nose rounded and raked; with `edge`, a line of light under the brow. */
function house(b: B, z0: number, z1: number, W: number, y: number, h: number, o: { bow?: number; edge?: boolean; top?: string; rake?: number } = {}) {
  const w = W / 2, r = o.rake ?? h * 0.35; loft(b, z0, z1, o.bow ?? Math.min((z1 - z0) * 0.4, W * 0.7), [{ y, w }, { y: y + h * 0.24, w, hex: PEARL }, { y: y + h * 0.76, w: w * 0.985, nose: r * 0.7, hex: GLASS, glow: ROOMS }, { y: y + h * (o.edge ? 0.88 : 1), w, nose: r, hex: PEARL }, ...(o.edge ? [{ y: y + h, w, nose: r, hex: LIGHT, glow: LINE }] : [])], o.top ?? PANEL);
}
/** A rigid sail: a tall blade that tapers, lit along its trailing edge. */
function blade(b: B, z: number, y: number, h: number, l: number, th: number) { b.box(0, y, z, th, h, l, PEARL, { tx: th * 0.28, tz: l * 0.2 }); b.box(0, y, z + l * 0.49, th * 1.04, h, l * 0.06, LIGHT, { glow: LINE, tx: th * 0.28, dz: -l * 0.2 }); }
const mast = (b: B, z: number, y: number, h: number, s = 0.4) => { b.box(0, y, z, s * 1.4, h, s * 2.6, PANEL, { tx: s * 0.4, tz: s * 0.7 }); b.box(0, y + h, z, s * 1.4, s * 1.1, s * 1.4, '#fff', { glow: STROBE }); };
const nav = (b: B, x: number, y: number, z: number, s: number) => { b.box(-x, y, z, s, s, s * 1.6, '#f00', { glow: 4 }).box(x, y, z, s, s, s * 1.6, '#0f0', { glow: 5 }); };
/** Trees along a terrace. */
const garden = (b: B, z0: number, z1: number, w: number, y: number, s: number) => { b.box(0, y, (z0 + z1) / 2, w, s * 0.2, z1 - z0, LEAF); let k = 0; for (let z = z0 + s; z < z1 - s * 0.5; z += s * 1.5) for (const x of [-0.36, 0, 0.36]) { const h = s * (0.75 + ((k++ * 7) % 5) * 0.12); b.box(x * w, y, z + (k % 3) * s * 0.2, s * 1.05, h, s * 1.05, k % 2 ? LEAF : '#3f7d46', { tx: s * 0.3, tz: s * 0.3 }); } };

/** A lit band over the top of a round tank, athwart the ship. */
const belt = (z: number, R: number): [number, number, number][] => [[z - 0.28, R - 0.3, 6], [z - 0.24, R, 6], [z + 0.24, R, 6], [z + 0.28, R - 0.3, 6]];

const FORMS: Record<string, () => B> = {
  container() {
    const b = new B(), pal = ['#33435a', '#42546f', '#26344a', '#54627c', '#3b3a5e', '#2b4a5e']; hull(b, 100, 15, 5); house(b, -43, -33, 11, 5, 5, { edge: true }); mast(b, -36, 10, 3.4, 0.35); let k = 0;
    for (let z = -28; z < 33; z += 6.2) { for (let x = -5.2; x <= 5.3; x += 2.6) { const h = 3 + ((k * 7) % 4 > 1 ? 1 : 0) + ((k * 5) % 3 === 0 ? 1 : 0); for (let y = 0; y < h; y++) b.box(x, 5 + y * 1.35, z, 2.44, 1.27, 5.6, pal[(k * 5 + y * 3) % pal.length]); if (k % 4 === 0) b.box(x, 5 + h * 1.35 - 0.05, z, 0.3, 0.14, 5.2, LIGHT, { glow: LINE }); k++; } for (const s of [-1, 1]) b.box(s * 6.72, 5, z + 3.1, 0.3, 5.4, 0.3, LIGHT, { glow: LINE }); }
    for (const s of [-1, 1]) b.box(s * 5.6, 5, 41, 2.2, 13, 6, PEARL, { tz: 1.2, tx: 0.2 }).box(s * 6.4, 5.4, 41, 0.5, 11.6, 0.6, LIGHT, { glow: LINE }); house(b, 36.5, 45, 13.6, 15.6, 3.4, { edge: true, bow: 3 }); nav(b, 6.6, 6, -30, 0.7); return b;
  },
  bulk() {
    const b = new B(); hull(b, 100, 15, 5); for (let i = 0; i < 4; i++) { const z = -28 + i * 17; b.box(0, 5, z, 10.6, 1.8, 11.5, PANEL, { tx: 2, tz: 1.5 }); b.box(0, 5, z, 11, 0.3, 12, LIGHT, { glow: LINE }).box(0, 6.75, z, 0.4, 0.2, 7.6, LIGHT, { glow: LINE }); if (i) blade(b, z - 8.5, 5, 12.4, 4.4, 1.3); } house(b, 33, 45, 12.6, 5, 3.6, { edge: true }); house(b, 34.5, 44, 10, 8.6, 3.2, { edge: true }); mast(b, 40, 11.8, 4); nav(b, 6, 6, -30, 0.7); return b;
  },
  tanker() {
    const b = new B(); hull(b, 100, 16, 5);
    for (let i = 0; i < 4; i++) { const z = -28 + i * 15.6, R = 6.7, ring: [number, number, number][] = []; for (let k = 0; k <= 12; k++) { const a = (k / 12) * Math.PI; ring.push([z - Math.cos(a) * R, Math.max(0.05, Math.sin(a) * R), 6]); } b.tube(0, ring, 20, PEARL); b.box(0, 5, z, 13.8, 0.4, 14.2, LIGHT, { glow: LINE }).box(0, 5.05, z, 13.1, 0.45, 13.5, DECK); b.tube(0, belt(z, R + 0.12), 20, LIGHT, { glow: () => LINE }); b.box(0, 12.4, z + 7.8, 0.7, 0.5, i < 3 ? 15.6 : 6, PANEL); b.box(0, 12.9, z, 0.5, 0.3, 8, LIGHT, { glow: LINE }); }
    house(b, 33, 46, 14, 5, 4.4, { edge: true }); house(b, 34, 45, 11, 9.4, 3.4, { edge: true }); mast(b, 41, 12.8, 4); nav(b, 6.6, 6, -34, 0.7); return b;
  },
  cruise() {
    const b = new B(); hull(b, 100, 13, 5, '#8f9cb3', 0.26); const y = (i: number) => 5 + i * 1.95; for (let i = 0; i < 6; i++) { house(b, -38 + i * 3.1, 45 - i * 4.2, 12.2 - i * 0.35, y(i), 1.95, { edge: i % 2 === 1, bow: 13, rake: 1.6 }); garden(b, 41.6 - i * 4.2, 44.6 - i * 4.2, 10.6 - i * 0.35, y(i + 1), 0.9); }
    garden(b, -14, 0, 7.6, y(6), 1.2); b.tube(0, [[1, 0.4, y(6)], [3, 3, y(6), 0.75], [7, 4.2, y(6), 0.75], [13, 4.2, y(6), 0.75], [17, 3, y(6), 0.75], [19, 0.4, y(6)]], 12, GLASS, { glow: () => ROOMS }); b.box(0, y(6), 10, 0.4, 3.3, 14, LIGHT, { glow: LINE, tz: 3 }); mast(b, -18, y(6), 3, 0.35); nav(b, 5.7, 6, -28, 0.7); return b;
  },
  ropax() {
    const b = new B(); hull(b, 100, 16, 5.5, '#5a6a86', 0.26); house(b, -38, 46, 15, 5.5, 3.6, { edge: true, bow: 14, rake: 2.5 }); house(b, -33, 40, 13.6, 9.1, 3.2, { bow: 13, rake: 2.5 }); house(b, -27, 14, 11.4, 12.3, 2.9, { edge: true, bow: 9, rake: 2 }); garden(b, 17, 38, 10.5, 12.3, 1.3); mast(b, -10, 15.2, 4.4); nav(b, 7, 6.6, -30, 0.7); return b;
  },
  ship() {
    const b = new B(); hull(b, 80, 13, 4.6, '#39465a'); loft(b, -20, 14, 10, [{ y: 4.6, w: 5.6 }, { y: 8.4, w: 4.2, nose: 3, hex: SIDE }, { y: 9, w: 4.1, nose: 3.3, hex: GLASS, glow: ROOMS }, { y: 10, w: 3.8, nose: 3.8, hex: PANEL }], PANEL); b.box(0, 10, -6, 5.2, 7, 7, SIDE, { tx: 1.7, tz: 2.2 }); for (const y of [12, 14.4]) b.box(0, y, -6, 5.1 - (y - 10) * 0.49, 0.35, 7 - (y - 10) * 0.63, LIGHT, { glow: LINE }); mast(b, -6, 17, 3.2, 0.35); b.box(0, 4.6, 27, 8.6, 0.25, 8.6, LIGHT, { glow: LINE }).box(0, 4.7, 27, 7.8, 0.25, 7.8, DECK); nav(b, 5.2, 5.4, -22, 0.6); return b;
  },
  ferry() {
    const b = new B(); loft(b, -15, 15, 10, [{ y: -1, w: 1.2 }, { y: 1.9, w: 1.9, nose: 1 }, { y: 2.2, w: 3, nose: 1.4, hex: SIDE }], DECK); for (const s of [-1, 1]) b.box(s * 3.75, -1, 2, 1.1, 2.1, 22, HULL, { tz: 1.2 }).box(s * 3.75, 1.1, 2, 0.9, 0.22, 19.6, LIGHT, { glow: LINE }).box(s * 2.9, 1.7, 3, 2.8, 0.35, 12, SIDE);
    house(b, -11.5, 12.5, 6.8, 2.2, 2.7, { edge: true, bow: 9, rake: 2 }); house(b, -7, 7, 5, 4.9, 2.1, { edge: true, bow: 6, rake: 1.6 }); mast(b, 0, 7, 1.9, 0.22); nav(b, 3.2, 3.2, -4, 0.3); return b;
  },
  tug() { const b = new B(); hull(b, 28, 10, 3.2, '#2a3344', 0.36); house(b, -8, 5, 7, 3.2, 2.6, { edge: true }); house(b, -6.5, 2, 5, 5.8, 2.7, { edge: true, rake: -0.5 }); mast(b, -1.5, 8.5, 3.6, 0.28); b.box(0, 3.2, 9.5, 2.2, 1.5, 2.2, PANEL, { tx: 0.5, tz: 0.5 }).box(0, 4.7, 9.5, 1.3, 0.25, 1.3, LIGHT, { glow: LINE }); nav(b, 3.6, 4, -6.5, 0.35); return b; },
  sail() { const b = new B(); hull(b, 14, 4, 1.3, '#8f9cb3', 0.5); house(b, -2.6, 4, 2.3, 1.3, 0.8, { bow: 3 }); blade(b, 0.6, 2.1, 14.6, 3.6, 0.42); b.box(0, 16.75, 0.6, 0.22, 0.22, 0.22, '#fff', { glow: STROBE }); return b; },
  boat() { const b = new B(); hull(b, 20, 6, 2, '#6b7a94', 0.45); house(b, -5.5, 6, 4.2, 2, 1.9, { edge: true, bow: 5, rake: 1.6 }); b.box(0, 3.9, 2, 3.2, 0.9, 5, PANEL, { tx: 0.4, tz: 0.9 }); mast(b, 2, 4.8, 1.7, 0.18); nav(b, 2.2, 2.2, -4, 0.25); return b; },
  fishing() { const b = new B(); hull(b, 24, 7, 2.6, '#2c4654', 0.4); house(b, -8, -0.5, 4.8, 2.6, 3, { edge: true, rake: 0.8 }); mast(b, -3.5, 5.6, 4.6, 0.25); for (const s of [-1, 1]) b.box(s * 2.4, 2.6, 7, 0.4, 6.4, 0.8, PANEL, { tz: 0.15 }).box(s * 2.4, 3, 7.45, 0.18, 5.6, 0.14, LIGHT, { glow: LINE }); b.box(0, 9, 7, 5.2, 0.4, 0.8, PANEL); nav(b, 2.6, 3, -7, 0.3); return b; },
};
const body = (b: B) => { b.g = b.g.map((g) => g || 10); return b; };
const made = new Map<string, Miniature>();
/** The futuristic form of a miniature, made the first time it is asked for; nothing for what has none (planes, trains, buses). */
export function futureForm(model: string): Miniature | undefined { let m = made.get(model); if (!m && FORMS[model]) made.set(model, (m = { geo: body(FORMS[model]()).build(), len: MODELS[model].len, wide: MODELS[model].wide })); return m; }

/** The light a ship carries, by its trade, so that they can be told apart from afar. In the engine's linear colours. */
const LIGHTS: [string[], number[]][] = [[['cargo', 'container'], [0.08, 0.36, 1]], [['tanker'], [0.42, 0.2, 1]], [['cruise', 'passenger', 'ferry'], [0.08, 0.72, 1]], [['tug', 'pilot'], [1, 0.42, 0.06]], [['fishing', 'research'], [0.05, 0.9, 0.6]], [['sailing', 'pleasure'], [0.5, 0.62, 1]]];
const BY = new Map(LIGHTS.flatMap(([ks, c]) => { const k = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace); return ks.map((n) => [n, k] as const); })), PLAIN = new THREE.Color().setRGB(0.22, 0.4, 1, THREE.LinearSRGBColorSpace);
export const shipLight = (cls: string): THREE.Color => BY.get(cls) ?? PLAIN;
