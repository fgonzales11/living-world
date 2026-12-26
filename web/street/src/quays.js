// The edge of built-up land and of piers at the water. The height grid has a point every two metres, so a quay used to run down into the water as a row of
// sloping teeth. In the squares of the grid that a built-up shore runs through (surface.terrain.split) the ground is cut along the shoreline itself: land up to it, the bed
// beyond it, and between them a wall. shoreCut gives the pieces (ground.js lays the top and the bed), buildQuays the walls, the coping and the piles.
import * as THREE from 'three';
import { C, isRoad } from './surface.js';
import { castConcreteTexture } from './textures.js';
import { dampness } from './waterline.js';

const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]];
/** cell(i): { faces: triangles of [x, y, z] with their normal up, edges: [ax, az, ya, bx, bz, yb, nx, nz] along the shoreline, n pointing at the water, skirts: the same where the cut ground meets ground that is not }. */
export function shoreCut(surface) {
  if (surface.shoreCells) return surface.shoreCells;
  const { n, step, heights, land, bed, split } = surface.terrain, half = surface.half, wet = surface.wet, made = new Map(), M = 2, q = step / M;
  const damp = dampness(wet);
  const cell = i => { if (made.has(i)) return made.get(i); const c = i % n, r = (i - c) / n, x0 = c * step - half, z0 = r * step - half, faces = [], edges = [], skirts = [];
    const y = (f, x, z) => { const a = (x - x0) / step, b = (z - z0) / step, tl = f[i], tr = f[i + 1], bl = f[i + n], br = f[i + n + 1]; return a + b <= 1 ? tl + (tr - tl) * a + (bl - tl) * b : br + (bl - br) * (1 - a) + (tr - br) * (1 - b); };
    const V = []; for (let b = 0; b <= M; b++) for (let a = 0; a <= M; a++) { const x = x0 + a * q, z = z0 + b * q; V.push([x, z, damp(x, z)]); }
    const put = (f, list) => { for (let k = 1; k + 1 < list.length; k++) faces.push([list[0], list[k], list[k + 1]].map(p => [p[0], y(f, p[0], p[1]), p[1]])); };
    const across = (p, o) => { const t = (0.5 - p[2]) / (o[2] - p[2]); return [p[0] + (o[0] - p[0]) * t, p[1] + (o[1] - p[1]) * t, 0.5]; };
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) { const k = b * (M + 1) + a; for (const t of [[k, k + M + 1, k + 1], [k + 1, k + M + 1, k + M + 2]]) { const P = t.map(j => V[j]), dry = P.filter(p => p[2] < 0.5).length; if (dry === 3) { put(land, P); continue; } if (!dry) { put(bed, P); continue; }
      // (turned so that the odd corner comes first, the order round the triangle kept)
      const odd = P.findIndex(p => (p[2] < 0.5) === (dry === 1)), A = P[odd], B = P[(odd + 1) % 3], D = P[(odd + 2) % 3], u = across(A, B), v = across(A, D); put(dry === 1 ? land : bed, [A, u, v]); put(dry === 1 ? bed : land, [u, B, D, v]);
      const L = Math.hypot(v[0] - u[0], v[1] - u[1]); if (L < 0.01) continue; let nx = (v[1] - u[1]) / L, nz = -(v[0] - u[0]) / L; if (((A[0] - u[0]) * nx + (A[1] - u[1]) * nz > 0) === (dry === 1)) { nx = -nx; nz = -nz; } edges.push([u[0], u[1], y(land, u[0], u[1]), v[0], v[1], y(land, v[0], v[1]), nx, nz]); } }
    for (const [ok, j, at, nx, nz] of [[r > 0, i - n, k => k, 0, -1], [r < n - 2, i + n, k => M * (M + 1) + k, 0, 1], [c > 0, i - 1, k => k * (M + 1), -1, 0], [c < n - 2, i + 1, k => k * (M + 1) + M, 1, 0]]) { if (!ok || split[j]) continue; for (let k = 0; k < M; k++) { let p = V[at(k)], o = V[at(k + 1)]; if (p[2] >= 0.5 && o[2] >= 0.5) continue; if (p[2] >= 0.5) p = across(p, o); else if (o[2] >= 0.5) o = across(o, p);
      const ya = y(land, p[0], p[1]), yb = y(land, o[0], o[1]), ha = y(heights, p[0], p[1]), hb = y(heights, o[0], o[1]); if (Math.max(Math.abs(ya - ha), Math.abs(yb - hb)) > 0.03) skirts.push([p[0], p[1], ya, o[0], o[1], yb, nx, nz, ha, hb]); } }
    const out = { faces, edges, skirts }; made.set(i, out); return out; };
  return surface.shoreCells = { cell, split };
}

