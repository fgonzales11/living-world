// Past the edge of the square: how hilly the land is, where it is town and where open country, and the tone of the country in every weather and at night.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { reliefOf, settledField, beyondField, ringsBeyond } from '../src/beyond.js';
import { openTone, townTone, bankTone, matchBeyond } from '../src/style/grass.js';
import { naturalGround } from '../src/style/land.js';

// the relief: from the heights the map gives, whatever their level; a bad reading or two does not make a plain hilly
const land = (n, f) => ({ afar: { count: n, heights: Array.from({ length: n * n }, (_, i) => f(i % n, Math.floor(i / n))) } });
assert.equal(reliefOf(undefined), 0); assert.equal(reliefOf({}), 0); assert.equal(reliefOf({ afar: { count: 5, heights: [1, 2] } }), 0, 'heights that do not fill the square say nothing');
assert.equal(reliefOf(land(20, () => 900)), 0, 'high and flat is flat');
assert.equal(reliefOf(land(20, x => x * 0.8)), 0, 'a town on a slope of 15 m keeps the haze of a street');
assert.equal(reliefOf(land(20, x => x * 6)), 1, 'hills');
assert.equal(reliefOf(land(20, (x, z) => (x + z === 0 ? 500 : 3))), 0, 'one wrong height is not a hill');
const half = reliefOf(land(20, x => x * 2)); assert.ok(half > 0.2 && half < 0.8, 'between the two it goes over evenly'); assert.equal(reliefOf(land(20, x => x * 2 - 300)), half, 'below the sea as above it');

// the town: houses of 12 x 12 m every 24 m to the east, nothing to the west, one farm to the north
const HALF = 250, house = (x, z, s = 12) => [6, 0, 2, 1, 0, 0, 1, x, z, x + s, z, x + s, z + s, x, z + s], list = [house(-20, -600)];
for (let x = 260; x < 800; x += 24) for (let z = -800; z < 800; z += 24) list.push(house(x, z));
const tiles = [[-870, -870, 870, 870]], at = settledField({ tiles, list }, HALF);
assert.equal(at(500, 0), 1, 'houses all round'); assert.equal(at(-500, 0), 0, 'open country'); assert.ok(at(-20, -600) < 0.1, 'a farm is not a town');
assert.ok(at(HALF + 5, 0) > 0.95, 'the square itself, of which this list says nothing, does not thin out the town beside it');
for (const [x, z] of [[9999, 9999], [-9999, 40], [0, 0]]) { const v = at(x, z); assert.ok(v >= 0 && v <= 1, 'sound everywhere'); }
let step = 0; for (let x = -860, was = at(-861, 100); x < 860; x += 2) { const v = at(x, 100); step = Math.max(step, Math.abs(v - was)); was = v; } assert.ok(step < 0.12, `no hard line where the houses end (${step.toFixed(3)} in 2 m)`);
const turned = settledField({ tiles, list: list.map(b => [...b.slice(0, 7), ...Array.from({ length: 4 }, (_, i) => b.slice(7 + (3 - i) * 2, 9 + (3 - i) * 2)).flat()]) }, HALF); assert.equal(turned(500, 0), 1, 'outlines may run either way round');
assert.equal(settledField(undefined, HALF), null); assert.equal(settledField({ tiles: [], list }, HALF), null, 'the map says nothing: no guess'); assert.equal(settledField({ tiles, list: [] }, HALF)(400, 0), 0, 'the map says there is nothing there: open country');

// on a phone the map is read 260 m out and no further, and not on every side: past that it is as the nearest land that is known, neither all town nor all fields
{ const near = list.filter(b => Math.max(Math.abs(b[7]), Math.abs(b[8])) < 510), part = settledField({ tiles: [[-300, -510, 510, 510]], list: near }, HALF);
  assert.equal(part(800, 0), 1, 'the town runs on where the map stops'); assert.equal(part(-290, 0), 0, 'open country at the edge of what was read'); assert.equal(part(-800, 0), 0, 'and behind it');
  const only = settledField({ tiles: [[HALF, -510, 510, 510]], list: near }, HALF); assert.equal(only(-800, 0), 1, 'nothing is known there: as the land that is known'); for (const [x, z] of [[9999, 9999], [0, 0], [-300, 40]]) assert.ok(Number.isFinite(only(x, z)), 'sound everywhere'); }
