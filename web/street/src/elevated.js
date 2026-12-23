// Roads and railways that pass over others. The map marks a stretch as a bridge and says on which level it lies; left on the ground, every flyover was
// painted across the street beneath it as a crossing, and the two were brought to one height between them, which made a hump of both.
// Here such a stretch gets a height of its own: from one end to the other in an even line, higher where something passes under it, no steeper than its
// class allows, and joined to whatever it runs into. surface.js makes a deck of it. Depends on neither the DOM nor three.js.
const DRIVE = new Set(['alley', 'lane', 'street', 'arterial']); export const WALK = new Set(['footpath', 'steps', 'promenade']);
const GRADE = { rail: 0.035, arterial: 0.065, street: 0.09, lane: 0.12, alley: 0.13, footpath: 0.13, promenade: 0.12, steps: 0.5 };      // how steep a way up is made where there is room,
export const STEEP = { rail: 0.045, arterial: 0.08, street: 0.115, lane: 0.15, alley: 0.16, footpath: 0.15, promenade: 0.15, steps: 0.55 };   // how steep it can be where there is not,
const STAIR = 0.5;                                                       // and a footbridge without room for a ramp has stairs (ground.js draws them wherever its deck climbs more than 15%)
const half = r => r.width / 2 + (r.sidewalk || 0), carries = r => r.points.length > 1 && (DRIVE.has(r.kind) || r.kind === 'rail');
/** The height of the land in the map's own elevations. */
export const landOf = (T, size) => (x, z) => { if (!T?.heights?.length) return 0; const m = T.count - 1, u = Math.max(0, Math.min(m, (x / size + 0.5) * m)), v = Math.max(0, Math.min(m, (z / size + 0.5) * m)), c = Math.min(m - 1, Math.floor(u)), r = Math.min(m - 1, Math.floor(v)), a = u - c, b = v - r, i = r * T.count + c, h = T.heights; return (h[i] * (1 - a) + h[i + 1] * a) * (1 - b) + (h[i + T.count] * (1 - a) + h[i + T.count + 1] * a) * b; };
/** Metres from the surface below to the surface of the deck: what passes under it, and the deck's own depth. */
export const room = (lower, upper) => (lower.kind === 'rail' && !lower.tram ? 5.6 : WALK.has(lower.kind) ? 2.9 : 4.6) + (half(upper) * 2 > 6 ? 0.9 : 0.4);

/** A line in steps of a metre: xs, zs, and how far along it (ss) each point lies. */
export function metres(points) {
  const xs = [], zs = [], ss = []; let s = 0;
  for (let k = 0; k + 1 < points.length; k++) { const [ax, az] = points[k], [bx, bz] = points[k + 1], len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(len)); for (let j = k ? 1 : 0; j <= m; j++) { const t = j / m; xs.push(ax + (bx - ax) * t); zs.push(az + (bz - az) * t); ss.push(s + len * t); } s += len; }
  return { xs, zs, ss, length: s };
}

