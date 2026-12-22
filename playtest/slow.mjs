// A slow room service: what the host picks must hold, and names typed at the last moment must arrive:  node playtest/slow.mjs
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { service } from './rooms.mjs';

const site = await serve();
const small = { width: 640, height: 360 };
const [a, b] = await Promise.all([open(small), open(small)]);
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};
const picked = (p) => p.evaluate(() => document.getElementById('bots').value);
try {
  // The service has not yet said who the host is when the room screen opens
  service.hostLate = 1200;
  await a.goto(`${site.url}?dev&kills=50&seconds=300`);
  await createRoom(a);
  await a.selectOption('#bots', '0');
  await wait(3000);
  check((await picked(a)) === '0', `no bots, picked as soon as the screen opened: ${await picked(a)}`);
  await b.goto(a.url());
  await ready(b);

  // Messages take nearly as long to come back as the host waits before repeating the setup
  service.delay = 950;
  await wait(4500);
  const seen = [];
  for (const n of ['2', '1', '3']) {
    await a.selectOption('#bots', n);
    await a.focus('#go');
    await wait(5000 + Math.random() * 500);
    seen.push(`${n}: ${await picked(a)} ${await picked(b)}`);
  }
  check(seen.every((s) => new Set(s.match(/\d/g)).size === 1), `later picks hold, on the host's screen and the guest's: ${seen.join(', ')}`);
  service.delay = 400;
  await wait(1500);
  for (const [p, name] of [[a, 'Ann'], [b, 'Ben']]) {
    await p.fill('#name', name);
    await p.click('#go');
  }
  await wait(6000);
  const names = await Promise.all([a, b].map((p) => p.evaluate(() => exo.standings().filter((s) => !s.bot).map((s) => s.name).sort().join(' '))));
  check(names.every((n) => n === 'Ann Ben'), `names typed just before entering: ${names.join(' | ')}`);
} catch (e) {
  check(false, e.message);
}
for (const p of [a, b]) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await a.quit();
await b.quit();
await site.close();
