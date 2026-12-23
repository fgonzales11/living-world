// Stairs. A path too steep to walk up gets a flight of steps, and the steps that the map does mark, once a pattern painted on a slope, are built as well: treads and
// risers between two low walls, with a rail beside a long flight. planFlights evens a steep stretch of path out (used by surface.js, before the ground is laid to it),
// findFlights gives the stairs as the ground came out, stairs.js draws them. Depends on neither the DOM nor three.js.
const STEEP = 0.19;

/** p: a path's profile ({ xs, zs, hs, ss }). Where it climbs more than one in five its steep stretch becomes one even slope from the foot of it to the top. Returns the stretches: [from, to] by point. */
export function planFlights(p) {
  const { hs, ss } = p, N = hs.length, out = []; if (N < 4) return out;
  const g = hs.map((_, k) => { const a = Math.max(0, k - 2), b = Math.min(N - 1, k + 2); return (hs[b] - hs[a]) / ((ss[b] - ss[a]) || 1); });
  for (let k = 0; k < N; k++) { if (Math.abs(g[k]) < STEEP) continue; const s = Math.sign(g[k]); let j = k, last = k; while (j < N && ss[j] - ss[last] < 2.5 && g[j] * s > -0.04) { if (g[j] * s >= STEEP) last = j; j++; } if (ss[last] - ss[k] >= 1.8 && Math.abs(hs[last] - hs[k]) > 0.4) { out.push([k, last]); const a = hs[k], b = hs[last]; for (let m = k + 1; m < last; m++) hs[m] = a + (b - a) * (ss[m] - ss[k]) / (ss[last] - ss[k]); } k = Math.max(k, last); }
  return out;
}

/** The flights as they lie: { points: [x, z, height], width }. */
export function findFlights(scene, planned, heightAt, wet, half) {
  const out = [], put = (road, line) => { const points = []; const done = () => { if (points.length > 2 && Math.abs(points.at(-1)[2] - points[0][2]) > 0.3) out.push({ points: points.splice(0), width: Math.max(1.2, road.width) }); points.length = 0; };
    let way = 0; for (const [x, z] of line) { if (Math.abs(x) > half - 1 || Math.abs(z) > half - 1 || wet.at(x, z)) { done(); way = 0; continue; } const h = heightAt(x, z), q = points.at(-1), g = q ? (h - q[2]) / (Math.hypot(x - q[0], z - q[1]) || 1) : 0, now = Math.abs(g) > 0.1 ? Math.sign(g) : 0;
      if (q && (!now || way && now !== way)) { done(); way = 0; } if (q && now) way = now; points.push([x, z, h]); if (!now && points.length > 1) points.splice(0, points.length - 1); } done(); };
  for (const r of scene.roads) if (r.kind === 'steps' && !r.bridge && r.points.length > 1) { const line = []; for (let i = 1; i < r.points.length; i++) { const [a, b] = [r.points[i - 1], r.points[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L)); for (let j = i > 1 ? 1 : 0; j <= m; j++) line.push([a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m]); } put(r, line); }
  for (const { p, runs } of planned) for (const [a, b] of runs) put(p.road, p.xs.slice(a, b + 1).map((x, k) => [x, p.zs[a + k]]));
  return out;
}
