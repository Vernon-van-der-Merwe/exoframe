// First person, frame by frame:  node playtest/hands.mjs folder [what,what ...]
// what: a move from src/moves.ts, slide, throw, run, shoot, draw, or a suit's name to put it on. Leave out for all of them.
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const MOVES = ['wallLeft', 'wallRight', 'climb', 'mantle', 'doubleJump', 'slideJump', 'wallKick', 'slide', 'throw', 'run', 'shoot', 'draw'];
const SUITS = ['kestrel', 'bastion', 'wraith', 'gyre'];
const [folder, only] = process.argv.slice(2);
const list = only ? only.split(',') : [...MOVES, ...SUITS];
const site = await serve();
const p = await open({ width: 960, height: 540 });
const time = await clock(p);
try {
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#bots', '0');
  await p.click('#go');
  await wait(1200);
  await time.hold();
  // The body stays put while the pose is what was asked for
  await p.evaluate(() => {
    const { me } = exo;
    let move;
    let own = 'none';
    Object.defineProperty(me, 'move', { get: () => move ?? own, set: (v) => (own = v) });
    window.pretend = (v) => (move = v);
  });
  const rows = [];
  for (const what of list) {
    const suit = SUITS.indexOf(what);
    await p.evaluate(() => {
      pretend(undefined);
      Object.assign(exo.me, { pitch: 0, slideT: 0, charge: 100, protT: 0, cdE: 0, hp: 100 });
    });
    await time.run(500);
    if (suit >= 0) await p.keyboard.press(`Digit${suit + 1}`);
    else if (what === 'throw') await p.keyboard.press('KeyE');
    else if (what === 'run') await p.keyboard.down('KeyW'), await p.keyboard.down('ShiftLeft');
    else if (what === 'shoot') await p.mouse.down();
    else if (what === 'draw') await p.evaluate(() => Object.assign(exo.me, { dead: true, respawnAt: exo.S.now + 0.1 }));
    else if (what !== 'slide') await p.evaluate((m) => pretend(m), what);
    const times = suit >= 0 ? [0.1, 0.3, 0.42, 0.52, 0.6, 0.68, 0.76, 0.84, 0.9, 1, 1.1, 1.3] : what === 'throw' || what === 'draw' ? [0.05, 0.12, 0.2, 0.4] : [0.05, 0.12, 0.25, 0.6];
    let at = 0;
    for (const t of times) {
      if (what === 'slide') await p.evaluate(() => (exo.me.slideT = 0.6));
      await time.run((t - at) * 1000);
      at = t;
      rows.push([`${what} ${t}`, await p.screenshot()]);
    }
    await p.keyboard.up('KeyW');
    await p.keyboard.up('ShiftLeft');
    await p.mouse.up();
    if (suit >= 0) {
      await p.keyboard.down('KeyX');
      await time.run(750);
      rows.push([`${what} scrapped`, await p.screenshot()]);
      await time.run(120);
      rows.push([`${what} scrapped +0.12`, await p.screenshot()]);
      await time.run(300);
      rows.push([`${what} scrapped +0.4`, await p.screenshot()]);
      await time.run(300);
      rows.push([`${what} scrapped +0.7`, await p.screenshot()]);
      await p.keyboard.up('KeyX');
      await sheet(p, rows.splice(0), `${folder}/hands-${what}.png`);
    }
  }
  if (rows.length) await sheet(p, rows, `${folder}/hands.png`);
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) {
  console.log('PAGE ERRORS', [...new Set(p.errors)]);
  process.exitCode = 1;
}
await p.quit();
await site.close();
