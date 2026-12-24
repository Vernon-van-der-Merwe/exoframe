/** Spies and guards: the rules, light and noise, how both sides move, the building, and rounds played by bots. */
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HeistBots } from '../src/heist/bots.ts';
import { Game, type Act } from '../src/heist/game.ts';
import { beamAt, GLOOM, Light, smoked } from '../src/heist/light.ts';
import { heist, smoothAt } from '../src/heist/map.ts';
import { newMover, newWant, place, stepGuard, stepSpy, type Mover, type Want } from '../src/heist/move.ts';
import { buildNav, findWay, nodeAt } from '../src/heist/nav.ts';
import { GADGETS, GUARD, GUN, LOUD, ROUND, SEEN, SPY, TAKEDOWN, VAULT } from '../src/heist/numbers.ts';
import {
  active, botSeat, canGrab, exposure, guardsOf, heard, isDown, matchOver, newFighter, newGait, newRound, plain, seat, sees, sideOf, spiesOf, stepNoise, STUNTS, tickRound, torchOf, wound, type Round,
} from '../src/heist/rules.ts';
import { loadMap, roomAt } from '../src/world.ts';

before(() => loadMap(heist));
const four = () => [0, 1, 2, 3].map(botSeat);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A round under way. */
function playing(spies: 0 | 1 = 0) {
  const r = tickRound(newRound(four(), 1, spies), ROUND.ready);
  assert.equal(r.phase, 'play');
  return r;
}
const person = (id: string) => ({ id, name: id, color: 1 });

// ---- rounds

test('spies and guards: sides swap every round and the match ends at the agreed number', () => {
  let r = playing();
  let sides = '';
  for (let i = 0; i < 40 && !matchOver(r); i++) {
    if (r.phase === 'play') {
      sides += r.spies;
      for (const s of spiesOf(r)) wound(r, s, guardsOf(r)[0], 1000);
    }
    r = tickRound(r, 1000);
  }
  assert.match(sides, /^(01)+0?$/);
  assert.equal(Math.max(...r.wins), ROUND.first);
  // The next one starts from nothing
  r = tickRound(r, 1000);
  assert.deepEqual([r.wins, r.phase], [[0, 0], 'ready']);
});

test('spies and guards: every way a round ends', () => {
  const caught = playing(1);
  wound(caught, 2, 0, 1000);
  assert.equal(tickRound(caught, 0.1).phase, 'play', 'one spy is left and goes on');
  wound(caught, 3, 1, 1000);
  tickRound(caught, 0.1);
  assert.deepEqual([caught.phase, caught.why, caught.won, caught.by], ['end', 'caught', 0, 1]);

  const time = playing();
  tickRound(time, ROUND.seconds + 1);
  assert.deepEqual([time.why, time.won], ['time', 1]);

  const sweep = playing();
  for (const g of guardsOf(sweep)) sweep.seats[g].back = GUARD.down;
  tickRound(sweep, 0.1);
  assert.deepEqual([sweep.why, sweep.won], ['sweep', 0]);
});

test('spies and guards: a guard without a power cell is back after a while, a spy who is out is not', () => {
  const r = playing();
  const [g] = guardsOf(r);
  const [s] = spiesOf(r);
  r.seats[g].back = GUARD.down;
  wound(r, s, g, 1000);
  tickRound(r, GUARD.down - 1);
  assert.ok(isDown(r, g) && !active(r, s));
  tickRound(r, 1.1);
  assert.ok(!isDown(r, g) && !active(r, s));
});

test('spies and guards: shots hurt spies only, and never after the end', () => {
  const r = playing();
  wound(r, guardsOf(r)[0], guardsOf(r)[1], 1000);
  assert.ok(active(r, guardsOf(r)[0]));
  wound(r, 0, 2);
  assert.equal(r.seats[0].hp, SPY.hp - GUN.damage);
  tickRound(r, 1000);
  wound(r, 0, 2, 1000);
  assert.ok(!r.seats[0].out);
});

