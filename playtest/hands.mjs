// First person, frame by frame:  node playtest/hands.mjs folder [what,what ...] [hud]
// what: a move from src/moves.ts, slide, throw, run, shoot, draw, reload, reloadslide, swap, piercer (its reload), aim, piercerAim, or a suit's name to put it on. Leave out for all of them.
// Each gets a sheet of its own. `what@0.3` saves just that moment, full size.
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const MOVES = ['wallLeft', 'wallRight', 'climb', 'mantle', 'doubleJump', 'slideJump', 'wallKick', 'slide', 'throw', 'run', 'shoot', 'draw', 'reload', 'reloadslide', 'swap', 'piercer', 'aim', 'piercerAim'];
// Also `none` and `piercerNone`: just standing there
const SUITS = ['kestrel', 'bastion', 'wraith', 'gyre'];
const TIMES = {
  reload: [0.09, 0.21, 0.3, 0.39, 0.51, 0.69, 0.81, 0.93, 1.08, 1.2, 1.31, 1.4],
  piercer: [0.11, 0.27, 0.38, 0.5, 0.65, 0.87, 1.03, 1.18, 1.37, 1.52, 1.65, 1.77],
  swap: [0.06, 0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.6],
  suit: [0.3, 0.42, 0.52, 0.6, 0.68, 0.76, 0.84, 0.9, 1],
  once: [0.05, 0.12, 0.2, 0.4],
  held: [0.05, 0.12, 0.25, 0.6],
};
TIMES.reloadslide = TIMES.reload;
const [folder, only, hud] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const list = only ? only.split(',') : [...MOVES, ...SUITS];
const site = await serve();
const big = list.some((l) => l.includes('@'));
const p = await open(big ? { width: 1920, height: 1080 } : { width: 1280, height: 720 });
// Time that passes between pictures does not have to wait for the screen
await p.addInitScript(() => {
  const real = window.requestAnimationFrame.bind(window);
  const { port1, port2 } = new MessageChannel();
  const next = [];
  port1.onmessage = () => next.shift()?.(performance.now());
  window.requestAnimationFrame = (f) => (window.hurry ? (next.push(f), port2.postMessage(0)) : real(f));
  localStorage.exoframe ??= '{"graphics":"high"}';
});
const time = await clock(p);
const run = async (ms) => {
  await p.evaluate(async (ms) => {
    window.hurry = true;
    await exoClock.run(ms);
    window.hurry = false;
  }, ms);
};
const shot = () => p.screenshot({ type: big ? 'png' : 'jpeg', ...(big ? {} : { quality: 92 }) });
try {
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#map', 'tower');
  await p.selectOption('#bots', '0');
  await p.click('#go');
  await wait(1200);
  if (!hud) await p.addStyleTag({ content: '#hud > :not(#crosshair) { visibility: hidden !important } #hud > * * { visibility: hidden !important }' });
  await time.hold();
  // The body stays put while the pose is what was asked for
  await p.evaluate(() => {
    const { me } = exo;
    let move;
    let own = 'none';
    Object.defineProperty(me, 'move', { get: () => move ?? own, set: (v) => (own = v) });
    window.pretend = (v) => (move = v);
    // Someone standing still stops sliding at once
    let left = 0;
    window.sliding = false;
    Object.defineProperty(me, 'slideT', { get: () => (sliding ? 0.6 : left), set: (v) => (left = v) });
  });
  for (const item of list) {
    const [what, moment] = item.split('@');
    const suit = SUITS.indexOf(what);
    const rows = [];
    // The same open ground every time, with room for a suit
    await p.evaluate(() => {
      pretend(undefined);
      window.sliding = false;
      Object.assign(exo.me, { held: 0, ammo: { Carbine: 32, Piercer: 1 }, reloadT: 1, yaw: 0.6, pitch: 0, slideT: 0, charge: 100, protT: 0, cdE: 0, hp: 100 });
      exo.me.pos.set(40, 0, 34);
      exo.me.vel.set(0, 0, 0);
    });
    if (/piercer/.test(what)) await p.evaluate(() => (exo.me.held = 1));
    await run(700);
    if (suit >= 0) await p.keyboard.press(`Digit${suit + 1}`);
    else if (what === 'throw') await p.keyboard.press('KeyE');
    else if (what === 'run') await p.keyboard.down('KeyW'), await p.keyboard.down('ShiftLeft');
    else if (what === 'shoot') await p.mouse.down();
    else if (what === 'draw') await p.evaluate(() => Object.assign(exo.me, { dead: true, respawnAt: exo.S.now + 0.1 }));
    else if (/aim/i.test(what)) await p.mouse.down({ button: 'right' });
    else if (what === 'piercerNone');
    else if (what === 'swap') await p.keyboard.press('KeyQ');
    else if (/reload|piercer/.test(what)) await p.evaluate(() => ((exo.me.ammo = { Carbine: 3, Piercer: 0 }), (exo.me.reloadT = 0)));
    else if (what !== 'slide') await p.evaluate((m) => pretend(m), what);
    if (what.endsWith('slide')) await p.evaluate(() => (window.sliding = true));
    const times = moment ? [+moment] : (TIMES[what] ?? (suit >= 0 ? TIMES.suit : what === 'throw' || what === 'draw' ? TIMES.once : TIMES.held));
    let at = 0;
    for (const t of times) {
      await run((t - at) * 1000);
      at = t;
      rows.push([`${what} ${+t.toFixed(2)}`, await shot()]);
    }
    await p.keyboard.up('KeyW');
    await p.keyboard.up('ShiftLeft');
    await p.mouse.up();
    await p.mouse.up({ button: 'right' });
    if (suit >= 0) {
      if (moment) await run(1500);
      await p.keyboard.down('KeyX');
      await run(750);
      for (const [name, ms] of [['', 0], [' +0.12', 120], [' +0.4', 300]]) {
        if (ms) await run(ms);
        if (!moment) rows.push([`${what} scrapped${name}`, await shot()]);
      }
      await run(300);
      await p.keyboard.up('KeyX');
      if ((await p.evaluate(() => exo.me.suit)) !== 'marine') throw new Error(`${what} did not come off`);
    }
    if (moment) writeFileSync(`${folder}/${what}-${moment}.png`, rows[0][1]);
    else await sheet(p, rows, `${folder}/hands-${what}.png`, rows.length % 3 ? 2 : 3, rows.length % 3 ? 960 : 640);
  }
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
