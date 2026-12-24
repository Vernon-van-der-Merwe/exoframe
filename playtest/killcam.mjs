// Kill cams: two people kill each other on foot, in a suit and with explosives, through to the winning kill, while a
// third browser plays alone and tries what can go wrong:  node playtest/killcam.mjs [screenshot folder] [duo|solo]
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRoom, escape, open, ready, serve, wait } from './lib.mjs';

// Always with pictures: taking them holds the page at the right moments, and the checks count on that
const [shots = `${tmpdir()}/exoframe-killcam`, only] = process.argv.slice(2);
if (shots) mkdirSync(shots, { recursive: true });
/** Where the open lane begins that they meet on: from here 12 m towards +z. */
const [X, Z] = process.env.ARENA === 'highbloom' ? [-58, 52] : [-38, 26];
const check = (ok, what) => {
  console.log(ok ? 'ok    ' : 'FAILED', what);
  if (!ok) process.exitCode = 1;
};

/**
 * Watches replays from inside the page, frame by frame, and times the game's frames. `stops` are moments, in seconds from
 * the hit, at which the page stands still until `go` is called, so that a picture can be taken of exactly that.
 */
const watcher = () => {
  const real = window.requestAnimationFrame.bind(window);
  let lost = 0;
  let since = 0;
  const w = (window.watch = { stops: [], held: undefined, seen: [], deaths: [], costs: [], go: () => void (w.held = undefined) });
  let was;
  let dead = false;
  const after = () => {
    if (!w.replay || !window.exo) return;
    const { show } = w.replay;
    if (exo.me.dead !== dead) {
      dead = exo.me.dead;
      if (dead) w.deaths.push({ died: exo.S.now });
      else if (w.deaths.length) w.deaths.at(-1).back = exo.S.now;
    }
    if (show && show !== was) {
      const { m, start, end, last } = show.clip;
      w.seen.push({ how: m.how, weapon: m.weapon, last, final: show.final, late: m.late, length: end - start, lead: m.t - start, began: exo.S.now, card: document.querySelector('#replaycard').innerText.replace(/\s+/g, ' '), at: [] });
    }
    if (!show && was) w.seen.at(-1).ended = exo.S.now;
    was = show;
    if (!show) return;
    const { camera } = w.scene.stage.on;
    const { m } = show.clip;
    const victim = show.actors.get(m.victim)?.look;
    const seen = w.seen.at(-1);
    const [half, tall] = w.suits.HITBOX[victim?.suit ?? 'marine'];
    const o = camera.getWorldPosition(exo.me.pos.clone());
    const d = camera.getWorldDirection(exo.me.pos.clone());
    if (victim) {
      const p = victim.pos;
      // How far from the body the middle of the picture passes
      let off = 9;
      for (let s = 0; s < 80; s += 0.05) {
        const q = o.clone().addScaledVector(d, s);
        off = Math.min(off, Math.hypot(Math.max(0, Math.abs(q.x - p.x) - half), Math.max(0, p.y - q.y, q.y - p.y - tall), Math.max(0, Math.abs(q.z - p.z) - half)));
      }
      seen.at.push({ t: +(show.at - m.t).toFixed(3), view: show.clip.viewAt(show.at), off: +off.toFixed(2), mark: !document.querySelector('#replaymark').hidden, cloaked: !!show.actors.get(m.killer)?.look.cloaked && show.actors.get(m.killer).holder.visible });
    }
    if (w.stops.length && show.at - m.t >= w.stops[0]) (w.held = w.stops.shift()), (since = performance.now());
  };
  window.requestAnimationFrame = (f) =>
    real(function tick(t) {
      if (w.held !== undefined) return real(tick);
      if (since) (lost += performance.now() - since), (since = 0);
      const from = performance.now();
      f(t - lost);
      if (f.name !== 'frame') return;
      w.costs.push([performance.now() - from, w.replay?.show ? 1 : 0]);
      if (w.costs.length > 20000) w.costs.length = 0;
      after();
    });
};
const load = (p) =>
  p.evaluate(async () => {
    const [replay, scene, suits, tape, state] = await Promise.all(['replay', 'scene', 'suits', 'tape', 'state'].map((n) => import(`/src/${n}.ts`)));
    Object.assign(watch, { replay, scene, suits, tape, settings: state.settings });
  });
