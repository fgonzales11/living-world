// Walks in a straight line through several squares of the built street page and fails when walking on would stop the picture or fill the memory:
//   npm run live:build && node web/street/tools/walk-check.mjs dist-live "at=37.8080,-122.4100&name=SF&size=250" [squares=3] [heading=2.42] [--draw] [--gpu] [--alloc] [--census] [--step=15] [--grow=25] [--speed=10] [--quality=ultra] [--profile=out.cpuprofile] [--slow=120]
// It says: the longest steps of the background job (play.js, hakoniwaTrace), the frames above --slow ms and what was in them, the programs linked and the
// largest uploads inside frames, whether each town left behind was collected (WeakRef + gc), and the heap and the graphics memory after each crossing.
// Without --draw the picture itself is not drawn (no graphics card here: SwiftShader would take seconds a frame); everything else is as in the page.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = require('playwright');
const args = process.argv.slice(2), flag = (n, d) => { const a = args.find(a => a.startsWith(`--${n}`)); return a ? (a.includes('=') ? a.split('=')[1] : true) : d; };
const [dir, query, squares = '3', heading = '2.42'] = args.filter(a => !a.startsWith('--'));
if (!dir || !query) { console.log('usage: walk-check.mjs <built folder> "<query of street.html>" [squares] [heading] [--draw] [--step=ms] [--grow=MB] [--speed=m/s] [--profile=file]'); process.exit(2); }
const draw = flag('draw', false), maxStep = +flag('step', 15), grow = +flag('grow', 25), speed = +flag('speed', 10), level = flag('quality', 'ultra'), slowMs = +flag('slow', 120), profileTo = flag('profile', '');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const p = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise(r => srv.on('listening', r));
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: [...(flag('gpu', false) ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), '--js-flags=--expose-gc', '--enable-precise-memory-info'], ...(flag('gpu', false) ? { headless: false } : {}) });   // --gpu: the computer's own graphics card, in a window (with --draw)
const pg = await b.newPage({ viewport: { width: 640, height: 360 } }); pg.on('pageerror', e => console.log('PAGEERR', e.message, e.stack?.slice(0, 500)));
pg.on('console', m => { if (m.text().startsWith('walk:')) return console.log(m.text()); if (m.type() === 'error' && !/GPU stall|swiftshader/i.test(m.text())) console.log('error', m.text().slice(0, 400)); });
await pg.addInitScript(() => {
  sessionStorage.setItem('lb.force', '1'); const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => window.__hold ? 0 : raf(f);
  // every WebGL call that can stop a frame is timed: G.calls [name, ms, detail] since the last G.take()
  const G = window.__gl = { calls: [], links: 0, inDraw: 0, take() { const c = G.calls; G.calls = []; return c; } };
  const P = WebGL2RenderingContext.prototype, wrap = (n, detail) => { const f = P[n]; P[n] = function (...a) { const t = performance.now(), r = f.apply(this, a), ms = performance.now() - t; if (n === 'linkProgram') { G.links++; if (!/compileAsync/.test(new Error().stack)) G.inDraw++; } if (ms > 2 || n === 'linkProgram') G.calls.push([n, ms, detail?.(a) ?? '']); return r; }; };
  for (const n of ['linkProgram', 'getProgramInfoLog', 'getProgramParameter', 'getShaderInfoLog', 'getUniformLocation', 'getActiveUniform', 'useProgram', 'clientWaitSync', 'finish', 'readPixels', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'generateMipmap']) wrap(n);
  for (const n of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'texImage3D', 'texSubImage3D']) wrap(n, a => { const src = a.at(-1), w = n === 'texStorage2D' ? [a[3], a[4]] : a.length <= 7 ? [src?.width, src?.height] : n.includes('Sub') ? [a[4], a[5]] : [a[3], a[4]]; return w.join('x'); });
  for (const n of ['bufferData', 'bufferSubData']) wrap(n, a => `${Math.round((a[1]?.byteLength ?? a[1] ?? 0) / 1024)}k`);
});
const allocTo = flag('alloc', ''), heapCdp = allocTo ? await pg.context().newCDPSession(pg) : null;                  // --alloc: which functions made what is still in the heap at the end (sampled)
if (heapCdp) { await heapCdp.send('HeapProfiler.enable'); await heapCdp.send('HeapProfiler.startSampling', { samplingInterval: 32768, ...(flag('churn', false) ? { includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } : {}) }); }   // --churn with --alloc: everything made, also what was collected since
const t0 = Date.now(); await pg.goto(`http://localhost:${srv.address().port}/street.html?${query}`);
await pg.waitForFunction(() => globalThis.hakoniwa?.state?.world && document.getElementById('veil')?.classList.contains('out'), null, { timeout: 300000, polling: 500 }); console.log('built', ((Date.now() - t0) / 1000).toFixed(1) + 's');
await pg.evaluate(async ({ draw, level, shot }) => { window.__hold = true; const g = hakoniwa.game; g.setQuality(level); g.setAuto(false);
  { const info = g.renderer.info; info.autoReset = false; g.stepFrame(33); info.reset(); g.stepFrame(33); console.log('walk: one picture drawn with ' + info.render.calls + ' draw calls, ' + info.render.triangles + ' triangles'); info.autoReset = true;   // (counted over every pass of one picture)
    const seen = new Set(), list = []; hakoniwa.state.world.city.parent.traverse(o => { const g = o.geometry; if (!g || seen.has(g)) return; seen.add(g); let bytes = 0; for (const a of [...Object.values(g.attributes), g.index]) if (a && !a.isInterleavedBufferAttribute) bytes += a.count * a.itemSize * (a.array?.BYTES_PER_ELEMENT ?? a.sent?.make.BYTES_PER_ELEMENT ?? 4); list.push([bytes, g.attributes.position?.count ?? 0, o.name || o.type]); });
    console.log('walk: the ten largest shapes [MB, vertices, name]: ' + list.sort((a, b) => b[0] - a[0]).slice(0, 10).map(e => (e[0] / 1048576).toFixed(1) + ' ' + e[1] + ' ' + e[2].slice(0, 30)).join(' | ')); }
  if (shot) window.__shot = g.renderer.domElement.toDataURL('image/png');
  window.__render = g.pipeline.render;
  if (!draw) g.pipeline.render = (scene, eye) => { scene.onBeforeRender(g.renderer, scene, eye); scene.onAfterRender(g.renderer, scene, eye); };   // (what the game does round each picture still happens)
  const trace = globalThis.hakoniwaTrace = []; let idle = 0;                // (and the jobs the first town leaves behind are let run out: they send shapes to the graphics card)
  for (let i = 0; i < 40 || (idle < 40 && i < 4000); i++) { const n = trace.length; g.stepFrame(33); idle = trace.length === n ? idle + 1 : 0; await new Promise(r => setTimeout(r, 5)); } globalThis.hakoniwaTrace = null; }, { draw, level, shot: Boolean(flag('shot', '')) });