// Footbridges. A small group of them over a road or a railway is one deck at one level, with its ways into the buildings beside it (surface.js). The others are raised like
// roads, each point as high as what is under it asks: those over other paths (an arch in a park), those that run off the square, those along a hillside, and a short one on its own.
function* onFoot(roads, lines, land, half) {
  const list = roads.map((r, i) => i).filter(i => roads[i].bridge && WALK.has(roads[i].kind) && lines.get(i)?.length >= 2), out = [], boxes = new Map(), box = i => { let b = boxes.get(i); if (!b) { const l = lines.get(i); boxes.set(i, b = [Math.min(...l.xs) - 2, Math.min(...l.zs) - 2, Math.max(...l.xs) + 2, Math.max(...l.zs) + 2]); } return b; };
  const apart = (a, b) => { const p = box(a), q = box(b); return p[0] > q[2] || q[0] > p[2] || p[1] > q[3] || q[1] > p[3]; }, meets = (a, b) => { if (apart(a, b)) return false; const l = lines.get(a), m = lines.get(b); return [0, l.xs.length - 1].some(k => m.xs.some((x, j) => Math.hypot(x - l.xs[k], m.zs[j] - l.zs[k]) < 1.8)); };
  const left = new Set(list), ways = roads.map((r, i) => i).filter(i => lines.has(i) && !roads[i].bridge && (r => ['lane', 'street', 'arterial'].includes(r.kind) || r.kind === 'rail' && !r.tram)(roads[i]));
  for (const i of list) { if (!left.delete(i)) continue; const group = [i]; for (let q = 0; q < group.length; q++) { yield 'levels on foot'; for (const j of left) if (meets(group[q], j) || meets(j, group[q])) { left.delete(j); group.push(j); } }
    let over = false, edge = false, low = Infinity, top = -Infinity, length = 0; for (const j of group) { yield 'levels on foot'; const l = lines.get(j); length += l.length; if (l.xs.some((x, k) => Math.max(Math.abs(x), Math.abs(l.zs[k])) >= half - 1)) edge = true; for (let k = 0; k < l.xs.length; k += 4) { const h = land(l.xs[k], l.zs[k]); low = Math.min(low, h); top = Math.max(top, h); }
      if (!over) over = ways.some(w => { if (apart(j, w)) return false; const m = lines.get(w), r = roads[w].kind === 'rail' ? 1.6 : roads[w].width / 2 - 0.5; return l.xs.some((x, k) => l.ss[k] > 3 && l.ss[k] < l.length - 3 && m.xs.some((u, n) => Math.hypot(u - x, m.zs[n] - l.zs[k]) < r)); }); }
    if (!over || edge || top - low > 3 || group.length === 1 && length < 26) out.push(...group); }
  return out;
}

/** Finds the stretches to be raised and marks them (road.raised). For each: its points, what passes under it where, and what it joins. */
export function* findRaised(scene) {
  const roads = scene.roads, lines = new Map(), bins = new Map(), B = 12, key = (x, z) => Math.floor(x / B) * 4096 + Math.floor(z / B); for (const r of roads) delete r.raised;
  if (!roads.some(r => r.bridge)) return [];
  let count = 0; for (let i = 0; i < roads.length; i++) { const r = roads[i]; if (r.points.length < 2) continue; if (++count % 60 === 0) yield 'levels lines'; const l = metres(r.points); lines.set(i, l); for (let k = 0; k < l.xs.length; k += 2) { const q = key(l.xs[k], l.zs[k]); (bins.get(q) || bins.set(q, []).get(q)).push([i, k]); } }
  const over = [...roads.map((r, i) => i).filter(i => roads[i].bridge && carries(roads[i])), ...yield* onFoot(roads, lines, landOf(scene.terrain, scene.size), scene.size / 2)]; if (!over.length) return [];
  const touch = (a, b) => { const pa = roads[a].points, pb = roads[b].points, near = (p, q) => Math.abs(p[0] - q[0]) < 0.9 && Math.abs(p[1] - q[1]) < 0.9; return { ends: [pb.some(q => near(pa[0], q)), pb.some(q => near(pa.at(-1), q))], other: [pa.some(q => near(pb[0], q)), pa.some(q => near(pb.at(-1), q))] }; };
  const found = new Map(), links = new Map();
  for (const i of over) { yield 'levels under'; const r = roads[i], l = lines.get(i), under = [], seen = new Map();
    for (let k = 0; k < l.xs.length; k++) { const x = l.xs[k], z = l.zs[k], best = new Map(); const cx = Math.floor(x / B), cz = Math.floor(z / B);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [q, j] of bins.get((cx + a) * 4096 + cz + b) || []) { if (q === i) continue; const o = roads[q]; if (o.bridge && (o.layer || 0) >= (r.layer || 0) || o.tram && r.tram) continue; const m = lines.get(q), d = Math.hypot(m.xs[j] - x, m.zs[j] - z); if (d > Math.max(1.6, half(r) + half(o) - 1.6)) continue; if (!best.has(q) || best.get(q)[1] > d) best.set(q, [j, d]); }
      for (const [q, [j]] of best) { let t = seen.get(q); if (!t) seen.set(q, t = touch(i, q)); const m = lines.get(q), wide = half(r) + half(roads[q]) + (WALK.has(r.kind) ? 3 : 14); if (WALK.has(r.kind) && WALK.has(roads[q].kind) && Math.min(l.ss[k], l.length - l.ss[k]) < 5) continue;
        // (where the two run into one another they are one road, not one above the other)
        if (t.ends[0] && l.ss[k] < wide || t.ends[1] && l.length - l.ss[k] < wide || t.other[0] && m.ss[j] < wide || t.other[1] && m.length - m.ss[j] < wide) continue; under.push({ k, q, j }); } }
    found.set(i, { i, under }); }
  // a flyover comes in many pieces: those joined to one that passes over something are part of it
  for (const i of over) for (const j of over) if (i < j) { const a = lines.get(i), b = lines.get(j); if (!a || !b) continue; const t = touch(i, j); if (t.ends[0] || t.ends[1] || t.other[0] || t.other[1]) { (links.get(i) || links.set(i, []).get(i)).push(j); (links.get(j) || links.set(j, []).get(j)).push(i); } }
  yield 'levels joined'; const list = over.filter(i => found.get(i).under.length), raised = new Set(list); for (let q = 0; q < list.length; q++) for (const j of links.get(list[q]) || []) if (!raised.has(j)) { raised.add(j); list.push(j); }
  for (const i of raised) roads[i].raised = true;
  return [...raised].map(i => ({ ...found.get(i), road: roads[i], ...lines.get(i) }));
}

