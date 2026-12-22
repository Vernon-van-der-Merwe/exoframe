// Plays by touch, with real fingers:  node playtest/touch.mjs [foot|suit|laptop|room|asleep|cutoff] [folder for screenshots]
// Each part stands alone, so they can run side by side. The last three put a phone and a computer in one room.
import assert from 'node:assert/strict';
import { createRoom, hand, open, outside, ready, serve, state, wait } from './lib.mjs';
import { drop } from './rooms.mjs';

const args = process.argv.slice(2);
const only = ['foot', 'suit', 'laptop', 'room', 'asleep', 'cutoff'].find((n) => args.includes(n));
const shots = args.find((a) => a !== only);
const site = await serve();
const pages = [];
const phone = async (o) => (pages.push(await open(o)), pages.at(-1));
const shot = async (page, name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const test = async (name, fn) => {
  await fn();
  console.log('ok  ', name);
};
const get = (p, f) => p.evaluate(f);
const until = (p, f, ms = 5000) => p.waitForFunction(f, null, { timeout: ms });
const playing = (p) => until(p, () => exo.S.locked && !document.body.classList.contains('in-menu'), 20000);
/** The round has begun, which puts everyone somewhere new, and from here on the bots cannot kill the player. */
const calm = async (p) => {
  await until(p, () => exo.match().phase === 'play' && exo.me.round === exo.match().n);
  await p.evaluate(() => (window.calm ??= setInterval(() => (exo.me.hp = 100), 30)));
};
const guns = () => import('/src/ammo.ts').then((a) => a.roundsIn(exo.me));
const held = () => import('/src/input.ts').then(({ keys, input }) => [...keys, ...(input.firing ? ['fire'] : []), ...(input.moveX || input.moveY ? ['stick'] : [])]);

/** Outside, facing the way with the most room. */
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

/** An iPhone: nothing to capture the mouse with, no full screen. */
async function iphone() {
  const p = await phone({ width: 667, height: 375, touch: 'iphone' });
  await p.goto(`${site.url}?dev&kills=50`);
  await test('get in by touch, where the mouse cannot be captured', async () => {
    assert.equal(await get(p, () => 'requestPointerLock' in document.body), false);
    await p.tap('[data-do=solo]');
    await ready(p);
    await p.tap('#go');
    await playing(p);
    assert.deepEqual(await get(p, () => [exo.S.touch, exo.me.deployed]), [true, true]);
  });
  return p;
}

async function foot() {
  const p = await iphone();
  const f = await hand(p);
  await test('stick: half way walks, all the way sprints, and it goes where it points', async () => {
    await calm(p);
    await facing(p);
    const speed = () => get(p, () => Math.hypot(exo.me.vel.x, exo.me.vel.z));
    await f.down('left', [100, 260]);
    await f.move('left', [100, 238]);
    await wait(500);
    const walk = await speed();
    await f.move('left', [100, 180]);
    await wait(400);
    const run = await speed();
    await f.move('left', [170, 260]);
    const [x, y] = await get(p, () => import('/src/input.ts').then(({ input }) => [input.moveX, input.moveY]));
    assert.ok(walk > 1 && walk < 7, `walked at ${walk}`);
    assert.ok(run > 11, `ran at ${run}`);
    assert.ok(x > 0.95 && Math.abs(y) < 0.3, `pointed ${x}, ${y}`);
    assert.ok((await get(p, held)).includes('ShiftLeft'));
  });
  await test('both thumbs at once: run, turn, and turn while firing', async () => {
    await calm(p);
    const yaw = () => get(p, () => exo.me.yaw);
    const from = await yaw();
    await f.down('right', [440, 130]);
    await f.move('right', [540, 130]);
    const turned = from - (await yaw());
    assert.ok(Math.abs(turned - 0.62) < 0.05, `turned ${turned}`);
    await f.up('right');
    const [rounds, before] = [await get(p, guns), await yaw()];
    await f.down('right', 'fire');
    await f.move('right', [480, 250], 20);
    await wait(300);
    assert.ok(rounds - (await get(p, guns)) >= 3);
    assert.ok((await yaw()) - before > 0.3);
    assert.ok((await get(p, held)).includes('stick'));
    await shot(p, 'foot-667');
  });
  await test('fingers taken away by the phone leave nothing held', async () => {
    await f.cancel();
    await wait(120);
    assert.deepEqual(await get(p, held), []);
    await f.down('a', 'fire');
    await p.evaluate(() => dispatchEvent(new Event('blur')));
    await wait(120);
    assert.deepEqual(await get(p, held), []);
    await f.up('a');
  });
  await test('reload, aim, swap and grenade buttons', async () => {
    await calm(p);
    await f.tap('reload');
    await wait(150);
    assert.ok((await get(p, () => exo.me.reloadT)) < 1);
    assert.equal(await p.isVisible('[data-touch=reload]'), false);
    await until(p, () => exo.me.reloadT === 1);
    assert.equal(await get(p, guns), 32);
    await f.tap('alt');
    await wait(100);
    assert.equal(await get(p, () => exo.me.ads), true);
    await f.tap('alt');
    await f.tap('swap');
    await wait(100);
    assert.deepEqual(await get(p, () => [exo.me.ads, exo.me.held]), [false, 1]);
    await f.tap('ability');
    await wait(100);
    assert.ok((await get(p, () => exo.me.cdE)) > 7);
  });
  await test('the graphics card is taken away and comes back', async () => {
    const lose = await p.evaluateHandle(() => document.getElementById('game').getContext('webgl2').getExtension('WEBGL_lose_context'));
    const before = (await p.screenshot()).length;
    await lose.evaluate((x) => x.loseContext());
    await wait(500);
    await lose.evaluate((x) => x.restoreContext());
    await wait(1500);
    const after = (await p.screenshot()).length;
    assert.ok(after > before * 0.5, `picture of ${after} bytes, was ${before}`);
    await shot(p, 'restored');
  });
}

async function suit() {
  const p = await iphone();
  const f = await hand(p);
  await test('call a suit, take off, fly fast, and shoot without letting go of the stick', async () => {
    await calm(p);
    await facing(p);
    await p.evaluate(() => Object.assign(exo.me, { charge: 100, pitch: 0.3 }));
    await wait(150);
    await shot(p, 'suits-667');
    await f.tap('kestrel');
    await until(p, () => exo.me.suit === 'kestrel' && exo.me.suitT >= 1);
    await calm(p);
    await f.down('jump', 'jump');
    await wait(900);
    await f.up('jump');
    assert.ok(await get(p, () => exo.me.flying && !exo.me.grounded), 'not flying');
    await f.down('left', [100, 280]);
    await f.move('left', [100, 190]);
    await until(p, () => exo.me.move === 'cruise', 2000);
    await shot(p, 'flying-667');
    const rounds = await get(p, guns);
    await f.down('right', 'fire');
    await wait(500);
    assert.ok((await get(p, guns)) < rounds, 'did not shoot');
    await f.up('right');
    await p.evaluate(() => Object.assign(exo.me, { energy: 100, cd2: 0 }));
    await wait(300);
    await f.tap('alt');
    await wait(150);
    assert.ok((await get(p, () => exo.me.cd2)) > 5, 'no missiles');
    await f.up('left');
    await shot(p, 'suit-667');
  });
  await test('hold to scrap the suit', async () => {
    await calm(p);
    await f.tap('scrap');
    assert.equal(await get(p, () => exo.me.suit), 'kestrel');
    await f.down('scrap', 'scrap');
    await until(p, () => exo.me.suit === 'marine', 2500);
    await f.up('scrap');
  });
  await test('pause, resume, and a page sent to the background', async () => {
    await f.down('left', [100, 280]);
    await f.move('left', [100, 190]);
    await f.tap('pause');
    await wait(100);
    assert.deepEqual(await get(p, () => [exo.S.paused, exo.S.locked, document.querySelector('section:not([hidden])').dataset.screen]), [true, false, 'pause']);
    assert.deepEqual(await get(p, held), []);
    const now = await get(p, () => exo.S.now);
    await wait(300);
    assert.equal(await get(p, () => exo.S.now), now);
    await f.cancel();
    await shot(p, 'pause-667');
    await p.tap('[data-do=resume]');
    await playing(p);
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await get(p, () => exo.S.paused), true);
    await p.tap('[data-do=resume]');
    await playing(p);
  });
  await test('held upright it asks to be turned, and waits', async () => {
    await p.setViewportSize({ width: 375, height: 667 });
    await p.waitForSelector('#turn', { state: 'visible' });
    assert.equal(await get(p, () => exo.S.paused), true);
    await shot(p, 'upright');
    await p.setViewportSize({ width: 667, height: 375 });
    await playing(p);
    assert.equal(await p.isVisible('#turn'), false);
  });
  await test('a replay after dying can be skipped by touch', async () => {
    await p.evaluate(() => {
      const [id, r] = [...exo.remotes].find(([, r]) => r.seen && !r.dead);
      exo.me.protT = 0;
      exo.me.pos.copy(r.pos).x += 4;
      exo.me.hp = 1;
      window.killer = id;
    });
    await p.evaluate(() => exo.applyDamage({ foot: 500, suit: 500 }, window.killer));
    await p.waitForSelector('[data-touch=skip]', { state: 'visible', timeout: 8000 });
    await wait(500);
    await shot(p, 'replay-667');
    await f.tap('skip');
    await p.waitForSelector('[data-touch=skip]', { state: 'hidden' });
    await until(p, () => !exo.me.dead, 6000);
  });
  await test('the end of a round offers a rematch', async () => {
    await p.evaluate(() => (exo.me.kills = 50));
    await p.waitForSelector('[data-touch=rematch]', { state: 'visible' });
    await wait(700);
    await shot(p, 'results-667');
    const round = (await state(p)).round;
    await f.tap('rematch');
    for (let i = 0; i < 40 && (await state(p)).round === round; i++) await wait(100);
    assert.equal((await state(p)).round, round + 1);
  });
}

