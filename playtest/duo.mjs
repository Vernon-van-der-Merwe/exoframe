// Two people and three bots through the real lobby; then the host leaves:  node playtest/duo.mjs
import { autoaim, open, ready, serve, state, wait } from './lib.mjs';

const site = await serve();
const [a, b] = await Promise.all([open(), open()]);
try {
  await a.goto(`${site.url}?dev&kills=50&seconds=200`);
  await a.waitForFunction(() => location.hash.includes('r='), null, { timeout: 30000 });
  await b.goto(a.url());
  await wait(2500);
  await Promise.all([ready(a), ready(b)]);
  await a.selectOption('#bots', '3');
  await a.click('#go');
  await b.click('#go');
  await wait(2500);
  await autoaim(b);
  await b.keyboard.down('KeyW');
  await b.mouse.down();
  await wait(14000);
  await b.mouse.up();
  const [host, guest] = await Promise.all([state(a), state(b)]);
  console.log('host ', JSON.stringify(host));
  console.log('guest', JSON.stringify(guest));
  await a.quit();
  await wait(4500);
  const after = await state(b);
  console.log('after the host left', JSON.stringify(after));
  if (after.round !== guest.round || after.phase !== 'play') throw new Error('the round did not survive the host leaving');
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of [a, b]) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await a.quit();
await b.quit();
await site.close();
