// Roads and railways that pass over others. The map marks a stretch as a bridge and says on which level it lies; left on the ground, every flyover was
// painted across the street beneath it as a crossing, and the two were brought to one height between them, which made a hump of both.
// Here such a stretch gets a height of its own: from one end to the other in an even line, higher where something passes under it, no steeper than its
// class allows, and joined to whatever it runs into. surface.js makes a deck of it. Depends on neither the DOM nor three.js.
const DRIVE = new Set(['alley', 'lane', 'street', 'arterial']), WALK = new Set(['footpath', 'steps', 'promenade']);
const GRADE = { rail: 0.04, arterial: 0.075, street: 0.09, lane: 0.12, alley: 0.14 };
const half = r => r.width / 2 + (r.sidewalk || 0), carries = r => r.points.length > 1 && (DRIVE.has(r.kind) || r.kind === 'rail');
/** Metres from the surface below to the surface of the deck: what passes under it, and the deck's own depth. */
const room = (lower, upper) => (lower.kind === 'rail' && !lower.tram ? 5.6 : WALK.has(lower.kind) ? 2.9 : 4.6) + (half(upper) * 2 > 6 ? 0.9 : 0.4);

/** A line in steps of a metre: xs, zs, and how far along it (ss) each point lies. */
export function metres(points) {
  const xs = [], zs = [], ss = []; let s = 0;
  for (let k = 0; k + 1 < points.length; k++) { const [ax, az] = points[k], [bx, bz] = points[k + 1], len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(len)); for (let j = k ? 1 : 0; j <= m; j++) { const t = j / m; xs.push(ax + (bx - ax) * t); zs.push(az + (bz - az) * t); ss.push(s + len * t); } s += len; }
  return { xs, zs, ss, length: s };
}

/** Finds the stretches to be raised and marks them (road.raised). For each: its points, what passes under it where, and what it joins. */
export function* findRaised(scene) {
  const roads = scene.roads, lines = new Map(), bins = new Map(), B = 12, key = (x, z) => Math.floor(x / B) * 4096 + Math.floor(z / B); for (const r of roads) delete r.raised;
  const over = roads.map((r, i) => i).filter(i => roads[i].bridge && carries(roads[i])); if (!over.length) return [];
  let count = 0; for (let i = 0; i < roads.length; i++) { const r = roads[i]; if (r.points.length < 2) continue; if (++count % 60 === 0) yield 'levels lines'; const l = metres(r.points); lines.set(i, l); for (let k = 0; k < l.xs.length; k += 2) { const q = key(l.xs[k], l.zs[k]); (bins.get(q) || bins.set(q, []).get(q)).push([i, k]); } }
  const touch = (a, b) => { const pa = roads[a].points, pb = roads[b].points, near = (p, q) => Math.abs(p[0] - q[0]) < 0.9 && Math.abs(p[1] - q[1]) < 0.9; return { ends: [pb.some(q => near(pa[0], q)), pb.some(q => near(pa.at(-1), q))], other: [pa.some(q => near(pb[0], q)), pa.some(q => near(pb.at(-1), q))] }; };
  const found = new Map(), links = new Map();
  for (const i of over) { yield 'levels under'; const r = roads[i], l = lines.get(i), under = [], seen = new Map();
    for (let k = 0; k < l.xs.length; k++) { const x = l.xs[k], z = l.zs[k], best = new Map(); const cx = Math.floor(x / B), cz = Math.floor(z / B);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [q, j] of bins.get((cx + a) * 4096 + cz + b) || []) { if (q === i) continue; const o = roads[q]; if (o.bridge && (o.layer || 0) >= (r.layer || 0) || o.tram && r.tram) continue; const m = lines.get(q), d = Math.hypot(m.xs[j] - x, m.zs[j] - z); if (d > Math.max(1.6, half(r) + half(o) - 1.6)) continue; if (!best.has(q) || best.get(q)[1] > d) best.set(q, [j, d]); }
      for (const [q, [j]] of best) { let t = seen.get(q); if (!t) seen.set(q, t = touch(i, q)); const m = lines.get(q), wide = half(r) + half(roads[q]) + 14;
        // (where the two run into one another they are one road, not one above the other)
        if (t.ends[0] && l.ss[k] < wide || t.ends[1] && l.length - l.ss[k] < wide || t.other[0] && m.ss[j] < wide || t.other[1] && m.length - m.ss[j] < wide) continue; under.push({ k, q, j }); } }
    found.set(i, { i, under }); }
  // a flyover comes in many pieces: those joined to one that passes over something are part of it
  for (const i of over) for (const j of over) if (i < j) { const a = lines.get(i), b = lines.get(j); if (!a || !b) continue; const t = touch(i, j); if (t.ends[0] || t.ends[1] || t.other[0] || t.other[1]) { (links.get(i) || links.set(i, []).get(i)).push(j); (links.get(j) || links.set(j, []).get(j)).push(i); } }
  yield 'levels joined'; const list = over.filter(i => found.get(i).under.length), raised = new Set(list); for (let q = 0; q < list.length; q++) for (const j of links.get(list[q]) || []) if (!raised.has(j)) { raised.add(j); list.push(j); }
  for (const i of raised) roads[i].raised = true;
  return [...raised].map(i => ({ ...found.get(i), road: roads[i], ...lines.get(i) }));
}

