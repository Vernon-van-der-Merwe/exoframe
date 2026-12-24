/**
 * Plays the spies and guards mode alone with real keys: node playtest/heist.mjs [spy,guard,ninja,walls,clock,camera,pad,phone,cost,sneak] [folder]
 * spy and guard do every move once, with everybody else standing still, and check it. ninja runs, swings and leaps. walls climbs whatever
 * there is, clock opens vaults with little time left. sneak lets one guard walk his rounds
 * and has a careful player cross the building to a vault, printing what they see and hear on the way.
 */
import { controller, fps, hand, open, ready, serve, wait } from './lib.mjs';

const [only = 'spy,guard,ninja', folder] = process.argv.slice(2);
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
  ok(Math.abs(speeds[0] - 4.4) < 0.3 && speeds[1] > 7.5 && Math.abs(speeds[2] - 3.3) < 0.3, 'walks, runs, creeps', speeds.map((v) => v.toFixed(1)).join(' '));

  // A pipe up the outside into the gutter
  await g.put(0, [-18.4, 0, 7], -Math.PI / 2);
  await g.tap('KeyE');
  await wait(300);
  s = await g.now();
  ok(s.how === 'climb', 'gets on a pipe', s.how);
  await g.hold(['KeyW'], 1000);
  await g.shot('climb');
  await g.hold(['KeyW'], 2000);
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
  await g.tap('KeyC');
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
  await g.hold(['KeyW'], 850);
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
  // Hands need a moment after a dart
  await wait(500);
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
  ok(s.vaults[2] > 0.15, 'opens a vault', JSON.stringify(s.vaults));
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