const start = async () => {
  const p = await open();
  p.setDefaultTimeout(8000);
  // Loading the game is not what is tested, and takes long on a busy computer
  p.setDefaultNavigationTimeout(30000);
  await p.addInitScript(watcher);
  await p.addInitScript((at) => ([window.X, window.Z] = at), [X, Z]);
  return p;
};
// The handle it gives would keep a whole replay in memory
const until = (p, f, arg, timeout = 9000) => p.waitForFunction(f, arg, { polling: 30, timeout }).then((h) => h.dispose()).then(() => true);
/** Takes pictures of the next replay on this page at the given moments. */
const pictures = async (p, name, stops) => {
  if (!shots) return;
  await p.evaluate((s) => void (watch.stops = s), stops);
  for (const s of stops) {
    // A picture that never comes must not hold up the rest
    if (!(await until(p, () => watch.held !== undefined, undefined, 20000).catch(() => check(false, `no picture of ${name} at ${s}`)))) return;
    await p.screenshot({ path: `${shots}/${name}${s < 0 ? '' : '+'}${s}.png` });
    await p.evaluate(() => watch.go());
  }
};
const last = (p) => p.evaluate(() => ({ ...watch.seen.at(-1), ...watch.deaths.at(-1), n: watch.seen.length }));
const score = (p) => p.evaluate(() => exo.standings().map((s) => `${s.name === exo.me.name ? 'me' : 'other'} ${s.k}/${s.d}`).sort().join(', '));

