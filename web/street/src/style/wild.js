// Land the map says nothing about: the strip beside a road, the slope of a motorway, the ground between buildings. What it looks like is a matter of the part of
// the world, the season and what lies round it. Worked out once for a square, on a lattice of two metres: how much grass stands there, how hard the ground is and
// what colour, and where shrubs are planted. The painter (ground.js), the picture of the land (land.js) and the shrubs (shrubs.js) all read it from here, and all
// of it runs from one place into the next: no drifts with an outline, which from above read as spots.
import { pacer } from '../geo.js';
import { C } from '../surface.js';
import { quality } from './quality.js';

/** 'dry': rain in winter, gold in summer; 'arid': stones and a few bushes; 'wet': the tropics; 'mild': green most of the year. By boxes on the globe, no more exact than that. */
export function climateAt(lat = 50, lon = 0) {
  const box = (s, n, w, e) => lat >= s && lat <= n && lon >= w && lon <= e;
  if (box(22, 37.3, -116.9, -103) || box(13.5, 31.6, -17, 35) || box(12, 33.5, 35.6, 60) || box(24, 38, 50, 72) || box(-30, -4, -82, -69.4) || box(-31, -15, 11, 20) || box(-33, -19, 119, 143)) return 'arid';
  if (box(32, 42, -124.7, -116.9) || box(37.3, 42.5, -119.3, -109.5) || box(30, 43.9, -10, 37) || box(36, 47, 52, 80) || box(-38, -30, -73.6, -70) || box(-35, -31, 17, 20.6) || box(-36, -30, 114, 119) || box(-36.6, -33, 135, 141.6)) return 'dry';
  return Math.abs(lat) < 23.5 || box(24, 28.5, -83, -79) ? 'wet' : 'mild';
}
/** grown: how much of open ground is overgrown; verge, slope: the same beside a road and on a bank; parch: how far grass that nobody waters has turned to straw. */
export const CLIMATES = {
  mild: { grown: 0.8, verge: 1, slope: 1, parch: { spring: 0.05, summer: 0.26, autumn: 0.2, winter: 0.3 }, earth: '#695c4c', stone: '#7f7b73', gold: '#a19364', tall: 0.34, bushes: 0.4, leaf: [1, 1, 1] },
  dry: { grown: 0.55, verge: 0.62, slope: 0.92, parch: { spring: 0.25, summer: 0.9, autumn: 0.85, winter: 0.12 }, earth: '#826f57', stone: '#8b857a', gold: '#ad9865', tall: 0.42, bushes: 0.85, leaf: [1.08, 1, 0.84] },
  arid: { grown: 0.13, verge: 0.12, slope: 0.2, parch: { spring: 0.6, summer: 0.95, autumn: 0.9, winter: 0.7 }, earth: '#977d61', stone: '#998671', gold: '#a89367', tall: 0.44, bushes: 0.45, leaf: [1.22, 1.1, 0.94] },
  wet: { grown: 0.88, verge: 1, slope: 1, parch: { spring: 0.08, summer: 0.06, autumn: 0.08, winter: 0.14 }, earth: '#70553f', stone: '#827a6e', gold: '#a19364', tall: 0.4, bushes: 0.5, leaf: [1, 1.04, 0.92] },
};
export const climateOf = scene => CLIMATES[climateAt(scene?.center?.[0], scene?.center?.[1])];

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, clamp = v => Math.max(0, Math.min(1, v));
const dot = (i, j, k) => { let v = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 974711)) | 0; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise, 0 to 1, the same in every square: ask with metres from the common origin. */
export function waver(x, z, k) { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), p = dot(i, j, k), q = dot(i, j + 1, k); return (p + (dot(i + 1, j, k) - p) * u) * (1 - v) + (q + (dot(i + 1, j + 1, k) - q) * u) * v; }

