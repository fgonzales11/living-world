// What of the map gives way to the Boardwalk's own model: the station building and the block under the east turn, which the map draws as
// solid boxes over the coaster's track, are taken out; what stands beside the track is cut back to leave the trains room; and the
// heights of the buildings about it, which the map only guesses at, are the surveyed ones.
import { BOARDWALK } from './data.js';
import { CLEAR, FRONT, nearTrack } from './parts.js';
import { trackAt, LENGTH } from './track.js';

const GONE = new Set(BOARDWALK.replaces), [LAT, LON] = BOARDWALK.at;
/** Where BOARDWALK.at lies in a frame about `lat`, `lon`: [x, z] in metres; null where the Boardwalk is too far off to matter. */
export function boardwalkIn(lat, lon, reach = 1500) {
  const p = lat * Math.PI / 180, mLat = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), mLon = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
  const x = (LON - lon) * mLon, z = -(LAT - lat) * mLat; return Math.abs(x) < reach && Math.abs(z) < reach ? [x, z] : null;
}
export const replaced = id => GONE.has(String(id));
/** The surveyed height of a building the map has another one for, or null. */
export const surveyed = id => BOARDWALK.heights[id] ?? null;

const BOX = [94, 273, -92, -19];   // no part of the track lies outside this: x0, x1, z0, z1
const inside = (x, z, ring) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) is = !is; } return is; };
/** How much of an outline (x, z about BOARDWALK.at) lies in the trains' way, 0 to 1. */
export function share(ring) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (x1 < BOX[0] || x0 > BOX[1] || z1 < BOX[2] || z0 > BOX[3]) return 0; const step = Math.max(0.5, Math.min(1.5, (x1 - x0) / 8, (z1 - z0) / 8)); let all = 0, hit = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) if (inside(x, z, ring)) { all++; if (nearTrack(x, z, CLEAR)) hit++; } return all ? hit / all : 0;
}
/** The outline with whatever of it stands nearer the track than CLEAR pushed back, or the ring itself where nothing does. */
export function cutBack(ring) {
  const near = (x, z) => nearTrack(x, z, CLEAR); let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x / ring.length; cz += z / ring.length; }
  const out = []; let moved = false;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 1.5)); let touched = false; for (let k = 0; k <= n; k++) touched ||= near(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
    if (!touched) { out.push(a); continue; } moved = true;
    for (let k = 0; k < n; k++) out.push(back(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, cx, cz)); if (n > 0 && !near(...b)) continue; }
  return moved ? out : ring;
}
function back(x, z, cx, cz) {
  if (!nearTrack(x, z, CLEAR)) return [x, z]; const room = CLEAR + 0.1;
  for (let turn = 0; turn < 4 && nearTrack(x, z, CLEAR); turn++) { let d = Infinity, px = 0, pz = 0; for (let s = 0; s < LENGTH; s += 0.5) { const p = trackAt(s).p, q = Math.hypot(p[0] - x, p[2] - z); if (q < d) { d = q; px = p[0]; pz = p[2]; } }
    let ux = x - px, uz = z - pz; if (d < 0.05 || ux * (cx - px) + uz * (cz - pz) < 0) { ux = cx - px; uz = cz - pz; } const l = Math.hypot(ux, uz) || 1; x = px + ux / l * room; z = pz + uz / l * room; }
  return [x, z];
}
/** Whether a tree at x, z would stand in the coaster or its station's front. */
export const inTheWay = (x, z) => { if (nearTrack(x, z, 3.2)) return true; const dx = FRONT.b[0] - FRONT.a[0], dz = FRONT.b[1] - FRONT.a[1], l = Math.hypot(dx, dz), u = ((x - FRONT.a[0]) * dx + (z - FRONT.a[1]) * dz) / l, v = ((x - FRONT.a[0]) * dz - (z - FRONT.a[1]) * dx) / l; return u > -1.5 && u < l + 1.5 && v > -4 && v < FRONT.deep + 1.5; };

/**
 * One building of the map, as the Boardwalk leaves it: false where it goes; otherwise its height is put right in `props` and its outline
 * handed to `write` where that is cut back. `rings` is its outline in the frame whose Boardwalk lies at `at` (boardwalkIn).
 */
export function amend(props, id, rings, at, write = () => {}) {
  if (replaced(id)) return false; const h = surveyed(id); if (h != null) props.height = h;
  const local = rings[0].map(([x, z]) => [x - at[0], z - at[1]]), much = share(local); if (much > 0.2) return false;
  if (much > 0 || local.some(([x, z]) => nearTrack(x, z, CLEAR))) { const cut = cutBack(local); if (cut !== local) write(cut.map(([x, z]) => [x + at[0], z + at[1]])); } return true;
}
