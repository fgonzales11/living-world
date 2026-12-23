// What a building in the water stands on (footing.js says which): a house on piles gets its piles, the edge of its platform and the shadow under it; a houseboat its hull.
export function standing(foot, ring, { batch, fine, surface }) {
  const m = ring.length; let turn = 0; for (let i = 0; i < m; i++) { const p = ring[i], q = ring[(i + 1) % m]; turn += p[0] * q[1] - q[0] * p[1]; } const s = turn > 0 ? 1 : -1, { base, water, deck } = foot;
  const wood = 'c|#7b6a55', plank = 'c|#a39480', hull = 'c|#6f7678', rim = 'c|#c8c4b8', dark = 'c|#24292b', beside = (x, z) => surface.classAt(x, z) === 30 || !surface.wet.at(x, z) && surface.heightAt(x, z) > base - 0.5;
  for (let i = 0; i < m; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % m], L = Math.hypot(bx - ax, bz - az); if (L < 0.4) continue; const dx = (bx - ax) / L, dz = (bz - az) / L, nx = dz * s, nz = -dx * s;
    const P = (t, o, y) => [ax + dx * t + nx * o, y, az + dz * t + nz * o], face = (key, t0, t1, o0, y0, o1, y1) => { const q = [P(t0, o0, y0), P(t1, o0, y0), P(t1, o1, y1), P(t0, o1, y1)]; batch.quad(key, ...(s < 0 ? q : [q[1], q[0], q[3], q[2]]), [0, 0, 1, 1]); };
    const open = !beside(...P(L / 2, 1, 0).filter((_, k) => k !== 1)), w = deck === 'hull' ? 0.45 : 0.9;
    if (deck === 'hull') { if (open) { face(rim, -w, L + w, w, base - 0.04, 0, base - 0.04); face(rim, -w, L + w, w, base - 0.16, w, base - 0.04); face(hull, -w, L + w, w * 0.8, water - 0.6, w, base - 0.16); } else face(hull, 0, L, 0, water - 0.6, 0, base - 0.04); continue; }
    if (open) { face(plank, -w, L + w, w, base - 0.05, 0, base - 0.05); face(wood, -w, L + w, w, base - 0.27, w, base - 0.05); }
    face(dark, 0, L, -0.7, water - 0.4, -0.05, base - 0.3);
    for (let k = 0, n = Math.max(1, Math.round(L / 3.2)); k < n; k++) { const [x, , z] = P(L * (k + 0.5) / n, open ? w - 0.25 : 0.1, 0); fine.prism(wood, x, water - 1.6, base - 0.2, z, 0.13, 6); } }
}