test('spies and guards: people take the places of bots, also in the middle of a round, and give them back', () => {
  let s = seat(four(), [person('a'), person('b')], true);
  assert.deepEqual(s.map((q) => q.id), ['a', 'b', 'bot2', 'bot3'], 'friends in one team');
  s = seat(four(), [person('a'), person('b')], false);
  assert.deepEqual(s.map((q) => q.bot), [false, true, false, true], 'one in each team');
  s[2].gear.dart = 0;
  s[2].hp = 40;
  s = seat(s, [person('a'), person('c')], false);
  assert.equal(s[2].id, 'c');
  assert.deepEqual([s[2].hp, s[2].gear.dart], [40, 0], 'they go on as it stood');
  s = seat(s, ['c', 'a', 'd', 'e', 'f'].map(person), false);
  assert.deepEqual(s.map((q) => q.id).sort(), ['a', 'c', 'd', 'e'], 'four and no more');
  assert.deepEqual([s[0].id, s[2].id], ['a', 'c'], 'nobody changes places');
});

// ---- seen and heard

test('spies and guards: light, stance and speed make someone plain to see', () => {
  const light = new Light(heist.lamps);
  const f = newFighter(0);
  const [x, y, z] = heist.lamps[0].at;
  f.pos.set(x, Math.floor(y / 5) * 5, z);
  const e = (o: Partial<typeof f>, speed = 0) => {
    Object.assign(f, { how: 'foot', low: false, ...o });
    f.vel.set(speed, 0, 0);
    return exposure(f, light, [], [], true);
  };
  assert.ok(e({}, SPY.run) > e({}, SPY.walk) && e({}, SPY.walk) > e({}) && e({}) > e({ low: true }));
  assert.equal(e({ how: 'hide' }), 0);
  const lit = e({});
  light.out.add(0);
  assert.ok(e({}) < lit, 'a lamp that is out helps');
});

test('spies and guards: a torch shows whoever is in it, except through walls and smoke', () => {
  const g = newFighter(2);
  const s = newFighter(0);
  const dark = new Light([]);
  g.pos.set(0, 0, 23);
  s.pos.set(6, 0, 23);
  // West to east
  g.yaw = -Math.PI / 2;
  assert.ok(exposure(s, dark, [g], []) > SEEN.plain);
  s.shown = exposure(s, dark, [g], []);
  assert.ok(sees(g, s, []) > 0.9);
  const cloud = { p: v(3, 1.5, 23), r: GADGETS.smoke.radius };
  assert.ok(smoked(g.pos, s.pos, [cloud]));
  assert.equal(beamAt(torchOf(g), v(6, 1, 23), [cloud]), 0);
  assert.equal(sees(g, s, [cloud]), 0);
  g.yaw = Math.PI / 2;
  assert.equal(sees(g, s, []), 0, 'nobody sees behind their back');
  g.yaw = -Math.PI / 2;
  g.torch = false;
  s.shown = GLOOM;
  assert.equal(sees(g, s, []), 0, 'in the dark, a few metres away');
  assert.equal(plain(GLOOM, 12), 0);
  assert.equal(plain(GLOOM, 1), 1, 'right in front the dark hides nobody');
});

test('spies and guards: steps carry as far as the table says, and walls and floors dampen them', () => {
  const step = { at: v(0, 0, 23), loud: LOUD.guardWalk };
  assert.ok(heard(v(4, 0, 23), step) > heard(v(10, 0, 23), step));
  assert.equal(heard(v(LOUD.guardWalk + 1, 0, 23), step), 0);
  const pace = (low: boolean, speed: number, side: 'spy' | 'guard' = 'spy') => {
    const f = newFighter(0);
    f.low = low;
    f.vel.set(speed, 0, 0);
    const g = newGait();
    let loud = -1;
    for (let i = 0; i < 60; i++) loud = Math.max(loud, stepNoise(f, side, g, false, 1 / 30)?.loud ?? -1);
    return loud;
  };
  assert.equal(pace(true, SPY.sneak), -1, 'sneaking is silent');
  assert.equal(pace(false, SPY.walk), LOUD.walk);
  assert.equal(pace(false, SPY.run), LOUD.run);
  assert.equal(pace(false, GUARD.walk, 'guard'), LOUD.guardWalk);
  assert.ok(LOUD.guardWalk > LOUD.run, 'guards are heard long before spies');
});

