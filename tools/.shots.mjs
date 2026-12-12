// temporary: headless screenshots of a standalone page at given poses.  node tools/.shots.mjs <file.html> <outdir> name=x,z,dist,az,tilt ...
import { chromium } from 'playwright';
const [file, out, ...poses] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
p.on('crash', () => console.log('PAGE CRASHED')); p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
p.on('console', (m) => { if (m.type() === 'error') console.log('console.error', m.text().slice(0, 300)); });
const t0 = Date.now();
await p.addInitScript(() => { try { localStorage.setItem('lb.met', 'true'); } catch {} });
for (const [i, s] of poses.entries()) {
  const [name, pose] = s.split('=');
  if (i === 0) { await p.goto('file://' + file + '#' + pose, { waitUntil: 'commit', timeout: 600000 }); await p.waitForSelector('.boot.out', { state: 'attached', timeout: 600000 }); console.log('boot.out after', ((Date.now() - t0) / 1000).toFixed(1), 's'); await p.evaluate(() => window.lb.clock.setLight(13)); }
  else { const [x, z, dist, az, tilt] = pose.split(',').map(Number); await p.evaluate((q) => window.lb.e.rig.snap(q), { x, z, dist, az, tilt }); }
  const t1 = Date.now(); let st;
  for (let k = 0; k < 240; k++) { await p.waitForTimeout(500); st = await p.evaluate(() => ({ ...window.lb.e.city.stats(), fps: Math.round(window.lb.e.fps ?? 0) })); if (k > 3 && st.pending === 0 && st.queue === 0) break; }
  await p.waitForTimeout(1500);
  const fr = await p.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(); const f = () => { if (++n === 30) ok(Math.round(30000 / (performance.now() - t))); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  console.log(name, JSON.stringify(st), 'settled in', ((Date.now() - t1) / 1000).toFixed(1), 's, fps', fr);
  await p.screenshot({ path: `${out}/${name}.png` });
}
const mem = await p.evaluate(() => performance.memory?.usedJSHeapSize); console.log('js heap MB', Math.round(mem / 1e6));
await b.close();