/** How much of a town this is at a place, 0 open country to 1 its dense middle: urbanField of lot.js, but counted in cells laid out from the common origin, and by the part of them that lies in this square, so that the next square says the same. */
function townField(scene, [ox, oz]) {
  const cell = 36, half = scene.size / 2, i0 = Math.floor((ox - half) / cell) - 1, j0 = Math.floor((oz - half) / cell) - 1, n = Math.ceil(scene.size / cell) + 4, count = new Float32Array(n * n), full = new Float32Array(n * n), span = (i, o) => Math.max(0, Math.min((i + 1) * cell, o + half) - Math.max(i * cell, o - half)) / cell;
  const add = (x, z, w) => { if (Math.abs(x) > half || Math.abs(z) > half) return; count[(Math.floor((z + oz) / cell) - j0) * n + Math.floor((x + ox) / cell) - i0] += w; }; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) full[j * n + i] = span(i + i0, ox) * span(j + j0, oz);
  for (const b of scene.buildings) { const ring = b.rings?.[0]; if (!ring?.[0]) continue; let area = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x, z] = ring[i]; area += (ring[j][0] + x) * (ring[j][1] - z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const w = Math.max(1, Math.min(10, Math.abs(area / 2) / 120)); add((x0 + x1) / 2, (z0 + z1) / 2, w); if (w > 2) for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) add(x, z, w / 2); }
  for (const r of scene.roads) if (r.kind === 'street' || r.kind === 'arterial' && r.sidewalk) for (let k = 1; k < r.points.length; k++) { const [ax, az] = r.points[k - 1], [bx, bz] = r.points[k], L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(L / 12)); for (let q = 0; q < m; q++) add(ax + (bx - ax) * (q + 0.5) / m, az + (bz - az) * (q + 0.5) / m, L / m / 12 * (r.kind === 'arterial' ? 0.6 : 0.3)); }
  const dense = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let t = 0, f = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < n && b < n) { t += count[b * n + a]; f += full[b * n + a]; } } dense[j * n + i] = Math.min(1, t / Math.max(1.5, f) * 9 / 14); }
  return (x, z) => { const u = (x + ox) / cell - i0 - 0.5, v = (z + oz) / cell - j0 - 0.5, c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, o = r * n + c; return (dense[o] * (1 - a) + dense[o + 1] * a) * (1 - b) + (dense[o + n] * (1 - a) + dense[o + n + 1] * a) * b; };
}

