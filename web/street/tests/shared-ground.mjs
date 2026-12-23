// The next square of the live map: what is made up for a town (weeds, pots, signs, rocks, reeds, lids, lights) is the same on the ground two squares share.
// A made-up town, laid out once and cut to either square as raw.ts cuts the map: at its edge, and rounded to the centimetre. Both squares lie kilometres
// from the first one of the walk.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScene } from '../src/spec.js';
import { clipRingRect, walkEven } from '../src/geo.js';
import { walkShore, keepApart, placeNumber } from '../src/same-place.js';
import { stubCanvas, thingsOf, compareGround } from '../tools/shared-ground.mjs';

stubCanvas(); const { townSteps } = await import('../src/world.js'), { finish } = await import('../src/steps.js');
const preset = JSON.parse(readFileSync(new URL('../presets/japan-city.json', import.meta.url), 'utf8')), size = 260, H = size / 2, middle = [5210, -3390], turn = 0.12, c = Math.cos(turn), s = Math.sin(turn);
const place = (u, v) => [middle[0] + u * c - v * s, middle[1] + u * s + v * c], r2 = v => Math.round(v * 100) / 100;                                    // (the town stands at a slant to the squares)
const lines = [], streets = [-190, -118, -40, 36, 104, 185]; streets.forEach((q, i) => { for (const [a, b] of [...[-260, ...streets].map((u, k) => [place(u, q), place(streets[k] ?? 260, q)]), [place(q, -260), place(q, 260)]]) lines.push([a, b, ['minor', 'tertiary', 'primary', 'minor', 'secondary', 'minor'][i]]); });
const houses = []; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { if (i === 2 && j === 2 || (i + j) % 4 === 3) continue; const u0 = streets[i] + 11, v0 = streets[j] + 11; for (let k = 0; k < 3; k++) { const u = u0 + k * 16, v = v0 + (k % 2) * 3; houses.push([place(u, v), place(u + 10, v), place(u + 10, v + 9), place(u, v + 9)]); } }
const lake = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2, r = 24 + 4 * Math.sin(a * 3); return place(-2 + r * Math.cos(a), -2 + r * Math.sin(a)); });
const river = [place(-300, 62), place(300, 66), place(300, 78), place(-300, 74)];                                                             // (cut by the edges of both squares)
const cut = origin => { const at = ([x, z]) => [r2(x - origin[0]), r2(z - origin[1])], ring = r => { const q = clipRingRect(r.map(([x, z]) => [x - origin[0], z - origin[1]]), -H, -H, H, H).map(p => p.map(r2)); return q.length > 2 ? [...q, q[0]] : null; };
  const roads = []; for (const [a, b, kind] of lines) { const p = [a[0] - origin[0], a[1] - origin[1]], d = [b[0] - a[0], b[1] - a[1]]; let t0 = 0, t1 = 1; for (const k of [0, 1]) { const u = (-H - p[k]) / d[k], w = (H - p[k]) / d[k]; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); }
    if (t1 > t0) roads.push({ points: [t0, t1].map(t => [r2(p[0] + d[0] * t), r2(p[1] + d[1] * t)]), class: kind, subclass: '', brunnel: '', layer: 0, oneway: 0, service: '', surface: '' }); }
  const grass = ring([place(-34, -34), place(30, -34), place(30, 30), place(-34, 30)]), water = [ring(lake), ring(river)].filter(Boolean);
  return { format: 'hakoniwa-raw-v1', name: 'shared', center: null, size, credits: [], region: { preset: 'japan-city', side: 'left', words: 'ja', country: 'JP' }, rails: [], waterways: [], trees: [], pois: [], terrain: null, origin, roads, areas: grass ? [{ rings: [grass], class: 'grass', subclass: 'park', layer: 'landuse' }] : [], water: water.map((r, i) => ({ rings: [r], class: i ? 'river' : 'lake' })),
    buildings: houses.map((h, i) => ({ rings: [[...h.map(at), at(h[0])]], height: 6 + (i % 3) * 3, minHeight: 0, seed: 7 + i * 7919 })).filter(b => b.rings[0].every(p => p.every(v => Math.abs(v) < H - 0.5))) }; };
