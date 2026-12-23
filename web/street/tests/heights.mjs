// Heights: a road that passes over another, a street along a hill, houses on a slope and out in the water, and what is made up beyond the square.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScene } from '../src/spec.js';
import { buildSurface } from '../src/surface.js';
import { footing } from '../src/footing.js';
import { beyondField } from '../src/beyond.js';
import { shoreCut, quayLines } from '../src/quays.js';
import { finish } from '../src/steps.js';
import { buildRoadGraph } from '../src/road-graph.js';
import { treads, stepsFrom } from '../src/stair-treads.js';

const preset = JSON.parse(readFileSync(new URL('../presets/japan-city.json', import.meta.url), 'utf8'));
const road = (points, cls, more = {}) => ({ points, class: cls, subclass: '', brunnel: '', layer: 0, oneway: 0, service: '', surface: '', ...more });
const box = (x, z, w, d) => ({ rings: [[[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]]], height: null, minHeight: 0 });
const land = f => { const count = 31, step = 10, heights = []; for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) heights.push(f((c - 15) * step, (r - 15) * step)); return { count, step, heights, source: '', link: '' }; };
const raw = more => ({ format: 'hakoniwa-raw-v1', name: 'heights', center: null, size: 300, credits: [], roads: [], rails: [], water: [], waterways: [], areas: [], trees: [], pois: [], buildings: [], terrain: null, ...more });
const town = more => { const scene = buildScene(raw(more), preset); return { scene, surface: buildSurface(scene, preset) }; };

