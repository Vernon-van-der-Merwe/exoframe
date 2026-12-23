// Two people: each loses the server, then both lose everything for a moment, then one wins and leaves:  node playtest/stay.mjs
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { drop, dropAll, service } from './rooms.mjs';

service.direct = { delay: 5, jitter: 0, loss: 0 };
const site = await serve();
const small = { width: 640, height: 360 };
const [a, b] = await Promise.all([open(small), open(small)]);
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};
const until = async (what, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await what()) return true;
  return false;
};
const enter = async (p, name) => {
  await ready(p);
  await p.fill('#name', name);
  await p.click('#go');
};
const id = (p) => p.evaluate(() => exo.me.id);
const score = (p) => p.evaluate(() => `round ${exo.match().n}: ${exo.standings().map((s) => `${s.name} ${s.k}/${s.d}`).sort().join(', ')}`);
const phase = (p) => p.evaluate(() => exo.match().phase);
/** Kills `p` for whoever has this id, as soon as they are alive. */
const kill = async (p, by) => {
  await until(() => p.evaluate(() => !exo.me.dead), 9000);
  await p.evaluate((by) => {
    exo.me.protT = 0;
    exo.applyDamage({ foot: 999, suit: 999 }, by);
  }, by);
};
const same = async (want) => {
  const right = await until(async () => (await score(a)) === want && (await score(b)) === want);
  check(right, `both screens show ${want}${right ? '' : `, not ${await score(a)} and ${await score(b)}`}`);
};
try {
  await a.goto(`${site.url}?dev&kills=2&seconds=300`);
  await createRoom(a);
  await a.selectOption('#bots', '0');
  await b.goto(a.url());
  await enter(a, 'Ann');
  await enter(b, 'Ben');
  // On both pages: a busy computer can make Ben the host, whose page is then in the round first, and a death before it does not count
  const started = (p) => p.evaluate(() => exo.match().phase === 'play' && exo.me.round === exo.match().n);
  await until(async () => (await started(a)) && (await started(b)), 20000);
  const [ann, ben] = [await id(a), await id(b)];
  await kill(a, ben);
  await kill(b, ann);
  await same('round 1: Ann 1/1, Ben 1/1');
  for (const [p, who, back] of [[ben, 'the guest', a], [ann, 'the host', b]]) {
    drop(p);
    check(!(await until(() => back.evaluate(() => !exo.remotes.size), 5000)), `${who} loses the server and stays in the match`);
    await same('round 1: Ann 1/1, Ben 1/1');
  }
  const alone = (n) => until(async () => (await Promise.all([a, b].map((p) => p.evaluate(() => exo.remotes.size)))).every((size) => size === n), 20000);
  service.mode = 'down';
  service.direct = 'none';
  dropAll();
  check(await alone(0), 'both lose the server and each other');
  service.mode = 'up';
  service.direct = { delay: 5, jitter: 0, loss: 0 };
  check(await alone(1), 'and find each other again');
  await wait(1000);
  await same('round 1: Ann 1/1, Ben 1/1');
  // The winner is gone before the results are
  await kill(a, ben);
  check(await until(async () => (await phase(a)) === 'end'), 'Ben wins');
  await b.quit();
  await until(() => a.evaluate(() => !exo.remotes.size));
  await wait(700);
  check((await a.textContent('#results h2')) === 'Ben wins', `and the results still say so: ${await a.textContent('#results h2')}`);
  await a.evaluate(() => (exo.S.match = { ...exo.S.match, phase: 'warmup' }));
  await kill(a, ben);
  const [text, line] = await a.evaluate(() => [document.getElementById('deadby').textContent, document.querySelector('#feed div')?.textContent]);
  check(text.startsWith('Ben got you') && line === 'Ben ▸ Ann', `killed by a last shot of someone who left: "${text}", "${line}"`);
} catch (e) {
  check(false, e.message);
}
for (const p of [a, b]) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await a.quit();
await b.quit();
await site.close();