test('spies and guards: a power cell comes out from behind and from above only', () => {
  const g = newFighter(2);
  const s = newFighter(0);
  g.pos.set(0, 0, 23);
  // Looks north, so its back is to the south
  const at = (x: number, y: number, z: number) => (s.pos.set(x, y, 23 + z), canGrab(s, g));
  assert.ok(at(0, 0, 1.1));
  assert.ok(!at(0, 0, -1.1), 'not from the front');
  assert.ok(!at(1.2, 0, 0), 'not from the side');
  assert.ok(!at(0, 0, TAKEDOWN.reach + 0.3));
  assert.ok(at(0.3, 3, -0.3), 'from above on any side');
});

// ---- moving

function drive(m: Mover, seconds: number, set: (w: Want, t: number) => void, step = stepSpy, each?: () => void) {
  const w = newWant();
  for (let t = 0; t < seconds; t += 1 / 60) {
    Object.assign(w, { ahead: 0, run: false, low: false, jump: false, use: false, slide: false });
    w.wish.set(0, 0, 0);
    set(w, t);
    step(m, w, 1 / 60);
    each?.();
  }
  return m.f;
}
const spy = (x: number, y: number, z: number) => {
  const m = newMover(0);
  place(m, [x, y, z]);
  return m;
};

test('spies and guards: how fast both sides are', () => {
  const pace = (f: { vel: THREE.Vector3 }) => Math.hypot(f.vel.x, f.vel.z);
  const east = (w: Want) => void w.wish.set(1, 0, 0);
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.35, `${what}: ${a} instead of ${b}`);
  near(pace(drive(spy(-15, 0, 23.5), 1.2, east)), SPY.walk, 'walking');
  near(pace(drive(spy(-15, 0, 23.5), 1.2, (w) => (east(w), (w.run = true)))), SPY.run, 'running');
  near(pace(drive(spy(-15, 0, 23.5), 1.2, (w) => (east(w), (w.low = true)))), SPY.sneak, 'sneaking');
  const g = newMover(2);
  place(g, [-15, 0, 23.5]);
  near(pace(drive(g, 1.5, (w) => (east(w), (w.run = true)), stepGuard)), GUARD.run, 'guard');
  assert.ok(GUARD.run < SPY.run, 'a spy who runs gets away');
});

test('spies and guards: through a gap in a wall and on from there, standing up on the way', () => {
  const m = spy(4, 0, 2);
  let back = 0;
  let last = 4;
  const f = drive(m, 2.5, (w) => {
    // Crouch is let go of in the middle of the wall
    w.low = m.f.pos.x < 5.3;
    w.wish.set(1, 0, m.f.pos.x > 5.5 ? 0.8 : 0).normalize();
  }, stepSpy, () => ((back = Math.max(back, last - m.f.pos.x)), (last = m.f.pos.x)));
  assert.ok(f.pos.x > 6 && !f.low, `got to ${f.pos.x}`);
  assert.ok(back < 0.1, `thrown back ${back} m`);
  const g = newMover(2);
  place(g, [4, 0, 2]);
  assert.ok(drive(g, 2, (w) => void w.wish.set(1, 0, 0), stepGuard).pos.x < 5, 'too small for a guard');
});

test('spies and guards: up a pipe, along a beam, and into a locker', () => {
  const pipe = heist.pipes[0];
  const m = spy(...(pipe.stops[0] as [number, number, number]));
  let t0 = false;
  drive(m, 0.6, (w) => ((w.use = !t0), (t0 = true)));
  assert.equal(m.f.how, 'climb');
  const y = m.f.pos.y;
  drive(m, 0.5, (w) => void (w.ahead = 1));
  assert.ok(m.f.pos.y > y + 1);

  const beam = heist.beams.find((b) => b.from[1] < 3.6)!;
  const mid = beam.from.map((k, i) => (k + beam.to[i]) / 2);
  const h = spy(mid[0], 0, mid[2]);
  drive(h, 1, (w, t) => void (w.jump = t > 0.1 && t < 0.13));
  assert.equal(h.f.how, 'hang');
  const from = h.f.pos.clone();
  const along = beam.from[0] === beam.to[0] ? v(0, 0, 1) : v(1, 0, 0);
  drive(h, 0.5, (w) => void w.wish.copy(along));
  assert.ok(h.f.pos.distanceTo(from) > 0.6 && h.f.how === 'hang');
  drive(h, 1.5, (w, t) => void (w.slide = t < 0.05));
  assert.equal(h.f.how, 'foot', 'and down again');

  const locker = heist.lockers[0];
  const l = spy(...(locker.sides[0] as [number, number, number]));
  drive(l, 0.6, (w, t) => void (w.use = t < 0.05));
  assert.equal(l.f.how, 'hide');
  drive(l, 1, (w, t) => void (w.use = t < 0.05));
  assert.equal(l.f.how, 'foot');
  assert.ok(roomAt(l.f.pos, SPY.low));
});

