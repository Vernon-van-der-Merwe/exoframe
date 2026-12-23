/**
 * Plays the spies and guards mode alone with real keys: node playtest/heist.mjs [spy,guard,sneak] [folder]
 * spy and guard do every move once, with everybody else standing still, and check it. sneak lets one guard walk his rounds
 * and has a careful player cross the building to a vault, printing what they see and hear on the way.
 */
import { open, serve, wait } from './lib.mjs';

const [only = 'spy,guard', folder] = process.argv.slice(2);
const site = await serve();
let bad = 0;
const ok = (yes, what, more = '') => {
  console.log(yes ? 'ok  ' : 'BAD ', what, more);
  if (!yes) bad++;
};

async function play(side) {
  const p = await open();
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text().slice(0, 300)));
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
  await p.click('[data-do=heist]');
  await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
  await p.selectOption('#heistside', side);
  await p.click('#go');
  await p.waitForFunction(() => exo.S.locked && heist.game.round.phase === 'play', null, { timeout: 20000 });
  const me = {
    p,
    shot: (name) => folder && p.screenshot({ path: `${folder}/${name}.png` }),
    /** the others stand still from now on */
    calm: () => p.evaluate(() => {
      const { bots } = heist;
      bots.walk ??= bots.step;
      bots.step = (i, dt) => {
        const { want } = bots.brains[i];
        if (bots.awake?.includes(i)) return bots.walk.call(bots, i, dt);
        Object.assign(want, { ahead: 0, run: false, low: false, jump: false, use: false, slide: false });
        want.wish.set(0, 0, 0);
        return want;
      };
    }),
    put: (seat, at, yaw = 0, more = {}) => p.evaluate(({ seat, at, yaw, more }) => {
      const { game } = heist;
      const m = game.movers[seat];
      Object.assign(m, { over: undefined, rest: 0, daze: 0 });
      Object.assign(m.f, { how: 'foot', on: -1, low: false, yaw, look: yaw, ...more });
      m.f.pos.set(...at);
      m.f.vel.set(0, 0, 0);
      m.body.vel.set(0, 0, 0);
      if (seat === 0) (exo.me.yaw = yaw), (exo.me.pitch = more.pitch ?? 0), (heist.my.low = !!more.low);
    }, { seat, at, yaw, more }),
    turn: (yaw, pitch = 0) => p.evaluate(([yaw, pitch]) => ((exo.me.yaw = yaw), (exo.me.pitch = pitch)), [yaw, pitch]),
    /** looks at a place, from where the camera is */
    face: (at) => p.evaluate(([x, y, z]) => {
      for (let i = 0; i < 1; i++) {
        const c = heist.camera.position;
        exo.me.yaw = Math.atan2(-(x - c.x), -(z - c.z));
        exo.me.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z));
      }
    }, at),
    now: () => p.evaluate(() => {
      const { game } = heist;
      const f = game.fighters[0];
      const r = game.round;
      return { at: f.pos.toArray().map((v) => +v.toFixed(2)), how: f.how, low: f.low, shown: +f.shown.toFixed(2), vaults: r.vaults.map((v) => +v.toFixed(2)), phase: r.phase, why: r.why, won: r.won, dark: r.dark, gear: r.seats[0].gear, seats: r.seats.map((s) => ({ hp: s.hp, out: s.out, back: s.back })), n: r.n, traps: r.traps.length, mag: game.kits[0].mag, torch: f.torch, marks: game.marks.length, dist: +heist.my.dist.toFixed(2) };
    }),
    tap: async (key, ms = 70) => (await p.keyboard.press(key, { delay: ms }), await wait(60)),
    hold: async (keys, ms) => {
      for (const k of keys) await p.keyboard.down(k);
      await wait(ms);
      for (const k of keys) await p.keyboard.up(k);
      await wait(60);
    },
    click: async (button = 'left') => (await p.mouse.down({ button }), await wait(60), await p.mouse.up({ button }), await wait(60)),
    text: () => p.evaluate(() => document.querySelector('#heist').innerText.replace(/\s+/g, ' ')),
    end: async () => {
      ok(!p.errors.length, 'no errors on the page', [...new Set(p.errors)].join('\n'));
      await p.quit();
    },
  };
  return me;
}

