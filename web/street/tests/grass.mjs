// The grass is worked out from numbers, not planted: the tiles a square asks for must be those its neighbour asks for on the same ground, a blade must never
// come back once distance has taken it, and the picture of the land must keep grass off what is paved.
import assert from 'node:assert/strict';
import { TILE, thinning, tileMap, liftShade } from '../src/style/grass.js';
import { growth, tallness, naturalGround } from '../src/style/land.js';
import { climateAt, wildLand } from '../src/style/wild.js';
import { dimness } from '../src/style/post-pipeline.js';

for (let d = 0.5, last = 1; d < 80; d += 0.5) { const k = thinning(d); assert.ok(k <= last && k > 0); last = k; }
assert.equal(thinning(1), 1, 'all of it underfoot');
const cm = kind => tallness(growth(kind)) * 100;
assert.ok(cm('golf') >= 3 && cm('garden') <= 6, 'a mown lawn is 3 to 6 cm'); assert.ok(cm('park') > cm('garden') && cm('park') < 12); assert.ok(cm('meadow') > 25 && cm('heath') > 30, 'wild ground is knee-high');

// two squares of 60 m that overlap, the second lying 37.3 m east and 11.9 m south of the first; one lawn, known in metres from the first one's middle
const lawn = (x, z) => x > 5 && x < 24 && z > -12 && z < 20, surface = { heightAt: (x, z) => 0 * x * z };
const square = origin => { const size = 60, n = 240, data = new Uint8Array(n * n * 4); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (lawn((c + 0.5) / 4 - 30 + origin[0], (r + 0.5) / 4 - 30 + origin[1])) data[(r * n + c) * 4] = 255; return { n, size, half: 30, origin, data }; };
const tiles = origin => { const it = tileMap(square(origin), surface); let step; while (!(step = it.next()).done); const { i0, j0, m, on } = step.value, out = new Set(); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) if (on[j * m + i]) out.add((i0 + i) + ',' + (j0 + j)); return out; };
const a = tiles([0, 0]), b = tiles([37.3, 11.9]);
assert.ok(a.has(`${Math.floor(10 / TILE)},${Math.floor(3 / TILE)}`), 'grass where the lawn is'); assert.ok(!a.has(`${Math.floor(-10 / TILE)},0`), 'none where it is not');
for (const id of b) { const [i, j] = id.split(',').map(Number); if ((i + 1) * TILE < 28 && (j + 1) * TILE < 28) assert.ok(a.has(id), 'the same tile in the next square: ' + id); }
assert.ok(b.size > 60);

// the dark sheets under plants go where grass stands, and stay on paving
{ const at = [[10, 3, 2], [-20, 0, 1], [15, -5, 0.5], [-22, 9, 2.4]], array = new Float32Array(64); at.forEach(([x, z, r], i) => { array[i * 16] = array[i * 16 + 10] = r; array[i * 16 + 5] = array[i * 16 + 15] = 1; array[i * 16 + 12] = x; array[i * 16 + 14] = z; });
  const sheets = { isInstancedMesh: true, count: 4, visible: true, instanceMatrix: { array } }, gone = liftShade(sheets, square([0, 0]));
  assert.deepEqual(gone, [{ x: 10, z: 3, crown: 4 }, { x: 15, z: -5, crown: 1 }]); assert.equal(sheets.count, 2); assert.equal(array[12], -20); assert.equal(array[28], -22); assert.deepEqual(liftShade(undefined, square([0, 0])), []); }

const G = { grass: '#75a557', wood: '#5d924c', farm: '#90a860', lot: '#94a071', sand: '#d8cfae', play: '#cdb98f' }, dressed = (season, weather, wet = false) => naturalGround({ name: 'europe', ground: { ...G }, mood: { wet }, conditions: { season, weather } }).ground;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), vivid = h => { const c = rgb(h); return (Math.max(...c) - Math.min(...c)) / Math.max(...c); }, sum = h => rgb(h).reduce((p, q) => p + q);
for (const season of ['spring', 'summer', 'autumn', 'winter']) { const g = dressed(season, 'clear').grass; assert.ok(sum(g) < sum(G.grass), season + ': darker than paint'); assert.ok(rgb(g)[1] >= rgb(g)[0] - 2 && vivid(g) < 0.62, season + ': green, but not poison green'); }
assert.ok(sum(dressed('summer', 'rain', true).grass) < sum(dressed('summer', 'clear').grass), 'wet grass is darker'); assert.ok(sum(dressed('winter', 'snow').grass) > 600, 'snow lies on it');
assert.equal(naturalGround({ name: 'storybook', ground: G }).natural, undefined, 'the drawn look keeps its colours');

// land no map speaks of: by climate, the same in two squares that share it, thick beside a motorway, thin in a dense town, never on a road, and worked out in short steps
for (const [name, lat, lon, want] of [['Los Angeles', 34.03, -118.2, 'dry'], ['San Francisco', 37.8, -122.4, 'dry'], ['Phoenix', 33.4, -112, 'arid'], ['Madrid', 40.4, -3.7, 'dry'], ['Tokyo', 35.7, 139.7, 'mild'], ['London', 51.5, -0.1, 'mild'], ['Boston', 42.4, -71, 'mild'], ['Paris', 48.9, 2.3, 'mild'], ['Singapore', 1.3, 103.8, 'wet'], ['Miami', 25.8, -80.1, 'wet'], ['Cairo', 30, 31.2, 'arid'], ['Dubai', 25.2, 55.3, 'arid'], ['Sydney', -33.9, 151.2, 'mild'], ['Cape Town', -33.9, 18.4, 'dry'], ['Santiago', -33.4, -70.7, 'dry'], ['Seattle', 47.6, -122.3, 'mild']]) assert.equal(climateAt(lat, lon), want, name);
{ const size = 200, m = 101, flat = { n: m, step: 2, heights: new Float32Array(m * m) }, motorway = ox => [[-400 - ox, 10], [400 - ox, 10]];
  const survey = (ox, center) => { /* (a street runs through both) */ const it = wildLand({ size, center, origin: [ox, 0], roads: [{ kind: 'arterial', width: 14, points: motorway(ox) }, { kind: 'street', width: 8, sidewalk: 2, points: [[-400, -60], [400, -60]] }], buildings: [] }, { terrain: flat }, { canvas: false }); let s; while (!(s = it.next()).done); return s.value; };
  const a = survey(0, [51.5, 0]), b = survey(60, [51.5, 0]), mean = (w, z) => { let t = 0; for (let c = 0; c < w.n; c++) t += w.cover[Math.floor((z + 100) / 2) * w.n + c]; return t / w.n; };
  for (let r = 0; r < a.n; r++) for (let c = 66; c < a.n - 36; c++) assert.ok(Math.abs(a.cover[r * a.n + c] - b.cover[r * a.n + c - 30]) < 0.02, 'the same ground in the next square');
  assert.ok(mean(a, 25) > 0.6, 'a motorway has a green side'); assert.ok(mean(a, 17.5) < 0.3, 'and a shoulder of stones'); assert.ok(mean(survey(0, [33.4, -112]), 60) < 0.3, 'little grows in a desert'); assert.ok(a.bushes.some(q => q.z > 20 && q.z < 32), 'shrubs along it'); }
assert.equal(dimness(0, 0.8), 0, 'at noon the picture stays as it was'); assert.ok(dimness(0, 0.05) > 0.9 && dimness(0, 0.3) < 0.3 && dimness(0.55, 0.8) === 0.55); assert.equal(dimness(-1, 0), 0, 'and in a drawn look at any hour');
console.log('grass ok');
