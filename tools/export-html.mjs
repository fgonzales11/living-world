// One city as a single HTML file that opens from disk, with no server:
//   CITY=pittsburgh TILES_DIR=data/pittsburgh node tools/export-html.mjs [out.html]     (default release/<city>.html)
//   node tools/export-html.mjs --atlas out.html <city-id>...                        (reads data/<city-id>/city)
//
// The file holds the page (script, styles and fonts inline) and every baked tile. The tiles are grouped into blocks of
// neighbouring tiles, each block compressed with Zstandard and written as base64 in a <script> of its own, and the page
// unpacks a block with a small WebAssembly decoder when the map first needs it (web/src/standalone/pack.ts). Nothing
// live is in it: no aircraft, weather, activity or history, which all come from the server.
//
// LEVEL sets the Zstandard level (default 19; 22 is a little smaller and much slower, 3 is quick for a trial).
// ENC=85 writes the blocks in base 85 (five characters for four bytes) in place of base64 (four for three): the file is 6% smaller,
// and the page unpacks a block with a loop of its own, where base64 has the browser's. Worth it for a file near a size limit.
// ENC=16 writes the whole file as UTF-16 with 31 bits of a block in every two characters: 3% over the packed size where base 85 is
// 25% over, so the file is 17% smaller again, and the page holds less text in memory. For a file that must fit under a limit.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [mode, atlasOut, ...atlasIds] = process.argv.slice(2);
const atlas = mode === '--atlas', ids = atlas ? atlasIds : [process.env.CITY || 'boston'];
const city = ids[0];
const out = resolve(repo, (atlas ? atlasOut : mode) ?? `release/${city}.html`);
const level = +(process.env.LEVEL ?? 19), b85 = process.env.ENC === '85', u16 = process.env.ENC === '16';
const fail = (m) => { console.error(m); process.exit(1); };
if (!city || new Set(ids).size !== ids.length || ids.some((id) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))) fail('Provide unique city IDs using lowercase letters, digits and hyphens.');
const unzip = (p) => (p.endsWith('.gz') ? zlib.gunzipSync(readFileSync(p)) : readFileSync(p));
const entries = ids.map((id) => {
  const configPath = join(repo, 'cities', id, 'city.json');
  const tileRoot = atlas ? join(repo, 'data', id) : resolve(repo, process.env.TILES_DIR ?? 'web/public');
  const tiles = join(tileRoot, 'city');
  const meta = join(tiles, 'meta.json');
  if (!existsSync(configPath)) fail(`no cities/${id}/city.json`);
  if (!existsSync(meta) && !existsSync(meta + '.gz')) fail(`no tiles in ${tiles}: fetch or bake ${id} first`);
  const made = JSON.parse(unzip(existsSync(meta + '.gz') ? meta + '.gz' : meta)).city ?? 'boston';
  if (made !== id) fail(`the tiles in ${tiles} are ${made}'s, not ${id}'s`);
  return { id, config: JSON.parse(readFileSync(configPath, 'utf8')), tiles };
});

