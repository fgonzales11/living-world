// Takes the graphics context away from the built street page and gives it back, and fails unless the street is drawn again without an error:
//   npm run live:build && node web/street/tools/context-check.mjs dist-live "at=37.8005,-122.4175&name=SF&size=150"
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = require('playwright');
const [,, dir, query] = process.argv; if (!dir || !query) { console.log('usage: context-check.mjs <built folder> "<query of street.html>"'); process.exit(2); }
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const p = path.join(dir, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise(r => srv.on('listening', r));
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 320, height: 180 } }), errors = []; pg.on('pageerror', e => errors.push(e.message));
await pg.addInitScript(() => sessionStorage.setItem('lb.force', '1'));
const shown = () => pg.waitForFunction(() => globalThis.hakoniwa?.state?.world && document.getElementById('veil')?.classList.contains('out'), null, { timeout: 300000, polling: 500 });
await pg.goto(`http://localhost:${srv.address().port}/street.html?${query}`); await shown(); await pg.waitForTimeout(3000);
const before = await pg.evaluate(() => { const g = hakoniwa.game, p = g.player.position; p.x += 20; let freed = 0; g.world.city.traverse(o => { const a = o.geometry?.attributes?.position; if (a && !a.array) freed++; }); window.__first = true; window.__lose = g.renderer.getContext().getExtension('WEBGL_lose_context'); window.__lose.loseContext(); return { freed, url: location.search }; });
await pg.waitForTimeout(1500); errors.length = 0; await pg.evaluate(() => window.__lose.restoreContext()).catch(() => {});
await pg.waitForFunction(() => !window.__first, null, { timeout: 60000 }).catch(() => {});          // the page is opened afresh
await shown(); await pg.waitForTimeout(4000);
const after = await pg.evaluate(() => ({ afresh: !window.__first, url: location.search, frames: hakoniwa.game.renderer.info.render.frame, lost: hakoniwa.game.renderer.getContext().isContextLost() }));
await b.close(); srv.close();
console.log(JSON.stringify({ before, after, errors: errors.slice(0, 3) }));
if (!after.afresh || after.lost || !after.frames || errors.length) { console.log('FAILED: the street was not drawn again after the context came back'); process.exit(1); } console.log('ok');
