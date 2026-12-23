// Looks for wrong heights: ledges, impossible gradients, leaning streets, bridges without room under them, buildings in the water, buried or in the air.
//   SHARP=/folder/with/node_modules NODE_USE_ENV_PROXY=1 npx tsx web/street/tools/check-heights.mjs [--cache dir] [--size 500] [--fresh] [--edges] [--worst 3] [--json file] [--src dir] [place | lat,lon]...
// The places are in height-places.mjs. The town is built as the page builds it (raw map -> scene -> surface), without a picture. `--src` checks another copy of web/street/src, to compare.
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { rawTown, loadPreset } from './town-in-node.mjs'; import { PLACES } from './height-places.mjs';
import { walkPolyline, polylineLength, distToPolyline, pointInPolygon, Grid } from '../src/geo.js';

const args = process.argv.slice(2), opt = (name, none) => { const i = args.indexOf('--' + name); return i < 0 ? none : args.splice(i, 2)[1]; }, flag = name => { const i = args.indexOf('--' + name); if (i < 0) return false; args.splice(i, 1); return true; };
const cache = opt('cache', path.join(process.env.TMPDIR || '/tmp', 'street-raw')), size = Number(opt('size', 500)), worst = Number(opt('worst', 0)), out = opt('json', ''), src = path.resolve(opt('src', path.join(path.dirname(fileURLToPath(import.meta.url)), '../src'))), fresh = flag('fresh'), edges = flag('edges');
const load = f => import(pathToFileURL(path.join(src, f)).href);
const { sceneSteps } = await load('spec.js'), { surfaceSteps, C } = await load('surface.js'), { finish } = await load('steps.js'), { buildingInfo, findCourts } = await load('tower-court.js'), beyond = await load('beyond.js').catch(() => null), footings = await load('footing.js').catch(() => null);

export const COLUMNS = {
  ledge: 'road: height jumps more than 0.12 m from one metre to the next (m of road)', steep: 'road: steeper than its class or the hill allows (m)', lean: 'road: leans more than 8% away from junctions (m)', bank: 'pavement more than 12% off the level of its road (m)',
  flat: 'crossings of two levels drawn on one level', low: 'decks with too little room over what passes beneath', ends: 'deck ends that miss the ground by 0.15 m or more', soaked: 'road under water (m)', sheet: 'the sea or a lake not level (m)',
  wet: 'buildings with a corner over water and nothing under them', sunk: 'buildings with a floor less than 0.3 m above the water beside', buried: 'buildings buried 1 m or more at their front', float: 'buildings with daylight under a wall', door: 'front doors 1.2 m or more above the ground', beyond: 'sites of invented houses past the edge that lie in water',
};
const DRIVE = new Set(['alley', 'lane', 'street', 'arterial']), median = list => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1]; };