// the list holds so many buildings and no more, the nearest first: that the far ones are missing does not make fields of a town
{ const row = []; for (let x = -860; x < 860; x += 18) for (let z = -860; z < 860; z += 18) if (Math.max(Math.abs(x), Math.abs(z)) > HALF) row.push(house(x, z));
  row.sort((a, b) => Math.max(Math.abs(a[7]), Math.abs(a[8])) - Math.max(Math.abs(b[7]), Math.abs(b[8]))); const cut = row.slice(0, 5200), reach = Math.max(Math.abs(cut.at(-1)[7]), Math.abs(cut.at(-1)[8]));
  assert.ok(reach < 800, `the list ends within the land that was read (${reach} m)`); assert.equal(settledField({ tiles, list: cut }, HALF)(860, 0), 1, 'the town goes on'); }
// one great barn is ground without grass, but not a town
{ const barn = settledField({ tiles, list: [house(400, 0, 60)] }, HALF), homes = settledField({ tiles, list: [house(400, 0, 60)] }, HALF, 250); assert.ok(barn(430, 30) > 0.3, 'its yard'); assert.equal(barn(800, 30), 0, 'and fields behind it'); assert.equal(homes(430, 30), 0, 'no houses'); assert.equal(settledField({ tiles, list }, HALF, 250)(500, 0), 1, 'a town of houses is one all the same'); }

// the sea off a town that holds no more of it than the mouth of a river, and on a phone, where the map tells 320 m: the sea runs on to its horizon and not to a far shore, and nobody builds in it
{ const n = 89, cell = 10, reach = 320, half = 125, flat = { half, terrain: { waterLevel: [] }, heightAt: () => 5, waterAt: () => 1, wet: { at: () => 0 } };
  const field = shore => beyondField({ water: [{ kind: 'river' }], outside: { n, cell, reach, rows: Array.from({ length: n * n }, (_, i) => (shore(((i % n) + 0.5) * cell - 445, (Math.floor(i / n) + 0.5) * cell - 445) ? '1' : '0')).join('') } }, flat);
  const bay = field((x, z) => z > 260); for (const d of [200, 380, 550, 700, 1500, 2800]) { assert.equal(bay.broad(0, half + d, d > 500 ? 140 : 60), true, `the sea at ${d} m`); assert.equal(bay.broad(0, -half - d, d > 500 ? 140 : 60), false, `the land behind the town at ${d} m`); }
  for (const d of [330, 450, 630]) { assert.equal(bay.place(20, half + d, 10, 10), null, `no house is made up in the sea at ${d} m`); assert.ok(bay.place(20, -half - d, 10, 10), 'but on land they are'); }
  const brook = field((x, z) => z > 0 && Math.abs(x) < 20); for (const d of [550, 1500, 2800]) assert.equal(brook.broad(0, half + d, 140), false, 'a river of 40 m does not run to the horizon as a wedge'); }

// the rings of the land: one lies where the map's picture of the water ends, and no two in one place, or the faces between them have no size and no light, and came out as black slits with a glare round them
for (const size of [250, 500]) for (const told of [undefined, 0, 5, 12, 15, 16, 310, 630, 650, 670, 1590, 9999]) { const r = ringsBeyond(size, told); assert.equal(r.length, 21); assert.equal(r[0], 0, 'the land begins at the edge'); assert.ok(r.every((d, i) => !i || d > r[i - 1]), `each ring lies farther out (${size}, ${told}: ${r})`); }
assert.equal(ringsBeyond(500, 650).filter(d => d === 650).length, 1); assert.ok(ringsBeyond(250, 310).includes(310)); assert.equal(ringsBeyond(500, 0)[1], 10, 'no picture of the water: nothing is moved');
// the same in whole towns: one far from any water, one with a river outside it and none within (it was a hole in the ground with the sky in it), and one with a river of its own
{ const { stubCanvas } = await import('../tools/shared-ground.mjs'); stubCanvas(); const { buildScene } = await import('../src/spec.js'), { townSteps } = await import('../src/world.js'), { finish } = await import('../src/steps.js');
  const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8')), preset = read('presets/japan-city.json'), demo = read('examples/demo-town/raw.json'), dry = { ...demo, water: [], waterways: [] }, half = demo.size / 2;
  const n = Math.ceil(2 * (half + 660) / 10), at = i => (i + 0.5) * 10 - n * 5, river = { cell: 10, n, reach: 660, rows: Array.from({ length: n * n }, (_, i) => (at(i % n) > half + 60 && at(i % n) < half + 420 ? '1' : '0')).join('') };
  for (const [name, raw, own, out] of [['far from water', dry, false, false], ['a river outside', { ...dry, outside: river }, false, true], ['a river of its own', demo, true, false]]) {
    const world = finish(townSteps(buildScene(raw, preset), preset, { life: false })), mesh = world.environment.getObjectByName('Land beyond'), g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, index = g.index.array, used = new Set(index);
    assert.equal(!!world.water, own, name); assert.ok([...P].every(Number.isFinite), `${name}: the land is somewhere`); for (const i of used) assert.ok(Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) > 0.99, `${name}: every point of the land and of its hem has a side that is lit`);
    if (own) continue; const m = (g.attributes.position.count) / 22; assert.ok(index.length >= 20 * m * 6, `${name}: no face is left out of the land`); assert.equal(!!g.attributes.aWet, out, `${name}: it is painted as water only where there is some`); assert.equal(!!mesh.material.waterBeyond, out);
    if (!out) continue; assert.equal(g.attributes.aWet.count, g.attributes.position.count); assert.ok(g.attributes.aWet.array.some(Boolean) && !g.attributes.aWet.array.slice(-m).some(Boolean), 'the hem is land');
    const { ShaderLib } = await import('three'), shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader }; for (const part of [mesh.material, world.environment.getObjectByName('Land beyond, depth').material]) { const s = { ...shader, uniforms: {} }; part.onBeforeCompile(s, null); assert.ok(s.uniforms.uFar.value === mesh.material.waterBeyond && /wetHere \* \(/.test(s.fragmentShader) && /diffuseColor\.rgb = mix\(diffuseColor\.rgb, uDeep/.test(s.fragmentShader) && /vWet = aWet/.test(s.vertexShader), 'the water is in the shader'); assert.ok(/gl_FragColor\.a \*= 1\.0 - wetHere/.test(s.fragmentShader) && s.fragmentShader.lastIndexOf('gl_FragColor.a *=') > s.fragmentShader.lastIndexOf('gl_FragColor.a ='), 'and thins out far away, as the last word on it'); }
    let gone = false; mesh.material.waterBeyond.addEventListener('dispose', () => { gone = true; }); (await import('../src/world.js')).disposeWorld(world); assert.ok(gone, 'and its picture leaves the graphics card with the town'); } }

