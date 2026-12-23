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
  if (!(await until(async () => (await a.evaluate(() => exo.match().phase)) === 'play', 25000))) throw new Error('the round never started');
  await wait(500);
  await outside(a);
  await outside(b);
  await b.evaluate(() => exo.me.pos.x += 4);
  // Away from B: which way a spawn faces is a matter of luck, and these rounds could kill
  await a.evaluate(() => Object.assign(exo.me, { yaw: Math.PI / 2, pitch: 0 }));

  // ---- magazines
  await fire(a, 700);
  const fired = await mine(a);
  check(fired.ammo.Carbine < 32, `shots use up rounds: ${fired.ammo.Carbine} left`);
  await shot(a, 'low-and-firing');
  await a.keyboard.press('KeyR');
  // B hears of it a moment later, so look until both show it
  let me, seen;
  const both = await until(async () => (([me, seen] = await Promise.all([mine(a), other(b)])), me.reloadT < 1 && seen.reloadT < 1), 1400);
  check(both, `both screens show the reload: ${me.reloadT.toFixed(2)} and ${seen.reloadT.toFixed(2)}`);
  await shot(a, 'reloading');
  check(await until(async () => (await mine(a)).reloadT === 1 && !(await mine(a)).ammo.Carbine), 'and it fills the magazine');
  // Until it is empty, however long that takes on a busy computer
  await a.mouse.down();
  check(await until(async () => (({ reloadT, ammo }) => reloadT < 1 && ammo.Carbine === 0)(await mine(a)), 15000), 'an empty gun reloads by itself');
  await a.mouse.up();
  await a.keyboard.press('KeyQ');
  check(await until(async () => (await mine(a)).held === 1 && (await other(b)).held === 1), 'both screens show the piercer in hand');
  check((await mine(a)).reloadT === 1, 'and swapping stopped the reload');
  await shot(a, 'piercer');

  // ---- a suit against someone on foot. B wears a Bastion and A stands behind it, then in front
  // The round can start late on a busy computer and put B indoors, where no suit fits
  await outside(b);
  await b.evaluate(() => (exo.me.pos.x += 4));
  await b.evaluate(() => (exo.me.charge = 100));
  await b.keyboard.press('Digit2');
  // On a busy computer the game runs slower than the clock: at 10 frames a second a suit takes three times as long
  check(await until(async () => (await mine(b)).suitT === 1 && (await other(a)).suit === 'bastion', 12000), `key 2 calls the Bastion, seen on both screens ${await b.evaluate(() => JSON.stringify({ suit: exo.me.suit, dead: exo.me.dead, charge: Math.round(exo.me.charge), at: exo.me.pos.toArray().map(Math.round), says: document.querySelector('#toast').textContent }))}`);
  await a.evaluate(() => (exo.me.charge = 0));
  const before = await mine(a);
  await wait(2000);
  const gained = (await mine(a)).charge - before.charge;
  check(gained > 8 && gained < 20, `charge comes faster while an enemy wears a suit: ${(gained / 2).toFixed(1)} a second`);
  /** Stands B in the open with full armour and A `side` metres behind it, with A's crosshair on it. */
  const place = async (side) => {
    await b.evaluate(() => (exo.me.pos.set(42, 0, 0), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { yaw: 0, pitch: 0, armor: 530, protT: 0, cdE: 9 })));
    await a.evaluate((side) => (exo.me.pos.set(42, 0, side), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { yaw: side > 0 ? 0 : Math.PI, pitch: 0, protT: 0, hp: 100 })), side);
    await until(async () => (await mine(a)).reloadT === 1 && (await mine(a)).ammo.Piercer === undefined, 5000);
    await wait(400);
  };
  /** One shot by A: what it took off B, on both screens. */
  const hit = async (name) => {
    await a.mouse.down();
    await wait(70);
    await a.mouse.up();
    await wait(60);
    await shot(a, name + '-shooter');
    await wait(140);
    await shot(b, name + '-wearer');
    await wait(200);
    const [real, seen] = [(await mine(b)).armor, (await other(a)).armor01 * 530];
    check(Math.abs(real - seen) < 5, `both screens show the same armour: ${Math.round(real)} and ${Math.round(seen)}`);
    return 530 - real;
  };
  await place(8);
  await shot(a, 'weak-spot');
  const behind = await hit('behind');
  await place(-8);
  const front = await hit('front');
  check(front === 100 && behind === 150, `the piercer does ${front} from in front and ${behind} from behind`);

  // ---- a hard landing: the ring on the ground is as wide as it hurts, for both and in the kill cam
  for (const p of [a, b])
    await p.evaluate(async () => {
      // Of the game and of the kill cam, which has effects of its own
      const { Fx } = await import('/src/fx.ts');
      const { slam } = Fx.prototype;
      window.rings = [];
      Fx.prototype.slam = function (at, r) {
        rings.push(r);
        slam.call(this, at, r);
      };
    });
  /** B comes down this fast from `high` up, with A `far` away. Returns the rings on both screens. */
  const land = async (high, fast, far, hp) => {
    await place(far);
    for (const p of [a, b]) await p.evaluate(() => (rings.length = 0));
    await a.evaluate((hp) => (exo.me.hp = hp), hp);
    await b.evaluate(([y, v]) => (exo.me.pos.set(42, y, 0), exo.me.vel.set(0, -v, 0), Object.assign(exo.me, { grounded: false, flying: false, cut: true })), [high, fast]);
    await until(async () => (await a.evaluate(() => rings.length)) && (await b.evaluate(() => rings.length)));
    await shot(a, `landing-${high}`);
    await shot(b, `landing-${high}-wearer`);
    await wait(200);
    return Promise.all([a, b].map((p) => p.evaluate(() => [rings[0], exo.me.fell])));
  };
  const reach = (fell) => 4 + 2.5 * Math.min(1, fell / 13 - 1);
  const soft = await land(1.5, 13.5, 5.6, 100);
  check(soft.every(([r]) => Math.abs(r - reach(soft[1][1])) < 0.02) && (await mine(a)).hp === 100, `landing at ${soft[1][1].toFixed(1)} m/s both screens show a ring of ${soft.map(([r]) => r?.toFixed(2)).join(' and ')} m, and 5.6 m away nothing happens`);
  const hard = await land(8, 25, 5.6, 5);
  check(hard.every(([r]) => Math.abs(r - reach(hard[1][1])) < 0.02) && hard[0][0] > 6, `at ${hard[1][1].toFixed(1)} m/s it is ${hard.map(([r]) => r?.toFixed(2)).join(' and ')} m`);
  check(await a.evaluate(() => exo.me.dead), 'and it reaches someone 5.6 m away');
  check(await until(() => a.evaluate(() => rings.filter((r) => r > 6).length > 1), 8000), `the kill cam shows that landing again, with the same ring: ${await a.evaluate(() => rings.map((r) => r.toFixed(2)).join(', '))} m`);
  await shot(a, 'landing-kill-cam');
  await until(() => a.evaluate(() => !exo.me.dead), 15000);
  await a.keyboard.press('KeyQ');
  await until(async () => (await mine(a)).held === 1);

  // ---- breaking it
  await place(8);
  await b.evaluate(() => (exo.me.armor = 30));
  await a.evaluate(() => (exo.me.charge = 0));
  await a.mouse.down();
  await wait(70);
  await a.mouse.up();
  check(await until(async () => (await mine(b)).suit === 'marine' && (await other(a)).suit === 'marine'), 'the suit breaks on both screens');
  check((await mine(b)).hp === 100, 'and whoever wore it is unhurt');
  check(await until(async () => (await mine(a)).charge >= 35, 1500), `breaking it gives a third of a suit: ${Math.round((await mine(a)).charge)}`);
  await shot(a, 'broken');

  // ---- a cloak: B vanishes in a Wraith, except to A in a Kestrel close by
  for (const p of [a, b]) await p.evaluate(() => Object.assign(exo.me, { charge: 100, protT: 60, hp: 100 }));
  await a.evaluate(() => exo.me.pos.set(42, 0, 9));
  await b.evaluate(() => exo.me.pos.set(42, 0, 0));
  await b.keyboard.press('Digit3');
  await until(async () => (await mine(b)).suitT === 1 && (await mine(b)).suit === 'wraith', 12000);
  /** Stands A so far from a freshly cloaked B, and says whether A's screen shows B. */
  const drawn = async (far) => {
    await b.evaluate(() => (exo.me.pos.set(42, 0, 0), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { yaw: 0.9, cloakT: 5 })));
    await a.evaluate((z) => (exo.me.pos.set(42, 0, z), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { yaw: 0, pitch: 0, protT: 60 })), far);
    await until(() => a.evaluate(() => [...exo.remotes.values()][0].cloaked), 2000);
    await wait(600);
    return a.evaluate(() => (({ cloaked, holder, avatar }) => cloaked && holder.visible && avatar.parent === holder)([...exo.remotes.values()][0]));
  };
  check(!(await drawn(9)), 'someone on foot is not shown a cloaked Wraith, only its shimmer');
  await a.keyboard.press('Digit1');
  await until(async () => (await mine(a)).suitT === 1 && (await mine(a)).suit === 'kestrel', 12000);
  check(await drawn(9), 'a Kestrel 9 m away does');
  await shot(a, 'spotted');
  check(!(await drawn(20)), 'and from 20 m it does not');
  await b.evaluate(() => (exo.me.cloakT = 0));
  check(await until(() => a.evaluate(() => (({ cloaked, spotted, holder }) => !cloaked && !spotted && holder.visible)([...exo.remotes.values()][0]))), 'without the cloak everyone sees it again');
  await shot(a, 'uncloaked');
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of [a, b]) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await a.quit();
await b.quit();
await site.close();