for (const terrain of [null, land(() => 5)]) { // one road over another: clear of it by the height of a lorry, the one below untouched, and no step on the way up
  const { surface } = town({ terrain, roads: [road([[-140, 0], [-60, 0]], 'primary'), road([[-60, 0], [60, 0]], 'primary', { brunnel: 'bridge', layer: 1 }), road([[60, 0], [140, 0]], 'primary'), road([[0, -140], [0, 140]], 'secondary')] });
  const deck = surface.groundAt(0, 0, null), below = surface.heightAt(0, 0);
  assert.ok(deck - below > 4.4 && deck - below < 9, `room under the flyover: ${(deck - below).toFixed(2)}`);
  for (let z = -40; z <= 40; z++) assert.ok(Math.abs(surface.heightAt(0, z) - below) < 0.05, 'the road below stays level');
  let y = surface.groundAt(-130, 0, null), top = y; for (let x = -130; x <= 130; x++) { const next = surface.groundAt(x, 0, y); assert.ok(Math.abs(next - y) < 0.16, `no step on the flyover at ${x}: ${(next - y).toFixed(2)}`); y = next; top = Math.max(top, y); }
  assert.ok(top > below + 4.4, 'the way over leads over');
}
{ // a street along a hillside is level from kerb to kerb; a house beside it stands at the street, its walls down to the lowest ground
  const { surface } = town({ terrain: land((x, z) => 30 + z * 0.2), roads: [road([[-140, 0], [140, 0]], 'secondary')], buildings: [box(20, -26, 12, 14)] });
  for (let x = -100; x <= 100; x += 5) assert.ok(Math.abs(surface.heightAt(x, 2) - surface.heightAt(x, -2)) < 0.12, 'no lean across the street');
  const ring = [[20, -26], [32, -26], [32, -12], [20, -12]], f = footing(surface, ring, { points: [[-140, 0], [140, 0]] });
  assert.ok(Math.abs(f.base - surface.heightAt(26, -11.4)) < 0.6, 'the floor lies at the street side'); assert.ok(f.low <= Math.min(...ring.map(p => surface.heightAt(p[0], p[1]))), 'the walls reach the lowest ground');
}
{ // a shore: land and water each at its own level up to the line between them, and a house out in the water stands clear of it
  const { scene, surface } = town({ terrain: land((x) => x < 0 ? 3 : 0), water: [{ rings: [[[0, -150], [150, -150], [150, 150], [0, 150], [0, -150]]], class: 'ocean' }], roads: [road([[-10, -140], [-10, 140]], 'secondary')], outside: { n: 60, cell: 10, reach: 150, rows: Array.from({ length: 3600 }, (_, i) => i % 60 >= 30 ? '1' : '0').join('') } });
  assert.ok(surface.wet.at(20, 0) && !surface.wet.at(-3, 0)); const sea = surface.waterAt(20, 0);
  for (let z = -100; z <= 100; z += 10) assert.ok(surface.heightAt(-10, z) > sea + 0.3, 'the street by the water is dry');
  const f = footing(surface, [[40, 0], [50, 0], [50, 8], [40, 8]]); assert.equal(f.deck, 'piles'); assert.ok(f.base >= f.water + 1); assert.ok(f.low < f.base);
  const out = beyondField(scene, surface); assert.ok(out.wet(220, 0) && !out.wet(-220, 0)); assert.equal(out.place(220, 0, 10, 10), null, 'no house is made up in the sea'); assert.ok(out.place(-220, 0, 10, 10).y > sea);
  assert.equal(out.dryRun(148, 0, 1, 0, 640), 0, 'a railway does not run on over the sea'); assert.equal(out.dryRun(-148, 0, -1, 0, 640), 640);
  const cuts = shoreCut(surface); assert.ok(cuts && typeof cuts.cell === 'function');
}
{ // a bridge that the map begins twelve metres from the road it crosses: the way up starts further out, no steeper than a main road can be
  const { scene, surface } = town({ terrain: land(() => 5), roads: [road([[-140, 0], [-12, 0]], 'primary'), road([[-12, 0], [12, 0]], 'primary', { brunnel: 'bridge', layer: 1 }), road([[12, 0], [140, 0]], 'primary'), road([[0, -140], [0, 140]], 'secondary')] });
  assert.ok(scene.roads.filter(r => r.approach).length === 2, 'both ways up are part of the flyover'); assert.ok(surface.groundAt(0, 0, null) - surface.heightAt(0, 0) > 4, 'room for a lorry');
  let y = surface.groundAt(-130, 0, null); const hs = []; for (let x = -130; x <= 130; x++) hs.push(y = surface.groundAt(x, 0, y)); for (let k = 4; k < hs.length; k++) assert.ok(Math.abs(hs[k] - hs[k - 4]) < 0.42, `gradient at ${k - 130}: ${((hs[k] - hs[k - 4]) / 4).toFixed(2)}`);
}
{ // four levels at one place: who is on one of them stays on it, and no lane leads from one to another
  const up = (a, layer, m = 150 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)))) => road([[-Math.cos(a) * m, -Math.sin(a) * m], [Math.cos(a) * m, Math.sin(a) * m]], 'primary', { brunnel: 'bridge', layer }), { scene, surface } = town({ terrain: land(() => 5), roads: [road([[0, -140], [0, 140]], 'secondary'), up(0.2, 1), up(-0.5, 2), up(1, 3)] });
  const at = [0, 1, 2, 3].map(i => surface.levelOn(i, 0, 0)); for (let i = 1; i < 4; i++) assert.ok(at[i] - at[i - 1] > 4, `level ${i}: ${at.map(v => v.toFixed(1))}`);
  scene.roads.forEach((r, i) => { const [a, b] = [r.points[0], r.points.at(-1)]; let y = surface.levelOn(i, a[0] * 0.6, a[1] * 0.6); for (let t = 0.2; t <= 0.8; t += 0.004) { const next = surface.groundAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, y); assert.ok(Math.abs(next - y) < 0.3, `road ${i} keeps its level`); y = next; } });
  assert.ok(buildRoadGraph(scene.roads, 300).junctions.every(j => Math.hypot(j.x, j.z) > 20), 'no junction where they cross');
}
{ // a path straight up a slope of 40% has steps, one along the foot of it has none
  const { surface } = town({ terrain: land((x, z) => 60 + Math.max(-20, Math.min(20, z * 0.4))), roads: [road([[0, -40], [0, 40]], 'path'), road([[-140, 100], [140, 100]], 'path')] });
  assert.ok(surface.flights.length > 0 && surface.flights.every(f => f.points.every(p => Math.abs(p[0]) < 3 && Math.abs(p[1]) < 60)), 'steps on the steep path only');
}
{ // a hill in the way of a bridge: the earth stays below the deck in all of its outline, and meets it at both ends
  const { surface } = town({ terrain: land((x, z) => 12 + 6 * Math.exp(-((x - 40) ** 2 + (z - 6) ** 2) / 500) - 5 * Math.exp(-(x * x) / 700)), roads: [road([[-140, 0], [-50, 0]], 'motorway'), road([[-50, 0], [60, 0]], 'motorway', { brunnel: 'bridge', layer: 1 }), road([[60, 0], [140, 0]], 'motorway'), road([[0, -140], [0, 140]], 'secondary')] });
  const b = surface.bridges[0]; assert.ok(b, 'there is a bridge'); let cut = 0;
  for (let x = Math.ceil(b.points[0][0]); x <= b.points.at(-1)[0]; x++) for (let z = -b.width / 2; z <= b.width / 2; z += 0.5) { const id = surface.deck.at(x, z); if (!id) continue; const over = surface.heightAt(x, z) - surface.deckHeight(id, x, z); assert.ok(over < 0.05, `earth above the deck at ${x},${z}: ${over.toFixed(2)}`); if (over > -1.3) cut++; }
  assert.ok(cut > 40, 'the hill comes up to the deck'); for (const [x, z, y] of [b.points[0], b.points.at(-1)]) assert.ok(Math.abs(surface.heightAt(x, z) - y) < 0.1, 'the bank meets the end of the deck');
}
{ // the steps of a bridge: all of one flight alike, 12 to 16 cm high, none on the level part, none for wheels
  const arch = [[0, 0, 1], [2, 0, 1.6], [4, 0, 2.2], [5, 2, 2.62], [9, 2, 2.62], [12, 2, 1.9], [15, 2, 1.0]], list = treads(arch, stepsFrom({ kind: 'steps' }));
  assert.ok(list.every(t => t.riser >= 0.12 && t.riser <= 0.16), 'height of a step'); assert.equal(list.filter(t => t.nose).length, Math.round(1.62 / 0.14) + Math.round(1.62 / 0.14)); assert.ok(list.every(t => t.x < 5 || t.x > 9), 'the middle is level');
  const tops = list.filter(t => t.x < 5 && t.nose).map(t => t.y); tops.forEach((y, k) => assert.ok(Math.abs(y - 1 - (k + 1) * list[0].riser) < 1e-6)); assert.ok(Math.abs(tops.at(-1) - 2.62) < 1e-6, 'the last step is level with the top');
  assert.equal(stepsFrom({ kind: 'street' }), Infinity); assert.equal(treads([[0, 0, 1], [20, 0, 2]], stepsFrom({ kind: 'footpath' })).length, 0, 'a ramp stays a ramp');
}
{ // the Caspian: a sea whose whole shore lies 28 m below the others is level with that shore, not with the ocean; behind a dyke the sea stays the sea
  const square = z0 => [[[-150, z0], [150, z0], [150, 150], [-150, 150], [-150, z0]]], sea = { rings: square(0), class: 'ocean', brunnel: '' };
  for (const [low, bed] of [[-28, -28], [-12, -12], [-28, -40]]) { const g = land((x, z) => (z > 0 ? 0 : -z / 50)); g.minElevation = low; g.water = g.heights.map(() => bed - low);
    const { surface } = town({ terrain: g, water: [sea], roads: [road([[0, -140], [0, -5]], 'secondary')] }), level = surface.waterAt(0, 60);
    assert.ok(level > -2.6 && level < 0.3, `an inland sea at the foot of its town: ${level.toFixed(2)}`); assert.ok(surface.heightAt(60, -8) < 1.6 && surface.heightAt(60, -60) < 1.8, 'no bank in front of the town'); }
  { const g = land((x, z) => (z > 0 || z < -30 ? 0 : 6)); g.minElevation = -4; g.water = g.heights.map(() => -8); const { surface } = town({ terrain: g, water: [sea] }), level = surface.waterAt(0, 60); assert.ok(level > 2.9 && level < 4, `the sea before a dyke: ${level.toFixed(2)}`); }
}
{ // a line jetty with its path on it, whatever the length of the path: level to its end, on the pier itself and not on a bridge down to the water
  for (let k = 0; k < 24; k++) { const L = 18 + k * 2.13, a = 0.1 * (k % 5), ux = Math.sin(a), uz = Math.cos(a), P = [[0, -20], [ux * L, uz * L]], q = [[-uz * 1.2, ux * 1.2], [ux * L - uz * 1.2, uz * L + ux * 1.2], [ux * L + uz * 1.2, uz * L - ux * 1.2], [uz * 1.2, -ux * 1.2]];
    const { surface } = town({ terrain: land((x, z) => (z > 0 ? 0 : 2.6)), water: [{ rings: [[[-150, 0], [150, 0], [150, 150], [-150, 150], [-150, 0]]], class: 'lake', brunnel: '' }], areas: [{ rings: [[...q, q[0]]], class: 'pier', subclass: 'pier', layer: 'transportation' }], roads: [road([[0, -20], [0, 0], P[1]], 'path')] });
    const hs = []; let y = null; for (let d = 4; d < L - 0.6; d++) hs.push(y = surface.groundAt(ux * d, uz * d, y)); assert.ok(Math.max(...hs) - Math.min(...hs) < 0.3, `jetty of ${L.toFixed(1)} m: ${hs.map(v => v.toFixed(1))}`); assert.equal(surface.bridges.length, 0);
    assert.ok(!surface.wet.at(ux * (L - 0.3), uz * (L - 0.3)) && surface.heightAt(ux * (L - 0.3), uz * (L - 0.3)) > surface.waterAt(ux * (L - 0.3), uz * (L - 0.3)) + 0.1, `the end of the jetty of ${L.toFixed(1)} m is dry`); }
}
{ // a pier at any slant to the map's squares: one edge round it, straight along both sides and as far from the middle on the one as on the other; a slit between two parts of a landing is closed
  const sea = [{ rings: [[[-150, 0], [150, 0], [150, 150], [-150, 150], [-150, 0]]], class: 'ocean', brunnel: '' }], pier = r => ({ rings: [[...r, r[0]]], class: 'pier', subclass: 'pier', layer: 'transportation' }), ground = land((x, z) => (z > 0 ? 0 : 2.6));
  for (let k = 0; k < 16; k++) { const a = -0.75 + k * 0.1, ux = Math.sin(a), uz = Math.cos(a), w = 2.6, L = 110, at = (d, o) => [ux * d + uz * o, uz * d - ux * o];
    const { scene, surface } = town({ terrain: ground, water: sea, areas: [pier([at(-8, w), at(L, w), at(L, -w), at(-8, -w)])], roads: [road([at(-14, 0.6), at(L - 1, 0.6)], 'path')] });
    const lines = finish(quayLines(scene, surface)).filter(l => l.kind.startsWith('pier') && l.points.some(p => p[0] * ux + p[1] * uz > 20)); assert.equal(lines.length, 1, `a pier at ${a.toFixed(2)}: its edge in ${lines.length} pieces`);
    for (const side of [-1, 1]) for (const p of lines[0].points) { const d = p[0] * ux + p[1] * uz, o = p[0] * uz - p[1] * ux; if (d > 10 && d < L - 3 && o * side > 0) assert.ok(Math.abs(o * side - w) < 0.3, `a pier at ${a.toFixed(2)}: its edge ${(o * side).toFixed(2)} m from the middle`); } }
  const { surface } = town({ terrain: ground, water: sea, areas: [pier([[-10, -5], [0, -5], [0, 40], [-10, 40]]), pier([[1, -5], [10, -5], [10, 40], [1, 40]])] }); for (let z = 5; z < 38; z++) assert.ok(!surface.wet.at(0.5, z), 'no slit in a landing'); assert.ok(surface.wet.at(14, 20));
}
console.log('Heights: flyover, ways up, four levels, steps, hill under a bridge, treads, inland sea, jetties, slanting piers, hillside, footing, shore and beyond passed');