/** The pieces of shoreline put end to end: { kind, points: [x, z, height of the land, bed, water], closed }, straightened where they only follow the half-metre squares of the map. */
function* shoreLines(surface, shore, kindOf) {
  const T = surface.terrain, ends = new Map(), all = [], key = (x, z) => Math.round(x * 50) + ',' + Math.round(z * 50); let made = 0;
  for (let i = 0; i < T.split.length; i++) { if (!T.split[i]) continue; if (++made % 60 === 0) yield 'quay'; const bed = Math.min(T.heights[i], T.heights[i + 1], T.heights[i + T.n], T.heights[i + T.n + 1]) - 0.6;
    for (const [ax, az, ya, bx, bz, yb, nx, nz] of shore.cell(i).edges) { const kind = kindOf((ax + bx) / 2, (az + bz) / 2, nx, nz), e = { a: [ax, az, ya, bed], b: [bx, bz, yb, bed], nx, nz, kind }; all.push(e); for (const p of [e.a, e.b]) { const k = key(p[0], p[1]); (ends.get(k) || ends.set(k, []).get(k)).push(e); } } }
  // (a scrap of one kind in the middle of another is of that kind too: the railing of a promenade does not break off for a metre)
  const SAME = new Set(['pier', 'quay', 'walk']), free = new Set(all); for (const first of all) { if (!SAME.has(first.kind) && first.kind !== 'revetted' || !free.delete(first)) continue; const run = [first], next = []; let L = Math.hypot(first.b[0] - first.a[0], first.b[1] - first.a[1]);
    for (const end of ['a', 'b']) { let p = first[end]; for (;;) { const e = (ends.get(key(p[0], p[1])) || []).find(e => free.has(e) && e.kind === first.kind); if (!e) { next.push((ends.get(key(p[0], p[1])) || []).find(e => e.kind !== first.kind)?.kind); break; } free.delete(e); run.push(e); L += Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); p = key(e.a[0], e.a[1]) === key(p[0], p[1]) ? e.b : e.a; } }
    if (L < 2.5 && SAME.has(next[0]) && next[0] === next[1]) for (const e of run) e.kind = next[0]; }
  const left = new Set(all), out = []; for (const first of all) { if (!left.delete(first)) continue; const line = [first.a, first.b], N = [first.nx * Math.hypot(first.b[0] - first.a[0], first.b[1] - first.a[1]), 0]; let side = 0; if (out.length % 20 === 0) yield 'quay line';
    side = (first.b[0] - first.a[0]) * first.nz - (first.b[1] - first.a[1]) * first.nx > 0 ? 1 : -1;
    for (const tail of [true, false]) for (;;) { const p = tail ? line.at(-1) : line[0], next = (ends.get(key(p[0], p[1])) || []).find(e => left.has(e) && e.kind === first.kind); if (!next) break; left.delete(next); const o = key(next.a[0], next.a[1]) === key(p[0], p[1]) ? next.b : next.a; if (tail) line.push(o); else line.unshift(o); }
    // (a corner stays a corner: only what lies within a third of a metre of a straight line is taken as straight)
    const keep = new Set([0, line.length - 1]), work = [[0, line.length - 1]]; while (work.length) { const [a, b] = work.pop(); if (b - a < 2) continue; const A = line[a], B = line[b], L = Math.hypot(B[0] - A[0], B[1] - A[1]); let far = 0, at = -1; for (let k = a + 1; k < b; k++) { const d = L > 0.01 ? Math.abs((line[k][0] - A[0]) * (B[1] - A[1]) - (line[k][1] - A[1]) * (B[0] - A[0])) / L : Math.hypot(line[k][0] - A[0], line[k][1] - A[1]); if (d > far) { far = d; at = k; } } if (far > 0.36) { keep.add(at); work.push([a, at], [at, b]); } }
    const kept = [...keep].sort((a, b) => a - b), points = []; for (let q = 0; q < kept.length; q++) { points.push(line[kept[q]]); if (q + 1 === kept.length) break; const [a, b] = [kept[q], kept[q + 1]], A = line[a], B = line[b]; for (let k = a + 5; k < b - 2; k += 5) { const t = ((line[k][0] - A[0]) * (B[0] - A[0]) + (line[k][1] - A[1]) * (B[1] - A[1])) / ((B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1); points.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, line[k][2], line[k][3]]); } }
    out.push({ kind: first.kind, points, side }); }
  return out;
}

