import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Batch } from '../src/mesh.js';
import { holdWall, FADE } from '../src/style/street-glass.js';
import { planeShadow } from '../src/style/shadow-plane.js';
import { depthGLSL, OVER } from '../src/style/depth.js';
import { setReach, fadeEnd, farFade } from '../src/style/far-fade.js';
import { aroundPlan, townAround } from '../src/style/around.js';
import { tuck, ownHair, polygonArea } from '../src/geo.js';

// boxes made one after another never share a plane
{ const planes = []; for (let i = 0; i < 20; i++) { const b = new Batch(); b.box('c|#fff', 0, 0, 0, 1, 0, 1, 1, 1); const a = b.parts.get('c|#fff').pos.done(); planes.push(Math.max(...a)); }
  const s = [...planes].sort((p, q) => p - q); for (let i = 1; i < s.length; i++) assert.ok(s[i] - s[i - 1] > 2e-5, 'two boxes in one plane'); assert.ok(s.at(-1) < 1.001 && s[0] > 1); }
// buildings drawn over one another, or to the same line, neither: every wall moves into its own building, round a court as well, whichever way the ring runs
{ const box = (a, b) => [[a, a], [b, a], [b, b], [a, b]]; for (const turn of [r => r, r => [...r].reverse(), r => [...r, r[0]]]) { const was = [turn(box(0, 20)), turn(box(5, 15)).reverse()], now = tuck(was, 0.01);
    assert.ok(Math.abs(polygonArea(was) - polygonArea(now) - 0.01 * 120) < 0.01); for (const [k, lo, hi] of [[0, 0.01, 19.99], [1, 4.99, 15.01]]) for (const [x, z] of now[k]) for (const v of [x, z]) assert.ok(Math.min(Math.abs(v - lo), Math.abs(v - hi)) < 1e-9); }
  const h = Array.from({ length: 23 }, (_, i) => ownHair(i)).sort((a, b) => a - b); for (let i = 1; i < 23; i++) assert.ok(h[i] - h[i - 1] > 8e-4); assert.ok(h[0] > 0 && h[22] < 0.022); }
// what lies on a wall is brought forward by steps of depth, never by its slope
assert.equal(OVER.polygonOffsetFactor, 0); assert.ok(OVER.polygonOffsetUnits < 0);
for (const reversedDepthBuffer of [true, false]) { const s = depthGLSL({ capabilities: { reversedDepthBuffer } }); for (const f of ['isSky', 'clipDepth', 'metresAway']) assert.ok(s.includes(f + '(')); }
// the wall in the glass: fades in, holds, fades out before the next comes, and lets go at once when it is passed
{ const plane = (x, z, c) => new THREE.Plane(new THREE.Vector3(x, 0, z), c), eye = new THREE.Vector3(0, 2, 0), A = plane(1, 0, 5), B = plane(0, 1, 5), held = { plane: new THREE.Plane(), on: 0, has: false, at: null }; let t = 0; const go = w => holdWall(held, w, eye, t += 50);
  go(A); let last = 0; for (let i = 0; i < 12; i++) { const v = go(A); assert.ok(v >= last && v - last <= 0.05 / FADE + 1e-9); last = v; } assert.equal(last, 1);
  let steps = 0; while (held.plane.normal.x === 1 && steps++ < 50) { const v = go(B); assert.ok(last - v <= 0.05 / FADE + 1e-9); last = v; } assert.equal(last, 0); for (let i = 0; i < 12; i++) last = go(B); assert.equal(last, 1); assert.equal(held.plane.normal.z, 1);
  eye.set(0, 2, -9); assert.equal(go(null), 0); assert.equal(held.has, false); }
// three.js still has the lines that are changed
{ const s = THREE.ShaderChunk.shadowmap_pars_fragment; assert.ok(s.includes('leeway')); assert.equal(s.split('dot( rise, vogelDiskSample(').length - 1, 5); assert.equal(planeShadow('x'), 'x');
  assert.ok(!/= fwidth\( distanceToPlane \) \/ 2/.test(THREE.ShaderChunk.clipping_planes_fragment)); }
// small things are gone before their area is, at every reach
for (const k of [0.6, 0.8, 1, 1.5]) { setReach(k); for (const cell of [32, 48]) assert.ok(fadeEnd(95) <= (95 + cell * 0.71) * k - cell * 0.7071 + 0.3, `${k} ${cell}`); } setReach(1);
{ const a = farFade(new THREE.MeshStandardMaterial(), 9), b = farFade(new THREE.MeshStandardMaterial({ transparent: true }), 9); assert.equal(a.alphaToCoverage, true); assert.equal(b.alphaToCoverage, false); const s = { uniforms: {}, fragmentShader: '#include <opaque_fragment>' }; a.onBeforeCompile(s); assert.ok(s.fragmentShader.includes('uFadeRange') && s.uniforms.uFadeRange.value === 9); }
// the town round about: walls face outwards, stand on the ground and reach their height
{ const square = (x, z, w) => [x, z, x + w, z, x + w, z + w, x, z + w], plan = aroundPlan({ tiles: [[-500, -500, 500, 500]], list: [[12, 0, 4, 1, -1, -1, 7, ...square(100, 0, 20)], [0, 0, 0, 0, -1, -1, 9, ...square(-300, 40, 9)], [5]] });
  assert.equal(plan.list.length, 2); assert.ok(plan.covers(0, 0) && !plan.covers(900, 0)); assert.equal(aroundPlan(null), null); assert.equal(aroundPlan({ tiles: [], list: [] }), null);
  const it = townAround(plan, { half: 50, night: false, groundAt: () => 3, walls: ['#884433'], roofs: ['#777777'], pitched: 1, haze: new THREE.Color('#ccd'), storeys: () => 0 }); let r; do r = it.next(); while (!r.done); const g = r.value; assert.equal(g.children.length, 2);
  for (const m of g.children) { const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, I = m.geometry.index, v = i => new THREE.Vector3().fromBufferAttribute(P, i), c = m.geometry.boundingBox.getCenter(new THREE.Vector3());
    for (let i = 0; i < I.count; i += 3) { const [a, b, d] = [0, 1, 2].map(k => v(I.getX(i + k))), n = new THREE.Vector3().fromBufferAttribute(N, I.getX(i)), t = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize(); assert.ok(t.dot(n) > 0.9, 'a face turned the wrong way'); if (Math.abs(n.y) < 0.1 && a.y < 4) assert.ok(a.clone().add(b).add(d).divideScalar(3).sub(c).setY(0).dot(n) > 0, 'a wall that faces inwards'); }
  }
  const top = g.children.map(m => m.geometry.boundingBox.max.y).sort((a, b) => a - b); assert.ok(top[1] > 14.9 && top[0] < 14); assert.ok(g.children.every(m => m.geometry.boundingBox.min.y < 3)); }
console.log('Planes, offsets, fading, shade and the town round about passed');
