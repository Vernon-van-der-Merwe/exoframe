// The finished build as an app on a phone, served from a folder as on the live site:  node playtest/app.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { cpSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { build } from 'vite';
import { hand, open, ready, wait } from './lib.mjs';

const [shots] = process.argv.slice(2);
const outDir = `node_modules/.playtest/app-${process.pid}`;
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', json: 'application/json', webmanifest: 'application/manifest+json' };
const { build: first } = JSON.parse(readFileSync(`${outDir}/version.json`, 'utf8'));
/** The same game as another version: other script names, and its own idea of which version it is. */
function version(name) {
  const dir = `${outDir}-${name}`;
  cpSync(outDir, dir, { recursive: true });
  for (const file of readdirSync(`${dir}/assets`)) renameSync(`${dir}/assets/${file}`, `${dir}/assets/${name}-${file}`);
  for (const file of ['index.html', 'version.json', ...readdirSync(`${dir}/assets`).map((f) => `assets/${f}`)]) {
    if (/\.(html|js|json|css)$/.test(file)) writeFileSync(`${dir}/${file}`, readFileSync(`${dir}/${file}`, 'utf8').replaceAll(first, name).replaceAll('assets/', `assets/${name}-`));
  }
  return dir;
}
/** What is live, and beside it a test link in a folder of the live game's own. */
let live = outDir;
const other = version('testlink');
const site = createServer((req, res) => {
  const path = req.url.split('?')[0].replace(/^\/exoframe\//, '');
  const [dir, rest] = path.startsWith('preview/x/') ? [other, path.slice(10)] : [live, path];
  const file = rest || 'index.html';
  try {
    const body = readFileSync(`${dir}/${file}`);
    // As the live site does it: browsers may keep everything for ten minutes, the page included
    const tag = `"${dir.length}-${dir.split('-').pop()}"`;
    res.setHeader('Cache-Control', 'max-age=600');
    res.setHeader('ETag', tag);
    if (req.headers['if-none-match'] === tag) return res.writeHead(304).end();
    res.setHeader('Content-Type', TYPES[file.split('.').pop()] ?? 'text/plain');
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
      [...document.querySelectorAll('#touch button:not([hidden]), #status')].map((n) => [n.dataset.touch ?? n.id, n.getBoundingClientRect()]).filter(([, b]) => b.width).map(([n, b]) => [n, b.left, b.right, b.bottom]),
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
  const running = (page) => page.evaluate(() => /assets\/(newer|newest|testlink)-/.exec(document.querySelector('script[src]').src)?.[1] ?? 'first');
  const until = async (page, name) => {
    for (let i = 0; i < 60 && (await running(page).catch(() => '')) !== name; i++) await wait(100);
    assert.equal(await running(page), name);
    await main(page);
  };
  await test('a newer version: found by opening the app, though the old page may be kept for ten minutes', async () => {
    const s = await phone();
    await s.goto(url);
    await main(s);
    assert.equal(await running(s), 'first');
    live = version('newer');
    let loads = 0;
    s.on('load', () => loads++);
    await s.goto('about:blank');
    await s.goto(url);
    await until(s, 'newer');
    // Left open in the background for days, then brought back
    live = version('newest');
    await s.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await until(s, 'newest');
    await wait(2500);
    // The empty page, the kept one, and each newer one once
    assert.equal(loads, 4);
  });
  await test('a server that never hands out the newer version does not send the page in circles', async () => {
    let loads = 0;
    r.on('load', () => loads++);
    await r.route('**/version.json*', (route) => route.fulfill({ json: { build: 'never' } }));
    await r.goto(url);
    await wait(4000);
    assert.equal(loads, 2);
    await main(r);
  });
  await test('a test link keeps to itself: its own version, its own app, and leaving a game stays there', async () => {
    const t = await phone({ touch: true });
    let loads = 0;
    t.on('load', () => loads++);
    await t.goto(`${url}preview/x/`);
    await main(t);
    await wait(2500);
    assert.deepEqual([await running(t), loads], ['testlink', 1]);
    const wire = await t.context().newCDPSession(t);
    const app = async () => (await wire.send('Page.getAppId')).appId;
    const mine = await app();
    await t.tap('[data-do=solo]');
    await t.tap('#go');
    await t.waitForSelector('[data-touch=fire]', { state: 'visible', timeout: 15000 });
    await (await hand(t)).tap('pause');
    await t.tap('#leave');
    await t.tap('#leave');
    await main(t);
    assert.equal(t.url(), `${url}preview/x/`);
    await t.goto(url);
    await until(t, 'newest');
    assert.notEqual(await app(), mine);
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
for (const dir of [outDir, ...['testlink', 'newer', 'newest'].map((n) => `${outDir}-${n}`)]) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
