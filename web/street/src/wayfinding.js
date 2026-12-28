// How the people of the street find their way: the ways of traffic.js (pavements, footpaths) cut into the pieces one can really walk, in both directions, and what
// leads on from the end of each. Arithmetic only. A map draws a footpath in short bits, one over a kerb, one across a road, one along it; whoever walks to the end
// of a bit and turns round there walks to and fro. So a piece ends where the pavement does, and its end is joined to every other piece that can be reached from
// there without stepping onto a roadway. Worked out as people come by, and kept.
import { track, placeOn, nearestOn } from './traffic.js';
const hyp = Math.hypot, headingOf = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]), turnBy = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const CELL = 12, JOIN = 7;          // (JOIN: how far apart two pieces may end and still be one way, metres)

/** A corner as people take it: cut, not walked to its point. The first `fixed` points stay; a point that would leave the ground one may walk on (ok) stays too. */
export function rounded(pts, ok, fixed = 1, times = 4) {
  const line = (a, b) => { const n = Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 0.2); for (let k = 0; k <= n; k++) if (!ok(a[0] + (b[0] - a[0]) * k / (n || 1), a[1] + (b[1] - a[1]) * k / (n || 1))) return false; return true; };          // (all the way from one point to the next, not only at the points)
  let out = pts; for (let n = 0; n < times; n++) { const was = out; out = was.map((p, i) => { if (i < fixed || i === was.length - 1) return p; const a = was[i - 1], b = was[i + 1], q = [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; return hyp(q[0] - p[0], q[1] - p[1]) < 0.01 || (line(a, q) && line(q, b)) ? q : p; }); }
  return out;
}
/** town: { half, walkable, ground }; ground rules of traffic.js: roadway(x, z), island(x, z), level(way, x, z). */
export function makePaths(town, walks, { roadway, island, level }) {
  const cells = new Map(), known = new Map(), base = walks.filter(w => { if (w.back && known.has(w.back)) return false; known.set(w, null); return true; });
  for (const w of base) { const t = track(w.pts), seen = new Set(); for (let d = 0; d <= t.length; d += 4) { const p = placeOn(t, d), k = Math.floor(p[0] / CELL) + ',' + Math.floor(p[1] / CELL); if (!seen.has(k)) { seen.add(k); (cells.get(k) || cells.set(k, []).get(k)).push(w); } } }
  const inside = (x, z) => Math.abs(x) < town.half - 2 && Math.abs(z) < town.half - 2, foot = (x, z) => !roadway(x, z);
  /** The pieces of a way that can be walked, each { way, hand, pts, track, back }: hand 1 the way it is drawn, -1 the other (what is beside it is told from the way as drawn: on a pavement + is the houses' side). */
  function pieces(way) {
    const w = known.has(way) ? way : way.back; if (known.get(w)) return known.get(w); const t = track(w.pts), out = []; let run = [], y = level(w, ...w.pts[0]);
    const close = () => { if (run.length >= 3) { const a = { way: w, hand: 1, pts: run, track: track(run) }, b = { way: w, hand: -1, pts: run.slice().reverse() }; b.track = track(b.pts); a.back = b; b.back = a; if (a.track.length > 2) out.push(a); } run = []; };
    for (let d = 0; d <= t.length + 0.6; d += 1.2) { const at = Math.min(d, t.length), p = placeOn(t, at), q0 = placeOn(t, at + 0.2), l = hyp(q0[0] - p[0], q0[1] - p[1]) || 1, u = [(q0[0] - p[0]) / l, (q0[1] - p[1]) / l]; let ok = null; const last = run.at(-1);
      for (const o of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2, 2.8, -2.8]) { const q = [p[0] + u[1] * o, p[1] - u[0] * o]; if (!inside(q[0], q[1]) || !town.walkable(q[0], q[1], y)) continue; if (foot(q[0], q[1]) && !island(q[0], q[1]) && (!last || clear(last, q, y))) { ok = q; break; } }          // never on a roadway, not along its edge either: a way that leads along a road without a pavement, or across one, ends here
      if (!ok) { close(); continue; } y = town.ground(ok[0], ok[1], y); if (!last || hyp(ok[0] - last[0], ok[1] - last[1]) > 0.3) run.push(ok); }
    close(); known.set(w, out); return out;
  }
  /** Whether one can go straight from a to b. */
  function clear(a, b, y) { const d = hyp(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.2); for (let k = 1; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (!town.walkable(x, z, y) || !foot(x, z)) return false; } return true; }
  /** The pieces that pass within reach of a place, in both directions: { run, at, off }. */
  function near(x, z, reach = JOIN) { const found = new Set(), out = [], i0 = Math.floor((x - reach - 2) / CELL), i1 = Math.floor((x + reach + 2) / CELL), j0 = Math.floor((z - reach - 2) / CELL), j1 = Math.floor((z + reach + 2) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const w of cells.get(i + ',' + j) || []) found.add(w);
    for (const w of found) for (const r of pieces(w)) { const n = nearestOn(r.track, x, z); if (n.off <= reach) out.push({ run: r, at: n.at, off: n.off }, { run: r.back, at: r.track.length - n.at, off: n.off }); } return out; }
  /** What leads on for someone at (x, z) who goes towards h: { run, at (where one comes onto it), turn, left (how far it goes from there) }. Not back the way one comes. */
  function onward(x, z, h, y, from = null, sharp = 2.2) {
    const out = []; for (const { run, at, off } of near(x, z)) { if (run === from || run === from?.back) continue; const on = Math.max(0, at + Math.min(1.5, off * 0.5)), left = run.track.length - on; if (left < 3) continue;
      const p = placeOn(run.track, on), turn = Math.abs(turnBy(h, headingOf(p, placeOn(run.track, on + 0.8)))); if (turn > sharp || (off > 1 && Math.abs(turnBy(h, headingOf([x, z], p))) > 2.4)) continue; const g = town.ground(p[0], p[1], level(run.way, p[0], p[1]) ?? y); if (y != null && Math.abs(g - y) > 1.6) continue; if (clear([x, z], p, y)) out.push({ run, at: on, turn, left }); }
    return out;
  }
  const end = run => { if (run.links) return run.links; const t = run.track, p = t.pts.at(-1), y = town.ground(p[0], p[1], level(run.way, p[0], p[1])); return run.links = onward(p[0], p[1], headingOf(placeOn(t, t.length - 1), p), y, run); };
  /** How far one can walk on without turning back, up to 160 m or so. */
  function ahead(run, at = 0, deep = 5, been = []) { let far = run.track.length - at; if (deep > 0 && far < 160) { if (run.far?.[deep] != null) far += run.far[deep]; else { let best = 0; const tried = [...been, run]; for (const l of end(run)) { if (tried.includes(l.run) || tried.includes(l.run.back)) continue; best = Math.max(best, ahead(l.run, l.at, deep - 1, tried)); if (best > 160) break; } (run.far ??= [])[deep] = best; far += best; } } return far; }
  /** One of the ways on: rather one that goes somewhere, straight on, and where one has not been (been: pieces). */
  function choose(links, been, random) {
    let sum = 0; const w = links.map(l => { const far = ahead(l.run, l.at, 4), k = (far < 20 ? 0.01 : far < 60 ? 0.25 : 1) * (been.includes(l.run) ? 0.1 : been.includes(l.run.back) ? 0.03 : 1) * (l.turn < 0.6 ? 1.8 : l.turn > 1.9 ? 0.4 : 1); sum += k; return k; }); let at = random() * sum; for (let i = 0; i < links.length; i++) if ((at -= w[i]) <= 0) return links[i]; return links.at(-1) || null;
  }
  return { pieces, near, onward, end, ahead, choose, clear, foot };
}
