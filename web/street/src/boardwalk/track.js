// The Giant Dipper's track and timetable: where the rails run, how they lean, and where a train is at any moment. Only arithmetic.
//
// Metres about BOARDWALK.at: x east, y up (over the sea, NAVD88), z south, the way the street view and the map both lay out the ground.
import { BOARDWALK } from './data.js';

const G = 9.81, T = BOARDWALK.track, N = T.length;
export const LENGTH = BOARDWALK.length, MARKS = BOARDWALK.marks;
/** A car's half width with the arms of those in it, and how high above the rails a rider reaches: nothing may stand inside this. */
export const ROOM = { side: 1.02, high: 2.1 };
export const TRAIN = { cars: 6, pitch: 2.42, rows: 2 };
const HALF = TRAIN.cars * TRAIN.pitch / 2;
export const wrap = s => ((s % LENGTH) + LENGTH) % LENGTH;

const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const dr = (a, b, c, d, t) => 0.5 * ((c - a) + 2 * (2 * a - 5 * b + 4 * c - d) * t + 3 * (3 * b - a - 3 * c + d) * t * t);
/** The track `s` metres along: p the middle between the rail heads, f forward, r to the right, u up out of the track; all unit vectors. */
export function trackAt(s, out = {}) {
  const k = wrap(s) / LENGTH * N, i = Math.floor(k), t = k - i, a = T[(i + N - 1) % N], b = T[i % N], c = T[(i + 1) % N], d = T[(i + 2) % N];
  const p = [cr(a[0], b[0], c[0], d[0], t), cr(a[2], b[2], c[2], d[2], t), -cr(a[1], b[1], c[1], d[1], t)];
  let fx = dr(a[0], b[0], c[0], d[0], t), fy = dr(a[2], b[2], c[2], d[2], t), fz = -dr(a[1], b[1], c[1], d[1], t); const l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
  const h = Math.hypot(fx, fz), bank = b[3] + (c[3] - b[3]) * t, cb = Math.cos(bank), sb = Math.sin(bank);
  // level: right = f x up; the bank lifts the left side
  const rx = -fz / h, rz = fx / h, ux = -fy * fx / h, uy = h, uz = -fy * fz / h;
  out.p = p; out.f = [fx, fy, fz]; out.r = [rx * cb - ux * sb, -uy * sb, rz * cb - uz * sb]; out.u = [ux * cb + rx * sb, uy * cb, uz * cb + rz * sb]; out.bank = bank; return out;
}
/** A point beside the track: `side` metres to the right of its middle and `up` above the rails. */
export function beside(s, side, up, at = trackAt(s)) { return [0, 1, 2].map(i => at.p[i] + at.r[i] * side + at.u[i] * up); }

// ---- What stands in the trains' way
const STEP = 0.4, CELL = 3, cells = new Map(), samples = [];
for (let s = 0; s < LENGTH; s += STEP) { const a = trackAt(s); a.s = s; samples.push(a); const key = Math.floor(a.p[0] / CELL) + ',' + Math.floor(a.p[2] / CELL); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(a); }
/** The place along the track where a point would be struck by a train (or null). `grow` is the half thickness of what stands there. */
export function struckAt(x, y, z, grow = 0, tube = false) {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const a of cells.get(i + ',' + j) || []) {
    const dx = x - a.p[0], dy = y - a.p[1], dz = z - a.p[2]; if (Math.abs(dx * a.f[0] + dy * a.f[1] + dz * a.f[2]) > STEP * 0.75) continue;
    const side = dx * a.r[0] + dy * a.r[1] + dz * a.r[2], up = dx * a.u[0] + dy * a.u[1] + dz * a.u[2];
    if (tube && inTunnel(a.s) && Math.abs(side) < 1.5 + grow && up > -0.55 - grow && up < 2.8 + grow) return a.s;   // (nor may a timber come through the tunnel's boards)
    if (Math.abs(side) < ROOM.side + grow && up > 0.02 && up < ROOM.high + grow) return a.s;
  }
  return null;
}
/** Whether a beam from a to b, `grow` thick each way, is clear of every train. */
export function clear(a, b, grow = 0.06, tube = false) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.22));
  for (let i = 0; i <= n; i++) { const t = i / n; if (struckAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, grow, tube) != null) return false; }
  return true;
}
/** Metres from a point on the ground to the middle of the nearest track above it. */
export function trackNear(x, z) { let d = Infinity; for (const a of samples) d = Math.min(d, (a.p[0] - x) ** 2 + (a.p[2] - z) ** 2); return Math.sqrt(d); }