// 1. the page, built as one script and one stylesheet
mkdirSync(join(repo, '.geo'), { recursive: true });
const dist = mkdtempSync(join(repo, '.geo', `export-${city}-`));
process.on('exit', () => rmSync(dist, { recursive: true, force: true }));
execFileSync('npx', ['vite', 'build', '--config', 'web/vite.standalone.config.ts', '--logLevel', 'warn'], {
  cwd: repo, stdio: 'inherit', env: { ...process.env, CITY: city, DIST_DIR: dist, ATLAS_EXPORT: atlas ? '1' : '0' },
});
const asset = (href) => join(dist, href.replace(/^\.?\//, ''));
// text placed inside a <script> must not close it, or open a comment the parser would read to the end
const inScript = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
let html = readFileSync(join(dist, 'index.html'), 'utf8');
// what the server fills in for search engines and link previews means nothing in a file on disk
html = html.split('\n').filter((l) => !l.includes('%PUBLIC_URL%')).join('\n').replace(/<noscript>[\s\S]*?<\/noscript>\n?/, '');
html = html.replace(/<link rel="icon" href="([^"]+)"[^>]*>/, (m, href) => (existsSync(asset(href)) ? `<link rel="icon" href="data:image/svg+xml;base64,${readFileSync(asset(href)).toString('base64')}">` : ''));
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (m, href) => `<style>${readFileSync(asset(href), 'utf8').replace(/<\/style/gi, '<\\/style')}</style>`);
let script = '';
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (m, src) => { script = readFileSync(asset(src), 'utf8'); return ''; });
if (!script) fail('the built page has no module script');
// workers: a page opened from disk may not start one from a file, so each goes in as text and starts from a blob
const workers = readdirSync(join(dist, 'assets')).filter((f) => /\.js$/.test(f) && script.includes(f));
const left = [...script.matchAll(/["'`](?:\.{0,2}\/)?assets\/[^"'`]+["'`]/g)].map((m) => m[0]).filter((u) => !workers.some((w) => u.includes(w)));
if (left.length) fail(`the page still loads files of its own, which a standalone copy cannot: ${[...new Set(left)].slice(0, 6).join(' ')}`);

// 2. the tiles: every file under city/, as the server would answer for it (unzipped, under its plain name)
// neighbours go together: a tile x_y joins the 4 by 4 square it lies in, other files join their folder
const BLOCK = 6e6, group = (k) => { const m = /^(.*\/)(-?\d+)_(-?\d+)\.[a-z]+$/.exec(k); return m ? `${m[1]}${Math.floor(+m[2] / 4)}_${Math.floor(+m[3] / 4)}` : k.includes('/') ? dirname(k) + '/' : ''; };
function tileBlocks(tiles) {
  const groups = new Map();
  (function walk(dir, rel) {
    for (const f of readdirSync(dir).sort()) {
      if (f === '.DS_Store') continue;
      const path = join(dir, f);
      const stat = statSync(path);
      if (stat.isDirectory()) { walk(path, rel + f + '/'); continue; }
      const gz = f.endsWith('.gz');
      if (!gz && existsSync(path + '.gz')) continue;
      const key = rel + (gz ? f.slice(0, -3) : f);
      const g = group(key);
      if (!groups.has(g)) groups.set(g, []);
      const size = gz ? readFileSync(path).readUInt32LE(stat.size - 4) : stat.size;
      groups.get(g).push({ key, path, size });
    }
  })(tiles, '');
  const blocks = [];
  for (const list of groups.values()) {
    let current;
    for (const file of list) {
      if (!current || (current.size && current.size + file.size > BLOCK)) {
        current = { files: [], size: 0 };
        blocks.push(current);
      }
      current.files.push(file);
      current.size += file.size;
    }
  }
  return blocks;
}
const zstd = promisify(zlib.zstdCompress), C = zlib.constants;
// base 85 in the characters ( to } without <, which could close the <script> the block is written in; a last group of n bytes is n + 1 characters
const A85 = [...Array(86).keys()].map((i) => i + 40).filter((c) => c !== 60);
function enc85(b) {
  const n = b.length, full = n >> 2, rest = n & 3, o = Buffer.allocUnsafe(full * 5 + (rest ? rest + 1 : 0)); let j = 0;
  const put = (v, k) => { const d4 = v % 85; v = (v - d4) / 85; const d3 = v % 85; v = (v - d3) / 85; const d2 = v % 85; v = (v - d2) / 85; const d1 = v % 85, d0 = (v - d1) / 85, d = [d0, d1, d2, d3, d4]; for (let i = 0; i < k; i++) o[j++] = A85[d[i]]; };
  for (let i = 0; i < full; i++) put(b.readUInt32BE(i * 4), 5);
  if (rest) { const t = Buffer.alloc(4); b.copy(t, 0, full * 4); put(t.readUInt32BE(0), rest + 1); }
  return o.toString('latin1');
}
// 31 bits in two UTF-16 characters, each U+0100 + a digit below 46341 (46341 squared is just over 2^31), so none is a surrogate, a control
// character or <. The first character, 0 to 3, is how many bytes of padding the last pair added.
const R16 = 46341;
function enc16(b) {
  const n = b.length, pairs = Math.ceil(n * 8 / 31), o = Buffer.allocUnsafe(2 + pairs * 4); let acc = 0, bits = 0, j = 2;
  o.writeUInt16LE(48 + Math.floor(pairs * 31 / 8) - n, 0);
  const two = (v) => { const lo = v % R16; o.writeUInt16LE(256 + (v - lo) / R16, j); o.writeUInt16LE(256 + lo, j + 2); j += 4; };
  for (let i = 0; i < n; i++) { acc = acc * 256 + b[i]; bits += 8; if (bits >= 31) { bits -= 31; const sh = 2 ** bits, v = Math.floor(acc / sh); two(v); acc -= v * sh; } }
  if (bits) two(acc * 2 ** (31 - bits));
  return o;
}
async function pack(b, i, index) {
  const parts = b.files.map((f) => unzip(f.path)); let at = 0;
  for (const [n, f] of b.files.entries()) { index[f.key] = [i, at, parts[n].length]; at += parts[n].length; }
  b.raw = at;
  return zstd(Buffer.concat(parts), { params: { [C.ZSTD_c_compressionLevel]: level, [C.ZSTD_c_windowLog]: 23 }, pledgedSrcSize: at });
}

// The atlas holds one viewer template and one pack per city. Replacing the frame
// releases the old viewer's WebGL context, workers, and unpacked tiles.
const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
const workerTags = workers.map((f) => `<script type="text/plain" data-worker="${f}">${inScript(readFileSync(join(dist, 'assets', f), 'utf8'))}</script>\n`).join('');
const moduleTag = `<script type="module">${inScript(script)}</script>\n`;
const [head, tail] = html.split('</body>');
if (tail == null) fail('the built page has no </body>');

const atlasHead = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Streamed Cities Atlas</title>
<style>
  :root { color-scheme: dark; font-family: system-ui, sans-serif; background: #14181d; color: #e9edf2; }
  body { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100vh; height: 100dvh; margin: 0; }
  header { display: flex; align-items: center; gap: .75rem; padding: .55rem 1rem; border-bottom: 1px solid #ffffff22; }
  select { font: inherit; max-width: 100%; min-width: 0; padding: .35rem .5rem; }
  #viewer { min-width: 0; min-height: 0; }
  iframe { display: block; width: 100%; height: 100%; border: 0; }
</style>
</head>
<body>
<header><label for="atlas-city">City</label><select id="atlas-city" disabled><option>Loading city data…</option></select></header>
<main id="viewer"><noscript>Enable JavaScript to view the atlas.</noscript></main>
`;

function atlasStartup() {
  const frameTemplate = head + '<!--atlas-bootstrap-->' + workerTags + moduleTag + '</body>' + tail;
  return `<script>
  const cities = ${json(entries.map(({ config }) => config))};
  const template = ${json(frameTemplate)};
  const select = document.getElementById('atlas-city');
  const viewer = document.getElementById('viewer');
  select.replaceChildren(...cities.map((city) => new Option(city.name, city.id)));
  function showCity() {
    const city = cities.find(({ id }) => id === select.value);
    const iframe = document.createElement('iframe');
    iframe.title = city.title;
    const config = JSON.stringify(city).replace(/</g, '\\\\u003c');
    const bootstrap = '<script>globalThis.__ATLAS_CITY__=' + config + ';' +
      'document.title=__ATLAS_CITY__.title;' +
      'document.querySelector(".boot h1").textContent=__ATLAS_CITY__.title;' +
      'document.getElementById("city").setAttribute("aria-label","Three-dimensional map of "+__ATLAS_CITY__.name);' +
      '</' + 'script>';
    iframe.srcdoc = template.replace('<!--atlas-bootstrap-->', () => bootstrap);
    viewer.replaceChildren(iframe);
  }
  select.disabled = false;
  select.addEventListener('change', showCity);
  showCity();
</script>
</body>
</html>
`;
}

mkdirSync(dirname(out), { recursive: true });
const pending = mkdtempSync(join(dirname(out), '.atlas-export-'));
const tempFile = join(pending, basename(out));
const sink = await open(tempFile, 'w');
const put = (s) => sink.writeFile(u16 && typeof s === 'string' ? Buffer.from(s, 'utf16le') : s);
let raw = 0, packed = 0, fileCount = 0, nextBlock = 0;
const t0 = Date.now();

try {
  if (u16) await put('\uFEFF');
  await put(atlas ? atlasHead : head + workerTags);
  if (ids.some(id => id === 'san-francisco' || id === 'san-francisco-streamed')) {
    const scene = readFileSync(join(repo, 'web/sf/sf-waterfront.html.gz'));
    await put(`<script type="application/octet-stream" id="sf-waterfront">${scene.toString('base64')}</script>\n`);
  }
  for (const { id, tiles } of entries) {
    const blocks = tileBlocks(tiles);
    const index = Object.create(null);
    const first = nextBlock;
    const ahead = 4;
    const running = new Map();
    // Keep only a few compression jobs in memory. Results are written as soon as
    // their slot is reached, so peak exporter memory does not grow with the output.
    const start = (i) => {
      if (i >= blocks.length) return;
      running.set(i, pack(blocks[i], first + i, index).then((value) => ({ value }), (error) => ({ error })));
    };
    for (let i = 0; i < ahead; i++) start(i);
    for (let i = 0; i < blocks.length; i++) {
      const result = await running.get(i);
      running.delete(i);
      if (result.error) throw result.error;
      const z = result.value;
      start(i + ahead);
      const block = blocks[i];
      raw += block.raw;
      packed += z.length;
      fileCount += block.files.length;
      await put(`<script type="application/octet-stream" id="pk${nextBlock++}">`);
      await put(u16 ? enc16(z) : b85 ? enc85(z) : z.toString('base64'));
      await put('</script>\n');
    }
    const enc = b85 ? 'b85' : u16 ? 'u16' : undefined;
    const key = atlas ? `pack-index-${id}` : 'pack-index';
    await put(`<script type="application/json" id="${key}">${json({ v: 1, first, enc, blocks: blocks.map((b) => b.raw), files: index })}</script>\n`);
    console.log(`  Packed ${id}: ${blocks.length} blocks`);
  }
  await put(atlas ? atlasStartup() : moduleTag + '</body>' + tail);
  await sink.close();
  renameSync(tempFile, out);
} finally {
  await sink.close();
  rmSync(pending, { recursive: true, force: true });
}
console.log(`${basename(out)}: ${(statSync(out).size / 1e6).toFixed(1)} MB. ${fileCount} files across ${entries.length} cities in ${nextBlock} blocks, ${(raw / 1e6).toFixed(0)} MB packed to ${(packed / 1e6).toFixed(1)} MB at level ${level} in ${((Date.now() - t0) / 1000).toFixed(0)} s.\n${out}`);
