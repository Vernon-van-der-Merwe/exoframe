/**
 * Spies and guards with friends, on up to four pages:  node playtest/heist-four.mjs [scene,scene ...] [folder]
 * Scenes: round (four people, a whole round, everything somebody can do), pair (two people and two bots, same side and split
 * up), come (joining, leaving and coming back in the middle of a round), host (the host leaves in a round and in a takedown),
 * slow (a bad connection, and one person only reached through the server), hidden (what a guard's screen gives away).
 * Each takes about a minute, and they can run side by side.
 */
import { open, ready, serve, wait } from './lib.mjs';
import { service } from './rooms.mjs';

const [only = 'round', folder] = process.argv.slice(2);
const site = await serve();
const check = (ok, what, more = '') => (console.log(ok ? 'ok    ' : 'FAILED', what, ok ? '' : more), ok || (process.exitCode = 1), ok);
const until = async (what, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await what()) return true;
  return false;
};
const all = (pages, f) => Promise.all(pages.map(f));
const same = (list) => new Set(list.map((x) => JSON.stringify(x))).size === 1;
let pages = [];
const shot = (p, name) => folder && p.screenshot({ path: `${folder}/${name}.png` });

/** A small page. Bots stand still on it when it hosts, until `awake`. */
async function page() {
  const p = await open({ width: 480, height: 270 });
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text().slice(0, 300)));
  pages.push(p);
  return p;
}
const calm = (p) => p.evaluate(() => {
  const { bots } = heist;
  bots.walk ??= bots.step;
  bots.step = (i) => {
    const { want } = bots.brains[i];
    Object.assign(want, { ahead: 0, run: false, low: false, jump: false, use: false, slide: false });
    want.wish.set(0, 0, 0);
    return want;
  };
});
const awake = (p) => p.evaluate(() => (heist.bots.step = heist.bots.walk));

/** The way the owner goes: main menu, the mode, then the button for friends. The address is then the invite link. */
async function createHeist(p, set = {}) {
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
  await p.click('[data-do=heist]');
  await p.waitForSelector('#heistroom', { state: 'visible', timeout: 30000 });
  await p.click('#heistroom');
  await p.waitForFunction(() => exo.S.online && document.querySelector('#go').offsetParent, null, { timeout: 20000 });
  for (const [id, v] of Object.entries(set)) await p.selectOption(`#${id}`, v);
}
async function join(p, link) {
  await p.goto(link);
  await ready(p);
}
async function enter(p, name) {
  if (name) await p.fill('#name', name);
  await p.click('#go');
  await p.waitForFunction(() => exo.S.locked && exo.me.deployed, null, { timeout: 8000 });
}
/** Opens a room for these names and has all of them go in. */
async function gather(names, set) {
  const ps = [];
  for (const _ of names) ps.push(await page());
  await createHeist(ps[0], set);
  const link = ps[0].url();
  await all(ps.slice(1), (p) => join(p, link));
  await all(ps, calm);
  for (let i = 0; i < ps.length; i++) await enter(ps[i], names[i]);
  return { ps, link };
}
const playing = (ps, ms = 15000) => until(async () => (await all(ps, (p) => p.evaluate(() => heist.game.round.phase === 'play'))).every(Boolean), ms);

