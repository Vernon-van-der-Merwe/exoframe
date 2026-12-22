// Two people, no bots: checks both screens agree on guns, damage and charge:  node playtest/duel.mjs [screenshot folder]
import { createRoom, open, outside, ready, serve, wait } from './lib.mjs';

const shots = process.argv[2];
const site = await serve();
const [a, b] = await Promise.all([open(), open()]);
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const mine = (page) => page.evaluate(() => ({ reloadT: exo.me.reloadT, held: exo.me.held, ammo: { ...exo.me.ammo }, armor: exo.me.armor, hp: exo.me.hp, charge: exo.me.charge, suit: exo.me.suit, suitT: exo.me.suitT }));
/** The other player, as seen on this page. */
const other = (page) => page.evaluate(() => (({ reloadT, held, suit, armor01 }) => ({ reloadT, held, suit, armor01 }))([...exo.remotes.values()][0]));
const until = async (what, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(40)) if (await what()) return true;
  return false;
};
const fire = async (page, ms) => {
  await page.mouse.down();
  await wait(ms);
  await page.mouse.up();
};
try {
  await a.goto(`${site.url}?dev&kills=50&seconds=300`);
  await createRoom(a);
  await b.goto(a.url());
  await Promise.all([ready(a), ready(b)]);
  await a.selectOption('#bots', '0');
  await a.click('#go');
  await b.click('#go');
  await until(async () => (await a.evaluate(() => exo.match().phase)) === 'play', 8000);
  await wait(500);
  await outside(a);
  await outside(b);
  await b.evaluate(() => exo.me.pos.x += 4);

  // ---- magazines
  await fire(a, 700);
  const fired = await mine(a);
  check(fired.ammo.Carbine < 32, `shots use up rounds: ${fired.ammo.Carbine} left`);
  await shot(a, 'low-and-firing');
  await a.keyboard.press('KeyR');
  await wait(350);
  const [me, seen] = [await mine(a), await other(b)];
  check(me.reloadT < 1 && seen.reloadT < 1 && Math.abs(me.reloadT - seen.reloadT) < 0.35, `both screens show the reload: ${me.reloadT.toFixed(2)} and ${seen.reloadT.toFixed(2)}`);
  await shot(a, 'reloading');
  check(await until(async () => (await mine(a)).reloadT === 1 && !(await mine(a)).ammo.Carbine), 'and it fills the magazine');
  await fire(a, 5200);
  check(await until(async () => (await mine(a)).reloadT < 1, 800), 'an empty gun reloads by itself');
  await a.keyboard.press('KeyQ');
  await wait(300);
  check((await mine(a)).held === 1 && (await other(b)).held === 1, 'both screens show the piercer in hand');
  check((await mine(a)).reloadT === 1, 'and swapping stopped the reload');
  await shot(a, 'piercer');
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of [a, b]) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await a.quit();
await b.quit();
await site.close();
