// temporary: does a UTF-16 standalone page reach the browser unchanged?  node tools/.verify16.mjs <file.html>
// Hashes the text of every block as written in the file, and as the page's own DOM gives it back, and unpacks every block in the page.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const file = process.argv[2], buf = readFileSync(file);
if (buf[0] !== 0xff || buf[1] !== 0xfe) throw new Error('no UTF-16 byte order mark');
const open = Buffer.from('<script type="application/octet-stream" id="pk', 'utf16le'), gt = Buffer.from('>', 'utf16le'), close = Buffer.from('</script>', 'utf16le');
const want = []; let at = 0, units = 0;
for (;;) {
  const a = buf.indexOf(open, at); if (a < 0) break;
  const s = buf.indexOf(gt, a + open.length) + 2, e = buf.indexOf(close, s); let h = 0x811c9dc5;
  for (let i = s; i < e; i += 2) h = Math.imul(h ^ (buf[i] | (buf[i + 1] << 8)), 16777619);
  want.push(h >>> 0); units += (e - s) / 2; at = e;
}
console.log('file:', want.length, 'blocks,', (units / 1e6).toFixed(1), 'M characters');
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
p.on('crash', () => console.log('PAGE CRASHED')); p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
const t0 = Date.now();
await p.goto('file://' + file, { waitUntil: 'commit', timeout: 600000 }); await p.waitForSelector('.boot.out', { state: 'attached', timeout: 600000 });
console.log('boot.out after', ((Date.now() - t0) / 1000).toFixed(1), 's; charset', await p.evaluate(() => document.characterSet));
let bad = 0, n = 0;
for (let from = 0; from < want.length; from += 2000) {
  const got = await p.evaluate(([from, to]) => { const o = []; for (let i = from; i < to; i++) { const s = document.getElementById('pk' + i)?.textContent ?? ''; let h = 0x811c9dc5; for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619); o.push(h >>> 0); } return o; }, [from, Math.min(want.length, from + 2000)]);
  for (const [k, h] of got.entries()) { n++; if (h !== want[from + k]) { if (bad++ < 5) console.log('block', from + k, 'differs'); } }
}
console.log('browser:', n, 'blocks read,', bad, 'differ');
// every file through the page's own unpacker: a block that fails to unpack throws
const un = await p.evaluate(async () => {
  const idx = JSON.parse(document.getElementById('pack-index').textContent), first = new Map(); let bytes = 0, fail = 0;
  for (const [k, f] of Object.entries(idx.files)) if (!first.has(f[0])) first.set(f[0], k);
  for (const k of first.values()) { try { const r = await fetch('/city/' + k); if (!r.ok) fail++; else bytes += (await r.arrayBuffer()).byteLength; } catch { fail++; } }
  return { blocks: first.size, fail, bytes, enc: idx.enc };
});
console.log('unpacked one file from each of', un.blocks, 'blocks,', un.fail, 'failed; encoding', un.enc);
await b.close();