async function duo(site) {
  const [a, b] = await Promise.all([start(), start()]);
  try {
    await a.goto(`${site.url}?dev&kills=6&seconds=300`);
    await createRoom(a);
    await b.goto(a.url());
    await ready(b);
    await a.selectOption('#bots', '0');
    await a.click('#go');
    await b.click('#go');
    await wait(2000);
    await Promise.all([load(a), load(b)]);
    await b.mouse.move(640, 360);
    // The killer keeps the crosshair on where they see the other one, by turning only. Firing stays real input
    await b.evaluate(() => {
      watch.aim = true;
      const turn = () => {
        const [r] = exo.remotes.values();
        const { me } = exo;
        if (r && !r.dead && watch.aim && !me.dead) {
          const p = r.pos.clone();
          p.y += 1;
          Object.assign(me, watch.tape.aimAt(me, 1.62, p));
        }
        requestAnimationFrame(turn);
      };
      turn();
    });
    /** Both in the open, `gap` metres apart, with nothing between them. */
    const place = async (gap, hp = 100) => {
      await until(a, () => !exo.me.dead);
      await b.evaluate((gap) => (exo.me.pos.set(X, 0, Z + gap), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { protT: 0, cd2: 0, cdE: 0, hp: 63, hurtAt: exo.S.now })), gap);
      await a.evaluate((hp) => (exo.me.pos.set(X, 0, Z), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { hp, hurtAt: exo.S.now, protT: 0, yaw: Math.PI })), hp);
      // Long enough for the last few seconds to be worth seeing
      await wait(1300);
    };
    const died = (n) => until(a, (n) => watch.deaths.length >= n, n, 12000);
    let deaths = 0;
    const shoot = async (gap) => {
      await place(gap);
      await b.mouse.down();
      let gone = false;
      const end = died(++deaths).catch(() => {}).then(() => (gone = true));
      for (let i = 0; !gone; i++) {
        const key = i % 2 ? 'KeyA' : 'KeyD';
        await a.keyboard.down(key);
        await wait(i ? 500 : 250);
        await a.keyboard.up(key);
      }
      await b.mouse.up();
      await end;
      if ((await a.evaluate(() => watch.deaths.length)) < deaths) throw new Error('nobody was hit');
    };
    const verify = async (what, { how, weapon, view = 'killer', wait: most = 3.4 }) => {
      await until(a, () => !watch.replay.show && !exo.me.dead, undefined, 12000);
      await wait(400);
      const r = await last(a);
      const hit = r.at.filter((f) => f.t < 0).at(-1);
      const gone = r.back - r.died;
      console.log(`       ${what}: "${r.card}", ${r.length.toFixed(2)} s, victim shown ${(r.late * 1000).toFixed(0)} ms late, back after ${gone.toFixed(2)} s`);
      check(r.how === how && r.weapon === weapon && r.n === deaths, `${what}: the replay shows a ${r.how} with the ${r.weapon}`);
      if (view === 'killer') check(hit.view === 'killer' && hit.off < 0.05, `${what}: the crosshair is on the victim at the hit (${hit.off} m off)`);
      else check(hit.view === view && hit.mark, `${what}: seen ${hit.view} at the hit, with the victim in the picture`);
      check(gone >= 2.9 && gone <= most, `${what}: back in play after ${gone.toFixed(2)} s`);
      const [mine, theirs] = [await score(a), await score(b)];
      check(mine === `me 0/${deaths}, other ${deaths}/0` && theirs === `me ${deaths}/0, other 0/${deaths}`, `${what}: both screens have the score right (${mine})`);
      const there = await until(b, () => ![...exo.remotes.values()][0].dead, undefined, 2000).catch(() => false);
      check((await a.evaluate(() => exo.me.hp)) === 100 && there, `${what}: full health, and alive on the other screen`);
    };

    let pics = pictures(a, 'foot', [-1.2, -0.03, 0.35]);
    await shoot(12);
    await pics;
    await verify('on foot', { how: 'shot', weapon: 'Carbine', wait: 4.2 });

    await shoot(12);
    await until(a, () => watch.replay.show);
    await wait(500);
    await a.keyboard.press('Space');
    await wait(60);
    check(await a.evaluate(() => !watch.replay.show && exo.me.dead && !document.body.classList.contains('replay')), 'the jump key skips it');
    await until(a, () => !exo.me.dead);
    const skipped = await last(a);
    check(Math.abs(skipped.back - skipped.died - 3) < 0.1, `and the wait is then as it always was: ${(skipped.back - skipped.died).toFixed(2)} s`);

    await b.evaluate(() => (exo.me.charge = 100));
    await place(12);
    await b.keyboard.press('Digit2');
    await wait(1700);
    pics = pictures(a, 'suit', [-1, -0.03, 0.3]);
    await shoot(12);
    await pics;
    await verify('in a suit', { how: 'shot', weapon: 'Autocannon', wait: 4.2 });
    await b.keyboard.down('KeyX');
    await until(b, () => exo.me.suit === 'marine');
    await b.keyboard.up('KeyX');

    // Unseen in the fight, and shown as a faint shape in the replay
    await b.evaluate(() => (exo.me.charge = 100));
    await b.keyboard.press('Digit3');
    await until(b, () => exo.me.suitT >= 1);
    await b.evaluate(() => (exo.me.cdE = 0));
    await b.keyboard.press('KeyE');
    pics = pictures(a, 'cloaked', [-1.2]);
    await shoot(9);
    await pics;
    await verify('cloaked', { how: 'shot', weapon: 'Scattergun', wait: 4.2 });
    check((await last(a)).at.some((f) => f.cloaked), 'cloaked: the killer can be seen in the replay');
    await b.keyboard.down('KeyX');
    await until(b, () => exo.me.suit === 'marine');
    await b.keyboard.up('KeyX');

    // Throws at the feet of someone standing still, then looks away
    await place(9, 12);
    pics = pictures(a, 'grenade', [-0.6, -0.1, 0.3]);
    await b.keyboard.press('KeyE');
    await b.evaluate(() => ((watch.aim = false), setTimeout(() => (exo.me.yaw += 2.4), 200)));
    await died(++deaths);
    await pics;
    await b.evaluate(() => (watch.aim = true));
    await verify('with a grenade', { how: 'blast', weapon: 'Frag grenade', view: 'chase', wait: 4.4 });

    // The sixth kill wins the round, and everyone sees it
    pics = Promise.all([pictures(a, 'winning-victim', [-1, 0.05]), pictures(b, 'winning-winner', [-0.02])]);
    await shoot(12);
    await Promise.all([a, b].map((p) => until(p, () => watch.replay.show?.final)));
    check(await a.evaluate(() => getComputedStyle(document.querySelector('#results')).display === 'none'), 'the results wait for the winning kill');
    await pics;
    await b.keyboard.press('KeyR');
    await wait(100);
    check(await b.evaluate(() => !!watch.replay.show && exo.me.ready === exo.match().n), 'the rematch key works during it, and it plays on');
    if (shots) await b.screenshot({ path: `${shots}/winning-ready.png` });
    await a.keyboard.press('Space');
    await wait(100);
    check(await a.evaluate(() => !watch.replay.show && getComputedStyle(document.querySelector('#results')).display !== 'none'), 'skipping it shows the results, whatever the other one does');
    if (shots) await a.screenshot({ path: `${shots}/results.png` });
    await until(b, () => !watch.replay.show);
    const win = await last(b);
    const hit = win.at.filter((f) => f.t < 0).at(-1);
    const slow = win.at.filter((f) => f.t > 0 && f.t < 0.2).length;
    check(win.final && hit.off < 0.05, `the winner sees it too, on target (${hit.off} m off): "${win.card}"`);
    check(slow > 25, `in slow motion at the hit: ${slow} frames for 0.2 s; ${(win.ended - win.began).toFixed(1)} s in all`);
    await a.keyboard.press('KeyR');
    await Promise.all([a, b].map((p) => until(p, () => exo.match().n === 2 && exo.match().phase === 'play')));
    await wait(500);
    check(await a.evaluate(() => !exo.me.dead && !document.body.classList.contains('replay')), 'the next round starts with everyone in play');

    // The killer leaves while they are being watched
    deaths = await a.evaluate(() => watch.deaths.length);
    await shoot(12);
    await until(a, () => watch.replay.show);
    await b.quit();
    await wait(1200);
    check(await a.evaluate(() => !!watch.replay.show), 'the killer leaving does not end it');
    await until(a, () => !exo.me.dead && !watch.replay.show);
    check(true, 'and the player is back afterwards');
  } catch (e) {
    check(false, `two players: ${e.message}`);
    for (const [n, p] of [['a', a], ['b', b]]) {
      console.log(n, await p.evaluate(() => JSON.stringify({ me: [exo.me.pos, exo.me.dead, exo.me.hp, exo.me.reloadT, exo.S.locked], others: [...exo.remotes.values()].map((r) => [r.pos, r.dead, r.seen]), held: watch.held })).catch(() => 'closed'));
      if (shots) await p.screenshot({ path: `${shots}/failed-${n}.png` }).catch(() => {});
    }
  }
  for (const p of [a, b]) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
  await a.quit();
  await b.quit();
}

