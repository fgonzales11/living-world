// Where a flyover has no room to climb. The map says that one road passes over another and where its bridge begins; often that is so near the crossing that the way
// up would be as steep as a roof. Real roads begin to climb long before the bridge, and the road below dips. So, first (climbOut, while the town is planned) the flyover
// takes over as much of the road it runs into as it needs, as far as the next junction. Then (shareClimb, while the ground is made) the road beneath is let down into a
// cutting, and the junction where the way up begins is lifted a little. Only what is still missing after that is taken from the room between the two (elevated.js).
// Depends on neither the DOM nor three.js.
import { caps, connect, findRaised, landOf, metres, room, STEEP, WALK } from './elevated.js';
const SPREAD = { rail: 0.03, arterial: 0.045, street: 0.06, lane: 0.08, alley: 0.09 };   // how fast lift and dip fade along a road
const LIFT = 1.2, DIP = 1.8;                                               // metres at most

/** How high each point of the raised stretches has to be (p.least): over what passes beneath, and so much less from there on towards the ends. dip(p, dug): what the roads beneath go down. */
function* needs(order, profiles, byRoad, waterNear, dip = null) {
  for (const p of order) p.least = new Float32Array(p.xs.length).fill(-Infinity);
  const down = p => { const G = STEEP[p.road.kind] ?? 0.12, v = p.least; for (let k = 1; k < v.length; k++) v[k] = Math.max(v[k], v[k - 1] - G * (p.ss[k] - p.ss[k - 1])); for (let k = v.length - 2; k >= 0; k--) v[k] = Math.max(v[k], v[k + 1] - G * (p.ss[k + 1] - p.ss[k])); };
  for (const p of order) { yield 'climb needs'; const dug = new Map();
    for (const { k, q, j } of p.under) { const g = profiles[q], o = byRoad.get(q); if (!g && !o) continue; const J = g ? Math.min(g.xs.length - 1, j) : j, gap = room((g || o).road, p.road) - 0.35;
      let need = (g ? g.hs[J] : Math.max(o.least[j], o.on[0] ?? -Infinity, o.on[1] ?? -Infinity)) + gap; if (need === -Infinity) continue;
      const short = need - p.cap[k]; if (dip && g && short > 0.05 && !p.free.some(Boolean) && (!WALK.has(p.road.kind) || WALK.has(g.road.kind))) { const had = g.sunk?.get(J) || 0; let b = Math.min(DIP, (WALK.has(g.road.kind) ? DIP : DIP * 1.5) - had, short * (WALK.has(g.road.kind) ? 0.7 : g.road.kind === 'rail' ? 0.15 : 0.6)); const w = waterNear(g.xs[J], g.zs[J]); if (!Number.isNaN(w)) b = Math.min(b, Math.max(0, g.hs[J] - w - 0.8)); if (b > 0.05) { need -= b; if (!(dug.get(g)?.[1] >= b)) dug.set(g, [J, b]); } }
      p.least[k] = Math.max(p.least[k], need); }
    dip?.(p, dug); }
  for (let round = 0; round < 8; round++) { yield 'climb back'; for (const p of order) { down(p); for (const [k, q, kk] of p.joints) q.least[kk] = Math.max(q.least[kk], p.least[k]); } }
}

