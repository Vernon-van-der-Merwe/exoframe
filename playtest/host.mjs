// A phone hosts and falls asleep, a computer hosts and stops without a word, and someone leaves and comes back:  node playtest/host.mjs
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { service } from './rooms.mjs';

Object.assign(service, { net: { delay: 105, jitter: 20, loss: 0 }, direct: { delay: 40, jitter: 20, loss: 0.01 } });
const site = await serve();
/** Timers as in a tab that was hidden for five minutes: once a minute. */
const drowsy = () => {
  const { setInterval, setTimeout } = window;
  window.setInterval = (f, ms) => {
    let last = 0;
    return setInterval(() => (!window.slow || Date.now() - last > 60000) && ((last = Date.now()), f()), ms);
  };
  window.setTimeout = (f, ms) => setTimeout(f, window.slow ? 60000 : ms);
};
const small = { width: 480, height: 270 };
const pages = await Promise.all([open({ width: 844, height: 390, touch: true }), open(small), open(small)]);
const [phone, b, c] = pages;
for (const p of [b, c]) await p.addInitScript(drowsy);
const check = (ok, what) => (console.log(ok ? 'ok    ' : 'FAILED', what), ok || (process.exitCode = 1));
const until = async (what, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await what()) return true;
  return false;
};
const hosts = async (...of) => (await Promise.all(of.map((p) => p.evaluate(async () => (await import('/src/online.ts')).isHost())))).map(Number).join('');
const hide = (p, on = true) => p.evaluate((on) => {
  if (on) Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  else delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}, on);