/** What the ends of the raised stretches run into: the ground (p.on: a height and where on which road), one another (p.joints), or nothing (p.free: the edge of the square). */
export function* connect(list, profiles, height, land, half, inHouse = null) {
  const ground = (x, z, foot) => { let best = null, d = 1.2; for (const g of profiles) if (g) { if (!g.box) g.box = [Math.min(...g.xs) - 2, Math.min(...g.zs) - 2, Math.max(...g.xs) + 2, Math.max(...g.zs) + 2]; if (x < g.box[0] || z < g.box[1] || x > g.box[2] || z > g.box[3] || !foot && WALK.has(g.road.kind)) continue; for (let k = 0; k < g.xs.length; k++) { const e = Math.hypot(g.xs[k] - x, g.zs[k] - z); if (e < d) { d = e; best = [g, k]; } } } return best; };
  for (const p of list) { yield 'levels ends'; const n = p.xs.length; p.free = [false, false]; p.at = [null, null]; p.on = [null, null]; p.mates = [[], []]; p.joints = []; p.into = [null, null];
    for (const e of [0, 1]) { const k = e ? n - 1 : 0, x = p.xs[k], z = p.zs[k]; p.at[e] = ground(x, z, WALK.has(p.road.kind)); if (p.at[e]) p.on[e] = height(...p.at[e], x, z); for (const q of list) if (q !== p) for (const m of [0, 1]) { const kk = m ? q.xs.length - 1 : 0; if (Math.hypot(q.xs[kk] - x, q.zs[kk] - z) < 0.9) p.mates[e].push([q, kk]); }
      if (!p.mates[e].length && !p.at[e]) for (const q of list) if (q !== p) for (let kk = 0; kk < q.xs.length; kk++) if (Math.hypot(q.xs[kk] - x, q.zs[kk] - z) < 0.9) { p.mates[e].push([q, kk]); break; }
      p.free[e] = !p.at[e] && !p.mates[e].length && Math.max(Math.abs(x), Math.abs(z)) > half - 4; if (!p.free[e] && !p.mates[e].length && inHouse && p.road.kind !== 'rail') { const b = Math.max(0, Math.min(n - 1, e ? k - 2 : 2)), L = Math.hypot(x - p.xs[b], z - p.zs[b]) || 1, ux = (x - p.xs[b]) / L, uz = (z - p.zs[b]) / L, d = inHouse(x, z, ux, uz); if (d && (!p.at[e] || WALK.has(p.road.kind))) { p.into[e] = [x, z, ux, uz, d]; p.at[e] = p.on[e] = null; p.free[e] = true; } } if (!p.at[e] && !p.mates[e].length && !p.free[e]) { if (p.road.kind === 'rail' && p.under.some(u => Math.abs(p.ss[u.k] - p.ss[k]) < 90)) p.free[e] = true; else p.on[e] = land(x, z); } } }   // (a railway that stops in the air over streets goes on into a station the map does not draw; any other one that ends where nothing goes on comes down to the ground there, unless it goes into a building)
  // where decks run into one another, at an end or part of the way along
  const bound = new Set(); for (const p of list) for (const e of [0, 1]) for (const [q, kk] of p.mates[e]) { const k = e ? p.xs.length - 1 : 0, id = p.i < q.i ? `${p.i}/${k}/${q.i}/${kk}` : `${q.i}/${kk}/${p.i}/${k}`; if (bound.has(id)) continue; bound.add(id); p.joints.push([k, q, kk]); q.joints.push([kk, p, k]); }
}
/**
 * How high each point can be at all (p.cap), and how low (p.floor): no steeper than its class can be from where the ways up leave the ground. Where the ground at two ends
 * of a flyover lies further apart than that allows, that flyover is as steep as it takes.
 */