/** Lets a flyover begin further out: the road on the ground that it runs into, or the part of it that is needed, becomes part of the flyover (approach: true). Changes roads. */
export function* climbOut(roads, terrain, size) {
  const land = landOf(terrain, size);
  const smooth = (hs, R = 9) => hs.map((_, k) => { let sum = 0, n = 0; for (let j = Math.max(0, k - R); j <= Math.min(hs.length - 1, k + R); j++) { sum += hs[j]; n++; } return sum / n; });
  for (let round = 0; round < 5; round++) { const list = yield* findRaised({ roads, terrain, size }); if (!list.length) return;
    const byRoad = new Map(list.map(p => [p.i, p])), order = [...list].sort((a, b) => (a.road.layer || 0) - (b.road.layer || 0)), profiles = roads.map(r => { if (r.raised || r.points.length < 2) return null; const l = metres(r.points); return { road: r, ...l, hs: smooth(l.xs.map((x, k) => land(x, l.zs[k]))) }; });
    yield 'climb profiles'; yield* connect(order, profiles, (g, k) => g.hs[k], land, size / 2); yield* caps(order); yield* needs(order, profiles, byRoad);
    const cuts = new Map(); for (const p of order) for (const e of [0, 1]) { if (!p.at[e]) continue; const k = e ? p.xs.length - 1 : 0, up = p.least[k] - p.on[e], X = p.xs[k], Z = p.zs[k]; if (!(up > 0.12)) continue; yield 'climb out';
      const foot = WALK.has(p.road.kind), meets = profiles.filter(g => g && (foot || !WALK.has(g.road.kind)) && X > g.box[0] && Z > g.box[1] && X < g.box[2] && Z < g.box[3] && g.xs.some((x, j) => Math.hypot(x - X, g.zs[j] - Z) < 1)), start = g => (Math.hypot(g.xs[0] - X, g.zs[0] - Z) < 1 ? 1 : Math.hypot(g.xs.at(-1) - X, g.zs.at(-1) - Z) < 1 ? -1 : 0);
      // (on into the one road it becomes; into all of them only where a motorway or a railway divides. A crossroads stays on the ground)
      if (!meets.length || meets.some(g => !start(g) || foot && (!WALK.has(g.road.kind) || meets.length > 1)) || meets.length > 1 && meets.some(g => g.road.sidewalk || g.road.kind !== 'arterial' && g.road.kind !== 'rail')) continue;
      for (const g of meets) { const dir = start(g), n = g.xs.length, want = up / ((STEEP[g.road.kind] ?? 0.12) * 0.9) + 3; let far = 0;
        const others = profiles.filter(o => o && o !== g && !meets.includes(o) && o.box[0] < g.box[2] && o.box[2] > g.box[0] && o.box[1] < g.box[3] && o.box[3] > g.box[1]);
        // (a path that crosses a railway close to its viaduct goes under it as well, where there is room to walk)
        for (let s = 0; s < n; s++) { const j = dir > 0 ? s : n - 1 - s, x = g.xs[j], z = g.zs[j], along = Math.abs(g.ss[j] - g.ss[dir > 0 ? 0 : n - 1]), left = up - along * (STEEP[g.road.kind] ?? 0.12);
          if (along > 2.5 && others.some(o => { if (g.road.kind === 'rail' && left > 2.8 && WALK.has(o.road.kind)) return false; const r = WALK.has(o.road.kind) ? 0.8 : 1 + o.road.width * 0.25; for (let i = 0; i < o.xs.length; i++) { const dx = o.xs[i] - x, dz = o.zs[i] - z; if (dx * dx + dz * dz < r * r) { far = -Math.max(0, along - o.road.width / 2 - (o.road.sidewalk || 0) - 1); return true; } } return false; })) break;
          far = along; if (along >= want) break; }
        const reach = Math.abs(far); if (reach < 4) continue; const old = cuts.get(g); if (!old) cuts.set(g, [[dir, reach]]); else if (!old.some(c => c[0] === dir)) old.push([dir, reach]); else for (const c of old) if (c[0] === dir) c[1] = Math.max(c[1], reach); } }
    if (!cuts.size) return;
    for (const [g, list] of cuts) { const r = g.road, L = g.length, layer = Math.max(1, r.layer || 0), part = (a, b) => { const q = [cut(g, a)]; let s = 0; for (let i = 0; i < r.points.length; i++) { if (i) s += Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]); if (s > a + 0.3 && s < b - 0.3) q.push(r.points[i]); } q.push(cut(g, b)); return q; };
      let a = 0, b = L; for (const [dir, reach] of list) if (dir > 0) a = Math.max(a, reach); else b = Math.min(b, L - reach);
      if (b - a < 5) { Object.assign(r, { bridge: true, approach: true, layer }); continue; }
      const whole = r.points.slice(), from = part(0, a), to = part(b, L), rest = part(a, b); if (a > 0) roads.push({ ...r, points: from, bridge: true, approach: true, layer }); if (b < L) roads.push({ ...r, points: to, bridge: true, approach: true, layer }); r.points = rest; r.whole ||= whole; }
  }
}
function cut(g, s) { let k = 1; while (k < g.ss.length - 1 && g.ss[k] < s) k++; const t = (s - g.ss[k - 1]) / ((g.ss[k] - g.ss[k - 1]) || 1); return [g.xs[k - 1] + (g.xs[k] - g.xs[k - 1]) * t, g.zs[k - 1] + (g.zs[k] - g.zs[k - 1]) * t]; }