async function laptop() {
  // A computer with a touch screen: the mouse as always, touch when touched, and back again
  const p = await phone({ width: 1280, height: 720, touch: 'laptop' });
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await test('mouse play is as it was: captured, no touch buttons', async () => {
    await p.click('#go');
    await playing(p);
    assert.deepEqual(await get(p, () => [exo.S.touch, !!document.pointerLockElement]), [false, true]);
    assert.equal(await p.isVisible('#touch'), false);
    await calm(p);
    const rounds = await get(p, guns);
    await p.mouse.down();
    await wait(400);
    await p.mouse.up();
    assert.ok((await get(p, guns)) < rounds);
  });
  const f = await hand(p);
  await test('a finger brings up the touch buttons, the mouse takes them away', async () => {
    await f.tap([900, 300]);
    await p.waitForSelector('#touch', { state: 'visible' });
    assert.deepEqual(await get(p, held), []);
    await p.mouse.move(600, 300);
    await p.mouse.move(640, 320);
    await p.waitForSelector('#touch', { state: 'hidden' });
    assert.equal(await get(p, () => exo.S.locked), true);
  });
  await test('started by touch, a click captures the mouse and play goes on', async () => {
    await f.tap([900, 300]);
    await p.waitForSelector('#touch', { state: 'visible' });
    await f.tap('pause');
    await until(p, () => document.body.classList.contains('in-menu'));
    await p.tap('[data-do=resume]');
    await playing(p);
    assert.equal(await get(p, () => !!document.pointerLockElement), false);
    await wait(1300);
    const yaw = await get(p, () => exo.me.yaw);
    // Nudging a mouse that is not captured must not turn the view
    await p.mouse.move(300, 300);
    await p.mouse.move(500, 300);
    assert.equal(await get(p, () => exo.me.yaw), yaw);
    await p.mouse.click(640, 200);
    await until(p, () => !!document.pointerLockElement);
    await p.waitForSelector('#touch', { state: 'hidden' });
    assert.equal(await get(p, () => exo.S.locked), true);
  });
}

