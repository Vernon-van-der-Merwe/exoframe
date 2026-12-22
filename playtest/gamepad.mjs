// Plays with a pretend controller:  node playtest/gamepad.mjs [desk|suit|phone|menus] [folder for screenshots]
// Each part stands alone, so they can run side by side.
import assert from 'node:assert/strict';
import { controller, open, outside, ready, serve, wait } from './lib.mjs';

const args = process.argv.slice(2);
const only = ['desk', 'suit', 'phone', 'menus'].find((n) => args.includes(n));
const shots = args.find((a) => a !== only);
const site = await serve();
const pages = [];
const shot = async (page, name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const test = async (name, fn) => {
  await fn();
  console.log('ok  ', name);
};
const get = (p, f, a) => p.evaluate(f, a);
const until = (p, f, ms = 5000) => p.waitForFunction(f, null, { timeout: ms });
const playing = (p) => until(p, () => exo.S.locked && !document.body.classList.contains('in-menu'), 20000);
const calm = async (p) => {
  await until(p, () => exo.match().phase === 'play' && exo.me.round === exo.match().n);
  await p.evaluate(() => (window.calm ??= setInterval(() => (exo.me.hp = 100), 30)));
};
const guns = () => import('/src/ammo.ts').then((a) => a.roundsIn(exo.me));
const held = () => import('/src/input.ts').then(({ keys, input }) => [...keys, ...(input.firing ? ['fire'] : []), ...(input.altHeld ? ['aim'] : []), ...(input.moveX || input.moveY ? ['stick'] : [])]);
const facing = async (p) => {
  await outside(p);
  await p.evaluate(async () => {
    const { rayWorld } = await import('/src/world.ts');
    const eye = exo.me.pos.clone().setY(exo.me.pos.y + 0.6);
    const room = (yaw) => rayWorld(eye, eye.clone().set(-Math.sin(yaw), 0, -Math.cos(yaw)));
    exo.me.yaw = Array.from({ length: 32 }, (_, i) => i * 0.196).sort((a, b) => room(b) - room(a))[0];
    exo.me.pitch = 0;
  });
};
/** Buttons by place, for a controller in the standard order. */
const B = { jump: 0, burst: 1, reload: 2, swap: 3, ability: 5, alt: 6, fire: 7, info: 8, pause: 9, sprint: 10, up: 12, down: 13, left: 14, right: 15 };

/** From the main menu into a match, touching nothing but the controller. */
async function start(o = {}, pad = {}) {
  const p = await open(o);
  pages.push(p);
  const c = await controller(p, pad);
  await p.goto(`${site.url}?dev&kills=50`);
  await p.waitForSelector('[data-do=solo]', { state: 'visible' });
  await wait(500);
  await c.plug();
  await test('the first press only wakes the controller', async () => {
    await c.tap(B.jump);
    assert.equal(await p.isVisible('[data-screen=main]'), true);
    assert.equal(await get(p, () => exo.S.gamepad), true);
  });
  await test('from the main menu into a match with the controller alone', async () => {
    while (!(await get(p, () => document.activeElement.dataset.do === 'solo'))) await c.tap(B.down);
    await c.tap(B.jump);
    await ready(p);
    await c.down(B.jump);
    await playing(p);
    await wait(150);
    // Still held from pressing Start: not a jump
    assert.deepEqual(await get(p, held), []);
    await c.up(B.jump);
    assert.equal(await get(p, () => document.pointerLockElement ?? null), null);
  });
  return [p, c];
}

async function desk() {
  const [p, c] = await start();
  await test('left stick: a little walks, all the way sprints, a drifting stick does nothing', async () => {
    await calm(p);
    await facing(p);
    const speed = () => get(p, () => Math.hypot(exo.me.vel.x, exo.me.vel.z));
    await c.push(0, 0.08, -0.1);
    await wait(250);
    assert.ok((await speed()) < 0.2);
    await c.push(0, 0, -0.5);
    await wait(500);
    const walk = await speed();
    await c.push(0, 0, -1);
    await wait(450);
    const run = await speed();
    await c.push(0, 0, 0);
    assert.ok(walk > 1 && walk < 6, `walked at ${walk}`);
    assert.ok(run > 11, `ran at ${run}`);
  });
  await test('right stick turns at the same speed at any frame rate, slower while aiming', async () => {
    const turn = async (load) => {
      await p.evaluate((load) => {
        window.load = load;
        const busy = () => {
          for (const t = performance.now(); performance.now() - t < window.load; );
          if (window.load) requestAnimationFrame(busy);
        };
        if (load) busy();
      }, load);
      await wait(200);
      return p.evaluate(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        fakePad.axes[2] = 1;
        await frame();
        await frame();
        const [yaw, t] = [exo.me.yaw, performance.now()];
        while (performance.now() - t < 700) await frame();
        const speed = (yaw - exo.me.yaw) / ((performance.now() - t) / 1000);
        fakePad.axes[2] = 0;
        return speed;
      });
    };
    const fast = await turn(0);
    const slow = await turn(28);
    await p.evaluate(() => (window.load = 0));
    await c.down(B.alt);
    await wait(150);
    assert.equal(await get(p, () => exo.me.ads), true);
    const aim = await turn(0);
    await c.up(B.alt);
    console.log(`      turns ${fast.toFixed(2)}, ${slow.toFixed(2)} on a slow screen, ${aim.toFixed(2)} aiming, in radians a second`);
    assert.ok(Math.abs(fast - 3.9) < 0.4 && Math.abs(slow - fast) < 0.5 && aim < fast * 0.6);
  });
  await test('shoot, reload, swap, throw and slide, and it shakes', async () => {
    await calm(p);
    const before = await get(p, guns);
    await c.down(B.fire);
    await wait(500);
    await c.up(B.fire);
    assert.ok(before - (await get(p, guns)) >= 3);
    assert.ok((await get(p, () => fakePad.shakes.length)) >= 3);
    await shot(p, 'pad-foot');
    await c.tap(B.reload);
    assert.ok((await get(p, () => exo.me.reloadT)) < 1);
    await until(p, () => exo.me.reloadT === 1);
    await c.tap(B.swap);
    assert.equal(await get(p, () => exo.me.held), 1);
    await c.tap(B.ability);
    assert.ok((await get(p, () => exo.me.cdE)) > 7);
    await facing(p);
    await c.push(0, 0, -1);
    await wait(400);
    await c.tap(B.burst);
    assert.ok((await get(p, () => exo.me.slideT)) > 0);
    await c.push(0, 0, 0);
  });
  await test('what the weapons do, with the names on the buttons', async () => {
    await c.down(B.info);
    await wait(150);
    assert.match(await p.textContent('#info'), /RT.*Carbine/s);
    await shot(p, 'pad-info');
    await c.up(B.info);
    await wait(100);
    assert.equal(await p.isVisible('#info.on'), false);
    assert.equal(await p.textContent('#keyE'), 'RB');
  });
  await test('pause and resume', async () => {
    await c.down(B.fire);
    await wait(100);
    await c.tap(B.pause);
    assert.deepEqual(await get(p, () => [exo.S.locked, exo.S.paused]), [false, true]);
    await c.up(B.fire);
    await wait(100);
    await c.tap(B.pause);
    await playing(p);
    assert.deepEqual(await get(p, held), []);
  });
  await test('a flat battery pauses, with nothing stuck, and it comes back', async () => {
    await c.push(0, 0, -1);
    await c.down(B.fire);
    await wait(200);
    assert.ok((await get(p, held)).includes('fire'));
    await c.plug(false);
    await wait(200);
    assert.deepEqual(await get(p, () => [exo.S.locked, exo.S.paused]), [false, true]);
    assert.deepEqual(await get(p, held), []);
    assert.match(await p.textContent('#note'), /controller is gone/);
    await shot(p, 'pad-gone');
    await c.push(0, 0, 0);
    await c.up(B.fire);
    await c.plug();
    await c.tap(B.jump);
    await c.tap(B.jump);
    await playing(p);
  });
  await test('a click gives the game to the mouse, a button gives it back to the controller', async () => {
    await p.mouse.click(400, 300);
    await wait(200);
    assert.deepEqual(await get(p, () => [exo.S.locked, exo.S.gamepad, !!document.pointerLockElement]), [true, false, true]);
    assert.equal(await p.textContent('#keyE'), 'E');
    await c.tap(B.swap);
    assert.deepEqual(await get(p, () => [exo.S.locked, exo.S.gamepad]), [true, true]);
    assert.equal(await p.textContent('#keyE'), 'RB');
  });
}

