// The green beyond the square: what the worker gathers is what the page reads back, and no tree may stand in water, on a road or in a building.
import assert from 'node:assert/strict';
import { farCollector, farPlan } from '../src/style/far-green.js';

const far = farCollector(250, 1500);
far.land([[[300, -200], [900, -200], [900, 400], [300, 400]]], 'park');
far.land([[[-1200, -1200], [-600, -1200], [-600, -600], [-1200, -600]]], 'wood');
far.land([[[0, 600], [100, 600], [100, 700], [0, 700]]], 'residential');                          // not green: nothing
far.water([[[500, 0], [700, 0], [700, 200], [500, 200]]]);
far.road([[300, 300], [900, 300]], 8);
far.building([[[400, -100], [440, -100], [440, -60], [400, -60]]]);
far.tree(100, 100, 'maple', 9); far.tree(1000, 50, 'maple', 9); far.tree(5000, 0, '', 0);          // within the square and out of reach: neither is kept
const data = JSON.parse(JSON.stringify(far.finish())), plan = farPlan(data);
assert.ok(plan, 'reads back');
assert.equal(plan.kind(350, -150), 1); assert.equal(plan.kind(-900, -900), 2); assert.equal(plan.kind(50, 650), 0); assert.equal(plan.kind(600, 100), 255);
assert.equal(plan.kind(9999, 0), 0, 'nothing out of reach');
assert.ok(plan.blocked(600, 100), 'water'); assert.ok(plan.blocked(600, 300), 'road'); assert.ok(plan.blocked(420, -80), 'building'); assert.ok(!plan.blocked(350, -150), 'open park');
assert.deepEqual(plan.trees, [[1000, 50, 'maple', 9]]);
assert.ok(JSON.stringify(data).length < 4000, 'small on the wire');
assert.equal(farCollector(250).finish(), null, 'nothing gathered, nothing sent');
assert.equal(farPlan({ half: 250, reach: 1500, coarse: { cell: 12, n: 5000, rle: [] }, fine: { cell: 4, n: 10, rle: [] } }), null, 'refuses what is not sound');
console.log('far-green ok');
