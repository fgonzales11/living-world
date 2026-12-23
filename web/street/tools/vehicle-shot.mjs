// Pictures of the vehicles alone, without a town: node web/street/tools/vehicle-shot.mjs <out.png> '<json: [{ kind, x, z, rot, paint }]>' '<json: [[eye], [target]]>' [width height]
// It draws them with vehicles.js itself (the fleet, its levels of detail and materials) under a plain sky, with the software renderer.
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = require('playwright'); const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [,, out, cars = '[{"kind":"sedan"}]', view = '[[4,1.6,5],[0,0.6,0]]', w = '960', h = '540', near = '45'] = process.argv;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const page = `<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'; import { Sky } from 'three/addons/objects/Sky.js';
import { createFleet, makeConcept } from '/web/street/src/vehicles.js'; import { quality } from '/web/street/src/style/quality.js'; import { paintFor } from '/web/street/src/vehicle-kinds.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(${w}, ${h}); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.45; r.shadowMap.enabled = true; document.body.append(r.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, ${w} / ${h}, 0.1, 500), [eye, to] = ${view}; cam.position.set(...eye); cam.lookAt(...to); cam.updateMatrixWorld();
const sky = new Sky(); sky.scale.setScalar(1000); sky.material.uniforms.sunPosition.value.set(0.4, 0.5, 0.3); const pm = new THREE.PMREMGenerator(r), es = new THREE.Scene(); es.add(sky); scene.environment = pm.fromScene(es).texture; scene.add(sky);
const sun = new THREE.DirectionalLight('#fff4e0', 2.2); sun.position.set(8, 10, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 }); sun.shadow.bias = -0.0005; scene.add(sun, new THREE.HemisphereLight('#bcd4ee', '#55504a', 0.6));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: '#4a4c4f', roughness: 0.9 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
quality.near = ${near}; const fleet = createFleet(); scene.add(fleet.group); await fleet.load(); await (await import('/web/street/src/seated.js')).loadSeated().catch(() => {}); await new Promise(r => setTimeout(r, 300)); const cars = ${cars};
fleet.begin(cam); cars.forEach((c, i) => { if (c.kind === 'ride') return; const m = new THREE.Matrix4().makeRotationY(c.rot || 0).setPosition(c.x || 0, 0, c.z || 0); fleet.add(c.kind, m, new THREE.Color(c.paint || paintFor(c.kind, i * 0.173)), { lod: null, steer: c.steer || 0, head: c.head || 0, brake: c.brake ?? 0.05, driver: c.driver || 0, spin: 0.4 }); }); fleet.end();
for (const c of cars) if (c.kind === 'ride') { const m = makeConcept({ group: new THREE.Group(), update() {} }, c); m.group.position.set(c.x || 0, 0, c.z || 0); m.group.rotation.y = c.rot || 0; scene.add(m.group); await new Promise(r => setTimeout(r, 2500)); m.update(0.3, c.steer || 0); }
r.render(scene, cam); r.render(scene, cam); window.done = { tris: r.info.render.triangles, calls: r.info.render.calls };
</script>`;
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(page); } const p = path.join(root, u); if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise(r => srv.on('listening', r));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const pg = await b.newPage({ viewport: { width: +w, height: +h } });
pg.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) console.log(m.type(), m.text().slice(0, 900)); }); pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.goto(`http://localhost:${srv.address().port}/`); await pg.waitForFunction(() => window.done, null, { timeout: 90000 }); console.log(JSON.stringify(await pg.evaluate(() => window.done)));
fs.writeFileSync(out, Buffer.from((await pg.evaluate(() => document.querySelector('canvas').toDataURL('image/png'))).split(',')[1], 'base64')); await b.close(); srv.close();
