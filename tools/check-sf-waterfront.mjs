// Playwright smoke test for either exported HTML file, with networking disabled.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const file = process.argv[2] ?? 'release/streamed-cities.html';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 620 } });
  page.setDefaultTimeout(90000);
  await page.addInitScript(() => {
    sessionStorage.setItem('lb.force', '1');
    localStorage.setItem('lb.met', 'true');
  });
  await page.context().setOffline(true);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded', timeout: 180000 });
  const select = page.locator('#atlas-city');
  const atlas = await select.count() > 0;
  if (atlas) await select.selectOption('san-francisco-streamed');
  const city = atlas ? page.frameLocator('#viewer iframe') : page;
  const controls = city.locator('.sf-entry');
  await controls.waitFor();
  await city.locator('.boot').waitFor({ state: 'detached' });
  for (const mode of ['Drive', 'Walk']) {
    await controls.getByText(mode).click();
    const street = city.frameLocator('.sf-street iframe');
    await street.locator('[data-view=' + mode.toLowerCase() + '] .world-walk-pad').waitFor({ state: 'attached' });
    await page.keyboard.down('w');
    if (mode === 'Drive') await street.locator('.car-speed').filter({ hasText: /^[1-9]/ }).waitFor();
    await page.keyboard.up('w');
    const other = mode === 'Drive' ? 'Walk' : 'Drive';
    await street.locator('.standalone-ride-toolbar').getByText(other).click();
    await street.locator('[data-view=' + other.toLowerCase() + '] .world-walk-pad').waitFor({ state: 'attached' });
    await city.locator('.sf-street header button').click();
    await city.locator('.sf-street').waitFor({ state: 'detached' });
    console.log(mode, '→', other, '→ Map passed');
  }
  if (atlas) {
    await select.selectOption('clemson-streamed');
    await city.locator('.mast h1').filter({ hasText: 'Clemson' }).waitFor();
    assert.equal(await controls.count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('Offline San Francisco checks passed');
} finally {
  await browser.close();
}