const uphill = (x: number, z: number, run = true) => (w: Want) => (w.wish.set(x, 0, z), void (w.run = run));

test('spies and guards: up a wall at a run, over the gutter, and nowhere faster than people climb', () => {
  const m = spy(-20, 0, 3);
  let high = 0;
  let [last, jump] = [m.f.pos.clone(), 0];
  const f = drive(m, 4, (w) => (m.f.pos.y > 9 && m.f.how === 'foot' ? 0 : uphill(1, 0)(w)), stepSpy, () => {
    if (m.f.how === 'wall') high = Math.max(high, m.f.pos.y);
    jump = Math.max(jump, m.f.pos.distanceTo(last));
    last = m.f.pos.clone();
  });
  assert.ok(high > 6 && f.how === 'foot' && f.pos.y > 9, `${f.how} at ${f.pos.y}, on the wall up to ${high}`);
  assert.ok(jump < 0.35, `never jumps: ${jump}`);
  // Walking at it, or past it, is no climb
  assert.equal(drive(spy(-20, 0, 3), 1.5, uphill(1, 0, false)).how, 'foot');
  assert.equal(drive(spy(-17.5, 0, 3), 0.6, uphill(0.3, 0.95)).how, 'foot');
});

test('spies and guards: on a wall they keep still, go sideways and down, leap off and let go', () => {
  const up = () => {
    const m = spy(-20, 0, 3);
    drive(m, 3, (w) => (m.f.how === 'wall' && m.f.pos.y > 2.5 ? 0 : uphill(1, 0)(w)));
    assert.equal(m.f.how, 'wall');
    return m;
  };
  const m = up();
  const at = m.f.pos.clone();
  drive(m, 1, () => {});
  assert.ok(m.f.pos.distanceTo(at) < 0.01, 'still');
  drive(m, 0.6, uphill(0, 1, false));
  assert.ok(m.f.pos.z - at.z > 0.5 && Math.abs(m.f.pos.y - at.y) < 0.01, 'sideways');
  drive(m, 0.4, uphill(-1, 0, false));
  assert.ok(m.f.how === 'wall' && at.y - m.f.pos.y > 0.7, 'down');
  drive(m, 2, uphill(-1, 0, false));
  assert.ok(m.f.how === 'foot' && m.f.pos.y < 0.01, 'and off at the bottom');
  const l = up();
  drive(l, 1.5, (w, t) => void (w.jump = t < 0.02));
  assert.ok(l.f.how === 'foot' && l.f.pos.x < -19.5, `leapt to ${l.f.pos.x}`);
  const d = up();
  drive(d, 1.2, (w, t) => ((w.slide = t < 0.02), void (w.low = true)));
  assert.ok(d.f.how === 'foot' && d.f.pos.y < 0.01 && d.f.low, 'dropped');
});

test('spies and guards: round a corner with the same key held, until they look round it too', () => {
  const m = spy(-20, 0, -15);
  drive(m, 3, (w) => (m.f.how === 'wall' && m.f.pos.y > 1.8 ? 0 : uphill(1, 0)(w)));
  const y = m.f.pos.y;
  drive(m, 2.4, (w) => (uphill(0, -1)(w), void (w.yaw = -Math.PI / 2)));
  assert.ok(m.f.how === 'wall' && m.nz === -1 && m.f.pos.x > -16 && Math.abs(m.f.pos.y - y) < 0.05, `${m.f.how} ${m.f.pos.toArray()}`);
  // Looking at the new wall, the same key has turned with them
  const x = m.f.pos.x;
  drive(m, 0.5, (w) => (uphill(1, 0)(w), void (w.yaw = Math.PI)));
  assert.ok(m.f.how === 'wall' && m.f.pos.x > x + 0.5, `on to ${m.f.pos.x}`);
});

