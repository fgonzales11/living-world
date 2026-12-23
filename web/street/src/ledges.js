// A step in a carriageway: where the heights of two ways meet on the ground's grid (a road beside another a metre lower, a path that comes out on a street), a hand's height
// was left from one metre to the next, away from any junction that would have eased it. This finds those places, for easeJunctions. Depends on neither the DOM nor three.js.
import { walkPolyline } from './geo.js';

const STEP = 0.07, DRIVEN = new Set(['lane', 'street', 'arterial', 'alley']);   // metres in one metre, more than the slope of the road around it
/** Where a driven road on the ground steps up or down: [[x, z], …]. at(x, z): the height of the ground there. */
export function* ledges(roads, at, half) {
  const found = [];
  for (const [i, r] of roads.entries()) { if (!DRIVEN.has(r.kind) || r.bridge) continue; if (i % 20 === 0) yield 'surface ledges';
    const P = walkPolyline(r.points, 1).filter(p => Math.max(Math.abs(p[0]), Math.abs(p[1])) < half - 1), d = []; for (let k = 1; k < P.length; k++) d.push(at(P[k][0], P[k][1]) - at(P[k - 1][0], P[k - 1][1]));
    for (let k = 0; k < d.length; k++) { if (Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) > 1.6) continue; const near = d.slice(Math.max(0, k - 5), k + 6).sort((a, b) => a - b); if (Math.abs(d[k] - near[near.length >> 1]) > STEP) found.push([P[k][0], P[k][1]]); } }
  return found;
}
