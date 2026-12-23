// A page takes over the bots and then draws a frame of no length, as the first one after being hidden is:  node playtest/wake.mjs
import { open, serve, wait } from './lib.mjs';
const site = await serve();
const p = await open({ width: 480, height: 270 });
try {
  await p.goto(`${site.url}?dev&offline&kills=500&seconds=900`);
  await p.waitForFunction(() => window.exo);
  await p.selectOption('#bots', '5');
  await p.click('#go');
  await wait(4000);
  const spoilt = await p.evaluate(async () => {
    const { updateBots, bots } = await import('/src/session.ts');
    const good = () => bots.states().every((b) => b.s.every(Number.isFinite));
    let bad = 0;
    for (let n = 0; n < 40; n++) {
      const states = bots.states();
      for (let i = 0; i < 20; i++) updateBots(1 / 60);
      bots.seen.clear();
      updateBots(1 / 60);
      updateBots(0);
      for (let i = 0; i < 40; i++) updateBots(1 / 60);
      if (!good()) { bad++; bots.reset(); bots.adopt(states); }
    }
    return bad;
  });
  if (spoilt) process.exitCode = 1;
  console.log(spoilt ? 'FAILED' : 'ok    ', `a frame of no length spoilt a bot in ${spoilt} of 40 takeovers`);
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; }
await p.quit(); await site.close(); process.exit();
