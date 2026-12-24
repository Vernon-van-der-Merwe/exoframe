// Helpers for playing the game in a real browser. Uses the Chrome installed on this machine.
import { rmSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { standIn } from './rooms.mjs';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Serves the source on a free port with a cache of its own. Tests sharing one would break each other's pages. */
export async function serve() {
  const cacheDir = `node_modules/.playtest/${process.pid}`;
  process.on('exit', () => rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3 }));
  const server = await createServer({ cacheDir, server: { port: 0, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  return { url: `http://localhost:${server.httpServer.address().port}/`, close: () => server.close() };
}

/**
 * Fake pointer lock: the game starts as usual, but the real mouse is never captured. Never test without it.
 * Like real browsers, it refuses for a moment after the mouse was let go. Press Escape with `escape(page)`.
 */
const fakePointerLock = () => {
  let locked = null;
  let freeAt = 0;
  const set = (el) => {
    locked = el;
    queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
  };
  Element.prototype.requestPointerLock = function () {
    if (performance.now() < freeAt) {
      queueMicrotask(() => document.dispatchEvent(new Event('pointerlockerror')));
      return Promise.reject(new DOMException('The user has exited the lock before this request was completed.', 'SecurityError'));
    }
    set(this);
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = () => {
    freeAt = performance.now() + 1200;
    set(null);
  };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
};

/** As on an iPhone: a page cannot capture the mouse or go full screen there. */
const asIphone = () => {
  delete Element.prototype.requestPointerLock;
  delete Element.prototype.requestFullscreen;
  delete Document.prototype.exitPointerLock;
  delete Document.prototype.pointerLockElement;
};

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

/**
 * A page with a room server of its own (rooms.mjs). Only `real: true` reaches the one of `npm run dev` in server/: see real.mjs.
 * With `beside` it is another tab in the browser of that page, and shares what the game keeps there. `touch` makes it a phone or tablet, `touch: 'iphone'` one that cannot capture a mouse or go full screen, `touch: 'android'` one that says it is Android, and `touch: 'laptop'` a computer with a touch screen.
 */
export async function open({ width = 1280, height = 720, touch, real = false, beside } = {}) {
  const browser = beside ? beside.context().browser() : await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', 
      // Direct connections stay on this computer: nobody outside is asked for our address, and Chrome does not hide it from itself
      '--host-resolver-rules=MAP stun.* ~NOTFOUND', '--disable-features=WebRtcHideLocalIpsWithMdns'],
  });
  const context = beside ? beside.context() : await browser.newContext({
    viewport: { width, height },
    ...(touch && { hasTouch: true }),
    ...(touch && touch !== 'laptop' && { isMobile: true, deviceScaleFactor: 2 }),
    ...(touch === 'iphone' && { userAgent: IPHONE }),
    ...(touch === 'android' && { userAgent: ANDROID }),
  });
  // ARENA=highbloom node playtest/duo.mjs: the same test on another arena, as if it had been picked last time
  if (process.env.ARENA && !beside) await context.addInitScript((map) => (localStorage.exoframe = JSON.stringify({ map, ...JSON.parse(localStorage.exoframe ?? '{}') })), process.env.ARENA);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.stack.slice(0, 500)));
  await page.addInitScript(touch === 'iphone' ? asIphone : fakePointerLock);
  if (!real) await standIn(page);
  page.quit = () => browser.close().catch(() => {});
  return page;
}

/**
 * A pretend controller. Call before opening the page, then `plug()`. The browser shows one only after a button press, so
 * nothing is there until then. Buttons and axes go by the numbers the browser gives them.
 */
export async function controller(page, { id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping = 'standard', buttons = 17, axes = [0, 0, 0, 0] } = {}) {
  await page.addInitScript(({ id, mapping, buttons, axes }) => {
    const pad = (window.fakePad = {
      id, mapping, index: 0, connected: true, timestamp: 0, axes, shakes: [],
      buttons: Array.from({ length: buttons }, () => ({ pressed: false, touched: false, value: 0 })),
      vibrationActuator: { playEffect: async (_, how) => void pad.shakes.push(how) },
      in: false,
    });
    navigator.getGamepads = () => [pad.in ? { ...pad, axes: [...pad.axes], buttons: pad.buttons.map((b) => ({ ...b })) } : null, null, null, null];
  }, { id, mapping, buttons, axes });
  const me = {
    plug: (on = true) => page.evaluate((on) => void (fakePad.in = on), on),
    down: (i, value = 1) => page.evaluate(([i, value]) => void (fakePad.buttons[i] = { pressed: value > 0, touched: value > 0, value }), [i, value]),
    up: (i) => me.down(i, 0),
    tap: async (i, ms = 90) => (await me.down(i), await wait(ms), await me.up(i), await wait(90)),
    /** the axes from `first` on */
    push: (first, ...values) => page.evaluate(([first, values]) => values.forEach((v, i) => (fakePad.axes[first + i] = v)), [first, values]),
  };
  return me;
}

