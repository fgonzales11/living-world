// Who else is out: a few cars that drive the town's lanes and a few people who walk its pavements. Arithmetic only (no three.js, no DOM), so that it can be
// tested without a picture; street-life.js draws them. Cars keep to the lanes of road-graph.js, stop for red lights, level crossings, trams, each other and
// whoever is being played, and take a junction one at a time. People walk round their block, each on an errand of their own (manners.js): at their own pace, some
// two together, stopping now and then by the houses, stepping aside and overtaking. Both exist only near the one who plays.
// Everywhere: x runs east, z south, a heading h goes (sin h, cos h), and the left of a way (dx, dz) is (dz, -dx).
import { KINDS, kindFor } from './vehicle-kinds.js';
import { errandOf, stopFor, lasting, nearDanger, fromDanger, KEEP_OFF } from './manners.js';
export const TRAFFIC = { cars: 9, people: 12, carsNear: 38, carsFar: 150, carsGone: 185, peopleNear: 16, peopleFar: 75, peopleGone: 100 };
/** What a small device is given. */
export const TRAFFIC_LITE = { ...TRAFFIC, cars: 3, people: 4, carsFar: 90, carsGone: 115, peopleFar: 45, peopleGone: 60 };

const PASS = 1.0;                                                             // two cars that come towards each other pass if their lines are further apart than this, metres
const hyp = Math.hypot, turnBy = (a, b) => { const d = b - a; return Math.atan2(Math.sin(d), Math.cos(d)); };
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
    lanes.set(l.id, { id: l.id, road: r.id, source: r.source, track: t, room: r.oneway ? Infinity : r.shared ? r.width / 2 : r.laneWidth || r.width / 2,   /* (room: how far the line of what comes the other way is from this one) */ speed: Math.min(12.5, (r.speed || 11) * 0.85), to: l.to, from: l.from, next: [], leaves: false, stop: false, turn: false });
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
 * step(dt, me, eye): me = { x, z, y, heading, v, half, long } is the one who plays (half its width and length), eye = { x, z, sees(x, z, y) }.
 */
