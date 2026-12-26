// The lie of the land past the edge of the square: how high it is there, and where there is water. Heights and shores come from the map (raw.terrain.afar, raw.outside), and
// are eased into the square's own over its first seventy metres. What is made up out there (houses, trees, the ground itself) asks here first: the made-up town used to be
// carried straight on from the edge at one height, across the bay and up in the air beside a hill. Depends on neither the DOM nor three.js; tools/check-heights.mjs reads it too.
import { Grid, distanceField, fillPolygon } from './geo.js';
import { SLOPE, SMALL, sandRise } from './strand.js';
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

/** How far the land round about rises and falls: 0 a plain, 1 hills (from the map's heights, raw.terrain.afar). */
export function reliefOf(terrain) {
  const A = terrain?.afar, H = A?.heights; if (!H || H.length !== A.count ** 2) return 0;
  const l = Array.from(H).sort((a, b) => a - b); return ease((l[Math.floor(l.length * 0.97)] - l[Math.floor(l.length * 0.03)] - 18) / 32);
}

/** How much of a town the land past the edge is, from the mapped buildings there (raw.around): (x, z) => 0 open country to 1 houses all round. Null where the map says nothing.
    Where the map was not read, or where its list of buildings was cut short, it is as the nearest land that is known. most: no building counts for more m² than this (one great barn is not a town). */
export function settledField(data, half, most = Infinity) {
  if (!Array.isArray(data?.list) || !Array.isArray(data.tiles) || !data.tiles.length) return null;
  const cell = 60, far = Math.max(half + cell, ...data.tiles.flat().map(Math.abs)), n = Math.ceil(2 * far / cell), roof = new Float32Array(n * n), read = new Float32Array(n * n), at = v => Math.max(0, Math.min(n - 1, Math.floor((v + far) / cell))), over = (a, b, k) => Math.max(0, Math.min(b, (k + 1) * cell - far) - Math.max(a, k * cell - far));
  let least = Infinity;
  for (const b of data.list) { let area = 0, cx = 0, cz = 0, m = 0; for (let i = 7, j = b.length - 2; i + 1 < b.length; j = i, i += 2) { area += (b[j] + b[i]) * (b[j + 1] - b[i + 1]); cx += b[i]; cz += b[i + 1]; m++; } if (m < 3) continue; cx /= m; cz /= m; area = Math.abs(area / 2);
    roof[at(cz) * n + at(cx)] += Math.min(most, area); least = Math.min(least, Math.sqrt(area) * Math.max(6, b[0]) / (Math.max(0, Math.max(Math.abs(cx), Math.abs(cz)) - half) + 70)); }
  // (the list holds 5200 buildings and no more, on a phone 1100, by size over distance (around.ts): where it is that long, past the distance at which a house of 100 m² would have been left out it cannot say that there are none)
  const sure = data.list.length < 1100 ? Infinity : half + 60 / least - 70;
  for (const [x0, z0, x1, z1] of data.tiles) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const x = Math.abs((c + 0.5) * cell - far), z = Math.abs((r + 0.5) * cell - far); if (Math.max(x, z) >= half && Math.max(x, z) <= Math.max(half + cell, sure)) read[r * n + c] += over(x0, x1, c) * over(z0, z1, r); }
  // the share of the ground under roofs, over the nine cells round about; those that lie within the square have none of these buildings and do not count
  let share = new Float32Array(n * n).fill(-1); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { let t = 0, f = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const u = c + i, v = r + j; if (u < 0 || v < 0 || u >= n || v >= n || !read[v * n + u]) continue; t += roof[v * n + u]; f += read[v * n + u]; } if (f > cell * cell / 2) share[r * n + c] = t / f; }
  if (!share.some(s => s >= 0)) return null;
  for (let left = n; left-- && share.includes(-1);) { const next = share.slice(); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (share[r * n + c] >= 0) continue; let t = 0, f = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const u = c + i, v = r + j; if (u >= 0 && v >= 0 && u < n && v < n && share[v * n + u] >= 0) { t += share[v * n + u]; f++; } } if (f) next[r * n + c] = t / f; } share = next; }
  return (x, z) => { const u = Math.max(0, Math.min(n - 1.001, (x + far) / cell - 0.5)), v = Math.max(0, Math.min(n - 1.001, (z + far) / cell - 0.5)), c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, o = r * n + c; return ease(((share[o] * (1 - a) + share[o + 1] * a) * (1 - b) + (share[o + n] * (1 - a) + share[o + n + 1] * a) * b - 0.025) / 0.1); };
}

