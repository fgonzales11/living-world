/**
 * The tiles of a standalone copy. tools/export-html.mjs puts every file under /city into the page itself: grouped into
 * blocks of neighbouring tiles, each block compressed with Zstandard and written as text (base64, or base 85 or UTF-16
 * for a smaller file) in a <script> of its own,
 * with one index of where each file lies. A block is unpacked by a small WebAssembly decoder the first time one of its
 * files is asked for, and the last few stay in memory.
 *
 * Importing this file installs it: fetch() answers /city/... from the pack and /api/... with "not found" (there is no
 * server), and a Worker whose script was embedded starts from that copy, since a page opened from disk may not load one.
 */
import { ZSTDDecoder } from 'three/examples/jsm/libs/zstddec.module.js';

interface Index { v: number; enc?: 'b85' | 'u16'; first?: number; blocks: number[]; files: Record<string, [block: number, offset: number, length: number]> }
const BUDGET = 96e6;   // bytes of unpacked blocks kept
const b64 = (s: string): Uint8Array => {
  const f = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64; if (f) return f(s);
  const t = atob(s), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a;
};
// Base 85, for a copy exported with ENC=85: five characters, ( to } without <, for four bytes; a last group of n + 1 characters is n bytes.
const D85 = new Uint8Array(128); { let d = 0; for (let c = 40; c <= 125; c++) if (c !== 60) D85[c] = d++; }
const b85 = (s: string): Uint8Array => {
  const n = s.length, full = Math.floor(n / 5), rest = n - full * 5, a = new Uint8Array(full * 4 + (rest ? rest - 1 : 0)); let j = 0, i = 0;
  for (let g = 0; g < full; g++, i += 5) { const v = (((D85[s.charCodeAt(i)] * 85 + D85[s.charCodeAt(i + 1)]) * 85 + D85[s.charCodeAt(i + 2)]) * 85 + D85[s.charCodeAt(i + 3)]) * 85 + D85[s.charCodeAt(i + 4)]; a[j++] = v / 16777216; a[j++] = (v >>> 16) & 255; a[j++] = (v >>> 8) & 255; a[j++] = v & 255; }
  if (rest) { let v = 0; for (let k = 0; k < 5; k++) v = v * 85 + (k < rest ? D85[s.charCodeAt(i + k)] : 84); const t = [v / 16777216, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; for (let k = 0; k < rest - 1; k++) a[j++] = t[k]; }
  return a;
};
// UTF-16, for a copy exported with ENC=16: after a first character 0 to 3 (bytes of padding to drop), every two characters are 31 bits,
// as (first - 256) * 46341 + (second - 256).
const P2 = Array.from({ length: 40 }, (_, i) => 2 ** i);
const u16 = (s: string): Uint8Array => {
  const pairs = (s.length - 1) >> 1, n = Math.floor(pairs * 31 / 8) - (s.charCodeAt(0) - 48), a = new Uint8Array(n); let acc = 0, bits = 0, j = 0;
  for (let i = 1; j < n; i += 2) {
    acc = acc * 2147483648 + (s.charCodeAt(i) - 256) * 46341 + s.charCodeAt(i + 1) - 256; bits += 31;
    while (bits >= 8 && j < n) { bits -= 8; const sh = P2[bits], v = Math.floor(acc / sh); a[j++] = v; acc -= v * sh; }
  }
  return a;
};
/** "/city/g/3_-4.bin?v=ab12" or its absolute form → "g/3_-4.bin"; nothing for an address that is not this page's /city. */
function key(url: string): string | null { const p = local(url); return p?.startsWith('/city/') ? p.slice(6) : null; }
// A page opened from a Windows disk resolves "/city/x" to "file:///C:/city/x", so the drive is dropped from the path.
function local(url: string): string | null {
  try { const u = new URL(url, base); return u.protocol === base.protocol && u.host === base.host ? decodeURIComponent(u.pathname).replace(/^\/[A-Za-z]:(?=\/)/, '') : null; } catch { return null; }
}

// Atlas viewers use a fresh frame per city. Packed blocks stay in the containing document.
const atlasCity = (globalThis as { __ATLAS_CITY__?: { id: string } }).__ATLAS_CITY__;
const source = atlasCity ? window.parent.document : document;
const base = new URL(source.baseURI);

class Pack {
  private idx: Index = JSON.parse(source.getElementById(atlasCity ? `pack-index-${atlasCity.id}` : 'pack-index')?.textContent || '{"v":1,"blocks":[],"files":{}}');
  private zstd = new ZSTDDecoder(); private ready = this.zstd.init();
  private kept = new Map<number, Uint8Array>(); private held = 0;
  has(url: string) { const k = key(url); return k != null && k in this.idx.files; }
  async get(url: string): Promise<ArrayBuffer | null> {
    const k = key(url), f = k == null ? undefined : this.idx.files[k]; if (!f) return null;
    await this.ready; const b = this.block(f[0]); return b.buffer.slice(b.byteOffset + f[1], b.byteOffset + f[1] + f[2]) as ArrayBuffer;
  }
  private block(i: number): Uint8Array {
    let b = this.kept.get(i); if (b) { this.kept.delete(i); this.kept.set(i, b); return b; }
    const el = source.getElementById('pk' + i); if (!el) throw new Error(`the page has lost part of its map (block ${i})`);
    b = this.zstd.decode((this.idx.enc === 'u16' ? u16 : this.idx.enc === 'b85' ? b85 : b64)(el.textContent ?? ''), this.idx.blocks[i - (this.idx.first ?? 0)]); this.kept.set(i, b); this.held += b.byteLength;
    for (const [j, o] of this.kept) { if (this.held <= BUDGET || j === i) break; this.kept.delete(j); this.held -= o.byteLength; }
    return b;
  }
}

const pack = new Pack(); (globalThis as { cityPack?: Pack }).cityPack = pack;

const net = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, p = local(url);
  if (p === '/sf-waterfront.bin') {
    const data = source.getElementById('sf-waterfront')?.textContent;
    return data ? new Response(b64(data) as BodyInit) : new Response(null, { status: 404 });
  }
  if (p?.startsWith('/city/')) {
    const b = await pack.get(url);
    return b ? new Response(b, { status: 200, headers: { 'content-type': p.endsWith('.json') ? 'application/json' : 'application/octet-stream' } }) : new Response(null, { status: 404 });
  }
  if (p?.startsWith('/api/')) return new Response(null, { status: 404 });
  return net(input, init);
};

const Net = window.Worker;
window.Worker = class extends Net {
  constructor(url: string | URL, opts?: WorkerOptions) {
    const name = String(url).split(/[?#]/)[0].split('/').pop() ?? '', own = [...document.querySelectorAll<HTMLScriptElement>('script[data-worker]')].find((s) => s.dataset.worker === name);
    if (own) super(URL.createObjectURL(new Blob([own.textContent ?? ''], { type: 'text/javascript' })), { name: opts?.name }); else super(url, opts);
  }
};
