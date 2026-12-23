/**
 * The buildings round about the square a street is built in, as far as one sees them: their real outlines, heights and roofs from the same tiles as the square's own
 * (raw.ts), so that the town goes on as it is and not as something made up. Nothing here can be walked into: they are drawn plainly (web/street/src/style/around.js).
 */
import { clipPolygonRect, polygonArea, ringArea, type Pt } from '../../street/src/geo.js';

type Props = Record<string, any>;
/** One building: [height or 0, its foot above the ground, storeys or 0, roof (0 unknown, 1 flat, 2 pitched), wall colour or -1, roof colour or -1, a number of its own, x0, z0, x1, z1, …]. */
export type Block = number[];
/** `tiles`: the rectangles [x0, z0, x1, z1] the map was read for: outside them nothing is known. */
export interface Around { tiles: number[][]; list: Block[] }

const num = (v: unknown): number => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : 0; };
const colour = (v: unknown): number => (/^#[0-9a-f]{6}$/i.test(String(v ?? '')) ? parseInt(String(v).slice(1), 16) : -1);
const PITCHED = new Set(['gabled', 'hipped', 'half_hipped', 'mansard', 'gambrel', 'pyramidal', 'saltbox']);
/** The ring without the points that lie within `tol` metres of the line between their neighbours. */
export function plainer(ring: Pt[], tol: number): Pt[] {
  let r = ring.slice(); if (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 0.01) r.pop();
  for (let again = true; again && r.length > 3;) { again = false;
    for (let i = 0; i < r.length && r.length > 3; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
      const off = l < 1e-6 ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / l;
      if (off < tol) { r = r.filter((_, k) => k !== i); again = true; }
    }
  }
  return r;
}

export function buildingsAround(half: number, reach = 620, most = 5200) {
  const far = half + reach, tiles: number[][] = [], found = new Map<string, { ring: Pt[]; q: Props; area: number }>(), parts = new Map<string, { ring: Pt[]; q: Props; area: number }[]>();
  const slabs = [[-far, -far, far, -half], [-far, half, far, far], [-far, -half, -half, half], [half, -half, far, half]] as const;
  const usable = (ring: Pt[]) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return x1 > -far && x0 < far && z1 > -far && z0 < far && !(x0 >= -half && x1 <= half && z0 >= -half && z1 <= half);
  };
  return {
    far,
    tile(x0: number, z0: number, x1: number, z1: number) { const t = [Math.max(-far, x0), Math.max(-far, z0), Math.min(far, x1), Math.min(far, z1)]; if (t[0] < t[2] && t[1] < t[3]) tiles.push(t); },
    /** A building's outline, or that of one of its parts. One that lies across the edge of a tile comes in both, cut a little beyond it: the larger piece is kept. */
    take(rings: Pt[][], q: Props, part = false) {
      if (!rings[0] || rings[0].length < 3 || !usable(rings[0])) return; const area = polygonArea(rings), e = { ring: rings[0], q, area }, id = String(q.id);
      if (part) { const l = parts.get(q.building_id) ?? [], i = l.findIndex((p) => String(p.q.id) === id); if (i < 0) l.push(e); else if (l[i].area < area) l[i] = e; parts.set(q.building_id, l); return; }
      const had = found.get(id); if (!had || had.area < area) found.set(id, e);
    },
    finish(): Around | null {
      const out: { score: number; block: Block }[] = [];
      const add = (e: { ring: Pt[]; q: Props }, of: Props, seed: number, top?: number) => {
        const inside = e.ring.some(([x, z]) => Math.abs(x) < half && Math.abs(z) < half) || slabs.filter((s) => clipPolygonRect([e.ring], ...s)).length > 1;
        const tall = top ?? (num(e.q.height) || num(of.height) || num(e.q.num_floors) * 3.2), foot = Math.max(0, num(e.q.min_height)); if (tall && tall <= foot + 1) return;
        for (const piece of inside ? slabs.flatMap((s) => { const c = clipPolygonRect([e.ring], ...s); return c ? [c[0]] : []; }) : [e.ring]) {
          let cx = 0, cz = 0; for (const [x, z] of piece) { cx += x / piece.length; cz += z / piece.length; }
          const d = Math.max(0, Math.max(Math.abs(cx), Math.abs(cz)) - half), ring = plainer(piece, inside ? 0.02 : 0.25 + d * 0.0025), size = Math.abs(ringArea(ring)); if (ring.length < 3 || size < (d < 120 ? 9 : 24)) continue;
          if (ringArea(ring) < 0) ring.reverse(); const shape = e.q.roof_shape ?? of.roof_shape;
          out.push({ score: (Math.sqrt(size) * Math.max(6, tall)) / (d + 70), block: [Math.min(700, tall), foot, Math.round(num(e.q.num_floors) || num(of.num_floors)), PITCHED.has(shape) ? 2 : shape ? 1 : 0, colour(e.q.facade_color ?? of.facade_color), colour(e.q.roof_color ?? of.roof_color), seed, ...ring.flat()].map((v) => Math.round(v * 100) / 100) });
        }
      };
      for (const [id, e] of found) {
        if (e.q.is_underground) continue; let seed = 0; for (let i = 0; i < id.length; i++) seed = (Math.imul(seed, 31) + id.charCodeAt(i)) & 0xffff;
        // built from its parts where it has them; what they leave bare stands no higher than the lowest of them (as in the square itself, raw.ts)
        const own = (parts.get(id) ?? []).filter((p) => num(p.q.height) || num(p.q.num_floors)); let top: number | undefined;
        if (own.length) { for (const p of own) add(p, { ...e.q, height: 0 }, seed); if (own.reduce((s, p) => s + (num(p.q.min_height) ? 0 : p.area), 0) > e.area * 0.7) continue; top = Math.min(...own.map((p) => num(p.q.height) || num(p.q.num_floors) * 3.2)) - 0.15; if (top < 2) continue; }
        add(e, {}, seed, top);
      }
      out.sort((a, b) => b.score - a.score); return tiles.length ? { tiles, list: out.slice(0, most).map((o) => o.block) } : null;
    },
  };
}
