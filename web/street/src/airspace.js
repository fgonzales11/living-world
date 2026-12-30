// What one who flies can run into, and what lies below: buildings with the tops they really have, bridges one can pass over or under, their towers and cables, trees and poles.
// On the ground a place is free or not (surface.js canWalk); here it depends on the height too. Nothing of three.js is needed, so that it can be tested without a picture.
const CELL = 16, hyp = Math.hypot;
/** How far a place is from the ring of points [x, z]; below 0: inside it. */
export function depthIn(ring, x, z) {
  let inside = false, d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[j], [bx, bz] = ring[i], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, hyp(ax + dx * t - x, az + dz * t - z)); if ((az > z) !== (bz > z) && x < ax + (z - az) / dz * dx) inside = !inside; }
  return inside ? -d : d;
}
/** How high a post, a trunk or a wall is taken to be that is only known to be too high to jump. */
const TALL = { tree: 7, lamp: 8, pole: 9, signal: 6 };
/** The craft as three balls along its middle, metres from the middle, and the half width and height it needs. */
export const BODY = { at: [1.5, 0, -1.5], r: 1.3, low: 0.25, high: 1.55 };

/**
 * The air over a town. buildings: [{ rings, height }], baseOf(index, ring): the ground they stand on; roofs(x, z): the top of what is built there where it is known better (a picture from above), NaN where not;
 * hung: the triangles [ax, ay, az, bx, …] of bridge towers and cables; raised: railways on viaducts, [{ points, ys, lift }]; blocks(x, z, y): whether a car, a person or so is in the way.
 */
