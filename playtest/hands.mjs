// First person, frame by frame:  node playtest/hands.mjs folder [what,what ...]
// what: a move from src/moves.ts, slide, throw, run, shoot, draw, reload, reloadslide, swap, piercer (its reload), aim, piercerAim, or a suit's name to put it on. Leave out for all of them.
import { clock, open, outside, ready, serve, sheet, wait } from './lib.mjs';

const MOVES = ['wallLeft', 'wallRight', 'climb', 'mantle', 'doubleJump', 'slideJump', 'wallKick', 'slide', 'throw', 'run', 'shoot', 'draw', 'reload', 'reloadslide', 'swap', 'piercer', 'aim', 'piercerAim'];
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
  await outside(p);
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
  let sheets = 0;
  // Chrome hangs up when it is sent about a hundred pictures at once
  const save = () => rows.length && sheet(p, rows.splice(0), `${folder}/hands-${++sheets}.png`);
  for (const what of list) {
    const suit = SUITS.indexOf(what);
    if (suit >= 0 || rows.length > 30) await save();
    await p.evaluate(() => {
      pretend(undefined);
      Object.assign(exo.me, { held: 0, ammo: { Carbine: 32, Piercer: 1 }, reloadT: 1, pitch: 0, slideT: 0, charge: 100, protT: 0, cdE: 0, hp: 100 });
    });
    await time.run(500);
    if (suit >= 0) await p.keyboard.press(`Digit${suit + 1}`);
    else if (what === 'throw') await p.keyboard.press('KeyE');
    else if (what === 'run') await p.keyboard.down('KeyW'), await p.keyboard.down('ShiftLeft');
    else if (what === 'shoot') await p.mouse.down();
    else if (what === 'draw') await p.evaluate(() => Object.assign(exo.me, { dead: true, respawnAt: exo.S.now + 0.1 }));
    else if (/aim/i.test(what)) await p.evaluate((h) => Object.assign(exo.me, { held: h }), what === 'aim' ? 0 : 1), await p.mouse.down({ button: 'right' });
    else if (what === 'swap') await p.keyboard.press('KeyQ');
    else if (/reload|piercer/.test(what)) await p.evaluate((h) => ((exo.me.held = h), (exo.me.ammo = { Carbine: 3, Piercer: 0 }), (exo.me.reloadT = 0)), what === 'piercer' ? 1 : 0);
    else if (what !== 'slide') await p.evaluate((m) => pretend(m), what);
    const long = { reload: 1.5, reloadslide: 1.5, piercer: 1.9 }[what];
    const times = long ? [0.06, 0.14, 0.2, 0.26, 0.34, 0.46, 0.54, 0.62, 0.72, 0.8, 0.87, 0.93].map((k) => k * long) : what === 'swap' ? [0.06, 0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.6] : suit >= 0 ? [0.1, 0.3, 0.42, 0.52, 0.6, 0.68, 0.76, 0.84, 0.9, 1, 1.1, 1.3] : what === 'throw' || what === 'draw' ? [0.05, 0.12, 0.2, 0.4] : [0.05, 0.12, 0.25, 0.6];
    let at = 0;
    for (const t of times) {
      if (what.endsWith('slide')) await p.evaluate(() => (exo.me.slideT = 0.6));
      await time.run((t - at) * 1000);
      at = t;
      rows.push([`${what} ${+t.toFixed(2)}`, await p.screenshot()]);
    }
    await p.keyboard.up('KeyW');
    await p.keyboard.up('ShiftLeft');
    await p.mouse.up();
    await p.mouse.up({ button: 'right' });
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
  await save();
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