async function solo(site) {
  const p = await start();
  try {
    await p.goto(`${site.url}?dev&offline&kills=90`);
    await ready(p);
    await p.selectOption('#bots', '5');
    await p.click('#go');
    await wait(1500);
    await load(p);
    await wait(2500);
    const kill = (by) =>
      p.evaluate((by) => {
        exo.me.protT = 0;
        exo.applyDamage({ foot: 999, suit: 999 }, by === 'me' ? exo.me.id : [...exo.remotes.keys()][0]);
      }, by);
    const alive = () => until(p, () => !exo.me.dead);
    const showing = () => until(p, () => watch.replay.show);
    const back = async () => (await p.evaluate(() => (exo.me.respawnAt = 0)), alive());

    // Going down, before the replay
    const height = () => p.evaluate(() => +(watch.scene.camera.position.y - exo.me.pos.y).toFixed(2));
    const down = [];
    for (const motion of [1, 0]) {
      await p.evaluate((m) => (watch.settings.motion = m), motion);
      await kill();
      await until(p, () => exo.me.dead && exo.S.now - watch.deaths.at(-1)?.died > 0.57);
      down.push(await height());
      await alive();
      await wait(200);
    }
    await p.evaluate(() => (watch.settings.motion = 1));
    check(down[0] < 0.6 && down[1] > 1.3 && (await height()) > 1.3, `the view falls to ${down[0]} m, or stays at ${down[1]} m without camera motion, and is back up afterwards`);

    // Blowing yourself up, for real
    await p.evaluate(() => void exo.me.pos.set(...(X !== -38 ? [X, 0, Z] : [34, 0, -10])));
    await wait(1000);
    await p.evaluate(() => void (Object.assign(exo.me, { hp: 5, protT: 0, pitch: -1.4, cdE: 0 })));
    const pics = pictures(p, 'own', [-0.5, 0.25]);
    await p.keyboard.press('KeyE');
    await until(p, () => exo.me.dead);
    await pics;
    await alive();
    const own = await last(p);
    if (own.card.includes('on you')) check(own.how === 'blast' && own.last === 'outside', `your own grenade is seen from ${own.last}: "${own.card}"`);
    else console.log('       a bot was quicker than the grenade');

    await kill();
    await showing();
    await escape(p);
    await wait(300);
    const at = await p.evaluate(() => watch.replay.show?.at);
    await wait(1100);
    check(at !== undefined && (await p.evaluate(() => watch.replay.show?.at)) === at, 'pausing holds the replay');
    if (shots) await p.screenshot({ path: `${shots}/paused.png` });
    await p.click('[data-do=resume]');
    await until(p, (at) => !watch.replay.show || watch.replay.show.at > at, at);
    await alive();
    check(true, 'and it carries on to the respawn');

    await kill();
    await showing();
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check(await p.evaluate(() => !watch.replay.show), 'a hidden page ends it');
    await p.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await wait(1300);
    if (await p.evaluate(() => exo.S.paused)) await p.click('[data-do=resume]');
    await alive();

    await p.evaluate(() => (watch.settings.replays = false));
    const { n } = await last(p);
    await kill();
    await alive();
    const off = await last(p);
    check(off.n === n && Math.abs(off.back - off.died - 3) < 0.1, `with the setting off there is none, and the wait is ${(off.back - off.died).toFixed(2)} s`);
    await p.evaluate(() => (watch.settings.replays = true));

    await kill();
    await showing();
    await escape(p);
    await p.click('[data-do=match]');
    await p.selectOption('#map', 'kiln');
    await wait(1300);
    await p.click('#go');
    await until(p, () => !watch.replay.show);
    await wait(1500);
    check(await p.evaluate(() => !document.body.classList.contains('replay') && !watch.scene.stage.on), 'another arena ends it');
    if (await p.evaluate(() => exo.me.dead)) await back();

    // Many deaths: what is left behind, and what the frames cost
    await wait(1000);
    const cdp = await p.context().newCDPSession(p);
    const memory = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      return p.evaluate(async (used) => ({ heap: +(used / 1e6).toFixed(1), kept: watch.live ? [...watch.live].filter((g) => !g.userData.shared).length : 0, ...watch.scene.renderer.info.memory }), usedSize);
    };
    await p.evaluate(() => (watch.costs.length = 0));
    // Finished bodies are kept, one for each suit and colour: make them all first, so that only real growth counts
    await p.evaluate(async () => {
      const { buildAvatar, disposeAvatar } = await import('/src/models.ts');
      for (const { color } of [exo.me, ...exo.remotes.values()])
        for (const suit of watch.suits.SUIT_ORDER) {
          const v = buildAvatar(suit, color);
          disposeAvatar(v);
        }
    });
    // Shapes given to the graphics card and never freed, apart from the models' own cache
    await p.evaluate(() => {
      let proto = watch.scene.scene;
      while (!Object.hasOwn(proto, 'addEventListener')) proto = Object.getPrototypeOf(proto);
      const live = (watch.live = new Set());
      const add = proto.addEventListener;
      proto.addEventListener = function (type, f) {
        if (type === 'dispose' && this.isBufferGeometry) live.add(this), add.call(this, 'dispose', () => live.delete(this));
        return add.call(this, type, f);
      };
    });
    const sizes = [];
    for (let i = 0; i <= 18; i++) {
      if (i % 6 === 0) sizes.push(await memory());
      await kill();
      await showing();
      await wait(450);
      await p.keyboard.press('Space');
      await back();
      await wait(120);
    }
    for (const s of sizes) console.log('       after 6 more deaths', JSON.stringify(s));
    const [, one, , three] = sizes;
    check(three.kept - one.kept < 12 && three.textures - one.textures < 6 && three.heap - one.heap < 6, 'nothing piles up over many deaths');
    const costs = await p.evaluate(() => {
      const of = (n) => {
        const l = watch.costs.filter((c) => c[1] === n).map((c) => c[0]).sort((a, b) => a - b);
        return { frames: l.length, middle: +l[l.length >> 1].toFixed(2), slow: +l[Math.floor(l.length * 0.95)].toFixed(2), worst: +l.at(-1).toFixed(1) };
      };
      const first = watch.costs.filter((c, i, l) => c[1] && i && !l[i - 1][1]).map((c) => c[0]).sort((a, b) => a - b);
      return { game: of(0), replay: of(1), starting: { middle: +first[first.length >> 1].toFixed(1), worst: +first.at(-1).toFixed(1) } };
    });
    console.log('       ms of script per frame', JSON.stringify(costs));
    console.log('       recording', JSON.stringify(await p.evaluate(() => {
      const t = new watch.tape.Tape();
      const packets = [...exo.remotes.values()].map((r) => r.packet()).filter(Boolean);
      const from = performance.now();
      for (let i = 0; i < 20000; i++) packets.forEach((s, n) => t.due('p' + n, i / 60) && t.sample('p' + n, '', 0, i / 60, s.map((v) => v + i / 1000)));
      return { fighters: packets.length, msPerFrame: +((performance.now() - from) / 20000).toFixed(5), kilobytes: Math.round((t.bytes * 3) / 1000) };
    })));
  } catch (e) {
    check(false, `alone: ${e.message}`);
    if (shots) await p.screenshot({ path: `${shots}/failed-solo.png` }).catch(() => {});
  }
  if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
  await p.quit();
}