async function spy() {
  const g = await play('spy');
  await g.calm();
  await g.put(2, [-20, 0, 20]);
  await g.put(3, [20, 0, 20]);
  await g.put(1, [20, 0, -20]);
  let s;

  // Walking, running, crouching
  const gone = async (keys, low = false) => {
    await g.put(0, [-22, 0, -8], Math.PI, { low });
    await g.hold(['KeyW', ...keys], 250);
    const a = (await g.now()).at;
    const t = Date.now();
    await p.keyboard.down('KeyW');
    for (const k of keys) await p.keyboard.down(k);
    await wait(700);
    const b = await g.p.evaluate(() => Math.hypot(heist.game.fighters[0].vel.x, heist.game.fighters[0].vel.z));
    for (const k of ['KeyW', ...keys]) await p.keyboard.up(k);
    void a, t;
    return b;
  };
  const { p } = g;
  const speeds = [await gone([]), await gone(['ShiftLeft']), await gone([], true)];
  ok(Math.abs(speeds[0] - 3.9) < 0.3 && speeds[1] > 6.3 && Math.abs(speeds[2] - 2.5) < 0.3, 'walks, runs, creeps', speeds.map((v) => v.toFixed(1)).join(' '));

  // A pipe up the outside into the gutter
  await g.put(0, [-18.4, 0, 7], -Math.PI / 2);
  await g.tap('KeyE');
  await wait(300);
  s = await g.now();
  ok(s.how === 'climb', 'gets on a pipe', s.how);
  await g.hold(['KeyW'], 1500);
  await g.shot('climb');
  await g.hold(['KeyW'], 2600);
  await wait(300);
  s = await g.now();
  ok(s.how === 'foot' && s.at[1] > 8.5, 'and off it in the gutter', JSON.stringify(s.at));

  // A beam
  await g.put(0, [2, 0, -7], -Math.PI / 2);
  await g.tap('Space');
  await wait(700);
  s = await g.now();
  ok(s.how === 'hang', 'hangs from a beam', JSON.stringify([s.how, s.at]));
  await g.hold(['KeyW'], 700);
  const along = (await g.now()).at[0] - s.at[0];
  ok(along > 0.8, 'goes along it', along.toFixed(2));
  await g.shot('hang');
  await g.tap('Space');
  await wait(500);
  s = await g.now();
  ok(s.how === 'foot' && s.at[1] < 0.1, 'and lets go');

  // A locker, in on one side and out on the other
  await g.put(0, [-3, 0, -7], 0);
  await g.tap('KeyE');
  await wait(700);
  s = await g.now();
  ok(s.how === 'hide', 'hides in a locker', s.how);
  await g.shot('locker');
  await g.turn(0);
  await g.tap('KeyE');
  await wait(700);
  s = await g.now();
  ok(s.how === 'foot' && s.at[2] < -9.4, 'and is out on the other side', JSON.stringify(s.at));

  // Through a gap in a wall
  await g.put(0, [4.2, 0, 2], -Math.PI / 2, { low: true });
  await g.hold(['KeyW'], 1500);
  s = await g.now();
  ok(s.at[0] > 6, 'crawls through a gap', JSON.stringify(s.at));

  // Into a crawl way from a pipe, and out through its hole into the hall
  await g.put(0, [-12, 0, -11.2], Math.PI);
  await g.tap('KeyE');
  await wait(400);
  await g.hold(['KeyW'], 1150);
  await g.hold(['KeyA'], 200);
  await wait(500);
  s = await g.now();
  ok(s.at[1] < 4.3 && s.at[1] > 3.6 && s.low, 'gets off a pipe into a crawl way', JSON.stringify(s));
  await g.turn(-Math.PI / 2, -0.1);
  await g.hold(['KeyW'], 700);
  await g.shot('duct');
  await g.put(0, [-6, 3.85, 1.4], 0, { low: true });
  await g.hold(['KeyW'], 1100);
  await wait(400);
  s = await g.now();
  ok(s.at[1] < 0.1, 'drops out of it into the hall', JSON.stringify(s.at));

  // Puts out a lamp
  await g.put(0, [0, 0, 10], 0);
  await wait(400);
  const before = (await g.now()).shown;
  await g.put(0, [6.5, 0, 7], Math.PI / 2);
  await wait(500);
  await g.p.mouse.down({ button: 'right' });
  await wait(300);
  await g.face([0, 3.4, 7]);
  await wait(150);
  await g.face([0, 3.4, 7]);
  await wait(150);
  await g.shot('dart-aim');
  await g.click();
  await g.p.mouse.up({ button: 'right' });
  await wait(300);
  s = await g.now();
  ok(s.dark.includes(2) && s.gear.dart === 2, 'a dart puts out a lamp', JSON.stringify([s.dark, s.gear, before]));
  await g.shot('dart-after');

  // Smoke and noise maker
  await g.tap('Digit2');
  await g.turn(Math.PI / 2, 0.1);
  await g.click();
  await wait(700);
  await g.tap('Digit3');
  await g.click();
  await wait(1200);
  s = await g.p.evaluate(() => ({ clouds: heist.game.clouds.length, gear: heist.game.round.seats[0].gear }));
  ok(s.clouds === 1 && s.gear.noise === 1 && s.gear.smoke === 0, 'throws a noise maker and smoke', JSON.stringify(s));
  await g.shot('smoke');

  // A vault
  await g.put(0, [-4, 10, -12.7], 0, { low: true });
  await wait(4000);
  await g.shot('vault');
  s = await g.now();
  ok(s.vaults[2] > 0.25, 'opens a vault', JSON.stringify(s.vaults));
  await g.p.evaluate(() => (heist.game.round.vaults[2] = heist.game.round.vaults[0] = 0.99));
  await wait(1200);

  // A takedown, broken off by a shot at the spy, and one that works
  await g.put(2, [3, 0, 7], -Math.PI / 2);
  await g.put(0, [1.9, 0, 7], -Math.PI / 2);
  await wait(500);
  await g.shot('behind');
  await g.tap('KeyE');
  await wait(450);
  s = await g.now();
  ok(s.how === 'hold', 'grabs a guard from behind', s.how);
  await g.shot('hold');
  await wait(1000);
  s = await g.now();
  ok(s.seats[2].back !== null && s.how === 'foot', 'and takes the power cell', JSON.stringify([s.seats[2], s.how]));
  await g.shot('down');
  // Not from the front
  await g.put(3, [3, 0, 7], Math.PI / 2);
  await g.put(0, [1.9, 0, 7], -Math.PI / 2);
  await wait(200);
  await g.tap('KeyE');
  await wait(300);
  ok((await g.now()).how === 'foot', 'but not from the front');
  // From above: the crawl way's hole over the hall
  await g.put(3, [-6, 0, 0.2], 0);
  await g.put(0, [-6, 3.85, 1.2], 0, { low: true });
  await wait(200);

  // Away with the seeds
  await g.p.evaluate(() => (heist.game.round.vaults[0] = heist.game.round.vaults[1] = 1));
  await wait(300);
  await g.put(0, [0, 0, 19], Math.PI);
  await wait(300);
  await g.shot('exit');
  await g.hold(['KeyW', 'ShiftLeft'], 900);
  await wait(300);
  s = await g.now();
  ok(s.phase === 'end' && s.why === 'away', 'gets away with the seeds', JSON.stringify([s.phase, s.why]));
  await g.shot('end');
  await p.waitForFunction(() => heist.game.round.n === 2 && heist.game.round.phase === 'ready', null, { timeout: 15000 });
  await wait(600);
  ok(!(await p.evaluate(() => heist.game.spy(0))), 'sides swap after the round');
  await g.shot('swap');
  await g.end();
}

