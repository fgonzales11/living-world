// The grass is worked out from numbers, not planted: the tiles a square asks for must be those its neighbour asks for on the same ground, a blade must never
// come back once distance has taken it, and the picture of the land must keep grass off what is paved.
import assert from 'node:assert/strict';
import { TILE, thinning, tileMap, liftShade } from '../src/style/grass.js';
import { growth, tallness, naturalGround } from '../src/style/land.js';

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
console.log('grass ok');
