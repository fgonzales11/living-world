/**
 * The hung bridges of the places whose tiles the site keeps itself (tools/live_places.json). Those tiles are copies made smaller, from before
 * the page read bridges, and leave them out; what cables.ts needs of them is kept beside the page instead, in hung.json (tools/live_bridges.ts).
 */
import { type Frame, toLat, toLon, toN, toX } from './frame.ts';
import type { Hung } from './cables.ts';
/** Points as longitude, latitude, in millionths of a degree, each but the first as the step from the one before. */
export interface Packed { span: [id: string, kind: 'susp' | 'stay', name: string, col: string, area: 0 | 1, pts: number[]][]; prop: [id: string, h: number, pylon: 0 | 1, col: string, pts: number[]][] }
type P2 = [number, number];
const pack = (f: Frame, p: P2[]) => { let a = 0, b = 0; return p.flatMap(([x, n]) => { const u = Math.round(toLon(f, x) * 1e6), v = Math.round(toLat(f, n) * 1e6), d = [u - a, v - b]; a = u; b = v; return d; }); };
const open = (f: Frame, p: number[]) => { let a = 0, b = 0; const o: P2[] = []; for (let i = 0; i + 1 < p.length; i += 2) { a += p[i]; b += p[i + 1]; o.push([toX(f, a / 1e6), toN(f, b / 1e6)]); } return o; };
export const packHung = (f: Frame, h: Hung): Packed => ({ span: h.span.map((s) => [s.id, s.kind, s.name, s.col, s.area ? 1 : 0, pack(f, s.pts)]), prop: h.prop.map((p) => [p.id, Math.round(p.h * 10) / 10, p.pylon ? 1 : 0, p.col, pack(f, p.pts)]) });
export const openHung = (f: Frame, h: Packed): Hung => ({ span: h.span.map(([id, kind, name, col, area, pts]) => ({ id, kind, name, col, area: !!area, cut: false, pts: open(f, pts) })), prop: h.prop.map(([id, height, pylon, col, pts]) => ({ id, h: height, pylon: !!pylon, col, pts: open(f, pts) })) });
