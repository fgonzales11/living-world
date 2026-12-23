// Heights: a road that passes over another, a street along a hill, houses on a slope and out in the water, and what is made up beyond the square.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScene } from '../src/spec.js';
import { buildSurface } from '../src/surface.js';
import { footing } from '../src/footing.js';
import { beyondField } from '../src/beyond.js';
import { shoreCut } from '../src/quays.js';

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
console.log('Heights: flyover, hillside, footing, shore and beyond passed');
