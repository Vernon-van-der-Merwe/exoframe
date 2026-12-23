// Three people and bots fight, then the host leaves: every screen must count the same kills:  node playtest/crowd.mjs
import { autoaim, createRoom, open, ready, serve, wait } from './lib.mjs';

const site = await serve();
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};
const small = { width: 640, height: 360 };
const pages = await Promise.all([open(small), open(small), open(small)]);
const [a, b, c] = pages;
const names = ['Ann', 'Ben', 'Cas'];

/** Keeps every line of the kill feed. */
const listen = (p) =>
  p.evaluate(() => {
    window.lines = [];
    new MutationObserver((list) => {
      // In a kill, an icon stands between the two names
      for (const m of list) for (const n of m.addedNodes) lines.push(n.classList.contains('kill') ? [...n.querySelectorAll('span')].map((s) => s.textContent).join(' ▸ ') : n.textContent);
    }).observe(document.getElementById('feed'), { childList: true });
  });
const enter = async (p, name) => {
  await ready(p);
  await p.fill('#name', name);
  await listen(p);
  await p.click('#go');
};
/** The score as a page shows it, and as its kill feed adds up. */
const tally = (p) =>
  p.evaluate(() => {
    const kills = { ...before.k };
    const deaths = { ...before.d };
    for (const l of lines) {
      const own = / blew themselves up$/.exec(l);
      const [by, who] = own ? ['', l.slice(0, own.index)] : l.split(' ▸ ');
      if (!who || who.includes("'s ")) continue;
      if (by) kills[by] = (kills[by] ?? 0) + 1;
      deaths[who] = (deaths[who] ?? 0) + 1;
    }
    const row = (k, d) => `${k ?? 0}/${d ?? 0}`;
    return {
      score: Object.fromEntries(exo.standings().map((s) => [s.name, row(s.k, s.d)]).sort()),
      feed: Object.fromEntries(exo.standings().map((s) => [s.name, row(kills[s.name], deaths[s.name])]).sort()),
      unknown: lines.filter((l) => l.includes('Someone')),
    };
  });
/** Everyone is easy to kill, so that a short fight has many. */
const weak = (p) =>
  p.evaluate(() => {
    setInterval(() => {
      for (const f of [exo.me, ...exo.bots.list]) f.hp = Math.min(f.hp, 25);
    }, 100);
  });
/** Nobody can be hurt meanwhile, so that everything under way arrives before the counting. */
const peace = (p, on) =>
  p.evaluate((on) => {
    if (window.peace === undefined) {
      const { damage } = exo.bots;
      exo.bots.damage = (...hit) => peace || damage.apply(exo.bots, hit);
      const guard = () => (peace && (exo.me.protT = 1), requestAnimationFrame(guard));
      requestAnimationFrame(guard);
    }
    window.peace = on;
  }, on);
const fight = async (p) => {
  await autoaim(p);
  await weak(p);
  await p.keyboard.down('KeyW');
  await p.mouse.down();
};
const agree = async (who, when) => {
  await Promise.all(who.map((p) => p.mouse.up()));
  await Promise.all(who.map((p) => peace(p, true)));
  await wait(3000);
  const t = await Promise.all(who.map(tally));
  const text = t.map((x) => JSON.stringify(x.score));
  check(new Set(text).size === 1, `${when}: every screen has the same score ${[...new Set(text)].join(' ')}`);
  for (const x of t) if (JSON.stringify(x.score) !== JSON.stringify(x.feed)) check(false, `${when}: the feed adds up to ${JSON.stringify(x.feed)}, the score is ${JSON.stringify(x.score)}`);
  const unknown = t.flatMap((x) => x.unknown);
  check(!unknown.length, `${when}: everyone in the feed has a name ${[...new Set(unknown)].join(', ')}`);
};
try {
  await a.goto(`${site.url}?dev&kills=90&seconds=300`);
  await createRoom(a);
  await a.selectOption('#bots', '4');
  await a.selectOption('#level', '2');
  await Promise.all([b, c].map((p) => p.goto(a.url())));
  await Promise.all(pages.map((p, i) => enter(p, names[i])));
  await wait(2500);
  // Bots have been at it since the first one entered
  await Promise.all(pages.map((p) => peace(p, true)));
  await wait(3000);
  for (const p of pages)
    await p.evaluate(() => {
      lines.length = 0;
      window.before = { k: {}, d: {} };
      for (const s of exo.standings()) (before.k[s.name] = s.k), (before.d[s.name] = s.d);
    });
  await Promise.all(pages.map((p) => peace(p, false)));
  await Promise.all(pages.map(fight));
  await wait(14000);
  await a.quit();
  await wait(12000);
  await agree([b, c], 'after the host left');
} catch (e) {
  check(false, e.message);
}
for (const p of pages) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await Promise.all(pages.map((p) => p.quit()));
await site.close();
