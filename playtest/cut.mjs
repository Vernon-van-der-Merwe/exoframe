// Cuts people off during a match, from the server and from each other:  node playtest/cut.mjs [arena]
// With `arena` the host is cut off just before and just after picking another one.
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { connected, drop, dropAll, service } from './rooms.mjs';

service.direct = { delay: 5, jitter: 0, loss: 0 };
const site = await serve();
const pages = await Promise.all([0, 1, 2].map(() => open({ width: 480, height: 270 })));
const [a, b, c] = pages;
const check = (ok, what) => (console.log(ok ? 'ok    ' : 'FAILED', what), ok || (process.exitCode = 1));
const until = async (what, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await what()) return true;
  return false;
};
const id = (p) => p.evaluate(() => exo.me.id);
const routes = (p) => p.evaluate(async () => Object.values((await import('/src/online.ts')).routes()).join());
const people = (p) => p.evaluate(() => [...exo.remotes.values()].filter((r) => !r.bot).length);
const hosts = async (...of) => (await Promise.all(of.map((p) => p.evaluate(async () => (await import('/src/online.ts')).isHost())))).map(Number).join('');
/** Whether every screen follows someone to the other end of the arena. They stand there safely, so only the connection can spoil it. */
const seen = async (from, ...by) => {
  const who = await id(from);
  const spot = await from.evaluate(async () => {
    const { current } = await import('/src/world.ts');
    const far = (p) => Math.hypot(p[0] - exo.me.pos.x, p[2] - exo.me.pos.z);
    const spot = current.places.filter((p) => p[1] === 0).sort((p, q) => far(q) - far(p))[0];
    clearInterval(window.standing);
    window.standing = setInterval(() => {
      if (exo.me.dead) return;
      Object.assign(exo.me, { hp: 100, protT: 1 });
      exo.me.pos.set(...spot);
      exo.me.vel.set(0, 0, 0);
    }, 30);
    return spot;
  });
  // Longer than it takes to be back after dying a moment ago
  const there = await Promise.all(by.map((p) => until(() => p.evaluate(([who, x, z]) => Math.hypot((exo.remotes.get(who)?.pos.x ?? 1e9) - x, exo.remotes.get(who)?.pos.z - z) < 3, [who, spot[0], spot[2]]), 7000)));
  await from.evaluate(() => clearInterval(standing));
  return there.every(Boolean);
};
/** A message by each to the others: how often it comes. */
const word = async (from, ...to) => {
  const mark = Math.random();
  for (const p of to) await p.evaluate(async (mark) => {
    const { onCall } = await import('/src/online.ts');
    window.got = 0;
    onCall('mark', (m) => m === mark && got++);
  }, mark);
  await from.evaluate(async (mark) => (await import('/src/net.ts')).send('mark', mark), mark);
  await wait(4500);
  return (await Promise.all(to.map((p) => p.evaluate(() => got)))).join();
};
/** The host is cut off around the moment they pick an arena. In the end both screens have the same one, and one host. */
async function arenas() {
  await a.goto(`${site.url}?dev&kills=50&seconds=600`);
  await createRoom(a);
  await b.goto(a.url());
  await ready(b);
  for (const p of [a, b]) await p.click('#go');
  await until(async () => (await people(a)) === 1 && (await people(b)) === 1);
  const arena = (p) => p.evaluate(async () => `${(await import('/src/world.ts')).current.id} round ${exo.match().n}`);
  const pick = (p) => p.evaluate(async () => {
    const { current } = await import('/src/world.ts');
    const map = document.getElementById('map');
    map.value = [...map.options].map((o) => o.value).find((v) => v !== current.id);
    map.dispatchEvent(new Event('change'));
    return map.value;
  });
  for (const [what, long, before, all] of [
    ['just before a short cut', 1500, true, true],
    ['just after a short cut began', 1500, false, true],
    ['just before a long cut', 7000, true, true],
    ['just after a long cut began', 7000, false, true],
    ['while only the host loses the server', 7000, false, false],
  ]) {
    await until(async () => connected(await id(a)) && connected(await id(b)) && (await routes(a)) === 'straight' && (await routes(b)) === 'straight', 45000);
    await wait(1000);
    const [host, guest] = (await hosts(a, b)) === '10' ? [a, b] : [b, a];
    let picked = before && (await pick(host));
    service.mode = 'down';
    if (all) service.direct = 'none';
    drop(await id(host));
    if (all) drop(await id(guest));
    await wait(100);
    picked ||= await pick(host);
    await wait(long);
    if (!all) check((await hosts(host, guest)) === '01' && (await arena(host)) === (await arena(guest)), `the server names the other one, and the old host hears it from them: ${await arena(host)}, ${await arena(guest)}`);
    service.mode = 'up';
    service.direct = { delay: 5, jitter: 0, loss: 0 };
    await until(async () => (await people(a)) === 1 && (await people(b)) === 1, 20000);
    await until(async () => (await arena(a)) === (await arena(b)) && /^(10|01)$/.test(await hosts(a, b)), 15000);
    await wait(2500);
    const [x, y, who] = [await arena(a), await arena(b), await hosts(a, b)];
    check(x === y && /^(10|01)$/.test(who), `${picked} picked ${what}: ${x} and ${y}, hosts ${who}`);
  }
}

