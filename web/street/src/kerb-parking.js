// Cars that stand along the kerb. Arithmetic only (no three.js, no DOM), so that it can be tested without a picture (tests/kerb-parking.test.ts);
// street-life.js asks it where cars may stand in a town and which of them to show near the one who plays, vehicles.js draws them, and traffic.js
// treats each as a thing in the way of cars and of whoever walks or rides.
//
// A place is offered only where a whole car fits between the kerb and the lanes cars drive in: 20 to 30 cm from the kerb, facing the way the traffic
// on its side goes, clear of every lane's path (the lanes of road-graph.js and the lines cars really follow through junctions, see carRoutes in
// traffic.js), of pedestrian crossings, bus stops, hydrants and the ways into car parks, of corners, and of the cars that stand already. A street
// too narrow for that gets none.
// Everywhere: x runs east, z south, a heading h goes (sin h, cos h), and the left of a way (dx, dz) is (dz, -dx).
import { KINDS, kindFor } from './vehicle-kinds.js';

export const KERB = {
  most: { ultra: 40, high: 24, medium: 12, low: 6 },   // how many stand within `within` metres of the one who plays, by level of quality
  lite: 4,                                              // and on a small device, whatever the level
  within: 150,
  beyond: 20,                                           // a car that stands stays until it is this much further off than that
  far: 90,                                              // further off than this a car may come or go though it is in view
  near: 8,                                              // and none comes nearer than this to the one who plays, seen or not
  gap: 0.25,                                            // between the car's side and the kerb
  path: 1.45,                                           // half the width a lane's traffic sweeps where the lane has no width of its own: a bus and a hand's breadth
  clear: 0.25,                                          // kept between a car that stands and what a lane's traffic sweeps
  line: 0.01,                                           // and between it and the line of a lane that has a width of its own (such a lane has room to spare at both sides of a car)
  corner: 7,                                            // nothing nearer than this to the end of a road, where it meets others
  crossing: 3,                                          // nor to a pedestrian crossing
  stop: 12, hydrant: 3, driveway: 2.5,                  // nor to a bus stop, a hydrant, a way into a car park (the radii of `clear`)
  apart: 0.45,                                          // nor to another car, bumper to bumper or side to side
  between: [0.7, 1.7],                                  // the room left between two neighbours along a kerb
  missing: 0.3,                                         // of the places along a kerb, this share is left empty
  kinds: ['street', 'arterial', 'lane'],                // (an alley is a way through, not a place to leave a car)
};

const hyp = Math.hypot, frac = v => v - Math.floor(v), dice = (a, b, c = 0) => frac(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453);
/** How far (x, z) is from the outline of what stands at o = { x, z, heading, long, half }: 0 inside it. */
export const away = (o, x, z) => { const sin = Math.sin(o.heading), cos = Math.cos(o.heading), dx = x - o.x, dz = z - o.z; return hyp(Math.max(0, Math.abs(dx * sin + dz * cos) - o.long), Math.max(0, Math.abs(dx * cos - dz * sin) - o.half)); };
/** Points round the outline of o, about every 0.4 m, and its middle. */
export function outline(o, step = 0.4) {
  const sin = Math.sin(o.heading), cos = Math.cos(o.heading), out = [[o.x, o.z]], at = (l, w) => out.push([o.x + sin * l + cos * w, o.z + cos * l - sin * w]);
  const nl = Math.max(1, Math.ceil(2 * o.long / step)), nw = Math.max(1, Math.ceil(2 * o.half / step));
  for (let i = 0; i <= nl; i++) { const l = -o.long + 2 * o.long * i / nl; at(l, o.half); at(l, -o.half); } for (let i = 1; i < nw; i++) { const w = -o.half + 2 * o.half * i / nw; at(o.long, w); at(-o.long, w); }
  return out;
}
/** Whether a and b are nearer to each other than `room`. */
export const touch = (a, b, room = 0) => hyp(a.x - b.x, a.z - b.z) < a.long + b.long + a.half + b.half + room && (outline(a).some(p => away(b, p[0], p[1]) < room + 1e-9) || outline(b).some(p => away(a, p[0], p[1]) < room + 1e-9));
/** Points every `step` along a line of [x, z], with the way the line runs there. */
export function along(pts, step = 0.75) {
  const out = []; let over = 0;
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, L = hyp(dx, dz); if (L < 1e-6) continue; let d = over; for (; d <= L; d += step) out.push([ax + dx * d / L, az + dz * d / L, dx / L, dz / L]); over = d - L; }
  if (pts.length > 1) { const a = pts.at(-2), b = pts.at(-1), L = hyp(b[0] - a[0], b[1] - a[1]) || 1; out.push([b[0], b[1], (b[0] - a[0]) / L, (b[1] - a[1]) / L]); }
  return out;
}
/**
 * The paths traffic takes, as lines with the half width each sweeps and the room to keep beside that: every lane of the graph (half its own width, or KERB.path where it has none) and,
 * of routes = the lanes of carRoutes, the line a car really follows along each and through each junction after it.
 */
