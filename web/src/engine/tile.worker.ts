/** Fetches and decodes tiles off the main thread. A standalone copy of the page sends the tile's bytes in place of its address. */
import { decodeTile } from './codec.ts';
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;
onmessage = async (e: MessageEvent<{ id: number; url?: string; buf?: ArrayBuffer }>) => {
  const { id, url, buf } = e.data;
  try { let b = buf; if (!b) { const r = await fetch(url!); if (!r.ok) throw new Error(String(r.status)); b = await r.arrayBuffer(); } const { head, s } = decodeTile(b); let bytes = 0; const t = Object.values(s).map((a: any) => { bytes += a.byteLength; return a.buffer as ArrayBuffer; }); post({ id, head, s, bytes }, t); }
  catch (err) { post({ id, error: String(err) }); }
};
