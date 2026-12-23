// What changes in view when the next square of the live map is swapped in: builds two overlapping squares of one place and compares, kind by kind, what
// stands on the ground they share. Run (the map is fetched, or read from RAW, a folder of towns kept by town-in-node.mjs):
//   npx tsx web/street/tools/shared-ground.mjs <place of height-places.mjs, or lat,lon> [metres east] [metres south]
// Columns: how many in the one square and in the other, those only in the first, those only in the second, and those that stand in both but turned, sized
// or coloured otherwise. (A shift of whole steps, as 200 m, hides what is counted from the square's own middle.) SIZE: the squares' width; JSON_OUT: a file.
// tests/shared-ground.mjs asks the same of a made-up town.
import fs from 'node:fs';
import * as THREE from 'three';

/** Pictures are not looked at here: a canvas that takes everything and paints nothing. */
export function stubCanvas() {
  const context = () => { const own = { canvas: null, measureText: s => ({ width: String(s).length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 8 }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), getContextAttributes: () => ({}), createPattern: () => ({ setTransform() {} }) };
    own.getImageData = own.createImageData = (x, y, w = x, h = y) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }); own.createLinearGradient = own.createRadialGradient = () => ({ addColorStop() {} });
    return new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } }); };
  const element = () => { let g; const c = { width: 1, height: 1, style: {}, getContext: () => { g ??= context(); g.canvas = c; return g; }, toDataURL: () => '', addEventListener() {}, removeEventListener() {}, setAttribute() {} }; return c; };
  globalThis.document = { createElement: element, createElementNS: element, addEventListener() {}, body: { append() {} }, fonts: { ready: Promise.resolve(), load: async () => [] } }; globalThis.window ??= globalThis; globalThis.self ??= globalThis;
  globalThis.DOMMatrix ??= class { translate() { return this; } scale() { return this; } rotate() { return this; } }; globalThis.Path2D ??= class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} addPath() {} };
}

/** Everything that stands in a built town, by kind, at its place on the common map: { kind: [[x, z, turn, height, colour], ...] }. */
export function thingsOf(world, scene) {
  const out = {}, m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), [ox, oz] = scene.origin || [0, 0], put = (k, thing) => (out[k] ||= []).push(thing);
  world.city.updateMatrixWorld(true);
  world.city.traverse(o => { if (!o.isInstancedMesh) return; let part = ''; for (let a = o.parent; a && a !== world.city; a = a.parent) if (a.name) part = a.name;
    if (part === 'Trees' && !/^(Tree pot|Contact)/.test(o.name)) return;                                    // (the plants themselves are held by nearness to whoever looks: they are taken from the list below)
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(p, q, s); if (s.x < 1e-6 || p.y < -400 || (!p.x && !p.z)) continue;   // (a lamp that is out, a place kept free)
      v.set(0, 0, 1).applyQuaternion(q); put(part + '/' + (o.name || '?'), [p.x + ox, p.z + oz, Math.atan2(v.x, v.z), s.y, o.instanceColor ? [0, 1, 2].map(j => o.instanceColor.array[i * 3 + j]) : null]); } });
  for (const t of world.surface?.treeList || []) put('Plants/' + t.kind, [t.x + ox, t.z + oz, 0, t.height, null]);
  return out;
}

/** The kinds of two towns on the ground both hold, [{ kind, a, b, gone, added, otherwise, where }], those that differ most first. margin: how far in from the edges; near: how far a thing may have moved and still be the same. */
export function compareGround(A, B, size, margin = 12, near = 0.3) {
  const [a, b] = [A, B].map(t => t.scene.origin || [0, 0]), x0 = Math.max(a[0], b[0]) - size / 2 + margin, x1 = Math.min(a[0], b[0]) + size / 2 - margin, z0 = Math.max(a[1], b[1]) - size / 2 + margin, z1 = Math.min(a[1], b[1]) + size / 2 - margin, rows = [];
  const shared = list => (list || []).filter(p => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1), key = (x, z) => Math.floor(x) + ',' + Math.floor(z);
  for (const kind of new Set([...Object.keys(A.things), ...Object.keys(B.things)])) {
    const P = shared(A.things[kind]), Q = shared(B.things[kind]), cells = new Map(), used = new Set(), lost = []; let otherwise = 0; if (!P.length && !Q.length) continue;
    for (const q of Q) { const k = key(q[0], q[1]); (cells.get(k) || cells.set(k, []).get(k)).push(q); }
    for (const p of P) { let hit = null, d = near; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cells.get(key(p[0] + i, p[1] + j)) || []) { const e = Math.hypot(q[0] - p[0], q[1] - p[1]); if (e < d && !used.has(q)) { hit = q; d = e; } }
      if (!hit) { lost.push(p); continue; } used.add(hit); const turn = hit[2] - p[2];
      if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.1 || Math.abs(hit[3] - p[3]) > 0.05 * p[3] || (p[4] && hit[4] && p[4].some((c, j) => Math.abs(c - hit[4][j]) > 0.03))) otherwise++; }
    rows.push({ kind, a: P.length, b: Q.length, gone: lost.length, added: Q.length - used.size, otherwise, where: [...lost, ...Q.filter(q => !used.has(q))].slice(0, 4).map(p => p[0].toFixed(0) + ',' + p[1].toFixed(0)).join(' ') });
  }
  return rows.sort((p, q) => q.gone + q.added + q.otherwise - p.gone - p.added - p.otherwise);
}

if (process.argv[1]?.endsWith('shared-ground.mjs') && process.argv[1].includes('tools')) {
  const { rawTown, loadPreset, stubPictures } = await import('./town-in-node.mjs'), { PLACES } = await import('./height-places.mjs'), { buildScene } = await import('../src/spec.js'), { townSteps } = await import('../src/world.js'), { finish } = await import('../src/steps.js'), { makeFrame, toLat, toLon, toX, toN } = await import('../../src/stream/frame.ts');
  stubCanvas(); if (process.env.SHARP) stubPictures(); const [name, east = '173', south = '87'] = process.argv.slice(2), at = PLACES[name] || name.split(',').map(Number), size = +(process.env.SIZE || 500), f = makeFrame(at[0], at[1], 1), next = [toLat(f, -south), toLon(f, +east)], g = makeFrame(next[0], next[1], 1);
  const raws = [await rawTown(at, { size, cache: process.env.RAW }), await rawTown(next, { size, cache: process.env.RAW })]; raws[0].origin = [0, 0]; raws[1].origin = [-toX(g, at[1]), toN(g, at[0])]; delete globalThis.OffscreenCanvas;
  const [A, B] = raws.map(raw => { const preset = loadPreset(raw.region.preset), scene = buildScene(raw, preset); return { scene, things: thingsOf(finish(townSteps(scene, preset, { life: false })), scene) }; }), rows = compareGround(A, B, size);
  console.log(name, 'shifted by', raws[1].origin.map(v => v.toFixed(0)).join(',')); console.log('kind'.padEnd(40), 'first second   gone  added otherwise'); for (const r of rows) console.log(r.kind.padEnd(40), ...[r.a, r.b, r.gone, r.added, r.otherwise].map(v => String(v).padStart(6)), ' ', r.where);
  if (process.env.JSON_OUT) fs.writeFileSync(process.env.JSON_OUT, JSON.stringify(rows));
}