/** What a screen thinks is going on. */
const look = (p) => p.evaluate(() => {
  const { game } = heist;
  const r = game.round;
  return {
    n: r.n, phase: r.phase, left: r.left, spies: r.spies, wins: r.wins, corner: r.corner, won: r.won, why: r.why, by: r.by, seat: heist.seat(), side: heist.seat() < 0 ? '' : game.spy(heist.seat()) ? 'spy' : 'guard',
    names: r.seats.map((s) => (s.bot ? 'bot' : s.name)), hp: r.seats.map((s) => s.hp), out: r.seats.map((s) => s.out), down: r.seats.map((s) => s.back !== null), gear: r.seats.map((s) => s.gear),
    vaults: r.vaults, dark: [...game.light.out], traps: r.traps.map((t) => t.id), trips: r.trips.n, grab: r.grab && [r.grab.by, r.grab.on], host: game.host,
    at: game.fighters.map((f) => f.pos.toArray().map((v) => +v.toFixed(2))), how: game.fighters.map((f) => f.how), marks: game.marks.length, clouds: game.clouds.length, hold: game.hold,
    big: document.querySelector('#heist .big')?.textContent, text: document.querySelector('#heist')?.innerText.replace(/\s+/g, ' '),
  };
});
const looks = (ps) => all(ps, look);
/** Waits until all screens agree on something. */
const agree = async (ps, what, f, ms = 4000) => {
  let now;
  const ok = await until(async () => (now = (await looks(ps)).map(f)).every((x) => x === true), ms);
  return check(ok, what, JSON.stringify(now));
};
const agreeOn = async (ps, what, f, ms = 4000) => {
  let now;
  const ok = await until(async () => same((now = (await looks(ps)).map(f))), ms);
  return check(ok, what, JSON.stringify(now));
};
/** Puts the player of this page somewhere. */
const put = (p, at, yaw = 0, more = {}) => p.evaluate(({ at, yaw, more }) => {
  const m = heist.game.movers[heist.seat()];
  Object.assign(m, { over: undefined, rest: 0, daze: 0 });
  Object.assign(m.f, { how: 'foot', on: -1, low: false, yaw, look: yaw, ...more });
  m.f.pos.set(...at);
  m.f.vel.set(0, 0, 0);
  m.body.vel.set(0, 0, 0);
  Object.assign(exo.me, { yaw, pitch: more.pitch ?? 0 });
  heist.my.low = !!more.low;
}, { at, yaw, more });
/** Looks at a place, from the eyes of this page's camera. */
const face = async (p, at) => {
  for (let i = 0; i < 3; i++) {
    await p.evaluate(([x, y, z]) => {
      const c = heist.camera.position;
      exo.me.yaw = Math.atan2(-(x - c.x), -(z - c.z));
      exo.me.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z));
    }, at);
    await wait(120);
  }
};
const tap = async (p, key) => (await p.keyboard.press(key, { delay: 80 }), await wait(80));
const click = async (p, button = 'left') => (await p.mouse.down({ button }), await wait(80), await p.mouse.up({ button }), await wait(80));
/** Notes on this page what is heard and what is news from now on. */
const listen = (p) => p.evaluate(() => {
  const { game } = heist;
  window.log = { noise: [], news: [] };
  if (window.listening) return;
  window.listening = true;
  const [noise, news] = [game.onNoise, game.onNews];
  game.onNoise = (n) => (log.noise.push([n.kind, n.by, +n.loud.toFixed(1)]), noise(n));
  game.onNews = (k, n) => (log.news.push(`${k} ${n}`), news(k, n));
});
const heardOn = (p) => p.evaluate(() => log);
const byName = async (ps) => {
  const now = await looks(ps);
  const who = {};
  now.forEach((s, i) => (who[`${s.side}${who[`${s.side}1`] ? 2 : 1}`] = { p: ps[i], seat: s.seat }));
  return who;
};
const VAULT_SPOTS = [[-7.6, 0, -14.4], [10.5, 5, 15], [-2.4, 10, -14]];

// ---- scenes

