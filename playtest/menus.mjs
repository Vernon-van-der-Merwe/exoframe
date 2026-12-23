// Goes through every menu path, solo and online:  node playtest/menus.mjs [solo] [folder for screenshots]
// With `solo` it leaves the room service alone.
import assert from 'node:assert/strict';
import { createRoom, escape, open, ready, serve, state, wait } from './lib.mjs';
import { dropAll, service } from './rooms.mjs';

const args = process.argv.slice(2);
const shots = args.find((a) => a !== 'solo');
const site = await serve();
const p = await open();
const pages = [p];
const shot = async (name, page = p) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const press = (what, page = p) => page.click(`section:not([hidden]) [data-do=${what}]`);
const screen = (page = p) => page.evaluate(() => (document.body.classList.contains('in-menu') ? document.querySelector('section:not([hidden])').dataset.screen : 'game'));
const at = (name, page = p) => page.waitForFunction((n) => (document.body.classList.contains('in-menu') ? document.querySelector('section:not([hidden])')?.dataset.screen : 'game') === n, name, { timeout: 20000 });
const text = (sel, page = p) => page.textContent(sel);
/** Everything that should stand still in a paused game. */
const world = () => p.evaluate(() => JSON.stringify([exo.S.now, exo.match(), exo.me.pos, exo.me.hp, exo.me.charge, exo.bots.states(), exo.rockets.length]));
const test = async (name, fn) => {
  await fn();
  console.log('ok  ', name);
};

