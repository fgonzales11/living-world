// What people are about (manners.js), and what comes of it in the street (traffic.js): errands by the hour and the weather, stops by the houses, two who walk
// together, someone who sits down and someone who gets up, and a wire on the ground that nobody goes near.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MOVES, crowd, errandOf, makeMood, makeTalk, nearDanger, KEEP_OFF } from '../src/manners.js';
import { makeTraffic, plan, TRAFFIC } from '../src/traffic.js';
import { buildRoadGraph } from '../src/road-graph.js';
const dice = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const info = JSON.parse(fs.readFileSync(new URL('../models/people/people.json', import.meta.url), 'utf8')), names = new Set(info.clips.map(c => c.name));
for (const sex of ['m', 'f']) for (const m of [...MOVES, 'walk2', 'slow']) assert.ok(names.has(`${sex}_${m}`), `${sex}_${m} is not among the clips`);
// fewer at night and in the rain; without an hour, all
assert.equal(crowd(undefined), 1); assert.equal(crowd(12, 'clear'), 1); assert.ok(crowd(3) < 0.4 && crowd(12, 'rain') < 1); for (let h = 0; h <= 24; h += 0.5) assert.ok(crowd(h) > 0.2 && crowd(h) <= 1);
const many = (hour, weather) => Array.from({ length: 2000 }, (_, i) => errandOf((i * 0.61803) % 1, { hour, weather })), mean = list => list.reduce((s, e) => s + e.pace, 0) / list.length;
assert.ok(mean(many(8)) > mean(many(14)) + 0.05, 'to work people walk faster than in the afternoon'); assert.ok(many(12, 'rain').filter(e => e.up).length > 1200 && !many(12).some(e => e.up), 'umbrellas in the rain, and only then');
for (const e of [...many(8), ...many(20, 'rain'), ...many(2, 'snow')]) assert.ok(e.pace > 0.85 && e.pace < 2, `${e.errand} at ${e.pace}`);
{ const mood = makeMood(0.3, dice(4)), seen = new Set(); let once = 0; for (let i = 0; i < 30 * 240; i++) { mood.step('idle', 1 / 30, { seconds: () => 4 }); seen.add(mood.once || mood.rest); if (mood.once) once++; } assert.ok(seen.size >= 5, `only ${[...seen]}`); assert.ok(once / 7200 > 0.1 && once / 7200 < 0.7, 'mostly at rest'); }
{ const talk = makeTalk('a', dice(2)); let turns = 0, was = 'a', a = 0; for (let i = 0; i < 30 * 120; i++) { const w = talk.step(1 / 30, 'a', 'b'); if (w !== was) turns++; was = w; if (w === 'a') a++; } assert.ok(turns > 8 && turns < 60 && a > 700 && a < 2900, `${turns} turns, ${a}`); }
assert.ok(nearDanger([[0, 0], [10, 0]], 5, 3, 4) && !nearDanger([[0, 0], [10, 0]], 5, 5, 4) && !nearDanger(null, 0, 0, 9));
// a town of blocks
const line = (kind, width, sidewalk, ...points) => ({ kind, width, sidewalk, points }), roads = [-160, -80, 0, 80, 160].flatMap(a => [line('street', 7, 2.4, [a, -250], [a, 250]), line('street', 7, 2.4, [-250, a], [250, a])]);
const kind = (x, z) => { const d = Math.min(...[-160, -80, 0, 80, 160].flatMap(a => [Math.abs(x - a), Math.abs(z - a)])); return d < 3.5 ? 16 : d < 5.9 ? 12 : 0; };
const town = more => ({ graph: buildRoadGraph(roads, 500, { side: 'right' }), roads, side: 'right', half: 250, ground: () => 0, walkable: () => true, rail: () => false, signals: () => [], crossings: () => [], movers: [], kind, ...more });
const me = { x: 44, z: 40, y: 0, heading: 0, v: 0, half: 0.3, long: 0.3 }, limits = { ...TRAFFIC, cars: 0, people: 40, peopleNear: 0, peopleFar: 240, peopleGone: 400, peopleFull: Infinity }, run = (t, s, each) => { for (let i = 0; i < s * 30; i++) { t.step(1 / 30, me, null, !i); each?.(i); } };
{ const t = makeTraffic(limits, dice(3)), stops = new Map(), was = new Map(); let seen = 0, stood = 0, pairs = 0, spin = 0, leap = 0, road = 0; t.enter(town());
  run(t, 200, () => { for (const p of t.people) { seen++; const w = was.get(p); if (w) { const d = Math.atan2(Math.sin(p.heading - w[2]), Math.cos(p.heading - w[2])); if (Math.abs(d) > 0.13) spin++; if (Math.hypot(p.x - w[0], p.z - w[1]) > 0.15) leap++; } was.set(p, [p.x, p.z, p.heading]); if (p.act && p.act.lead <= 0 && p.v < 0.05) { stood++; stops.set(p.act.kind, (stops.get(p.act.kind) || 0) + 1); if (kind(p.x, p.z) >= 14) road++; } if (p.with && p.abreast) pairs++; } });
  assert.ok(stops.size >= 4, `they stop for ${[...stops.keys()]}`); assert.ok(stood / seen > 0.02 && stood / seen < 0.2, `standing ${(stood / seen).toFixed(3)} of the time`); assert.ok(pairs / seen > 0.02, 'some walk two and two'); assert.equal(road, 0, 'nobody stops on the roadway'); assert.equal(spin, 0, 'nobody spins round'); assert.ok(leap / seen < 1e-4, `${leap} leaps`);
  console.log(`  ${[...stops.keys()].join(', ')}; standing ${(100 * stood / seen).toFixed(0)}% of the time, ${(100 * pairs / seen).toFixed(0)}% beside someone`); 
  // someone goes to a place by the houses and is handed over there; and one who stood there walks off as the same person
  let done = 0; for (const p of [...t.people]) { const x = p.x + Math.sin(p.heading) * 2 + Math.cos(p.heading) * 0.8, z = p.z + Math.cos(p.heading) * 2 - Math.sin(p.heading) * 0.8; if (kind(x, z) >= 14 || !t.settle(p, x, z)) continue; run(t, 12); if (!p.arrived) continue; assert.ok(Math.hypot(p.x - x, p.z - z) < 0.12); t.leave(p); assert.ok(!t.people.includes(p));
    const q = t.join({ id: p.id, look: p.look, x, y: 0, z, heading: p.heading }); if (!q) continue; let far = 0, px = q.x, pz = q.z; for (let i = 0; i < 300; i++) { t.step(1 / 30, me, null); far = Math.max(far, Math.hypot(q.x - px, q.z - pz)); px = q.x; pz = q.z; } assert.equal(q.id, p.id); assert.ok(far < 0.1, `it leapt ${far} m`); assert.ok(Math.hypot(q.x - x, q.z - z) > 2, 'and walks on'); if (++done > 3) break; }
  assert.ok(done > 2, `${done} sat down and got up`); }
// a live wire on the ground: nobody comes within reach of it, and those who come towards it stop, look and go back
{ const wire = [[4.6, 40], [4.6, 44]], t = makeTraffic(limits, dice(8)); let least = 99, stare = 0; t.enter(town({ danger: () => wire })); run(t, 200, () => { for (const p of t.people) { if (nearDanger(wire, p.x, p.z, KEEP_OFF)) least = Math.min(least, Math.hypot(p.x - 4.6, p.z - 42)); if (p.act?.kind === 'stare') stare++; } });
  assert.ok(least > KEEP_OFF - 2, `someone came within ${least.toFixed(1)} m of the wire`); assert.ok(stare > 0, 'they look at it'); }
console.log('Manners: errands by the hour, stops, pairs, coming and going, and a berth for a live wire');