export function check(scene, s) {
  const half = s.half, n = Object.fromEntries(Object.keys(COLUMNS).map(k => [k, 0])), found = [], note = (what, x, z, v, kind) => { n[what]++; found.push([what, Math.round(x), Math.round(z), +v.toFixed(2), ...(kind ? [kind] : [])]); };
  const inside = (x, z, m = 3) => Math.abs(x) < half - m && Math.abs(z) < half - m, decksOf = new Map(); s.bridges.forEach((b, i) => { if (b.road != null) (decksOf.get(b.road) || decksOf.set(b.road, []).get(b.road)).push(i + 1); });
  // the height a car or a walker on this road has at (x, z): that of its own deck, or of the ground
  const onRoad = (i, x, z, px = x, pz = z) => { for (const id of decksOf.get(i) || []) { const b = s.bridges[id - 1]; if (distToPolyline(px, pz, b.points) < 0.7) return s.deckHeight(id, x, z); } return s.heightAt(x, z); };
  const T = scene.terrain, nat = (x, z) => { if (!T) return 0; const m = T.count - 1, u = Math.max(0, Math.min(m, (x / (2 * half) + 0.5) * m)), v = Math.max(0, Math.min(m, (z / (2 * half) + 0.5) * m)), c = Math.min(m - 1, Math.floor(u)), r = Math.min(m - 1, Math.floor(v)), a = u - c, b = v - r, i = r * T.count + c, h = T.heights; return (h[i] * (1 - a) + h[i + 1] * a) * (1 - b) + (h[i + T.count] * (1 - a) + h[i + T.count + 1] * a) * b; };
  const natural = (x, z, dx, dz) => { const c = v => Math.max(-half, Math.min(half, v)), D = 25; return Math.abs(nat(c(x + dx * D), c(z + dz * D)) - nat(c(x - dx * D), c(z - dz * D))) / (2 * D); };
  const drives = scene.roads.map((r, i) => ({ r, i })).filter(({ r }) => DRIVE.has(r.kind)), nodes = [];
  for (const { r } of drives) for (const e of [r.points[0], r.points.at(-1)]) nodes.push(e);
  const near = (x, z, d) => nodes.some(q => Math.hypot(q[0] - x, q[1] - z) < d);
  scene.roads.forEach((r, i) => {
    if (r.kind === 'rail' && !r.tram) return; const P = walkPolyline(r.points, 1).filter(p => inside(p[0], p[1])); if (P.length < 4) return;
    const H = P.map(p => onRoad(i, p[0], p[1])), d = H.slice(1).map((h, k) => h - H[k]), limit = { arterial: 0.1, street: 0.12, lane: 0.18, alley: 0.2, footpath: 0.35, promenade: 0.3, rail: 0.12 }[r.kind] ?? 9;
    for (let k = 0; k < d.length; k++) { if (Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) > 1.6) continue; const m = median(d.slice(Math.max(0, k - 5), k + 6)); if (r.kind !== 'steps' && Math.abs(d[k] - m) > 0.12) note('ledge', P[k][0], P[k][1], d[k] - m, r.kind); }
    for (let k = 2; k + 2 < P.length; k++) { const run = Math.hypot(P[k + 2][0] - P[k - 2][0], P[k + 2][1] - P[k - 2][1]) || 1, g = Math.abs(H[k + 2] - H[k - 2]) / run; if (run > 3 && g > Math.max(limit, natural(P[k][0], P[k][1], P[k][2], P[k][3]) * 1.25 + 0.03)) note('steep', P[k][0], P[k][1], g, r.kind); }
    for (let k = 0; k < P.length; k++) { const [x, z, dx, dz] = P[k], w = r.width / 2 - 0.15; if (s.wet.at(x, z) || r.kind === 'steps') { if (s.wet.at(x, z) && H[k] < s.waterAt(x, z) + 0.1) note('soaked', x, z, H[k] - s.waterAt(x, z)); continue; }
      if (!DRIVE.has(r.kind) || r.width < 3) continue; const a = [x - dz * w, z + dx * w], b = [x + dz * w, z - dx * w]; if (!inside(...a) || !inside(...b) || near(x, z, 11)) continue; const ha = onRoad(i, ...a, x, z), hb = onRoad(i, ...b, x, z), l = Math.abs(ha - hb) / (2 * w); if (l > 0.08) note('lean', x, z, l);
      if (r.sidewalk > 1 && !r.bridge) for (const [q, h, sg] of [[a, ha, 1], [b, hb, -1]]) { const u = [x - dz * sg * (r.width / 2 + r.sidewalk - 0.2), z + dx * sg * (r.width / 2 + r.sidewalk - 0.2)]; if (s.classAt(...u) !== C.SIDEWALK) continue; const g = Math.abs(s.heightAt(...u) - h) / Math.hypot(u[0] - q[0], u[1] - q[1]); if (g > 0.12) note('bank', x, z, g); } }
  });
  // where two ways cross in the map without a junction
  const hits = []; for (let a = 0; a < scene.roads.length; a++) for (let b = a + 1; b < scene.roads.length; b++) { const A = scene.roads[a], B = scene.roads[b]; if (!A.bridge && !B.bridge || A.tram || B.tram || (A.layer ?? 0) === (B.layer ?? 0) && A.bridge === B.bridge) continue;
    const box = r => r.box ||= r.points.reduce((q, [x, z]) => [Math.min(q[0], x), Math.min(q[1], z), Math.max(q[2], x), Math.max(q[3], z)], [1e9, 1e9, -1e9, -1e9]), p = box(A), q = box(B); if (p[0] > q[2] || q[0] > p[2] || p[1] > q[3] || q[1] > p[3]) continue;
    for (let i = 1; i < A.points.length; i++) for (let j = 1; j < B.points.length; j++) { const [p, q, u, v] = [A.points[i - 1], A.points[i], B.points[j - 1], B.points[j]], D = (q[0] - p[0]) * (v[1] - u[1]) - (q[1] - p[1]) * (v[0] - u[0]); if (Math.abs(D) < 1e-9) continue; const t = ((u[0] - p[0]) * (v[1] - u[1]) - (u[1] - p[1]) * (v[0] - u[0])) / D, w = ((u[0] - p[0]) * (q[1] - p[1]) - (u[1] - p[1]) * (q[0] - p[0])) / D; if (t < 0 || t > 1 || w < 0 || w > 1) continue;
      const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; if (!inside(x, z, 6)) continue; const ends = [A.points[0], A.points.at(-1), B.points[0], B.points.at(-1)]; if (ends.some(e => Math.hypot(e[0] - x, e[1] - z) < 3)) continue; hits.push([a, b, x, z]); } }
  for (const [a, b, x, z] of hits) { const gap = Math.abs(onRoad(a, x, z) - onRoad(b, x, z)), lower = onRoad(a, x, z) < onRoad(b, x, z) ? a : b, need = ['footpath', 'steps', 'promenade'].includes(scene.roads[lower].kind) ? 2.9 : 4.6; if (gap < 0.6) note('flat', x, z, gap); else if (gap < need) note('low', x, z, gap); }
  for (const b of s.bridges) { const w = b.width / 2, over = b.points.map((p, k) => [p, k]).filter(([p]) => s.wet.at(p[0], p[1])); if (over.length) { const c = Math.min(...over.map(([p]) => p[2] - s.waterAt(p[0], p[1]))); if (c < 0.4) note('low', over[0][0][0], over[0][0][1], c); }
    if (b.landmark) continue; for (const [e, join] of [[b.points[0], b.join?.[0]], [b.points.at(-1), b.join?.[1]]]) { if (!inside(e[0], e[1], 4) || join || s.wet.at(e[0], e[1])) continue; const me = s.bridges.indexOf(b) + 1, others = [s.deck.at(e[0], e[1]), s.deck2.at(e[0], e[1])].filter(id => id && id !== me).map(id => s.deckHeight(id, e[0], e[1])), miss = Math.min(...[s.heightAt(e[0], e[1]), ...others].map(h => Math.abs(h - e[2]))); if (miss > 0.15) note('ends', e[0], e[1], miss); } }
  // broad water that stands still is one level
  if ((scene.water || []).some(w => w.kind === 'ocean')) { const t = s.terrain, sea = []; for (const w of scene.water) if (w.kind === 'ocean') for (let r = 0; r < t.n; r += 4) for (let c = 0; c < t.n; c += 4) { const k = r * t.n + c, x = c * t.step - half, z = r * t.step - half; if (t.wetV[k] && pointInPolygon(x, z, w.rings)) sea.push(t.waterLevel[k]); } if (sea.length > 20) { sea.sort((p, q) => p - q); n.sheet = +(sea[Math.floor(sea.length * 0.98)] - sea[Math.floor(sea.length * 0.02)]).toFixed(2); } }
  // buildings
  for (const b of scene.buildings) { const ring = b.rings[0]; if (b.minHeight > 0 || b.style?.hide || !ring?.length) continue; const [cx, cz] = ring.reduce(([x, z], p) => [x + p[0] / ring.length, z + p[1] / ring.length], [0, 0]);
    const corner = ring.map(([x, z]) => s.heightAt(x, z)), foot = footings ? footings.footing(s, ring, scene.roads[b.road]) : { base: [...corner].sort((p, q) => p - q)[Math.floor(corner.length / 2)], low: Math.min(...corner) - 0.5 };
    const rim = walkPolyline([...ring, ring[0]], 1).filter(p => inside(p[0], p[1], 1)), sign = ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1; if (!rim.length) continue;
    const wetCorner = ring.some(([x, z]) => inside(x, z, 0.5) && s.wet.at(x, z)), wl = Math.max(-Infinity, ...rim.filter(p => s.wet.at(p[0] + p[3] * sign * 1.2, p[1] - p[2] * sign * 1.2) || s.wet.at(p[0], p[1])).map(p => s.waterAt(p[0], p[1])).filter(v => !Number.isNaN(v)));
    if (wetCorner && !(foot.piles || foot.deck)) note('wet', cx, cz, foot.base - wl); if (wl > -Infinity && foot.base < wl + 0.3) note('sunk', cx, cz, foot.base - wl);
    const outside = rim.map(p => [p, s.heightAt(p[0] + p[3] * sign * 0.6, p[1] - p[2] * sign * 0.6)]).filter(([p]) => !s.wet.at(p[0] + p[3] * sign * 0.6, p[1] - p[2] * sign * 0.6) && s.classAt(p[0] + p[3] * sign * 0.8, p[1] - p[2] * sign * 0.8) !== C.BUILDING);
    if (!outside.length) continue; const road = b.road != null ? scene.roads[b.road] : null, dist = p => (road ? distToPolyline(p[0], p[1], road.points) : 0), nearest = road ? Math.min(...outside.map(([p]) => dist(p))) : 0, front = road ? outside.filter(([p]) => dist(p) < nearest + 1.5) : outside;
    const fg = median(front.map(q => q[1])); if (fg - foot.base > 1) note('buried', cx, cz, fg - foot.base); if (foot.base - fg > 1.2) note('door', cx, cz, foot.base - fg);
    const lowest = Math.min(...outside.filter(([p]) => !s.wet.at(p[0], p[1])).map(([p]) => s.heightAt(p[0], p[1]))); if (!foot.piles && foot.low > lowest + 0.05) note('float', cx, cz, foot.low - lowest); }
  return { n, found };
}
/** The sites past the edge where world.js makes up a house (where the map's own edge is built up) that lie in mapped water. */
export function outskirts(raw, scene, s) {
  const O = raw.outside, half = s.half, B = 10.5, BUILT = new Set([0, 4, 12, 14, 15, 16, 17, 30]), field = beyond?.beyondField(scene, s), inside = v => Math.max(-half + 1, Math.min(half - 1, v)); if (!O) return 0; let count = 0;
  const N = Math.ceil((half + O.reach) / B); for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) { if (((i % 9) + 9) % 9 === 0 || ((j % 6) + 6) % 6 === 0) continue; const x = (i + 0.5) * B, z = (j + 0.5) * B, m = Math.max(Math.abs(x), Math.abs(z)), d = m - half, k = half / m; if (d < 4 || d > Math.min(640, O.reach) || ![0.985, 0.93].every(f => BUILT.has(s.classAt(inside(x * k * f), inside(z * k * f))))) continue;
    const h = O.n * O.cell / 2; if (O.rows[Math.floor((z + h) / O.cell) * O.n + Math.floor((x + h) / O.cell)] === '1' && !field?.nearWater(x, z, 11)) count++; }
  return count;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = args.length ? args : Object.keys(PLACES), rows = {}, keys = Object.keys(COLUMNS); console.log('place'.padEnd(17) + keys.map(k => k.padStart(8)).join('') + '   ms');
  for (const name of names) { const at = PLACES[name] ?? name.split(',').map(Number); let raw; try { raw = await rawTown(at, { size, cache, fresh }); } catch (e) { console.log(name, 'not read:', e.message); continue; } if (!raw) { console.log(name, 'nothing mapped'); continue; }
    const build = r => { const preset = loadPreset(r.region.preset), scene = finish(sceneSteps(r, preset)), plan = findCourts(scene, buildingInfo(scene)), site = plan.overhead.size ? { ...scene, buildings: scene.buildings.filter(b => !plan.overhead.has(b)) } : scene; const t = performance.now(), job = surfaceSteps(site, preset); let q, last = performance.now(), slow = 0; do { q = job.next(); const now = performance.now(); if (now - last > slow) { slow = now - last; } last = now; } while (!q.done); return { scene: site, s: q.value, ms: performance.now() - t, slow }; };
    const { scene, s, ms, slow } = build(raw), r = check(scene, s); r.n.beyond = outskirts(raw, scene, s); rows[name] = { ...r, ms: Math.round(ms), slow: Math.round(slow) };
    if (edges) { const f = 111320 * Math.cos(at[0] * Math.PI / 180), next = await rawTown([at[0], +(at[1] + 200 / f).toFixed(5)], { size, cache, fresh }); if (next) { const o = build(next), up = (next.terrain?.minElevation ?? 0) - (raw.terrain?.minElevation ?? 0), gaps = []; for (const q of scene.roads) if (DRIVE.has(q.kind) && !q.bridge) for (const [x, z] of walkPolyline(q.points, 4)) { if (x < 0 || x > 200 || Math.abs(z) > 200) continue; gaps.push(Math.abs(s.heightAt(x, z) - o.s.heightAt(x - 200, z) - up)); } gaps.sort((p, q) => p - q); rows[name].edge = gaps.length ? [gaps[gaps.length >> 1], gaps[Math.floor(gaps.length * 0.95)], gaps.at(-1)].map(v => +v.toFixed(2)) : null; } }
    console.log(name.padEnd(17) + keys.map(k => String(r.n[k] || '.').padStart(8)).join('') + '   ' + Math.round(ms) + '/' + Math.round(slow) + (rows[name].edge ? '  next square: ' + rows[name].edge.join(' ') : ''));
    if (worst) for (const k of keys) { const list = r.found.filter(q => q[0] === k).sort((p, q) => Math.abs(q[3]) - Math.abs(p[3])).slice(0, worst); if (list.length) console.log('    ' + k + ': ' + list.map(q => `${q[1]},${q[2]} (${q[3]})`).join('  ')); } }
  const sum = Object.fromEntries(keys.map(k => [k, +Object.values(rows).reduce((t, r) => t + r.n[k], 0).toFixed(2)])); console.log('all'.padEnd(17) + keys.map(k => String(sum[k]).padStart(8)).join('')); for (const k of ['ledge', 'steep']) { const by = {}; for (const r of Object.values(rows)) for (const q of r.found) if (q[0] === k) by[q[4]] = (by[q[4]] || 0) + 1; console.log('  ' + k + ' by kind: ' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(e => e.join(' ')).join(', ')); }
  if (!worst) for (const [k, t] of Object.entries(COLUMNS)) console.log(' ', k.padEnd(7), t); if (out) fs.writeFileSync(out, JSON.stringify(rows));
}