/** Stops everything in a page, as a phone does in the background. Gives back what wakes it. */
const freeze = async (p) => {
  const wire = await p.context().newCDPSession(p);
  await wire.send('Debugger.enable');
  const stopped = new Promise((r) => wire.once('Debugger.paused', r));
  await wire.send('Debugger.pause');
  await stopped;
  return async () => (await wire.send('Debugger.resume'), await wire.send('Debugger.disable'));
};
/** Notes on a screen when a bot last moved and when the clock last ran, and the longest either stood still. */
const watch = (p) => p.evaluate(() => {
  clearInterval(window.watching);
  const state = (window.still = { bots: 0, clock: 0 });
  const last = { bots: ['', Date.now()], clock: ['', Date.now()] };
  window.watching = setInterval(() => {
    const now = { bots: [...exo.remotes.values()].filter((r) => r.bot).map((r) => r.packet()?.slice(0, 5)).join(), clock: String(Math.ceil(exo.match().left)) };
    for (const what of ['bots', 'clock']) {
      if (now[what] !== last[what][0]) last[what] = [now[what], Date.now()];
      state[what] = Math.max(state[what], Date.now() - last[what][1]);
    }
  }, 30);
});
const still = (p) => p.evaluate(() => still);
/** What a missing score can come from. */
const why = (p) => p.evaluate(() => JSON.stringify({ id: exo.me.id, round: exo.me.round, n: exo.match().n, left: exo.match().left, wins: exo.match().wins, note: localStorage['exoframe-score'] }));
const round = (p) => p.evaluate(() => exo.match().n);
const row = (p, name) => p.evaluate((name) => exo.standings().filter((s) => s.name === name).map((s) => `${s.k}/${s.d}`).join(), name);
/** Everybody lives, so that only the hosting changes something. */
const calm = (p) => p.evaluate(() => void setInterval(() => Object.assign(exo.me, { hp: 100, protT: 1 }), 50));
try {
  await phone.goto(`${site.url}?dev&kills=500&seconds=900`);
  await createRoom(phone);
  await phone.selectOption('#bots', '3');
  await b.goto(phone.url());
  await ready(b);
  await hide(phone);
  await wait(1500);
  check((await hosts(phone, b)) === '10', 'before the match, a host who opens another app stays the host');
  await hide(phone, false);
  await c.goto(phone.url());
  await ready(c);
  for (const [p, name] of [[phone, 'Ann'], [b, 'Ben'], [c, 'Cas']]) await p.fill('#name', name);
  for (const p of pages) await p.click('#go');
  check(await until(async () => (await Promise.all(pages.map((p) => p.evaluate(() => exo.match().phase === 'play' && exo.remotes.size === 5)))).every(Boolean), 20000), 'three people and three bots in a match');
  await Promise.all(pages.map(calm));
  await wait(2500);
  const n = await round(b);

  await Promise.all([b, c].map(watch));
  await wait(3000);
  const usual = await still(b);
  console.log(`      usually bots stand still for up to ${usual.bots} ms, the clock for ${usual.clock}`);
  await Promise.all([b, c].map(watch));
  await hide(phone);
  // It gets a moment to say so, as real ones do
  await wait(100);
  let wake = await freeze(phone);
  check(await until(async () => /^(10|01)$/.test(await hosts(b, c)), 5000), 'the phone that hosts falls asleep, and someone else hosts');
  await wait(5000);
  let gap = await still(b);
  check(gap.bots < 1000 && gap.clock < 2500, `the others hardly notice: bots stood still for ${gap.bots} ms at most, the clock for ${gap.clock}`);
  const next = (await hosts(b, c)) === '10' ? b : c;
  const other = next === b ? c : b;
  await wake();
  await hide(phone, false);
  await wait(1500);
  check((await hosts(phone, next, other)) === '010', 'the phone wakes as an ordinary player, with one host');
  check((await round(phone)) === n && (await round(b)) === n, 'in the same round');
  check(await until(() => next.evaluate(() => [...exo.remotes.values()].filter((r) => !r.bot && r.seen).length === 2)), 'and everyone sees everyone');

  // A computer's hidden page draws nothing but goes on
  await next.evaluate(() => (window.slow = true, window.draw = requestAnimationFrame, window.requestAnimationFrame = (f) => ((window.waiting = f), 0)));
  await hide(next);
  await Promise.all([other].map(watch));
  await wait(6000);
  gap = await still(other);
  check((await hosts(phone, next, other)) === '010' && gap.bots < 1000 && gap.clock < 2500, `a computer hosts on in a tab hidden for long: bots stood still for ${gap.bots} ms at most, the clock for ${gap.clock}`);
  await hide(next, false);
  await next.evaluate(() => ((window.slow = false), (window.requestAnimationFrame = draw), requestAnimationFrame(waiting)));
  await wait(1000);

  await watch(other);
  wake = await freeze(next);
  check(await until(async () => /^(10|01)$/.test(await hosts(phone, other)), 8000), 'a host who stops without a word is replaced');
  await wait(4000);
  gap = await still(other);
  check(gap.bots < 3000, `bots stood still for ${gap.bots} ms at most, the clock for ${gap.clock}`);
  const woke = Date.now();
  await wake();
  const seen = [];
  await until(async () => {
    const now = await hosts(phone, next, other);
    if (!seen.at(-1)?.startsWith(now)) seen.push(`${now} after ${Date.now() - woke} ms`);
    return Date.now() - woke > 4000;
  });
  check(/^(100|001)/.test(seen.at(-1)) && Number(/\d+(?= ms)/.exec(seen.at(-1))) < 1500, `back again, there is one host: ${seen.join(', ')}`);

  // Leaving and coming back by the code
  const stays = (await hosts(phone, other)) === '10' ? phone : other;
  const [name, goes] = next === b ? ['Ben', b] : ['Cas', c];
  const [killer, victim] = [await goes.evaluate(() => exo.me.id), stays];
  for (let i = 0; i < 2; i++) {
    // On a busy computer the game's three seconds take longer
    await until(() => victim.evaluate(() => !exo.me.dead), 25000);
    await victim.evaluate((by) => ((exo.me.protT = 0), exo.applyDamage({ foot: 999, suit: 999 }, by)), killer);
    await wait(700);
  }
  const before = await row(stays, name);
  check(before.startsWith('2/'), `${name} has a score: ${before}`);
  const link = phone.url();
  await goes.goto('about:blank');
  check(await until(async () => (await row(stays, name)) === ''), 'and leaves');
  await goes.goto(link);
  await ready(goes);
  await goes.click('#go');
  const again = () => until(async () => (await row(stays, name)) === before && (await row(goes, name)) === before);
  check((await again()) && (await goes.evaluate(() => exo.me.id)) === killer, `back by the link with it: ${await row(stays, name)} and ${await row(goes, name)}`);
  await goes.reload();
  await ready(goes);
  await goes.click('#go');
  await until(async () => (await row(stays, name)) === '', 3000);
  const kept = await again();
  check(kept, `and after reloading the page: ${await row(stays, name)} and ${await row(goes, name)}${kept ? '' : ` ${await why(goes)} ${await why(stays)}`}`);
  await stays.evaluate(async () => {
    const { S } = exo;
    S.match = { ...S.match, phase: 'warmup' };
  });
  await until(async () => (await round(goes)) === n + 1);
  await wait(500);
  check((await row(goes, name)) === '0/0', `the next round starts at nothing: ${await row(goes, name)}`);
} catch (e) {
  check(false, e.stack);
}
for (const p of pages) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await Promise.all(pages.map((p) => p.quit()));
await site.close();
process.exit();