test('spies and guards: over fences and onto containers, but not up what is smooth nor out of the grounds', () => {
  assert.ok(drive(spy(20.3, 0, -5), 1.6, uphill(0, 1)).pos.z > -1.5, 'over a fence');
  const c = spy(15, 0, 18);
  assert.ok(drive(c, 3, (w) => (c.f.pos.y > 2.5 && c.f.how === 'foot' ? 0 : uphill(0, 1)(w))).pos.y > 2.5, 'onto a container');
  for (const [x, z, dx] of [[-14, -12.5, -1], [-22, 0, -1]]) {
    const m = spy(x, 0, z);
    const f = drive(m, 1.2, uphill(dx, 0));
    assert.ok(f.how === 'foot' && f.pos.y < 0.01 && m.slick < 0.2, `${x}: ${f.how} at ${f.pos.y}`);
  }
  for (const { at: [x, y, z] } of heist.vaults) assert.ok(smoothAt(x, y + 1, z, 1, 0), 'no climbing round a vault');
});

test('spies and guards: crouch turns a long fall into a quiet roll', () => {
  const fall = (low: boolean) => {
    const m = spy(-15, 9, 23.5);
    const g = newGait();
    let loud = 0;
    let rolled = false;
    drive(m, 2.2, (w) => (w.wish.set(1, 0, 0), (w.low = low)), stepSpy, () => {
      loud = Math.max(loud, stepNoise(m.f, 'spy', g, false, 1 / 60)?.loud ?? 0);
      rolled ||= m.f.stunt === 'roll';
    });
    return { loud, rolled };
  };
  const [plump, roll] = [fall(false), fall(true)];
  assert.ok(roll.rolled && !plump.rolled);
  assert.ok(roll.loud < plump.loud);
  assert.equal(STUNTS[0], 'none');
});

// ---- the building

test('spies and guards: both sides get everywhere they should, and no vault has one way in', () => {
  const [forSpy, forGuard] = [buildNav('spy'), buildNav('guard')];
  const post = nodeAt(forGuard, v(...(heist.posts[0] as [number, number, number])));
  for (const { at, room } of heist.vaults) {
    const goal = nodeAt(forGuard, v(...(at as [number, number, number])));
    assert.ok(findWay(forGuard, post, [goal]), `guards to ${room}`);
    for (const corner of heist.starts) {
      const start = nodeAt(forSpy, v(...(corner[0] as [number, number, number])));
      const way = findWay(forSpy, start, [nodeAt(forSpy, v(...(at as [number, number, number])))]);
      assert.ok(way, `spies to ${room}`);
      // With that way shut there is another
      const shut = new Set(way!.slice(-9, -6).map((s) => s.node));
      assert.ok(findWay(forSpy, start, [nodeAt(forSpy, v(...(at as [number, number, number])))], (n) => (shut.has(forSpy.nodes.indexOf(n)) ? 1000 : 0)), `another way to ${room}`);
    }
  }
  assert.ok(forGuard.nodes.every((n) => !n.duct && !n.tight), 'guards stay out of crawl ways');
  assert.ok(forSpy.nodes.some((n) => n.duct) && forSpy.nodes.some((n) => n.edges.some((e) => e.go === 'pipe')));
});

// ---- a game

/** A game with everybody standing where the test puts them. */
function game(at: [number, number, number][]) {
  const g = new Game();
  [0, 1, 2, 3].forEach((k) => g.own(k, true));
  g.round = playing();
  g.step(0.001);
  at.forEach((p, i) => place(g.movers[i]!, p));
  return g;
}
const run = (g: Game, seconds: number, each?: () => void) => {
  const w = [0, 1, 2, 3].map(newWant);
  for (let t = 0; t < seconds; t += 1 / 30) {
    each?.();
    w.forEach((q, i) => ((q.yaw = g.fighters[i].look), g.move(i, q, 1 / 30)));
    g.step(1 / 30);
  }
};
const AWAY: [number, number, number][] = [[-22, 0, -20], [-20, 0, -22], [22, 0, 20], [20, 0, 22]];

