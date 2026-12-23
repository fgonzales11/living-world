// Where a park's benches and play equipment stand. Each square of the map is built afresh around whoever walks, and a park that lies on its edge is cut
// differently every time; so nothing here is counted from the park's own middle or size. Every place is a point of one lattice counted from the common
// origin of all squares (scene.origin), taken or left by its own number: the same bench stands in the same place in every square that shows it.
import { hash2, rng, pointInPolygon } from './geo.js';

const CELL = 9, STEP = 1.5, SHARE = 0.22, NEAR = 1.4, FAR = 4.5;   // one bench in about 40 m of edge, 1.4 to 4.5 m in from it

/** The nearest point of a park's outline, [distance, x, z]. An edge that runs along the square's own border is where the map was cut, not where the park ends. */
export function outline(x, z, ring, half = Infinity) {
  let best = [Infinity, x, z]; const cut = (a, b) => Math.abs(Math.abs(a) - half) < 0.6 && Math.abs(a - b) < 0.05;
  for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]; if (cut(ax, bx) || cut(az, bz)) continue;
    const ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2)), px = ax + t * ux, pz = az + t * uz, d = Math.hypot(x - px, z - pz); if (d < best[0]) best = [d, px, pz]; }
  return best;
}
const box = ring => ring.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [Infinity, Infinity, -Infinity, -Infinity]);

/** Benches round the edge of a park (rings, the first its outline), looking in. fits(x, z, rot) says whether one has room. Returns [{ x, z, rot }]. */
export function benchPlaces(rings, half, origin, fits) {
  const ring = rings[0], [x0, z0, x1, z1] = box(ring), [ox, oz] = origin || [0, 0], out = [], n = CELL / STEP, lo = (a, o) => Math.floor((Math.max(a, -half) + o) / CELL), hi = (a, o) => Math.floor((Math.min(a, half) + o) / CELL);
  for (let j = lo(z0, oz); j <= hi(z1, oz); j++) for (let i = lo(x0, ox); i <= hi(x1, ox); i++) {
    if (hash2(i + 0.3, j + 0.7) / 2 ** 32 >= SHARE || outline((i + 0.5) * CELL - ox, (j + 0.5) * CELL - oz, ring, half)[0] > FAR + CELL * 0.71) continue;
    const spots = []; for (let k = 0; k < n * n; k++) { const u = i * n + k % n, v = j * n + Math.floor(k / n); spots.push([hash2(u, v), (u + 0.5) * STEP - ox, (v + 0.5) * STEP - oz]); }
    for (const [, x, z] of spots.sort((a, b) => a[0] - b[0])) { if (!pointInPolygon(x, z, rings)) continue; const [d, ex, ez] = outline(x, z, ring, half); if (d < NEAR || d > FAR) continue;
      const rot = Math.atan2(x - ex, z - ez); if (out.some(b => Math.hypot(b.x - x, b.z - z) < 3.2) || !fits(x, z, rot)) continue; out.push({ x, z, rot }); break; }
  }
  return out;
}
/** The first place with room for one thing (salt: which) inside a playground, at least `edge` metres from its outline; square with the map, near enough. */
export function playPlace(rings, half, origin, edge, salt, fits) {
  const ring = rings[0], [x0, z0, x1, z1] = box(ring), [ox, oz] = origin || [0, 0], spots = []; let tries = 0;
  for (let v = Math.ceil((Math.max(z0, -half) + oz) / STEP); v * STEP - oz < Math.min(z1, half); v++) for (let u = Math.ceil((Math.max(x0, -half) + ox) / STEP); u * STEP - ox < Math.min(x1, half); u++) spots.push([hash2(u + salt * 0.1, v), u * STEP - ox, v * STEP - oz]);
  for (const [h, x, z] of spots.sort((a, b) => a[0] - b[0])) { if (!pointInPolygon(x, z, rings)) continue; if (++tries > 1500) break; if (outline(x, z, ring, half)[0] < edge) continue;
    const r = rng(h), rot = Math.round(r() * 4) * Math.PI / 2 + (r() - 0.5) * 0.3; if (fits(x, z, rot)) return { x, z, rot }; }
  return null;
}