const WALKED = new Set([C.FOOTPATH, C.PROMENADE, C.SIDEWALK, C.PLAZA]);
/** The built-up shoreline of a town, piece by piece, each with what is built along it. */
export function* quayLines(scene, surface) {
  const sea = (scene.water || []).some(w => w.kind === 'ocean'), keeps = (scene.pois || []).filter(q => q.class === 'castle'), at = (x, z) => surface.classAt(x, z);
  const kindOf = (x, z, nx, nz) => { const inland = at(x - nx * 0.8, z - nz * 0.8), beneath = d => surface.pierAt?.(x - nx * d, z - nz * d) || 0, pier = beneath(0.8) || surface.wet.at(x - nx * 0.8, z - nz * 0.8) && beneath(0.4) || 0;   // (a strip of pier less than a metre wide along a bank is the bank)
    if (inland === C.BUILDING) return 'house'; if (surface.deck.at(x, z) || surface.deck.at(x + nx, z + nz)) return pier ? 'pier under a deck' : 'under a deck'; if (pier) return pier === 2 ? 'stage' : 'pier';
    // (on squares and vacant ground buildShore in scatter.js puts its own revetment here)
    const far = at(x - nx * 2.8, z - nz * 2.8); if (!isRoad(inland) && inland !== C.WATER && !surface.deck.at(x - nx * 0.9, z - nz * 0.9) && (far === C.LOT || far === C.PLAZA || isRoad(far) && surface.heightAt(x - nx * 1.8, z - nz * 1.8) - surface.waterAt(x + nx * 0.8, z + nz * 0.8) > 0.85) && !keeps.some(k => Math.hypot(k.x - x, k.z - z) <= 450)) return 'revetted';
    const open = sea && [6, 13].every(d => { const u = x + nx * d, v = z + nz * d; return Math.abs(u) > surface.half || Math.abs(v) > surface.half || surface.wet.at(u, v); }); return open && [0.8, 2, 3.2].some(d => WALKED.has(at(x - nx * d, z - nz * d))) ? 'walk' : 'quay'; };
  return yield* shoreLines(surface, shoreCut(surface), kindOf);
}