async function room() {
  const [pc, p] = await Promise.all([open(), open({ width: 844, height: 390, touch: true })]);
  pages.push(pc, p);
  await test('a phone joins a computer by pasting the whole invite link', async () => {
    await pc.goto(`${site.url}?dev&kills=50`);
    await createRoom(pc);
    await pc.fill('#name', 'Desk');
    await pc.selectOption('#bots', '0');
    await p.goto(`${site.url}?dev&kills=50`);
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.tap('[data-do=friends]');
    await p.evaluate((link) => navigator.clipboard.writeText(link), pc.url());
    await p.tap('#paste');
    await ready(p);
    await p.fill('#name', 'Thumb');
    await wait(400);
    await shot(p, 'room-844');
  });
  await test('the invite goes to the share sheet of the phone', async () => {
    await p.evaluate(() => (navigator.share = async (what) => void (window.shared = what)));
    await wait(400);
    assert.equal(await p.textContent('#roominvite'), 'Send invite link');
    await p.tap('#roominvite');
    assert.equal(await get(p, () => window.shared.url), pc.url());
  });
  const other = (page) => get(page, () => [...exo.remotes.values()].map((r) => ({ seen: r.seen && !r.dead, pos: r.pos.toArray() }))[0]);
  const together = () => Promise.all([pc, p].map((page) => until(page, () => [...exo.remotes.values()].some((r) => r.seen && !r.dead), 20000)));
  /** Puts the phone 7 m from the computer, with open floor between them, and turns both to face each other. */
  const meet = async () => {
    await outside(pc);
    const at = await get(pc, () => exo.me.pos.toArray());
    const face = ([x, , z]) => {
      exo.me.yaw = Math.atan2(-(x - exo.me.pos.x), -(z - exo.me.pos.z));
      exo.me.pitch = -0.06;
      exo.me.protT = 0;
    };
    const mine = await p.evaluate(([x, y, z]) => {
      const far = Math.hypot(x, z) || 1;
      exo.me.pos.set(x - (x / far) * 7, y, z - (z / far) * 7);
      return exo.me.pos.toArray();
    }, at);
    await p.evaluate(face, at);
    await pc.evaluate(face, mine);
    // Until each stands there on the other's screen too, and can be hit
    for (const [page, [x, , z]] of [[pc, mine], [p, at]]) {
      await page.waitForFunction(([x, z]) => [...exo.remotes.values()].some((r) => r.seen && !r.protected && Math.hypot(r.pos.x - x, r.pos.z - z) < 0.5), [x, z], { timeout: 6000 });
    }
  };
  const hurt = async (page) => {
    let hp = 100;
    for (let i = 0; i < 40 && hp > 90; i++, await wait(100)) hp = Math.min(hp, await get(page, () => exo.me.hp));
    return hp < 100;
  };
  await test('they see each other, and shots by touch land', async () => {
    await pc.click('#go');
    await p.tap('#go');
    await Promise.all([playing(pc), playing(p)]);
    await together();
    // The start of the round moves everyone, and reaches a guest later than the host
    await Promise.all([pc, p].map((page) => until(page, () => exo.match().phase === 'play' && exo.me.round === exo.match().n)));
    await meet();
    const f = await hand(p);
    await f.down('right', 'fire');
    const hit = await hurt(pc);
    await shot(p, 'versus-844');
    await f.up('right');
    assert.ok(hit, 'no hit arrived');
    assert.ok(Object.keys((await state(pc)).score).includes('Thumb'));
  });
  await test('the phone opens its menu: the match goes on, and it can still be hit', async () => {
    const f = await hand(p);
    await f.tap('pause');
    await p.waitForSelector('[data-do=resume]', { state: 'visible' });
    await shot(p, 'menu-844');
    const now = () => get(p, () => [exo.S.now, exo.match().left]);
    const before = await now();
    assert.deepEqual(await get(p, () => [exo.S.paused, exo.S.locked]), [false, false]);
    await meet();
    await p.evaluate(() => (exo.me.hp = 100));
    await pc.mouse.down();
    const hit = await hurt(p);
    await pc.mouse.up();
    assert.ok(hit, 'no hit arrived');
    await wait(1200);
    const after = await now();
    assert.ok(after[0] > before[0] + 1 && after[1] < before[1], `the clock stood still: ${before} ${after}`);
    await p.evaluate(() => (exo.me.hp = 100));
    await p.tap('[data-do=resume]');
    await playing(p);
    const from = (await other(pc)).pos;
    await f.down('left', [100, 280]);
    await f.move('left', [160, 280]);
    await wait(900);
    await f.up('left');
    const to = (await other(pc)).pos;
    assert.ok(Math.hypot(to[0] - from[0], to[2] - from[2]) > 1.5, 'the computer does not see the phone move again');
  });
  await test('the phone leaves, and comes back by typing the code', async () => {
    const code = /#r=R(\w+)/.exec(pc.url())[1];
    const f = await hand(p);
    await f.tap('pause');
    await p.tap('[data-do=leave]');
    await p.tap('[data-do=leave]');
    await p.waitForSelector('[data-do=friends]', { state: 'visible', timeout: 20000 });
    await until(pc, () => ![...exo.remotes.values()].some((r) => !r.bot));
    await p.tap('[data-do=friends]');
    await p.fill('#code', code.toLowerCase());
    await p.press('#code', 'Enter');
    await ready(p);
    assert.equal(await p.inputValue('#name'), 'Thumb');
    await p.tap('#go');
    await playing(p);
    await Promise.all([pc, p].map((page) => until(page, () => [...exo.remotes.values()].some((r) => !r.bot && r.seen), 20000)));
    await until(p, () => exo.me.round === exo.match().n && exo.match().phase === 'play');
    assert.equal((await state(p)).round, (await state(pc)).round);
    assert.deepEqual(Object.keys((await state(pc)).score).filter((n) => n === 'Desk' || n === 'Thumb').sort(), ['Desk', 'Thumb']);
  });
}

