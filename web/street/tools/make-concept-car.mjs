// The car one drives oneself, from the Khronos "Car Concept" sample (CC-BY 4.0, see ASSETS.md), made small enough to ship:
//   mkdir tmp && cd tmp && npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
//   node <repo>/web/street/tools/make-concept-car.mjs <CarConcept.glb> <repo>/web/street/models/vehicles/concept.glb      (run in that folder: the packages are taken from it)
// It drops the Khronos logos and plate, the dial lettering, the material variants and what is never seen (engine bay, inner bonnet, pedals, axles); puts the
// wheels straight and each about its own centre, the steering wheel about its hub; merges the rest by material; thins the meshes; and packs it with meshopt and WebP.
import { createRequire } from 'node:module'; const require = createRequire(process.cwd() + '/'), load = name => import(require.resolve(name));
const { NodeIO, Primitive } = await load('@gltf-transform/core'), { ALL_EXTENSIONS, KHRMaterialsVariants } = await load('@gltf-transform/extensions');
const F = await load('@gltf-transform/functions'), { MeshoptEncoder, MeshoptSimplifier } = await load('meshoptimizer'), sharp = (await load('sharp')).default;
const [,, from, to] = process.argv; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }), doc = await io.read(from), root = doc.getRoot(), scene = root.listScenes()[0];
for (const e of root.listExtensionsUsed()) if (['KHR_materials_variants', 'KHR_materials_iridescence', 'KHR_materials_transmission', 'KHR_materials_emissive_strength'].includes(e.extensionName)) e.dispose();
const gone = /^(Engine|Axles|BodyHoodInterior\d+|BodyHoodUnder|InteriorPedal\w+|InteriorSteeringEmblem|InteriorRearHatch|InteriorFloormats)$/;
for (const m of root.listMaterials()) { const name = m.getName() || '';
  m.setEmissiveTexture(null); if (!/light/i.test(name)) m.setEmissiveFactor([0, 0, 0]);
  if (name === 'License') m.setBaseColorTexture(null).setBaseColorFactor([0.85, 0.85, 0.82, 1]);
  if (name === 'Tireside') m.setBaseColorTexture(null).setNormalTexture(null).setBaseColorFactor([0.012, 0.012, 0.013, 1]);
  if (name === 'Dashboard') m.setEmissiveFactor([0.5, 0.13, 0]);
  if (name === 'Glass') m.setAlphaMode('BLEND').setBaseColorFactor([0.03, 0.045, 0.05, 0.5]).setRoughnessFactor(0.04); }
// every mesh into the car's own frame, then into one of: body, the four wheels (and what steers with them but does not roll), the steering wheel
const group = name => { const n = doc.createNode(name); return n; }, G = { body: group('body'), steer: group('steer') }, wheels = {};
const parts = []; for (const n of root.listNodes()) { const mesh = n.getMesh(); if (!mesh) continue; let p = n, path = []; while (p && p.getName) { path.push(p.getName()); p = p.getParentNode?.(); } parts.push({ n, mesh, path, world: n.getWorldMatrix() }); }
for (const { n, mesh, path, world } of parts) { if (gone.test(n.getName())) continue; const own = mesh.clone(); for (const prim of own.listPrimitives()) { /* (primitives are shared by the clone: give each its own data) */ }
  const copy = doc.createMesh(n.getName()); for (const prim of mesh.listPrimitives()) { const q = prim.clone(); for (const s of q.listSemantics()) q.setAttribute(s, q.getAttribute(s).clone()); q.setAttribute('TANGENT', null); copy.addPrimitive(q); } own.dispose(); F.transformMesh(copy, world);
  const wheel = path.find(s => /^Wheel(Front|Rear)[LR]$/.test(s)), key = wheel ? wheel + (/BrakePad/.test(n.getName()) ? '_fixed' : '') : /^InteriorSteering(Cylinder|Wheel\d+)$/.test(n.getName()) ? 'steer' : 'body';
  if (wheel && !wheels[key]) wheels[key] = G[key] = group(key); G[key].addChild(doc.createNode(n.getName()).setMesh(copy)); }