export function createAirspace({ surface, buildings = [], baseOf, roofs = null, hung = [], raised = [], blocks = null }) {
  const { half } = surface, map = new Map(), key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  const insert = (o, x0, x1, z0, z1) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) { const at = i * 4096 + k, l = map.get(at); if (l) l.push(o); else map.set(at, [o]); } };
  const MARGIN = 3; let highest = 0;
  buildings.forEach((b, i) => { const ring = b.rings[0]; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const base = baseOf(i, ring), top = base + b.height; highest = Math.max(highest, top); insert({ ring, holes: b.rings.slice(1), top, base }, x0 - MARGIN, x1 + MARGIN, z0 - MARGIN, z1 + MARGIN); });
  for (let i = 0; i + 8 < hung.length; i += 9) { const ring = [[hung[i], hung[i + 2]], [hung[i + 3], hung[i + 5]], [hung[i + 6], hung[i + 8]]], ys = [hung[i + 1], hung[i + 4], hung[i + 7]], xs = ring.map(p => p[0]), zs = ring.map(p => p[1]); if (!xs.some(x => Math.abs(x) < half + 5) || !zs.some(z => Math.abs(z) < half + 5)) continue;
    insert({ ring, holes: [], top: Math.max(...ys), foot: Math.min(...ys), thin: true }, Math.min(...xs) - MARGIN, Math.max(...xs) + MARGIN, Math.min(...zs) - MARGIN, Math.max(...zs) + MARGIN); }
  for (const s of surface.solids?.list?.() || []) { const [ax, az, bx, bz] = s.kind === 'circle' ? [s.x, s.z, s.x, s.z] : [s.ax, s.az, s.bx, s.bz], top = Number.isFinite(s.top) ? s.top : s.base + (TALL[s.type] || 5);
    insert({ post: s, ax, az, bx, bz, r: s.r, foot: s.base - 0.5, top }, Math.min(ax, bx) - s.r - MARGIN, Math.max(ax, bx) + s.r + MARGIN, Math.min(az, bz) - s.r - MARGIN, Math.max(az, bz) + s.r + MARGIN); }
  for (const { points, ys, lift } of raised) for (let i = 1; i < points.length; i++) { const [ax, az] = points[i - 1], [bx, bz] = points[i], r = 4, low = Math.min(ys[i - 1], ys[i]);          // the deck with the room its trains and wires take
    insert({ ax, az, bx, bz, r, foot: Math.min(lift[i - 1], lift[i]) > 4 ? low - 1.6 : -Infinity, top: Math.max(ys[i - 1], ys[i]) + 6, span: true }, Math.min(ax, bx) - r - MARGIN, Math.max(ax, bx) + r + MARGIN, Math.min(az, bz) - r - MARGIN, Math.max(az, bz) + r + MARGIN); }
  /** How far something is off, across: below 0 within it. */
  const off = (o, x, z) => { if (o.ring === undefined) { const dx = o.bx - o.ax, dz = o.bz - o.az, t = Math.min(1, Math.max(0, ((x - o.ax) * dx + (z - o.az) * dz) / (dx * dx + dz * dz || 1))); return hyp(x - o.ax - dx * t, z - o.az - dz * t) - o.r; }
    let d = depthIn(o.ring, x, z); if (d < 0) for (const h of o.holes) { const e = depthIn(h, x, z); if (e < 0) return -e; } return d; };      // (a courtyard is open to the sky)
  const gone = o => o.post && surface.solids.byId?.(o.post.id)?.off, clampIn = v => Math.min(half - 0.4, Math.max(0.4 - half, v));
  /** The top of something at a place: of a house as it was seen from above (a plant room, a gable), beside its walls as high as it is said to be. */
  const topOf = (o, x, z, d) => { if (o.base === undefined || !roofs || d > -0.3) return o.top; const y = roofs(x, z); return y > o.base + 2 ? y : o.top; };
  const decksAt = (x, z) => { const i = surface.grid?.index(x, z), a = surface.deck?.data?.[i], b = surface.deck2?.data?.[i]; return a || b ? [a, b !== a ? b : 0].filter(Boolean).map(id => surface.deckHeight(id, x, z)) : []; };
  const SLAB = 1.6;
  const air = {
    half, get highest() { return highest; },
    /** The highest thing that one at height y has below: ground, water, a deck or a roof. */
    floor(x, z, y = Infinity) {
      x = clampIn(x); z = clampIn(z); let h = surface.heightAt(x, z); const w = surface.wet?.at(x, z) ? surface.waterAt(x, z) : NaN; if (w > h) h = w; for (const d of decksAt(x, z)) if (d <= y + 0.6 && d > h) h = d;
      for (const o of map.get(key(x, z)) || []) if (o.base !== undefined) { const d = off(o, x, z); if (d >= 0) continue; const t = topOf(o, x, z, d); if (t <= y + 0.6 && t > h) h = t; }
      return h;
    },
    /** The top of whatever stands within r of a place, bridges and roofs included. */
    top(x, z, r = 2) { let h = air.floor(x, z); for (const o of map.get(key(x, z)) || []) { if (gone(o) || (o.top <= h && !roofs)) continue; const d = off(o, x, z); if (d < r) h = Math.max(h, o.top, topOf(o, x, z, d)); } return h; },
    /** Whether a ball of half width r, from y + low to y + high, is in something. */
    hit(x, z, y, r = BODY.r, low = BODY.low, high = BODY.high) {
      if (Math.abs(x) > half - 0.5 || Math.abs(z) > half - 0.5) return 'edge';
      if (surface.heightAt(x, z) > y + low + 0.15) return 'ground';
      for (const o of map.get(key(x, z)) || []) { if (y + low >= o.top + 0.05 && (o.base === undefined || !roofs)) continue; if (o.foot !== undefined && y + high <= o.foot) continue; if (gone(o)) continue; const d = off(o, x, z); if (d < r && y + low < topOf(o, x, z, d)) return o.post ? 'post' : o.thin ? 'cable' : o.span ? 'deck' : 'wall'; }
      for (const d of decksAt(x, z)) if (y + high > d - SLAB && y + low < d - 0.1) return 'deck';
      const m = surface.solids?.movers || []; for (const o of m) if (!o.off) { const dx = o.bx - o.ax, dz = o.bz - o.az, t = Math.min(1, Math.max(0, ((x - o.ax) * dx + (z - o.az) * dz) / (dx * dx + dz * dz || 1))); if (hyp(x - o.ax - dx * t, z - o.az - dz * t) < o.r + r && Math.abs(y - surface.groundAt(x, z, y)) < 3.6) return 'train'; }
      if (blocks && y - surface.heightAt(x, z) < 2.4 && blocks(x, z, y)) return 'traffic';
      return null;
    },
    /** What the craft would be in at a place, facing that way; null: nothing. */
    body(x, y, z, heading) { const s = Math.sin(heading), c = Math.cos(heading); for (const l of BODY.at) { const h = air.hit(x + s * l, z + c * l, y); if (h) return h; } return null; },
    clear: (x, y, z, heading) => !air.body(x, y, z, heading),
    /** How far one sees from a to b (points [x, y, z]) before something with room r round it is in between, metres. */
    sight(a, b, r = 0.45) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), n = Math.ceil(l / 0.5); for (let i = 1; i <= n; i++) { const t = i / n, x = a[0] + d[0] * t, z = a[2] + d[2] * t; if (Math.abs(x) >= half - 1 || Math.abs(z) >= half - 1) return l; const h = air.hit(x, z, a[1] + d[1] * t, r, -r, r); if (h === 'wall' || h === 'deck' || h === 'ground') return l * (i - 1) / n; } return l; },
  };
  return air;
}