async function suit() {
  const [p, c] = await start();
  const ready = async () => {
    await calm(p);
    await facing(p);
    await p.evaluate(() => Object.assign(exo.me, { charge: 100, pitch: 0.3 }));
    await wait(150);
  };
  await test('call a suit, take off, fly fast, and shoot on the way', async () => {
    await ready();
    await shot(p, 'pad-ready');
    await c.tap(B.up);
    await until(p, () => exo.me.suit === 'kestrel' && exo.me.suitT >= 1);
    await c.tap(B.jump);
    await c.down(B.jump);
    await wait(900);
    await c.up(B.jump);
    assert.equal(await get(p, () => exo.me.grounded), false);
    // Clear of the walls
    await p.evaluate(() => (exo.me.pos.y += 14));
    await c.push(0, 0, -1);
    await wait(150);
    // In the air the stick alone does not fly flat out, which would lock the weapons
    assert.ok(!(await get(p, held)).includes('ShiftLeft'));
    await c.tap(B.sprint);
    await until(p, () => exo.me.move === 'cruise', 3000);
    await wait(400);
    assert.ok((await get(p, held)).includes('ShiftLeft'));
    const speed = await get(p, () => exo.me.vel.length());
    const before = await get(p, guns);
    await c.down(B.fire);
    await wait(500);
    assert.ok(!(await get(p, held)).includes('ShiftLeft'));
    assert.ok(before - (await get(p, guns)) >= 1, 'no shot in the air');
    assert.ok(speed > 14, `flew at ${speed}`);
    await shot(p, 'pad-fly');
    await c.up(B.fire);
    await c.push(0, 0, 0);
    await c.tap(B.alt);
    await until(p, () => exo.me.cd2 > 0);
  });
  await test('hold to scrap it, which does not swap guns', async () => {
    const gun = await get(p, () => exo.me.held);
    await c.down(B.swap);
    await until(p, () => exo.me.suit === 'marine');
    await wait(100);
    await c.up(B.swap);
    assert.equal(await get(p, () => exo.me.held), gun);
  });
  await test('every suit has its own direction', async () => {
    for (const [way, name] of [['right', 'bastion'], ['down', 'wraith'], ['left', 'gyre']]) {
      await ready();
      await c.tap(B[way]);
      await p.waitForFunction((n) => exo.me.suit === n && exo.me.suitT >= 1, name, { timeout: 6000 });
      await c.down(B.swap);
      await until(p, () => exo.me.suit === 'marine');
      await c.up(B.swap);
    }
  });
  await test('skip the replay after dying', async () => {
    await p.evaluate(() => {
      clearInterval(window.calm);
      exo.me.protT = 0;
      exo.applyDamage({ foot: 999, suit: 999 }, [...exo.remotes.keys()][0]);
    });
    await p.waitForSelector('.replay', { timeout: 6000 });
    await wait(200);
    assert.match(await p.textContent('#replayhint'), /ASkip/);
    await c.tap(B.jump);
    await p.waitForSelector('body:not(.replay)', { timeout: 2000 });
  });
}

