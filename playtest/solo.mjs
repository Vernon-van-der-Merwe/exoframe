// Plays alone against bots, offline:  node playtest/solo.mjs [map] [folder for screenshots]
import { autoaim, fps, open, outside, ready, serve, state, wait } from './lib.mjs';

const [map = 'tower', shots] = process.argv.slice(2);
const site = await serve();
const p = await open();
let n = 0;
const shot = async (name) => shots && (await p.screenshot({ path: `${shots}/${String(n++).padStart(2, '0')}-${name}.png` }));
try {
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#map', map);
  await p.selectOption('#bots', '5');
  await shot('start');
  await p.click('#go');
  await wait(2500);
  console.log('deployed', JSON.stringify(await state(p)));
  await autoaim(p);
  await p.keyboard.down('KeyW');
  await p.mouse.down();
  console.log('fps', await fps(p));
  await shot('on-foot');
  const suits = (await p.isVisible('#cards')) ? await p.locator('#cards .card').count() : 0;
  for (let i = 1; i <= suits; i++) {
    await p.evaluate(() => Object.assign(exo.me, { charge: 100, hp: 100, protT: 0 }));
    for (let t = 0; t < 20 && (await state(p)).dead; t++) await wait(200);
    await outside(p);
    await p.evaluate(() => (exo.me.charge = 100));
    await p.keyboard.press(`Digit${i}`);
    await wait(600);
    await shot(`calling-${i}`);
    await wait(900);
    const { suit } = await state(p);
    await shot(`suit-${suit}`);
    await p.mouse.click(640, 360, { button: 'right' });
    await p.mouse.down();
    await p.keyboard.press('KeyE');
    await wait(900);
    await shot(`skills-${suit}`);
    console.log('suit', i, suit);
    await p.keyboard.down('KeyX');
    await wait(900);
    await p.keyboard.up('KeyX');
  }
  for (let i = 0; !suits && i < 6; i++) {
    await wait(2500);
    await shot('fight');
  }
  await wait(4000);
  console.log('later   ', JSON.stringify(await state(p)));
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
