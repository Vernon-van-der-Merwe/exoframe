// The finished build as an app on a phone, served from a folder as on the live site:  node playtest/app.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { build } from 'vite';
import { hand, open, ready, wait } from './lib.mjs';

const [shots] = process.argv.slice(2);
const outDir = `node_modules/.playtest/app-${process.pid}`;
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', json: 'application/json', webmanifest: 'application/manifest+json' };
const site = createServer((req, res) => {
  const path = req.url.split('?')[0].replace(/^\/exoframe\//, '') || 'index.html';
  try {
    const body = readFileSync(`${outDir}/${path}`);
    res.setHeader('Content-Type', TYPES[path.split('.').pop()] ?? 'text/plain');
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const url = `http://localhost:${site.address().port}/exoframe/`;
const pages = [];
const phone = async (o) => (pages.push(await open({ width: 667, height: 375, touch: 'iphone', ...o })), pages.at(-1));
const shot = async (page, name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const test = async (name, fn) => {
  await fn();
  console.log('ok  ', name);
};
const main = (p) => p.waitForSelector('[data-do=solo]', { state: 'visible', timeout: 20000 });

try {
  const p = await phone({ touch: true });
  await test('the browser finds nothing missing for installing it', async () => {
    await p.goto(url);
    await main(p);
    const wire = await p.context().newCDPSession(p);
    const { url: at, errors, data } = await wire.send('Page.getAppManifest');
    assert.equal(at, `${url}manifest.webmanifest`);
    assert.deepEqual(errors, []);
    const { installabilityErrors } = await wire.send('Page.getInstallabilityErrors');
    // Test browsers run in private windows, where nothing can be installed
    assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
    const m = JSON.parse(data);
    assert.equal(new URL(m.start_url, at).href, url);
    assert.equal(new URL(m.scope, at).href, url);
    const icons = [...m.icons.map((i) => [i.src, parseInt(i.sizes)]), [await p.getAttribute('link[rel=apple-touch-icon]', 'href'), 180]];
    for (const [src, size] of icons) {
      const width = await p.evaluate(async (s) => (await createImageBitmap(await (await fetch(s)).blob())).width, src);
      assert.equal(width, size, src);
    }
  });
  await test("Android: the browser's own question, from a menu button", async () => {
    assert.equal(await p.isVisible('#install'), false);
    await p.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => (window.asked = true) })));
    await p.waitForSelector('#install', { state: 'visible' });
    await shot(p, 'install-android');
    await p.tap('#install');
    assert.equal(await p.evaluate(() => window.asked), true);
    await p.waitForSelector('#install', { state: 'hidden' });
  });

  const q = await phone();
  await test('iPhone: how to do it by hand, until told to stop', async () => {
    await q.goto(url);
    await main(q);
    await q.waitForSelector('#installhint', { state: 'visible' });
    await shot(q, 'install-iphone');
    await q.tap('[data-do=nohint]');
    await q.reload();
    await main(q);
    await wait(400);
    assert.equal(await q.isVisible('#installhint'), false);
  });

  const r = await phone();
  const wire = await r.context().newCDPSession(r);
  await test('running as an app: no hint, nothing under the notch, and leaving a game stays inside', async () => {
    await r.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await wire.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, topMax: 0, left: 47, leftMax: 47, right: 47, rightMax: 47, bottom: 21, bottomMax: 21 } });
    await r.goto(url);
    await main(r);
    await wait(400);
    assert.equal(await r.isVisible('#installhint'), false);
    await r.tap('[data-do=solo]');
    await r.tap('#go');
    await r.waitForSelector('[data-touch=fire]', { state: 'visible', timeout: 15000 });
    await wait(1200);
    await shot(r, 'notch');
    const boxes = await r.evaluate(() =>
      [...document.querySelectorAll('#touch button:not([hidden]), #status, #score')].map((n) => [n.dataset.touch ?? n.id, n.getBoundingClientRect()]).map(([n, b]) => [n, b.left, b.right, b.bottom]),
    );
    for (const [name, left, right, bottom] of boxes) assert.ok(left >= 47 && right <= 620 && bottom <= 354, `${name} is under the notch or the home bar`);
    assert.equal(await r.evaluate(() => document.getElementById('game').getBoundingClientRect().width), 667);
    await (await hand(r)).tap('pause');
    await r.tap('#leave');
    await r.tap('#leave');
    await main(r);
    assert.equal(r.url(), url);
  });
  await test('typing: the box stays above the keyboard', async () => {
    await r.tap('[data-do=friends]');
    // Test browsers have no keyboard on screen, so this says there is one
    await r.evaluate(() => {
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: 150 });
      document.getElementById('code').focus();
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await wait(200);
    const { top, bottom } = await r.evaluate(() => document.getElementById('code').getBoundingClientRect().toJSON());
    await shot(r, 'keyboard');
    assert.ok(top >= 0 && bottom <= 150, `the box is at ${top} to ${bottom}`);
  });
  await test('a newer version is picked up once, and never in circles', async () => {
    let loads = 0;
    r.on('load', () => loads++);
    await r.route('**/version.json*', (route) => route.fulfill({ json: { build: 'newer' } }));
    await r.goto(url);
    await wait(4000);
    assert.equal(loads, 2);
    await main(r);
  });
} catch (e) {
  console.log('FAILED', e.stack.split('\n').slice(0, 12).join('\n'));
  for (const [i, page] of pages.entries()) await shot(page, `failed-app-${i}`).catch(() => {});
  process.exitCode = 1;
}
for (const page of pages) {
  if (page.errors.length) (console.log('PAGE ERRORS', [...new Set(page.errors)]), (process.exitCode = 1));
  await page.quit();
}
site.close();
rmSync(outDir, { recursive: true, force: true, maxRetries: 3 });
