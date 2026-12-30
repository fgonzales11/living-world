// Who else is out: a few cars that drive the town's lanes and a few people who walk its pavements. Arithmetic only (no three.js, no DOM), so that it can be
// tested without a picture; street-life.js draws them. Cars keep to the lanes of road-graph.js, stop for red lights, level crossings, trams, each other and
// whoever is being played, and take a junction one at a time. People come out of a door, go somewhere by pavements and paths (wayfinding.js), and go in at another,
// each on an errand of their own (manners.js): at their own pace, some together, now and then stopping at what the street offers, stepping aside and overtaking;
// what frightens them makes them look, stand back, or run. Both exist only near the one who plays, and whoever is far off is only moved along.
// Everywhere: x runs east, z south, a heading h goes (sin h, cos h), and the left of a way (dx, dz) is (dz, -dx).
import { KINDS, kindFor } from './vehicle-kinds.js';
import { errandOf, stopFor, lasting, nearDanger, fromDanger, KEEP_OFF, STARE, makeNeeds, makeNerves, makeBarks, glancesBack, tripOf } from './manners.js';
import { makePaths, rounded } from './wayfinding.js';
export const TRAFFIC = { cars: 9, people: 12, carsNear: 38, carsFar: 150, carsGone: 185, peopleNear: 16, peopleFar: 75, peopleGone: 100, /* (up to where people think about what they do) */ peopleFull: 45 };
/** What a small device is given. */
export const TRAFFIC_LITE = { ...TRAFFIC, cars: 3, people: 4, carsFar: 90, carsGone: 115, peopleFar: 45, peopleGone: 60, peopleFull: 28 };

const PASS = 1.0;                                                             // two cars that come towards each other pass if their lines are further apart than this, metres
const hyp = Math.hypot, frac = v => v - Math.floor(v), turnBy = (a, b) => { const d = b - a; return Math.atan2(Math.sin(d), Math.cos(d)); };
const headingOf = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);

/** A line one can ask for the place at a distance along it. */
export function track(points) {
  const pts = points.filter((p, i) => !i || hyp(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-3), s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, s, length: s[s.length - 1] };
}
export function placeOn(t, d) {
  const { pts, s } = t; if (pts.length < 2) return pts[0]; let i = 1; while (i < pts.length - 1 && s[i] < d) i++;
  const k = (d - s[i - 1]) / (s[i] - s[i - 1]); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];   // (past either end it runs straight on)
}
/** The distance along a line of the place on it nearest to (x, z), and how far off that is. */
export function nearestOn(t, x, z) {
  let off = Infinity, at = 0; for (let i = 1; i < t.pts.length; i++) { const [ax, az] = t.pts[i - 1], dx = t.pts[i][0] - ax, dz = t.pts[i][1] - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), d = hyp(ax + dx * k - x, az + dz * k - z); if (d < off) { off = d; at = t.s[i - 1] + (t.s[i] - t.s[i - 1]) * k; } }
  return { at, off };
}
/** The same line, moved to the left of the way it runs (to the right when off is negative), with its corners mitred. */
export function beside(pts, off) {
  return pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n0 = unit(i ? a : p, i ? p : b), n1 = unit(i < pts.length - 1 ? p : a, i < pts.length - 1 ? b : p);
    let x = n0[1] + n1[1], z = -n0[0] - n1[0]; const l2 = x * x + z * z; if (l2 < 0.5) return [p[0] + n1[1] * off, p[1] - n1[0] * off]; x *= 2 / l2; z *= 2 / l2; return [p[0] + x * off, p[1] + z * off]; });
}
const unit = (a, b) => { const l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
/** Where the lines through a (along u) and b (along v) cross, if that is near both. */
function cross(a, u, b, v) { const den = u[0] * v[1] - u[1] * v[0]; if (Math.abs(den) < 0.2) return null; const k = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / den, m = ((b[0] - a[0]) * u[1] - (b[1] - a[1]) * u[0]) / den; return Math.abs(k) < 22 && Math.abs(m) < 22 ? [a[0] + u[0] * k, a[1] + u[1] * k] : null; }
/** Where the ways out of a (along u) and into b (along v) meet, if that is ahead of the one and behind the other. */
function meet(a, u, b, v) { const den = u[0] * v[1] - u[1] * v[0]; if (Math.abs(den) < 0.12) return null; const k = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / den, m = ((b[0] - a[0]) * u[1] - (b[1] - a[1]) * u[0]) / den; return k > -0.5 && m < 0.5 && k < 40 && m > -40 ? [a[0] + u[0] * k, a[1] + u[1] * k] : null; }

/**
 * The lanes a car may use, with the ways from one into the next. Left out: alleys and lanes too narrow for two cars to pass, lanes a tramway runs in, and
 * lanes from which there is no way on (a car would have to vanish there). side: 'left' or 'right', the side traffic keeps to. rail(x, z): whether there is a track.
 */
export function carRoutes(graph, { side = 'left', rail = () => false } = {}) {
  const road = new Map(graph.roads.map(r => [r.id, r])), lanes = new Map(), hand = side === 'right' ? -1 : 1;
  for (const l of graph.lanes) {
    const r = road.get(l.road); if (r.kind === 'alley' || l.center.length < 2 || l.length < 3 || (r.shared && r.width < 4.8)) continue;
    const t = track(r.shared && !r.oneway ? beside(l.center, hand * r.width / 4) : l.center); if (t.length < 3) continue;
    let railed = 0, n = 0; for (let d = 0; d <= t.length; d += 3, n++) { const p = placeOn(t, d), q = placeOn(t, d + 0.1), u = unit(p, q); if ([0, 0.9, -0.9].some(o => rail(p[0] + u[1] * o, p[1] - u[0] * o))) railed++; }
    if (railed > Math.max(2, n * 0.2)) continue;                         // (crossing a line is one thing, driving along it another)
    lanes.set(l.id, { id: l.id, road: r.id, source: r.source, track: t, room: r.oneway ? Infinity : r.shared ? r.width / 2 : r.laneWidth || r.width / 2,   /* (room: how far the line of what comes the other way is from this one) */ speed: Math.min(12.5, (r.speed || 11) * 0.85), limit: (r.speed || 11) * 0.95, to: l.to, from: l.from, next: [], leaves: false, stop: false, turn: false });
  }
  for (const j of graph.junctions) {
    for (const l of lanes.values()) if (l.to === j.id) { l.leaves = j.control === 'gate'; l.stop = j.stopRoads.includes(l.road); }
    for (const c of j.connections) { const a = lanes.get(c.from), b = lanes.get(c.to); if (!a || !b || c.turn === 'uturn' || a.road === b.road) continue;
      const p = a.track.pts.at(-1), q = b.track.pts[0], u = unit(a.track.pts.at(-2), p), v = unit(q, b.track.pts[1]), mid = meet(p, u, q, v) || [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], path = [];
      for (let k = 0; k <= 8; k++) { const t = k / 8, w = 1 - t; path.push([w * w * p[0] + 2 * w * t * mid[0] + t * t * q[0], w * w * p[1] + 2 * w * t * mid[1] + t * t * q[1]]); }
      const t = track(path); if (t.length > 0.5) a.next.push({ lane: b, junction: j.id, track: t, speed: 9, turn: true, bend: c.turn }); }
  }
  for (let again = true; again;) { again = false; for (const l of lanes.values()) { l.next = l.next.filter(c => lanes.has(c.lane.id)); if (!l.leaves && !l.next.length) { lanes.delete(l.id); again = true; } } }
  return [...lanes.values()];
}

/** The pavements people walk on: each side of each road, in the direction that keeps the road on one's right, and the footpaths. used: roads cars drive on. */
export function walkRoutes(graph, roads, used = new Set()) {
  const drive = new Set(['arterial', 'street', 'lane', 'alley', 'rail']), ways = [], at = new Map();
  for (const r of graph.roads) for (const way of [1, -1]) { const pts = way > 0 ? r.center : r.center.slice().reverse(), walk = r.sidewalkLeft || 0;
    if (r.kind === 'alley' || r.length < 6 || !walk && (r.oneway && r.kind === 'arterial' || roads[r.source]?.raised)) continue;   /* (nobody walks along a motorway or its ramps) */ const off = walk ? r.width / 2 + walk * 0.55 : used.has(r.id) ? r.width / 2 + 0.7 : Math.max(0.6, r.width / 2 - 0.6), w = { pts: beside(pts, off), from: way > 0 ? r.from : r.to, to: way > 0 ? r.to : r.from, road: r.id, source: r.source, wide: Math.min(0.5, walk * 0.18) }; ways.push(w); (at.get(w.from) || at.set(w.from, []).get(w.from)).push(w); }
  // at a corner: the next way round the same block, which is the one furthest to the left
  for (const w of ways) { const u = unit(w.pts.at(-2), w.pts.at(-1)); let best = null, least = 9; for (const o of at.get(w.to) || []) { if (o.road === w.road) continue; const v = unit(o.pts[0], o.pts[1]), d = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); if (d < least) { least = d; best = o; } } w.next = best; }
  // the pavements of the two roads meet at the corner of the block, not in the middle of the junction where the roads do
  for (const w of ways) if (w.next) { const a = w.pts.at(-1), b = w.next.pts[0], m = cross(a, unit(w.pts.at(-2), a), b, unit(b, w.next.pts[1])) || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; w.end = w.next.start = m; }
  for (const w of ways) { const t = track(w.pts), s0 = w.start ? nearestOn(t, ...w.start).at : (at.get(w.from) || []).length > 1 ? Math.min(9, t.length * 0.3) : 0, s1 = w.end ? nearestOn(t, ...w.end).at : t.length; w.pts = s1 - s0 < 2 ? [] : [w.start || placeOn(t, s0), ...t.pts.filter((_, i) => t.s[i] > s0 + 0.3 && t.s[i] < s1 - 0.3), w.end || placeOn(t, s1)]; }
  for (const w of ways) if (w.next && w.next.pts.length < 2) w.next = null;
  for (const [source, r] of roads.entries()) if (!drive.has(r.kind) && !r.steps && r.points.length > 1) { const a = { pts: r.points, source, wide: 0.35 }, b = { pts: r.points.slice().reverse(), source, wide: 0.35 }; a.next = b.next = null; a.back = b; b.back = a; ways.push(a, b); }
  return ways.filter(w => { if (w.pts.length < 2) return false; w.length = track(w.pts).length; return w.length > 6; });
}