/**
 * The heights of the raised stretches. profiles: the roads on the ground, solved already ({ xs, zs, hs } or null, by the road's number); wet(x, z): the level of the
 * water there, or NaN. Returns for each stretch hs, one height a metre, and join: whether each end runs on into another deck.
 */
export function* raise(list, profiles, land, wet, size) {
  if (!list.length) return list; const byRoad = new Map(list.map(p => [p.i, p])), edge = size / 2 - 2, order = [...list].sort((a, b) => (a.road.layer || 0) - (b.road.layer || 0));
  const groundAt = (x, z) => { let best = null, d = 1.2; for (const g of profiles) if (g) { if (!g.box) g.box = [Math.min(...g.xs) - 2, Math.min(...g.zs) - 2, Math.max(...g.xs) + 2, Math.max(...g.zs) + 2]; if (x < g.box[0] || z < g.box[1] || x > g.box[2] || z > g.box[3] || WALK.has(g.road.kind)) continue; for (let k = 0; k < g.xs.length; k++) { const e = Math.hypot(g.xs[k] - x, g.zs[k] - z); if (e < d) { d = e; best = land(x, z); } } } return best; };
  for (const p of order) { yield 'levels ends'; const n = p.xs.length; p.grade = GRADE[p.road.kind] ?? 0.1; p.free = [false, false]; p.on = [null, null]; p.mates = [[], []];
    for (const e of [0, 1]) { const k = e ? n - 1 : 0, x = p.xs[k], z = p.zs[k]; p.on[e] = groundAt(x, z); for (const q of list) if (q !== p) for (const m of [0, 1]) { const kk = m ? q.xs.length - 1 : 0; if (Math.hypot(q.xs[kk] - x, q.zs[kk] - z) < 0.9) p.mates[e].push([q, kk]); }
      if (!p.mates[e].length && p.on[e] == null) for (const q of list) if (q !== p) for (let kk = 0; kk < q.xs.length; kk++) if (Math.hypot(q.xs[kk] - x, q.zs[kk] - z) < 0.9) { p.mates[e].push([q, kk]); break; }
      p.free[e] = p.on[e] == null && !p.mates[e].length; }
    const end = e => { const k = e ? n - 1 : 0; return p.on[e] != null ? p.on[e] : land(p.xs[k], p.zs[k]); }, a = end(0), b = end(1); p.hs = p.ss.map(s => a + (b - a) * s / (p.length || 1)); p.need = new Float32Array(n).fill(-Infinity); for (const u of p.under) if (!byRoad.has(u.q)) { const g = profiles[u.q]; u.h = g ? land(g.xs[Math.min(g.xs.length - 1, u.j)], g.zs[Math.min(g.xs.length - 1, u.j)]) + room(g.road, p.road) : -Infinity; } }
  // where decks run into one another, at an end or part of the way along
  for (const p of order) p.joints = []; const bound = new Set(); for (const p of order) for (const e of [0, 1]) for (const [q, kk] of p.mates[e]) { const k = e ? p.xs.length - 1 : 0, id = p.i < q.i ? `${p.i}/${k}/${q.i}/${kk}` : `${q.i}/${kk}/${p.i}/${k}`; if (bound.has(id)) continue; bound.add(id); p.joints.push([k, q, kk]); q.joints.push([kk, p, k]); }
  // How high each point can be at all: no steeper than about twice the usual gradient from where the ways up leave the ground
  for (const p of order) p.cap = new Float32Array(p.xs.length).fill(Infinity);
  for (let round = 0; round < 12; round++) { yield 'levels caps'; for (const p of order) { const { cap, ss, joints, grade } = p, n = cap.length, G = grade * 1.7; for (const e of [0, 1]) if (p.on[e] != null) { const k = e ? n - 1 : 0; cap[k] = Math.min(cap[k], p.on[e]); } for (const [k, q, kk] of joints) cap[k] = Math.min(cap[k], q.cap[kk] + 0.02);
    for (let k = 1; k < n; k++) cap[k] = Math.min(cap[k], cap[k - 1] + G * (ss[k] - ss[k - 1])); for (let k = n - 2; k >= 0; k--) cap[k] = Math.min(cap[k], cap[k + 1] + G * (ss[k + 1] - ss[k])); } }
  const clear = p => { p.need.fill(-Infinity); for (const { k, q, j, h } of p.under) { const o = byRoad.get(q); p.need[k] = Math.max(p.need[k], o ? o.hs[j] + room(o.road, p.road) : h); } for (let k = 0; k < p.xs.length; k += 2) { const w = wet(p.xs[k], p.zs[k]); if (!Number.isNaN(w)) p.need[k] = Math.max(p.need[k], w + 1.8); } for (const [k, q, kk] of p.joints) p.need[k] = Math.max(p.need[k], q.hs[kk]); };
  for (let round = 0; round < 12; round++) for (const p of order) { yield 'levels raise'; const { hs, ss, need, cap, grade: g } = p, n = hs.length; clear(p);
    // the straight line between its ends (an end keeps the height of what it runs into), lifted over what is beneath, and let down again no steeper than the class of road can be
    const at = e => { const k = e ? n - 1 : 0; return p.on[e] != null ? p.on[e] : Math.max(hs[k], need[k]); }, h0 = at(0), h1 = at(1); let up = hs.map((_, k) => Math.min(cap[k], Math.max(h0 + (h1 - h0) * ss[k] / (p.length || 1), need[k])));
    for (let k = 1; k < n; k++) up[k] = Math.max(up[k], up[k - 1] - g * (ss[k] - ss[k - 1])); for (let k = n - 2; k >= 0; k--) up[k] = Math.max(up[k], up[k + 1] - g * (ss[k + 1] - ss[k]));
    // (one that leaves the square stays up: it comes down somewhere else)
    for (const e of [0, 1]) if (p.free[e]) { let last = -1; for (let k = 0; k < n; k++) { const q = e ? k : n - 1 - k; if (need[q] > -Infinity) last = q; } if (last >= 0) for (let q = last; q >= 0 && q < n; q += e ? 1 : -1) up[q] = Math.max(up[q], up[last]); }
    for (let k = 0; k < n; k++) { const w = Math.min(7, k, n - 1 - k); let t = 0; for (let j = k - w; j <= k + w; j++) t += up[j]; hs[k] = Math.min(cap[k], t / (2 * w + 1)); } }
  // decks that meet take one height, whichever was worked out last
  for (let round = 0; round < 3; round++) for (const p of order) for (const [k, q, kk] of p.joints) { const by = p.hs[k] - q.hs[kk]; if (by <= 0.01) continue; const reach = Math.max(12, by / 0.05); for (let j = 0; j < q.hs.length; j++) { const d = Math.abs(q.ss[j] - q.ss[kk]); if (d < reach) { const t = 1 - d / reach; q.hs[j] = Math.min(Math.max(q.hs[j], q.cap[j]), q.hs[j] + by * t * t * (3 - 2 * t)); } } }
  for (const p of order) p.join = [0, 1].map(e => p.mates[e].length > 0);
  return list;
}