/** Everything a ninja can do that a soldier cannot. */
async function ninja() {
  const g = await play('spy');
  const { p } = g;
  let s;
  await g.calm();
  for (const [i, at] of [[2, [-20, 0, 20]], [3, [20, 0, 20]], [1, [22, 0, -20]]]) await g.put(i, at);
  /** Watches while keys are held: which stunts were seen, how fast and how high it got, how loud it was. */
  const filmed = async (name, keys, ms, during = async () => {}) => {
    await p.evaluate(() => {
      const f = heist.game.fighters[0];
      const seen = (heist.film = { stunts: [], hows: [], top: 0, high: -9, low: 99, loud: 0 });
      const was = heist.game.onNoise;
      heist.unfilm = () => (heist.game.onNoise = was);
      heist.game.onNoise = (n) => (n.by === 0 && (seen.loud = Math.max(seen.loud, n.loud)), was(n));
      const look = () => {
        if (heist.film !== seen) return;
        if (seen.stunts.at(-1) !== f.stunt) seen.stunts.push(f.stunt);
        if (seen.hows.at(-1) !== f.how) seen.hows.push(f.how);
        seen.top = Math.max(seen.top, Math.hypot(f.vel.x, f.vel.z));
        seen.high = Math.max(seen.high, f.pos.y);
        seen.low = Math.min(seen.low, f.pos.y);
        requestAnimationFrame(look);
      };
      look();
    });
    for (const k of keys) await p.keyboard.down(k);
    await Promise.all([wait(ms), wait(ms / 2).then(() => g.shot(name)), during()]);
    for (const k of keys) await p.keyboard.up(k);
    return p.evaluate(() => {
      const seen = heist.film;
      heist.film = undefined;
      heist.unfilm();
      const f = heist.game.fighters[0];
      return { ...seen, at: f.pos.toArray().map((v) => +v.toFixed(1)), how: f.how };
    });
  };

  // Over a hedge at a run without stopping
  await g.put(0, [-10, 0, -19], 0);
  s = await filmed('vault', ['KeyW', 'ShiftLeft'], 900);
  ok(s.stunts.includes('vault') && s.top > 7, 'runs over a hedge', JSON.stringify(s));

  // Along a wall, and off it
  await g.put(0, [-17.6, 0, -16], Math.PI + 0.12);
  s = await filmed('wallrun', ['KeyW', 'ShiftLeft'], 1300, async () => (await wait(350), await g.tap('Space')));
  ok(s.stunts.some((k) => /^wall/.test(k)), 'runs along a wall', JSON.stringify(s));

  // From the ground of the courtyard to the roof by bars and beams
  await g.put(0, [2.5, 0, 0], Math.PI / 2);
  await wait(200);
  await g.tap('Space');
  await wait(500);
  ok((await g.now()).how === 'hang', 'takes hold of the bar');
  await g.tap('Space');
  await wait(500);
  s = await g.now();
  ok(s.how === 'foot' && s.at[1] > 3.2, 'and stands on it', JSON.stringify(s.at));
  await g.shot('bar');
  await p.keyboard.down('KeyW');
  await g.tap('Space');
  await wait(700);
  await p.keyboard.up('KeyW');
  s = await g.now();
  ok(s.at[1] > 4.2, 'leaps to the beam above', JSON.stringify([s.how, s.at]));
  await g.shot('beam');

  // The tightrope over the lobby
  await g.put(0, [-5, 5.3, 15.6], -Math.PI / 2);
  s = await filmed('tightrope', ['KeyW'], 1800);
  ok(s.low > 5.2 && s.stunts.includes('balance') && Math.abs(s.at[2] - 15.4) < 0.1, 'walks the tightrope', JSON.stringify(s));

  // Off the roof into a silent roll
  await g.put(0, [-17.8, 9.1, 6], 0.46);
  s = await filmed('roll', ['KeyW', 'ShiftLeft'], 1500, async () => (await wait(700), await g.tap('KeyC')));
  ok(s.stunts.includes('roll') && s.loud < 13, 'rolls out of a fall from the roof', JSON.stringify(s));

  // Down the line
  await g.put(0, [16.2, 10, -15], -Math.PI / 2);
  await wait(200);
  await g.shot('zip-start');
  if (process.env.SKY) console.log(await p.evaluate(() => {
    const out = [];
    let top = heist.stage.lines;
    while (top.parent) top = top.parent;
    top.traverseVisible((o) => { if (!o.isMesh && !o.isPoints && !o.isSprite) return; const g = o.geometry; g?.computeBoundingSphere?.(); const c = g?.boundingSphere?.center?.clone().applyMatrix4(o.matrixWorld); out.push([o.type, o.name, o.parent?.name, o.material?.type, o.material?.color?.getHexString?.(), o.count ?? '', c?.toArray().map((v) => Math.round(v)).join(), Math.round(g?.boundingSphere?.radius ?? 0)].join(' ')); });
    return out.join('\n');
  }));
  s = await filmed('zip', [], 1900, async () => (await wait(60), await g.tap('KeyE')));
  await wait(500);
  s = { ...s, ...(await g.now()) };
  ok(s.stunts.includes('zip') && s.at[1] < 0.5, 'rides the line down', JSON.stringify(s));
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
  await g.put(0, [-7, 0, 7], -Math.PI / 2);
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
  ok(s.seats[2].hp < 100 && s.mag === 5, 'hits a spy', JSON.stringify([s.seats[2], s.mag]));
  await g.shot('guard-shot');
  await wait(900);
  await g.click();
  await wait(200);
  s = await g.now();
  ok(s.seats[2].out, 'who is out after two', JSON.stringify(s.seats[2]));
  await g.shot('guard-last');
  await g.tap('KeyR');
  await wait(2500);
  ok((await g.now()).mag === 6, 'reloads');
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
  await p.evaluate(() => (heist.game.round.seats[0].back = 0.3));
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

/**
 * One guard on their rounds, one careful ninja, who knows only what the screen tells: steps, how close they sound, whether
 * a guard is in view, and the meter. In through a gap, to the cold store, out the lamp, open the vault, away over the roof side.
 */
/** From the main menu into a round and through the moves with nothing but a controller. */
async function pad() {
  const B = { jump: 0, burst: 1, reload: 2, swap: 3, ability: 5, alt: 6, fire: 7, sprint: 10, down: 13, left: 14, right: 15 };
  const keys = /Space|click|\bE\b|\bQ\b|\bShift\b|\bC\b/;
  for (const side of ['spy', 'guard']) {
    const p = await open();
    const c = await controller(p);
    await p.goto(`${site.url}?dev`);
    await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
    await wait(500);
    await c.plug();
    await c.tap(B.jump);
    for (let i = 0; i < 12 && !(await p.evaluate(() => document.activeElement.dataset.do === 'heist')); i++) await c.tap(B.down);
    await c.tap(B.jump);
    await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
    if (side === 'guard') await p.selectOption('#heistside', side);
    await wait(300);
    if (folder) await p.screenshot({ path: `${folder}/pad-setup-${side}.png` });
    for (let i = 0; i < 12 && !(await p.evaluate(() => document.activeElement.id === 'go')); i++) await c.tap(B.down);
    await c.tap(B.jump);
    const inside = await p.waitForFunction(() => exo.S.locked && exo.S.gamepad && heist.game.round.phase === 'play', null, { timeout: 20000 }).then(() => true, () => false);
    ok(inside, `${side}: in with the controller alone`);
    if (!inside) return void (await p.quit());
    const now = () => p.evaluate(() => ({ how: heist.game.fighters[0].how, low: heist.game.fighters[0].low, torch: heist.game.fighters[0].torch, speed: Math.hypot(heist.game.fighters[0].vel.x, heist.game.fighters[0].vel.z), gadget: heist.my.gadget, mag: heist.game.kits[0].mag, traps: heist.game.round.traps.length, text: document.querySelector('#heist').innerText.replace(/\s+/g, ' ') }));
    const put = (at, yaw) => p.evaluate(([at, yaw]) => {
      heist.bots.step = (i) => { const { want } = heist.bots.brains[i]; want.wish.set(0, 0, 0); return Object.assign(want, { ahead: 0, run: false, low: false, jump: false, use: false, slide: false }); };
      heist.game.movers[0].f.pos.set(...at);
      exo.me.yaw = yaw;
    }, [at, yaw]);
    if (side === 'spy') {
      await put([-22, 0, -8], Math.PI);
      await c.push(0, 0, -0.55);
      await wait(600);
      const slow = (await now()).speed;
      await c.push(0, 0, -1);
      await wait(600);
      const fast = (await now()).speed;
      await c.push(0, 0, 0);
      ok(slow > 1 && fast > 7, 'the stick walks, and runs all the way out', `${slow.toFixed(1)} ${fast.toFixed(1)}`);
      await c.tap(B.burst);
      await wait(300);
      ok((await now()).low, 'crouches');
      await c.tap(B.burst);
      await c.tap(B.right);
      ok((await now()).gadget === 'noise', 'picks a gadget', (await now()).gadget);
      await put([-18.4, 0, 7], -Math.PI / 2);
      await wait(300);
      const text = (await now()).text;
      ok(!keys.test(text), 'names the buttons, not keys', text);
      if (folder) await p.screenshot({ path: `${folder}/pad-spy.png` });
      await c.tap(B.ability);
      await wait(400);
      ok((await now()).how === 'climb', 'gets on a pipe', (await now()).how);
    } else {
      await put([0, 0, 7], 1.57);
      await c.tap(B.fire);
      await wait(200);
      const a = await now();
      await c.tap(B.burst);
      await c.tap(B.swap);
      await wait(300);
      const b = await now();
      ok(a.mag === 5 && !b.torch && b.traps === 1, 'shoots, torch, alarm', JSON.stringify([a.mag, b.torch, b.traps]));
      ok(!keys.test(b.text), 'names the buttons, not keys', b.text);
      if (folder) await p.screenshot({ path: `${folder}/pad-guard.png` });
    }
    ok(!p.errors.length, 'no errors on the page', p.errors[0]);
    await p.quit();
  }
}

/** Pictures a second here and in the arena, on the same computer at full graphics. Only means something when nothing else runs. */
async function cost() {
  for (const where of ['arena', 'spy', 'guard']) {
    const p = await open({ width: 1920, height: 1080 });
    await p.addInitScript(() => (localStorage.exoframe = '{"graphics":"high"}'));
    await p.goto(`${site.url}?dev${where === 'arena' ? '&offline' : ''}`);
    if (where === 'arena') await ready(p);
    else {
      await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
      await p.click('[data-do=heist]');
      await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
      await p.selectOption('#heistside', where);
    }
    await p.click('#go');
    await p.waitForFunction(() => exo.S.locked, null, { timeout: 20000 });
    await wait(7000);
    const list = [];
    for (let i = 0; i < 4; i++) list.push(await fps(p));
    console.log('    ', where.padEnd(6), list.join(' '), 'pictures a second');
    await p.quit();
  }
}

/** Up walls, over fences, onto containers, sideways and round corners, off again, and not up what is smooth. */
async function walls() {
  const g = await play('spy');
  const { p } = g;
  ok(/Run at a wall/.test(await g.text()), 'says how at first');
  await g.calm();
  await g.put(1, [20, 0, -20]);
  await g.put(2, [-20, 0, 20]);
  await g.put(3, [20, 0, 20]);
  await p.evaluate(() => (heist.game.round.left = 200));
  const E = -Math.PI / 2;
  const down = async (...keys) => { for (const k of keys) await p.keyboard.down(k); };
  const up = async (...keys) => { for (const k of keys) await p.keyboard.up(k); };
  /** until something is so, noting where they are on the way */
  const until = async (yes, ms = 6000) => {
    const list = [];
    for (const t = Date.now(); Date.now() - t < ms; await wait(60)) {
      const s = await g.now();
      list.push({ ...s, t: Date.now() - t });
      if (yes(s)) return { s, list, ms: Date.now() - t };
    }
    return { list, ms };
  };
  /** Runs at a wall and climbs until this high. */
  const climb = async (at, yaw, high) => {
    await g.put(0, at, yaw);
    await wait(200);
    await down('ShiftLeft', 'KeyW');
    const r = await until((s) => s.how === 'wall' && s.at[1] > high, 4000);
    await up('ShiftLeft', 'KeyW');
    await wait(120);
    return r.s;
  };

  // From the grass to the gutter in one go
  await g.put(0, [-20, 0, 3], E);
  await down('ShiftLeft', 'KeyW');
  let r = await until((s) => s.how === 'wall' && s.at[1] > 4);
  ok(!!r.s, 'runs up a wall', JSON.stringify(r.list.at(-1).at));
  await g.shot('wall-up');
  ok(/Leap/.test(await g.text()), 'and reads what the keys do there');
  r = await until((s) => s.how === 'foot' && s.at[1] > 9);
  await up('ShiftLeft', 'KeyW');
  ok(!!r.s, 'and swings onto the roof edge', JSON.stringify([r.s?.at, r.ms]));
  await wait(300);
  await g.shot('wall-top');

  // Sideways, still, and hands full
  let s = await climb([-20, 0, 3], E, 2.5);
  await wait(400);
  const a = await g.now();
  await wait(500);
  const b = await g.now();
  ok(b.how === 'wall' && Math.abs(a.at[1] - b.at[1]) < 0.02, 'hangs on without a key', JSON.stringify(b.at));
  await g.shot('wall-still');
  await down('KeyD');
  await wait(500);
  await g.shot('wall-side');
  await wait(400);
  await up('KeyD');
  const c = await g.now();
  ok(c.how === 'wall' && c.at[2] - b.at[2] > 0.8 && Math.abs(c.at[1] - b.at[1]) < 0.05, 'goes sideways', JSON.stringify(c.at));
  await g.click();
  await wait(100);
  ok((await g.now()).gear.dart === 3 && /hands are busy/.test(await g.text()), 'uses no gadgets with both hands busy');
  // Looking round while holding on
  for (const [i, yaw] of [0, Math.PI / 2, Math.PI].entries()) {
    await g.turn(yaw, -0.2);
    await wait(400);
    await g.shot(`wall-look${i}`);
  }
  await g.turn(E);
  await g.tap('KeyC');
  r = await until((s) => s.how === 'foot' && s.at[1] < 0.05, 2500);
  ok(!!r.s?.low, 'lets go, and lands low', JSON.stringify([r.s?.at, r.s?.low]));

  // A leap off it
  s = await climb([-20, 0, 3], E, 2.5);
  await g.tap('Space');
  await wait(250);
  await g.shot('wall-leap');
  r = await until((s) => s.how === 'foot' && s.at[1] < 1.3 && s.at[0] < -19.6, 2500);
  ok(!!s && r.s?.at[0] < -19.6, 'leaps off', JSON.stringify(r.s?.at));

  // Round the corner of the building
  s = await climb([-20, 0, -14.6], E, 1.6);
  await down('KeyA');
  r = await until((s) => s.how === 'wall' && s.at[2] < -17.2 && s.at[0] > -16, 5000);
  await up('KeyA');
  s = await g.now();
  ok(!!r.s && s.at[1] > 1.4, 'goes round a corner', JSON.stringify(s.at));
  await g.shot('wall-corner');

  // A fence and a container
  await g.put(0, [20.3, 0, -5], Math.PI);
  await down('ShiftLeft', 'KeyW');
  r = await until((s) => s.at[2] > -1.2);
  await up('ShiftLeft', 'KeyW');
  ok(!!r.s && r.list.some((q) => q.at[1] > 0.5), 'goes over a fence', JSON.stringify([r.s?.at, r.ms]));
  await g.put(0, [15, 0, 18.2], Math.PI);
  await down('ShiftLeft', 'KeyW');
  r = await until((s) => s.how === 'foot' && s.at[1] > 2.5);
  await up('ShiftLeft', 'KeyW');
  ok(!!r.s, 'and onto a container', JSON.stringify([r.s?.at, r.ms]));

  // Indoors, where the camera has little room
  for (const [name, at, yaw] of [['courtyard', [2.6, 0, -3.4], E], ['stairs', [15, 5, -1], E], ['hall', [-7, 0, 6.5], Math.PI / 2]]) {
    await g.put(0, at, yaw);
    await wait(200);
    await down('ShiftLeft', 'KeyW');
    const near = [];
    let most = 0;
    for (let i = 0; i < 14; i++) {
      await wait(70);
      const q = await p.evaluate(() => [heist.my.dist, heist.my.fade, heist.game.fighters[0].how, heist.game.fighters[0].pos.y]);
      if (q[2] === 'wall') near.push(q[0]), (most = Math.max(most, q[3]));
      if (i === 5) await g.shot(`wall-in-${name}`);
    }
    await up('ShiftLeft', 'KeyW');
    ok(near.length > 1 && Math.min(...near) > 0.7, `the camera keeps off them indoors: ${name}`, `${near.map((v) => v.toFixed(1)).join(' ')} up to ${most.toFixed(1)} m`);
  }

  // Too smooth: the vault rooms, and the wall round the grounds
  for (const [name, at, yaw] of [['vault', [-14, 0, -12.5], Math.PI / 2], ['grounds', [-22, 0, 0], Math.PI / 2]]) {
    await g.put(0, at, yaw);
    await down('ShiftLeft', 'KeyW');
    await wait(900);
    s = await g.now();
    const read = await g.text();
    await g.shot(`smooth-${name}`);
    await up('ShiftLeft', 'KeyW');
    ok(s.how === 'foot' && s.at[1] < 0.1 && /Too smooth/.test(read), `does not climb what is smooth: ${name}`, JSON.stringify([s.how, s.at]));
  }

  // A guard below sees them up there and shoots them off
  s = await climb([-20, 0, 3], E, 2.4);
  await g.put(2, [-23, 0, 3], E, { pitch: 0.25 });
  await wait(200);
  const shot = await p.evaluate(() => {
    const { game } = heist;
    const [f, q] = [game.fighters[0], game.fighters[2]];
    const was = f.how;
    game.fire(2, -Math.PI / 2, Math.atan2(f.pos.y + 0.8 - 2.2, 23 - 17.4), () => 0);
    return { was, shown: f.shown, q: q.pitch };
  });
  await wait(500);
  s = await g.now();
  ok(shot.was === 'wall' && s.how === 'foot' && s.seats[0].hp < 100, 'a shot takes them off the wall', JSON.stringify([shot, s.how, s.at, s.seats[0].hp]));
  const eyes = await p.evaluate(() => heist.my.fade);
  ok(eyes < 0.9, 'the camera has room');
  await g.end();
}

/** The clock while a vault is opened, and when it runs out in the middle of that. */
async function clock() {
  const g = await play('spy');
  const { p } = g;
  await g.calm();
  await g.put(1, [20, 0, -20]);
  await g.put(2, [-20, 0, 20]);
  await g.put(3, [20, 0, 20]);
  const left = () => p.evaluate(() => heist.game.round.left);
  const set = (o) => p.evaluate((o) => Object.assign(heist.game.round, o), o);
  const lost = async (ms) => { const [a, t] = [await left(), Date.now()]; await wait(ms); return ((a - (await left())) / (Date.now() - t)) * 1000; };
  await set({ left: 100 });
  await g.put(0, [-9, 0, -12.6], 0, { low: true });
  const quiet = await lost(1200);
  await set({ vaults: [0.3, 0, 0] });
  await wait(400);
  const slow = await lost(1500);
  ok(Math.abs(quiet - 1) < 0.12 && Math.abs(slow - 0.5) < 0.1, 'the clock is slow while a vault is opened, once the guards know', [quiet, slow].map((v) => v.toFixed(2)).join(' '));
  ok(/clock is slowed/.test(await g.text()), 'and says so');
  await g.shot('clock-slow');
  await g.put(0, [-14, 0, -12.6], 0);
  await wait(600);
  ok(Math.abs((await lost(1000)) - 1) < 0.12 && !/clock is slowed/.test(await g.text()), 'and is quick again after');
  await set({ left: 0.5, vaults: [0.5, 0, 0] });
  await g.put(0, [-9, 0, -12.6], 0, { low: true });
  await wait(2500);
  let s = await g.now();
  ok(s.phase === 'play' && (await left()) === 0 && /Extra time/.test(await g.text()), 'extra time while the spy is at it');
  await g.shot('clock-extra');
  await g.put(0, [-14, 0, -12.6], 0);
  await wait(900);
  s = await g.now();
  ok(s.phase === 'end' && s.why === 'time', 'and over as soon as they let go', s.why);
  await p.waitForFunction(() => heist.game.round.phase === 'play' && heist.game.round.n === 2, null, { timeout: 25000 });
  await g.end();
}

/** Fingers have no buttons of their own in this mode yet. It must still open, say so, and lead back. */
async function phone() {
  const p = await open({ width: 844, height: 390, touch: true });
  const h = await hand(p);
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
  await wait(500);
  if (folder) await p.screenshot({ path: `${folder}/phone-menu.png` });
  await p.tap('[data-do=heist]');
  await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
  await wait(300);
  if (folder) await p.screenshot({ path: `${folder}/phone-setup.png` });
  await p.tap('#go');
  await p.waitForFunction(() => exo.S.locked && heist.game.round.phase === 'play', null, { timeout: 20000 }).catch(() => ok(false, 'goes in'));
  await wait(500);
  void h;
  if (folder) await p.screenshot({ path: `${folder}/phone-play.png` });
  console.log('    ', await p.evaluate(() => document.querySelector('#heist').innerText.replace(/\s+/g, ' ')));
  ok(!p.errors.length, 'no errors on the page', p.errors[0]);
  await p.quit();
}

async function camera() {
  const g = await play('spy');
  await g.calm();
  for (const s of [1, 2, 3]) await g.put(s, [20, 0, s * 4 - 8]);
  // Where walls leave the camera little room: back to a wall, in a corner, crouched there, in a gap, on the stairs
  const list = { open: [[0, 0, 7], 1.57], wall: [[-8, 0, -15.9], Math.PI], near: [[-9, 0, -14.6], Math.PI], nearer: [[-9, 0, -15.1], Math.PI], corner: [[-15.9, 0, -15.9], -2.36], crouched: [[-15.9, 0, -15.9], -2.36, true], beside: [[-15.9, 0, -14], 0], hall: [[-3, 0, 8.4], 0], gap: [[4.7, 0, 2], -1.57, true] };
  for (const [name, [at, yaw, low]] of Object.entries(list)) {
    await g.put(0, at, yaw, { low });
    await wait(700);
    const s = await g.p.evaluate(() => ({ dist: +heist.my.dist.toFixed(2), fade: +heist.my.fade.toFixed(2) }));
    console.log('    ', name, JSON.stringify(s));
    await g.shot(`camera-${name}`);
  }
  await g.end();
}

async function sneak() {
  const g = await play('spy');
  const { p } = g;
  await g.calm();
  await p.evaluate(() => {
    const { game, bots } = heist;
    game.round.seats[3].back = 999;
    game.round.seats[1].out = true;
    bots.awake = [2];
    const was = heist.hud.heard;
    heist.ears = [];
    heist.hud.heard = function (n, k, f) { heist.ears.push([n.kind, k, performance.now()]); return was.call(this, n, k, f); };
    // The way in: by the gap in the west wall, through garage and hall into the cold store. Waits in dark places
    heist.route = [[-20, 5], [-17.6, 5], [-15, 5], [-14.6, 0.2, 1], [-13, -7], [-13, -9.6], [-14.6, -12, 1], [-9, -12.6, 2]];
    heist.leg = 0;
    heist.log = [];
  });
  await g.put(1, [22, 0, -22]);
  await g.put(2, [-7, 0, -4], 0);
  await g.put(0, [-20.5, 0, 11], 0, { low: true });
  const t0 = Date.now();
  let i = 0;
  let last = '';
  let still = 0;
  while (Date.now() - t0 < 75000) {
    const s = await p.evaluate(() => {
      const { game, route } = heist;
      const [f, q] = [game.fighters[0], game.fighters[2]];
      const now = performance.now();
      const steps = heist.ears.filter((e) => e[0] === 'heavy' && now - e[2] < 900);
      const near = Math.max(0, ...steps.map((e) => e[1]));
      const goal = route[heist.leg];
      const away = Math.hypot(goal[0] - f.pos.x, goal[1] - f.pos.z);
      const open = game.round.vaults[0] >= 1;
      const dark = f.shown < 0.2;
      // Freezes when steps are close and it is dark here, backs off when it is not
      const freeze = near > 0.5 && dark && !open;
      const back = near > 0.6 && !dark && heist.leg > 0;
      const to = back ? route[heist.leg - 1] : goal;
      if (!back && away < 0.45 && heist.leg < route.length - 1 && !(goal[2] === 1 && near > 0.35)) heist.leg++;
      exo.me.yaw = Math.atan2(-(to[0] - f.pos.x), -(to[1] - f.pos.z));
      const go = !freeze && Math.hypot(to[0] - f.pos.x, to[1] - f.pos.z) > 0.4 && !(goal[2] === 1 && away < 0.45);
      const did = back ? 'back off' : freeze ? 'freeze' : go ? 'prowl' : goal[2] === 2 ? 'at the vault' : 'wait';
      return { go, did, t: Math.round(game.round.left), room: document.querySelector('#heist .room').textContent, guard: +f.pos.distanceTo(q.pos).toFixed(1), steps: +near.toFixed(2), shown: +f.shown.toFixed(2), seen: heist.my.seenT > 0, vault: +game.round.vaults[0].toFixed(2), doing: heist.bots.brains[2].doing, hp: game.round.seats[0].hp, phase: game.round.phase };
    });
    s.go ? await p.keyboard.down('KeyW') : await p.keyboard.up('KeyW');
    if (s.did !== last || i % 12 === 0) console.log(`  ${s.t} s ${s.room.padEnd(12)} ${s.did.padEnd(12)} guard ${s.guard} m ${s.doing}, steps ${s.steps}, shown ${s.shown}${s.seen ? ', SEEN' : ''}, vault ${s.vault}, hp ${s.hp}`);
    if (s.did !== last || i % 25 === 0) await g.shot(`sneak-${String(i).padStart(3, '0')}`);
    still = s.did === last ? still + 1 : 0;
    if (still > 120) break;
    last = s.did;
    i++;
    if (s.phase === 'end' || !s.hp || s.vault >= 1) break;
    await wait(110);
  }
  await p.keyboard.up('KeyW');
  await g.shot('sneak-last');
  await g.end();
}

try {
  await Promise.all(only.split(',').map((k) => ({ spy, guard, ninja, walls, clock, camera, pad, phone, cost, sneak })[k]()));
} catch (e) {
  console.log('FAILED', e.stack);
  bad++;
}
await site.close();
console.log(bad ? `${bad} bad` : 'all well');
process.exit(bad ? 1 : 0);
