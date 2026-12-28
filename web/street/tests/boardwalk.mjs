// The Giant Dipper (src/boardwalk): the trains get round, nothing stands in their way, and what the map draws there is cleared.
import assert from 'node:assert/strict';
import { BOARDWALK } from '../src/boardwalk/data.js';
import { CYCLE, LAP, LENGTH, MARKS, TRAIN, beside, speedAt, struckAt, trackAt, trainAt } from '../src/boardwalk/track.js';
import { PASSAGE, STUFF, parts, surveyedGround } from '../src/boardwalk/parts.js';
import { amend, boardwalkIn, cutBack, share } from '../src/boardwalk/clearing.js';

// ---- the track is a closed one of the real length, with the real lift hill
assert(Math.abs(LENGTH - 805) < 10, `the track is 805 m long, here ${LENGTH}`);
let least = 99, most = -99, last = trackAt(LENGTH - 0.5); for (let s = 0; s < LENGTH; s += 0.5) { const t = trackAt(s); least = Math.min(least, t.p[1]); most = Math.max(most, t.p[1]);
  assert(Math.hypot(...[0, 1, 2].map(i => t.p[i] - last.p[i])) < 0.75, `a gap in the track at ${s}`); assert(t.f[0] * last.f[0] + t.f[1] * last.f[1] + t.f[2] * last.f[2] > 0.985, `a kink in the track at ${s}`);
  assert(Math.abs(t.f[0] * t.r[0] + t.f[1] * t.r[1] + t.f[2] * t.r[2]) < 1e-6 && t.u[1] > 0.6); assert(t.p[1] > surveyedGround(t.p[0], t.p[2]) + 0.05, `the track goes into the ground at ${s}`); last = t; }
assert(most > 25 && most - least > 19);
// ---- the timetable: every hill is climbed, no train catches the other
assert(LAP > 95 && LAP < 125, `a lap takes ${LAP} s`); let fast = 0; for (let s = 0; s < LENGTH; s++) { const on = s > MARKS.lift[1] + 5 && s < MARKS.station[0] - 30; fast = Math.max(fast, speedAt(s)); if (on) assert(speedAt(s) > 3, `a train all but stops at ${s}`); } assert(fast > 17 && fast < 25);
let before = trainAt(0).s; for (let c = 0; c < CYCLE; c += 0.1) { const a = trainAt(c), b = trainAt(c + CYCLE / 2), gap = Math.min((a.s - b.s + LENGTH) % LENGTH, (b.s - a.s + LENGTH) % LENGTH), on = (a.s - before + LENGTH) % LENGTH; assert(gap > TRAIN.cars * TRAIN.pitch + 8, `the trains meet at ${c}`); assert(on < 2.5, `a leap at ${c}`); before = a.s; }
// ---- nobody is struck: not by a lower or a neighbouring track, not by anything it is built of
for (let s = 0; s < LENGTH; s += 0.5) for (const [side, up] of [[-0.75, 0.2], [0.75, 0.2], [0, 1.5], [-0.45, 1.5], [0.45, 1.5]]) { const hit = struckAt(...beside(s, side, up), -0.28); if (hit != null) assert(Math.min(Math.abs(hit - s), LENGTH - Math.abs(hit - s)) < 4, `trains at ${s} and ${hit} would touch`); }
for (const fine of [1, 0.5]) { const made = parts(surveyedGround, fine); assert(made.beams.length > 5000);
  for (const { a, b, k } of made.beams) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.15); for (let i = 0; i <= n; i++) { const p = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * i / n), at = struckAt(...p, -0.02); assert(at == null, `${STUFF[k]} at ${p.map(v => v.toFixed(1))} would strike a train at ${at}`); assert(p.every(Number.isFinite)); } }
  // the footpath under the high track stays open
  for (const s of made.solids.slice(0, -1)) for (let i = 0; i <= 20; i++) { const j = i / 20 * (PASSAGE.length - 1), q = Math.min(PASSAGE.length - 2, Math.floor(j)), x = PASSAGE[q][0] + (PASSAGE[q + 1][0] - PASSAGE[q][0]) * (j - q), z = PASSAGE[q][1] + (PASSAGE[q + 1][1] - PASSAGE[q][1]) * (j - q), dx = s[2] - s[0], dz = s[3] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz))); assert(Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t) > s[4] * 0.3, 'the footpath is shut'); } }
// ---- the map's buildings: those over the track go, one beside it is cut back, the rest get their surveyed height
const at = boardwalkIn(36.9643, -122.0161), box = (x0, z0, x1, z1) => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x + at[0], z + at[1]])];
assert(boardwalkIn(37.77, -122.42) === null); for (const id of BOARDWALK.replaces) assert.equal(amend({ height: 9 }, id, box(0, 0, 5, 5), at), false);
assert.equal(amend({}, 'a building over the west turn that the map does not have today', box(92, -44, 124, -18), at), false);
{ const p = { height: 24.1 }, id = Object.keys(BOARDWALK.heights)[0]; assert.equal(amend(p, id, box(-300, 0, -290, 9), at), true); assert.equal(p.height, BOARDWALK.heights[id]); }
{ const s = trackAt(100), z = s.p[2] + 1.2, ring = [[s.p[0] - 9, z], [s.p[0] + 9, z], [s.p[0] + 9, z + 14], [s.p[0] - 9, z + 14]], cut = cutBack(ring); assert(share(ring) > 0 && share(cut) === 0, 'what stands beside the track is cut back'); }
{ const far = [[0, 0], [9, 0], [9, 9]]; assert.equal(cutBack(far), far); }
console.log(`boardwalk: ${Math.round(LENGTH)} m of track, a lap in ${Math.round(LAP)} s, at most ${Math.round(fast * 3.6)} km/h, nothing in the way`);