if (flag('shot', '')) fs.writeFileSync(flag('shot', ''), Buffer.from((await pg.evaluate(() => window.__shot)).split(',')[1], 'base64'));   // --shot=file.png: the picture as first drawn, to lay beside another build's
const cdp = await pg.context().newCDPSession(pg);
// --census: everything alive of the kinds that hold the bulk (array buffers, canvases, bitmaps), whether or not the scene still names it
async function census(label) { if (!flag('census', false)) return; await pg.evaluate(() => { gc(); gc(); });
  const count = async (proto, fn) => { const { result } = await cdp.send('Runtime.evaluate', { expression: proto }), { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
    const r = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: fn, returnByValue: true }); await cdp.send('Runtime.releaseObject', { objectId: objects.objectId }); return r.result.value; };
  const sizes = `function () { const by = {}; let total = 0; for (const o of this) { const b = SIZE; total += b; const k = KEY; const e = by[k] ||= [0, 0]; e[0]++; e[1] += b; } return Math.round(total / 1048576) + ' MB in ' + this.length + ': ' + Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).map(([k, e]) => k + ' x' + e[0] + ' ' + Math.round(e[1] / 1048576) + 'MB').join(', '); }`;
  console.log(`census ${label}: heap ${await pg.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576))} MB`);
  console.log('  arrays the scene still names: ' + await pg.evaluate(() => { const seen = new Set(), by = {}; let total = 0; const add = (n, a) => { const buf = a?.buffer; if (!buf || seen.has(buf)) return; seen.add(buf); total += buf.byteLength; by[n] = (by[n] || 0) + buf.byteLength; }, nm = o => (o.name || o.type).replace(/[0-9.,#-]+/g, '#').slice(0, 26);
    hakoniwa.state.world.city.parent.traverse(o => { const g = o.geometry; if (g) { for (const a of Object.values(g.attributes)) add('geometry ' + nm(o), (a.data || a).array); add('geometry ' + nm(o), g.index?.array); }
      if (o.isInstancedMesh) { add('instances ' + nm(o), o.instanceMatrix.array); add('instances ' + nm(o), o.instanceColor?.array); }
      for (const m of [o.material].flat()) if (m) for (const [k, v] of Object.entries(m)) if (v?.isTexture) add('picture ' + k + ' ' + (m.name || nm(o)).replace(/[0-9.,#-]+/g, '#').slice(0, 20), v.image?.data); });
    return Math.round(total / 1048576) + ' MB: ' + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 24).map(([n, b]) => n + ' ' + Math.round(b / 1048576) + 'MB').join(', '); }));
  console.log('  canvases ' + await count('HTMLCanvasElement.prototype', sizes.replace('SIZE', 'o.width * o.height * 4').replace('KEY', "o.width + 'x' + o.height + (o.isConnected ? ' on the page' : '')")));
  console.log('  bitmaps ' + await count('ImageBitmap.prototype', sizes.replace('SIZE', 'o.width * o.height * 4').replace('KEY', "o.width + 'x' + o.height"))); }
await census('at the start');
if (profileTo) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
const out = await pg.evaluate(async ({ squares, h, speed, slowMs }) => {
  const g = hakoniwa.game, p = g.player.position, mem = () => { gc(); gc(); return Math.round(performance.memory.usedJSHeapSize / 1048576); }, gpu = () => ({ ...g.renderer.info.memory, programs: g.renderer.info.programs.length });
  const slow = [], frames = [], swaps = [], towns = [], late = [], known = new Set(g.renderer.info.programs), inFrame = { links: 0, calls: {} }; const kept = {}, parts = w => ({ raw: hakoniwa.state.raw === undefined ? null : w.raw0, scene: w.scene, surface: w.surface, city: w.city, ground: w.ground, foliage: w.foliage, life: w.life }); globalThis.hakoniwaTrace = []; g.keys.add('KeyW'); g.face?.(h);
  (function __walkStart() { const t = performance.now(); while (performance.now() - t < 30); })(); const gaps = [], gapMs = Math.max(40, slowMs / 3); let lastEnd = 0;
  let w = hakoniwa.state.world, last = performance.now(), built = 0; w.raw0 = hakoniwa.state.raw; const T0 = last, start = { heap: mem(), gpu: gpu() }; console.log('walk: start ' + JSON.stringify(start)); __gl.take(); __gl.links = __gl.inDraw = 0;
  while (swaps.length < squares && performance.now() - T0 < 600000) {
    const now = performance.now(), d = Math.min(0.1, (now - last) / 1000) * speed; last = now; p.x += Math.sin(h) * d; p.z += Math.cos(h) * d;
    const n = hakoniwaTrace.length, a = performance.now(); if (lastEnd && a - lastEnd > gapMs) gaps.push([Math.round(lastEnd - T0), Math.round(a - lastEnd)]); g.stepFrame(33); lastEnd = performance.now(); const ms = performance.now() - a, calls = __gl.take(), steps = hakoniwaTrace.slice(n);
    if (__gl.inDraw) { late.push([Math.round(a - T0), __gl.inDraw, g.renderer.info.programs.filter(q => !known.has(q)).map(q => q.name).join(',')]); __gl.inDraw = 0; } for (const q of g.renderer.info.programs) known.add(q);
    frames.push(ms); for (const [name, t] of calls) { const e = inFrame.calls[name] ||= [0, 0, 0]; e[0]++; e[1] += t; e[2] = Math.max(e[2], t); }
    if (ms > slowMs) slow.push([Math.round(a - T0), Math.round(ms), steps.filter(e => e[1] > 8).map(e => e[0] + ':' + Math.round(e[1])).join(' '), calls.filter(c => c[1] > 8).map(c => `${c[0]}${c[2] ? '(' + c[2] + ')' : ''}:${Math.round(c[1])}`).join(' '), Math.round(ms - steps.reduce((s, e) => s + e[1], 0))]);
    if (hakoniwa.state.world !== w) {                                                               // crossed: stand still until the town left behind is taken apart, then measure what is held
      towns.push(new WeakRef(w)); for (const [k, o] of Object.entries(parts(w))) if (o) (kept[k] ||= []).push(new WeakRef(o)); w = null; g.keys.delete('KeyW'); const links = __gl.links, at = Math.round(a - T0), end = performance.now() + 180000; let idle = 0;
      while (performance.now() < end && idle < 30) { const n = hakoniwaTrace.length; g.stepFrame(33); idle = hakoniwaTrace.length === n ? idle + 1 : 0; await new Promise(r => setTimeout(r, 5)); }
      await new Promise(r => setTimeout(r, 50)); gc(); await new Promise(r => setTimeout(r, 50));
      swaps.push({ at, frame: Math.round(ms), links, heap: mem(), ...gpu(), alive: towns.filter(t => t.deref()).length, disposeSteps: hakoniwaTrace.filter(e => e[0] === 'dispose').length, waited: Math.round(performance.now() - end + 180000), held: Object.fromEntries(Object.entries(kept).map(([k, l]) => [k, l.filter(t => t.deref()).length]).filter(e => e[1])) }); console.log('walk: crossed ' + JSON.stringify(swaps.at(-1))); __gl.take(); w = hakoniwa.state.world; w.raw0 = hakoniwa.state.raw; g.keys.add('KeyW'); last = performance.now(); lastEnd = 0; }
    await new Promise(r => setTimeout(r, 1));
  }
  g.keys.delete('KeyW'); w = null;
  for (let i = 0; i < 200 && towns.at(-1)?.deref(); i++) { g.stepFrame(33); await new Promise(r => setTimeout(r, 20)); gc(); }   // (the town left last is let go a little after the crossing)
  { const o = kept.surface?.[0]?.deref(), last = towns.at(-1)?.deref(); if (o) o.__leakMark = { leak: 1 }; if (last) last.__leakLast = { leak: 2 }; }                       // for --snapshot: the first town's ground, if it is still held
  const by = {}; for (const [n, ms] of hakoniwaTrace) { const e = by[n] ||= [0, 0, 0]; e[0]++; e[1] += ms; e[2] = Math.max(e[2], ms); }
  frames.sort((a, b) => a - b); const q = f => Math.round(frames[Math.min(frames.length - 1, Math.floor(frames.length * f))] * 10) / 10;
  return { slow, gaps, swaps, start, alive: towns.map(t => Boolean(t.deref())), frames: { n: frames.length, median: q(0.5), p95: q(0.95), p99: q(0.99), longest: q(1) }, links: __gl.links, late,
    calls: Object.entries(inFrame.calls).sort((a, b) => b[1][2] - a[1][2]).map(([n, e]) => `${n} n${e[0]} sum${Math.round(e[1])} max${Math.round(e[2])}`),
    steps: Object.entries(by).sort((a, b) => b[1][2] - a[1][2]).map(([n, e]) => [n, e[0], Math.round(e[1]), Math.round(e[2] * 10) / 10]), took: Math.round((performance.now() - T0) / 1000) };
}, { squares: +squares, h: +heading, speed, slowMs });
await census('at the end');
// --pictures: every wall picture whose numbers the page let go is read back from the graphics card; one that comes back empty was sent again from nothing
const blank = !flag('pictures', false) ? null : await pg.evaluate(() => { const g = hakoniwa.game, gl = g.renderer.getContext(), seen = new Set(), out = { let: 0, kept: 0, blank: [], dark: [] };
  hakoniwa.state.world.city.parent.traverse(o => { for (const m of [o.material].flat()) { const v = m?.map; if (!v?.userData.shed || seen.has(v)) continue; seen.add(v); const image = v.source.data; if (image.data) { out.kept++; continue; } out.let++;
    const t = g.renderer.properties.get(v).__webglTexture; if (!t) { out.blank.push(m.name + ' (not on the card)'); continue; }
    const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), fb = gl.createFramebuffer(), px = new Uint8Array(image.width * image.height * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.readPixels(0, 0, image.width, image.height, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.deleteFramebuffer(fb); let sum = 0; for (let i = 0; i < px.length; i += 16) sum += px[i] + px[i + 1] + px[i + 2] + px[i + 3]; if (!sum) out.blank.push(m.name); } });
  hakoniwa.state.world.city.parent.traverse(o => { for (const m of [o.material].flat()) if (m?.color && m.color.r + m.color.g + m.color.b < 0.02 && !m.map) out.dark.push((o.name || o.type) + ':' + m.name); });
  out.dark = [...new Set(out.dark)].slice(0, 12); return out; });
if (blank) console.log('wall pictures let go: ' + blank.let + ', still on the page: ' + blank.kept + ', empty on the card: ' + (blank.blank.join(', ') || 'none') + '; black things without a picture: ' + blank.dark.join(', '));
if (flag('shot', '') && +squares) fs.writeFileSync(flag('shot', '').replace(/\.png$/, '') + '.end.png', Buffer.from((await pg.evaluate(() => { const g = hakoniwa.game; g.pipeline.render = window.__render; g.stepFrame(33); g.stepFrame(33); return g.renderer.domElement.toDataURL('image/png'); })).split(',')[1], 'base64'));   // and the picture after the walk, really drawn
if (flag('snapshot', '')) { const file = fs.openSync(flag('snapshot'), 'w'); cdp.on('HeapProfiler.addHeapSnapshotChunk', m => fs.writeSync(file, m.chunk)); await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); fs.closeSync(file); }   // (who holds it: tools/held-by.py)
if (heapCdp) { const { profile } = await heapCdp.send('HeapProfiler.getSamplingProfile'), self = new Map(), tot = new Map();
  const walk = (n, path) => { const f = n.callFrame, name = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`, here = [...path, name]; if (n.selfSize) { self.set(name, (self.get(name) || 0) + n.selfSize); for (const m of new Set(here)) tot.set(m, (tot.get(m) || 0) + n.selfSize); } for (const c of n.children || []) walk(c, here); };
  walk(profile.head, []); const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n, v]) => `  ${(v / 1048576).toFixed(1)} MB ${n}`).join('\n');
  console.log('still in the heap, by the function that made it:\n' + top(self, 40) + '\nand by whoever called it:\n' + top(tot, 60)); if (allocTo !== true) fs.writeFileSync(allocTo, JSON.stringify(profile)); }
if (profileTo) { const { profile } = await cdp.send('Profiler.stop'); fs.writeFileSync(profileTo, JSON.stringify(profile));
  // what filled each wait between two frames and each slow frame: the functions with most time in the samples of that stretch
  const N = new Map(profile.nodes.map(n => [n.id, n])), par = new Map(); for (const n of profile.nodes) for (const c of n.children || []) par.set(c, n.id);
  const nm = n => `${n.callFrame.functionName || '(anon)'}@${n.callFrame.url.split('/').pop().slice(0, 18)}:${n.callFrame.lineNumber + 1}`; let t = 0, zero = null; const S = profile.samples.map((id, i) => { t += (profile.timeDeltas[i] || 0) / 1000; if (zero == null && N.get(id).callFrame.functionName === '__walkStart') zero = t; return [t, id, (profile.timeDeltas[i + 1] || 0) / 1000]; });
  const inside = (a, d, k = 12) => { const tot = new Map(), self = new Map(); for (const [at, id, dt] of S) if (at >= zero + 30 + a - 3 && at <= zero + 30 + a + d + 3) { self.set(nm(N.get(id)), (self.get(nm(N.get(id))) || 0) + dt); const seen = new Set(); for (let q = id; q; q = par.get(q)) { const m = nm(N.get(q)); if (!seen.has(m)) { seen.add(m); tot.set(m, (tot.get(m) || 0) + dt); } } }
    const top = m => [...m].filter(e => !/^\((root|program|idle)\)/.test(e[0]) && !/^\(anon\)@:/.test(e[0])).sort((x, y) => y[1] - x[1]).slice(0, k).map(([n, v]) => `${Math.round(v)} ${n}`).join(' | '); return `self: ${top(self)}\n      in all: ${top(tot)}`; };
  out.gapsTold = out.gaps.map(([a, d]) => `  [${a}, ${d}] ${inside(a, d)}`); out.slowTold = out.slow.filter(f => f[4] > slowMs / 2).map(f => `  [${f[0]}, ${f[1]}, outside steps ${f[4]}] ${inside(f[0], f[1])}`); }
await b.close(); srv.close();
console.log(`${out.swaps.length} squares crossed in ${out.took} s; frames ${JSON.stringify(out.frames)}`);
console.log('slow frames [ms into the walk, ms, steps, WebGL calls, ms outside the steps]:'); for (const s of out.slow) console.log(' ', JSON.stringify(s));
console.log('waits between two frames [ms into the walk, ms]:', JSON.stringify(out.gaps)); if (out.gapsTold) console.log(out.gapsTold.join('\n') + '\nslow frames that no step explains:\n' + out.slowTold.join('\n'));
console.log('steps of the background job [name, times, ms in all, longest]:'); for (const s of out.steps.slice(0, +flag('top', 24))) console.log(' ', s.join(' '));
console.log('WebGL calls above 2 ms inside frames:', out.calls.join(' | ') || 'none', `; programs linked while walking: ${out.links}`);
console.log('programs first made while a frame was drawn, not ahead of it [ms, how many, kinds]:', JSON.stringify(out.late));
console.log('start', JSON.stringify(out.start)); console.log('after each crossing, the town left behind taken apart:'); for (const c of out.swaps) console.log(' ', JSON.stringify(c));
const bad = [];
if (blank?.blank.length) bad.push(`wall pictures empty on the graphics card: ${blank.blank.join(', ')}`);
if (out.swaps.length < +squares) bad.push(`only ${out.swaps.length} of ${squares} squares were crossed`);
{ const held = out.alive.map((a, i) => a ? i + 1 : 0).filter(Boolean), early = held.filter(n => n < out.alive.length);   // the town left last is still named by the page for a while (a heap snapshot finds nothing holding it): only earlier ones count
  if (early.length) bad.push(`towns left behind and still held: number ${early.join(', ')} of the ${out.alive.length} left`); else if (held.length) console.log(`(the town left last is not collected yet${out.alive.length < 2 ? ': cross two squares or more to see that towns are let go' : ''})`); }
const long = out.steps.filter(s => s[3] > maxStep); if (long.length) bad.push(`steps above ${maxStep} ms: ${long.map(s => `${s[0]} ${s[3]}`).join(', ')}`);
const first = out.swaps[0], end = out.swaps.at(-1);                                                // (the first crossing is the measure: what loads late, people and vehicles, is there by then)
if (end && end !== first && end.heap - first.heap > grow) bad.push(`the heap grew from ${first.heap} MB after the first crossing to ${end.heap} MB after the last`);
for (const k of ['geometries', 'textures', 'programs']) if (end && end[k] > first[k] * 1.15 + 10) bad.push(`${k} on the graphics card grew from ${first[k]} to ${end[k]}`);
if (bad.length) { console.log('FAILED\n  ' + bad.join('\n  ')); process.exit(1); } console.log('ok');