const CELL = 2, FAR = 99;
/** The generator that works it out. dress: what the weather does to a colour. Gives { n, cell, cover, hard, mark, tint, bushes }; mark and tint are pictures, a pixel to a cell. */
export function* wildLand(scene, surface, { season = 'summer', dress = hex => hex, canvas = true } = {}) {
  const K = climateOf(scene), size = scene.size, half = size / 2, n = Math.ceil(size / CELL), [ox, oz] = scene.origin || [0, 0], late = pacer(), urban = townField(scene, [ox, oz]); yield 'wild';
  const edge = new Float32Array(n * n).fill(FAR), fast = edge.slice(), wall = edge.slice(), cover = new Float32Array(n * n), hard = new Float32Array(n * n), bushes = [];
  // how far every cell lies from the edge of a line of some width, up to a reach
  function* near(points, wide, reach, into) { for (let s = 1; s < points.length; s++) { const [ax, az] = points[s - 1], [bx, bz] = points[s], R = wide + reach, dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, at = v => Math.floor((v + half) / CELL), lim = v => Math.max(0, Math.min(n - 1, v));
    for (let r = lim(at(Math.min(az, bz) - R)), r1 = lim(at(Math.max(az, bz) + R)); r <= r1; r++) { const z = (r + 0.5) * CELL - half; for (let c = lim(at(Math.min(ax, bx) - R)), c1 = lim(at(Math.max(ax, bx) + R)); c <= c1; c++) { const x = (c + 0.5) * CELL - half, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)), d = Math.hypot(ax + dx * t - x, az + dz * t - z) - wide, i = r * n + c; if (d < into[i]) into[i] = d; } }
    if (late()) yield 'wild near'; } }
  for (const r of scene.roads) { if (r.kind === 'rail') continue; const wide = r.width / 2 + (r.sidewalk || 0); if (!r.bridge && !r.elevated && !r.raised && r.kind !== 'footpath' && r.kind !== 'steps') yield* near(r.points, wide, 9, edge); if (r.kind === 'arterial' && !r.sidewalk) yield* near(r.points, wide, 26, fast); }   // (an arterial without a pavement is a motorway or its ramp)
  for (const b of scene.buildings) if (!b.style?.hide) for (const ring of b.rings) yield* near([...ring, ring[0]], 0, 7, wall);

  const { heights, n: hn, step } = surface.terrain, up = (x, z) => heights[Math.max(0, Math.min(hn - 1, Math.round((z + half) / step))) * hn + Math.max(0, Math.min(hn - 1, Math.round((x + half) / step)))];
  const rgb = hex => { const v = parseInt(dress(hex).slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }, earth = rgb(K.earth), stone = rgb(K.stone), slab = rgb('#7f7c75'), tar = rgb('#6a6967'), mark = new Uint8ClampedArray(n * n * 4), tint = new Uint8ClampedArray(n * n * 4);
  for (let r = 0, i = 0; r < n; r++) { if (late()) yield 'wild'; for (let c = 0; c < n; c++, i++) {
    const x = (c + 0.5) * CELL - half, z = (r + 0.5) * CELL - half, w = x + ox, v = z + oz, town = urban(x, z), slope = Math.hypot(up(x + 3, z) - up(x - 3, z), up(x, z + 3) - up(x, z - 3)) / 6;
    const mid = waver(w / 11.3, v / 11.3, 2), roll = (waver(w / 37, v / 37, 1) * 0.5 + mid * 0.33 + waver(w / 4.1, v / 4.1, 3) * 0.17 - 0.5) * 2.4 + 0.5;
    const verge = 1 - smooth(2.5, 7.5, edge[i]), planted = Math.max(smooth(0.13, 0.32, slope), 1 - smooth(9, 24, fast[i])) * K.slope;
    let much = Math.max(K.grown * (1 - 0.72 * town) * (0.3 + 1.35 * roll), verge * K.verge * (1 - 0.6 * town) * (0.7 + 0.6 * roll), planted * (0.62 + 0.55 * roll)); if (fast[i] < 3) much *= smooth(0.4, 1.8, fast[i]);      // (a motorway has a shoulder of stones)
    const paved = clamp(smooth(0.5, 0.86, town) * (1 - planted) * (1 - 0.55 * verge) + (1 - smooth(1.5, 5.5, wall[i])) * smooth(0.2, 0.6, town) * 0.7); much *= (1 - 0.8 * paved) * smooth(0.2, 2.4, wall[i]);
    cover[i] = much = clamp(much); hard[i] = paved; const tall = K.tall + (0.2 - K.tall) * verge * 0.8, o = i * 4, stony = smooth(0.42, 0.7, waver(w / 23, v / 23, 4) * 0.7 + mid * 0.3), black = smooth(0.5, 0.72, waver(w / 31, v / 31, 5)) * smooth(0.6, 0.95, town), light = 0.93 + 0.14 * waver(w / 6.7, v / 6.7, 6);
    mark[o] = much * 247; mark[o + 1] = tall * 255; mark[o + 2] = (0.8 - 0.38 * paved) * 255; mark[o + 3] = 255;
    for (let q = 0; q < 3; q++) { const loose = earth[q] + (stone[q] - earth[q]) * stony, kept = slab[q] + (tar[q] - slab[q]) * black; tint[o + q] = (loose + (kept - loose) * paved) * light; } tint[o + 3] = 255;
    // shrubs: thick on a planted slope, here and there on open ground; one place to a cell at most
    if (much > 0 || K === CLIMATES.arid) { const ci = Math.floor(w / CELL), cj = Math.floor(v / CELL), drift = smooth(0.4, 0.68, waver(w / 9.1, v / 9.1, 7)), odds = K.bushes * (planted * (0.1 + 0.5 * drift) + (1 - town) * 0.05 * drift) * (1 - paved);
      if (dot(ci, cj, 8) < odds && edge[i] > 1.4 && fast[i] > 2.6 && wall[i] > 1.6) bushes.push({ x: x + (dot(ci, cj, 9) - 0.5) * 1.4, z: z + (dot(ci, cj, 10) - 0.5) * 1.4, size: 0.62 + 0.75 * dot(ci, cj, 11), roll: dot(ci, cj, 12), turn: dot(ci, cj, 13) * 6.283 }); }
  } }
  yield 'wild';
  const picture = px => { if (!canvas) return null; const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').putImageData(new ImageData(px, n, n), 0, 0); return c; };
  // (a picture is drawn by the middle of its cells: half a cell in from the edge, so it is laid a hair larger than the square and nothing shows at the rim)
  const wild = { n, cell: CELL, climate: K, cover, hard, bushes, mark: picture(mark), tint: null, lay(ctx, what) { const before = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(what, -half, -half, n * CELL, n * CELL); ctx.imageSmoothingEnabled = before; } };
  yield 'wild'; wild.tint = picture(tint); return wild;
}

/** A basin or a fountain in a paved square: it has a rim of stone and no grassy bank. */
export function inSquare(surface, ring) {
  let laid = 0, all = 0; for (let i = 0; i < ring.length; i += Math.ceil(ring.length / 24)) for (let q = 0; q < 8; q++) { const v = surface.classAt(ring[i][0] + Math.cos(q * 0.785) * 4, ring[i][1] + Math.sin(q * 0.785) * 4); if (v === C.WATER) continue; all++; if (v === C.PLAZA || v >= C.FOOTPATH && v <= C.ARTERIAL || v === C.BUILDING) laid++; }
  return laid > all * 0.6;
}

/** The shrubs of that land as buildTrees keeps its own (scatter.js): only where the ground is still free once everything else has its place. */
export function wildShrubs(surface, spec, clear = null) {
  const wild = surface.wild, base = spec.species.shrub; if (!wild?.bushes.length || !base) return []; const most = quality.lite ? 140 : 750, share = most / wild.bushes.length, out = [], [r, g, b] = wild.climate.leaf;
  for (const q of wild.bushes) { if (q.roll > share || surface.classAt(q.x, q.z) !== C.LOT || Math.max(Math.abs(q.x), Math.abs(q.z)) > surface.half - 1.5 || clear?.some(c => Math.hypot(q.x - c.x, q.z - c.z) < c.r + 1)) continue;
    if (surface.hardAt?.(q.x, q.z) || surface.parkAt?.(q.x, q.z) || surface.forecourtAt?.(q.x, q.z) || surface.cycleAt?.(q.x, q.z) || surface.railAt(q.x, q.z) || surface.wet.at(q.x, q.z) || surface.deck.at(q.x, q.z) || surface.underViaduct?.(q.x, q.z) || surface.solids.hit(q.x, q.z, null, 0.4)) continue;
    const h = (base.height[0] + q.size * (base.height[1] - base.height[0])) * 1.05, wide = h * (1.05 + 0.4 * q.turn / 6.283), tone = 0.86 + 0.24 * q.roll; const body = surface.solids.as('tree').circle(q.x, q.z, 0.4 * wide, h * 0.8);
    out.push({ x: q.x, y: surface.heightAt(q.x, q.z) - 0.05, z: q.z, rot: q.turn, sx: wide, sy: h, sz: wide, tint: [tone * r, tone * g, tone * b], solid: body?.id }); }
  return out;
}
