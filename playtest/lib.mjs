// Helpers for playing the game in a real browser. Uses the Chrome installed on this machine.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Serves the source on a free port, so several copies of the project can be tested at once. */
export async function serve() {
  const server = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  return { url: `http://localhost:${server.httpServer.address().port}/`, close: () => server.close() };
}

/** Fake pointer lock: the game starts as usual, but the real mouse is never captured. Never test without it. */
const fakePointerLock = () => {
  let locked = null;
  const set = (el) => {
    locked = el;
    queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
  };
  Element.prototype.requestPointerLock = function () {
    set(this);
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = () => set(null);
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
};

export async function open({ width = 1280, height = 720 } = {}) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width, height } });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.stack.slice(0, 500)));
  await page.addInitScript(fakePointerLock);
  page.quit = () => browser.close().catch(() => {});
  return page;
}

/** Clicks through Playroom's lobby and waits until Deploy can be clicked. */
export async function ready(page) {
  for (let i = 0; i < 60; i++) {
    if (await page.evaluate(() => !document.getElementById('go').disabled)) return;
    for (const f of page.frames()) {
      const b = f.getByText(/^\s*launch\s*$/i).first();
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
    }
    await wait(400);
  }
  throw new Error('the lobby never finished');
}

export const state = (page) =>
  page.evaluate(() => ({
    phase: exo.match().phase,
    round: exo.match().n,
    left: Math.round(exo.match().left),
    suit: exo.me.suit,
    hp: Math.round(exo.me.hp),
    armor: exo.me.armor,
    dead: exo.me.dead,
    pos: exo.me.pos.toArray().map((n) => +n.toFixed(1)),
    score: Object.fromEntries(exo.standings().map((s) => [s.name, `${s.k}/${s.d}`])),
  }));

/** Turns the player to the nearest fighter every frame. Firing and walking stay real input. */
export const autoaim = (page) =>
  page.evaluate(() => {
    const step = () => {
      const m = exo.me;
      let best;
      let near = Infinity;
      for (const r of exo.remotes.values()) {
        const d = r.pos.distanceTo(m.pos);
        if (!r.dead && r.seen && !r.protected && d < near) [near, best] = [d, r];
      }
      if (best) {
        const dx = best.pos.x - m.pos.x;
        const dz = best.pos.z - m.pos.z;
        m.yaw = Math.atan2(-dx, -dz);
        m.pitch = Math.atan2(best.pos.y - m.pos.y - 0.6, Math.hypot(dx, dz));
      }
      requestAnimationFrame(step);
    };
    step();
  });

export const fps = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let n = 0;
        const t = performance.now();
        const step = () => (++n, performance.now() - t > 2000 ? done(n / 2) : requestAnimationFrame(step));
        step();
      }),
  );