// the tone: land in every season and weather, never the pale grey of the haze, and never lighter than by day
const G = { grass: '#75a557', wood: '#5d924c', farm: '#90a860', lot: '#94a071', sand: '#d8cfae', play: '#cdb98f' }, look = (season, weather, night = false) => naturalGround({ name: 'north-america', ground: { ...G }, mood: { wet: weather === 'rain', night }, conditions: { season, weather } });
const lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
for (const center of [[38.61, -122.66], [51.5, -0.1], [1.3, 103.8], [24.5, 54.4]]) for (const season of ['spring', 'summer', 'autumn', 'winter']) {
  const c = openTone({ center }, look(season, 'clear')), wet = openTone({ center }, look(season, 'rain')), night = openTone({ center }, look(season, 'clear', true));
  assert.ok([c.r, c.g, c.b].every(Number.isFinite) && lum(c) > 0.02 && lum(c) < 0.45, `${center} ${season}: a tone of ground (${lum(c).toFixed(3)})`); assert.ok(c.b < c.r && c.b < c.g, 'earth and grass, not water');
  assert.ok(lum(wet) <= lum(c) + 1e-9, 'no lighter when wet'); assert.ok(lum(night) < lum(c), 'darker by night');
  const t = townTone({ center }, look(season, 'clear')), tw = townTone({ center }, look(season, 'rain')), tn = townTone({ center }, look(season, 'clear', true)), spread = q => (Math.max(q.r, q.g, q.b) - Math.min(q.r, q.g, q.b)) / Math.max(q.r, q.g, q.b);
  for (const water of [[{ kind: 'ocean' }], [{ kind: 'river' }], []]) { const bed = w => bankTone({ center, water }, w), dry = bed(look(season, 'clear')); assert.ok(lum(bed(look(season, 'rain'))) < lum(dry) && lum(bed(look(season, 'clear', true))) < (lum(dry) > 0.4 ? 0.7 : 1) * lum(dry), 'the bed along the shore is darker wet and by night, no white band'); if (!water.some(w => w.kind === 'ocean')) assert.ok(lum(dry) < 0.25, `${center}: a river has banks of earth, not of white sand (${lum(dry).toFixed(3)})`); }
  assert.ok(lum(t) > 0.05 && lum(t) < 0.3 && t.b < t.r && t.b < t.g, `${center} ${season}: streets and yards, not a sheet of haze (${lum(t).toFixed(3)})`); assert.ok(spread(t) <= spread(c), 'greyer than open country'); assert.ok(lum(tw) < lum(t) && lum(tn) < lum(t), 'darker wet and by night');
}
assert.equal(openTone({}, { ground: G }), null, 'the drawn looks keep their flat colours'); assert.equal(townTone({}, { ground: G }), null); assert.equal(bankTone({}, { ground: G }), null);
assert.doesNotThrow(() => { matchBeyond(null, look('summer', 'clear')); matchBeyond(null, {}); });
console.log('open country: ok');