/** A phone with a controller clamped round it, which Chrome does not know: the usual order, but it does not say so. */
async function phone() {
  const [p, c] = await start({ width: 844, height: 390, touch: 'android' }, { id: 'GameSir-G8 Galileo', mapping: '' });
  await test('the touch buttons go, and what is on the screen fits', async () => {
    await calm(p);
    assert.equal(await p.isVisible('#touch'), false);
    await wait(300);
    await shot(p, 'phone-foot');
    await p.evaluate(() => (exo.me.charge = 100));
    await wait(200);
    await shot(p, 'phone-ready');
    const boxes = await p.evaluate(() => ['#status .hp', '#arms', '#skills', '#suits'].map((q) => [q, document.querySelector(q).getBoundingClientRect()]).map(([q, r]) => [q, r.left, r.top, r.right, r.bottom]));
    for (const [q, l, t, r, b] of boxes) assert.ok(l >= 0 && t >= 0 && r <= 844 && b <= 390, `${q} is off the screen: ${[l, t, r, b]}`);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a[3] <= b[1] || b[3] <= a[1] || a[4] <= b[2] || b[4] <= a[2], `${a[0]} over ${b[0]}`);
  });
  await test('it plays', async () => {
    await facing(p);
    await c.push(0, 0, -1);
    await wait(500);
    assert.ok((await get(p, () => Math.hypot(exo.me.vel.x, exo.me.vel.z))) > 8);
    await c.push(0, 0, 0);
    const before = await get(p, guns);
    await c.down(B.fire);
    await wait(400);
    await c.up(B.fire);
    assert.ok((await get(p, guns)) < before);
  });
  await test('the first tap brings the touch buttons back, and the game goes on', async () => {
    await p.touchscreen.tap(400, 150);
    await wait(300);
    assert.deepEqual(await get(p, () => [exo.S.locked, exo.S.touch, exo.S.gamepad, !!document.pointerLockElement]), [true, true, false, false]);
    assert.equal(await p.isVisible('[data-touch=fire]'), true);
    await c.tap(B.info);
    assert.equal(await p.isVisible('#touch'), false);
  });
  await test('pulled off the phone: paused, and touch is there', async () => {
    await c.plug(false);
    await wait(500);
    assert.deepEqual(await get(p, () => [exo.S.locked, exo.S.touch, exo.S.gamepad]), [false, true, false]);
    await shot(p, 'phone-gone');
  });
}