export function lanePaths(graph, routes = []) {
  const road = new Map(graph.roads.map(r => [r.id, r])), out = [];
  for (const l of graph.lanes) if (l.center?.length > 1) { const r = road.get(l.road); out.push({ pts: l.center, half: Math.max(1.3, (r?.laneWidth || 2 * KERB.path) / 2), room: r?.laneWidth ? KERB.line : KERB.clear, road: l.road }); }
  for (const l of routes) { out.push({ pts: l.track.pts, half: KERB.path, room: KERB.clear, road: l.road }); for (const n of l.next || []) out.push({ pts: n.track.pts, half: KERB.path, room: KERB.clear, road: null }); }
  return out;
}

/**
 * Every place along the kerbs of a town where a car may stand: [{ x, z, heading, rot, long, half, kind, road, side, kerb, rank }], x, z being the car's middle.
 * town: { graph: of road-graph.js, side: 'left' | 'right' as traffic keeps, routes: the lanes of carRoutes (optional), crossings: [{ a: [x, z], b: [x, z] }],
 * clear: [{ x, z, r }] places to keep away from by r, taken: [{ x, z, heading | rot, long, half }] what stands already,
 * skip(road): roads to leave alone (a bridge, a tunnel), free(place): whether the ground there is carriageway with a kerb beside it (optional: the caller
 * knows the ground, this file only the map) }.
 */
