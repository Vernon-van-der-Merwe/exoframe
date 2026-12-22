// Opens one real room and says how the room service answered:  node playtest/real.mjs [url]
// Without an address it uses this code on localhost, which the service has not limited so far. The live site and its test
// links share one small daily allowance with the people who play, so give their address only when it has to be known.
import { open, serve, wait } from './lib.mjs';

const site = process.argv[2] ? { url: process.argv[2], close() {} } : await serve();
const p = await open({ real: true });
const start = Date.now();
const say = (...what) => console.log(((Date.now() - start) / 1000).toFixed(1).padStart(5), ...what);
await p.exposeFunction('saySocket', say);
await p.addInitScript(() => {
  // Playwright does not tell why a socket closed
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args);
      if (!args[0].includes('joinplayroom')) return;
      saySocket('connecting');
      this.addEventListener('open', () => saySocket('open'));
      this.addEventListener('close', (e) => saySocket(`closed, code ${e.code} ${e.reason}`));
    }
  };
});
await p.goto(site.url);
await p.click('[data-do=friends]');
await p.click('[data-do=create]');
const seen = (what, then) => p.waitForSelector(what, { state: 'visible', timeout: 90000 }).then(() => then, () => 'no answer at all');
const result = await Promise.race([seen('#go', 'in a room'), seen('#retry', 'no room')]);
say(result);
if (result !== 'in a room') {
  say('the game says:', await p.textContent('#busytitle'), '·', await p.textContent('#busytext'));
  process.exitCode = 1;
}
await wait(300);
await p.quit();
await site.close();
