// The same thing at the same place in every square. The live map builds each square of the town afresh round whoever walks, and swaps it in while they
// look: whatever is counted from the square's own middle, from where its edge cuts a road or a shore, or from the order things come in, changes under
// their eyes. What is invented here is counted from scene.origin instead (where the square's middle lies on the ground all squares share). A town that
// is not part of a larger map has no origin, and keeps its old numbers: `old` says which. (Along a road: walkEven in geo.js; in a park: park-things.js.)
import { hash2, walkPolyline } from './geo.js';

/** Numbers for what stands at a place, told apart to 1 / fine metres: (x, z) => a whole number. */
export const placeNumber = (origin, old = hash2, fine = 1) => (origin ? (x, z) => hash2(Math.round((x + origin[0]) * fine) / 10, Math.round((z + origin[1]) * fine) / 10) : old);
/** The points of one lattice, `cell` metres apart, from -edge to edge: [[coordinate in the square, number on the common lattice], ...]. k: 0 for x, 1 for z. */
export const lattice = (origin, k, cell, edge) => { const o = origin[k], out = []; for (let i = Math.ceil((o - edge) / cell); i * cell - o < edge; i++) out.push([i * cell - o, i]); return out; };
/** Of things of one kind (with x and z) those that keep `apart` metres: each gives way to any nearer than that with a lower number, so the order they come in does not matter. */
export const keepApart = (list, apart, number) => { const n = list.map(q => number(q.x, q.z)); return list.filter((q, i) => !list.some((p, j) => n[j] < n[i] && Math.hypot(p.x - q.x, p.z - q.z) < apart)); };

const GAP = 2.1, LEAST = 0.4;
/**
 * walkPolyline for the outline of a water, which each square cuts differently: every stretch has its points where it crosses the lines of one lattice (those
 * across its longer way, so that a point is as true as the map's outline is), and a corner is a point too where two would otherwise be more than GAP
 * apart. Returns [x, z, dx, dz, distance]; the points are step to 1.41 steps apart.
 */
export function walkShore(line, step, origin, start) {
  if (!origin) return walkPolyline(line, step, start); step = Math.min(step, 1.4);
  const out = []; let gone = 0, last = -Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], ex = line[i][0] - ax, ez = line[i][1] - az, len = Math.hypot(ex, ez); if (!len) continue;
    const dx = ex / len, dz = ez / len, k = Math.abs(dx) >= Math.abs(dz) ? 0 : 1, d = k ? dz : dx, from = (line[i - 1][k] + origin[k]) * Math.sign(d) / step, by = step / Math.abs(d), put = t => { out.push([ax + dx * t, az + dz * t, dx, dz, gone + t]); last = gone + t; };
    let t = (Math.ceil(from) - from) * by;
    if (gone + Math.min(t, len) - last > GAP) put(0);
    for (; t <= len; t += by) if (gone + t - last >= LEAST) put(t);
    gone += len;
  }
  return out;
}

/** Every stretch of a line by its two ends, as walkPolyline gives points: [x, z, dx, dz]. The bank of a stream runs beside these, wherever the stream is cut. */
export const bothEnds = line => line.flatMap(([x, z], i) => { const a = line[i - 1]; if (!i) return []; const l = Math.hypot(x - a[0], z - a[1]); return l ? [[...a.slice(0, 2), (x - a[0]) / l, (z - a[1]) / l], [x, z, (x - a[0]) / l, (z - a[1]) / l]] : []; });

/** The clock of the traffic lights runs on from one square into the next: they do not start their round again under the eyes of whoever waits at one. */
export const lights = { at: 0 };
