// Two people, one in a Gyre: checks its shove and heavy ground reach the other player:  node playtest/gyre.mjs [screenshot folder]
import { createRoom, open, ready, serve, wait } from './lib.mjs';

const shots = process.argv[2];
const site = await serve();
const [a, b] = await Promise.all([open(), open()]);
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};
/** Highest the player gets above where they stood, over the next `ms`. */
const rise = (page, ms) =>
  page.evaluate(async (ms) => {
    const from = exo.me.pos.y;
    let top = 0;
    for (const end = performance.now() + ms; performance.now() < end; ) {
      top = Math.max(top, exo.me.pos.y - from);
      await new Promise(requestAnimationFrame);
    }
    return top;
  }, ms);
const doubleJump = async (page) => {
  const top = rise(page, 1300);
  await page.keyboard.press('Space');
  await wait(260);
  await page.keyboard.press('Space');
  return top;
};
/** Stands A in the open and B `gap` metres away, with the crosshair (which sits over the right shoulder) on A's feet. */
const place = async (gap) => {
  await a.evaluate(() => (exo.me.pos.set(34, 0, -10), exo.me.vel.set(0, 0, 0), (exo.me.yaw = Math.PI), Object.assign(exo.me, { hp: 100, protT: 0 })));
  await b.evaluate(async (gap) => {
    const { SUITS, SIZES } = await import('/src/suits.ts');
    const [side, back, up] = SUITS.gyre.camera;
    exo.me.pos.set(34, 0, -10 + gap);
    exo.me.vel.set(0, 0, 0);
    Object.assign(exo.me, { yaw: Math.atan(side / (gap + back)), pitch: -Math.atan((SIZES.gyre.height * 0.86 + up - 0.2) / (gap + back)), protT: 0, cd2: 0, cdE: 0 });
  }, gap);
  await wait(500);
};
try {
  await a.goto(`${site.url}?dev&kills=50&seconds=200`);
  await createRoom(a);
  await b.goto(a.url());
  await wait(2500);
  await Promise.all([ready(a), ready(b)]);
  await a.selectOption('#bots', '0');
  await a.click('#go');
  await b.click('#go');
  await wait(2500);
  await place(5);
  const free = await doubleJump(a);
  await b.evaluate(() => (exo.me.charge = 100));
  await b.keyboard.press('Digit4');
  await wait(300);
  check((await b.evaluate(() => exo.me.suit)) === 'gyre', 'key 4 calls the Gyre');
  // Abilities work once the last piece has locked on
  await b.waitForFunction(() => exo.me.suitT >= 1, null, { timeout: 5000 });

  await place(5);
  await b.keyboard.press('KeyE');
  await wait(500);
  if (shots) await a.screenshot({ path: `${shots}/heavy-seen-by-a.png` });
  if (shots) await b.screenshot({ path: `${shots}/heavy-seen-by-b.png` });
  const heavy = await doubleJump(a);
  check(free > 2.5 && heavy < 1, `heavy ground stops the double jump: ${free.toFixed(1)} m before, ${heavy.toFixed(1)} m in it`);
  await wait(6500);
  const later = await doubleJump(a);
  check(later > 2.5, `and it wears off: ${later.toFixed(1)} m`);

  // Moving the mouse turns the player, so do that before standing them in place
  await b.mouse.move(640, 360);
  await place(9);
  const thrown = rise(a, 1500);
  const start = await a.evaluate(() => exo.me.pos.z);
  await b.mouse.down({ button: 'right' });
  await b.mouse.up({ button: 'right' });
  await wait(450);
  if (shots) await b.screenshot({ path: `${shots}/lift-seen-by-b.png` });
  const up = await thrown;
  const after = await a.evaluate(() => ({ z: exo.me.pos.z, hp: exo.me.hp }));
  check(up > 1 && after.hp < 100, `a lift charge throws the other player ${up.toFixed(1)} m up and ${Math.abs(after.z - start).toFixed(1)} m away, health ${Math.round(after.hp)}`);
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of [a, b]) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await a.quit();
await b.quit();
await site.close();
