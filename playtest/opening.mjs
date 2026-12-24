// How long picking an arena holds the page still, on a computer and on a pretend phone six times slower:  node playtest/opening.mjs [map ...]
// Run it alone. The second time an arena is opened, what the graphics card needs is already prepared.
import { open, ready, serve, wait } from './lib.mjs';

const maps = process.argv.slice(2);
const site = await serve();
for (const [name, o, slower] of [['computer', {}, 1], ['phone', { touch: true, width: 844, height: 390 }, 6]]) {
  const p = await open(o);
  try {
    await p.goto(`${site.url}?dev&offline`);
    await ready(p);
    await wait(1500);
    await p.evaluate(() => {
      window.worst = 0;
      let last = performance.now();
      const step = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; requestAnimationFrame(step); };
      step();
    });
    const slow = await p.context().newCDPSession(p);
    await slow.send('Emulation.setCPUThrottlingRate', { rate: slower });
    for (const map of maps.length ? maps : ['kiln', 'highbloom', 'tower', 'kiln', 'highbloom', 'tower']) {
      await p.evaluate(() => (worst = 0));
      await p.selectOption('#map', map);
      await wait(slower > 1 ? 7000 : 2500);
      console.log(name.padEnd(9), map.padEnd(10), `${Math.round(await p.evaluate(() => worst))} ms`);
    }
  } finally {
    await p.quit();
  }
}
await site.close();
