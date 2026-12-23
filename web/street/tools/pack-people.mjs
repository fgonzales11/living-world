// The second step after make-people.py: packs the shapes of every body in models/people with EXT_meshopt_compression (three's MeshoptDecoder reads it).
//   node web/street/tools/pack-people.mjs [folder]
// A file that is packed already is left as it is. Needs the npm package meshoptimizer (a tool only: nothing of it runs in the page).
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';

const dir = process.argv[2] || new URL('../models/people/', import.meta.url).pathname, SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
await MeshoptEncoder.ready; let before = 0, after = 0;
for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.glb'))) {
  const glb = fs.readFileSync(dir + '/' + name), jsonLength = glb.readUInt32LE(12), doc = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)), bin = glb.subarray(20 + jsonLength + 8); before += glb.length;
  if (doc.extensionsUsed?.includes('EXT_meshopt_compression')) { after += glb.length; continue; }
  const chunks = [], views = []; let at = 0, plain = 0; const put = bytes => { const o = at; chunks.push(bytes); at += bytes.length; const pad = -at & 3; if (pad) { chunks.push(new Uint8Array(pad)); at += pad; } return o; };
  doc.bufferViews.forEach((v, i) => {
    const data = new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset || 0), v.byteLength), a = doc.accessors.find(x => x.bufferView === i), element = SIZE[a.componentType] * COUNT[a.type];
    if (v.target !== 34962 && v.target !== 34963) { views.push({ buffer: 0, byteOffset: put(data), byteLength: v.byteLength }); return; }          // (the bones' matrices: as they are)
    const index = v.target === 34963, stride = index ? element : v.byteStride || element, packed = index ? MeshoptEncoder.encodeIndexBuffer(data, a.count, stride) : MeshoptEncoder.encodeVertexBuffer(data, a.count, stride);
    views.push({ buffer: 1, byteOffset: plain, byteLength: v.byteLength, ...(v.byteStride ? { byteStride: v.byteStride } : {}), target: v.target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: put(packed), byteLength: packed.length, byteStride: stride, count: a.count, mode: index ? 'TRIANGLES' : 'ATTRIBUTES' } } }); plain += v.byteLength + (-v.byteLength & 3);
  });
  doc.bufferViews = views; doc.buffers = [{ byteLength: at }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  for (const k of ['extensionsUsed', 'extensionsRequired']) doc[k] = [...new Set([...(doc[k] || []), 'EXT_meshopt_compression'])];
  let text = Buffer.from(JSON.stringify(doc)); text = Buffer.concat([text, Buffer.alloc(-text.length & 3, 0x20)]); const body = Buffer.concat(chunks.map(c => Buffer.from(c.buffer, c.byteOffset, c.length))), head = Buffer.alloc(12), h1 = Buffer.alloc(8), h2 = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + body.length, 8); h1.writeUInt32LE(text.length, 0); h1.write('JSON', 4); h2.writeUInt32LE(body.length, 0); h2.write('BIN\0', 4);
  fs.writeFileSync(dir + '/' + name, Buffer.concat([head, h1, text, h2, body])); after += 28 + text.length + body.length;
}
console.log(`shapes: ${(before / 1e6).toFixed(2)} MB -> ${(after / 1e6).toFixed(2)} MB`);