try {
  if (process.argv[2] === 'arena') {
    await arenas();
    throw 'done';
  }
  await a.goto(`${site.url}?dev&kills=50&seconds=600`);
  await createRoom(a);
  await b.goto(a.url());
  await ready(b);
  // Whoever comes now cannot reach the first one
  const [ann, ben] = [await id(a), await id(b)];
  service.apart = (p, q) => (p === ann && q !== ben) || (q === ann && p !== ben);
  await c.goto(a.url());
  await ready(c);
  await a.selectOption('#bots', '1');
  for (const p of pages) await p.click('#go');
  check(await until(async () => (await Promise.all(pages.map(people))).join() === '2,2,2'), 'three people in a match');
  check(await until(async () => (await Promise.all(pages.map(routes))).join(' ') === 'straight,friend straight,straight friend,straight'), 'two of them cannot reach each other, and the third passes things on');
  service.messages = 0;
  check((await seen(a, b, c)) && (await seen(c, a, b)), 'they see each other move');
  check((await word(a, b, c)) === '1,1' && (await word(c, a, b)) === '1,1', 'a message arrives once');
  check(service.messages < 40, `with hardly anything through the server: ${service.messages} messages`);
  service.apart = () => false;
  check(await until(async () => (await Promise.all(pages.map(routes))).every((r) => r === 'straight,straight'), 45000), 'all connected straight to each other');
  const round = await a.evaluate(() => exo.match().n);

  drop(await id(a));
  await wait(2500);
  check((await hosts(a, b, c)) === '100' && (await people(b)) === 2, 'the host loses the server for a moment, and nothing changes');
  dropAll();
  await wait(4000);
  check((await Promise.all(pages.map(people))).join() === '2,2,2' && /^(100|010|001)$/.test(await hosts(a, b, c)), 'the server starts anew: everyone stays, with one host');

  service.mode = 'down';
  dropAll();
  await wait(9000);
  const still = [(await Promise.all(pages.map(people))).join(), await seen(a, b, c), (await Promise.all(pages.map(routes))).join(' ')].join(' ');
  check(still === '2,2,2 true straight,straight straight,straight straight,straight', `the match goes on without a server: ${still}`);
  const left = pages.find((p) => p !== a && p !== b);
  await left.quit();
  check(await until(async () => (await people(a)) === 1 && (await people(b)) === 1, 12000), 'someone leaves meanwhile, and the others notice');
  check(/^(10|01)$/.test(await hosts(a, b)), 'with one host left');
  service.mode = 'up';
  await wait(11000);
  check(/^(10|01)$/.test(await hosts(a, b)) && (await people(a)) === 1, 'the server is back, and so are they');

  service.direct = 'none';
  check(await until(async () => (await routes(a)) === 'server' && (await routes(b)) === 'server'), 'the direct connection breaks');
  check(await seen(a, b), 'what they do goes through the server now');
  check((await word(a, b)) === '1', 'a message arrives once');
  service.direct = { delay: 5, jitter: 0, loss: 0 };
  check(await until(async () => (await routes(a)) === 'straight' && (await routes(b)) === 'straight', 45000), 'and the direct connection comes back');
  service.direct = { delay: 40, jitter: 20, loss: 0.1 };
  check((await word(a, b)) === '1' && (await seen(b, a)), 'even with one packet in ten lost');
  check((await a.evaluate(() => exo.match().n)) === round && (await b.evaluate(() => exo.match().n)) === round, 'all in one and the same round');
} catch (e) {
  if (e !== 'done') check(false, e.stack);
}
for (const p of pages) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await Promise.all(pages.map((p) => p.quit()));
await site.close();
