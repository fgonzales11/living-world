// Like run.mjs, and counts the requests the page and its workers send to Overture: node streaming/bench/trace.mjs <url> [seconds]
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext(), p = await ctx.newPage(), t0 = Date.now(); let n = 0, bytes = 0, last = '';
ctx.on('request', (r) => { if (r.url().includes('overturemaps')) { n++; last = (r.headers()['range'] || 'no range') + ' ' + r.method(); if (n <= 12 || n % 50 === 0) console.log(`  #${n} at ${((Date.now() - t0) / 1000).toFixed(1)} s ${r.method()} ${r.headers()['range'] || 'no range'}`); } });
ctx.on('requestfinished', async (r) => { if (r.url().includes('overturemaps')) { const s = await r.sizes().catch(() => null); if (s) bytes += s.responseBodySize; } });
p.on('console', (m) => { if (!m.text().includes('404')) console.log('  ' + m.text().slice(0, 200)); });
await p.goto(process.argv[2]);
const lim = +(process.argv[3] || 240) * 1000;
while (Date.now() - t0 < lim) { if (await p.evaluate(() => !!window.result)) break; await p.waitForTimeout(5000); console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s: ${n} requests, ${(bytes / 1e6).toFixed(1)} MB, last ${last}`); }
console.log(JSON.stringify(await p.evaluate(() => window.result ?? 'not finished'))); await b.close();
