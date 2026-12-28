// What is heard, as numbers (soundscape.js): louder by a busy road than in a park, birds in the morning and none in the rain, crickets on a summer night, water
// near water, nothing beyond full scale; and nothing at all, and no error, where there is no audio.
import assert from 'node:assert/strict';
import { hear, around, footing, pacing, createSoundscape, LOUD } from '../src/soundscape.js';
import { C } from '../src/surface.js';
const place = more => ({ trees: 0, green: 0, near: 0, wet: 0, road: 0, ...more }), road = place({ road: 0.9 }), park = place({ trees: 1, green: 1 }), sum = L => Object.entries(L).reduce((s, [k, v]) => s + (LOUD[k] || 0) * v, 0);
assert.ok(hear({ place: road, hour: 9 }).wash > 2 * hear({ place: park, hour: 9 }).wash); assert.ok(hear({ place: road, hour: 3 }).hum < 0.5 * hear({ place: road, hour: 13 }).hum, 'a quiet night');
assert.ok(hear({ place: park, hour: 5.5 }).birds > hear({ place: park, hour: 14 }).birds && hear({ place: park, hour: 14 }).birds > 2); assert.equal(hear({ place: park, hour: 14, weather: 'rain' }).birds, 0); assert.ok(hear({ place: park, hour: 1 }).birds < 0.01);
assert.ok(hear({ place: park, hour: 22 }).crickets > 0.5 && hear({ place: park, hour: 22, season: 'winter' }).crickets === 0 && hear({ place: park, hour: 13 }).crickets === 0 && hear({ place: road, hour: 22 }).crickets === 0);
assert.ok(hear({ place: place({ near: 0.9, wet: 0.5 }) }).water > 0.7 && hear({ place: road }).water === 0); assert.ok(hear({ place: road, weather: 'rain' }).rain > 0.5 && hear({ place: road }).rain === 0); assert.ok(hear({ place: park, wind: 3, gust: 1.2 }).wind > 2 * hear({ place: park, wind: 1, gust: 0.5 }).wind);
let most = 0; for (const p of [road, park, place({ near: 1, wet: 1, road: 1, trees: 1 })]) for (const weather of ['clear', 'rain', 'snow']) for (const season of ['spring', 'summer', 'autumn', 'winter']) for (let hour = 0; hour <= 24; hour += 1.5) for (const wind of [0.3, 1, 4]) for (const gust of [0.1, 1.35]) { const L = hear({ place: p, hour, weather, season, wind, gust, talking: 3, cars: 14, high: hour * 6 }); for (const [k, v] of Object.entries(L)) assert.ok(Number.isFinite(v) && v >= 0 && (k === 'birds' || v <= 1.6), `${k} ${v}`); most = Math.max(most, sum(L)); }
assert.ok(most < 0.45, `all the lasting layers together come to ${most.toFixed(2)}`);
// a made-up ground: water east of x = 40, grass west of x = -10, an avenue between
const surface = { half: 250, wet: { at: x => (x > 40 ? 1 : 0) }, classAt: x => (x < -10 ? C.GRASS : C.ARTERIAL), treeList: Array.from({ length: 40 }, (_, i) => ({ x: -30 - (i % 8) * 3, z: (i >> 3) * 5 })) };
const west = around(surface, { x: -40, z: 10 }), east = around(surface, { x: 30, z: 0 }), mid = around(surface, { x: 0, z: 0 }); assert.ok(west.trees > 0.8 && west.green > 0.7 && west.near === 0); assert.ok(east.near > 0.7 && east.road > 0.7); assert.ok(mid.road > 0.9);
assert.equal(footing(C.SIDEWALK, 'clear').on, 'hard'); assert.equal(footing(C.GRASS, 'rain').on, 'grass'); assert.ok(footing(C.STREET, 'rain').wet); assert.equal(footing(C.STREET, 'snow').on, 'snow'); assert.ok(pacing(1.3) > 0.6 && pacing(1.3) < 0.85 && pacing(4.6) > 1.2 && pacing(4.6) < 1.7);
const silent = createSoundscape({ listen: false }); assert.equal(silent.on, false); silent.volume = 0.3; assert.equal(silent.volume, 0.3); silent.volume = 7; assert.equal(silent.volume, 1, 'never more than full'); silent.update(0.03, {}); assert.equal(silent.context, null);
console.log(`Sound: layers follow the place, the hour and the weather; together at most ${most.toFixed(2)} of full scale`);