const DRY = '#b9b4a7', DAMP = '#8f8a7a', WEED = '#56613f', DEEP = '#36402f', TIMBER = '#9a8566', IRON = '#34393c', STEEL = '#7b8387';
/** Walls, copings, piles, fenders, bollards and railings along every built-up shore. */
export function* buildQuays(scene, preset, surface) {
  const T = surface.terrain; if (!T.split?.some?.(v => v)) return null; const shore = shoreCut(surface), sea = (scene.water || []).some(w => w.kind === 'ocean');
  const at = (x, z) => surface.classAt(x, z), pos = [], nor = [], uv = [], col = [], tones = new Map(), tone = c => { let t = tones.get(c); if (!t) { const q = new THREE.Color(c); tones.set(c, t = [q.r, q.g, q.b]); } return t; };
  const put = (P, n, colors, U) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...P[k]); nor.push(...n); col.push(...tone(colors[k])); uv.push(...U[k]); } };
  const quad = (a, b, c, d, n, k, k2 = k) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2.4, h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / 2.4, s = (a[0] + a[2]) / 2.4; put([a, b, c, d], n, [k, k, k2, k2], [[s, a[1] / 2.4], [s + L, a[1] / 2.4], [s + L, a[1] / 2.4 + h], [s, a[1] / 2.4 + h]]); };
  // the colour of a wall by its height above the water: dry, then damp, then weed where the tide reaches, then dark
  const bands = (wl, dry = DRY, damp = DAMP) => [[-9, DEEP], [wl - 0.25, DEEP], [wl + 0.1, WEED], [wl + 0.42, WEED], [wl + 0.6, damp], [wl + 1.15, dry], [99, dry]];
  // (its normal leans upwards a little: what light a wall in the shade gets comes from the sky and off the water, and with a level normal it was nearly black)
  const wall = (ax, az, bx, bz, low, topA, topB, m, B) => { const n = m[1] ? m : [m[0] * 0.92, 0.39, m[2] * 0.92]; for (let k = 1; k < B.length; k++) { const y0 = Math.max(low, B[k - 1][0]), y1 = B[k][0]; const a1 = Math.min(topA, y1), b1 = Math.min(topB, y1); if (y0 >= Math.max(topA, topB)) break; if (y1 <= low) continue; const a0 = Math.min(y0, topA), b0 = Math.min(y0, topB); quad([ax, a0, az], [bx, b0, bz], [bx, b1, bz], [ax, a1, az], n, B[k - 1][1], B[k][1]); } };
  const post = (x, z, r, low, top, B, cap = null, sides = 7) => { for (let k = 0; k < sides; k++) { const a = k / sides * 2 * Math.PI, b = (k + 1) / sides * 2 * Math.PI, m = (a + b) / 2; wall(x + Math.cos(a) * r, z + Math.sin(a) * r, x + Math.cos(b) * r, z + Math.sin(b) * r, low, top, top, [Math.cos(m), 0, Math.sin(m)], B); if (cap) put([[x, top, z], [x + Math.cos(a) * r, top, z + Math.sin(a) * r], [x + Math.cos(b) * r, top, z + Math.sin(b) * r], [x, top, z]], [0, 1, 0], [cap, cap, cap, cap], [[0, 0], [0, 0], [0, 0], [0, 0]]); } };
  const flat = c => [[-999, c], [999, c]];
  let made = 0; for (let i = 0; i < T.split.length; i++) { if (!T.split[i]) continue; if (++made % 60 === 0) yield 'quay'; for (const [ax, az, ya, bx, bz, yb, nx, nz, ha, hb] of shore.cell(i).skirts) { const s = ya >= ha ? 1 : -1; quad([ax, Math.min(ya, ha), az], [bx, Math.min(yb, hb), bz], [bx, Math.max(yb, hb), bz], [ax, Math.max(ya, ha), az], [nx * s, 0, nz * s], DAMP, DRY); } }
  const lines = yield* quayLines(scene, surface); let count = 0;
  for (const { kind, points, side } of lines) { if (++count % 8 === 0) yield 'quay walls'; const under = kind.endsWith('under a deck'), pier = kind.startsWith('pier'), stage = kind === 'stage', out = under || kind === 'house' ? 0.02 : 0.16; let along = 0, posts = 0, bolts = 0, guards = 0, rails = 0;
    const seg = []; for (let k = 1; k < points.length; k++) { const [ax, az] = points[k - 1], [bx, bz] = points[k], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) { seg.push(null); continue; } seg.push([(bx - ax) / L, (bz - az) / L, -(bz - az) / L * side, (bx - ax) / L * side, L]); }
    // at a corner both walls run on to where they meet
    const corner = (k, o) => { const p = points[k], s = seg.slice(0, k).findLast(Boolean), t = seg.slice(k).find(Boolean), a = s || t, b = t || s; if (!a) return [p[0], p[1]]; const c = 1 + a[2] * b[2] + a[3] * b[3], f = c > 0.35 ? o / c : o * 0.7; return [p[0] + (a[2] + b[2]) * f, p[1] + (a[3] + b[3]) * f]; };
    for (let k = 1; k < points.length; k++) { const q = seg[k - 1]; if (!q) continue; const [ux, uz, nx, nz, L] = q, A = points[k - 1], B = points[k], ya = A[2], yb = B[2], low = Math.min(A[3], B[3]), mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, w = surface.waterAt(mx + nx, mz + nz), wl = Number.isNaN(w) ? Math.min(ya, yb) - 2 : w, n = [nx, 0, nz], tone1 = bands(wl), P = (e, o, y) => { const c = corner(e ? k : k - 1, o); return [c[0], y, c[1]]; };
      const face = (o, la, lb, ta, tb, B1) => { const a = corner(k - 1, o), b = corner(k, o); wall(a[0], a[1], b[0], b[1], Math.min(la, lb), ta, tb, n, B1); };
      if (pier || stage) { const thick = stage ? 0.3 : 0.5, board = stage ? TIMBER : DRY; quad(P(0, out, ya - thick), P(1, out, yb - thick), P(1, out, yb), P(0, out, ya), n, stage ? '#7d6b50' : DAMP, board); quad(P(0, out, ya - thick), P(1, out, yb - thick), P(1, -0.5, yb - thick), P(0, -0.5, ya - thick), [0, -1, 0], '#5a564b');
        face(-0.5, low, low, ya - thick, yb - thick, bands(wl, '#a8a394', '#878270')); }                 // (the deck stands out over the wall behind the piles, so that the piles throw their shadow on it)
      else face(out, low, low, ya, yb, tone1);
      // (where a run of one kind ends, a short piece across closes the wall against the next, which may stand further in or out)
      if (out > 0.02) for (const [end, e] of [[k === 1, 0], [k === points.length - 1, 1]]) if (end) { const a = P(e, -0.5, 0), b = P(e, out, 0), t = e ? yb : ya; wall(a[0], a[2], b[0], b[2], low, t, t, [ux * (e ? 1 : -1), 0, uz * (e ? 1 : -1)], pier || stage ? bands(wl, '#a8a394', '#878270') : tone1); }
      const mark = (every, had, first = every / 2) => { const l = []; for (let j = had; first + j * every < along + L; j++) if (first + j * every >= along) l.push(first + j * every - along); return l; }, spot = (d, o) => [A[0] + ux * d + nx * o, A[1] + uz * d + nz * o], high = d => ya + (yb - ya) * d / L;
      if (pier) for (const d of mark(2.6, posts, 0.5)) { posts++; const [x, z] = spot(d, -0.06); post(x, z, 0.19, low, high(d) - 0.4, bands(wl, TIMBER, '#7a6a50')); }
      if (stage) for (const d of mark(5, posts, 1)) { posts++; const [x, z] = spot(d, out + 0.13); post(x, z, 0.12, low, high(d) + 0.75, bands(wl, TIMBER, '#7a6a50'), DRY, 6); }
      if (!under && kind !== 'house' && kind !== 'revetted' && !stage) { const h = pier ? 0.16 : 0.12, c = pier ? '#c9b48f' : '#cfcabd';                  // the coping, or a kerb of timber on a pier
        quad(P(0, out + 0.08, ya + h), P(1, out + 0.08, yb + h), P(1, -0.4, yb + h), P(0, -0.4, ya + h), [0, 1, 0], c); quad(P(0, out + 0.08, ya - 0.2), P(1, out + 0.08, yb - 0.2), P(1, out + 0.08, yb + h), P(0, out + 0.08, ya + h), n, pier ? TIMBER : DRY, c); quad(P(0, out + 0.08, ya - 0.2), P(1, out + 0.08, yb - 0.2), P(1, out, yb - 0.2), P(0, out, ya - 0.2), [0, -1, 0], DAMP); quad(P(0, -0.4, ya - 0.06), P(1, -0.4, yb - 0.06), P(1, -0.4, yb + h), P(0, -0.4, ya + h), [-nx, 0, -nz], c);
        if (Math.min(ya, yb) - wl > 0.9) for (const d of mark(6.5, guards, 2)) { guards++; const [x, z] = spot(d, out + 0.16), t = high(d) - 0.15, B1 = bands(wl, '#8a7454', '#6d5c43'); for (const e of [-1, 1]) wall(x + ux * 0.14 * e, z + uz * 0.14 * e, x + ux * 0.14 * e + nx * 0.14, z + uz * 0.14 * e + nz * 0.14, low, t, t, [ux * e, 0, uz * e], B1); wall(x - ux * 0.14 + nx * 0.14, z - uz * 0.14 + nz * 0.14, x + ux * 0.14 + nx * 0.14, z + uz * 0.14 + nz * 0.14, low, t, t, n, B1); }
        const walked = kind === 'walk' || pier && sea && [0.9, 2.2].some(d => WALKED.has(at(mx - nx * d, mz - nz * d)));
        if (walked) { const bar = (y, t) => { const o = -0.16; quad(P(0, o + t, ya + h + y), P(1, o + t, yb + h + y), P(1, o - t, yb + h + y), P(0, o - t, ya + h + y), [0, 1, 0], STEEL); for (const e of [-1, 1]) quad(P(0, o + t * e, ya + h + y - 2 * t), P(1, o + t * e, yb + h + y - 2 * t), P(1, o + t * e, yb + h + y), P(0, o + t * e, ya + h + y), [nx * e, 0, nz * e], STEEL); }; bar(0.98, 0.03); bar(0.62, 0.015); bar(0.3, 0.015); for (const d of mark(2, rails, 0.1)) { rails++; const [x, z] = spot(d, -0.16); post(x, z, 0.032, high(d), high(d) + h + 0.97, flat(STEEL), null, 5); } surface.solids.as('quay_rail').segment(A[0] - nx * 0.16, A[1] - nz * 0.16, B[0] - nx * 0.16, B[1] - nz * 0.16, 0.05, 1.1, Math.min(ya, yb)); }
        else for (const d of mark(13, bolts, 4)) { bolts++; const [x, z] = spot(d, -0.72), y = high(d); if (at(x, z) === C.BUILDING) continue; post(x, z, 0.24, y - 0.05, y + 0.06, flat(IRON), IRON, 8); post(x, z, 0.13, y, y + 0.42, flat(IRON), null, 8); post(x, z, 0.19, y + 0.42, y + 0.52, flat(IRON), IRON, 8); surface.solids.as('bollard').circle(x, z, 0.22, 0.5, y); } }
      along += L; } }
  yield 'quays'; const g = new THREE.BufferGeometry(); for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: castConcreteTexture('#ecebe6'), vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })); mesh.receiveShadow = mesh.castShadow = true; const group = new THREE.Group(); group.name = 'Quays'; group.add(mesh); return group;
}
