// Opens a bench page in headless Chrome and prints window.result:  node streaming/bench/run.mjs <url>
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage(); p.on('console', (m) => console.log('  ' + m.text().slice(0, 300)));
await p.goto(process.argv[2]); await p.waitForFunction(() => window.result, null, { timeout: 180000 });
console.log(JSON.stringify(await p.evaluate(() => window.result))); await b.close();