/** How far out from the edge of a square of this width the rings of the land beyond lie, each farther than the last. told: how far out the map's picture of the water ends (0: there is none), where a ring has to lie. */
export function ringsBeyond(size, told = 0) {
  const rings = [0, 10, 22, 36, 52, 70, 90, 125, 160, 200, 250, 310, 380, 460, 550, 640, 700, Math.max(1000, size * 3.2), 1500, 2100, 2800].sort((a, b) => a - b); if (!(told > 0)) return rings;
  let n = 1; for (let i = 2; i < rings.length; i++) if (Math.abs(rings[i] - told) < Math.abs(rings[n] - told)) n = i; if (Math.abs(rings[n] - told) <= 10) rings[n] = told; return rings;   // (the nearest one is moved, and never the first: two in one place leave faces without a size, which have no light and came out black)
}
/** { base: height of the low ground, wet(x, z), level(x, z): of the water there, heightAt(x, z), nearWater(x, z, r), place(x, z, w, dp): footing for a building, or null in the water }. */
export function beyondField(scene, s) {
  const half = s.half, A = scene.terrain?.afar?.heights?.length === scene.terrain?.afar?.count ** 2 ? scene.terrain.afar : null, O = scene.outside?.rows?.length === scene.outside?.n ** 2 ? scene.outside : null;
  const inside = v => Math.max(-half + 1, Math.min(half - 1, v)), out = (x, z) => Math.max(Math.abs(x), Math.abs(z)) - half, rim = (x, z) => { const k = half / Math.max(half, Math.abs(x), Math.abs(z)); return [inside(x * k), inside(z * k)]; };
  const ocean = (scene.water || []).some(w => w.kind === 'ocean'), edge = [], N = Math.max(8, Math.ceil(2 * half / 6)); for (let k = 0; k < N; k++) { const t = -half + 2 * half * k / N; for (const [x, z] of [[t, -half], [half, t], [-t, half], [-half, -t]]) edge.push([inside(x), inside(z)]); }
  // (small: the water of a fountain or a dock, which says nothing about the sea)
  const little = new Grid(2 * half, 1); for (const w of scene.water || []) if (SMALL.has(w.kind)) fillPolygon(little, w.rings, 1);
  const pools = edge.filter(([x, z]) => s.wet.at(x, z)).map(([x, z]) => [x, z, s.waterAt(x, z), ocean && little.at(x, z) === 1]).filter(q => !Number.isNaN(q[2])), hs = edge.map(([x, z]) => s.heightAt(x, z)).sort((a, b) => a - b);
  let sea = NaN; if (ocean) { const l = [], T = s.terrain, open = new Grid(2 * half, 1); for (const w of scene.water) if (w.kind === 'ocean') fillPolygon(open, w.rings, 1); for (let i = 0; i < T.waterLevel.length; i += 7) if (!Number.isNaN(T.waterLevel[i]) && open.at(inside(i % T.n * T.step - half), inside(Math.floor(i / T.n) * T.step - half))) l.push(T.waterLevel[i]); l.sort((a, b) => a - b); if (l.length) sea = l[Math.floor(l.length * 0.1)]; }
  const base = pools.length && ocean ? Math.min(...pools.map(q => q[2])) - 0.1 : hs[Math.floor(hs.length * 0.15)];
  // The water that the sand was let down to counts at the edge as well, though none of it lies inside: with a pool in the town the sea before its beach stood as high as the pool. But not a lagoon's behind the beach, where the sea's own level is known.
  if (ocean && Number.isNaN(sea) && s.beachLevel) { const l = edge.filter(([x, z]) => s.beachAt(x, z)).map(([x, z]) => s.beachLevel(x, z)); if (l.length) sea = Math.min(...l); }
  if (s.beachLevel) for (const [x, z] of edge) if (s.beachAt(x, z) && !(Math.abs(s.beachLevel(x, z) - sea) >= 1.5)) pools.push([x, z, s.beachLevel(x, z)]);
  const mask = (x, z) => { const h = O.n * O.cell / 2, c = Math.max(0, Math.min(O.n - 1, Math.floor((x + h) / O.cell))), r = Math.max(0, Math.min(O.n - 1, Math.floor((z + h) / O.cell))); return O.rows.charCodeAt(r * O.n + c) === 49; };
  // Where the map says nothing (an older town file), only the sea carries on from the edge: a river or a moat must not run to the horizon as a wedge
  // (and past what the map tells, it is as the ground there is drawn, or houses were made up in the open sea off a square that holds no more of it than the mouth of a river)
  const wet = (x, z) => { const d = out(x, z); if (d <= 1) return s.wet.at(inside(x), inside(z)) === 1; if (O && (d < O.reach || ocean)) return mask(x, z); if (O) return broad(x, z, 140); const [u, v] = rim(x, z); return ocean && s.wet.at(u, v) === 1; };
  const far = (x, z) => { const m = A.count - 1, h = m * A.step / 2, u = Math.max(0, Math.min(m, (x + h) / A.step)), v = Math.max(0, Math.min(m, (z + h) / A.step)), c = Math.min(m - 1, Math.floor(u)), r = Math.min(m - 1, Math.floor(v)), a = u - c, b = v - r, i = r * A.count + c, H = A.heights; return (H[i] * (1 - a) + H[i + 1] * a) * (1 - b) + (H[i + A.count] * (1 - a) + H[i + A.count + 1] * a) * b; };
  const some = pools.some(q => q[3]), level = (x, z) => { let best = Infinity, y = sea; const open = some && broad(x, z, 40); for (const q of pools) { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < best && !(q[3] && (open || d > 14400))) { best = d; y = q[2]; } } if (!Number.isNaN(sea) && Math.abs(y - sea) < 1.5) y = sea; return Number.isNaN(y) ? (A ? far(x, z) - 0.3 : base) : y; };
  const nearWater = (x, z, r) => { if (wet(x, z)) return true; for (let a = 0; a < 8; a++) if (wet(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r)) return true; return false; };
  // Where a beach runs out over the edge of the square it runs on out there: the sand comes down to the water as it does inside (strand.js), or it broke off in a step again just past the edge
  const sands = s.beachAt ? edge.filter(([x, z]) => s.beachAt(x, z)) : [], shore = sands.length && O ? distanceField({ n: O.n, cell: O.cell, data: Uint8Array.from(O.rows, c => (c === '1' ? 1 : 0)) }, v => v === 1) : null;
  // The mapped roads out there keep their height, as they do inside: clear is 0 on one and rises to 1 beside it
  const lanes = []; for (const [w, p] of scene.fringe?.roads || []) if (w >= 4) for (let i = 1; i < p.length; i++) lanes.push([...p[i - 1], ...p[i], w / 2 + 1]);
  const clear = (x, z) => { let m = 1; for (const [a, b, c, d, w] of lanes) { const l = (c - a) ** 2 + (d - b) ** 2, t = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / l)) : 0, r = Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t) - w; if (r < 8) m = Math.min(m, ease(r / 8)); } return m; };
  const beach = (x, z) => { if (!shore) return 0; const [u, v] = rim(x, z); let near = Infinity; for (const q of sands) near = Math.min(near, (q[0] - u) ** 2 + (q[1] - v) ** 2); return (1 - ease((Math.sqrt(near) - 6) / 40)) * (1 - ease((out(x, z) - 60) / 300)); };
  /** The height of a beach there; plain: without the dune that may stand behind it, to tell what is a cliff. */
  const strand = (x, z, plain = false) => { const h = O.n / 2, u = Math.max(0, Math.min(O.n - 1.001, x / O.cell + h - 0.5)), v = Math.max(0, Math.min(O.n - 1.001, z / O.cell + h - 0.5)), c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, i = r * O.n + c; const off = Math.max(0, (shore[i] * (1 - a) + shore[i + 1] * a) * (1 - b) + (shore[i + O.n] * (1 - a) + shore[i + O.n + 1] * a) * b - O.cell / 2); return level(x, z) + 0.12 + (plain ? SLOPE[0] * off : sandRise(off)); };
  const heightAt = (x, z) => { const d = out(x, z); if (d <= 0) return s.heightAt(x, z); const [u, v] = rim(x, z); if (d > 1 && wet(x, z)) return level(x, z);
    // c: how far the sand at the edge was let down, H: the land as it would run on from there without that. The lowering goes on outwards where there is neither a road nor a cliff (g; at the edge itself everywhere, or the two would not meet).
    const h0 = s.wet.at(u, v) ? s.waterAt(u, v) + 0.6 : s.heightAt(u, v), c = shore && !s.wet.at(u, v) && s.beachAt(u, v) ? Math.max(0, s.beachWas(u, v) - h0) : 0, on = 1 - ease(d / (A ? 70 : 220)), H = A ? far(x, z) + (h0 + c - far(u, v)) * on : base + (h0 + c - base) * on;
    let k = beach(x, z), low = H; if (k > 0 || c > 0) { const g = 1 - (1 - clear(x, z) * (1 - ease((H - strand(x, z, true) - 4) / 4))) * ease(d / 12), h = H - c * on * g; k *= g; low = h - Math.max(0, h - Math.max(strand(x, z), h0 - SLOPE[1] * d)) * k; }
    return nearWater(x, z, 14) ? Math.max(low, level(x, z) + 0.5 - 0.38 * k) : low; };
  /** Water in the main, over about r metres round: for a ground drawn in pieces that size, which cannot show a pier or a brook.
   *  (past what the map tells, it goes by the last piece that it does tell; on a phone, where that is not far, by a smaller one, or the beach was part of it and land lay behind the sea) */
  const broad = (x, z, r) => { if (O) r = Math.min(r, O.reach * 0.21); const far = O ? Math.min(1, (half + O.reach - r) / Math.max(Math.abs(x), Math.abs(z))) : 1; x *= far; z *= far; let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (wet(x + a * r * 0.8, z + b * r * 0.8)) n++; return n > 4; };
  /** y: its floor, at the lowest ground it stands on; up: how much higher the ground is at its highest corner. */
  const place = (x, z, w, dp, mapped) => { if (!mapped && nearWater(x, z, Math.max(w, dp) / 2 + 6)) return null; if (wet(x, z)) return { y: level(x, z) + 0.4, up: 0.5 }; const r = Math.min(w, dp) * 0.45, l = [heightAt(x, z), heightAt(x - r, z - r), heightAt(x + r, z - r), heightAt(x - r, z + r), heightAt(x + r, z + r)], y = Math.min(...l); return { y, up: Math.min(6, Math.max(...l) - y) }; };
  /** How far a made-up line can go on from (x, z): over a river, but not out to sea. */
  const dryRun = (x, z, dx, dz, reach, span = 160) => { let from = -1; for (let t = 4; t <= reach; t += 8) { if (!wet(x + dx * t, z + dz * t)) { from = -1; continue; } if (from < 0) from = t - 4; if (t - from >= span) return from; } return from < 0 ? reach : from; };
  return { base, wet, broad, level, heightAt, nearWater, place, dryRun, reach: O?.reach || 0 };
}