/** Real fingers on a touch page: any number at once, each with a name. A place is [x, y], or the name of a touch button. */
export async function hand(page) {
  const wire = await page.context().newCDPSession(page);
  const down = new Map();
  const spot = async (at) => {
    if (typeof at !== 'string') return at;
    const box = await page.locator(`[data-touch=${at}]`).boundingBox();
    if (!box) throw new Error(`no ${at} button to touch`);
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const tell = (type, points = [...down.values()]) => wire.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
  let ids = 0;
  const me = {
    down: async (name, at) => (down.set(name, [ids++, ...(await spot(at))]), tell('touchStart')),
    /** in a few steps, as a thumb would */
    move: async (name, to, steps = 6) => {
      const [id, x, y] = down.get(name);
      for (let i = 1; i <= steps; i++) {
        down.set(name, [id, x + ((to[0] - x) * i) / steps, y + ((to[1] - y) * i) / steps]);
        await tell('touchMove');
        await wait(16);
      }
    },
    /** an end names the finger that goes, not the ones that stay */
    up: async (name) => {
      const gone = down.get(name);
      down.delete(name);
      await tell('touchEnd', [gone]);
    },
    /** the phone takes every finger away, as for a call */
    cancel: async () => (down.clear(), tell('touchCancel')),
    tap: async (at) => (await me.down('tap', at), await wait(70), await me.up('tap')),
  };
  return me;
}

/** Waits for the solo setup (opened by ?dev&offline) or the room screen, where #map, #bots, #level and #go are. */
export const ready = (page) => page.waitForSelector('#go', { state: 'visible', timeout: 24000 });

/** From the main menu into a new room. The page's address is then the invite link. */
export async function createRoom(page) {
  await page.click('[data-do=friends]');
  await page.click('[data-do=create]');
  await ready(page);
}

/** What Escape does while playing: the browser takes the mouse away. */
export const escape = (page) => page.evaluate(() => document.exitPointerLock());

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

/** Puts the player on open ground, where there is room to call a suit. */
export const outside = (page) =>
  page.evaluate(async () => {
    const [{ current }, { mechFits }] = await Promise.all([import('/src/world.ts'), import('/src/nav.ts')]);
    const spot = current.places.map((p) => exo.me.pos.clone().set(...p)).find((p) => p.y === 0 && mechFits(p));
    exo.me.pos.copy(spot);
    exo.me.vel.set(0, 0, 0);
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

/** Takes over the frame clock, so a moment can be looked at frame by frame. Call before opening the page, then `hold()`. */
export async function clock(page) {
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    let held = false;
    let now = 0;
    let owed = 0;
    let done;
    window.requestAnimationFrame = (f) =>
      real((t) => {
        if (!held) return f((now = t));
        const step = Math.min(owed, 1000 / 60);
        owed -= step;
        f((now += step));
        if (owed <= 0 && done) {
          done();
          done = undefined;
        }
      });
    window.exoClock = { hold: () => void (held = true), run: (ms) => new Promise((ok) => ((owed = ms), (done = ok))) };
  });
  return { hold: () => page.evaluate(() => exoClock.hold()), run: (ms) => page.evaluate((n) => exoClock.run(n), ms) };
}

/** Puts pictures side by side in one file. `shots` are [label, png buffer]. */
export async function sheet(page, shots, path, columns = 4, width = 480) {
  const tab = await page.context().browser().newPage();
  await tab.setViewportSize({ width: columns * width, height: 200 });
  await tab.setContent(
    `<style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},1fr);background:#111;color:#fff;font:14px sans-serif}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:6px;top:4px;text-shadow:0 0 3px #000}</style>` +
      shots.map(([label, png]) => `<figure><img src="data:image/png;base64,${png.toString('base64')}"><figcaption>${label}</figcaption></figure>`).join(''),
  );
  await tab.screenshot({ path, fullPage: true });
  await tab.close();
}