const build = origin => { const scene = buildScene(cut(origin), preset); return { scene, things: thingsOf(finish(townSteps(scene, preset, { life: false })), scene) }; };
const A = build([middle[0] - 31, middle[1] + 18]), B = build([middle[0] + 42.37, middle[1] - 26.81]), rows = compareGround(A, B, size, 26, 0.7), found = [];
for (const [kind, most] of [['Shore/Lot weeds', 0.15], ['Shore/Shore rocks', 0.1], ['Shore/Reeds', 0.08], ['Plants/potted', 0.25], ['Props/Gutter lids', 0.12], ['Props/Utility poles', 0.15], ['Props/Street lamps', 0.15], ['Props/Traffic lights', 0.1], ['Props/Signal red', 0.25], ['Props/Signal green', 0.25], ['Props/Speed signs', 0.25], ['Props/Guardrails', 0.15]]) {
  const r = rows.find(q => q.kind === kind); if (!r) { found.push(kind + ' none'); continue; } const share = (r.gone + r.added + 2 * r.otherwise) / (r.a + r.b); found.push(`${kind.split('/')[1]} ${r.a}/${r.b} ${(share * 100).toFixed(0)} %`);
  if (process.env.SHOW) continue; assert.ok(share <= most, `${kind}: ${r.a} and ${r.b} on the shared ground, ${r.gone} gone, ${r.added} added, ${r.otherwise} otherwise (${r.where})`); }
if (process.env.SHOW) console.log(rows.map(r => Object.values(r).join(' ')).join('\n'));

{ // the outline of a water, cut elsewhere and rounded: the same points on it, never far apart, and none missing at a corner
  const ring = [...lake, lake[0]], seen = o => walkShore(ring.map(([x, z]) => [r2(x - o[0]), r2(z - o[1])]), 1.7, o).map(p => [p[0] + o[0], p[1] + o[1], p[4]]), a = seen([5000, -3400]), b = seen([5073.21, -3313.37]);
  for (let i = 1; i < a.length; i++) assert.ok(a[i][2] - a[i - 1][2] < 2.2 && a[i][2] > a[i - 1][2], 'no gap in the bank');
  const lost = a.filter(p => !b.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.06)).length; assert.ok(lost <= a.length * 0.04, `${lost} of ${a.length} points of the shore elsewhere`);
}
{ // a street far from the first square, rounded to the centimetre: its lamps stay where they are
  const at = o => walkEven([[7003, 4002], [7034, 4014]].map(([x, z]) => [r2(x - o[0]), r2(z - o[1])]), 7, o, 3).map(p => [p[0] + o[0], p[1] + o[1], p[5]]), a = at([7000.123, 4000.456]), b = at([6900.777, 4100.891]);
  a.forEach((p, i) => assert.ok(Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < 0.25 && p[2] === b[i][2]));
}
{ // streets in every direction, each cut off elsewhere by the next square and rounded: what stands along them stays, near the first square and far from it
  let moved = 0, all = 0;
  for (let k = 0; k < 400; k++) { const turn = k * 2.399963, d = [Math.cos(turn), Math.sin(turn)], far = (k % 5) * 1500, m = [470 + far, 480 - far], o2 = [m[0] + 200, m[1] + 200], along = (o, from, to) => walkEven([from, to].map(t => [r2(m[0] + d[0] * t - o[0]), r2(m[1] + d[1] * t - o[1])]), 24, o, 12).map(p => [p[0] + o[0], p[1] + o[1], p[5]]);
    const a = along(m, -220, 130), b = along(o2, -90, 240), shared = a.filter(p => { const t = (p[0] - m[0]) * d[0] + (p[1] - m[1]) * d[1]; return t > -89 && t < 129; }); all += shared.length;
    moved += shared.filter(p => !b.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.3 && p[2] === q[2])).length; }
  assert.ok(all > 3000 && moved <= all * 0.02, `${moved} of ${all} lamps moved`);
}
{ // things that keep their distance do so in whatever order they come
  const number = placeNumber([0, 0]), list = Array.from({ length: 60 }, (_, i) => ({ x: (i * 37) % 200, z: (i * 91) % 170 })), kept = keepApart(list, 40, number), again = keepApart([...list].reverse(), 40, number);
  assert.ok(kept.length > 3); assert.deepEqual(new Set(kept), new Set(again)); for (const p of kept) for (const q of kept) assert.ok(p === q || Math.hypot(p.x - q.x, p.z - q.z) >= 40);
}
console.log('shared ground, changed from one square to the next: ' + found.join(', '));