export function* kerbSteps(town) {
  const { graph, side = 'left', routes = [], crossings = [], clear = [], taken = [], skip = null, free = null } = town, slots = [];
  const cell = 6, key = (cx, cz) => (cx + 32768) * 65536 + cz + 32768, grid = new Map(), add = (x, z, v) => { const k = key(Math.floor(x / cell), Math.floor(z / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(v); };
  let n = 0; for (const p of lanePaths(graph, routes)) { for (const [x, z] of along(p.pts, 0.5)) add(x, z, { x, z, r: p.half + p.room }); if (++n % 12 === 0) yield 'kerb lanes'; }
  for (const c of crossings) for (const [x, z] of along([c.a, c.b], 0.4)) add(x, z, { x, z, r: KERB.crossing });
  for (const c of clear) add(c.x, c.z, { x: c.x, z: c.z, r: c.r });
  yield 'kerb lanes';
  const reach = Math.max(KERB.stop, ...clear.map(c => c.r)) + 4, span = Math.ceil(reach / cell);
  const stands = taken.map(t => ({ ...t, heading: t.heading ?? t.rot ?? 0 }));
  const blocked = o => { const cx = Math.floor(o.x / cell), cz = Math.floor(o.z / cell);
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) for (const p of grid.get(key(cx + i, cz + j)) || []) if (away(o, p.x, p.z) < p.r) return true;
    return stands.some(t => touch(o, t, KERB.apart)) || slots.some(t => touch(o, t, KERB.apart)); };
  for (const r of graph.roads) {
    if (!KERB.kinds.includes(r.kind) || !(r.length > 2 * KERB.corner + 4) || r.center.length < 2 || skip?.(r)) continue;
    const line = along(r.center, 0.5), n = line.length, salt = dice(r.center[0][0], r.center[0][1]);
    for (const s of [1, -1]) {                                              // s: 1 the kerb on the left of the way the road was drawn, -1 that on its right
      const flow = r.oneway ? (r.lanesForward || !r.lanesBackward ? 1 : -1) : side === 'right' ? -s : s;      // where traffic keeps right, what comes along the left kerb comes the other way
      let d = KERB.corner + dice(salt, s, 1) * 5;
      for (let turn = 0; d < r.length - KERB.corner && turn < 400; turn++) {
        const h = dice(salt * 91.7 + turn, s, 2); let o = null, bent = false, long = 2;
        for (const kind of [kindFor(h, 'sedan'), 'compact']) {              // (where the one that came does not fit between kerb and lane, a small car may)
          const k = KINDS[kind], size = k.scale || 1, half = k.half * size, mid = d + (long = k.long * size); if (mid + long > r.length - KERB.corner) break;
          const at = line[Math.min(n - 1, Math.round(mid / 0.5))], a = line[Math.min(n - 1, Math.round((mid - long) / 0.5))], b = line[Math.min(n - 1, Math.round((mid + long) / 0.5))], off = s * (r.width / 2 - KERB.gap - half);
          bent = Math.abs(a[2] * b[3] - a[3] * b[2]) > 0.06; if (bent || dice(at[0], at[1], 4) < KERB.missing) break;      // (a car does not stand round a bend; and some places are empty)
          const c = { x: at[0] + at[3] * off, z: at[1] - at[2] * off, heading: Math.atan2(at[2] * flow, at[3] * flow), long, half, kind, road: r.id, side: s, kerb: [at[3] * s, -at[2] * s], rank: dice(at[0], at[1], 3), next: mid + long + KERB.between[0] + dice(at[0], at[1], 5) * (KERB.between[1] - KERB.between[0]) };   // (kerb: the way from the car to its kerb)
          c.rot = c.heading; if (!blocked(c) && (!free || free(c))) { o = c; break; }
          yield 'kerb';
        }
        yield 'kerb';
        if (!o) { d += bent ? 2 : 2 * long + 1; if (d + 2 > r.length - KERB.corner) break; continue; }
        slots.push(o); d = o.next; delete o.next;
      }
    }
  }
  return slots;
}

/** The same in one go. kerbSteps does it in pieces of a few places each (a job for between the frames, see ready in play.js) and returns the places at its end. */
export function kerbSlots(town) { const job = kerbSteps(town); for (;;) { const r = job.next(); if (r.done) return r.value; } }

/** Of the places, those that stand when one arrives: the first `most` by their rank among those within `within` of (x, z). */
export function chooseSlots(slots, x, z, most, within = KERB.within) {
  return slots.filter(o => hyp(o.x - x, o.z - z) <= within).sort((a, b) => a.rank - b.rank).slice(0, Math.max(0, most));
}
/**
 * Those that stand as one moves on. shown: those that stood before; (x, z): where the one who plays is; sees(place): whether it is in view.
 * A car stays until it is far away (KERB.within and KERB.beyond more); where the level of quality has fallen, those out of sight or far off go first and the
 * rest stay until they are. A new car comes only out of sight and not beside the one who plays, or further off than KERB.far: nothing comes or goes in plain view.
 */
export function keepSlots(shown, slots, x, z, most, sees = () => true) {
  const d = o => hyp(o.x - x, o.z - z), unseen = o => d(o) > KERB.far || !sees(o); let kept = shown.filter(o => d(o) <= KERB.within + KERB.beyond);
  if (kept.length > most) { const go = new Set(kept.filter(unseen).sort((a, b) => d(b) - d(a)).slice(0, kept.length - most)); kept = kept.filter(o => !go.has(o)); }
  if (kept.length < most) { const have = new Set(kept); kept = kept.concat(slots.filter(o => !have.has(o) && d(o) <= KERB.within && d(o) > KERB.near && unseen(o)).sort((a, b) => a.rank - b.rank).slice(0, most - kept.length)); }
  return kept.length === shown.length && kept.every((o, i) => o === shown[i]) ? shown : kept;
}
/** How many stand near, for a level of quality ('ultra' … 'low') and a small device. */
export const kerbMost = (level, lite = false) => { const n = KERB.most[level] ?? KERB.most.medium; return lite ? Math.min(n, KERB.lite) : n; };