export function* caps(list) {
  for (const p of list) { p.tight = 1; }
  for (let tries = 0; tries < 9; tries++) {
    for (const p of list) if (!tries || p.redo) { p.cap = new Float32Array(p.xs.length).fill(Infinity); p.floor = new Float32Array(p.xs.length).fill(-Infinity); }
    for (let round = 0; round < 12; round++) { yield 'levels caps'; let moved = false; for (const p of list) { if (tries && !p.redo) continue; const { cap, floor, ss, joints } = p, n = cap.length, G = p.tight * (WALK.has(p.road.kind) ? STAIR : STEEP[p.road.kind] ?? 0.12); for (const e of [0, 1]) if (p.on[e] != null) { const k = e ? n - 1 : 0; cap[k] = Math.min(cap[k], p.on[e]); floor[k] = Math.max(floor[k], p.on[e]); } for (const [k, q, kk] of joints) { if (q.cap[kk] + 0.02 < cap[k]) { cap[k] = q.cap[kk] + 0.02; moved = true; } if (q.floor[kk] - 0.02 > floor[k]) { floor[k] = q.floor[kk] - 0.02; moved = true; } }
      for (let k = 1; k < n; k++) { const d = G * (ss[k] - ss[k - 1]); cap[k] = Math.min(cap[k], cap[k - 1] + d); floor[k] = Math.max(floor[k], floor[k - 1] - d); } for (let k = n - 2; k >= 0; k--) { const d = G * (ss[k + 1] - ss[k]); cap[k] = Math.min(cap[k], cap[k + 1] + d); floor[k] = Math.max(floor[k], floor[k + 1] - d); } } if (round > 1 && !moved) break; }
    const bad = list.filter(p => p.cap.some((v, k) => v < p.floor[k] - 0.05)); for (const p of list) p.redo = false; if (!bad.length) break; const grow = new Set(bad); for (const p of grow) for (const [, q] of p.joints) grow.add(q); for (const p of bad) p.tight *= 1.4; for (const p of grow) p.redo = true; }
}

/**
 * The heights of the raised stretches. profiles: the roads on the ground, solved already ({ xs, zs, hs } or null, by the road's number); wet(x, z): the level of the
 * water there, or NaN. Returns for each stretch hs, one height a metre, and join: whether each end runs on into another deck.
 */
