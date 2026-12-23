// What someone who has never played sees: the tips, the armour bar and the marks of a hit:  node playtest/firstgame.mjs [folder] [touch]
import { mkdirSync } from 'node:fs';
import { hand, open, outside, ready, serve, wait } from './lib.mjs';

const [folder, touch] = process.argv.slice(2);
if (folder) mkdirSync(folder, { recursive: true });
const site = await serve();
const p = await open(touch ? { width: 844, height: 390, touch: true } : {});
const fingers = touch && (await hand(p));
let n = 0;
const shot = async (name) => folder && (await p.screenshot({ path: `${folder}/${n++}-${name}.png` }));
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};
const until = async (what, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await what()) return true;
  return false;
};
const tip = () => p.evaluate(() => (document.querySelector('#tip.on') ? document.querySelector('#tip').textContent : ''));
/** Calls a suit with a tip up that only helps on foot: how many frames it stays. */
const goes = async () => {
  const [before, frames] = await p.evaluate(async () => {
    const on = () => document.querySelector('#tip.on')?.textContent ?? '';
    const before = on();
    Object.assign(exo.me, { suit: 'kestrel', suitT: 0 });
    let frames = 0;
    while (on() === before && frames < 200) await new Promise(requestAnimationFrame), frames++;
    Object.assign(exo.me, { suit: 'marine', suitT: 1 });
    return [before, frames];
  });
  check(before && frames <= 2, `"${before}" goes ${frames} frames after a suit is called`);
};
/** Puts one bot in a suit `far` metres in front, with its back turned or not, and the crosshair on it. It stands still from then on. */
const pose = (far, back, suit) =>
  p.evaluate(
    ([far, back, suit]) => {
      const { me, bots } = exo;
      const [b, ...others] = bots.list;
      window.hold = () => {
        for (const o of others) o.pos.set(-60, 0, -60), (o.protT = 9), (o.nextShot = 1e9);
        me.pos.set(42, 0, 6);
        Object.assign(me, { yaw: 0, pitch: -0.02, hp: Math.max(me.hp, 40), dead: false });
        b.pos.set(42, 0, 6 - far);
        b.vel.set(0, 0, 0);
        Object.assign(b, { yaw: back ? 0 : Math.PI, nextShot: 1e9, cd2: 9, cdE: 9, protT: 0, dead: false });
      };
      Object.assign(b, { suit, suitT: 1, armor: suit === 'marine' ? 0 : 400, hp: 100 });
      if (!window.holding) {
        window.holding = true;
        const each = () => (window.hold?.(), requestAnimationFrame(each));
        each();
      }
    },
    [far, back, suit],
  );
const fire = async (ms) => {
  await (fingers ? fingers.down('fire', 'fire') : p.mouse.down());
  await wait(ms);
  await (fingers ? fingers.up('fire') : p.mouse.up());
};
try {
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#bots', '3');
  await (touch ? p.tap('#go') : p.click('#go'));
  await wait(1200);
  await p.evaluate(() => (exo.me.charge = 0));
  check(await until(async () => (await tip()).includes('core')), 'first it says how to earn a suit');
  await shot('earn');
  await p.evaluate(() => (exo.me.charge = 100));
  check(await until(async () => !(await tip()).includes('core'), 400), 'and stops saying so once it is earned');
  await p.evaluate(() => (exo.me.charge = 0));
  await until(async () => !(await tip()));
  await wait(1600);

  await pose(9, false, 'marine');
  await p.evaluate(() => (exo.bots.list[0].hp = 100));
  await wait(300);
  await fire(200);
  await shot('person');

  await pose(9, false, 'bastion');
  await wait(400);
  await fire(500);
  check((await p.evaluate(() => document.querySelector('#hitmark').className)).includes('weak'), 'the carbine shows that it hardly scratches a suit');
  check((await tip()).includes('Piercer'), `and what to do instead: ${await tip()}`);
  check((await p.isVisible('#foearmor')) && (await p.evaluate(() => !!document.querySelector('#foe.on') && document.querySelector('#foename').textContent.includes('Bastion'))), 'the armour left on that suit is shown');
  await shot('carbine-on-suit');
  await goes();
  await (fingers ? fingers.tap('swap') : p.keyboard.press('KeyQ'));
  await wait(700);
  await until(async () => !(await tip()));
  await wait(1700);
  await fire(80);
  await wait(90);
  await shot('piercer-on-suit');
  check((await tip()).includes('back'), `then where it hurts most: ${await tip()}`);
  if (!touch) {
    await pose(9, true, 'bastion');
    await wait(2600);
    await fire(80);
    await wait(60);
    await shot('piercer-from-behind');
    await p.evaluate(() => (window.hold = undefined));
    await outside(p);
    await p.evaluate(() => Object.assign(exo.me, { charge: 100, protT: 60 }));
    await wait(2500);
    await shot('suit-ready');
    await p.keyboard.press('Digit1');
    check(await until(async () => (await tip()).includes('fly')), `in a suit: ${await tip()}`);
    await shot('suit');
    await p.keyboard.press('Space');
    await wait(150);
    await p.keyboard.press('Space');
    check(await until(async () => (await tip()).includes('drop'), 9000), `hanging in the air: ${await tip()}`);
    await shot('hover');
    await p.keyboard.press('KeyC');
    check(await until(async () => !(await tip()) && (await p.evaluate(() => exo.me.grounded))), 'and it goes once they have dropped');

    // What only helps on foot goes the moment a suit is called
    for (const name of ['earn', 'inside', 'outside']) {
      await p.evaluate(async (name) => {
        const { me, S } = exo;
        const { tip } = await import('/src/tips.ts');
        const { mechOutside } = await import('/src/nav.ts');
        const { current } = await import('/src/world.ts');
        const next = () => new Promise(requestAnimationFrame);
        const on = () => document.querySelector('#tip.on')?.textContent ?? '';
        me.protT = 60;
        me.suit = 'marine';
        const places = current.places.map((p) => me.pos.clone().set(...p));
        const at = places.find((p) => mechOutside(p) === (name !== 'outside'));
        const until = S.now + 30;
        // It comes up only once others are gone, so ask until it does
        do {
          me.pos.copy(at);
          Object.assign(me, { charge: name === 'outside' ? 100 : 50, held: 0, hp: 100 });
          await next();
          if (!on()) tip(name);
        } while (!on().match({ earn: /core/, inside: /Get inside/, outside: /Go outside/ }[name]) && S.now < until);
      }, name);
      await goes();
    }
  }
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
