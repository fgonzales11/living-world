// The green of the land beyond the square: where the map has parks, woods and single trees out to `reach` metres, kept as two small rasters and a list.
// Filled in the worker from the map tiles it reads anyway (web/src/street/raw.ts); read back on the page by style/foliage.js, which stands trees there.
// `coarse` says what the land is (1 grass and park, 2 wood, 3 cemetery, 255 water); `fine` says where no tree may stand (a road, a building, water).
export const GREEN = { grass: 1, meadow: 1, garden: 1, park: 1, recreation_ground: 1, golf: 1, wood: 2, cemetery: 3 };
export const FAR_REACH = 1500;

const rle = a => { const out = []; for (let i = 0; i < a.length;) { let j = i; while (j < a.length && a[j] === a[i]) j++; out.push(a[i], j - i); i = j; } return out; };
const unrle = (r, n) => { const a = new Uint8Array(n); let k = 0; for (let i = 0; i + 1 < r.length && k < n; i += 2) { const e = Math.min(n, k + r[i + 1]); if (r[i]) a.fill(r[i], k, e); k = e; } return a; };

function raster(extent, cell) {
  const n = Math.ceil(2 * extent / cell), data = new Uint8Array(n * n), ix = v => Math.floor((v + extent) / cell);
  /** Even-odd fill of rings by rows through cell centres. only: write only over this value (null: over anything). */
  const fill = (rings, value, only = null) => {
    let z0 = Infinity, z1 = -Infinity; for (const r of rings) for (const p of r) { if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
    const xs = [];
    for (let j = Math.max(0, ix(z0)); j <= Math.min(n - 1, ix(z1)); j++) {
      const z = -extent + (j + 0.5) * cell; xs.length = 0;
      for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const a = r[i], b = r[k]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
      xs.sort((p, q) => p - q);
      for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil((xs[s] + extent) / cell - 0.5)); i <= Math.min(n - 1, Math.floor((xs[s + 1] + extent) / cell - 0.5)); i++) if (only == null || data[j * n + i] === only) data[j * n + i] = value;
    }
  };
  /** A line, as wide as given: every cell within half the width of it. */
  const stroke = (points, width, value) => {
    const r = width / 2;
    for (let k = 1; k < points.length; k++) { const [ax, az] = points[k - 1], [bx, bz] = points[k], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / (cell * 0.5)));
      if (Math.max(Math.abs(ax), Math.abs(az)) > extent + 50 && Math.max(Math.abs(bx), Math.abs(bz)) > extent + 50) continue;
      for (let s = 0; s <= steps; s++) { const x = ax + (bx - ax) * s / steps, z = az + (bz - az) * s / steps;
        for (let j = Math.max(0, ix(z - r)); j <= Math.min(n - 1, ix(z + r)); j++) for (let i = Math.max(0, ix(x - r)); i <= Math.min(n - 1, ix(x + r)); i++) data[j * n + i] = value; } }
  };
  return { n, data, fill, stroke };
}

/** Gathers the green beyond a square of side 2 * half. The worker calls land, water, road, building and tree as it meets them, then finish. */
export function farCollector(half, reach = FAR_REACH, most = 24000) {
  const extent = half + reach, coarse = raster(extent, 12), fine = raster(extent, 2), trees = [];
  let any = false;
  return {
    extent,
    land(rings, cls) { const v = GREEN[cls]; if (v) { coarse.fill(rings, v); any = true; } },
    water(rings) { coarse.fill(rings, 255); fine.fill(rings, 1); },
    road(points, width) { fine.stroke(points, width, 1); },
    building(rings) { fine.fill(rings, 1); },
    tree(x, z, species, height) { if (trees.length < most && Math.max(Math.abs(x), Math.abs(z)) >= half && Math.max(Math.abs(x), Math.abs(z)) < extent) { trees.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, species || '', height || 0]); any = true; } },
    finish: () => any ? { half, reach, coarse: { cell: 12, n: coarse.n, rle: rle(coarse.data) }, fine: { cell: 2, n: fine.n, rle: rle(fine.data) }, trees } : null,
  };
}

/** The same, read back: { kind(x, z) → 0 | 1 | 2 | 3 | 255, blocked(x, z), trees, coarse (bytes), n, cell, extent }, or null when it is not sound. */
export function farPlan(data) {
  const ok = g => g && Number.isInteger(g.n) && g.n > 0 && g.n <= 2400 && g.cell > 0 && Array.isArray(g.rle) && g.rle.length < 4e6 && g.rle.every(Number.isFinite);
  if (!data || !ok(data.coarse) || !ok(data.fine) || !(data.half > 0) || !(data.reach > 0)) return null;
  const extent = data.half + data.reach, c = unrle(data.coarse.rle, data.coarse.n ** 2), f = unrle(data.fine.rle, data.fine.n ** 2);
  const at = (a, g, x, z) => { const i = Math.floor((x + extent) / g.cell), j = Math.floor((z + extent) / g.cell); return i < 0 || j < 0 || i >= g.n || j >= g.n ? 0 : a[j * g.n + i]; };
  const trees = (Array.isArray(data.trees) ? data.trees : []).filter(t => Array.isArray(t) && Number.isFinite(t[0]) && Number.isFinite(t[1])).slice(0, 40000);
  return { extent, half: data.half, reach: data.reach, n: data.coarse.n, cell: data.coarse.cell, coarse: c, fine: f, fineN: data.fine.n, kind: (x, z) => at(c, data.coarse, x, z), blocked: (x, z) => at(f, data.fine, x, z) !== 0 || at(c, data.coarse, x, z) === 255, trees };
}

/** Which of the trees beyond the square stay when there are more than `most`. dists: every tree's distance from the square, ascending; reach: metres to which trees are drawn
 *  now; lot(i): the tree's own dice, 0 to 1. Whatever stands within the reach stays, and only what is not drawn at this reach gives way, evenly, so that the ring one sees is
 *  as full as on any machine. Should the reach alone hold too many, those within it thin evenly (no edge where the nearest end) and nothing past it is kept. Asked again
 *  when the reach is raised, what gave way can come. Indices, ascending. */
export function capFar(dists, most, reach, lot) {
  const n = dists.length, keep = []; let within = 0; while (within < n && dists[within] <= reach) within++;
  if (n <= most) { for (let i = 0; i < n; i++) keep.push(i); return keep; }
  if (within > most) { for (let i = 0; i < within && keep.length < most; i++) if (lot(i) < most / within) keep.push(i); return keep; }
  for (let i = 0; i < within; i++) keep.push(i);
  for (let i = within; i < n && keep.length < most; i++) if (lot(i) < (most - within) / (n - within)) keep.push(i);
  return keep;
}