/** Spreads given heights ([road, point, metres]) along the roads on the ground and over their junctions. Returns road -> how much at each of its points. */
export function* spread(sources, shared, flat) {
  const f = new Map(), of = p => f.get(p) || f.set(p, new Float32Array(p.xs.length)).get(p), ties = new Map(); for (const list of shared) for (const [p] of list) (ties.get(p) || ties.set(p, []).get(p)).push(list);
  for (const [p, k, h] of sources) { const v = of(p); for (let j = 0; j < v.length; j++) if (Math.abs(p.ss[j] - p.ss[k]) <= flat) v[j] = Math.max(v[j], h); }
  let live = new Set(f.keys()); for (let round = 0; round < 14 && live.size; round++) { yield 'climb spread'; const next = new Set();
    for (const p of live) { const v = of(p), g = SPREAD[p.road.kind] ?? 0.12; for (let k = 1; k < v.length; k++) v[k] = Math.max(v[k], v[k - 1] - g * (p.ss[k] - p.ss[k - 1])); for (let k = v.length - 2; k >= 0; k--) v[k] = Math.max(v[k], v[k + 1] - g * (p.ss[k + 1] - p.ss[k]));
      for (const list of ties.get(p) || []) { let top = 0; for (const [q, k] of list) if (q === p) top = Math.max(top, v[k]); if (top > 0.03) for (const [q, k] of list) if (q !== p) { const w = of(q); if (w[k] < top - 0.02) { w[k] = top; next.add(q); } } } }
    live = next; }
  return f;
}

/** The same as land: as much as the road over its width, and less beside it, one metre in five. What lies next to the road (a path, the other carriageway, the plots) goes up and down with it. */
function* bank(along, { n, step, half }, out = new Float32Array(n * n)) {
  let count = 0; for (const [p, v] of along) { const core = p.road.width / 2 + (p.road.sidewalk || 0) + 2; for (let k = 0; k < v.length; k += 2) { if (v[k] < 0.03) continue; if (++count % 60 === 0) yield 'climb bank'; const R = core + v[k] / 0.2, x = p.xs[k], z = p.zs[k];
    for (let r = Math.max(0, Math.ceil((z - R + half) / step)); r <= Math.min(n - 1, Math.floor((z + R + half) / step)); r++) for (let c = Math.max(0, Math.ceil((x - R + half) / step)); c <= Math.min(n - 1, Math.floor((x + R + half) / step)); c++) { const h = v[k] - 0.2 * Math.max(0, Math.hypot(c * step - half - x, r * step - half - z) - core), i = r * n + c; if (h > out[i]) out[i] = h; } } }
  return out;
}

/**
 * Changes the heights of the roads on the ground (profiles[i].hs) where a flyover needs it. shared: the points at which they meet; waterNear(x, z): the level of water close by, or NaN;
 * grid: { n, step, half } of the ground. Returns by how much the ground itself goes up or down with them, or null where nothing is needed.
 */
export function* shareClimb(list, profiles, shared, waterNear, grid, land, inHouse) {
  if (!list.length || !profiles.some(Boolean)) return null;
  const byRoad = new Map(list.map(p => [p.i, p])), order = [...list].sort((a, b) => (a.road.layer || 0) - (b.road.layer || 0));
  yield* connect(order, profiles, (g, k) => g.hs[k], land, grid.half, inHouse); yield* caps(order);
  const lifts = [], dips = [];
  yield* needs(order, profiles, byRoad, waterNear, (p, dug) => { for (const [g, [J, b]] of dug) { (g.sunk ||= new Map()).set(J, (g.sunk.get(J) || 0) + b); dips.push([g, J, b, p.road.width / 2 + (p.road.sidewalk || 0) + 2]); } });
  for (const p of order) for (const e of [0, 1]) if (p.at[e] && !WALK.has(p.road.kind)) { const k = e ? p.xs.length - 1 : 0, up = Math.min(LIFT, p.least[k] - p.on[e]); if (up > 0.05) lifts.push([...p.at[e], up]); }
  if (!lifts.length && !dips.length) return null;
  const up = yield* bank(yield* spread(lifts, shared, 1.5), grid), low = new Float32Array(grid.n ** 2); for (const [g, J, b, wide] of dips) yield* bank(yield* spread([[g, J, b]], shared, wide), grid, low);
  for (let i = 0; i < up.length; i++) up[i] -= low[i];
  const { n, step, half } = grid; for (const p of profiles) if (p) { yield 'climb roads'; for (let k = 0; k < p.xs.length; k++) { const u = Math.max(0, Math.min(n - 1.001, (p.xs[k] + half) / step)), v = Math.max(0, Math.min(n - 1.001, (p.zs[k] + half) / step)), c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, i = r * n + c; p.hs[k] += (up[i] * (1 - a) + up[i + 1] * a) * (1 - b) + (up[i + n] * (1 - a) + up[i + n + 1] * a) * b; } }
  return up;
}