test('spies and guards: a vault opens to whoever stays, faster for two, and keeps what is done', () => {
  const at = heist.vaults[0].at;
  const beside = (dx: number): [number, number, number] => {
    const nav = buildNav('spy');
    const near = nav.nodes.filter((n) => Math.abs(n.y - at[1]) < 0.3 && Math.hypot(n.x - at[0], n.z - at[2]) < VAULT.reach - 0.3);
    const n = near[dx % near.length];
    return [n.x, n.y, n.z];
  };
  const one = game([beside(0), AWAY[1], AWAY[2], AWAY[3]]);
  const told: string[] = [];
  one.onNews = (k) => told.push(k);
  run(one, 4);
  const part = one.round.vaults[0];
  assert.ok(Math.abs(part - 4 / VAULT.seconds) < 0.03, `${part}`);
  assert.ok(told.includes('alarm'), 'guards are told');
  place(one.movers[0]!, AWAY[0]);
  run(one, 2);
  assert.ok(one.round.vaults[0] >= part, 'nothing is lost');
  const two = game([beside(0), beside(1), AWAY[2], AWAY[3]]);
  run(two, 4);
  assert.ok(two.round.vaults[0] > part * 1.4);
});

test('spies and guards: the clock is slow while a vault opens, waits at the end, and gives time to get away', () => {
  const [x, y, z] = heist.vaults[0].at;
  const by: [number, number, number] = [x, y, z + 1.4];
  const g = game([by, AWAY[1], AWAY[2], AWAY[3]]);
  const clock = (seconds: number) => {
    const { left } = g.round;
    run(g, seconds);
    return (left - g.round.left) / seconds;
  };
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.06, `${a} instead of ${b}`);
  near(clock(1), 1);
  assert.ok(!g.round.slow, 'the clock does not tell on them before the alarm does');
  run(g, VAULT.seconds * VAULT.alarm);
  near(clock(2), ROUND.slow);
  assert.ok(g.round.slow);
  const part = g.round.vaults[0];
  run(g, 2);
  assert.ok(Math.abs(g.round.vaults[0] - part - 2 / VAULT.seconds) < 0.01, 'opening takes as long as ever');
  place(g.movers[0]!, AWAY[0]);
  run(g, 0.6);
  near(clock(1), 1);
  // Out of time in the middle of it
  const told: string[] = [];
  g.onNews = (k) => told.push(k);
  place(g.movers[0]!, by);
  run(g, 0.1);
  g.round.left = 0.2;
  run(g, 3);
  assert.ok(g.round.phase === 'play' && g.round.left === 0 && told.filter((k) => k === 'extra').length === 1);
  place(g.movers[0]!, AWAY[0]);
  run(g, 0.6);
  assert.deepEqual([g.round.phase, g.round.why], ['end', 'time'], 'over as soon as they let go');

  const last = game([by, AWAY[1], AWAY[2], AWAY[3]]);
  last.round.vaults = [0.99, 1, 0];
  last.round.left = 0.1;
  run(last, 1);
  assert.ok(last.round.phase === 'play' && last.round.left > ROUND.getaway - 2, `${last.round.left} s to get away`);
  const shot = game([by, AWAY[1], AWAY[2], AWAY[3]]);
  shot.round.vaults = [0.5, 0, 0];
  shot.round.left = 0.1;
  run(shot, 1);
  wound(shot.round, 0, 2, 1000);
  run(shot, 0.6);
  assert.equal(shot.round.phase, 'end', 'and over when the spy is shot');
});

test('spies and guards: a guard sees, hears and shoots a spy on a wall, and both hands are busy up there', () => {
  const g = game([[-20, 0, 3], AWAY[1], [-23, 0, 3], AWAY[3]]);
  const [s, q] = [g.fighters[0], g.fighters[2]];
  const noises: number[] = [];
  g.onNoise = (n) => void (n.by === 0 && noises.push(n.loud));
  const w = newWant();
  for (let t = 0; t < 3 && !(s.how === 'wall' && s.pos.y > 2.5); t += 1 / 60) uphill(1, 0)(w), g.move(0, w, 1 / 60), g.step(1 / 60);
  assert.equal(s.how, 'wall');
  assert.ok(Math.max(...noises) >= LOUD.scramble, 'loud at a run');
  assert.ok(!g.throw(0, 'smoke', v(0, 1, 0)));
  q.yaw = q.look = -Math.PI / 2;
  q.pitch = 0.2;
  g.step(0.001);
  assert.ok(sees(q, s, []) > 0.5);
  s.pos.y = 7;
  q.pitch = -0.2;
  assert.equal(sees(q, s, []), 0, 'not high above where the guard looks');
  s.pos.y = 2.5;
  assert.ok(g.fire(2, -Math.PI / 2, Math.atan2(s.pos.y + 0.7 - GUARD.eye, 5.6), () => 0));
  g.step(0.001);
  assert.ok(g.round.seats[0].hp < SPY.hp && s.how === 'foot', 'a hit takes them off it');
});

