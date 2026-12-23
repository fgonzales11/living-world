// The ground under a bridge stays under it. A deck runs in one even line from end to end, the land beneath it does not: where a flyover begins on a hillside, or where the
// bank comes out to a bridge, the earth stood through the roadway. Here it is cut away: level with the deck where the deck begins, a hand lower for every metre from there
// on, down to the depth of the deck itself, and eased back to the land beside it. A road on the ground that runs into the deck's outline is only brought level with it.
// Depends on neither the DOM nor three.js.
const LEVEL = 1.5, FALL = 0.2, BANK = 0.7, SIDE = 0.05, TOUCH = 0.6, DOWN = 0.6, BURIED = 2.5;     // metres from the end where the two are flush; how fast the ground falls away under the deck; how steep the cut is beside it, and a road there; an end this near the ground stands on it; the way down to an end that lies deeper; a footway this deep in the earth is a passage, not a bridge

/** Lowers fields (heights at the points of the ground's grid) under bridges. grid: { n, step, half }; held(i): whether a road or a path set the height of that point; built(i): a house stands on it. */
export function* underDecks(bridges, fields, { n, step, half }, held, built) {
  const reach = step * Math.SQRT2, F = fields[0]; let count = 0, cut = 0; // (every corner of a square of the grid that the deck's edge runs through)
  const at = (x, z) => { const c = Math.round((x + half) / step), r = Math.round((z + half) / step); return Math.min(c, r) >= 0 && Math.max(c, r) < n ? F[r * n + c] : NaN; };
  // An end of a deck that stands on the ground, or lies a little in it; and the points that carry it, which no other deck may take away
  const over = bridges.map(b => [b.points[0], b.points.at(-1)].map(([x, z, y], k) => { const h = at(x, z) - y; return Math.abs(h) < TOUCH ? 0 : b.join?.[k] ? NaN : Math.max(0, h) || 0; })), ends = over.map(o => o.map(h => !Number.isNaN(h))), stand = new Map();
  for (const [q, b] of bridges.entries()) if (!b.landmark) for (const k of [0, 1]) if (!over[q][k] && ends[q][k]) { const [x, z, y] = b.points.at(-k), c0 = Math.floor((x + half) / step), r0 = Math.floor((z + half) / step); for (const r of [r0, r0 + 1]) for (const c of [c0, c0 + 1]) if (Math.min(c, r) >= 0 && Math.max(c, r) < n) { const i = r * n + c, had = stand.get(i); if (!had || had[0] < y) stand.set(i, [y, q]); } }
  for (const [q, b] of bridges.entries()) { if (b.landmark || b.points.length < 2 || b.width < 4 && b.points.some(p => at(p[0], p[1]) - p[2] > BURIED)) continue; const P = b.points, w = b.width / 2, deep = b.width > 6 ? 1.15 : 0.6, along = [0], R = w + reach + 5; for (let k = 1; k < P.length; k++) along.push(along[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const L = along.at(-1); if (L < 1.5) continue;
    const near = new Map();                                              // the point of the deck nearest to each point of the grid: [how far, its height, how far along]; null: beyond its end, where the road that it runs into lies
    for (let k = 1; k < P.length; k++) { if (++count % 6 === 0) yield 'under decks'; const [ax, az, ay] = P[k - 1], [bx, bz, by] = P[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; if (!l2) continue;
      const c0 = Math.max(0, Math.ceil((Math.min(ax, bx) - R + half) / step)), c1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + R + half) / step)), r0 = Math.max(0, Math.ceil((Math.min(az, bz) - R + half) / step)), r1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + R + half) / step));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const x = c * step - half, z = r * step - half, u = ((x - ax) * dx + (z - az) * dz) / l2, t = Math.max(0, Math.min(1, u)), d = Math.hypot(x - ax - t * dx, z - az - t * dz); if (d > R) continue; const i = r * n + c, had = near.get(i); if (had && had[0] <= d) continue;
        near.set(i, [d, k === 1 && u < 0 && ends[q][0] || k === P.length - 1 && u > 1 && ends[q][1] ? null : ay + (by - ay) * t, along[k - 1] + (along[k] - along[k - 1]) * t]); } }
    for (const [i, [d, y, s]] of near) { if (y === null || d > w && built(i)) continue; const e = Math.min(ends[q][0] ? s : Infinity, ends[q][1] ? L - s : Infinity);
      let most = held(i) ? y - 0.02 + Math.max(0, d - w) * SIDE : y - Math.max(0, Math.min(deep, (e - LEVEL) * FALL)) + Math.max(0, d - w - reach) * BANK; if (held(i) && (d > w + reach || w < 2 && d > w && F[i] > most + TOUCH)) continue;               // (a path along the quay stays where it is, however low the landing stage beside it)
      most += Math.max(0, (over[q][0] || 0) - s * DOWN, (over[q][1] || 0) - (L - s) * DOWN); const foot = stand.get(i); if (foot && foot[1] !== q) most = Math.max(most, foot[0] - 0.02);
      for (const f of fields) if (f && f[i] > most) { f[i] = most; cut++; } } }
  return cut;
}