try {
  await test('first visit: main menu, no Continue, nothing connected', async () => {
    await p.goto(`${site.url}?dev&kills=50`);
    await at('main');
    assert.equal(await p.isVisible('#continue'), false);
    assert.equal(await p.evaluate(() => exo.S.session), false);
    await wait(1200);
    await shot('main-first-visit');
  });

  await test('a key chosen in an older version does not clash with an action added since', async () => {
    await p.evaluate(() => (localStorage.exoframe = JSON.stringify({ keys: { KeyE: 'KeyQ' } })));
    await p.reload();
    await at('main');
    await press('settings');
    assert.deepEqual([await text('[data-key=KeyE]'), await text('[data-key=KeyQ]')], ['Q', 'E']);
    await p.evaluate(() => localStorage.removeItem('exoframe'));
    await p.reload();
    await at('main');
  });

  await test('Automatic graphics go back to what they were after trying Low', async () => {
    const drawn = () => p.evaluate(async () => {
      const { renderer, sun } = await import('/src/scene.ts');
      return [renderer.getPixelRatio(), sun.shadow.mapSize.x];
    });
    await press('settings');
    await p.click('[data-tab=video]');
    const before = await drawn();
    await p.selectOption('#graphics', 'low');
    assert.notDeepEqual(await drawn(), before);
    await p.selectOption('#graphics', 'auto');
    assert.deepEqual(await drawn(), before);
    await p.click('[data-tab=controls]');
    await p.keyboard.press('Escape');
    await at('main');
  });

  await test('settings: tabs, sliders, rebinding by keyboard, reset', async () => {
    await press('settings');
    await shot('settings-controls');
    await p.focus('[data-key=KeyE]');
    await p.keyboard.press('Enter');
    await p.keyboard.press('KeyG');
    assert.equal(await text('[data-key=KeyE]'), 'G');
    await p.focus('[data-key=KeyC]');
    await p.keyboard.press('Enter');
    await p.keyboard.press('ControlLeft');
    assert.match(await text('#note'), /browser needs/);
    await p.click('[data-key=KeyC]');
    await p.keyboard.press('Escape');
    assert.equal(await screen(), 'settings');
    await p.focus('[data-tab=controls]');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.isVisible('#music'), true);
    await shot('settings-sound');
    await p.keyboard.press('ArrowRight');
    await p.focus('#fov');
    await p.keyboard.press('End');
    await p.focus('#graphics');
    await p.keyboard.press('ArrowRight');
    await shot('settings-video');
    const saved = await p.evaluate(() => JSON.parse(localStorage.exoframe));
    assert.deepEqual([saved.fov, saved.graphics, saved.keys], [105, 'low', { KeyE: 'KeyG' }]);
    await press('reset');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.exoframe).fov), 82);
    await p.keyboard.press('Escape');
    await at('main');
    await press('help');
    assert.match(await text('#keylist'), /G\s*Ability/);
    await shot('help');
    await p.keyboard.press('Escape');
  });

  await test('play solo with the keyboard only', async () => {
    await p.focus('[data-do=solo]');
    await p.keyboard.press('Enter');
    await at('setup');
    assert.equal(await p.inputValue('#bots'), '3');
    await shot('solo');
    await p.focus('#bots');
    await p.keyboard.press('ArrowRight');
    await p.focus('#go');
    await p.keyboard.press('Enter');
    await at('game');
    await wait(2500);
    const s = await state(p);
    assert.equal(s.phase, 'play');
    assert.equal(Object.keys(s.score).length, 5);
    assert.equal(await p.evaluate(() => exo.S.online), false);
    await shot('hud-on-foot');
  });

  await test('solo pause freezes the round, Resume carries on', async () => {
    await p.keyboard.down('KeyW');
    await p.mouse.down();
    await wait(300);
    await escape(p);
    await at('pause');
    await wait(100);
    const before = await world();
    assert.equal(await p.evaluate(() => document.activeElement.dataset.do), 'resume');
    await shot('pause-solo');
    await wait(3000);
    assert.equal(await world(), before);
    await p.mouse.up();
    await p.keyboard.up('KeyW');
    await press('resume');
    await at('game');
    await wait(500);
    assert.notEqual(await world(), before);
  });

  await test('Resume straight after Escape waits for the browser', async () => {
    await escape(p);
    await at('pause');
    await p.keyboard.press('Escape');
    assert.equal(await screen(), 'pause');
    const t = Date.now();
    await press('resume');
    await wait(400);
    assert.match(await text('#note'), /Taking the mouse back/);
    await at('game');
    assert.ok(Date.now() - t > 700);
    assert.equal(await p.evaluate(() => exo.S.paused), false);
  });

  await test('a rebound key works, and the pause menu reaches the match setup', async () => {
    await p.evaluate(() => Object.assign(exo.me, { cdE: 0, dead: false }));
    await p.keyboard.press('KeyE');
    await wait(100);
    assert.ok((await p.evaluate(() => exo.me.cdE)) <= 0);
    await p.keyboard.press('KeyG');
    await wait(100);
    assert.ok((await p.evaluate(() => exo.me.cdE)) > 0);
    await escape(p);
    await press('match');
    await shot('match-setup-solo');
    await p.selectOption('#bots', '1');
    await p.click('#go');
    await at('game');
    await wait(700);
    assert.equal(Object.keys((await state(p)).score).length, 2);
  });

  await test('winning shows the results and is remembered', async () => {
    await p.evaluate(() => (exo.me.kills = 50));
    await wait(1000);
    assert.match(await text('#results'), /You win/);
    await shot('results');
  });

  await test('leave to the menu: nothing left running, Continue offered', async () => {
    await escape(p);
    await at('pause');
    await press('leave');
    assert.equal(await screen(), 'pause');
    await p.click('#leave');
    await at('main');
    await p.waitForFunction(() => window.exo && !exo.S.session && !exo.remotes.size && !exo.bots.list.length);
    assert.match(await text('#continuewhat'), /^Solo · \S+.* · 1 bot · Normal$/);
    assert.match(await text('#record'), /1 round won · 50 kills/);
    await wait(1200);
    await shot('main');
  });

  await test('Continue goes straight into the same solo game', async () => {
    await press('continue');
    await at('game');
    await wait(1000);
    assert.equal(Object.keys((await state(p)).score).length, 2);
    await escape(p);
    await press('leave');
    await p.click('#leave');
    await at('main');
    await wait(500);
  });

  if (args.includes('solo')) throw 'solo';
  const [q, r] = await Promise.all([open(), open()]);
  pages.push(q, r);
  let code;
  await test('create a room, set a name, join by link and by code', async () => {
    await createRoom(p);
    code = /r=R(\w{4})/.exec(p.url())[1];
    await p.fill('#name', 'Ash');
    await q.goto(p.url());
    await r.goto(`${site.url}?dev&kills=50`);
    await ready(q);
    await q.fill('#name', 'Bo');
    await press('friends', r);
    await r.fill('#code', 'abc');
    await r.keyboard.press('Enter');
    assert.match(await text('#note', r), /4 letters/);
    await r.fill('#code', ` ${code.toLowerCase()} `);
    await r.keyboard.press('Enter');
    await ready(r);
    await r.fill('#name', 'Cy');
    await q.keyboard.press('Escape');
    await wait(1200);
    assert.equal(await screen(q), 'setup');
    // A new name can take a few seconds to get from one guest to another
    for (const page of pages) {
      let people = '';
      for (let i = 0; i < 80 && !['Ash', 'Bo', 'Cy'].every((name) => people.includes(name)); i++, await wait(100)) people = await text('#roster', page);
      for (const name of ['Ash', 'Bo', 'Cy']) assert.ok(people.includes(name), `${name} missing in: ${people}`);
    }
    assert.equal(new Set(await Promise.all(pages.map((page) => page.evaluate(() => exo.me.color)))).size, 3);
    assert.equal(await p.evaluate(() => exo.me.color), 0x4cc9f0);
    await shot('room-host');
  });

  await test('guests see the choice and cannot change it', async () => {
    await p.selectOption('#bots', '2');
    await p.selectOption('#level', '2');
    for (let i = 0; i < 80 && (await q.inputValue('#bots')) !== '2'; i++) await wait(100);
    assert.equal(await q.inputValue('#bots'), '2');
    assert.equal(await q.isDisabled('#bots'), true);
    assert.match(await text('#bothint', q), /Ash picks/);
    await shot('room-guest', q);
  });

  await test('online pause: says so, and the match goes on', async () => {
    for (const page of pages) await page.click('#go');
    for (const page of pages) await at('game', page);
    await wait(1500);
    for (const page of pages) assert.deepEqual(Object.keys((await state(page)).score).filter((n) => /^(Ash|Bo|Cy)$/.test(n)).sort(), ['Ash', 'Bo', 'Cy']);
    await escape(q);
    await at('pause', q);
    await shot('pause-online', q);
    assert.match(await text('#pausetext', q), /carries on/);
    const { left } = await state(q);
    await wait(2100);
    assert.ok((await state(q)).left < left);
    await press('match', q);
    await shot('match-setup-guest', q);
    await q.keyboard.press('Escape');
    await press('resume', q);
    await at('game', q);
  });

  await test('leaving a room really leaves it, and Continue goes back', async () => {
    await escape(q);
    await press('leave', q);
    await q.click('#leave');
    await at('main', q);
    await wait(1500);
    assert.equal('Bo' in (await state(p)).score, false);
    assert.equal(q.url().includes('r='), false);
    assert.equal(await text('#continuewhat', q), `Room ${code}`);
    await press('continue', q);
    await ready(q);
    await wait(800);
    assert.match(await text('#roster', q), /Ash.*host/);
    assert.equal(await q.inputValue('#name'), 'Bo');
  });

  const says = (page, id, what, timeout) => page.waitForFunction(([id, what]) => document.getElementById(id).textContent.includes(what), [id, what], { timeout });
  await test('another version of the game stays out, and says who has to reload', async () => {
    const others = (n) => p.waitForFunction(async (n) => Object.keys((await import('/src/online.ts')).routes()).length === n, n, { timeout: 15000 });
    // Bo has only just come back: with both here, one less can only be Cy who left
    await others(2);
    await r.goto('about:blank');
    await others(1);
    const there = await p.evaluate(async () => Object.keys((await import('/src/online.ts')).routes()).join());
    const come = async (newest) => {
      r.build = 'another';
      await r.goto('about:blank');
      await r.route('**/version.json*', (route) => route.fulfill({ json: { build: newest } }));
      await r.goto(p.url());
      await r.waitForSelector('#retry', { state: 'visible', timeout: 20000 });
      delete r.build;
    };
    // This page runs what is live, so the room is behind
    await come('');
    assert.match(await text('#busytext', r), /host has to reload/);
    assert.equal(await text('#retry', r), 'Try again');
    await shot('version-host', r);
    // Something newer is live than this page
    await come('newer');
    assert.equal(await text('#busytitle', r), 'The game was updated');
    assert.equal(await text('#retry', r), 'Reload');
    await shot('version-old', r);
    assert.equal(await p.evaluate(async () => Object.keys((await import('/src/online.ts')).routes()).join()), there, 'nobody in the room noticed');
    await r.click('#retry');
    await ready(r);
    assert.match(await text('#setuptitle', r), new RegExp(code));
    await r.unroute('**/version.json*');
  });

  await test('no server: tries again by itself, then a plain message, Try again and a way back', async () => {
    service.mode = 'down';
    await r.goto('about:blank');
    await r.goto(p.url());
    await says(r, 'busytext', 'Trying again, 2 of 3', 30000);
    await says(r, 'busytitle', 'No answer', 50000);
    await shot('no-answer', r);
    service.mode = 'up';
    await r.click('#retry');
    await ready(r);
    assert.match(await text('#setuptitle', r), new RegExp(code));
  });

  await test('a service that hangs is tried again, and gets in once it answers', async () => {
    service.mode = 'silent';
    await r.goto('about:blank');
    await r.goto(p.url());
    await says(r, 'busytext', 'slow right now', 20000);
    service.mode = 'up';
    await r.waitForSelector('#go', { state: 'visible', timeout: 40000 });
    assert.match(await text('#setuptitle', r), new RegExp(code));
  });

  await test('no rooms left today: says so at once', async () => {
    service.mode = 'spent';
    const before = service.opened;
    await r.goto('about:blank');
    await r.goto(p.url());
    await says(r, 'busytitle', 'No rooms left today', 20000);
    await wait(500);
    assert.equal(service.opened, before + 1);
    await shot('no-rooms', r);
    service.mode = 'up';
  });

  await test('cut off during a match: back in by itself, or told why not', async () => {
    assert.equal(await screen(p), 'game');
    const before = await p.evaluate(() => exo.match().n);
    dropAll();
    await wait(5000);
    assert.equal(await screen(p), 'game');
    assert.equal(await p.evaluate(() => exo.match().n), before);
    assert.equal(await p.evaluate(() => exo.S.online), true);
    service.mode = 'spent';
    dropAll();
    await wait(4000);
    assert.equal(await screen(p), 'game', 'friends with a direct connection play on without the server');
    assert.equal(await p.evaluate(() => exo.S.online), true);
    await q.quit();
    await says(p, 'busytitle', 'No rooms left today', 25000);
    service.mode = 'up';
  });
} catch (e) {
  if (e !== 'solo') {
    console.log('FAILED', e.stack.split('\n').slice(0, 14).join('\n'));
    for (const [i, page] of pages.entries()) await shot(`failed-${i}`, page);
    process.exitCode = 1;
  }
}
for (const page of pages) {
  if (page.errors.length) (console.log('PAGE ERRORS', [...new Set(page.errors)]), (process.exitCode = 1));
  await page.quit();
}
await site.close();
