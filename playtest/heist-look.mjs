/**
 * Pictures of the spies and guards mode from both sides: node playtest/heist-look.mjs folder [what,what ...]
 * dark: a spy in a dark and in a lit place, as the guard and as the spy sees it, on every graphics step. rooms: every room.
 */
import { open, ready, serve, wait } from './lib.mjs';

const [folder, only = 'start,dark'] = process.argv.slice(2);
const what = only.split(',');
const site = await serve();
const p = await open();
const shot = (name) => p.screenshot({ path: `${folder}/${name}.png` });
p.on('console', (m) => /error|warn/i.test(m.type()) && console.log(m.type(), m.text().slice(0, 300)));
try {
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
  await wait(500);
  if (what.includes('start')) await shot('menu');
  const t = Date.now();
  await p.click('[data-do=heist]');
  await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
  console.log('loaded in', Date.now() - t, 'ms');
  await wait(400);
  if (what.includes('start')) await shot('setup');
  await p.click('#go');
  await wait(1500);
  if (what.includes('start')) await shot('ready');
  /** Puts everybody somewhere and holds them there. */
  const pose = (o) => p.evaluate(async (o) => {
    const { game, take } = heist;
    game.round.phase = 'play';
    game.round.left = 150;
    heist.bots.step = () => { const w = heist.still ??= { wish: { x: 0, y: 0, z: 0, lengthSq: () => 0, isVector3: true }, ahead: 0, yaw: 0 }; return w; };
    game.move = () => {};
    game.step = () => { game.light.out = new Set(o.dark ?? []); for (const s of [0, 1]) game.fighters[s].shown = heist.exposure(game.fighters[s]); };
    const rules = await import('/src/heist/rules.ts');
    heist.exposure = (f) => rules.exposure(f, game.light, [2, 3].map((g) => game.fighters[g]), []);
    take(o.as ?? 0);
    o.f.forEach((q, i) => {
      if (!q) return game.fighters[i].pos.set(60, 0, 60);
      const f = game.fighters[i];
      f.pos.set(...q.at);
      f.vel.set(...(q.vel ?? [0, 0, 0]));
      Object.assign(f, { yaw: q.yaw ?? 0, look: q.yaw ?? 0, pitch: q.pitch ?? 0, low: !!q.low, torch: q.torch !== false, how: q.how ?? 'foot', on: q.on ?? -1 });
      if (i === (o.as ?? 0)) (exo.me.yaw = q.yaw ?? 0), (exo.me.pitch = q.pitch ?? 0);
    });
  }, o);
  const shown = () => p.evaluate(() => heist.game.fighters.slice(0, 2).map((f) => +f.shown.toFixed(2)));
  if (what.includes('dark')) {
    const spots = { lit: [-9, 0, -12], dark: [-15, 0, -14] };
    for (const [name, at] of Object.entries(spots)) {
      const spy = { at, yaw: 2, low: name === 'dark' };
      const guard = { at: [-4, 0, -10], yaw: Math.atan2(4 + at[0] * -1 - 0, 10 + at[2]) , torch: false };
      guard.yaw = Math.atan2(-(at[0] - guard.at[0]), -(at[2] - guard.at[2]));
      await pose({ as: 0, f: [spy, null, guard, null] });
      await wait(700);
      await shot(`${name}-as-spy`);
      await pose({ as: 2, f: [spy, null, guard, null] });
      await wait(700);
      await shot(`${name}-as-guard`);
      console.log(name, await shown());
      guard.torch = true;
      await pose({ as: 2, f: [spy, null, guard, null] });
      await wait(700);
      await shot(`${name}-torch`);
      console.log(name, 'torch', await shown());
    }
  }
  if (what.includes('rooms')) {
    const rooms = { hall: [[0, 0, 7], -1.57], courtyard: [[-4, 0, 4], -0.8], lobby: [[-5, 0, 15], -0.9], workshop: [[0.5, 0, -10], -1.9], gallery: [[-7, 5, 7], 0], archive: [[7, 5, 10], -2.4], roof: [[14, 10, 14], 0.8], glass: [[7, 10, -9.5], 1.3], grounds: [[-21, 0, 21], -0.8], stairs: [[14, 0, -1], 0.6] };
    for (const [name, [at, yaw]] of Object.entries(rooms)) {
      await pose({ as: 0, f: [{ at, yaw }, null, null, null] });
      await wait(450);
      await shot(`room-${name}`);
    }
  }
  if (what.includes('poses')) {
    const G = [-8, 0, 7];
    const list = {
      stand: { at: [0, 0, 7], yaw: 1 }, crouch: { at: [0, 0, 7], yaw: 1, low: true }, sneak: { at: [0, 0, 7], yaw: 1, low: true, vel: [1, 0, 0] },
      hang: { at: [3, 1.85, -7], yaw: 1.57, how: 'hang', on: 4, low: true }, duct: { at: [-7, 3.85, -3], yaw: 0, low: true }, pipe: { at: [-4, 3, 3], yaw: 1.57, how: 'climb', on: 7 }, hold: { at: [2.28, 0.75, 7], yaw: -1.57, how: 'hold', on: 2 },
    };
    for (const [name, q] of Object.entries(list)) {
      await pose({ as: 0, f: [q, null, name === 'hold' ? { at: [3, 0, 7], yaw: -1.57 } : { at: G, yaw: -1.57 }, { at: [6, 0, 7], yaw: 1.57 }] });
      await wait(700);
      await shot(`pose-${name}`);
    }
  }
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1);
await p.quit();
await site.close();