export function makeTraffic(limits = TRAFFIC, random = Math.random) {
  const cars = [], people = []; let town = null, lanes = [], walks = [], clock = 0, search = 0, lamps = new Map(), lampAt = -1, share = 1, serial = 0, held = new Map();
  const pick = list => list[Math.floor(random() * list.length)];
  /** The height at which a lane or a way begins, for whoever starts on it: that of its own road where others pass over or under it. */
  const level = (way, x, z) => (way?.source != null && town.level ? town.level(way.source, x, z) : null);

  // ------------------------------------------------------------------ cars
  const ahead = c => c.legs.reduce((s, l) => s + l.track.length, 0) - c.s;
  /** The place at a distance d from the middle of the car along its way, before it (d > 0) or behind. */
  function along(c, d) { let s = c.s + d; if (s < 0 && c.last) { const l = c.last.track; if (s + l.length >= 0) return placeOn(l, s + l.length); } let i = 0; while (i < c.legs.length - 1 && s > c.legs[i].track.length) s -= c.legs[i++].track.length; return placeOn(c.legs[i].track, s); }
  function extend(c) { while (ahead(c) < 70) { const l = c.legs.at(-1); if (l.turn) { c.legs.push(l.lane); continue; } if (!l.next.length) break; const wide = l.next.filter(n => fits(c, n.lane)); c.legs.push(pick(wide.length ? wide : l.next)); } }   // (a wide one keeps to roads where two of its kind pass, where it has the choice)
  /** The height of the road there: that of the lane's own road, so that a flyover beside or above it is not climbed by mistake; on the way over a junction, whatever is underfoot. */
  function under(c, d, p, y) { let s = c.s + d, i = 0; if (s < 0) return town.ground(p[0], p[1], y); while (i < c.legs.length - 1 && s > c.legs[i].track.length) s -= c.legs[i++].track.length; return level(c.legs[i], p[0], p[1]) ?? town.ground(p[0], p[1], y); }
  function stand(c, snap) { const f = along(c, c.axle), b = along(c, -c.axle), y = c.y ?? level(c.legs[0], (f[0] + b[0]) / 2, (f[1] + b[1]) / 2); c.x = (f[0] + b[0]) / 2; c.z = (f[1] + b[1]) / 2; c.heading = headingOf(b, f);
    const yf = under(c, c.axle, f, y), yb = under(c, -c.axle, b, y), to = (yf + yb) / 2, tilt = -Math.atan2(yf - yb, 2 * c.axle), k = snap ? 1 : 0.35; c.y = c.y == null ? to : y + (to - y) * k; c.pitch = c.pitch == null ? tilt : c.pitch + (tilt - c.pitch) * k; }
  const fits = (c, lane) => !(lane.room < 2 * c.half + 0.3);
  function newCar(lane, s) { let kind = kindFor(random()); for (let again = 0; again < 6 && !fits(KINDS[kind], lane); again++) kind = kindFor(random()); const k = KINDS[kind], c = { id: ++serial, kind, tint: random(), long: k.long, half: k.half, axle: k.axle, legs: [lane], last: null, s, v: lane.speed * 0.7, y: null, pitch: null, waited: 0, stopped: false, keen: 0.85 + random() * 0.25 }; extend(c); stand(c, true); return c; }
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
    const things = []; for (const o of cars) if (o !== c && hyp(o.x - c.x, o.z - c.z) < reach + 8) things.push([o, o.long, o.half]); if (me && hyp(me.x - c.x, me.z - c.z) < reach + 8) things.push([me, me.long, me.half]);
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
  /** A strip between two carriageways or a refuge in a junction: three metres on, roadway nearly all round. Nobody walks along it. */
  const island = (x, z) => { let open = 0; for (let k = 0; k < 8; k++) if (!roadway(x + Math.sin(k * Math.PI / 4) * 3, z + Math.cos(k * Math.PI / 4) * 3)) open++; return open < 3; };
  const kerbside = (x, z) => { for (let k = 0; k < 8; k++) { const a = x + Math.sin(k * Math.PI / 4) * 1.3, b = z + Math.cos(k * Math.PI / 4) * 1.3; if (!roadway(a, b) && !island(a, b)) return true; } return false; };
  const roadway = (x, z) => { const k = town.kind?.(x, z); return k === 9 || (k >= 14 && k <= 17); };
  /** The next stretch of pavement for someone who is at `from`, as far as it can be walked. */
  function stretch(way, from = null, y = level(way, ...(from ? from.at(-1) : way.pts[0]))) {
    const t = track(from ? [from.at(-1), ...way.pts] : way.pts), out = [];
    for (let d = 0; d <= t.length; d += 1.2) { const p = placeOn(t, d), u = unit(p, placeOn(t, d + 0.2)); let ok = null; for (const o of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2, 2.8, -2.8]) { const q = [p[0] + u[1] * o, p[1] - u[0] * o]; if (!(Math.abs(q[0]) < town.half - 2 && Math.abs(q[1]) < town.half - 2 && town.walkable(q[0], q[1], y))) continue; const road = roadway(q[0], q[1]); if (!road && !island(q[0], q[1])) { ok = q; break; } if (road && !ok && Math.abs(o) < 1 && kerbside(q[0], q[1])) ok = q; }          /* (the pavement first; the roadway only along its very edge, where a street has no pavement; a way that would lead down the middle of a road ends here) */ if (!ok) break; y = town.ground(ok[0], ok[1], y); out.push(ok); }
    return out;
  }
  function setWay(p, way, from) { const pts = stretch(way, from, p.y ?? undefined); if (pts.length < 4) return false; p.way = way; p.track = track(pts); p.s = 0; p.whole = p.track.length > way.length * 0.8; return true; }
  const wideOf = p => p.way?.wide || 0, nextStop = p => p.every * (0.35 + random() * 1.3);
  /** What someone is about (manners.js), by the hour and the weather. */
  const employ = p => { const e = errandOf(p.look, { hour: town.hour, weather: town.weather }); Object.assign(p, { errand: e.errand, pace: e.pace, carry: e.carry, every: e.every, act: null, wait: 0, with: null, along: null, lane: 0 }); p.wait = nextStop(p) * random(); return p; };
  function newPerson(way, s) { const p = employ({ id: ++serial, look: random(), tall: 0.93 + random() * 0.12, dx: 0, dz: 0, v: 0, y: null }); p.lane = p.side = (random() - 0.3) * way.wide * 2; p.v = p.pace; if (!setWay(p, way)) return null; p.s = Math.min(p.track.length - 2, Math.max(0, s)); putPerson(p, 1); if (roadway(p.x, p.z)) { p.side = p.lane = 0; p.heading = null; putPerson(p, 1); } return p; }
  /** Puts someone where their way, their side of it and what they step aside make them be, and turns them: the way they go (also when that is a little across the pavement), or towards `face`, no faster than people turn. dt 0: at once. */
  function putPerson(p, k, dt = 0, face = null) { const a = placeOn(p.track, p.s), b = placeOn(p.track, p.s + 0.6), u = unit(a, b), ox = p.x, oz = p.z; p.x = a[0] + u[1] * p.side + p.dx; p.z = a[1] - u[0] * p.side + p.dz; const h = p.along = headingOf(a, b); let want = face ?? h;
    if (dt > 0 && face == null && p.v > 0.35) { const mx = p.x - ox, mz = p.z - oz, m = hyp(mx, mz); if (m > 0.2 * dt && m < 4 * dt) want = h + Math.max(-0.6, Math.min(0.6, turnBy(h, Math.atan2(mx, mz)))); }
    if (p.heading == null || !dt) p.heading = want; else { const d = turnBy(p.heading, want); p.heading += Math.max(-3.4 * dt, Math.min(3.4 * dt, d * Math.min(1, dt * 7))); }
    let y = town.ground(p.x, p.z, p.y ?? level(p.way, p.x, p.z)); if (p.y != null && y < p.y - 0.5) { const on = town.ground(a[0], a[1], p.y); if (on > y + 0.3) { y = on; p.x = a[0]; p.z = a[1]; } }   /* (not over the edge of a narrow bridge) */ p.y = p.y == null ? y : p.y + (y - p.y) * Math.max(0.3, k); }
  /** After a change of way: what the new one puts elsewhere becomes something stepped aside, which wears off as one walks on (nobody jumps). */
  function keepPlace(p, x, z) { const a = placeOn(p.track, p.s), b = placeOn(p.track, p.s + 0.6), u = unit(a, b), dx = x - a[0] - u[1] * p.side, dz = z - a[1] + u[0] * p.side; const deep = [0.6, 1.4].some(d => { const q = placeOn(p.track, p.s + d); return roadway(q[0] + dx, q[1] + dz) && !kerbside(q[0] + dx, q[1] + dz); }); if (hyp(dx, dz) < 2.2 && !deep) { p.dx = dx; p.dz = dz; } else p.dx = p.dz = 0; }
  /** Back the way one came. */
  function turnBack(p) { const { x, z } = p, s = p.track.length - p.s; p.way = p.way.back || p.way; p.track = track(p.track.pts.slice().reverse()); p.s = Math.max(0, s); p.side = -p.side; p.lane = -p.lane; p.whole = false; p.along += Math.PI; keepPlace(p, x, z);
    for (const o of people) if (o.with === p) { const { x, z } = o; o.track = p.track; o.way = p.way; o.whole = false; o.s = nearestOn(p.track, x, z).at; o.side = -o.side; o.along += Math.PI; keepPlace(o, x, z); } }          // (and whoever is with them turns too)
  const danger = () => town.danger?.() || null;
  function walk(p, dt, me) {
    const out = roadway(p.x, p.z), sin = Math.sin(p.along), cos = Math.cos(p.along), L = p.with, wide = wideOf(p);          // on the roadway (a street without a pavement, the mouth of a side street): nobody stops there, for a rest, a red light or someone in the way
    let pace = p.pace, face = null, lane = p.lane; p.met = false;
    if (L && (L.gone || L.with || L.goal || hyp(L.x - p.x, L.z - p.z) > 14)) { p.with = null; p.wait = nextStop(p); return walk(p, dt, me); }
    // towards something dangerous nobody walks on: they stop, look, and go back
    const wire = danger(), near = wire && !p.goal && !L && p.act?.kind !== 'stare' ? fromDanger(wire, p.x, p.z) : Infinity; if (near < KEEP_OFF + 2.5 && fromDanger(wire, p.x + sin * 0.5, p.z + cos * 0.5) < near) { if (out || near < KEEP_OFF) { turnBack(p); return; }  const [wx, wz] = wire[0]; p.act = { kind: 'stare', show: p.carry && p.carry !== 'phone' ? 'look' : p.look % 0.1 < 0.04 ? 'photo' : p.look % 0.1 < 0.06 ? 'call' : 'look', lead: 0, left: 4 + random() * 9, face: Math.atan2(wx - p.x, wz - p.z), back: true }; }
    if (p.goal) { const left = p.track.length - p.s; pace = Math.min(pace, 0.35 + left * 0.8); lane = 0; if (left < 0.06) { pace = 0; p.v = 0; p.arrived = true; } }          // on the way to a place to stand or sit (settle)
    else if (L) {          // two together: abreast where the pavement has room for it, otherwise one behind the other
      const far = p.track === L.track ? L.s - p.s : p.track.length - p.s + L.s, beside = wide > 0.3 && !L.met && !p.wasMet, up = L.side + PASS <= 1.4 * wide + 0.12; p.wasMet = false; lane = beside ? up ? L.side + PASS : L.side - PASS >= -0.6 * wide - 0.12 ? L.side - PASS : L.side : L.side;
      const lag = beside && Math.abs(lane - p.side) < 0.3 ? 0.04 : 0.95; p.abreast = lag < 0.5; pace = Math.max(0, Math.min(p.pace * 1.5, L.v + (far - lag) * 1.1)); if (hyp(L.x - p.x, L.z - p.z) < 0.5 && far > -0.3) pace = Math.min(pace, L.v * 0.55); if (L.v < 0.2 && L.act && Math.abs(far - lag) < 0.25) { pace = 0; face = L.act.kind === 'chat' ? Math.atan2(L.x - p.x, L.z - p.z) : L.act.face; } p.act = L.act; }
    else if (p.act) { const a = p.act; if (out && a.kind !== 'stare') p.act = null; else if (a.lead > 0) { a.lead -= dt; pace *= 0.66; lane = 1.4 * wide; } else if ((a.left -= dt) > 0) { pace = 0; if (a.kind === 'chat' && a.who && !a.who.gone) a.face = Math.atan2(a.who.x - p.x, a.who.z - p.z); face = a.face; if (Math.abs(p.side - p.lane) > 0.02) lane = p.side; } else { p.act = null; p.wait = nextStop(p); if (a.back) turnBack(p); } }
    else if ((p.wait -= dt) < 0 && !out) { p.wait = 2 + random() * 3; const mate = people.find(o => o.with === p), kind = mate && random() < 0.5 ? 'chat' : stopFor(p, random(), town.weather === 'rain');          // time to stop for something, if there is room here: by the houses, away from others, from corners and from the roadway
      if (p.s > 3 && p.s < p.track.length - 5 && wide > 0.2 && (p.way.length || 0) < 1e6 && !people.some(o => o !== p && o !== mate && hyp(o.x - p.x, o.z - p.z) < 2.4) && !(town.still || []).some(o => hyp(o.x - p.x, o.z - p.z) < 1.8) && !roadway(p.x + sin * 2, p.z + cos * 2)) p.act = { kind, show: kind, lead: 1.3, left: lasting(kind, random()), who: mate, face: p.along + (kind === 'window' ? Math.PI / 2 : kind === 'photo' ? -Math.PI / 2 : (random() - 0.35) * 1.4) }; }
    // step aside for the one who plays, sooner when they come fast
    let ax = 0, az = 0; if (me && !(Math.abs(me.y - p.y) > 2.5)) { const lead = Math.min(1, Math.abs(me.v) * 0.12), sin = Math.sin(me.heading), cos = Math.cos(me.heading), dx = p.x - me.x, dz = p.z - me.z, f = dx * sin + dz * cos, r = dx * cos - dz * sin, reach = me.long + 0.7 + Math.max(0, me.v) * lead;
      if (f > -me.long - 0.7 && f < reach && Math.abs(r) < me.half + 0.95) { const by = (r < 0 ? -1 : 1) * (me.half + 1.05 - Math.abs(r)); ax = cos * by; az = -sin * by; if (f > 0) pace = Math.min(pace, Math.abs(me.v) > 2.5 ? 0 : 0.5); if (p.act && !L && p.act.kind !== 'stare') { p.act = null; p.wait = nextStop(p); } } }
    // and round whoever stands in the way (someone who waits, talks or rests; town.still: those of people.js who stand about), past whoever comes the other way (each to their own right) and past whoever is slower
    const mine = !(ax || az); let other = 0, passing = false;
    if (mine && !p.goal) { let by = 0, near = AHEAD;
      const mind = (o, comes, slow = false) => { const dx = o.x - p.x, dz = o.z - p.z; if (Math.abs(dx) > AHEAD + 0.2 || Math.abs(dz) > AHEAD + 0.2 || (o.y != null && Math.abs(o.y - p.y) > 2)) return; const f = dx * sin + dz * cos, l = dx * cos - dz * sin, d = hyp(dx, dz);   // (f: how far ahead, l: how far to the left)
        if (f < -0.5 || f >= AHEAD || d >= near || Math.abs(l) >= (comes ? 1.1 : PASS)) return; if (f > 0) p.met = p.wasMet = true; if (Math.abs(l) >= PASS) return; near = d; passing = slow; by = (l >= 0 ? -1 : 1) * (PASS - Math.abs(l)); other = (l >= 0 ? 1 : -1) * (PASS + Math.abs(l)); };   // (also beside one: nobody drifts back into whoever they are passing)
      for (const o of people) if (o !== p && o !== L && o.with !== p && !(L && o.with === L)) { const same = Math.cos((o.along ?? o.heading) - p.along); if (o.v < 0.3 || same < -0.3) mind(o, same < -0.3); else if (same > 0.7 && !L && wide > 0.3 && o.v < p.pace - 0.12 && hyp(o.x - p.x, o.z - p.z) < 2.2) mind(o, false, true); }
      for (const o of town.still || []) mind(o, false);
      if (!by && L && hyp(L.x - p.x, L.z - p.z) < 0.52) { const l = (L.x - p.x) * cos - (L.z - p.z) * sin; by = (l >= 0 ? -1 : 1) * 0.35; other = -by; }          // (the other steps aside: so does one's companion)
      if (by) { ax = cos * by; az = -sin * by; } }
    const high = 1.4 * wide + 0.1, free = (nx, nz) => hyp(nx, nz) < 2.2 && !(passing && wide && p.side + nx * cos - nz * sin > Math.max(high, p.side + p.dx * cos - p.dz * sin)) && town.walkable(p.x + nx - p.dx, p.z + nz - p.dz, p.y) && (out ? kerbside(p.x + nx - p.dx, p.z + nz - p.dz) : !roadway(p.x + nx - p.dx, p.z + nz - p.dz));          // (nobody steps off the pavement to let someone by)
    const aside = ax || az, fast = !aside ? pace < 0.1 ? 0 : Math.min(1, dt * (out ? Math.max(0.8, Math.min(4, 2.2 / (hyp(p.dx, p.dz) + 0.01))) : 0.8)) : mine ? Math.min(1, dt * 2.5) : Math.min(1, dt * (3 + Math.abs(me?.v || 0))); let nx = p.dx + (aside ? ax : -p.dx) * fast, nz = p.dz + (aside ? az : -p.dz) * fast;
    if (mine && aside && !free(nx, nz)) { nx = p.dx + cos * other * fast; nz = p.dz - sin * other * fast; }   // (no room on that side: round the other)
    if (free(nx, nz)) { p.dx = nx; p.dz = nz; }
    if (Math.abs(lane - p.side) > 0.005 && !(mine && aside)) { const ds = Math.max(-0.42 * dt, Math.min(0.42 * dt, lane - p.side)) * Math.min(1, p.v / 0.6), x = p.x + cos * ds, z = p.z - sin * ds; if (out || !roadway(x, z)) p.side += ds; }          // (over to the houses, or beside whom one walks with)
    for (const o of people) if (o !== p && !(L && (o === L || o.with === L)) && o.with !== p) { const dx = o.x - p.x, dz = o.z - p.z; if (hyp(dx, dz) < 1.1 && dx * sin + dz * cos > 0.2 && Math.abs(dx * cos - dz * sin) < 0.5 && Math.cos((o.along ?? o.heading) - p.along) > -0.3) pace = Math.min(pace, o.v * 0.9); }          // nor into someone's back
    if (face == null && pace > 0.1) { const off = Math.abs(turnBy(p.heading, p.along)); if (off > 0.9) pace *= off > 1.6 ? 0.15 : 0.5; }          // (first one turns, then one goes)
    if (out && !p.goal) pace = Math.max(pace, p.pace * 0.7);
    p.v += (pace - p.v) * Math.min(1, dt * (pace < p.v ? 5 : 3.2)); if (p.v < 0.02 && !pace) p.v = 0; p.s += p.v * dt;
    if (!p.goal && p.s >= p.track.length) { const { x, z } = p, from = p.track.pts, over = p.s - p.track.length;
      if (L) { if (L.track !== p.track) { p.track = L.track; p.way = L.way; p.whole = L.whole; p.s = over; keepPlace(p, x, z); } else p.s = p.track.length; }
      else { const next = p.whole && p.way.next; if (next && setWay(p, next, from)) { p.s = over; keepPlace(p, x, z); } else turnBack(p); } }
    putPerson(p, Math.min(1, dt * 7), dt, face);
  }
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
  /** Someone who stood or sat at (x, z) walks off: over to the nearest pavement route and along it. o: { id, look, x, y, z, heading }. only: whether they could, and no more. Returns the walker, or null where there is no way. */
  function join(o, only = false) {
    let best = null, off = 14; for (const w of walks) { if (w.box && (o.x < w.box[0] - 12 || o.x > w.box[2] + 12 || o.z < w.box[1] - 12 || o.z > w.box[3] + 12)) continue; const t = w.line ??= track(w.pts), n = nearestOn(t, o.x, o.z); if (n.off < off && n.at < t.length - 6) { off = n.off; best = w; } } if (!best) return null;
    const pts = stretch(best), t = pts.length > 5 ? track(pts) : null; if (!t) return null; const n = nearestOn(t, o.x, o.z), at = n.at + Math.min(2.5, 1 + n.off); if (n.off > 14 || at > t.length - 4) return null;
    const on = placeOn(t, at), lead = across([o.x, o.z], on, o.y, o.round || []); if (!lead) return null; if (only) return true;
    const p = employ({ id: o.id, look: o.look, tall: 1, x: o.x, z: o.z, y: o.y, dx: 0, dz: 0, v: 0, heading: o.heading, side: 0, alone: true }); p.way = best; p.track = track([...lead, ...t.pts.filter((_, i) => t.s[i] > at + 0.6)]); p.s = 0; p.whole = p.track.length > best.length * 0.8; p.along = headingOf(lead[0], lead[1]); p.lane = (random() - 0.3) * best.wide * 2; people.push(p); return p;
  }

  // ------------------------------------------------------------------ who is there
  /** Someone new must not appear before one's eyes: out of sight, or far away. */
  const unseen = (x, z, y, eye, far) => !eye?.sees || hyp(x - eye.x, z - eye.z) > far || !eye.sees(x, z, y);
  function addCar(me, eye, first) { const l = pick(lanes), s = 3 + random() * Math.max(0, l.track.length - 8), [x, z] = placeOn(l.track, s), d = hyp(x - me.x, z - me.z);
    if (d < (first ? 14 : limits.carsNear) || d > limits.carsFar || Math.max(Math.abs(x), Math.abs(z)) > town.half - 6 || cars.some(o => hyp(o.x - x, o.z - z) < 17) || (town.standing || []).some(o => hyp(o.x - x, o.z - z) < o.long + o.half + 5) || (!first && !unseen(x, z, town.ground(x, z, null), eye, limits.carsFar * 0.75))) return; cars.push(newCar(l, s)); }
  function addPerson(me, eye, first) { const w = pick(walks), t = track(w.pts), s = random() * t.length, [x, z] = placeOn(t, s), d = hyp(x - me.x, z - me.z); if (d < (first ? 6 : limits.peopleNear) || d > limits.peopleFar || (!first && !unseen(x, z, town.ground(x, z, null), eye, limits.peopleFar * 0.75))) return;
    const p = newPerson(w, s); if (!p || hyp(p.x - x, p.z - z) >= 8 || people.some(o => hyp(o.x - p.x, o.z - p.z) < 3) || (town.still || []).some(o => hyp(o.x - p.x, o.z - p.z) < 1.2) || nearDanger(danger(), p.x, p.z, KEEP_OFF + 3)) return; people.push(p);
    // some are out with someone: the same way at the same pace, side by side
    if (random() < 0.3 && w.wide > 0.3 && p.s > 1 && !['call', 'text', 'work'].includes(p.errand) && people.length < Math.round(limits.people * share)) { p.lane = p.side = -0.6 * w.wide; p.heading = null; putPerson(p, 1); const m = newPerson(w, p.s - 0.04); if (!m) return; m.lane = m.side = p.side + PASS; m.s = p.s - 0.04; m.track = p.track; m.heading = null; putPerson(m, 1); if (roadway(m.x, m.z) || roadway(p.x, p.z)) return; m.with = p; m.pace = p.pace; m.v = p.v; if (m.carry === 'call' || m.carry === 'phone') m.carry = null; if (p.carry === 'umbrella' && m.carry === 'umbrella') m.carry = null; people.push(m); } }
  const drop = (list, i) => { const [o] = list.splice(i, 1); if (list === cars) release(o); else o.gone = true; };
  function populate(me, eye, first = false) {
    const nc = Math.round(limits.cars * share), np = Math.round(limits.people * share);
    for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], d = hyp(c.x - me.x, c.z - me.z); if (d > limits.carsGone || ((cars.length > nc || c.waited > 9) && unseen(c.x, c.z, c.y, eye, limits.carsFar)) || (nc === 0)) drop(cars, i); }
    for (let i = people.length - 1; i >= 0; i--) { const p = people[i], d = hyp(p.x - me.x, p.z - me.z); p.deep = roadway(p.x, p.z) && !kerbside(p.x, p.z) ? (p.deep || 0) + 1 : 0;          // out in a road, away from its edge, for some looks running: its way is wrong for this ground (it goes when nobody sees)
      if (d > limits.peopleGone || np === 0 || (p.goal && !p.arrived && (p.late = (p.late || 0) + 1) > 60) || ((people.length > np || p.deep > 2) && unseen(p.x, p.z, p.y, eye, p.deep > 2 ? 30 : limits.peopleFar))) drop(people, i); }
    for (let k = first ? 160 : 6; k > 0 && lanes.length && cars.length < nc; k--) addCar(me, eye, first);
    for (let k = first ? 160 : 4 + 2 * (np - people.length); k > 0 && walks.length && people.length < np; k--) addPerson(me, eye, first);          // (the more are missing, the harder it looks for room: the number may rise at any time, see quality.people)
  }
  return { cars, people, settle, join, /** Takes someone who has arrived where they were going out of those who walk. */ leave(p) { const i = people.indexOf(p); if (i >= 0) drop(people, i); }, get lanes() { return lanes; }, get walks() { return walks; },
    /** How much of the usual number there is: 0 for nobody. */
    set share(v) { share = v; }, get share() { return share; },
    /** Into another town. With a shift, everyone who has a place in it goes on from where they are. routes: what plan() made beforehand. */
    enter(next, shift = null, routes = plan(next)) {
      town = next; lanes = routes.lanes; walks = routes.walks; held = new Map(); lamps = new Map(); lampAt = -1;
      if (!shift) { cars.length = 0; for (const p of people) p.gone = true; people.length = 0; return; }
      for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], x = c.x + shift[0], z = c.z + shift[1]; let best = null, off = 1.6; if (c.y != null) c.y += shift[2] || 0;
        // in the middle of a junction: the way through it that lies under the car
        for (const l of lanes) for (const leg of [l, ...l.next]) { const n = nearestOn(leg.track, x, z); if (n.off < off && Math.abs(turnBy(headingOf(placeOn(leg.track, n.at - 0.3), placeOn(leg.track, n.at + 0.3)), c.heading)) < 0.7) { off = n.off; best = [leg, n.at, l]; } }
        if (!best) { cars.splice(i, 1); continue; } c.legs = [best[0]]; c.s = best[1]; c.last = best[0].turn ? best[2] : null; c.stopped = false; extend(c); if (best[0].turn) { const j = best[0].junction; (held.get(j) || held.set(j, new Set()).get(j)).add(c); c.from = best[2]; } stand(c, false); }
      for (let i = people.length - 1; i >= 0; i--) { const p = people[i]; p.track = track(p.track.pts.map(q => [q[0] + shift[0], q[1] + shift[1]])); p.x += shift[0]; p.z += shift[1]; if (p.y != null) p.y += shift[2] || 0; if (Math.max(Math.abs(p.x), Math.abs(p.z)) > town.half - 3) { drop(people, i); continue; } if (p.goal) { p.goal = null; p.lane = 0; } if (p.act) p.act.lead = 0;
        let best = null, off = 1.5; for (const w of walks) { const n = nearestOn(track(w.pts), p.x, p.z); if (n.off < off) { off = n.off; best = w; } } p.way = best || { next: null, length: Infinity }; p.whole = false;
        // the way it was on was laid out on the last town's ground: here it is laid out again, on this one's pavement; whoever would now be walking down a road is not taken along
        const pts = best ? stretch(best, null, p.y ?? undefined) : [], t = pts.length > 3 ? track(pts) : null, n = t && nearestOn(t, p.x, p.z);
        if (n && n.off < 2.5) { p.track = t; p.s = n.at; p.whole = t.length > best.length * 0.8; p.dx = p.dz = 0; const a = placeOn(t, p.s), b = placeOn(t, p.s + 0.6), u = unit(a, b); p.side = Math.max(-1, Math.min(1, (p.x - a[0]) * u[1] - (p.z - a[1]) * u[0])); if (roadway(a[0] + u[1] * p.side, a[1] - u[0] * p.side)) p.side = 0; p.lane = p.side; }
        else {          // no way of this town's lies there: they keep to the stretch of their old one that is no roadway here, to and fro
          const T = p.track, deep = d => { const q = placeOn(T, d); return roadway(q[0], q[1]) && !kerbside(q[0], q[1]); }; let lo = p.s, hi = p.s; while (lo > 0.8 && !deep(lo - 0.8)) lo -= 0.8; while (hi < T.length - 0.8 && !deep(hi + 0.8)) hi += 0.8;
          if (hi - lo < 5 || deep(p.s) || (roadway(p.x, p.z) && !kerbside(p.x, p.z))) { drop(people, i); continue; } const pts = []; for (let d = lo; d < hi; d += 1.2) pts.push(placeOn(T, d)); pts.push(placeOn(T, hi)); p.track = track(pts); p.s -= lo; } }
      for (const p of people) if (p.with) { const L = p.with, n = nearestOn(L.track, p.x, p.z); if (L.gone || n.off > 2) { p.with = null; continue; } const { x, z } = p; p.track = L.track; p.way = L.way; p.whole = L.whole; p.s = n.at; p.side = L.side; keepPlace(p, x, z); }
    },
    step(dt, me, eye, first = false) { if (!town || dt <= 0) return; clock += dt; if (first || (search -= dt) <= 0) { search = 0.35; town.gates = (town.crossings?.() || []).filter(g => g.closed || g.warning || g.down); populate(me, eye, first); }
      for (let i = cars.length - 1; i >= 0; i--) if (!drive(cars[i], dt, me)) drop(cars, i); for (const p of people) walk(p, dt, me); },
    /** Whether someone stands in the way at (x, z). from: where one is now; one may always move away from whoever one touches. */
    blocks(x, z, y, from, body = 0.3) {
      for (const [list, long, half] of [[cars, 0, 0], [people, 0.02, 0.02], [town.standing || [], 0, 0]]) for (const o of list) { if (Math.abs(o.x - x) > 4 || Math.abs(o.z - z) > 4 || (y != null && (y > o.y + 1.5 || y < o.y - 2))) continue; const sin = Math.sin(o.heading), cos = Math.cos(o.heading), away = (px, pz) => hyp(Math.max(0, Math.abs((px - o.x) * sin + (pz - o.z) * cos) - (o.long || long)), Math.max(0, Math.abs((px - o.x) * cos - (pz - o.z) * sin) - (o.half || half)));
        if (away(x, z) < body && !(from && away(from.x, from.z) < body && hyp(x - o.x, z - o.z) >= hyp(from.x - o.x, from.z - o.z))) return true; }
      return false; } };
}
/** The routes of a town: worked out beforehand, while the town before it is still on screen. */
export function plan(town) { const lanes = carRoutes(town.graph, town); return { lanes, walks: walkRoutes(town.graph, town.roads, new Set(lanes.map(l => l.road))) }; }