async function guard() {
  const g = await play('guard');
  const { p } = g;
  await g.calm();
  await g.put(1, [-20, 0, 20]);
  await g.put(2, [20, 0, 20]);
  await g.put(3, [20, 0, -20]);
  let s;
  await g.put(0, [-8, 0, 7], -Math.PI / 2);
  await p.keyboard.down('KeyW');
  await wait(600);
  const walk = await p.evaluate(() => heist.game.fighters[0].vel.length());
  await p.keyboard.up('KeyW');
  ok(Math.abs(walk - 4) < 0.4, 'walks', walk.toFixed(1));
  s = await g.now();
  console.log('    ', JSON.stringify(s));
  await g.tap('KeyC');
  ok((await g.now()).torch !== s.torch, 'torch on and off');
  if (!(await g.now()).torch) await g.tap('KeyC');
  // Every way up on foot, by the stairs
  await g.put(2, [3, 0, 7], 1);
  await g.put(0, [-4, 0, 7], -Math.PI / 2);
  await wait(500);
  await g.shot('guard-lit');
  await g.tap('KeyQ');
  await wait(200);
  ok((await g.now()).traps === 1, 'puts down an alarm');
  await g.tap('KeyE');
  await wait(300);
  await g.shot('guard-scan');
  await g.p.evaluate(() => (heist.game.quiet[2] = 0));
  await wait(750);
  await g.shot('guard-scanned');
  s = await g.now();
  ok(s.marks > 0, 'the scanner shows who moved', String(s.marks));
  await g.face([3, 1, 7]);
  await wait(100);
  await g.click();
  await wait(120);
  s = await g.now();
  ok(s.seats[2].hp < 100 && s.mag === 4, 'hits a spy', JSON.stringify([s.seats[2], s.mag]));
  await g.shot('guard-shot');
  await wait(900);
  await g.click();
  await wait(200);
  s = await g.now();
  ok(s.seats[2].out, 'who is out after two', JSON.stringify(s.seats[2]));
  await g.shot('guard-last');
  await g.tap('KeyR');
  await wait(2500);
  ok((await g.now()).mag === 5, 'reloads');
  // Somebody in the locker
  await g.put(3, [-3, 0, -7], 0);
  await p.evaluate(() => {
    const m = heist.game.movers[3];
    Object.assign(m.f, { how: 'hide', on: 0 });
    m.f.pos.set(-3, 0, -8.75);
  });
  await g.put(0, [-3, 0, -7.2], 0);
  await wait(300);
  await g.shot('guard-locker');
  await g.tap('Space');
  await wait(300);
  ok((await p.evaluate(() => heist.game.fighters[3].how)) === 'foot', 'bangs someone out of a locker');
  await g.shot('guard-banged');
  // Taken down
  await p.evaluate(() => (heist.bots.step = ((old) => (i, dt) => old(i, dt))(heist.bots.step)));
  await g.put(0, [0, 0, 7], -Math.PI / 2);
  await g.put(3, [-1.1, 0, 7], -Math.PI / 2);
  await wait(100);
  await p.evaluate(() => heist.game.grab(3));
  await wait(400);
  await g.shot('guard-grabbed');
  await wait(1100);
  s = await g.now();
  ok(s.seats[0].back !== null, 'is taken down from behind', JSON.stringify(s.seats[0]));
  await g.shot('guard-down');
  await p.evaluate(() => (heist.game.round.left = heist.game.round.seats[0].back + 0.3));
  await wait(900);
  s = await g.now();
  ok(s.seats[0].back === null, 'and is back', JSON.stringify(s.at));
  await p.evaluate(() => (heist.game.round.left = 0.3));
  await wait(700);
  s = await g.now();
  ok(s.phase === 'end' && s.why === 'time', 'guards win on time', s.why);
  await g.shot('guard-end');
  await g.end();
}