/** A bot's grenade, then a whole round won against bots: the same things as between two people, without the room service. */
async function round(site) {
  const p = await start();
  try {
    await p.goto(`${site.url}?dev&offline&kills=90`);
    await ready(p);
    await p.selectOption('#bots', '1');
    await p.click('#go');
    await wait(1500);
    await load(p);
    await wait(1500);
    // Holds the bot still in the open, looking away, with its gun empty
    await p.evaluate(async () => {
      watch.combat = await import('/src/combat.ts');
      const [bot] = exo.bots.list;
      const spot = exo.me.pos.clone().set(X, 0, Z + 9);
      const hold = () => {
        if (watch.hold && !bot.dead) bot.pos.copy(spot), bot.vel.set(0, 0, 0), (bot.yaw = 3), (bot.nextShot = Infinity);
        requestAnimationFrame(hold);
      };
      watch.hold = true;
      hold();
      exo.me.pos.set(X, 0, Z);
    });
    await wait(1500);
    await p.evaluate(() => {
      const { me } = exo;
      Object.assign(me, { hp: 12, hurtAt: exo.S.now, protT: 0 });
      const from = me.pos.clone().set(X, 1.5, Z + 8.5);
      watch.combat.spawnRocket(from, me.pos.clone().sub(from).setY(0.5).normalize(), true, exo.bots.list[0].id, 2);
    });
    await pictures(p, 'bot-grenade', [-0.1, 0.3]);
    await until(p, () => !exo.me.dead && !watch.replay.show);
    const hit = await last(p);
    const seen = hit.at?.filter((f) => f.t < 0).at(-1);
    check(hit.how === 'blast' && hit.weapon === 'Frag grenade' && seen.mark, `a bot's grenade: "${hit.card}", seen ${seen?.view} with the victim in the picture, back after ${(hit.back - hit.died).toFixed(2)} s`);

    // One kill from winning
    await p.evaluate(async () => {
      const { rules } = await import('/src/state.ts');
      // The bot has one already, so the player needs two
      exo.me.kills = 1;
      rules.kills = 2;
      Object.assign(exo.bots.list[0], { hp: 40, protT: 0 });
      exo.me.pos.set(X, 0, Z);
      const turn = () => {
        const [r] = exo.remotes.values();
        const q = r.pos.clone();
        q.y += 1;
        if (!r.dead) Object.assign(exo.me, watch.tape.aimAt(exo.me, 1.62, q));
        requestAnimationFrame(turn);
      };
      turn();
    });
    await until(p, () => !exo.bots.list[0].dead);
    await wait(1500);
    await p.mouse.move(640, 360);
    await p.mouse.down();
    await until(p, () => exo.match().phase === 'end', undefined, 15000);
    await p.mouse.up();
    const hidden = () => p.evaluate(() => getComputedStyle(document.querySelector('#results')).display === 'none');
    check(await hidden(), 'the results wait for the winning kill');
    await until(p, () => watch.replay.show?.final);
    await until(p, () => !watch.replay.show, undefined, 12000);
    const win = await last(p);
    const at = win.at.filter((f) => f.t < 0).at(-1);
    check(win.final && win.how === 'shot' && win.card.includes('You ▸') && at.off < 0.05, `the winning kill is on target (${at.off} m off): "${win.card}", ${(win.ended - win.began).toFixed(1)} s`);
    check(!(await hidden()), 'and the results follow by themselves');
    if (shots) await p.screenshot({ path: `${shots}/results.png` });
    await p.keyboard.press('KeyR');
    await until(p, () => exo.match().n === 2 && exo.match().phase === 'play');
    await wait(400);
    check(await p.evaluate(() => !exo.me.dead && !document.body.classList.contains('replay') && !watch.scene.stage.on), 'the rematch key starts the next round, with nothing left over');
  } catch (e) {
    check(false, `a round: ${e.message}`);
    if (shots) await p.screenshot({ path: `${shots}/failed-round.png` }).catch(() => {});
  }
  if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
  await p.quit();
}

const site = await serve();
// Never more than three browsers at once
const alone = only === 'solo' ? () => Promise.all([solo(site), round(site)]) : () => solo(site).then(() => round(site));
await Promise.all([only !== 'solo' && duo(site), only !== 'duo' && alone()]);
await site.close();
