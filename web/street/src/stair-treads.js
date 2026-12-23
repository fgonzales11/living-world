// The treads of a bridge that climbs in steps, as over the canals of Venice: broad and shallow, every one of a flight as high as the next, 12 to 16 cm. A flight runs as far as
// the deck keeps climbing (or falling) by more than a ramp would. Depends on neither the DOM nor three.js.
const RISER = 0.14, FOOT = new Set(['footpath', 'steps', 'promenade']);

/** How steep a stretch of this bridge must be to have steps (height by length); none on a deck for wheels. */
export const stepsFrom = bridge => bridge.landmark || !FOOT.has(bridge.kind) ? Infinity : bridge.kind === 'steps' ? 0.08 : 0.15;
/** points: [x, z, height] along the deck. Gives [{ x, z, y, dx, dz, half, riser, nose }]: the middle and the top of each tread, its direction and half its depth, the height of its step, and at which end its edge is (1 or -1 along the direction, 0: none in this piece). */
export function treads(points, from) {
  const out = [], slope = points.map((p, i) => { if (!i) return 0; const q = points[i - 1], l = Math.hypot(p[0] - q[0], p[1] - q[1]), s = l > 0.01 ? (p[2] - q[2]) / l : 0; return Math.abs(s) > from ? s : 0; });
  for (let a = 1; a < points.length; a++) { if (!slope[a]) continue; let b = a; while (b + 1 < points.length && slope[b + 1] * slope[a] > 0) b++;
    const up = Math.sign(slope[a]), low = up > 0 ? points[a - 1][2] : points[b][2], rise = Math.abs(points[b][2] - points[a - 1][2]), n = Math.max(1, Math.round(rise / RISER)), r = rise / n;
    for (let i = a; i <= b; i++) { const p = points[i - 1], q = points[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, h0 = p[2] - low, h1 = q[2] - low, lo = Math.min(h0, h1), hi = Math.max(h0, h1);
      for (let k = Math.floor(lo / r + 1e-6); k * r < hi - 1e-6; k++) { const u0 = (Math.max(lo, k * r) - h0) / (h1 - h0), u1 = (Math.min(hi, (k + 1) * r) - h0) / (h1 - h0), m = (u0 + u1) / 2 * l;
        out.push({ x: p[0] + dx * m, z: p[1] + dz * m, y: low + (k + 1) * r, dx, dz, half: Math.abs(u1 - u0) * l / 2, riser: r, nose: k * r >= lo - 1e-6 ? -up : 0 }); } }
    a = b; }
  return out;
}
