// Two browsers play through the real room server on this computer (server/):  node playtest/real.mjs
// With an address it only opens a room there and says how it went, for when friends cannot get in:  node playtest/real.mjs https://...
import { createRoom, open, ready, serve, state, wait } from './lib.mjs';
import { startServer } from './real-server.mjs';

const live = process.argv[2];
const [server, site] = live ? [{ close() {} }, { url: live, close() {} }] : await Promise.all([startServer(), serve()]);
const pages = await Promise.all(Array.from({ length: live ? 1 : 2 }, () => open({ width: 640, height: 360, real: true })));
const [a, b] = pages;
const start = Date.now();
const say = (...what) => console.log(((Date.now() - start) / 1000).toFixed(1).padStart(5), ...what);
try {
  a.on('websocket', (ws) => {
    if (!ws.url().includes('/room/')) return;
    say('asking', new URL(ws.url()).host);
    ws.on('close', () => say('connection closed'));
  });
  await a.goto(live ? site.url : `${site.url}?dev&kills=50&seconds=200`);
  await createRoom(a).catch(async () => {
    throw new Error(`the game says: ${await a.textContent('#busytitle')} · ${await a.textContent('#busytext')}`);
  });
  say('in', await a.textContent('#setuptitle'));
  if (b) {
    await b.goto(a.url());
    await ready(b);
    await a.selectOption('#bots', '3');
    await a.click('#go');
    await b.click('#go');
    await wait(5000);
    const [host, guest] = await Promise.all([state(a), state(b)]);
    say('host ', JSON.stringify(host.score));
    say('guest', JSON.stringify(guest.score));
    const names = (s) => Object.keys(s.score).sort().join();
    if (names(host) !== names(guest) || Object.keys(guest.score).length !== 5) throw new Error('they are not in the same fight');
    say('they reach each other', await b.evaluate(async () => Object.values((await import('/src/online.ts')).routes()).join()));
    await a.quit();
    await wait(1500);
    if (await b.isDisabled('#map')) throw new Error('nobody took over');
    say('the host left and the guest took over');
  }
} catch (e) {
  say('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of pages) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await Promise.all(pages.map((p) => p.quit()));
await site.close();
await server.close();
process.exit();