for (const n of scene.listChildren()) n.dispose(); for (const g of Object.values(G)) scene.addChild(g);
// a wheel: its axle is the direction its brake disc is thinnest in; turn it straight and move it to the origin
const points = g => { const out = []; g.traverse(n => { for (const p of n.getMesh()?.listPrimitives() || []) { const a = p.getAttribute('POSITION'); for (let i = 0; i < a.getCount(); i++) out.push(a.getElement(i, [])); } }); return out; };
const mean = pts => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
const extras = { wheels: {} };
for (const name of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) { const g = G[name], disc = g.listChildren().find(n => /Disc/.test(n.getName())), pts = points(disc), c = mean(pts); let xx = 0, zz = 0, xz = 0; for (const p of pts) { const x = p[0] - c[0], z = p[2] - c[2]; xx += x * x; zz += z * z; xz += x * z; }
  const tyre = points(g), lo = Math.min(...tyre.map(p => p[1])), hi = Math.max(...tyre.map(p => p[1])), rim = points(g.listChildren().find(n => /Rim/.test(n.getName()))); c[1] = (lo + hi) / 2;
  for (const k of [0, 2]) c[k] = (Math.min(...rim.map(p => p[k])) + Math.max(...rim.map(p => p[k]))) / 2;                                     // (turned about its own middle, the rim's box keeps its centre)
  const a = 0.5 * Math.atan2(2 * xz, xx - zz) + Math.PI / 2;                                   // the direction of least spread in the ground plane, as an angle from x
  let turn = Math.atan2(Math.sin(a), Math.cos(a)); if (turn > Math.PI / 2) turn -= Math.PI; if (turn < -Math.PI / 2) turn += Math.PI;
  const cos = Math.cos(turn), sin = Math.sin(turn), M = [cos, 0, -sin, 0, 0, 1, 0, 0, sin, 0, cos, 0, -(cos * c[0] + sin * c[2]), -c[1], -(-sin * c[0] + cos * c[2]), 1];   // rotate about y by `turn` after moving the centre to the origin
  for (const k of [name, name + '_fixed']) if (G[k]) { G[k].traverse(n => { if (n.getMesh()) F.transformMesh(n.getMesh(), M); }); G[k].setTranslation(c); }
  extras.wheels[name] = { at: c.map(v => +v.toFixed(4)), R: +((hi - lo) / 2).toFixed(4), was: +turn.toFixed(3) }; }
{ const pts = points(G.steer), c = mean(pts), rim = pts.filter(p => Math.hypot(p[0] - c[0], p[1] - c[1]) > 0.1), cz = mean(rim); let yy = 0, zz = 0, yz = 0; for (const p of rim) { const y = p[1] - cz[1], z = p[2] - cz[2]; yy += y * y; zz += z * z; yz += y * z; }
  const a = 0.5 * Math.atan2(2 * yz, yy - zz), lean = Math.atan2(Math.sin(a), Math.cos(a));       // the rim lies along this direction in the y-z plane
  G.steer.traverse(n => { if (n.getMesh()) F.transformMesh(n.getMesh(), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -cz[0], -cz[1], -cz[2], 1]); }); G.steer.setTranslation(cz); extras.steer = { at: cz.map(v => +v.toFixed(4)), lean: +lean.toFixed(3) }; }
const b = F.getBounds(G.body); extras.size = { min: b.min.map(v => +v.toFixed(3)), max: b.max.map(v => +v.toFixed(3)) }; scene.setExtras(extras);
const tri = () => root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices()?.getCount() || 0) / 3, 0), 0), before = tri();
await doc.transform(F.join({ keepNamed: false }), F.weld(), F.simplify({ simplifier: MeshoptSimplifier, ratio: +(process.argv[4] || 0.34), error: 0.004, lockBorder: true }), F.prune(), F.dedup(),
  F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), F.meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(to, doc); console.log('triangles', before, '->', tri(), JSON.stringify(extras));
