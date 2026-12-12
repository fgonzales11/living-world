// Screenshots of a running page at hours of the day, headless Chrome:
//   node streaming/shots.mjs <url> <outdir> <prefix> x,z,dist,az,tilt hour [hour ...]
// Waits until every tile in view has loaded, then sets the light to each hour (window.lb.clock.setLight) and shoots.
import { chromium } from 'playwright';
const [url, out, prefix, pose, ...hours] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
p.on('console', (m) => { if (m.type() === 'error') console.log('console.error', m.text().slice(0, 300)); });
await p.addInitScript(() => { try { localStorage.setItem('lb.met', 'true'); } catch {} });
const t0 = Date.now();
await p.goto(url, { waitUntil: 'commit', timeout: 120000 });
await p.waitForSelector('.boot.out', { state: 'attached', timeout: 180000 });
console.log('page up in', ((Date.now() - t0) / 1000).toFixed(1), 's');
const [x, z, dist, az, tilt] = pose.split(',').map(Number);
// the page's opening move overrides the first snap: give a throwaway pose first
await p.evaluate(() => window.lb.e.rig.snap({ x: 0, z: 0, dist: 3000, az: 0, tilt: 30 })); await p.waitForTimeout(800);
await p.evaluate((q) => window.lb.e.rig.snap(q), { x, z, dist, az, tilt });
const t1 = Date.now(); let st;
for (let k = 0; k < 240; k++) { await p.waitForTimeout(500); st = await p.evaluate(() => window.lb.e.city.stats()); if (k > 3 && st.pending === 0 && st.queue === 0) break; }
console.log('tiles in view loaded in', ((Date.now() - t1) / 1000).toFixed(1), 's', JSON.stringify(st));
for (const h of hours) {
  await p.evaluate((hr) => window.lb.clock.setLight(hr), Number(h)); await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/${prefix}-${String(h).replace('.', '_')}.png` }); console.log('shot', h);
}
await b.close();
