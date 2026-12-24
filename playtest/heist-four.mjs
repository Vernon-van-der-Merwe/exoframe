/**
 * Spies and guards with friends, on up to four pages:  node playtest/heist-four.mjs [scene,scene ...] [folder]
 * Scenes: round (four people, a whole round, everything somebody can do), pair (two people and two bots, same side and split
 * up), come (joining, leaving and coming back in the middle of a round), host (the host leaves in a round and in a takedown),
 * sleep (the host's page stops without a word and wakes up again), slow and slowspy (a bad connection, and one person only
 * reached through the server, who is a guard or a spy), climb and slowclimb (a spy on a wall and a slow clock, as another
 * screen shows them, the second time with everything through the server on a bad connection), hidden (what a guard's screen gives away).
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
  await p.waitForFunction(() => exo.S.online && document.querySelector('#go').offsetParent && location.hash.endsWith('heist'), null, { timeout: 20000 });
  for (const [id, v] of Object.entries(set)) await p.selectOption(`#${id}`, v);
}
async function join(p, link) {
  await p.goto(link);
  await ready(p);
  check(await p.evaluate(() => !!window.heist), 'the link opens this mode, before the room screen is there');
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
/** Creeps along behind a guard who walks away, as this screen shows them, and then takes hold. `host` says how far apart it sees them. */
const grabFrom = async (p, on, host) => {
  await host.evaluate(() => {
    const { game } = heist;
    const apply = game.apply.bind(game);
    game.apply = (act) => {
      if (act.k === 'grab') window.apart = game.fighters[act.s].pos.distanceTo(game.fighters[act.on].pos);
      apply(act);
    };
  });
  const { at } = await look(p);
  await put(p, [at[on][0] + 1, at[on][1], at[on][2]], Math.PI / 2);
  const took = await p.evaluate((on) => new Promise((done) => {
    const { game } = heist;
    const start = performance.now();
    const step = () => {
      const t = performance.now() - start;
      const [f, g] = [game.fighters[heist.seat()], game.fighters[on]];
      f.pos.set(g.pos.x + 1, g.pos.y, g.pos.z);
      if (t > 500 && game.grab(heist.seat())) return done(true);
      t > 2500 ? done(false) : requestAnimationFrame(step);
    };
    step();
  }), on);
  check(took, 'a spy reaches a guard who walks away');
  await until(() => host.evaluate(() => window.apart !== undefined), 4000);
  console.log(`      the host sees them ${(await host.evaluate(() => window.apart))?.toFixed(1)} m apart`);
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
    await put(spy1.p, [-10, 0, -19], 0);
    await put(guard1.p, [-10, 0, -22.5 + 8], 0);
    await put(guard1.p, [-20, 0, -19], -Math.PI / 2);
    await wait(500);
    await face(guard1.p, [-10, 1.1, -19]);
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
    // The guard has to be there on the spy's screen first, as for a real player
    check(await until(() => spy2.p.evaluate(() => heist.game.victim(heist.seat()) >= 0), 4000), 'the spy sees a back in reach');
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
    await agree(ps, 'two vaults open for all', (s) => s.vaults[0] >= 1 && s.vaults[1] >= 1, 9000);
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

  /** Two people and two bots: on the same side, then split up. And the link of a room that is empty again. */
  async pair() {
    const { ps, link } = await gather(['Ann', 'Ben'], { heistteams: '1' });
    const [a, b] = ps;
    check(await playing(ps), 'two people and two bots play');
    let now = await looks(ps);
    check(now[0].side === now[1].side && now[0].names.filter((n) => n === 'bot').length === 2, 'friends on the same side', JSON.stringify(now.map((s) => [s.side, s.names])));
    await agreeOn(ps, 'the same seats on both screens', (s) => s.names);
    const bots = [2, 3];
    const from = now[1].at;
    await awake(a);
    check(await until(async () => {
      const at = (await look(b)).at;
      return bots.every((i) => Math.hypot(at[i][0] - from[i][0], at[i][2] - from[i][2]) > 2);
    }, 12000), 'both bots walk about on the other screen');
    await until(async () => {
      now = await looks(ps);
      return bots.every((i) => Math.hypot(now[0].at[i][0] - now[1].at[i][0], now[0].at[i][2] - now[1].at[i][2]) < 1.5);
    }, 3000);
    check(bots.every((i) => Math.hypot(now[0].at[i][0] - now[1].at[i][0], now[0].at[i][2] - now[1].at[i][2]) < 1.5), 'and are in the same places', JSON.stringify(now.map((s) => s.at)));
    await calm(a);

    // Other teams, picked while the round runs
    await a.evaluate(() => document.exitPointerLock());
    await a.click('[data-do=match]');
    check(/after this round/.test(await a.textContent('#bothint')), 'the host is told when other teams begin', await a.textContent('#bothint'));
    await a.selectOption('#heistteams', '');
    await wait(500);
    check((await looks(ps)).every((s) => s.n === 1 && s.names.slice(0, 2).join() === 'Ann,Ben'), 'nobody changes sides in the middle of a round');
    await a.evaluate(() => (heist.game.round.left = 0.3));
    await agree(ps, 'time is up: the guards win', (s) => s.phase === 'end' && s.why === 'time' && s.won === 1 - s.spies);
    await a.evaluate(() => (heist.game.round.left = Math.min(heist.game.round.left, 1)));
    await agree(ps, 'then a new match starts with friends on different sides', (s) => s.phase === 'ready' && s.wins.join() === '0,0' && s.names.slice(0, 2).filter((n) => n !== 'bot').length === 1 && s.names.slice(2).filter((n) => n !== 'bot').length === 1);
    now = await looks(ps);
    check(now[0].side !== now[1].side && now.every((s) => s.seat >= 0 && s.big.includes(s.side)), 'and both are told their side', JSON.stringify(now.map((s) => [s.side, s.big])));
    check(now.every((s) => Math.hypot(s.at[s.seat][0], s.at[s.seat][2]) > (s.side === 'spy' ? 25 : 0)), 'and stand where their side starts', JSON.stringify(now.map((s) => [s.side, s.at[s.seat]])));

    // Leaving goes back to the menu
    await b.evaluate(() => document.exitPointerLock());
    await b.waitForSelector('#leave', { state: 'visible' });
    await b.click('#leave');
    await b.click('#leave');
    await b.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 20000 });
    check(!(await b.evaluate(() => location.hash)) && !(await b.evaluate(() => !!window.heist)), 'leaving goes back to the main menu');
    check(await until(async () => (await look(a)).names.filter((n) => n === 'bot').length === 3), 'and a bot plays on');
    await a.goto('about:blank');
    await wait(1500);
    await join(b, link);
    check(await b.evaluate(() => !!window.heist && heist.game.host), 'the link of an empty room still opens this mode');
  },

  /** Somebody joins in the middle of a round, somebody leaves and comes back, a fifth one has to wait. */
  async come() {
    const { ps, link } = await gather(['Ann', 'Ben']);
    const [a, b] = ps;
    await playing(ps);
    await a.evaluate(() => {
      const { game } = heist;
      const r = game.round;
      r.vaults = [1, 0.4, 0];
      r.dark = [3, 5];
      r.seats[1].hp = 48;
      r.seats[1].gear.dart = 1;
      game.movers[1].f.pos.set(-22, 0, -8);
    });
    const c = await page();
    await join(c, link);
    await listen(c);
    await enter(c, 'Cas');
    check(await until(async () => (await look(c)).seat === 1), 'someone who comes in the middle of a round gets the seat of a bot');
    let now = await look(c);
    check(now.big.startsWith('You are a spyThe round is under way'), 'and is told their side, and that the round is under way', now.big);
    check(now.hp[1] === 48 && now.gear[1].dart === 1 && Math.hypot(now.at[1][0] + 22, now.at[1][2] + 8) < 1, 'as the bot stood', JSON.stringify([now.hp, now.gear[1], now.at[1]]));
    const three = [a, b, c];
    await agreeOn(three, 'with the same vaults, lamps and seats', (s) => [s.vaults.map((v) => +v.toFixed(2)), s.dark, s.names, s.n]);
    now = await looks(three);
    check(Math.max(...now.map((s) => s.left)) - Math.min(...now.map((s) => s.left)) < 0.6, 'and the same clock', now.map((s) => s.left).join(' '));

    // Ben goes and comes back
    await put(b, [4, 0, -9], 1);
    await wait(600);
    const old = (await look(b)).seat;
    await b.goto('about:blank');
    check(await until(async () => (await look(a)).names[old] === 'bot'), 'someone leaves: a bot has their seat');
    now = await look(a);
    check(Math.hypot(now.at[old][0] - 4, now.at[old][2] + 9) < 1, 'and goes on from where they stood', JSON.stringify(now.at[old]));
    const d = await page();
    await join(d, link);
    await join(b, link);
    await enter(b, 'Ben');
    check(await until(async () => (await look(b)).seat === old), 'back again, they have their old seat', JSON.stringify((await look(b)).names));
    await enter(d, 'Dee');
    await agree([a, b, c, d], 'four people have the four seats', (s) => s.names.slice().sort().join() === 'Ann,Ben,Cas,Dee');

    // A fifth one waits until somebody goes
    const e = await page();
    await join(e, link);
    await enter(e, 'Eve');
    check(await until(async () => /All four places are taken/.test((await look(e)).text)), 'a fifth one is told to wait', (await look(e)).text);
    await shot(e, 'fifth');
    await c.quit();
    check(await until(async () => (await look(e)).seat === 1), 'and gets a seat as soon as somebody leaves');
    check((await look(e)).big.startsWith('You are a spy'), 'and is told their side');
    await agreeOn([a, b, d, e], 'all four agree', (s) => [s.names, s.n, s.vaults.map((v) => +v.toFixed(2)), s.dark]);
  },

  /** The host leaves in the middle of a round, and the next one in the middle of a takedown. */
  async host() {
    const { ps } = await gather(['Ann', 'Ben', 'Cas', 'Dee']);
    const [a, b, c, d] = ps;
    await playing(ps);
    const who = await byName(ps);
    const g = [who.guard1.p, who.guard2.p];
    await put(g[0], [22, 0, 0], 0);
    await tap(g[0], 'KeyQ');
    await a.evaluate(() => {
      const r = heist.game.round;
      r.vaults = [1, 0.5, 0.1];
      r.dark = [3, 5, 8];
      r.wins = [2, 1];
      r.seats[1].hp = 48;
    });
    const rest = [b, c, d];
    await agree(ps, 'a round with an alarm, dark lamps and an open vault', (s) => s.traps.length === 1 && s.dark.length === 3 && s.vaults[0] === 1 && s.hp[1] === 48);
    await put(a, [-22, 0, -8], 0);
    await agree(ps, 'the host stands in the same place for all', (s) => Math.hypot(s.at[0][0] + 22, s.at[0][2] + 8) < 1);
    const before = await look(b);
    const t = Date.now();
    await a.quit();
    check(await until(async () => (await looks(rest)).filter((s) => s.host).length === 1), 'the host leaves, and someone else hosts');
    await agree(rest, 'with the same round, vaults, alarms, lamps and wins', (s) => s.n === before.n && s.phase === 'play' && s.traps.join() === before.traps.join() && s.dark.join() === before.dark.join() && s.vaults[0] === 1 && s.vaults[1] === 0.5 && s.hp[1] === 48 && s.wins.join() === '2,1');
    await agree(rest, 'the others keep their seats, a bot has the host\'s', (s) => s.names.join() === ['bot', ...before.names.slice(1)].join());
    await wait(500);
    let now = await looks(rest);
    const should = before.left - (Date.now() - t) / 1000;
    check(now.every((s) => Math.abs(s.left - should) < 1.2), 'and the clock runs on', `${now.map((s) => s.left)} not ${should}`);
    check(now.every((s) => Math.hypot(s.at[0][0] + 22, s.at[0][2] + 8) < 1.5), 'their bot stands where they stood', JSON.stringify(now.map((s) => s.at[0])));
    const next = rest[now.findIndex((s) => s.host)];
    await awake(next);
    check(await until(async () => {
      const at = (await look(rest.find((p) => p !== next))).at[0];
      return Math.hypot(at[0] + 22, at[2] + 8) > 2;
    }, 8000), 'and goes on playing');
    await calm(next);

    // A takedown while the host goes. One person is still a spy: the one who hosts now, and then a bot has to finish it, or another
    const now2 = await looks(rest);
    const spy = rest[now2.findIndex((s) => s.side === 'spy')];
    const guard = rest.find((p) => p !== next && p !== spy);
    const [gs, cs] = [(await look(guard)).seat, (await look(spy)).seat];
    for (const p of rest) if (p !== spy && p !== guard) await put(p, [0, 0, 5], 0);
    await put(guard, [22, 0, 0], 0);
    await put(spy, [22, 0, 1.1], 0);
    await wait(400);
    await tap(spy, 'KeyE');
    await until(async () => (await look(guard)).grab, 1000);
    const held = (await look(guard)).grab;
    await next.quit();
    check(held?.join() === `${cs},${gs}`, `the next host leaves in the middle of a takedown${next === spy ? ', which is their own' : ''}`, JSON.stringify(held));
    const two = rest.filter((p) => p !== next);
    await agree(two, 'which goes on to its end', (s) => s.down[gs], 6000);
    now = await looks(two);
    check(now.filter((s) => s.host).length === 1 && now.every((s) => s.n === before.n && s.phase === 'play' && s.dark.length === 3), 'in the same round, with one host', JSON.stringify(now));
    await agree(two, 'and the guard comes back', (s) => !s.down[gs], 25000);
  },

  /** The host's page stops, as on a phone that goes to sleep, and wakes up again. */
  async sleep() {
    const { ps } = await gather(['Ann', 'Ben', 'Cas']);
    const [a, b, c] = ps;
    await playing(ps);
    await a.evaluate(() => (heist.game.round.vaults = [0.5, 0, 0]));
    await agree(ps, 'a round is on', (s) => s.vaults[0] === 0.5);
    const names = (await look(b)).names;
    const wire = await a.context().newCDPSession(a);
    await wire.send('Debugger.enable');
    const stopped = new Promise((r) => wire.once('Debugger.paused', r));
    await wire.send('Debugger.pause');
    await stopped;
    const t = Date.now();
    const from = (await look(b)).left;
    check(await until(async () => (await looks([b, c])).filter((s) => s.host).length === 1, 8000), 'the host falls asleep, and someone else hosts');
    console.log(`      after ${Date.now() - t} ms`);
    await wait(3000);
    const now = await looks([b, c]);
    check(now.every((s) => Math.abs(s.left - (from - (Date.now() - t) / 1000)) < 4 && s.vaults[0] === 0.5 && s.phase === 'play'), 'the round goes on', JSON.stringify(now.map((s) => [s.left, from])));
    await wire.send('Debugger.resume');
    await wire.send('Debugger.disable');
    const woke = Date.now();
    check(await until(async () => (await looks(ps)).filter((s) => s.host).length === 1 && !(await look(a)).host), 'they wake up as an ordinary player, with one host');
    await agree(ps, 'everybody has the seat they had', (s) => s.names.join() === names.join());
    await put(a, [-22, 0, -8], 0);
    await agree(ps, 'and the one who slept is seen again', (s) => Math.hypot(s.at[0][0] + 22, s.at[0][2] + 8) < 1);
    // Until the new host is heard, their page goes on from where it stopped
    let clocks;
    const right = await until(async () => {
      clocks = (await looks(ps)).map((s) => s.left);
      return Math.max(...clocks) - Math.min(...clocks) < 0.6;
    }, 4000);
    check(right, `with the same clock, ${Date.now() - woke} ms after waking up`, clocks.join(' '));
    await wait(1500);
    clocks = (await looks(ps)).map((s) => s.left);
    check(Math.max(...clocks) - Math.min(...clocks) < 0.6, 'and it stays so', clocks.join(' '));
  },

  /** One of four can only be reached through the server, and every connection is slow and loses packets. */
  slowspy: () => scenes.slow('spy'),
  async slow(side = 'guard') {
    const net = { net: { delay: 105, jitter: 20, loss: 0.02 }, direct: { delay: 40, jitter: 20, loss: 0.02 } };
    Object.assign(service, net);
    const ps = [];
    for (let i = 0; i < 4; i++) ps.push(await page());
    const [a, b, c, far] = ps;
    await createHeist(a);
    const link = a.url();
    await all([b, c], (p) => join(p, link));
    const id = (p) => p.evaluate(() => exo.me.id);
    const close = await all([a, b, c], id);
    service.apart = (p, q) => !close.includes(p) || !close.includes(q);
    await join(far, link);
    await all(ps, calm);
    // Whoever is second sits on the other side, and the third one beside the first
    const order = side === 'spy' ? [[a, 'Ann'], [b, 'Ben'], [far, 'Far'], [c, 'Cas']] : [[a, 'Ann'], [far, 'Far'], [b, 'Ben'], [c, 'Cas']];
    for (const [p, n] of order) {
      await enter(p, n);
      await until(async () => (await look(a)).names.includes(n));
    }
    check((await look(a)).names.indexOf('Far') === (side === 'spy' ? 1 : 2), `the far one is a ${side}`);
    check(await playing(ps, 25000), 'four people play, one of them only through the server');
    check(await until(async () => (await far.evaluate(async () => Object.values((await import('/src/online.ts')).routes()).join())) === 'server,server,server'), 'nobody reaches them directly');
    const straight = (p) => p.evaluate(async () => Object.values((await import('/src/online.ts')).routes()).filter((r) => r === 'straight').length);
    check(await until(async () => (await all([a, b, c], straight)).every((n) => n === 2), 15000), 'and the other three reach each other', (await all([a, b, c], straight)).join());
    // The round has an end, and this is about what it costs
    await a.evaluate(() => (heist.game.round.left = 200));
    const who = await byName(ps);
    const farSeat = (await look(far)).seat;
    Object.assign(service, { messages: 0, bytes: 0, by: {} });
    const start = Date.now();
    // Everybody runs about and uses what they have
    const run = (async () => {
      for (const p of ps) await p.keyboard.down('KeyW');
      for (let i = 0; i < 16; i++) {
        for (const p of ps) await p.evaluate((turn) => (exo.me.yaw += turn), 0.7 + (i % 3) * 0.6);
        if (i % 2) await all([who.guard1.p, who.guard2.p], (p) => click(p));
        await wait(1000 - Math.min(900, 0));
      }
      for (const p of ps) await p.keyboard.up('KeyW');
    })();
    await run;
    const took = (Date.now() - start) / 1000;
    const rate = service.messages / took;
    const ids = await all(ps, id);
    console.log(`      through the server ${rate.toFixed(2)} messages in a second, ${(service.bytes / took / 1024).toFixed(1)} KB: ${ids.map((i) => service.by[i] ?? 0).join(', ')} from each, the far one last; still reaching each other: ${(await all([a, b, c], straight)).join()}`);
    check(rate * 3 * 3600 < 60000, `three hours of this take ${Math.round(rate * 3 * 3600)} messages, of 60000 a day`);
    await wait(2500);
    const now = await looks(ps);
    check(same(now.map((s) => [s.n, s.names, s.spies])) && now.every((s, i) => i === 0 || Math.abs(s.left - now[0].left) < 2), 'the same round and nearly the same clock', JSON.stringify(now.map((s) => [s.n, s.left])));
    await agree(ps, 'everybody ends up in the same places on every screen', (s) => s.at.every((at, i) => {
      const own = now.find((q) => q.seat === i).at[i];
      return Math.hypot(at[0] - own[0], at[1] - own[1], at[2] - own[2]) < 1;
    }), 3000);

    // The far one does something to somebody: takes down a guard, or shoots a spy
    await a.evaluate(() => {
      for (const s of heist.game.round.seats) Object.assign(s, { hp: 100, out: false, back: null });
    });
    if ((await look(far)).side === 'guard') {
      await put(who.spy1.p, [-10, 0, -19]);
      await put(far, [-20, 0, -19], -Math.PI / 2);
      await wait(2000);
      await face(far, [-10, 1.1, -19]);
      await click(far);
      await agree(ps, 'a shot by the far one counts for all', (s) => s.hp[who.spy1.seat] === 48, 5000);
      // On the move, so the guard is somewhere else on the spy's screen than on their own
      await put(far, [4, 0, 19.5], Math.PI / 2);
      await far.keyboard.down('KeyW');
      await wait(1500);
      await grabFrom(who.spy1.p, farSeat, a);
      await agree(ps, 'a takedown of the far one, who is walking, goes through', (s) => s.down[farSeat], 6000);
      await far.keyboard.up('KeyW');
    } else {
      const g = who.guard1;
      await put(g.p, [4, 0, 19.5], Math.PI / 2);
      await g.p.keyboard.down('KeyW');
      await wait(1500);
      await grabFrom(far, g.seat, a);
      await agree(ps, 'the far one takes down a walking guard', (s) => s.down[g.seat], 6000);
      await g.p.keyboard.up('KeyW');
      await put(who.guard2.p, [-20, 0, -19], -Math.PI / 2);
      await put(far, [-10, 0, -19]);
      await wait(2000);
      await face(who.guard2.p, [-10, 1.1, -19]);
      await click(who.guard2.p);
      await agree(ps, 'a shot at the far one counts for all', (s) => s.hp[farSeat] === 48, 5000);
    }
  },

  /** Up a wall, still on it, shot off it, and the clock while a vault opens: the same on both screens. */
  slowclimb: () => scenes.climb({ delay: 105, jitter: 20, loss: 0.02 }),
  async climb(net) {
    if (net) Object.assign(service, { net, direct: net, apart: () => true });
    const { ps } = await gather(['Ann', 'Ben']);
    await playing(ps, 25000);
    await ps[0].evaluate(() => (heist.game.round.left = 200));
    const slack = net ? 2500 : 700;
    const [spy, guard] = (await look(ps[0])).side === 'spy' ? ps : [ps[1], ps[0]];
    const [s, g] = [(await look(spy)).seat, (await look(guard)).seat];
    const E = -Math.PI / 2;
    await put(guard, [-23, 0, 3], E, { pitch: 0.4 });
    await put(spy, [-20.5, 0, 3], E);
    await wait(slack + 600);
    // Every frame of it on the guard's screen
    await guard.evaluate((s) => {
      window.path = [];
      const f = () => {
        const q = heist.game.fighters[s];
        path.push([performance.now(), q.how, ...q.pos.toArray()]);
        window.watching && requestAnimationFrame(f);
      };
      window.watching = true;
      f();
    }, s);
    const up = async (high) => {
      await spy.keyboard.down('ShiftLeft');
      await spy.keyboard.down('KeyW');
      const ok = await until(async () => { const l = await look(spy); return high ? l.how[s] === 'wall' && l.at[s][1] > high : l.how[s] === 'foot' && l.at[s][1] > 9; }, 5000);
      await spy.keyboard.up('KeyW');
      await spy.keyboard.up('ShiftLeft');
      return ok;
    };
    check(await up(), 'the spy runs up to the roof');
    await wait(slack + 300);
    const path = await guard.evaluate(() => ((window.watching = false), path));
    const on = path.filter((q) => q[1] === 'wall');
    let most = 0;
    let through = 0;
    path.forEach((q, i) => {
      if (i) most = Math.max(most, Math.hypot(q[2] - path[i - 1][2], q[3] - path[i - 1][3], q[4] - path[i - 1][4]) / Math.max(1, (q[0] - path[i - 1][0]) / 50));
      // Inside the building below its roof
      if (q[2] > -17.2 && q[3] < 8.5) through++;
    });
    check(on.length > 15 && Math.max(...on.map((q) => q[3])) > 5, 'the guard\'s screen shows them on the wall', JSON.stringify([on.length, path.at(-1)]));
    check(most < 0.9 && !through, 'on an even path, and never inside it', JSON.stringify([most, through]));
    await agree(ps, 'and up there at last', (l) => l.at[s][1] > 9 && l.how[s] === 'foot');

    await put(spy, [-20, 0, 3], E);
    await wait(300);
    await up(2.2);
    await wait(slack);
    const [a, b] = [(await look(spy)), (await look(guard))];
    check(a.how[s] === 'wall' && b.how[s] === 'wall' && Math.hypot(...[0, 1, 2].map((k) => a.at[s][k] - b.at[s][k])) < 0.25, 'still on the wall in the same place', JSON.stringify([a.at[s], b.at[s]]));
    await shot(guard, net ? 'slowclimb' : 'climb');
    await face(guard, [a.at[s][0], a.at[s][1] + 0.8, a.at[s][2]]);
    await click(guard);
    await agree(ps, 'a shot takes them off it, on both screens', (l) => l.hp[s] === 48 && l.how[s] === 'foot' && l.at[s][1] < 0.1, 5000);

    // The clock
    await put(guard, [20, 0, 20]);
    await ps[0].evaluate(() => (heist.game.round.vaults = [0.3, 0, 0]));
    await put(spy, VAULT_SPOTS[0]);
    await agree(ps, 'both read that the clock is slowed', (l) => /clock is slowed/.test(l.text), 5000);
    const before = (await looks(ps)).map((l) => l.left);
    const t = Date.now();
    await wait(3000);
    const after = (await looks(ps)).map((l) => l.left);
    const rates = after.map((l, i) => (before[i] - l) / ((Date.now() - t) / 1000));
    check(rates.every((r) => Math.abs(r - 0.5) < 0.2) && Math.abs(after[0] - after[1]) < 0.7, 'and it is, by as much', JSON.stringify([rates, after]));
    await ps[0].evaluate(() => (heist.game.round.left = 1));
    await agree(ps, 'extra time on both screens', (l) => l.phase === 'play' && l.left === 0 && /Extra time/.test(l.text), 6000);
    await shot(guard, net ? 'slowextra' : 'extra');
    await wait(1500);
    check((await looks(ps)).every((l) => l.phase === 'play'), 'which lasts as long as the spy is at it');
    await put(spy, [-14, 0, -12.6]);
    await agree(ps, 'and is over when they let go', (l) => l.phase === 'end' && l.why === 'time', 5000);
  },

  /** What a guard's screen shows and sounds out of a spy who plays on another page. */
  async hidden() {
    const { ps } = await gather(['Ann', 'Ben']);
    await playing(ps);
    const [spy, guard] = (await look(ps[0])).side === 'spy' ? ps : [ps[1], ps[0]];
    const [s, g] = [(await look(spy)).seat, (await look(guard)).seat];
    /** how solid the spy is drawn on the guard's screen, how lit both screens think they are, and what the rules allow */
    const drawn = () => guard.evaluate(async ([s, g]) => {
      const { plain } = await import('/src/heist/rules.ts');
      const { game, stage, camera } = heist;
      const f = game.fighters[s];
      const fig = stage.figure(s);
      const away = camera.position.distanceTo(f.pos.clone().setY(f.pos.y + 1));
      return { shown: +f.shown.toFixed(2), solid: fig.holder.visible ? +fig.shows.value.toFixed(2) : 0, may: +plain(f.shown, away).toFixed(2), away: +away.toFixed(1), pins: [...document.querySelectorAll('#heist .marks .pin')].map((n) => `${n.dataset.kind} ${n.textContent}`), how: f.how, eyes: g };
    }, [s, g]);
    const own = () => spy.evaluate((s) => +heist.game.fighters[s].shown.toFixed(2), s);
    await tap(guard, 'KeyC'); // torch off
    const seen = [];
    const spots = [['far off in the dark', [-22, 0, -8], [-20, 0, 8], true], ['under a lamp', [0, 0, 7], [0, 0, -7], false], ['close by in the dark', [-20, 0, 6.2], [-20, 0, 8], true], ['in a locker', [-3, 0, -8.75], [-3, 0, -4], true]];
    for (const [what, at, from, low] of spots) {
      await put(guard, from, Math.atan2(-(at[0] - from[0]), -(at[2] - from[2])));
      await put(spy, at, 0, { low, ...(what === 'in a locker' && { how: 'hide', on: 0 }) });
      await wait(900);
      const d = await drawn();
      const mine = await own();
      seen.push(d);
      check(Math.abs(d.shown - mine) < 0.08, `${what}: the guard's screen works out the same light on the spy`, `${d.shown} and ${mine}`);
      check(what === 'in a locker' ? !d.solid : d.solid <= d.may + 0.02, `${what}: drawn no plainer than the rules allow`, JSON.stringify(d));
      check(!d.pins.some((p) => /mate Ann|mate Ben|scan/.test(p)), `${what}: no mark on the spy`, d.pins.join(', '));
      await shot(guard, `hidden-${what.replaceAll(' ', '-')}`);
    }
    check(seen[0].solid === 0 && seen[1].solid > 0.9 && seen[2].solid > 0.3, 'nothing far off in the dark, plain under a lamp, a shape close by', JSON.stringify(seen.map((d) => d.solid)));

    // What the guard hears: only what heard() allows, and nothing of a prowl
    await guard.evaluate(async () => {
      const { heard } = await import('/src/heist/rules.ts');
      const { game, hud } = heist;
      const [noise, mark] = [game.onNoise, hud.heard.bind(hud)];
      window.ears = { marks: 0, wrong: 0, steps: 0 };
      hud.heard = (n, k, friend) => {
        ears.marks++;
        if (heard(game.fighters[heist.seat()].pos, n) <= 0.03) ears.wrong++;
        mark(n, k, friend);
      };
      game.onNoise = (n) => (n.by !== heist.seat() && n.kind === 'step' && ears.steps++, noise(n));
    });
    const walk = async (keys, low) => {
      await put(guard, [-23.5, 0, 8], 0);
      await put(spy, [-23.5, 0, -4], Math.PI, { low });
      await wait(400);
      await guard.evaluate(() => Object.assign(ears, { marks: 0, wrong: 0, steps: 0 }));
      for (const k of keys) await spy.keyboard.down(k);
      await wait(1200);
      for (const k of keys) await spy.keyboard.up(k);
      await wait(400);
      return guard.evaluate(() => ({ ...ears }));
    };
    const prowl = await walk(['KeyW'], true);
    check(!prowl.marks && !prowl.steps, 'a prowling spy makes no sound on the guard\'s screen', JSON.stringify(prowl));
    const sprint = await walk(['ShiftLeft', 'KeyW'], false);
    check(sprint.marks > 0 && !sprint.wrong, 'a running one does', JSON.stringify(sprint));

    // A dart shot out of the dark does not point back at the spy
    await put(spy, [-10, 0, -21], 0, { low: true });
    await put(guard, [-20, 0, 21], 0);
    await wait(500);
    const line = await guard.evaluate(async (s) => {
      const { fx } = await import('/src/scene.ts');
      const was = fx.shot;
      let from;
      fx.shot = (a) => (from = a.clone());
      heist.game.apply({ k: 'dart', s, a: [-10, 1, -21], b: [0, 3.4, -10], lamp: -1, trap: -1 });
      fx.shot = was;
      return from.distanceTo({ x: 0, y: 3.4, z: -10 });
    }, s);
    check(line < 1, 'a dart out of the dark does not show where it came from', line);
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
