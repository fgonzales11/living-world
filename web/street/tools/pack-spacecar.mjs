// Packs what make-spacecar.py wrote with meshopt, as the other vehicles are:   mkdir tmp && cd tmp && npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
//   node <repo>/web/street/tools/pack-spacecar.mjs /tmp/spacecar-raw.glb <repo>/web/street/models/vehicles/spacecar.glb      (run in that folder: the packages are taken from it)
import { createRequire } from 'node:module'; const require = createRequire(process.cwd() + '/'), load = name => import(require.resolve(name));
const { NodeIO } = await load('@gltf-transform/core'), { ALL_EXTENSIONS } = await load('@gltf-transform/extensions'), F = await load('@gltf-transform/functions'), { MeshoptEncoder } = await load('meshoptimizer'); await MeshoptEncoder.ready;
const [,, from, to] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }), doc = await io.read(from);
await doc.transform(F.meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 10 })); await io.write(to, doc);