test('spies and guards: a takedown seen on a slow connection counts, from across the room it does not', () => {
  const far = (gone: number, moved: number) => {
    const g = game([[0, 0, 23.1], AWAY[1], [0, 0, 22], AWAY[3]]);
    g.own(0, false);
    run(g, 0.3);
    g.fighters[2].pos.x += moved;
    run(g, gone);
    g.apply({ k: 'grab', s: 0, on: 2, a: [0, 0, 23.1] });
    return !!g.round.grab;
  };
  assert.ok(far(0.1, 0) && far(0.8, 3), 'where they were a moment ago');
  assert.ok(!far(0.8, TAKEDOWN.gone + 1), 'too far off by now');
  assert.ok(!far(TAKEDOWN.late + 0.4, 4), 'too long ago');
});

test('spies and guards: a takedown takes its time, can be broken off, and puts the guard out', () => {
  const setup = () => {
    const g = game([[0, 0, 23.1], AWAY[1], [0, 0, 22], AWAY[3]]);
    g.fighters[2].yaw = g.fighters[2].look = 0;
    g.fighters[0].yaw = g.fighters[0].look = 0;
    return g;
  };
  const g = setup();
  const noises: string[] = [];
  g.onNoise = (n) => noises.push(n.kind);
  assert.ok(g.grab(0));
  run(g, TAKEDOWN.seconds * 0.5);
  assert.ok(!isDown(g.round, 2));
  run(g, TAKEDOWN.seconds * 0.7);
  assert.ok(isDown(g.round, 2) && noises.includes('takedown'));
  const h = setup();
  assert.ok(h.grab(0));
  run(h, TAKEDOWN.seconds * 0.4);
  wound(h.round, 0, 3);
  run(h, 0.2);
  assert.ok(!h.round.grab && !isDown(h.round, 2), 'a hit on the spy ends it');
});

test('spies and guards: gadgets and tools run out', () => {
  const g = game([[0, 0, 23.5], AWAY[1], AWAY[2], AWAY[3]]);
  const sent: Act[] = [];
  g.send = (a) => sent.push(a);
  const up = v(0, 0.6, 0).normalize();
  for (let i = 0; i < GADGETS.smoke.uses + 3; i++) g.throw(0, 'smoke', up), run(g, 0.5);
  assert.equal(sent.filter((a) => a.k === 'throw').length, GADGETS.smoke.uses);
  let shots = 0;
  g.onNoise = (n) => void (n.kind === 'shot' && shots++);
  run(g, (GUN.mag + 1) / GUN.rate, () => g.fire(2, 0, 0, () => 0.5));
  assert.equal(shots, GUN.mag, 'then it has to be reloaded');
});

test('spies and guards: bots play whole rounds, and both sides win some', () => {
  let s = 4711;
  const rnd = () => ((s = (s * 48271) % 2147483647), s / 2147483647);
  const luck = Math.random;
  Math.random = rnd;
  const won: Round['won'][] = [];
  try {
    for (let i = 0; i < 10; i++) {
      const g = new Game();
      const bots = new HeistBots(g, rnd);
      // As in the game: they hear, and are told what their side is told
      g.onNoise = (n) => bots.hear(n);
      g.onNews = (k, n) => bots.news(k, n);
      [0, 1, 2, 3].forEach((k) => g.own(k, true));
      g.round = newRound(four(), i + 1, (i % 2) as 0 | 1, [0, 0], i % 4);
      let t = 0;
      while (g.round.phase !== 'end' && t < ROUND.seconds + 20) {
        for (let k = 0; k < 4; k++) g.move(k, bots.step(k, 1 / 30), 1 / 30);
        g.step(1 / 30);
        t += 1 / 30;
        for (const f of g.fighters) assert.ok(Number.isFinite(f.pos.x + f.pos.y + f.pos.z) && f.pos.y > -0.1);
      }
      assert.equal(g.round.phase, 'end');
      won.push(sideOf(g.round, g.round.won! * 2) === 'spy' ? 0 : 1);
    }
  } finally {
    Math.random = luck;
  }
  assert.ok(won.includes(0) && won.includes(1), won.join());
});
