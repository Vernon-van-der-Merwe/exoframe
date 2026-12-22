// A short match through the live room server, from pages on this computer. It uses a little of the day's allowance:  node playtest/live.mjs
import { ROOMS } from '../src/address.ts';
import { createRoom, open, ready, serve, wait } from './lib.mjs';

const site = await serve();
const small = { width: 480, height: 270, real: true };
const pages = await Promise.all([0, 1, 2].map(() => open(small)));
const [a, b, c] = pages;
const began = Date.now();
const check = (ok, what) => (console.log(((Date.now() - began) / 1000).toFixed(0).padStart(3), ok ? 'ok    ' : 'FAILED', what), ok || (process.exitCode = 1));
const until = async (what, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await what()) return true;
  return false;
};
for (const p of pages) await p.addInitScript((live) => {
  window.sent = 0;
  window.dials = 0;
  window.sockets = [];
  const Socket = WebSocket;
  window.WebSocket = class extends Socket {
    constructor(url, ...rest) {
      const room = String(url).includes(':8787/room/');
      if (room) url = url.replace(/^ws:.*?:8787/, live.replace(/^http/, 'ws'));
      // The first try breaks off without a reason, as it can when the server is being renewed
      if (room && !dials++) url = url.replace('/room/', '/nowhere/');
      super(url, ...rest);
      if (room) sockets.push(this);
    }
    send(text) {
      if (sockets.includes(this)) sent++;
      super.send(text);
    }
  };
  // Direct connections can be made to go quiet
  const { send } = RTCDataChannel.prototype;
  RTCDataChannel.prototype.send = function (data) {
    if (!window.quiet) send.call(this, data);
  };
}, ROOMS);
const all = (of, f) => Promise.all(of.map(f));
const routes = (p) => p.evaluate(async () => Object.values((await import('/src/online.ts')).routes()).join());
const people = (p) => p.evaluate(() => [...exo.remotes.values()].filter((r) => !r.bot).length);
const hosts = async (...of) => (await all(of, (p) => p.evaluate(async () => (await import('/src/online.ts')).isHost()))).map(Number).join('');
const sent = async (of = pages) => (await all(of, (p) => p.evaluate(() => sent))).reduce((x, y) => x + y, 0);
/** How long messages from one page take to another, both on this computer's clock. */
const delay = async (from, to) => {
  await to.evaluate(async () => {
    const { onCall } = await import('/src/online.ts');
    window.late = [];
    onCall('mark', (at) => late.push(Date.now() - at));
  });
  await from.evaluate(async () => {
    const { send } = await import('/src/net.ts');
    for (let i = 0; i < 40; i++) {
      send('mark', Date.now());
      await new Promise((r) => setTimeout(r, 130));
    }
  });
  await wait(1000);
  const late = (await to.evaluate(() => late)).sort((x, y) => x - y);
  return `${late[late.length >> 1]} ms typical, ${late.at(-1)} ms worst, ${late.length} of 40 arrived`;
};
/** Messages to the server in a second, over some seconds of play. */
const rate = async (seconds, of) => {
  const before = await sent(of);
  await wait(seconds * 1000);
  return ((await sent(of)) - before) / seconds;
};
try {
  await a.goto(`${site.url}?dev&kills=50&seconds=600`);
  await createRoom(a);
  check((await a.evaluate(() => dials)) === 2, `a room is open, though the first try broke off: ${await a.textContent('#setuptitle')}`);
  await b.goto(a.url());
  await ready(b);
  await a.selectOption('#bots', '2');
  for (const p of [a, b]) await p.click('#go');
  check(await until(async () => (await all([a, b], people)).join() === '1,1'), 'two people in a match');
  check(await until(async () => (await all([a, b], routes)).join() === 'straight,straight'), 'connected straight to each other');
  console.log(`    opening the room, joining and connecting took ${await sent([a, b])} messages`);
  await c.goto(a.url());
  await ready(c);
  await c.click('#go');
  check(await until(async () => (await all(pages, people)).join() === '2,2,2'), 'a third one joins during the round');
  check(await until(async () => (await all(pages, routes)).every((r) => r === 'straight,straight')), 'all connected straight to each other');
  console.log(`    straight: ${await delay(a, b)}`);
  console.log(`    ${(await rate(8)).toFixed(2)} messages in a second for three people`);

  await a.evaluate(() => sockets.at(-1).close());
  let stayed = true;
  await until(async () => ((stayed &&= (await people(b)) === 2 && (await people(c)) === 2), false), 5000);
  check(stayed && (await hosts(a, b, c)) === '100', 'the host is cut off from the server, and nothing changes');
  check(await a.evaluate(() => sockets.at(-1).readyState === 1), 'and they are back on the server');

  await all(pages, (p) => p.evaluate(() => void (window.quiet = true)));
  check(await until(async () => (await all(pages, routes)).every((r) => r === 'server,server')), 'no direct way is left, so everything goes through the server');
  console.log(`    through the server: ${await delay(a, b)}`);
  console.log(`    ${(await rate(8)).toFixed(1)} messages in a second for three people`);
  check((await all(pages, people)).join() === '2,2,2', 'everyone is still there');
  await all(pages, (p) => p.evaluate(() => void (window.quiet = false)));
  check(await until(async () => (await all(pages, routes)).every((r) => r === 'straight,straight'), 20000), 'the direct way is back');

  await c.click('body').catch(() => {});
  await c.goto('about:blank');
  check(await until(async () => (await all([a, b], people)).join() === '1,1'), 'someone leaves, and the others see it');
  await c.goto(a.url());
  await ready(c);
  check(true, 'and comes straight back in');
  const total = await sent([a, b, c]);
  await a.goto('about:blank');
  check(await until(async () => /^(10|01)$/.test(await hosts(b, c))), 'the host leaves, and someone takes over');
  console.log(`    about ${total} messages from the pages in all`);

  await a.goto(`${site.url}?dev#r=R!!`);
  await wait(3000);
  check((await a.textContent('#busytitle')) === 'That link is not complete', 'a link with half a code says so');
} catch (e) {
  check(false, e.stack);
}
for (const p of pages) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await all(pages, (p) => p.quit());
await site.close();
process.exit();