/** The phone goes to the background for longer than a computer waits for someone silent, with or without losing its connection. */
async function sleeps(cut) {
  const [pc, p] = await Promise.all([open(), open({ width: 844, height: 390, touch: true })]);
  pages.push(pc, p);
  await pc.goto(`${site.url}?dev&kills=50`);
  await createRoom(pc);
  await pc.fill('#name', 'Desk');
  // A bot keeps the round going meanwhile
  await pc.selectOption('#bots', '1');
  await p.goto(pc.url());
  await ready(p);
  await p.fill('#name', 'Thumb');
  await wait(400);
  await pc.click('#go');
  await p.tap('#go');
  await Promise.all([playing(pc), playing(p)]);
  await Promise.all([pc, p].map(calm));
  const id = await get(p, () => exo.me.id);
  /** The phone's row in the score on both screens. */
  const row = (page) => page.evaluate((id) => exo.standings().filter((s) => s.id === id).map((s) => `${s.name} ${s.k}/${s.d}`).join(), id);
  const there = (page, who) => page.evaluate((id) => !!exo.remotes.get(id)?.seen, who);
  const wire = await p.context().newCDPSession(p);
  await wire.send('Debugger.enable');
  await test(`the phone sleeps for 12 seconds${cut ? ' and loses its connection' : ''}, then plays on with its score`, async () => {
    // Scores are only sent when something happens, so the last of these kills is a real one
    await p.evaluate(() => (exo.me.kills = 2));
    await pc.evaluate((id) => {
      exo.me.protT = 0;
      exo.applyDamage({ foot: 999, suit: 999 }, id);
    }, id);
    await until(p, () => exo.me.kills === 3);
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await wait(2500);
    assert.equal(await row(pc), await row(p));
    const [before, round] = [await row(p), (await state(pc)).round];
    // Stops everything in the page, as a phone does in the background
    const stopped = new Promise((r) => wire.once('Debugger.paused', r));
    await wire.send('Debugger.pause');
    await stopped;
    await wait(11500);
    assert.equal(await there(pc, id), false, 'a sleeping phone still stands in the arena');
    await wire.send('Debugger.resume');
    // A page hears that its connection is gone when it wakes. Cut while it is stopped, it would never hear of it here
    if (cut) drop(id);
    await p.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForSelector('[data-do=resume]', { state: 'visible' });
    await wait(600);
    await shot(p, `awake${cut ? '-cut' : ''}-844`);
    await p.tap('[data-do=resume]');
    await playing(p);
    const desk = await get(pc, () => exo.me.id);
    for (let i = 0; i < 80 && !((await there(pc, id)) && (await there(p, desk))); i++) await wait(100);
    assert.deepEqual([await there(pc, id), await there(p, desk)], [true, true], 'they do not see each other');
    await wait(2500);
    assert.deepEqual([(await state(pc)).round, (await state(p)).round], [round, round]);
    assert.deepEqual([await row(pc), await row(p)], [before, before]);
  });
}

try {
  for (const [name, run] of Object.entries({ foot, suit, laptop, room, asleep: () => sleeps(false), cutoff: () => sleeps(true) })) if (!only || only === name) await run();
} catch (e) {
  console.log('FAILED', e.stack.split('\n').slice(0, 12).join('\n'));
  for (const [i, page] of pages.entries()) await shot(page, `failed-${i}`).catch(() => {});
  process.exitCode = 1;
}
for (const page of pages) {
  if (page.errors.length) (console.log('PAGE ERRORS', [...new Set(page.errors)]), (process.exitCode = 1));
  await page.quit();
}
await site.close();