const scenes = {
  async round() {
    const ps = [];
    for (let i = 0; i < 4; i++) ps.push(await page());
    const [a, b, c, d] = ps;
    await createHeist(a);
    const link = a.url();
    await all([b, c, d], (p) => join(p, link));
    await until(async () => (await a.locator('#roster li').count()) === 4);
    const said = await all(ps, (p) => p.evaluate(() => `${document.querySelector('#setuptitle, #setupTitle')?.textContent} | ${document.querySelector('#bothint').textContent} | ${document.querySelector('#go').textContent}`));
    check(said.every((s) => /Spies and guards/.test(s)), 'the room screen says what is played', said.join('\n'));
    check((await a.textContent('#roster')).includes('host'), 'and who hosts');
    await shot(b, 'room');
    for (const [p, name] of [[a, 'Ann'], [b, 'Ben']]) await enter(p, name);
    await wait(700);
    let now = await looks([a, b]);
    check(now.every((s) => s.hold && s.phase === 'ready' && /Waiting for the others: 2 of 4/.test(s.text)), 'the round waits for the other two', JSON.stringify(now.map((s) => [s.hold, s.text])));
    await enter(c, 'Cas');
    await enter(d, 'Dee');
    await all(ps, listen);
    await wait(500);
    now = await looks(ps);
    check(now.every((s) => s.big.startsWith(s.side === 'spy' ? 'You are a spy' : 'You are a guard')), 'everybody is told their side', JSON.stringify(now.map((s) => [s.side, s.big])));
    await shot(c, 'side');
    await agreeOn(ps, 'same seats, sides and round', (s) => [s.names, s.spies, s.n, s.corner]);
    check(new Set(now.map((s) => s.seat)).size === 4 && now.every((s) => s.seat >= 0 && s.names[s.seat] === ['Ann', 'Ben', 'Cas', 'Dee'][now.indexOf(s)]), 'everybody has a seat of their own', JSON.stringify(now.map((s) => [s.seat, s.names])));
    check(await playing(ps), 'the round starts for all four');
    now = await looks(ps);
    const clocks = now.map((s) => s.left);
    check(Math.max(...clocks) - Math.min(...clocks) < 0.6, 'the clocks agree', clocks.join(' '));
    const who = await byName(ps);
    const { spy1, spy2, guard1, guard2 } = who;

    // Where everybody is
    await put(spy1.p, [-22, 0, -8], Math.PI);
    await put(spy2.p, [22, 0, 8], 0);
    await put(guard1.p, [0, 0, 5], 0);
    await put(guard2.p, [4, 0, -9], 0);
    const near = (at, to, d = 0.4) => Math.hypot(at[0] - to[0], at[1] - to[1], at[2] - to[2]) < d;
    await agree(ps, 'everybody is where they are on every screen', (s) => near(s.at[spy1.seat], [-22, 0, -8]) && near(s.at[spy2.seat], [22, 0, 8]) && near(s.at[guard1.seat], [0, 0, 5]) && near(s.at[guard2.seat], [4, 0, -9]));
    await all(ps, listen);
    await spy1.p.keyboard.down('ShiftLeft');
    await spy1.p.keyboard.down('KeyW');
    await wait(1500);
    await spy1.p.keyboard.up('KeyW');
    await spy1.p.keyboard.up('ShiftLeft');
    await wait(500);
    const steps = (await all(ps, heardOn)).map((l) => l.noise.filter(([k, by]) => k === 'step' && by === spy1.seat).length);
    check(steps.every((n) => n >= 3 && Math.abs(n - steps[ps.indexOf(spy1.p)]) <= 2), 'every screen hears the same steps', steps.join(' '));
    await agreeOn(ps, 'and follows a runner to the same place', (s) => s.at[spy1.seat].map((v) => Math.round(v * 2)));
    // A fall is loud on every screen
    await all(ps, listen);
    await put(spy1.p, [-22, 7, -8], Math.PI);
    await wait(2000);
    const falls = (await all(ps, heardOn)).map((l) => l.noise.filter(([k, by]) => k === 'land' && by === spy1.seat).map(([, , loud]) => loud));
    check(falls.every((f) => f.length === 1 && Math.abs(f[0] - falls[0][0]) < 2.5), 'every screen hears a landing', JSON.stringify(falls));

    // A dart at a lamp
    await put(spy1.p, [0, 0, 10], 0);
    await wait(200);
    await spy1.p.mouse.down({ button: 'right' });
    await wait(400);
    await face(spy1.p, [0, 3.4, 7]);
    await click(spy1.p);
    await spy1.p.mouse.up({ button: 'right' });
    await agree(ps, 'a lamp is dark for all, and one dart is gone', (s) => s.dark.join() === '2' && s.gear[spy1.seat].dart === 2);

    // A shot
    await put(spy1.p, [-10, 0, -21], 0);
    await put(guard1.p, [-10, 0, -22.5 + 8], 0);
    await put(guard1.p, [-20, 0, -21], -Math.PI / 2);
    await wait(500);
    await face(guard1.p, [-10, 1.1, -21]);
    await click(guard1.p);
    await agree(ps, 'a shot costs the same health everywhere', (s) => s.hp[spy1.seat] === 48);

    // A scan sees who runs, a trap goes off
    await put(guard2.p, [22, 0, 0], 0);
    await tap(guard2.p, 'KeyQ');
    await agree(ps, 'an alarm is there for all', (s) => s.traps.length === 1);
    await put(guard2.p, [22, 0, -3], Math.PI);
    await wait(1400);
    await put(spy2.p, [22, 0, 6], 0);
    await spy2.p.keyboard.down('ShiftLeft');
    await spy2.p.keyboard.down('KeyW');
    await wait(1000);
    await spy2.p.keyboard.up('KeyW');
    await spy2.p.keyboard.up('ShiftLeft');
    await agree(ps, 'and goes off for all', (s) => s.trips === 1 && !s.traps.length);
    await until(async () => (await guard2.p.evaluate((s) => heist.game.kits[s].scan, guard2.seat)) <= 0, 9000);
    await spy2.p.evaluate(() => (heist.game.quiet[heist.seat()] = 0));
    await put(spy2.p, [22, 0, 6], 0);
    await all(ps, listen);
    await spy2.p.keyboard.down('KeyW');
    await tap(guard2.p, 'KeyE');
    await wait(700);
    await spy2.p.keyboard.up('KeyW');
    await agree([guard1.p, guard2.p], 'a scan shows a runner to both guards', (s) => s.marks >= 1 && /Movement/.test(s.text) , 1500);
    check((await all(ps, heardOn)).every((l) => l.noise.some(([k]) => k === 'scan')), 'and everybody can hear it');

    // A takedown
    await put(guard2.p, [22, 0, 0], 0);
    await put(spy2.p, [22, 0, 1.1], 0);
    await wait(500);
    await tap(spy2.p, 'KeyE');
    await agree(ps, 'a spy on a guard\'s back, on every screen', (s) => s.grab?.join() === `${spy2.seat},${guard2.seat}` && s.how[spy2.seat] === 'hold', 900);
    await agree(ps, 'and the guard is down for all', (s) => s.down[guard2.seat], 3000);
    await shot(guard2.p, 'down');

    // Vaults. The first one for real, the second with a head start
    await put(guard1.p, [20, 0, 20], 0);
    await all(ps, listen);
    await a.evaluate(() => (heist.game.round.vaults = [0.8, 0.9, 0]));
    await put(spy1.p, VAULT_SPOTS[0]);
    await put(spy2.p, VAULT_SPOTS[1]);
    await agree(ps, 'two vaults open for all', (s) => s.vaults[0] >= 1 && s.vaults[1] >= 1);
    const news = (await all(ps, heardOn)).map((l) => l.news.filter((k) => /opened|exits/.test(k)).sort().join());
    check(same(news) && /exits.*opened 0.*opened 1/.test(news[0]), 'and everybody is told', news.join(' | '));

    // Out
    await put(spy1.p, [0, 0, 22.5], 0);
    await agree(ps, 'the spies got away, on every screen', (s) => s.phase === 'end' && s.why === 'away' && s.won === s.spies && s.by === spy1.seat);
    await agreeOn(ps, 'the score is the same', (s) => s.wins);
    await shot(guard1.p, 'end');
    await agree(ps, 'the next round starts with the sides swapped', (s) => s.n === 2 && s.spies === 1 && s.phase === 'ready' && s.wins.join() === '1,0' && !s.dark.length && s.hp.every((h) => h === 100), 12000);
    now = await looks(ps);
    check(now.every((s) => s.big.startsWith(s.side === 'spy' ? 'You are a spy' : 'You are a guard')) && now.filter((s) => s.side === 'spy').length === 2, 'and everybody is told their new side', JSON.stringify(now.map((s) => [s.side, s.big])));
    check(await playing(ps), 'and goes on');
  },
};

for (const name of only.split(',')) {
  console.log(`---- ${name}`);
  pages = [];
  Object.assign(service, { net: { delay: 20, jitter: 0, loss: 0 }, direct: { delay: 20, jitter: 5, loss: 0 }, apart: () => false, mode: 'up' });
  try {
    if (!scenes[name]) throw new Error(`there is no scene ${name}`);
    await scenes[name]();
  } catch (e) {
    check(false, e.stack);
  }
  for (const p of pages) if (p.errors.length) check(false, 'PAGE ERRORS', [...new Set(p.errors)].join('\n'));
  await all(pages, (p) => p.quit());
}
await site.close();
process.exit();
