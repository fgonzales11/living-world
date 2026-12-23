import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WAVES, EXPOSURE, waveHeight, waterPalette } from '../src/style/water.js';
import { QUALITY, quality, setLevel } from '../src/style/quality.js';
// the swell: bounded by the sum of its heights, level on average, and the same water seen from the next square (phase from the common origin)
const most = WAVES.slice(0, 4).reduce((s, w) => s + w[2], 0); let sum = 0, peak = 0, n = 0;
for (let x = -200; x <= 200; x += 7.3) for (let z = -200; z <= 200; z += 9.1) { const h = waveHeight(x, z, 12.5); sum += h; peak = Math.max(peak, Math.abs(h)); n++; }
assert.ok(peak <= most + 1e-9 && peak > most * 0.5, 'swell height out of range'); assert.ok(Math.abs(sum / n) < 0.01, 'the swell is not level on average');
{ const origin = [40, -65], shift = [-120, 250], here = [13, 21], there = [here[0] + shift[0], here[1] + shift[1]], next = [origin[0] - shift[0], origin[1] - shift[1]];   // enter.ts: the next square's origin is the old one less the shift
  assert.equal(waveHeight(here[0] + origin[0], here[1] + origin[1], 3), waveHeight(there[0] + next[0], there[1] + next[1], 3)); }
for (let i = 1; i < WAVES.length; i++) assert.ok(WAVES[i][1] < WAVES[i - 1][1] && WAVES[i][2] < WAVES[i - 1][2], 'waves run from long and high to short and low');
assert.ok(WAVES[3][1] >= 8, 'the 2 m sheet cannot carry a wave shorter than four of its cells');
assert.ok(EXPOSURE.ocean > EXPOSURE.river && EXPOSURE.river > EXPOSURE.canal && EXPOSURE.canal > EXPOSURE.pond && EXPOSURE.fountain === 0);
const lum = c => c.r * 0.3 + c.g * 0.55 + c.b * 0.15, warm = waterPalette(25), cold = waterPalette(60), mid = waterPalette(40);
for (const p of [warm, cold, mid]) { assert.ok(lum(p.deep) < lum(p.shallow)); assert.ok(lum(p.freshDeep) < lum(p.freshShallow)); }
assert.ok(warm.shallow.g > cold.shallow.g && warm.shallow.g > warm.shallow.r * 2, 'a warm sea is turquoise in the shallows');
{ const sat = c => (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)); assert.ok(sat(mid.shallow) < 0.03 && lum(mid.shallow) < 0.05 && sat(warm.shallow) > 0.3, 'only a warm sea is bright: a bay or harbour is dark grey-green'); assert.ok(lum(mid.freshShallow) < 0.05); }
assert.ok(mid.freshShallow.r / mid.freshShallow.b > mid.shallow.r / mid.shallow.b, 'a river is browner than the sea');
// levels: a number at every level, phones no finer than 1
assert.deepEqual(['low', 'medium', 'high', 'ultra'].map(l => QUALITY[l].water), [0, 1, 2, 3]); setLevel('ultra', { lite: true }); assert.equal(quality.water, 1); setLevel('ultra', { lite: false });
// the shader compares no depths itself (the renderer may run with reversed depth)
const src = fs.readFileSync(new URL('../src/style/water.js', import.meta.url), 'utf8');
assert.ok(!/gl_FragCoord\.z|gl_FragDepth|tDepth|depthTexture/.test(src), 'water.js must not read or compare depth');
console.log('Water: swell, common origin, palette and levels passed');