export function* raise(list, profiles, land, wet, size, inHouse) {
  if (!list.length) return list; const byRoad = new Map(list.map(p => [p.i, p])), order = [...list].sort((a, b) => (a.road.layer || 0) - (b.road.layer || 0));
  yield* connect(order, profiles, (g, k, x, z) => land(x, z), land, size / 2, inHouse);
  for (const p of order) { yield 'levels ends'; const n = p.xs.length; p.grade = GRADE[p.road.kind] ?? 0.1;
    const end = e => { const k = e ? n - 1 : 0; return p.on[e] != null ? p.on[e] : land(p.xs[k], p.zs[k]); }, a = end(0), b = end(1); p.hs = p.ss.map(s => a + (b - a) * s / (p.length || 1)); p.need = new Float32Array(n).fill(-Infinity); for (const u of p.under) if (!byRoad.has(u.q)) { const g = profiles[u.q]; u.h = g ? land(g.xs[Math.min(g.xs.length - 1, u.j)], g.zs[Math.min(g.xs.length - 1, u.j)]) + room(g.road, p.road) : -Infinity; } }
  yield* caps(order);
  const clear = p => { p.need.fill(-Infinity); for (const { k, q, j, h } of p.under) { const o = byRoad.get(q); p.need[k] = Math.max(p.need[k], o ? o.hs[j] + room(o.road, p.road) : h); } for (let k = 0; k < p.xs.length; k += 2) { const w = wet(p.xs[k], p.zs[k]); if (!Number.isNaN(w)) p.need[k] = Math.max(p.need[k], w + 1.8); } for (const [k, q, kk] of p.joints) p.need[k] = Math.max(p.need[k], q.hs[kk]); };
  for (let round = 0; round < 12; round++) for (const p of order) { yield 'levels raise'; const { hs, ss, need, cap, grade: g } = p, n = hs.length; clear(p);
    // the straight line between its ends (an end keeps the height of what it runs into), lifted over what is beneath, and let down again no steeper than the class of road can be
    const at = e => { const k = e ? n - 1 : 0; return p.on[e] != null ? p.on[e] : Math.max(hs[k], need[k]); }, h0 = at(0), h1 = at(1); let up = hs.map((_, k) => Math.min(cap[k], Math.max(h0 + (h1 - h0) * ss[k] / (p.length || 1), need[k], p.floor[k])));
    for (let k = 1; k < n; k++) up[k] = Math.max(up[k], up[k - 1] - g * (ss[k] - ss[k - 1])); for (let k = n - 2; k >= 0; k--) up[k] = Math.max(up[k], up[k + 1] - g * (ss[k + 1] - ss[k]));
    // (one that leaves the square stays up: it comes down somewhere else)
    for (const e of [0, 1]) if (p.free[e]) { let last = -1; for (let k = 0; k < n; k++) { const q = e ? k : n - 1 - k; if (need[q] > -Infinity) last = q; } if (last >= 0) for (let q = last; q >= 0 && q < n; q += e ? 1 : -1) up[q] = Math.max(up[q], up[last]); }
    for (let k = 0; k < n; k++) { const w = Math.min(7, k, n - 1 - k); let t = 0; for (let j = k - w; j <= k + w; j++) t += up[j]; hs[k] = Math.max(Math.min(cap[k], t / (2 * w + 1)), Math.min(p.floor[k], cap[k])); } }
  // decks that meet take one height, whichever was worked out last
  for (let round = 0; round < 3; round++) for (const p of order) for (const [k, q, kk] of p.joints) { const by = p.hs[k] - q.hs[kk]; if (by <= 0.01) continue; const reach = Math.max(12, by / 0.05); for (let j = 0; j < q.hs.length; j++) { const d = Math.abs(q.ss[j] - q.ss[kk]); if (d < reach) { const t = 1 - d / reach; q.hs[j] = Math.min(Math.max(q.hs[j], q.cap[j]), q.hs[j] + by * t * t * (3 - 2 * t)); } } }
  for (const p of order) p.join = [0, 1].map(e => p.mates[e].length > 0);
  return list;
}