/**
 * The simulation. enter(town, shift) puts it into a town: { graph, roads, side, half, ground(x, z, y), walkable(x, z, y), rail(x, z), signals(), crossings(), movers }.
 * step(dt, me, eye): me = { x, z, y, heading, v, half, long } is the one who plays (half its width and length; aloft: it flies over the street, ground: the height of what lies below it), eye = { x, z, sees(x, z, y) }.
 */
export function makeTraffic(limits = TRAFFIC, random = Math.random) {
  const cars = [], people = []; let town = null, lanes = [], walks = [], clock = 0, search = 0, lamps = new Map(), lampAt = -1, share = 1, serial = 0, held = new Map(), paths = null, doors = [], windows = null, scares = [], starved = 0; const barks = makeBarks(random);
  const pick = list => list[Math.floor(random() * list.length)], STEP = 15; let load = null, usual = Infinity, luck = 0.5;
  /** What is typical here at this hour (town.flow: town-flow.js), laid on the lanes: how busy each is, how fast one goes there, and spots every few metres at which someone new may start. */
  function laden() {
    load = null; const f = town.flow; if (!f) return; load = [];
    for (const l of lanes) { l.load = f.load(l); l.pace = f.pace(l); l.speed = Math.min(f.top(l), l.limit) * l.pace; const n = Math.max(1, Math.round(l.track.length / STEP)); for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * l.track.length, [x, z] = placeOn(l.track, s); load.push({ l, s, x, z, wide: l.track.length / n, much: l.load * l.track.length / n }); } }
  }
  /** The spots within reach of the one who plays, and how many vehicles are usually on the lanes there: not one number but a little more or fewer from one half minute to the next, as chance has it. */
  function about(me) { let sum = 0; const spots = []; for (const q of load) { const d = hyp(q.x - me.x, q.z - me.z); if (d < limits.carsFar && Math.max(Math.abs(q.x), Math.abs(q.z)) < town.half - 6) { sum += q.much; spots.push(q); } } if (random() < 0.012) luck = random(); usual = sum + (luck - 0.5) * Math.min(4, 1.6 * Math.sqrt(sum) + 0.999); return { spots, sum }; }
  /** One of them, the busier the sooner. */
  const draw = ({ spots, sum }) => { let k = random() * sum; for (const q of spots) if ((k -= q.much) < 0) return q; return spots.at(-1); };
  /** The height at which a lane or a way begins, for whoever starts on it: that of its own road where others pass over or under it. */
  const level = (way, x, z) => (way?.source != null && town.level ? town.level(way.source, x, z) : null);

  // ------------------------------------------------------------------ cars
  const ahead = c => c.legs.reduce((s, l) => s + l.track.length, 0) - c.s;
  /** The place at a distance d from the middle of the car along its way, before it (d > 0) or behind. */
  function along(c, d) { let s = c.s + d; if (s < 0 && c.last) { const l = c.last.track; if (s + l.length >= 0) return placeOn(l, s + l.length); } let i = 0; while (i < c.legs.length - 1 && s > c.legs[i].track.length) s -= c.legs[i++].track.length; return placeOn(c.legs[i].track, s); }
  /** Which way someone takes at a junction: any, or, where it is known how busy the roads are, rather straight on and rather the busy one, so that through traffic stays on the big roads. */
  function onward(list) { if (!load || list.length < 2) return pick(list); const w = list.map(n => (n.lane.load + 1e-5) ** 0.7 * (n.bend === 'straight' ? 2.2 : 1)); let k = random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) if ((k -= w[i]) < 0) return list[i]; return list[0]; }
  function extend(c) { while (ahead(c) < 70) { const l = c.legs.at(-1); if (l.turn) { c.legs.push(l.lane); continue; } if (!l.next.length) break; const wide = l.next.filter(n => fits(c, n.lane)); c.legs.push(onward(wide.length ? wide : l.next)); } }   // (a wide one keeps to roads where two of its kind pass, where it has the choice)
  /** The height of the road there: that of the lane's own road, so that a flyover beside or above it is not climbed by mistake; on the way over a junction, whatever is underfoot. */
  function under(c, d, p, y) { let s = c.s + d, i = 0; if (s < 0) return town.ground(p[0], p[1], y); while (i < c.legs.length - 1 && s > c.legs[i].track.length) s -= c.legs[i++].track.length; return level(c.legs[i], p[0], p[1]) ?? town.ground(p[0], p[1], y); }
  function stand(c, snap) { const f = along(c, c.axle), b = along(c, -c.axle), y = c.y ?? level(c.legs[0], (f[0] + b[0]) / 2, (f[1] + b[1]) / 2); c.x = (f[0] + b[0]) / 2; c.z = (f[1] + b[1]) / 2; c.heading = headingOf(b, f);
    const yf = under(c, c.axle, f, y), yb = under(c, -c.axle, b, y), to = (yf + yb) / 2, tilt = -Math.atan2(yf - yb, 2 * c.axle), k = snap ? 1 : 0.35; c.y = c.y == null ? to : y + (to - y) * k; c.pitch = c.pitch == null ? tilt : c.pitch + (tilt - c.pitch) * k; }
  const fits = (c, lane) => !(lane.room < 2 * c.half + 0.3);
  function newCar(lane, s) { const some = () => (town.flow ? town.flow.kind(random(), lane) : kindFor(random())); let kind = some(); for (let again = 0; again < 6 && !fits(KINDS[kind], lane); again++) kind = some(); const k = KINDS[kind], c = { id: ++serial, kind, tint: random(), paint: town.flow?.paint(kind) ?? null, long: k.long, half: k.half, axle: k.axle, legs: [lane], last: null, s, v: lane.speed * 0.7, y: null, pitch: null, waited: 0, stopped: false, keen: 0.85 + random() * 0.25 }; extend(c); stand(c, true); return c; }
  const release = c => { for (const [j, who] of held) if (who.has(c)) { who.delete(c); if (!who.size) held.delete(j); } };
  function lampFor(lane) {                                                 // 'green', 'yellow', 'red', or null where there is no signal
    if (clock - lampAt > 0.2 || lampAt < 0) { lampAt = clock; lamps = new Map(); town.lampStates = town.signals?.() || []; }
    if (lamps.has(lane)) return lamps.get(lane);
    if (lane.lamp === undefined) { const e = lane.track.pts.at(-1), u = unit(lane.track.pts.at(-2), e); lane.lamp = null; let near = 16;
      town.lampStates.forEach((s, i) => { const d = hyp(s.x - e[0], s.z - e[1]); if (d > near || (s.x - e[0]) * u[0] + (s.z - e[1]) * u[1] < -1) return; let best = 0.75, k = -1; s.approaches.forEach((a, n) => { const same = -(a.from[0] * u[0] + a.from[1] * u[1]); if (same > best) { best = same; k = n; } }); if (k >= 0) { near = d; lane.lamp = [i, k]; } }); }
    const state = lane.lamp ? town.lampStates[lane.lamp[0]]?.approaches[lane.lamp[1]]?.car ?? null : null; lamps.set(lane, state); return state;
  }
  const BRAKE = 3.2, AHEAD = 3.2, PASS = 0.62;                             // (AHEAD: how far before them people look for someone in their way; PASS: the room two take side by side)
  /** How far a car may still go before it must stand. */
  function room(c, me) {
    const reach = c.v * c.v / (2 * BRAKE) + 9; let free = Infinity; c.why = null; const until = (d, why) => { if (d < free) { free = d; c.why = why; } };
    // the lines it must not pass: a red light, a stop sign, a junction someone else is in
    let d = -c.s; for (let i = 0; i < c.legs.length && d < reach + 6; i++) { const l = c.legs[i]; d += l.track.length; if (l.turn || !c.legs[i + 1]?.turn) continue; const line = d - c.long - 0.6; if (line < -1.5) continue;
      const turn = c.legs[i + 1], who = held.get(turn.junction), lamp = lampFor(l);
      if (who?.has(c)) { if ((lamp !== 'red' && lamp !== 'yellow') || line <= c.v * c.v / 7) continue; who.delete(c); if (!who.size) held.delete(turn.junction); }   // (it had the junction, but the light changed while it can still stop: it gives it back)
      if (lamp === 'red' || (lamp === 'yellow' && line > c.v * c.v / 7)) { until(line, 'lamp'); break; }
      if (l.stop && !lamp && c.stopped !== l) { until(line, 'sign'); if (c.v < 0.15 && line < 1.6) c.stopped = l; break; }
      if (line > reach) break;
      if (who && [...who].some(o => o.from !== l)) { until(line, 'junction'); break; }
      (held.get(turn.junction) || held.set(turn.junction, new Set()).get(turn.junction)).add(c); c.from = l; }
    // whatever stands in its way: other cars, the one who plays, people, and a tram or a lowered gate where it crosses a line
    const things = []; for (const o of cars) if (o !== c && hyp(o.x - c.x, o.z - c.z) < reach + 8) things.push([o, o.long, o.half]); if (me && !me.aloft && hyp(me.x - c.x, me.z - c.z) < reach + 8) things.push([me, me.long, me.half]);
    for (const o of town.standing || []) if (hyp(o.x - c.x, o.z - c.z) < reach + 8) things.push([o, o.long, o.half]);   // cars that stand along the kerb (kerb-parking.js): solid, as all else is
    for (const p of people) if (hyp(p.x - c.x, p.z - c.z) < reach + 4) things.push([p, 0, 0.2]);
    const trains = (town.movers || []).filter(m => !m.off && Math.min(hyp(m.ax - c.x, m.az - c.z), hyp(m.bx - c.x, m.bz - c.z)) < 60), gates = town.gates || [];
    // the height of its own way at a distance ahead, followed from where it is, so that a bridge over it and the road beneath it stay apart
    let far = 0, high = c.y; const level = (o, e) => { if (o.y == null || c.y == null) return true; while (far < e) { far = Math.min(e, far + 2); const [x, z] = along(c, far); high = town.ground(x, z, high); } return Math.abs(o.y - high) < 2.5; };
    if (things.length || trains.length || gates.length) for (let e = c.long; e < c.long + Math.min(reach, free) + 1; e += 0.8) { const [x, z] = along(c, e); let hit = null, way = null;
      for (const [o, long, half] of things) { const sin = Math.sin(o.heading || 0), cos = Math.cos(o.heading || 0), dx = x - o.x, dz = z - o.z, a = Math.max(0, Math.abs(dx * sin + dz * cos) - long), b = Math.max(0, Math.abs(dx * cos - dz * sin) - half);
        // a car that comes the other way in its own lane is not in the way, however wide the two are: they pass, as on any narrow road (one that comes head-on along this very line is)
        if (o.legs && Math.abs(dx * cos - dz * sin) > PASS) { way ??= unit([x, z], along(c, e + 0.5)); if (way[0] * sin + way[1] * cos < -0.7) continue; } if (hyp(a, b) < c.half + 0.25 && level(o, e)) { hit = o; break; } }
      if (hit) { until(e - c.long - (hit === me ? 1.6 : 1.3), hit); break; }
      if (gates.some(g => hyp(g.x - x, g.z - z) < 6) && !gates.some(g => hyp(g.x - c.x, g.z - c.z) < 5)) { until(e - c.long - 1, 'gate'); break; }
      if (town.rail?.(x, z) && !town.rail(c.x, c.z)) { const [nx, nz] = along(c, e + 0.5), u = unit([x, z], [nx, nz]);
        if (trains.some(m => { const l = hyp(m.bx - m.ax, m.bz - m.az) || 1, across = Math.abs(((m.bx - m.ax) * u[1] - (m.bz - m.az) * u[0]) / l), t = Math.max(-1.6, Math.min(2.6, ((x - m.ax) * (m.bx - m.ax) + (z - m.az) * (m.bz - m.az)) / (l * l))); return across > 0.3 && hyp(m.ax + (m.bx - m.ax) * t - x, m.az + (m.bz - m.az) * t - z) < 4; })) { until(e - c.long - 2, 'tram'); break; } } }
    return free;
  }
  function drive(c, dt, me) {
    let want = c.legs[0].speed * c.keen; for (const d of [0, 4, 8, 13, 19]) { const a = along(c, d), b = along(c, d + 2.5), e = along(c, d + 5), bend = Math.abs(turnBy(headingOf(a, b), headingOf(b, e))) / 2.5; if (bend > 0.01) want = Math.min(want, Math.sqrt(Math.max(1.8, Math.min(20, 1.9 / bend)) ** 2 + 2 * 1.8 * d)); }
    const free = room(c, me), stopAt = Math.max(0, free); want = Math.min(want, Math.sqrt(2 * BRAKE * 0.75 * stopAt)); if (stopAt < 0.25) want = 0;
    c.v = want > c.v ? Math.min(want, c.v + 1.9 * dt) : Math.max(want, c.v - (free < c.v * c.v / 9 ? 9 : 4.2) * dt); c.brake = want < c.v - 0.05 || c.v < 0.2;
    c.s += c.v * dt; c.waited = c.v < 0.1 && typeof c.why !== 'string' && c.why !== me ? c.waited + dt : 0;
    while (c.legs.length > 1 && c.s > c.legs[0].track.length) { c.s -= c.legs[0].track.length; c.last = c.legs.shift(); }
    if (held.size && !c.legs[0].turn && c.last?.turn && c.s > c.long + 0.5) { const j = c.last.junction, who = held.get(j); if (who?.delete(c) && !who.size) held.delete(j); }
    extend(c); stand(c, false);
    return !(c.legs.length === 1 && c.s > c.legs[0].track.length - 0.5);     // it has left the town
  }

  // ------------------------------------------------------------------ people
  /** Whether a place is on a roadway or a track (the classes of surface.js: rail 9, alley 14, lane 15, street 16, arterial 17). */
  const roadway = (x, z) => { const k = town.kind?.(x, z); return k === 9 || (k >= 14 && k <= 17); };
  /** A strip between two carriageways or a refuge in a junction: three metres on, roadway nearly all round. Nobody walks along it. */
  const island = (x, z) => { let open = 0; for (let k = 0; k < 8; k++) if (!roadway(x + Math.sin(k * Math.PI / 4) * 3, z + Math.cos(k * Math.PI / 4) * 3)) open++; return open < 3; };
  const kerbside = (x, z) => { for (let k = 0; k < 8; k++) { const a = x + Math.sin(k * Math.PI / 4) * 1.3, b = z + Math.cos(k * Math.PI / 4) * 1.3; if (!roadway(a, b) && !island(a, b)) return true; } return false; };
  const wideOf = p => p.way?.wide || 0, nextStop = p => p.every * (0.35 + random() * 1.3), company = p => people.filter(o => o.with === p);
  /** What someone is about (manners.js), by the hour and the weather. */
  const employ = p => { const now = { hour: town.hour, weather: town.weather }, e = errandOf(p.look, now); Object.assign(p, { errand: e.errand, pace: e.pace, carry: e.carry, every: e.every, up: e.up, needs: makeNeeds(p.look, e.errand, { ...now, up: e.up }), nerves: makeNerves(), trip: tripOf(e.errand, random()), been: [], act: null, wait: 0, with: null, along: null, lane: 0, walked: 0, sway: frac(p.look * 77.7) * 40, regard: null, facing: null, lag: 0 }); p.wait = nextStop(p) * random(); return p; };
  /** Where across the pavement someone likes to walk: a place of their own, rather to the right of the way they go. */
  const keepRight = p => { const w = wideOf(p), k = frac(p.look * 29.7 + (p.been?.length || 0) * 0.37) * 1.1; return p.hand > 0 ? w * (k - 0.6) : w * (1.4 - k); };
  /** Onto a piece of way (wayfinding.js). */
  const onto = (p, run) => { if (p.hand && p.hand !== run.hand) p.side = -p.side; p.run = run; p.way = run.way; p.hand = run.hand; p.next = null; p.lane = keepRight(p); };
  function newPerson(run, s) { const p = employ({ id: ++serial, look: random(), tall: 0.93 + random() * 0.12, dx: 0, dz: 0, v: 0, y: null }); onto(p, run); p.side = p.lane; p.v = p.pace; p.track = run.track; p.been.push(run); p.s = Math.min(p.track.length - 0.5, Math.max(0, s)); putPerson(p, 1); if (roadway(p.x, p.z)) { p.side = p.lane = 0; p.heading = null; putPerson(p, 1); } return p; }
  /** Puts someone where their way, their side of it and what they step aside make them be, and turns them: the way they go (also when that is a little across the pavement), or towards `face`, no faster than people turn. dt 0: at once. */
  function putPerson(p, k, dt = 0, face = null) { const a = placeOn(p.track, p.s), b = placeOn(p.track, p.s + 0.6), u = unit(a, b), off = p.side * (p.hand || 1), ox = p.x, oz = p.z; p.x = a[0] + u[1] * off + p.dx; p.z = a[1] - u[0] * off + p.dz; const h = p.along = headingOf(a, b); p.toward = headingOf(placeOn(p.track, p.s + 1.5), placeOn(p.track, p.s + 2.1)); let want = face ?? h;
    if (dt > 0 && face == null && p.v > 0.35) { const mx = p.x - ox, mz = p.z - oz, m = hyp(mx, mz); if (m > 0.2 * dt && m < 7 * dt) want = h + Math.max(-0.6, Math.min(0.6, turnBy(h, Math.atan2(mx, mz)))); }
    if (p.heading == null || !dt) p.heading = want; else { const d = turnBy(p.heading, want); p.heading += Math.max(-2.8 * dt, Math.min(2.8 * dt, d * Math.min(1, dt * 5))); }
    if (p.door && p.s > p.track.length - 3) return;          // (over a doorstep the height of the street stays)
    let y = town.ground(p.x, p.z, p.y ?? level(p.way, p.x, p.z)); if (p.y != null && y < p.y - 0.5) { const on = town.ground(a[0], a[1], p.y); if (on > y + 0.3) { y = on; p.x = a[0]; p.z = a[1]; } }   /* (not over the edge of a narrow bridge) */ p.y = p.y == null ? y : p.y + (y - p.y) * Math.max(0.3, k); }
  /** Where the pavement gets narrower than someone's distance from the line of their way (their side of it, a step aside), they come in to the line before they would be on the roadway; the line itself never is. */
  function keepOff(p, dt) { if (p.goal || !(p.side || p.dx || p.dz)) return; const at = d => { const a = placeOn(p.track, p.s + d), u = unit(a, placeOn(p.track, p.s + d + 0.6)), off = p.side * (p.hand || 1); return roadway(a[0] + u[1] * off + p.dx, a[1] - u[0] * off + p.dz); }; const now = at(0); if (!now && !at(0.4 + Math.max(0, p.v) * 0.35) && !at(0.2)) return;
    const d = hyp(p.dx, p.dz) + Math.abs(p.side), k = Math.max(0, 1 - (now ? 4 : 1.8) * dt / d); p.side *= k; p.dx *= k; p.dz *= k; }
  /** After a change of way: what the new one puts elsewhere becomes something stepped aside, which wears off as one walks on (nobody jumps). */
  function keepPlace(p, x, z) { const a = placeOn(p.track, p.s), b = placeOn(p.track, p.s + 0.6), u = unit(a, b), off = p.side * (p.hand || 1), dx = x - a[0] - u[1] * off, dz = z - a[1] + u[0] * off; const deep = [0.6, 1.4].some(d => { const q = placeOn(p.track, p.s + d); return roadway(q[0] + dx, q[1] + dz) && !kerbside(q[0] + dx, q[1] + dz); }); if (hyp(dx, dz) < 2.2 && !deep) { p.dx = dx; p.dz = dz; } else p.dx = p.dz = 0; }
  const TAIL = 4;
  /** On from the end of the way one is on, or from (s1) before it: the rest of it, the piece that follows, and the corner between them cut as people cut it. */
  function follow(p, link, s1 = p.track.length) { const T = p.track, s0 = Math.max(0, p.s - TAIL), near = p.s + 0.9, pts = [placeOn(T, s0)], some = (a, b) => { for (let i = 0; i < T.pts.length; i++) if (T.s[i] > a + 0.05 && T.s[i] < b - 0.05) pts.push(T.pts[i]); };
    some(s0, near); pts.push(placeOn(T, near)); const fixed = pts.length; if (s1 > near + 0.1) { some(near, s1); pts.push(placeOn(T, s1)); } const from = pts.at(-1), R = link.run.track, on = placeOn(R, link.at), gap = hyp(on[0] - from[0], on[1] - from[1]); for (let d = 1.2; d < gap - 0.5; d += 1.2) pts.push([from[0] + (on[0] - from[0]) * d / gap, from[1] + (on[1] - from[1]) * d / gap]); if (gap > 0.3) pts.push(on);
    for (let i = 0; i < R.pts.length; i++) if (R.s[i] > link.at + 0.3) pts.push(R.pts[i]);
    p.track = track(rounded(pts, (x, z) => town.walkable(x, z, p.y) && !roadway(x, z), fixed)); p.s -= s0; p.been.push(p.run); if (p.been.length > 14) p.been.shift(); onto(p, link.run); }
  /** Whoever is with someone goes where they go. */
  function together(p) { const L = p.with, { x, z } = p; if (p.hand !== L.hand) p.side = -p.side; p.track = L.track; p.run = L.run; p.way = L.way; p.hand = L.hand; p.s = nearestOn(p.track, x, z).at; keepPlace(p, x, z); }
  /** Back the way one came: only from something that frightens, or where a way ends before one's eyes. */
  function turnBack(p) { const { x, z } = p, back = p.run?.back, n = back && nearestOn(back.track, x, z); p.turns = (p.turns || 0) + 1; if (n && n.off < 2.6 && n.at < back.track.length - 2) { p.track = back.track; p.s = n.at; onto(p, back); p.side = -p.side; } else { const s = p.track.length - p.s; p.track = track(p.track.pts.slice().reverse()); p.s = Math.max(0, s); if (back) { onto(p, back); p.side = -p.side; } else p.hand = -(p.hand || 1); }
    p.along += Math.PI; p.next = null; keepPlace(p, x, z); for (const o of company(p)) { o.along += Math.PI; together(o); } }          // (what was on one's left is now on one's right: the side of the way stays the same, and so does p.side)
  const danger = () => town.danger?.() || null;
  /** What goes on when the way one is on comes to its end: another that leads on, or (there is none, which is rare) a look at the telephone and back. */
  function lead(p, dt) {
    const left = p.track.length - p.s; if (!p.next && left < 5) { p.next = p.run && paths.choose(p.run.links && p.run.track.pts.at(-1) === p.track.pts.at(-1) ? p.run.links : paths.onward(...p.track.pts.at(-1), headingOf(placeOn(p.track, p.track.length - 1), p.track.pts.at(-1)), p.y, p.run), p.been, random) || 'none'; if (p.next !== 'none') { follow(p, p.next); return true; } }
    // now and then one turns off where another way begins
    if (left > 8 && p.v > 0 && (p.fork = (p.fork ?? 6 + random() * 14) - dt) < 0) { p.fork = 12 + random() * 25; if (random() < 0.45) { const s1 = p.s + 2.5, a = placeOn(p.track, s1), l = paths.onward(a[0], a[1], headingOf(a, placeOn(p.track, s1 + 0.6)), p.y, p.run, 1.9).filter(l => l.turn > 0.5 && paths.ahead(l.run, l.at) > 60 && !p.been.includes(l.run) && !p.been.includes(l.run.back)); if (l.length) { follow(p, paths.choose(l, p.been, random), s1); return true; } } }
    return false;
  }
  /** At the end of a way that leads nowhere. */
  function ended(p) { p.s = p.track.length; p.over = true; if (!p.act) p.act = { kind: 'phone', show: 'phone', lead: 0, left: 4 + random() * 5, face: null, back: true }; }
  /** In at a door: whoever has gone as far as they meant to goes in at the next one, and is not seen again. */
  function goIn(p, me, reach = 10) {
    if (!doors.length || p.goal || p.dog || (me && hyp(me.x - p.x, me.z - p.z) < 5)) return false; const fx = Math.sin(p.along), fz = Math.cos(p.along); let best = null, least = reach;
    for (const q of doors) { const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz); if (d > least || d < 1.2 || dx * fx + dz * fz < -0.5 || people.some(o => o.door === q && o !== p)) continue; if (across([p.x, p.z], [q.x, q.z], p.y, [], [q.x, q.z])) { best = q; least = d; } }
    if (!best) return false; const [nx, nz] = best.facing; for (const o of [p, ...company(p)]) { const pts = o === p || across([o.x, o.z], [best.x, best.z], o.y, [], [best.x, best.z]) ? [[o.x, o.z], [best.x, best.z], [best.x - nx * 2.8, best.z - nz * 2.8]] : null; if (!pts) continue; o.with = null; o.act = null; o.goal = [best.x, best.z]; o.door = best; o.track = track(pts); o.s = 0; o.side = o.lane = o.dx = o.dz = 0; if (o !== p) o.pace *= 0.8; } return true;
  }
  /** What frightens someone at this moment, 0 to 1, and where it is. */
  function threat(p, me) {
    let fear = 0, from = null; const wire = danger(); if (wire) { const d = fromDanger(wire, p.x, p.z); if (d < STARE) { fear = d < KEEP_OFF * 0.7 ? 0.95 : d < KEEP_OFF + 2 ? 0.5 : 0.22; from = wire[0]; } }
    if (me && Math.abs(me.v) > 2.4 && Math.abs((me.y ?? 0) - (p.y ?? 0)) < 2.5) { const s = Math.sin(me.heading) * Math.sign(me.v), c = Math.cos(me.heading) * Math.sign(me.v), dx = p.x - me.x, dz = p.z - me.z, f = dx * s + dz * c, r = Math.abs(dx * c - dz * s), v = Math.abs(me.v), d = hyp(dx, dz);          // something fast that comes straight at them, or drives where people walk
      if (d < 22) { let k = 0; if (f > -0.5 && f < v * 1.7 && r < me.half + 1.3) k = v > 4.5 ? 0.95 : 0.6; else if (!roadway(me.x, me.z) && d < 4 + v * 0.9 && v > 4) k = d < 5 ? 0.85 : 0.5; else if (v > 13 && d < 7) k = 0.2; if (k > fear) { fear = k; from = [me.x, me.z]; } } }
    for (const e of scares) { const d = hyp(e.x - p.x, e.z - p.z); if (e.who !== p && d < e.reach && e.fear > fear) { fear = e.fear; from = [e.x, e.z]; } }          // (someone cried out)
    return [fear, from];
  }
  const speak = (p, kind) => barks.say(p, kind, clock, town.hour);
  /** Someone cries out or runs: others near look round. */
  const alarm = (p, reach = 13) => { if (!scares.some(e => hyp(e.x - p.x, e.z - p.z) < 6)) scares.push({ x: p.x, z: p.z, who: p, reach, fear: 0.3, until: clock + 1.6 }); };
  function walk(p, dt, me) {
    const L = p.with, N = p.nerves; if (L && (L.gone || L.with || L.goal || hyp(L.x - p.x, L.z - p.z) > 14)) { p.with = null; p.wait = nextStop(p); return walk(p, dt, me); }
    if (L && L.track !== p.track) together(p); if (!L && !p.goal && !p.over) lead(p, dt);
    const out = roadway(p.x, p.z), sin = Math.sin(p.along), cos = Math.cos(p.along), wide = wideOf(p), hand = p.hand || 1;          // out: on the roadway (a street without a pavement, the mouth of a side street): nobody stops there, for a rest, a red light or someone in the way
    p.age = (p.age || 0) + dt; p.needs.step(dt); if (!p.goal) p.trip -= Math.max(0, p.v) * dt;
    // nobody walks like a ruler: the pace comes and goes a little, and so does the line
    let pace = p.pace * (1 + 0.05 * Math.sin(p.age * 0.7 + p.sway) + 0.03 * Math.sin(p.age * 1.9)), face = null, lane = p.lane; p.met = false; p.regard = null;
    if (!L && wide) { const w = p.walked + p.sway; lane = Math.max(-0.6 * wide, Math.min(1.4 * wide, lane + wide * (0.55 * Math.sin(w / 4.1) + 0.35 * Math.sin(w / 9.7 + p.sway)))); } p.walked += Math.abs(p.v) * dt;
    if (!L && !p.goal) { const bend = Math.abs(turnBy(p.along, headingOf(placeOn(p.track, p.s + 1), placeOn(p.track, p.s + 1.7)))); if (bend > 0.35) pace *= 0.86; }          // (a little slower round a corner)
    // fear, by degrees: a look, a step back, and away
    const [fear, from] = p.door ? [0, null] : threat(p, me), was = N.state, wire = danger(); N.step(dt, fear); if (from) p.scare = from; const S = p.scare, sd = S ? hyp(S[0] - p.x, S[1] - p.z) : 99, toward = S ? (S[0] - p.x) * sin + (S[1] - p.z) * cos : 0; let running = false;
    if (N.state !== was) { if (N.state === 'fleeing' && !p.goal) { speak(p, 'flee') || speak(p, 'startle'); alarm(p); if (L) p.with = null; p.act = null; if (toward > 0.3 * sd && !out) turnBack(p); } else if (N.state === 'cautious' && !wire) { speak(p, 'startle'); alarm(p, 9); } else if (N.state === 'curious' && wire && p.look < 0.5) speak(p, 'wire'); }
    if (S && N.state === 'fleeing' && !p.goal) { running = true; pace = 3 + 0.5 * frac(p.look * 87.1); if (sd > 6 && random() < dt) goIn(p, null, 9); }
    else if (S && N.state === 'cautious' && !p.goal && !p.act && !out && !(wire && toward < 0)) { face = Math.atan2(S[0] - p.x, S[1] - p.z); pace = sd < 9 && toward > 0.4 * sd && p.s > 0.8 && !L ? -0.45 : 0; p.regard = S; }
    else if (S && (N.state === 'curious' || N.state === 'cautious')) p.regard = S; else if (S && N.state === 'nervous') { if (glancesBack(N, p.look, clock)) p.regard = S; pace *= 1.14; }
    // towards a wire on the ground nobody walks on: they stop, look, and go back
    const near = wire && !p.goal && !L && !running && p.act?.kind !== 'stare' ? fromDanger(wire, p.x, p.z) : Infinity; if (near < KEEP_OFF + 2.5 && fromDanger(wire, p.x + sin * 0.5, p.z + cos * 0.5) < near) { if (out || near < KEEP_OFF) { turnBack(p); return; }  const [wx, wz] = wire[0]; p.act = { kind: 'stare', show: p.carry && p.carry !== 'phone' ? 'look' : p.look % 0.1 < 0.04 ? 'photo' : p.look % 0.1 < 0.06 ? 'call' : 'look', lead: 0, left: 4 + random() * 9, face: Math.atan2(wx - p.x, wz - p.z), back: true }; }
    if (p.goal) { const left = p.track.length - p.s; lane = 0; if (p.door) { pace = Math.min(pace, 1.15); if (left < 0.12) { p.inside = true; } } else { pace = Math.min(pace, 0.35 + left * 0.8); if (left < 0.06) { pace = 0; p.v = 0; p.arrived = true; } } }          // on the way to a place to stand or sit (settle), or in at a door
    else if (L) {          // together: abreast where the pavement has room for it, otherwise one behind the other; a third walks behind the two
      const far = L.s - p.s, beside = wide > 0.3 && !L.met && !p.wasMet && p.rank !== 2, up = L.side + PASS <= 1.4 * wide + 0.12; p.wasMet = false; lane = p.rank === 2 ? Math.max(-0.6 * wide - 0.12, Math.min(1.4 * wide + 0.12, L.side + (far < 0.7 ? p.side > L.side ? PASS : -PASS : 0.3))) : beside ? up ? L.side + PASS : L.side - PASS >= -0.6 * wide - 0.12 ? L.side - PASS : L.side : L.side;
      const lag = p.rank === 2 ? L.met ? 1.9 : 1.15 : beside && Math.abs(lane - p.side) < 0.3 ? 0.04 : 0.95; p.abreast = lag < 0.5; if (L.nerves.state !== 'fleeing') { pace = Math.max(0, Math.min(p.pace * 1.5, L.v + (far - lag) * 1.1)); if (hyp(L.x - p.x, L.z - p.z) < 0.55 && far > -0.3) pace = Math.min(pace, L.v * 0.5); if (p.rank === 2) for (const o of people) if (o !== p && o.with === L && hyp(o.x - p.x, o.z - p.z) < 0.85) pace = Math.min(pace, o.s > p.s ? o.v * 0.5 : p.pace); if (Math.abs(L.v) < 0.2 && L.act && Math.abs(far - lag) < 0.25) { pace = 0; face = L.act.kind === 'chat' ? Math.atan2(L.x - p.x, L.z - p.z) : L.act.face; } p.act = L.act; } }
    else if (p.act) { const a = p.act; if (out && a.kind !== 'stare' && !p.over) p.act = null; else if (a.lead > 0) { a.lead -= dt; pace *= 0.66; lane = 1.4 * wide; } else if ((a.left -= dt) > 0) { pace = 0; if (a.kind === 'chat' && a.who && !a.who.gone) a.face = Math.atan2(a.who.x - p.x, a.who.z - p.z); face = a.face ?? p.heading; if (Math.abs(p.side - p.lane) > 0.02) lane = p.side; } else { p.act = null; p.wait = nextStop(p); if (a.back) { p.over = false; turnBack(p); } } }
    else if (p.trip < 0 && (p.trip = 2.5 + random() * 2, p.done = true, !out) && goIn(p, me)) return walk(p, dt, me);          // where they were going
    else if ((p.wait -= dt) < 0 && !out && N.state === 'calm') { p.wait = 4 + random() * 5; const mates = company(p), mate = mates[0], kind = mate && random() < 0.6 ? 'chat' : stopFor(p, random(), town.weather === 'rain');          // time to stop for something, if there is room here: by the houses, away from others, from corners and from the roadway; for the shops only before one
      if (p.s > 1 && p.s < p.track.length - 5 && wide > 0.2 && !(kind === 'window' && windows && !windows.some(q => hyp(q.x - p.x, q.z - p.z) < 3.4)) && !people.some(o => o !== p && !mates.includes(o) && hyp(o.x - p.x, o.z - p.z) < 2.4) && !(town.still || []).some(o => hyp(o.x - p.x, o.z - p.z) < 1.8) && !roadway(p.x + sin * 2, p.z + cos * 2)) { p.act = { kind, show: kind, lead: 1.3, left: lasting(kind, random()), who: mate, face: p.along + (kind === 'window' ? Math.PI / 2 * hand : kind === 'photo' ? -Math.PI / 2 * hand : (random() - 0.5) * 1.2) }; p.needs.had(kind === 'chat' ? 'talk' : kind); } }
    if (p.hit) { p.hit = false; N.fear = Math.max(N.fear, 0.2); p.scare = me ? [me.x, me.z] : S; speak(p, 'bump'); if (p.act && p.act.kind !== 'stare') { p.act = null; p.wait = nextStop(p); } }          // (someone walked into them)
    // step aside for the one who plays, sooner when they come fast
    let ax = 0, az = 0; if (me && !(Math.abs(me.y - p.y) > 2.5)) { const lead = Math.min(1, Math.abs(me.v) * 0.12), sin = Math.sin(me.heading), cos = Math.cos(me.heading), dx = p.x - me.x, dz = p.z - me.z, f = dx * sin + dz * cos, r = dx * cos - dz * sin, reach = me.long + 0.7 + Math.max(0, me.v) * lead;
      if (f > -me.long - 0.7 && f < reach && Math.abs(r) < me.half + 0.95) { const by = (r < 0 ? -1 : 1) * (me.half + 1.05 - Math.abs(r)); ax = cos * by; az = -sin * by; if (f > 0 && !running) pace = Math.min(pace, Math.abs(me.v) > 2.5 ? 0 : 0.5); if (p.act && !L && p.act.kind !== 'stare' && !p.over) { p.act = null; p.wait = nextStop(p); } } }
    // and round whoever stands in the way (someone who waits, talks or rests; town.still: those of people.js who stand about; and the one who plays), past whoever comes the other way (each to their own right) and past whoever is slower
    const mine = !(ax || az); let other = 0, passing = false;
    if (mine && !p.goal && pace >= 0) { let by = 0, near = AHEAD + 1.4;
      const mind = (o, comes, slow = false, room = PASS) => { const dx = o.x - p.x, dz = o.z - p.z, reach = comes ? AHEAD + 1.4 : AHEAD; if (Math.abs(dx) > reach + 0.2 || Math.abs(dz) > reach + 0.2 || (o.y != null && Math.abs(o.y - p.y) > 2)) return; const f = dx * sin + dz * cos, l = dx * cos - dz * sin, d = hyp(dx, dz);   // (f: how far ahead, l: how far to the left)
        if (f < -0.5 || f >= reach || d >= near || Math.abs(l) >= (comes ? 1.1 : room)) return; if (f > 0) p.met = p.wasMet = true; if (Math.abs(l) >= room) return; near = d; passing = slow || comes; by = (l >= 0 ? -1 : 1) * (room - Math.abs(l)); other = (l >= 0 ? 1 : -1) * (room + Math.abs(l)); };   // (also beside one: nobody drifts back into whoever they are passing)
      for (const o of people) if (o !== p && o !== L && o.with !== p && !(L && o.with === L)) { const dx = o.x - p.x, dz = o.z - p.z; if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue; const same = Math.cos((o.along ?? o.heading) - p.along); if (Math.abs(o.v) < 0.3 || same < -0.3) mind(o, same < -0.3); else if (same > 0.7) { if (!L && wide > 0.3 && o.v < pace - 0.12 && hyp(dx, dz) < 2.2) mind(o, false, true); }
        else { const rx = Math.sin(o.along ?? o.heading) * o.v - sin * p.v, rz = Math.cos(o.along ?? o.heading) * o.v - cos * p.v, vv = rx * rx + rz * rz, t = vv > 0.05 ? -(dx * rx + dz * rz) / vv : -1; if (t > 0 && t < 2.2 && hyp(dx + rx * t, dz + rz * t) < 0.6 && String(o.id) < String(p.id) && !running) pace = Math.min(pace, p.pace * 0.45); } }          // (someone who crosses one's way: one of the two lets the other go first)
      for (const o of town.still || []) mind(o, false);
      if (me && me.half < 0.35 && Math.abs(me.v) < 2.4) mind(me, false, false, 0.85);
      if (!by && L && p.rank !== 2 && hyp(L.x - p.x, L.z - p.z) < 0.52) { const l = (L.x - p.x) * cos - (L.z - p.z) * sin; by = (l >= 0 ? -1 : 1) * 0.35; other = -by; }          // (the other steps aside: so does one's companion)
      if (by) { ax = cos * by; az = -sin * by; } }
    const aside = ax || az, high = 1.4 * wide + 0.1, sideOf = (nx, nz) => p.side + hand * (nx * cos - nz * sin), mates = L || p.led ? people.filter(o => o !== p && (o === L || o.with === p || L && o.with === L)) : [], crowds = (nx, nz) => mates.some(o => { const a = hyp(o.x - p.x - nx + p.dx, o.z - p.z - nz + p.dz); return a < 0.45 && a < hyp(o.x - p.x, o.z - p.z); }), free = (nx, nz) => hyp(nx, nz) < 2.2 && !(aside && crowds(nx, nz)) && !(passing && aside && wide && sideOf(nx, nz) > Math.max(high, sideOf(p.dx, p.dz))) && town.walkable(p.x + nx - p.dx, p.z + nz - p.dz, p.y) && (out ? kerbside(p.x + nx - p.dx, p.z + nz - p.dz) : !roadway(p.x + nx - p.dx, p.z + nz - p.dz));          // (nobody steps off the pavement to let someone by)
    const fast = !aside ? Math.abs(pace) < 0.1 ? 0 : Math.min(1, dt * (out ? Math.max(0.8, Math.min(4, 2.2 / (hyp(p.dx, p.dz) + 0.01))) : 0.8)) : mine ? Math.min(1, dt * 2.5) : Math.min(1, dt * (3 + Math.abs(me?.v || 0))); let nx = p.dx + (aside ? ax : -p.dx) * fast, nz = p.dz + (aside ? az : -p.dz) * fast; { const d = hyp(nx - p.dx, nz - p.dz), most = 5 * dt; if (d > most) { nx = p.dx + (nx - p.dx) * most / d; nz = p.dz + (nz - p.dz) * most / d; } }          // (as fast as one jumps, not faster)
   
    if (mine && aside && !free(nx, nz)) { nx = p.dx + cos * other * fast; nz = p.dz - sin * other * fast; }   // (no room on that side: round the other)
    if (free(nx, nz)) { p.dx = nx; p.dz = nz; }
    if (Math.abs(lane - p.side) > 0.005 && !(mine && aside)) { const ds = Math.max(-0.42 * dt, Math.min(0.42 * dt, lane - p.side)) * Math.min(1, Math.abs(p.v) / 0.6), x = p.x + cos * ds * hand, z = p.z - sin * ds * hand; if (out || !roadway(x, z) && town.walkable(x, z, p.y)) p.side += ds; }          // (over to the houses, or beside whom one walks with)
    for (const o of people) if (o !== p && !(L && (o === L || o.with === L)) && o.with !== p) { const dx = o.x - p.x, dz = o.z - p.z; if (Math.abs(dx) < 1.1 && Math.abs(dz) < 1.1 && hyp(dx, dz) < 1.1 && dx * sin + dz * cos > 0.2 && Math.abs(dx * cos - dz * sin) < 0.5 && Math.cos((o.along ?? o.heading) - p.along) > -0.3) pace = Math.min(pace, Math.max(0, o.v) * 0.9); }          // nor into someone's back
    // the head turns first, and the body after it
    if (face != null) { if (p.facing == null || Math.abs(turnBy(p.facing, face)) > 0.5) p.lag = 0.35; p.facing = face; if ((p.lag -= dt) > 0) { p.regard ??= [p.x + Math.sin(face) * 5, p.z + Math.cos(face) * 5]; face = p.heading; } } else p.facing = null;
    if (face == null && pace > 0.1) { const off = Math.abs(turnBy(p.heading, p.along)); if (off > 0.9) pace *= off > 1.6 ? 0.15 : 0.5; }          // (first one turns, then one goes)
    if (out && !p.goal && !p.over) pace = Math.max(pace, p.pace * 0.7);
    p.v += (pace - p.v) * Math.min(1, dt * (pace < p.v ? 5 : running ? 4.5 : 3.2)); if (Math.abs(p.v) < 0.02 && !pace) p.v = 0; p.s = Math.max(0, p.s + p.v * dt); p.running = running;
    if (!p.goal && p.s >= p.track.length) { if (L) p.s = p.track.length; else ended(p); }
    keepOff(p, dt); putPerson(p, Math.min(1, dt * 7), dt, face);
  }
  /** Someone far off: along their way, at their pace, and no more thought than that. */
  function stroll(p, dt) { if (p.with && (p.with.gone || p.with.with || p.with.goal)) p.with = null; const L = p.with; if (L && L.track !== p.track) together(p); if (!L && !p.over) lead(p, dt); p.age = (p.age || 0) + dt; p.regard = null; p.running = false; if (p.act) { if ((p.act.left -= dt + Math.max(0, p.act.lead)) < 0 || L) { if (p.act.back && !L) { p.over = false; turnBack(p); } p.act = null; p.wait = nextStop(p); } }
    const pace = p.act ? 0 : L ? Math.max(0, L.v + (L.s - p.s - (p.rank === 2 ? 1.15 : 0.5))) : p.pace; p.trip -= p.v * dt; if (!L && !p.act && p.trip < 0 && !roadway(p.x, p.z)) { p.trip = 3 + random() * 2; p.done = true; if (goIn(p, null)) return; } p.v += (pace - p.v) * Math.min(1, dt * 3); p.s += p.v * dt; p.walked += p.v * dt; const k = Math.exp(-dt); if (!roadway(p.x, p.z)) { p.dx *= k; p.dz *= k; } if (p.s >= p.track.length) { if (L) p.s = p.track.length; else ended(p); } keepOff(p, dt); putPerson(p, 1, dt); }
  /** Someone who walks goes over to a place to stand or sit (before a bench; round: see across); once there, p.arrived is set and people.js takes them over (leave). Returns whether they do. */
  function settle(p, x, z, round = []) {
    if (p.goal || p.with || p.act || people.some(o => o.with === p)) return false; const d = hyp(x - p.x, z - p.z); if (d < 0.5 || d > 7) return false;
    const pts = across([p.x, p.z], [x, z], p.y, round, [x, z]); if (!pts) return false; p.goal = [x, z]; p.track = track(pts); p.s = 0; p.side = p.lane = p.dx = p.dz = 0; return true;
  }
  /** The way from a to b where nothing is in between: straight, or by one of the ways round (lists of points, for a bench that is in the way), or null. */
  function across(a, b, y, round, seat = a) {
    const close = (x, z) => round.length && hyp(x - seat[0], z - seat[1]) < 0.95;          // (right before a bench there is no room for a body that walks, but for one that gets up)
    for (const by of [[], ...round]) { const pts = [a, ...by, b]; let ok = true; for (let i = 1; ok && i < pts.length; i++) { const [p, q] = [pts[i - 1], pts[i]], d = hyp(q[0] - p[0], q[1] - p[1]); for (let k = 0.4; ok && k <= d; k += 0.4) { const x = p[0] + (q[0] - p[0]) * k / d, z = p[1] + (q[1] - p[1]) * k / d; if ((!town.walkable(x, z, y) && !(by.length && close(x, z))) || roadway(x, z)) ok = false; } } if (ok) return pts; }
    return null;
  }
  /** Someone who stood or sat at (x, z), or comes out of a door, walks off: over to the nearest way that leads somewhere, and along it. o: { id, look, x, y, z, heading, inside: a point behind the door }. only: whether they could, and no more. Returns the walker, or null where there is no way. */
  function join(o, only = false) {
    const list = paths.near(o.x, o.z, 14).filter(n => n.at < n.run.track.length - 6 && Math.abs(town.ground(o.x, o.z, o.y) - town.ground(...placeOn(n.run.track, n.at), o.y)) < 2).sort((a, b) => a.off - b.off); if (!list.length) return null; const way = n => paths.ahead(n.run, n.at) + 60 * frac(o.look * 23.1 + (n.run.hand > 0 ? 0.5 : 0)); let left = 4, best = null;
    for (const n of list.filter(n => n.off < list[0].off + 3).sort((a, b) => way(b) - way(a))) { if (left-- < 0) break; const at = Math.min(n.run.track.length - 3, n.at + Math.min(2.5, 1 + n.off)), on = placeOn(n.run.track, at), go = across([o.x, o.z], on, o.y, o.round || []); if (go) { best = { run: n.run, at, go }; break; } } if (!best) return null; if (only) return true;
    const p = employ({ id: o.id, look: o.look, tall: 1, x: o.x, z: o.z, y: o.y, dx: 0, dz: 0, v: 0, heading: o.heading, side: 0, alone: true }), t = best.run.track; onto(p, best.run); p.been.push(best.run); if (o.inside) { best.go.unshift(o.inside); [p.x, p.z] = o.inside; } p.track = track([...best.go, ...t.pts.filter((_, i) => t.s[i] > best.at + 0.6)]); p.s = 0; p.along = headingOf(best.go[0], best.go[1]); people.push(p); return p;
  }

  // ------------------------------------------------------------------ who is there
  /** Someone new must not appear before one's eyes: out of sight, or far away. */
  const unseen = (x, z, y, eye, far) => !eye?.sees || hyp(x - eye.x, z - eye.z) > far || !eye.sees(x, z, y);
  function addCar(me, eye, first, near) { const q = near && draw(near), l = q ? q.l : pick(lanes), s = q ? Math.max(3, Math.min(l.track.length - 5, q.s + (random() - 0.5) * q.wide)) : 3 + random() * Math.max(0, l.track.length - 8), [x, z] = placeOn(l.track, s), d = hyp(x - me.x, z - me.z);
    if (d < (first ? 14 : limits.carsNear) || d > limits.carsFar || Math.max(Math.abs(x), Math.abs(z)) > town.half - 6 || cars.some(o => hyp(o.x - x, o.z - z) < (q ? 9 + Math.min(8, o.long) : 17) && (!q || Math.abs(turnBy(o.heading, headingOf(placeOn(l.track, s - 0.5), placeOn(l.track, s + 0.5)))) < 1.2)) || (town.standing || []).some(o => hyp(o.x - x, o.z - z) < o.long + o.half + 5) || (!first && !unseen(x, z, town.ground(x, z, null), eye, limits.carsFar * 0.75))) return; cars.push(newCar(l, s)); }
  function addPerson(me, eye, first) {
    if (people.length && doors.length && random() < (first ? 0.15 : 0.6)) { const q = pick(doors), d = hyp(q.x - me.x, q.z - me.z); if (d < 14 || d > limits.peopleFar || people.some(o => hyp(o.x - q.x, o.z - q.z) < 3) || nearDanger(danger(), q.x, q.z, KEEP_OFF + 4)) return; const y = town.ground(q.x, q.z, null); if (Math.abs(y - (me.ground ?? me.y ?? y)) > 14) return;
      const o = { x: q.x, y, z: q.z, heading: Math.atan2(...q.facing), inside: [q.x - q.facing[0] * 2.8, q.z - q.facing[1] * 2.8] }, p = join({ id: ++serial, look: random(), ...o });
      if (p && random() < 0.4 && wideOf(p) > 0.3 && !['call', 'text', 'work'].includes(p.errand) && people.length < Math.round(limits.people * share)) { const m = join({ id: ++serial, look: random(), ...o }); if (m) { m.track = p.track; p.s = 0.95; putPerson(p, 1); m.with = p; m.rank = 1; m.errand = p.errand; p.led = true; m.run = p.run; m.way = p.way; m.hand = p.hand; m.s = 0; m.pace = p.pace; if (m.carry === 'call' || m.carry === 'phone' || m.carry === 'umbrella' && p.carry === 'umbrella') m.carry = null; } } return; }          // out of a door: that may be seen
    const w = pick(walks), t = w.line ??= track(w.pts), [x, z] = placeOn(t, random() * t.length), d = hyp(x - me.x, z - me.z); if (d < (first ? 6 : limits.peopleNear) || d > limits.peopleFar || (!first && !unseen(x, z, town.ground(x, z, null), eye, limits.peopleFar * 0.75))) return;
    let run = null, s = 0; for (const r of paths.pieces(w)) { const n = nearestOn(r.track, x, z); if (n.off < 3) { run = r; s = n.at; if (random() < 0.5) { run = r.back; s = r.track.length - s; } break; } } if (!run || paths.ahead(run, s) < (starved > 30 ? 25 : 110)) { starved++; return; }          // (nobody sets out on a way that leads nowhere)
    const p = newPerson(run, s); if (hyp(p.x - x, p.z - z) >= 8 || people.some(o => hyp(o.x - p.x, o.z - p.z) < 3) || (town.still || []).some(o => hyp(o.x - p.x, o.z - p.z) < 1.2) || nearDanger(danger(), p.x, p.z, KEEP_OFF + 3)) return; people.push(p); starved = 0; if (first) p.trip *= random();
    // some are out with someone, a few in threes: the same way at the same pace
    const room = () => people.length < Math.round(limits.people * share); if (random() < 0.42 && w.wide > 0.3 && p.s > 2.5 && !['call', 'text', 'work'].includes(p.errand) && room()) { p.lane = p.side = -0.6 * w.wide; p.heading = null; putPerson(p, 1);
      for (const rank of random() < 0.36 && p.pace < 1.35 ? [1, 2] : [1]) { if (rank === 2 && !room()) break; const m = newPerson(run, p.s - 0.04); m.lane = m.side = rank === 2 ? p.side + 0.3 : p.side + PASS; m.s = p.s - (rank === 2 ? 1.15 : 0.04); m.track = p.track; m.heading = null; putPerson(m, 1); if (roadway(m.x, m.z) || roadway(p.x, p.z)) return; m.with = p; m.rank = rank; m.errand = p.errand; p.led = true; m.pace = p.pace; m.v = p.v; if (m.carry === 'call' || m.carry === 'phone') m.carry = null; if (p.carry === 'umbrella' && m.carry === 'umbrella') m.carry = null; people.push(m); } } }
  const drop = (list, i) => { const [o] = list.splice(i, 1); if (list === cars) release(o); else o.gone = true; };
  function populate(me, eye, first = false) {
    const near = load && about(me), nc = Math.round((usual === Infinity ? limits.cars : limits.cars * Math.tanh(usual / limits.cars)) * share), np = Math.round(limits.people * share);   // (where more are usual than can be drawn, a busy hour still has more than a quieter one)
    for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], d = hyp(c.x - me.x, c.z - me.z); if (d > limits.carsGone || ((cars.length > nc || c.waited > 9) && unseen(c.x, c.z, c.y, eye, limits.carsFar)) || (nc === 0)) drop(cars, i); }
    for (let i = people.length - 1; i >= 0; i--) { const p = people[i], d = hyp(p.x - me.x, p.z - me.z); p.deep = roadway(p.x, p.z) && !kerbside(p.x, p.z) ? (p.deep || 0) + 1 : 0;          // out in a road, away from its edge, for some looks running: its way is wrong for this ground (it goes when nobody sees)
      if (d > limits.peopleGone || np === 0 || (p.goal && !p.arrived && (p.late = (p.late || 0) + 1) > 60) || ((people.length > np || p.deep > 2 || eye && (p.over || p.done && !p.goal)) && unseen(p.x, p.z, p.y, eye, p.deep > 2 ? 30 : limits.peopleFar))) drop(people, i); }
    for (let k = first ? 160 : 6; k > 0 && lanes.length && cars.length < nc && !(near && !near.spots.length); k--) addCar(me, eye, first, near);
    for (let k = first ? 160 : 4 + 2 * (np - people.length); k > 0 && walks.length && people.length < np; k--) addPerson(me, eye, first);          // (the more are missing, the harder it looks for room: the number may rise at any time, see quality.people)
  }
  return { cars, people, settle, join, barks, /** Someone is walked into. */ bump(o) { if (clock - (o.bumped ?? -9) < 1.2) return; o.bumped = clock; if (people.includes(o)) o.hit = true; else speak(o, 'bump'); }, /** Someone says something (BARKS of manners.js), if it is time for it. */ speak, get clock() { return clock; }, get paths() { return paths; }, /** Takes someone who has arrived where they were going out of those who walk. */ leave(p) { const i = people.indexOf(p); if (i >= 0) drop(people, i); }, get lanes() { return lanes; }, get walks() { return walks; }, /** How many vehicles are usual within reach just now (Infinity: not known, and there are as many as may be). */ get usual() { return usual; },
    /** How much of the usual number there is: 0 for nobody. */
    set share(v) { share = v; }, get share() { return share; },
    /** Into another town. With a shift, everyone who has a place in it goes on from where they are. routes: what plan() made beforehand. */
    enter(next, shift = null, routes = plan(next)) {
      town = next; lanes = routes.lanes; walks = routes.walks; held = new Map(); lamps = new Map(); lampAt = -1; paths = makePaths(town, walks, { roadway, island, level }); doors = (town.doors || []).filter(q => q.main && Math.max(Math.abs(q.x), Math.abs(q.z)) < town.half - 6 && !roadway(q.x, q.z)); windows = town.windows || null; scares = []; starved = 0;
      usual = Infinity; laden(); if (!shift) { cars.length = 0; for (const p of people) p.gone = true; people.length = 0; return; }
      for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], x = c.x + shift[0], z = c.z + shift[1]; let best = null, off = 1.6; if (c.y != null) c.y += shift[2] || 0;
        // in the middle of a junction: the way through it that lies under the car
        for (const l of lanes) for (const leg of [l, ...l.next]) { const n = nearestOn(leg.track, x, z); if (n.off < off && Math.abs(turnBy(headingOf(placeOn(leg.track, n.at - 0.3), placeOn(leg.track, n.at + 0.3)), c.heading)) < 0.7) { off = n.off; best = [leg, n.at, l]; } }
        if (!best) { cars.splice(i, 1); continue; } c.legs = [best[0]]; c.s = best[1]; c.last = best[0].turn ? best[2] : null; c.stopped = false; extend(c); if (best[0].turn) { const j = best[0].junction; (held.get(j) || held.set(j, new Set()).get(j)).add(c); c.from = best[2]; } stand(c, false); }
      for (let i = people.length - 1; i >= 0; i--) { const p = people[i]; p.track = track(p.track.pts.map(q => [q[0] + shift[0], q[1] + shift[1]])); p.x += shift[0]; p.z += shift[1]; if (p.y != null) p.y += shift[2] || 0; if (Math.max(Math.abs(p.x), Math.abs(p.z)) > town.half - 3) { drop(people, i); continue; } if (p.goal) { p.goal = null; p.lane = 0; } if (p.act) p.act.lead = 0;
        // the way it was on was laid out on the last town's ground: here it is laid out again, on this one's pavement; whoever would now be walking down a road is not taken along
        let best = null; for (const n of paths.near(p.x, p.z, 2.5)) if (Math.cos(headingOf(placeOn(n.run.track, n.at), placeOn(n.run.track, n.at + 0.8)) - p.along) > 0.4 && n.at < n.run.track.length - 1 && (!best || n.off < best.off)) best = n; p.been = []; p.over = false; p.next = null; if (p.scare) p.scare = [p.scare[0] + shift[0], p.scare[1] + shift[1]]; if (p.door) p.door = null;
        if (best) { p.hand = best.run.hand; onto(p, best.run); p.track = best.run.track; p.s = best.at; p.dx = p.dz = 0; const a = placeOn(p.track, p.s), b = placeOn(p.track, p.s + 0.6), u = unit(a, b); p.side = p.hand * Math.max(-1, Math.min(1, (p.x - a[0]) * u[1] - (p.z - a[1]) * u[0])); if (roadway(a[0] + u[1] * p.side * p.hand, a[1] - u[0] * p.side * p.hand)) p.side = 0; }
        else {          // no way of this town's lies there: they go on along their old one as far as it is no roadway here, and find another there
          const T = p.track, deep = d => { const q = placeOn(T, d); return roadway(q[0], q[1]); }; let hi = p.s; while (hi < T.length - 0.8 && !deep(hi + 0.8)) hi += 0.8; p.run = null; p.way = { next: null, length: Infinity };
          if (hi - p.s < 3 || deep(p.s) || (roadway(p.x, p.z) && !kerbside(p.x, p.z))) { drop(people, i); continue; } const lo = Math.max(0, p.s - 1.2), pts = []; for (let d = lo; d < hi; d += 1.2) pts.push(placeOn(T, d)); pts.push(placeOn(T, hi)); p.track = track(pts); p.s -= lo; } }
      for (const p of people) if (p.with) { const L = p.with, n = nearestOn(L.track, p.x, p.z); if (L.gone || n.off > 2) { p.with = null; continue; } const { x, z } = p; p.track = L.track; p.run = L.run; p.way = L.way; p.hand = L.hand; p.s = n.at; p.side = L.side; keepPlace(p, x, z); }
    },
    step(dt, me, eye, first = false) { if (!town || dt <= 0) return; clock += dt; if (first || (search -= dt) <= 0) { search = 0.35; town.gates = (town.crossings?.() || []).filter(g => g.closed || g.warning || g.down); populate(me, eye, first); }
      for (let i = cars.length - 1; i >= 0; i--) if (!drive(cars[i], dt, me)) drop(cars, i); if (scares.length) scares = scares.filter(e => e.until > clock);
      const full = limits.peopleFull ?? Infinity; for (const p of people.slice()) if (p.goal || p.inside || !me || p.nerves.fear || hyp(p.x - me.x, p.z - me.z) < full || danger()) walk(p, dt, me); else stroll(p, dt); for (let i = people.length - 1; i >= 0; i--) if (people[i].inside) drop(people, i); },
    /** Whether someone stands in the way at (x, z). from: where one is now; one may always move away from whoever one touches. */
    blocks(x, z, y, from, body = 0.3) {
      for (const [list, long, half] of [[cars, 0, 0], [people, 0.02, 0.02], [town.standing || [], 0, 0]]) for (const o of list) { if (Math.abs(o.x - x) > 4 || Math.abs(o.z - z) > 4 || (y != null && (y > o.y + 1.5 || y < o.y - 2))) continue; const sin = Math.sin(o.heading), cos = Math.cos(o.heading), away = (px, pz) => hyp(Math.max(0, Math.abs((px - o.x) * sin + (pz - o.z) * cos) - (o.long || long)), Math.max(0, Math.abs((px - o.x) * cos - (pz - o.z) * sin) - (o.half || half)));
        if (away(x, z) < body && !(from && away(from.x, from.z) < body && hyp(x - o.x, z - o.z) >= hyp(from.x - o.x, from.z - o.z))) { if (list === people && from) this.bump(o); return true; } }
      return false; } };
}
/** The routes of a town: worked out beforehand, while the town before it is still on screen. */
export function plan(town) { const lanes = carRoutes(town.graph, town); return { lanes, walks: walkRoutes(town.graph, town.roads, new Set(lanes.map(l => l.road))) }; }