/** One guard on his rounds, one careful spy. Every second: what the spy's screen tells them. */
async function sneak() {
  const g = await play('spy');
  const { p } = g;
  await g.calm();
  await p.evaluate(() => {
    const { game, bots } = heist;
    game.round.seats[3].back = -1;
    bots.awake = [2];
    const was = heist.hud.heard;
    heist.ears = [];
    heist.hud.heard = function (n, k, f) { heist.ears.push([n.kind, +k.toFixed(2), +n.at.distanceTo(game.fighters[0].pos).toFixed(1)]); return was.call(this, n, k, f); };
  });
  await g.put(1, [20, 0, -20]);
  await g.put(2, [-4, 0, -7], Math.PI / 2);
  await g.put(0, [-12.5, 0, -10.5], -2.4, { low: true });
  await p.evaluate(() => (heist.game.round.vaults = [0, 0, 0]));
  // In the dark corner of the cold store; to the vault when nobody is near, back into the corner when steps come close
  const t0 = Date.now();
  let i = 0;
  while (Date.now() - t0 < 60000) {
    const s = await p.evaluate(() => {
      const { game } = heist;
      const [f, q] = [game.fighters[0], game.fighters[2]];
      const loud = heist.ears.splice(0).filter((e) => e[0] === 'heavy');
      const most = loud.sort((a, b) => b[1] - a[1])[0];
      const goal = most && most[1] > 0.55 ? [-15.6, -15.6] : [-9, -12.6];
      if (!most && heist.goal === undefined) heist.goal = goal;
      if (most) heist.goal = goal, (heist.when = performance.now());
      else if (performance.now() - (heist.when ?? 0) > 1500) heist.goal = [-9, -12.6];
      const to = heist.goal ?? goal;
      const away = Math.hypot(to[0] - f.pos.x, to[1] - f.pos.z);
      if (away > 0.4) exo.me.yaw = Math.atan2(-(to[0] - f.pos.x), -(to[1] - f.pos.z));
      return { away, t: +(game.round.left).toFixed(0), guard: +f.pos.distanceTo(q.pos).toFixed(1), heard: most?.[1] ?? 0, shown: +f.shown.toFixed(2), seen: heist.my.seenT > 0, vault: +game.round.vaults[0].toFixed(2), doing: heist.bots.brains[2].doing, hp: game.round.seats[0].hp, phase: game.round.phase };
    });
    s.away > 0.5 ? await p.keyboard.down('KeyW') : await p.keyboard.up('KeyW');
    if (i++ % 5 === 0) console.log(JSON.stringify(s));
    if (i % 15 === 1) await g.shot(`sneak-${String(Math.floor(i / 15)).padStart(2, '0')}`);
    if (s.phase === 'end' || !s.hp || s.vault >= 1) break;
    await wait(180);
  }
  await p.keyboard.up('KeyW');
  await g.shot('sneak-last');
  await g.end();
}

try {
  await Promise.all(only.split(',').map((k) => ({ spy, guard, sneak })[k]()));
} catch (e) {
  console.log('FAILED', e.stack);
  bad++;
}
await site.close();
console.log(bad ? `${bad} bad` : 'all well');
process.exit(bad ? 1 : 0);
