/**
 * The page's map workers, when the map is built in the browser (web/src/stream/live.ts starts them).
 *
 *   net     one worker fetches every Overture tile and keeps the last of them, so that the builders beside it never
 *           fetch the same tile twice
 *   build   the others turn those tiles into the engine's own: ground, far ground, buildings, trees, skyline. The first
 *           one also makes the frame's fields (ground height, water, shore) and hands them to the rest.
 */
import { makeFrame } from './frame.ts';
import { Source, SOURCE, net, direct, stats } from './source.ts';
import { makeFields, Ground, type Fields, type Decode } from './field.ts';
import { Builder, type Out } from './build.ts';
import { MAT, STYLES } from './mesh.ts';

const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;
type Init = { type: 'init'; lat: number; lon: number; half: number; whole?: boolean; port: MessagePort; fields?: Fields };
type Job = { type: 'job'; id: number; kind: string; tx: number; ty: number };
type Msg = Init | Job | { type: 'net'; ports: MessagePort[]; base?: string } | { type: 'stats'; id: number };

// ---- net: one cache of unpacked tiles, by the bytes it holds
const held = new Map<string, Promise<Uint8Array | null>>(), sizes = new Map<string, number>(); let heldBytes = 0;
const BUDGET = 320e6;
function shared(theme: string, z: number, x: number, y: number): Promise<Uint8Array | null> {
  const k = `${theme}/${z}/${x}/${y}`; let p = held.get(k);
  if (p) { held.delete(k); held.set(k, p); return p; }
  p = direct(theme, z, x, y); held.set(k, p);
  p.then((b) => {
    sizes.set(k, b?.byteLength ?? 0); heldBytes += b?.byteLength ?? 0;
    for (const o of held.keys()) { if (heldBytes <= BUDGET) break; const n = sizes.get(o); if (o === k || n === undefined) continue; heldBytes -= n; sizes.delete(o); held.delete(o); }
  }, () => held.delete(k));
  return p;
}
function serve(port: MessagePort) {
  port.onmessage = async (e: MessageEvent<{ id: number; theme: string; z: number; x: number; y: number }>) => {
    const { id, theme, z, x, y } = e.data;
    try { const b = await shared(theme, z, x, y), c = b ? (b.slice().buffer as ArrayBuffer) : null; port.postMessage({ id, data: c }, c ? [c] : []); }
    catch (err) { port.postMessage({ id, error: String(err) }); }
  };
}
/** A builder's side of that: ask the net worker, and wait. */
function remote(port: MessagePort): typeof direct {
  let n = 0; const wait = new Map<number, { ok: (b: Uint8Array | null) => void; no: (e: Error) => void }>();
  port.onmessage = (e: MessageEvent<{ id: number; data?: ArrayBuffer | null; error?: string }>) => { const w = wait.get(e.data.id); wait.delete(e.data.id); if (e.data.error) w?.no(new Error(e.data.error)); else w?.ok(e.data.data ? new Uint8Array(e.data.data) : null); };
  return (theme, z, x, y) => new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no }); port.postMessage({ id, theme, z, x, y }); });
}

// ---- build
const elev = { tiles: 0, wire: 0 };
/** An elevation tile's pixels, exactly as stored (no colour management, no premultiplied alpha). */
const decode: Decode = async (url) => {
  const r = await fetch(url); if (!r.ok) return null;
  const blob = await r.blob(), bm = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bm, 0, 0);
  const d = g.getImageData(0, 0, bm.width, bm.height); bm.close(); elev.tiles++; elev.wire += blob.size; return { w: d.width, h: d.height, data: d.data };
};
let ready: Promise<Builder>, go!: (b: Builder) => void; ready = new Promise((ok) => (go = ok));
async function init(m: Init) {
  net.get = remote(m.port);
  const f = makeFrame(m.lat, m.lon, m.half), src = new Source(f, 48, !m.whole); let F = m.fields;
  if (!F) {
    const r = await makeFields(f, src, decode); F = r.fields;
    post({ type: 'fields', fields: F, shore: r.shore, hoods: r.hoods, places: r.places, note: { ...r.note, elevationBytes: elev.wire }, mats: MAT, styles: STYLES });
  }
  go(new Builder(f, new Ground(f, F), src));
}
// a tile's buildings, their mid form and its trees are made together and asked for apart
type Block = { b?: Out; m?: Out; t?: Out };
const blocks = new Map<string, Promise<Block>>();
async function run(kind: string, tx: number, ty: number): Promise<Out> {
  const B = await ready;
  if (kind === 'g') return B.ground(tx, ty); if (kind === 'f') return B.far(tx, ty); if (kind === 'l') return B.skyline(tx, ty);
  if (kind !== 'b' && kind !== 'm' && kind !== 't') throw new Error('no such tile kind: ' + kind);
  const k = `${tx}_${ty}`; let p = blocks.get(k), o = p ? await p : undefined;
  if (!o || !o[kind]) { p = B.block(tx, ty); blocks.set(k, p); p.catch(() => blocks.delete(k)); o = await p; if (blocks.size > 64) blocks.delete(blocks.keys().next().value!); }
  const out = o[kind]!; delete o[kind]; if (!o.b && !o.m && !o.t && blocks.get(k) === p) blocks.delete(k);
  return out;
}
onmessage = async (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'net') { if (m.base) SOURCE.base = m.base; for (const p of m.ports) serve(p); return; }
  if (m.type === 'stats') { post({ type: 'stats', id: m.id, stats: { ...stats, held: held.size, heldBytes } }); return; }
  if (m.type === 'init') { try { await init(m); } catch (err) { post({ type: 'error', error: String((err as Error)?.stack ?? err) }); } return; }
  const t0 = performance.now();
  try {
    const { head, s } = await run(m.kind, m.tx, m.ty); let bytes = 0; const bufs = new Set<ArrayBuffer>();
    for (const a of Object.values(s)) { bytes += a.byteLength; bufs.add(a.buffer as ArrayBuffer); }
    post({ type: 'done', id: m.id, head, s, bytes, ms: performance.now() - t0 }, [...bufs]);
  } catch (err) { post({ type: 'fail', id: m.id, error: String((err as Error)?.stack ?? err) }); }
};