// ---- The ride: a chain up the lift, then the hills alone, then the brakes
/** Metres and seconds. The chain's pace is the ride's own (about seven feet a second); the drag is set so that a lap takes what the real one does, 1 minute 52. */
export const RIDE = { chain: 2.1, creep: 2.7, stand: 34, roll: 0.0125, air: 0.00058, brake: 3.2 };
const STOP = (MARKS.station[0] + MARKS.station[1]) / 2, DS = 0.25, M = Math.round(LENGTH / DS), dsx = LENGTH / M;
const heightOf = s => { let y = 0; for (let i = 0; i < TRAIN.cars; i++) y += trackAt(s + (i - (TRAIN.cars - 1) / 2) * TRAIN.pitch).p[1]; return y / TRAIN.cars; };
const timetable = (() => {
  const v = new Float64Array(M + 1), t = new Float64Array(M + 1), y = Float64Array.from({ length: M + 1 }, (_, i) => heightOf(STOP + i * dsx)); let e = 0.04;
  const lift = [LENGTH - STOP + MARKS.lift[0] - 4, LENGTH - STOP + MARKS.lift[1]];
  for (let i = 0; i <= M; i++) {
    const s = i * dsx; v[i] = Math.sqrt(e); if (i === M) break;
    let next = e + 2 * G * (y[i] - y[i + 1]) - 2 * dsx * (RIDE.roll * G + RIDE.air * e);
    const chain = s > lift[0] && s < lift[1];
    if (chain) next = Math.max(next, Math.min(RIDE.chain ** 2, e + 1.2 * dsx));   // the dog takes hold of the chain, which goes at its own pace
    else if (s < lift[0]) next = Math.max(next, Math.min(RIDE.creep ** 2, e + 0.9 * dsx));   // pushed off out of the station
    else next = Math.max(next, 4);
    e = Math.min(next, 0.0016 + 2 * RIDE.brake * Math.max(0, LENGTH - s - dsx) * (s > LENGTH - 45 ? 0.6 : 1));
  }
  for (let i = 1; i <= M; i++) t[i] = t[i - 1] + 2 * dsx / (v[i] + v[i - 1]);
  return { v, t };
})();
/** Seconds from the platform round to the platform, and from one departure to the train's next. */
export const LAP = timetable.t[M], CYCLE = LAP + RIDE.stand;
/** Where a train is `clock` seconds after it left the platform: { s, v, riding }. */
export function trainAt(clock) {
  const c = ((clock % CYCLE) + CYCLE) % CYCLE; if (c >= LAP) return { s: STOP, v: 0, riding: false, left: CYCLE - c };
  const t = timetable.t; let lo = 0, hi = M; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= c) lo = m; else hi = m; }
  const k = (c - t[lo]) / (t[hi] - t[lo]); return { s: wrap(STOP + (lo + k) * dsx), v: timetable.v[lo] + (timetable.v[hi] - timetable.v[lo]) * k, riding: true, left: LAP - c };
}
export const speedAt = s => timetable.v[Math.round(wrap(s - STOP) / dsx)];
export const inTunnel = s => { const d = wrap(s - MARKS.tunnel[0]); return d < MARKS.tunnel[1] - MARKS.tunnel[0]; };
export const inStation = s => { const d = wrap(s - MARKS.station[0]); return d < MARKS.station[1] - MARKS.station[0]; };
export const onLift = s => { const w = wrap(s); return w > MARKS.lift[0] && w < MARKS.lift[1]; };