/** An 8BitDo outside Xbox mode, passed on as it comes: gaps between the buttons, the directions on an axis. */
async function menus() {
  const p = await open();
  pages.push(p);
  const c = await controller(p, { id: '8BitDo Ultimate 2C (Vendor: 2dc8 Product: 301b)', mapping: '', buttons: 16, axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 9 / 7] });
  const way = async (n) => (await c.push(9, -1 + (n * 2) / 7), await wait(90), await c.push(9, 9 / 7), await wait(90));
  const [down, right] = [() => way(4), () => way(2)];
  const at = (q) => get(p, (q) => document.activeElement.matches(q), q);
  const reach = async (q) => {
    for (let i = 0; i < 40; i++, await down()) if (await at(q)) return;
    throw new Error(`the controller cannot reach ${q}`);
  };
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=solo]', { state: 'visible' });
  await wait(400);
  await c.plug();
  await c.tap(0);
  await test('settings: reach every tab, move a slider, tick a box', async () => {
    await reach('[data-do=settings]');
    await shot(p, 'pad-main');
    await c.tap(0);
    await reach('#aimHelp');
    await c.tap(0);
    const { aimHelp } = await get(p, () => JSON.parse(localStorage.exoframe));
    assert.equal(aimHelp, false);
    await c.tap(7);
    assert.equal(await p.isVisible('[data-panel=controller]'), true);
    await reach('#padSens');
    await right();
    await right();
    assert.equal(await get(p, () => JSON.parse(localStorage.exoframe).padSens), 1.1);
  });
  await test('the tester shows what is sent and lights it up, without leaving the page', async () => {
    await reach('#padtest');
    await c.tap(0);
    await c.down(1);
    await c.down(9);
    await wait(100);
    assert.deepEqual(await p.$$eval('#padlights .on', (a) => a.map((n) => n.textContent)), ['B', 'RT']);
    assert.match(await p.textContent('#padraw'), /button 1, 9/);
    assert.match(await p.textContent('#padname'), /8BitDo/);
    await shot(p, 'pad-tester');
    await p.setViewportSize({ width: 844, height: 390 });
    await shot(p, 'pad-tester-low');
    await p.setViewportSize({ width: 1280, height: 720 });
    await c.up(1);
    await c.up(9);
    await until(p, () => !document.getElementById('note').textContent, 8000);
    assert.equal(await p.isVisible('[data-panel=controller]'), true);
  });
  await test('give an action another button, and swap the letters', async () => {
    await reach('[data-pad=fire]');
    await right();
    await right();
    assert.ok(await at('[data-pad=jump]'));
    await c.tap(0);
    await c.tap(4);
    assert.deepEqual(await get(p, () => ['jump', 'swap', 'reload'].map((a) => document.querySelector(`[data-pad=${a}]`).textContent)), ['Y', 'A', 'X']);
    await shot(p, 'pad-buttons');
    await c.tap(1);
    assert.equal(await p.isVisible('[data-screen=main]'), true);
  });
  await test('how to play names the buttons, and B goes back', async () => {
    await reach('[data-do=help]');
    await c.tap(0);
    assert.match(await p.textContent('#keylist'), /YJump twice/);
    await shot(p, 'pad-help');
    await c.tap(1);
  });
  await test('set up a match, play, and leave, all with the controller', async () => {
    await reach('[data-do=solo]');
    await c.tap(0);
    await reach('#bots');
    const bots = await p.inputValue('#bots');
    await right();
    assert.notEqual(await p.inputValue('#bots'), bots);
    await reach('#go');
    await c.tap(0);
    await playing(p);
    await c.tap(11);
    assert.equal(await p.isVisible('[data-screen=pause]'), true);
    await wait(250);
    await reach('[data-do=leave]');
    await c.tap(0);
    await Promise.all([p.waitForNavigation(), c.tap(0).catch(() => {})]);
    await p.waitForSelector('[data-do=continue]', { state: 'visible' });
  });
}

try {
  for (const [name, run] of Object.entries({ desk, suit, phone, menus })) if (!only || only === name) await run();
} catch (e) {
  console.log('FAILED', e.stack.split('\n').slice(0, 12).join('\n'));
  for (const [i, page] of pages.entries()) await page.screenshot({ path: `${shots ?? '.'}/failed-${only}-${i}.png` }).catch(() => {});
  process.exitCode = 1;
}
for (const page of pages) {
  if (page.errors.length) (console.log('PAGE ERRORS', [...new Set(page.errors)]), (process.exitCode = 1));
  await page.quit();
}
await site.close();
