import assert from 'node:assert/strict';
import { LEVELS, QUALITY, quality, setLevel, setVegetation, nextLevel, createPace } from '../src/style/quality.js';
assert.equal(quality.level, 'ultra');
for (const k of Object.keys(QUALITY.ultra)) for (let i = 1; i < LEVELS.length; i++) assert.ok(QUALITY[LEVELS[i]][k] >= QUALITY[LEVELS[i - 1]][k], `${k} does not shrink from ${LEVELS[i - 1]} to ${LEVELS[i]}`);
assert.equal(nextLevel('ultra', 55), 'ultra'); assert.equal(nextLevel('ultra', 28), 'high'); assert.equal(nextLevel('high', 20), 'medium'); assert.equal(nextLevel('medium', 27), 'medium'); assert.equal(nextLevel('medium', 20), 'low'); assert.equal(nextLevel('low', 5), 'low');
setVegetation(100); assert.equal(quality.trees, 100); assert.equal(quality.leaves, 100); setLevel('low'); assert.equal(quality.trees, 100); assert.equal(quality.leaves, 25);
setVegetation(null); assert.equal(quality.trees, QUALITY.low.trees);
setLevel('ultra', { lite: true }); assert.equal(quality.people, 4); assert.equal(quality.shadow, 1536); assert.equal(quality.trees, 350);
setVegetation(800); assert.equal(quality.trees, 800); assert.equal(quality.leaves, 30);
const run = (gap, frames, pace = createPace()) => { const said = []; for (let i = 0; i < frames; i++) { const f = pace.add(gap(i)); if (f) said.push(Math.round(f)); } return said; };
assert.ok(run(() => 16.7, 900).every(f => f === 60), 'a quick picture is found quick');
assert.ok(run(i => (i % 6 < 2 ? 600 : 17), 400).every(f => f > 50), 'stops of half a second are not taken for slow drawing');
{ const said = run(() => 40, 300); assert.equal(said[0], 25); assert.ok(run(() => 40, 170).length === 0, 'one slow span is not enough'); }
assert.equal(run(() => 200, 32)[0], 5); assert.ok(run(() => 3000, 7).length > 0, 'a page that takes seconds for a frame is judged too'); assert.equal(run(() => 60000, 9).length, 0);
console.log('Quality levels, vegetation reach and automatic steps passed');
