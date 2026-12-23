import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS } from '../src/maps/index.ts';
import type { Box, MapDef } from '../src/maps/kit.ts';
import { controls, newBody, shove, stepBody, suitUp, type Body, type Controls, type Moment } from '../src/body.ts';
import { addField, fields, slamAt, slamReach } from '../src/rules.ts';
import { CALLABLE, FOOT, SIZES, SLAM, SUITS, type SuitId } from '../src/suits.ts';
import { fitNear, loadMap, roomAt } from '../src/world.ts';

/** A bare floor with only these boxes on it: x0, x1, y0, y1, z0, z1. */
function yard(...list: [number, number, number, number, number, number][]) {
  const boxes: Box[] = list.map(([x0, x1, y0, y1, z0, z1]) => ({ min: [x0, y0, z0], max: [x1, y1, z1], color: 0, glow: 0 }));
  const i = MAPS.findIndex((m) => m.id === 'yard');
  if (i >= 0) MAPS.splice(i, 1);
  MAPS.push({ ...MAPS[0], id: 'yard', half: 150, ceiling: 200, boxes, pads: [] } as MapDef);
  loadMap('yard');
}
const RATES = [30, 60, 144, 240];
const NORTH = { x: 0, z: -1 };

function body(suit: SuitId = 'marine', x = 0, y = 0, z = 0) {
  const b = newBody();
  Object.assign(b, { suit, armor: SUITS[suit].armor, grounded: y === 0 });
  b.pos.set(x, y, z);
  return b;
}
/** Plays someone for some seconds. `keys` says what is held at each moment; presses are given as times. */
function play(b: Body, fps: number, seconds: number, keys: (c: Controls, t: number) => void, presses: { jump?: number[]; burst?: number[] } = {}, each?: (t: number) => void) {
  const c = controls();
  const seen: Moment[] = [];
  const due = { jump: [...(presses.jump ?? [])], burst: [...(presses.burst ?? [])] };
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const t = i / fps;
    c.jump = due.jump[0] <= t + 1e-6 && due.jump.shift() !== undefined;
    c.burst = due.burst[0] <= t + 1e-6 && due.burst.shift() !== undefined;
    keys(c, t);
    stepBody(b, c, 1 / fps);
    seen.push(...b.moments);
    each?.(t);
  }
  return seen;
}
const run = (x: number, z: number, fast = true) => (c: Controls) => {
  c.wish.set(x, 0, z).normalize();
  c.look.copy(c.wish);
  c.fast = fast;
};
const flat = (b: Body) => Math.hypot(b.vel.x, b.vel.z);
/** The same number at every frame rate, within a share of it. */
function steady(what: string, measure: (fps: number) => number, share = 0.04) {
  const got = RATES.map(measure);
  const spread = (Math.max(...got) - Math.min(...got)) / Math.abs(got[1] || 1);
  assert.ok(spread < share, `${what} differs with the frame rate: ${got.map((n) => n.toFixed(2)).join(', ')}`);
  return got[1];
}

test('jumps, slides, dashes and flights go equally far at 30, 60, 144 and 240 frames a second', () => {
  yard();
  const peak = (suit: SuitId, jumps: number[]) => (fps: number) => {
    const b = body(suit);
    let top = 0;
    play(b, fps, 1.5, () => {}, { jump: jumps }, () => (top = Math.max(top, b.pos.y)));
    return top;
  };
  const jump = steady('a jump', peak('marine', [0]));
  assert.ok(jump > 1.5 && jump < 1.8, String(jump));
  const double = steady('a double jump', peak('marine', [0, 0.4]));
  assert.ok(double > 2.9 && double < 3.5, String(double));
  const slide = steady('a slide', (fps) => {
    const b = body();
    play(b, fps, 2, run(0, -1), { burst: [1] });
    return -b.pos.z;
  });
  assert.ok(slide > 24, String(slide));
  for (const suit of CALLABLE) {
    steady(`the ${suit} flying`, (fps) => {
      const b = body(suit, 0, 40);
      play(b, fps, 2.5, run(0, -1), { jump: [0] });
      return -b.pos.z;
    });
    steady(`the ${suit} diving`, (fps) => {
      const b = body(suit, 0, 90);
      play(b, fps, 2, (c) => (run(0, -1)(c), c.look.set(0, -0.8, -0.6)), { jump: [0] });
      return b.vel.length();
    });
    steady(`the ${suit} dashing`, (fps) => {
      const b = body(suit);
      play(b, fps, 0.6, run(1, 0, false), { burst: [0] });
      return b.pos.x;
    }, 0.05);
  }
});

test('a jump counts a moment late and a moment early, and so does a slide', () => {
  yard([-5, 5, 0, 4, -5, 5]);
  const off = (late: number) => {
    const b = body('marine', 0, 4, -4);
    let left = Infinity;
    const c = controls();
    for (let t = 0; t < 1; t += 1 / 120) {
      run(0, -1)(c);
      c.jump = t >= left + late && t < left + late + 1 / 120;
      stepBody(b, c, 1 / 120);
      if (!b.grounded && left === Infinity) left = t;
      if (b.moments.length) return b.moments[0];
    }
  };
  assert.equal(off(0.08), 'jump');
  assert.equal(off(0.25), 'doubleJump', 'and later it is the air jump');
  const early = body('marine', 0, 1, 40);
  early.jumps = 2;
  const seen = play(early, 60, 1, () => {}, { jump: [0.2] });
  assert.deepEqual(seen.slice(0, 2), ['land', 'jump']);
  const slider = body('marine', 0, 1, 40);
  slider.vel.z = -10;
  play(slider, 60, 0.4, run(0, -1), { burst: [0.18] });
  assert.ok(slider.slideT > 0 && slider.grounded);
});

test('a wall run follows the wall both ways, is level overall and ends by itself; a kick leaves it faster', () => {
  yard([2, 4, 0, 30, -200, 200]);
  for (const s of [1, -1]) {
    const b = body('marine', 1.2, 0, 0);
    let from = 0;
    let seconds = 0;
    const seen = play(b, 60, 3.4, run(0.3, s), { jump: [0.5] }, () => {
      if (b.wallT <= 0) return;
      from ||= b.pos.y;
      seconds += 1 / 60;
      assert.equal(b.move, s < 0 ? 'wallRight' : 'wallLeft');
    });
    assert.ok(seen.includes('wallRun'));
    assert.ok(seconds > 1.5 && seconds <= FOOT.wall.seconds + 0.05, `ran for ${seconds}`);
    assert.ok(b.pos.z * s > 30);
  }
  const far = steady('a wall run', (fps) => {
    const b = body('marine', 1.2, 0, 0);
    play(b, fps, 2.2, run(0.3, -1), { jump: [0.5] });
    return -b.pos.z;
  });
  assert.ok(far > 24, String(far));
  const b = body('marine', 1.2, 0, 0);
  play(b, 60, 1.6, run(0.3, -1), { jump: [0.5, 1.55] });
  assert.ok(b.vel.x < -5 && b.vel.z < -14 && b.vel.y > 7, b.vel.toArray().join());
  assert.equal(b.move, 'wallKick');
  // One wall is not a ladder
  const c = body('marine', 1.2, 0, 0);
  let top = 0;
  play(c, 60, 12, run(0.5, -1), { jump: Array.from({ length: 60 }, (_, i) => 0.3 + i * 0.19) }, () => (top = Math.max(top, c.pos.y)));
  assert.ok(top < 9, `climbed a bare wall to ${top}`);
});

test('ledges up to 2.4 m above the feet are climbed, at every frame rate, and higher ones are not', () => {
  const reach = (h: number, fps: number) => {
    yard([-3, 3, 0, h, -9, -4]);
    const b = body();
    let on = false;
    play(b, fps, 1.6, run(0, -1, false), { jump: [0.2] }, () => (on ||= b.grounded && Math.abs(b.pos.y - h) < 0.01));
    return on;
  };
  for (const fps of RATES) {
    for (const h of [1.2, 2.4, 3.3, 3.8]) assert.ok(reach(h, fps), `${h} m at ${fps}`);
    assert.ok(!reach(4.4, fps), `4.4 m at ${fps}`);
  }
});

test('chaining moves between two walls is much faster than sprinting, but has a limit', () => {
  yard([4, 6, 0, 30, -140, 140], [-6, -4, 0, 30, -140, 140]);
  const sprinter = body('marine', 0, 0, 100);
  play(sprinter, 60, 8, run(0, -1));
  const b = body('marine', 0, 0, 100);
  const c = controls();
  let side = 1;
  let most = 0;
  let floor = 0;
  let ranAt = 0;
  for (let i = 0; i < 8 * 60; i++) {
    const t = i / 60;
    if (b.moments.includes('wallKick')) side = -side;
    if (b.moments.includes('wallRun')) ranAt = t;
    run(side * 0.45, -1)(c);
    c.burst = i === 40;
    c.jump = i === 46 || (b.wallT > 0 && t - ranAt > 0.55) || (i > 60 && b.grounded) || (b.jumps === 1 && b.wallT <= 0 && b.vel.y < -3);
    stepBody(b, c, 1 / 60);
    most = Math.max(most, flat(b));
    if (b.grounded && i > 60) floor++;
  }
  const [walked, chained] = [100 - sprinter.pos.z, 100 - b.pos.z];
  assert.ok(chained > walked * 1.25, `${chained.toFixed(1)} m against ${walked.toFixed(1)} m`);
  assert.ok(most <= FOOT.top + 0.1 && floor < 30, `${most} m/s, ${floor} frames on the floor`);
});

test('a slide gains speed down stairs and loses it going up', () => {
  const steps = Array.from({ length: 16 }, (_, i): [number, number, number, number, number, number] => [-3, 3, 0, 8 - i * 0.5, -i - 1, -i]);
  yard([-3, 3, 0, 8, 0, 10], ...steps);
  const at = (z: number, y: number, dz: number) => {
    const b = body('marine', 0, y, z);
    b.grounded = true;
    b.vel.z = dz * 12;
    play(b, 60, 0.8, run(0, dz), { burst: [0] });
    return flat(b);
  };
  assert.ok(at(1, 8, -1) > at(-17.5, 0, 1) + 5);
});

test('every suit takes off from a jump and from a sprint, stops into a hover and holds it on energy', () => {
  yard();
  for (const suit of CALLABLE) {
    const b = body(suit);
    play(b, 60, 1.6, () => {}, { jump: [0, 0.35] });
    assert.ok(b.flying && b.move === 'hover' && b.pos.y > 1, `${suit} hovers`);
    assert.ok(Math.abs(b.vel.y) < 0.1);
    let seconds = 1.6;
    while (b.flying && seconds < 40) (play(b, 60, 0.5, () => {}), (seconds += 0.5));
    assert.ok(seconds > 4 && seconds < 30, `${suit} hangs for ${seconds}`);

    const r = body(suit);
    play(r, 60, 3, run(0, -1), { jump: [0.8] });
    assert.ok(r.flying && r.move === 'cruise' && flat(r) > SUITS[suit].fly!.cruise * 0.8, `${suit} at ${flat(r)}`);
    play(r, 60, 3, () => {});
    assert.ok(r.move === 'hover' && flat(r) < 0.5, `${suit} stops`);
  }
});

test('suits fly in their own ways', () => {
  yard();
  const dive = (suit: SuitId) => {
    const b = body(suit, 0, 100);
    play(b, 60, 2, (c) => (run(0, -1)(c), c.look.set(0, -0.8, -0.6)), { jump: [0] });
    return b.vel.length();
  };
  const range = (suit: SuitId) => {
    const b = body(suit, 0, 60, 140);
    let far = 0;
    play(b, 60, 20, run(0, -1), { jump: [0] }, () => (far = b.flying ? 140 - b.pos.z : far));
    return far;
  };
  /** seconds to turn right round while flying */
  const turn = (suit: SuitId) => {
    const b = body(suit, 0, 60);
    let done = 0;
    play(b, 60, 1.5, run(0, -1), { jump: [0] });
    play(b, 60, 5, run(0.05, 1), {}, (t) => (done ||= b.vel.z > flat(b) * 0.95 ? t : 0));
    return done;
  };
  const order = (by: (s: SuitId) => number) => [...CALLABLE].sort((a, b) => by(b) - by(a));
  assert.equal(order(dive)[0], 'kestrel');
  assert.equal(order(range)[0], 'kestrel');
  assert.equal(order(range)[3], 'bastion');
  assert.equal(order(turn)[0], 'bastion');
  // Diving gives speed, climbing costs it
  const up = body('kestrel', 0, 20);
  play(up, 60, 2, (c) => (run(0, -1)(c), c.look.set(0, 0.8, -0.6)), { jump: [0] });
  assert.ok(dive('kestrel') > 34 && up.vel.length() < 24);
});

test('cutting the thrusters drops a suit, a Bastion then shakes the ground, and heavy ground keeps everyone down', () => {
  yard();
  const b = body('bastion', 0, 22);
  const seen = play(b, 60, 3, () => {}, { jump: [0], burst: [0.6] });
  assert.ok(seen.includes('cut') && seen.includes('slam') && b.fell > SLAM.from, seen.join());
  assert.ok(!play(body('kestrel', 0, 22), 60, 3, () => {}, { jump: [0], burst: [0.6] }).includes('slam'));
  const near = slamAt(b.fell, b.pos, b.pos.clone().add(new THREE.Vector3(2, 0, 0)))!;
  assert.ok(near.foot > 5 && near.push!.x > 2 && near.push!.y > 2);
  assert.equal(slamAt(b.fell, b.pos, b.pos.clone().add(new THREE.Vector3(2, 3, 0))), undefined, 'not in the air');
  assert.equal(slamAt(SLAM.from - 1, b.pos, b.pos), undefined, 'not after a hop');
  // The ring drawn on the ground is the reach, so it has to be exactly that
  for (const fell of [SLAM.from, SLAM.from * 1.4, SLAM.from * 2, SLAM.from * 3]) {
    const at = (far: number) => slamAt(fell, b.pos, b.pos.clone().add(new THREE.Vector3(far, 0, 0)));
    assert.ok(at(slamReach(fell) - 0.05) && !at(slamReach(fell) + 0.05), `${slamReach(fell)} m at ${fell} m/s`);
  }
  assert.deepEqual([slamReach(SLAM.from), slamReach(SLAM.from * 2)], [...SLAM.radius]);
  fields.length = 0;
  addField(new THREE.Vector3(0, 0, 0), 'x');
  const k = body('kestrel');
  play(k, 60, 2, () => {}, { jump: [0, 0.3, 0.8] });
  assert.ok(!k.flying && k.pos.y < 1);
  fields.length = 0;
});

test('armour comes with the pieces, momentum stays, and flight works the moment the suit is on', () => {
  yard();
  const b = body('marine');
  play(b, 60, 1, run(0, -1), {});
  b.suit = 'kestrel';
  b.suitT = b.armor = 0;
  const c = controls();
  let done = 0;
  for (let i = 0; i < 90 && !b.flying; i++) {
    run(0, -1)(c);
    c.jump = i === 60;
    if (suitUp(b, 1 / 60)) done = i;
    stepBody(b, c, 1 / 60);
    if (i === 36) assert.ok(Math.abs(b.armor / SUITS.kestrel.armor - 0.5) < 0.05 && flat(b) > 12, `${b.armor} armour at ${flat(b)} m/s`);
  }
  assert.ok(done && b.flying && Math.round(b.armor) === SUITS.kestrel.armor);
});

test('a suit only goes where it fits, and never into a wall', () => {
  // A wall beside, then a room too low, then a doorway
  yard([1, 2, 0, 9, -9, 9], [20, 30, 2.8, 3.2, -5, 5]);
  const beside = fitNear(new THREE.Vector3(0.55, 0, 0), SIZES.bastion)!;
  assert.ok(beside && roomAt(beside, SIZES.bastion) && beside.x < 0.1);
  assert.equal(fitNear(new THREE.Vector3(25, 0, 0), SIZES.kestrel), undefined);
});

test('a charging Bastion is hard to push over', () => {
  yard();
  const v = new THREE.Vector3(10, 10, 0);
  const still = body('bastion');
  shove(still, v);
  const going = body('bastion');
  play(going, 60, 2, run(0, -1));
  assert.equal(going.move, 'charge');
  shove(going, v);
  assert.ok(going.vel.x < still.vel.x * 0.4);
});

test('nobody climbs at a wall whose top is above the roof they stand under', () => {
  // A wall with a roof on it, 3 m up
  yard([-5, 5, 0, 3, -1.5, -1], [-5, 5, 3, 3.4, -1.5, 6]);
  const b = body('marine', 0, 0, 0);
  let hung = 0;
  const seen = play(b, 60, 4, run(0, -1), { jump: [0.3] }, (t) => t > 1.5 && !b.grounded && hung++);
  assert.ok(!seen.includes('climb'));
  assert.equal(hung, 0, `${hung} frames in the air under the roof`);
});

test('jump still works in the air after sliding off an edge', () => {
  for (const fps of RATES) {
    yard([-3, 3, 0, 12, -4, 10]);
    const b = body('marine', 0, 12, 2);
    b.grounded = true;
    // Off the edge about 0.4 s after the slide starts, and jump well after that
    const seen = play(b, fps, 1.5, run(0, -1), { burst: [0.2], jump: [0.9] });
    assert.ok(seen.includes('slide'));
    assert.ok(seen.includes('doubleJump'), `${fps} fps: ${seen}`);
  }
});

test('edges, corners and lintels that are only just in the way do not stop anyone', () => {
  /** jumps at a box this high from this far in front of it, and says how long it went slower than 4 m/s */
  const stopped = (h: number, from: number, fps: number) => {
    yard([-3, 3, 0, h, -60, -10]);
    const b = body('marine', 0, 0, 10);
    let slow = 0;
    let gone = false;
    const c = controls();
    for (let t = 0; t < 3; t += 1 / fps) {
      run(0, -1)(c);
      c.jump = !gone && b.pos.z < -9.6 + from;
      gone ||= c.jump;
      stepBody(b, c, 1 / fps);
      if (t > 1 && flat(b) < 4) slow += 1 / fps;
    }
    assert.ok(b.pos.y === h, `up on ${h} m`);
    return slow;
  };
  for (const fps of RATES)
    for (const h of [0.5, 0.8, 1.2, 1.6, 2, 2.4]) for (const from of [2, 3, 4, 5]) assert.ok(stopped(h, from, fps) < 0.13, `${h} m from ${from} m at ${fps}: ${stopped(h, from, fps)} s`);
  for (const caught of [0.02, 0.1, 0.2]) {
    yard([-3, -0.4 + caught, 0, 6, -20, -10]);
    const b = body('marine', 0, 0, 10);
    play(b, 60, 3, run(0, -1));
    assert.ok(b.pos.z < -26 && Math.abs(b.pos.x) < 0.25, `caught by ${caught} m`);
  }
  yard([-3, -0.1, 0, 6, -20, -10]);
  const real = body('marine', 0, 0, 10);
  play(real, 60, 3, run(0, -1));
  assert.ok(real.pos.z > -10, 'a wall in the way still is');
  // Jumping through a doorway
  yard([-3, 3, 2.8, 6, -11, -10]);
  const door = body('marine', 0, 0, 0);
  play(door, 60, 1.4, run(0, -1), { jump: [0.55] });
  assert.ok(door.pos.z < -12 && flat(door) > 12, `${door.pos.z}`);
  // No higher than the jump would have gone
  yard([-3, 3, 0, 1.2, -60, -10]);
  const up = body('marine', 0, 0, 10);
  let top = 0;
  play(up, 60, 3, run(0, -1), { jump: [1.6] }, () => (top = Math.max(top, up.pos.y)));
  assert.ok(top < 1.8, String(top));
});

test('nothing pressed is lost: slide held on the way down, jump pressed with a dash', () => {
  yard();
  const b = body('marine', 0, 1.7, 0);
  b.vel.z = -12;
  play(b, 60, 0.6, (c) => (run(0, -1)(c), (c.low = true)), { burst: [0.05] });
  assert.ok(b.slideT > 0 && b.grounded);
  for (const suit of CALLABLE) {
    const seen = play(body(suit), 60, 0.6, run(0, -1, false), { burst: [0.2], jump: [0.2] });
    assert.ok(seen.includes('dash') && seen.includes('jump'), `${suit}: ${seen}`);
    assert.ok(play(body(suit, 0, 20), 60, 0.6, run(0, -1, false), { burst: [0.2], jump: [0.2] }).includes('takeoff'), suit);
  }
});

test('suits fly on along a roof or a wall they push against, and over an edge their feet almost cleared', () => {
  for (const suit of CALLABLE) {
    yard([-10, 10, 14, 15, -60, 10]);
    const under = body(suit);
    play(under, 60, 2, (c) => (c.up = true), { jump: [0] });
    under.energy = 100;
    play(under, 60, 1.5, (c) => (run(0, -1)(c), (c.up = true)));
    assert.ok(flat(under) > SUITS[suit].fly!.cruise * 0.4, `${suit} under a roof at ${flat(under)}`);
    yard([-10, 10, 0, 20, -40, -20]);
    const over = body(suit, 0, 19.2, 0);
    over.flying = true;
    over.vel.z = -SUITS[suit].fly!.cruise;
    let least = Infinity;
    play(over, 60, 1.6, run(0, -1), {}, () => (least = Math.min(least, flat(over))));
    assert.ok(least > SUITS[suit].fly!.cruise * 0.9, `${suit} over an edge at ${least}`);
  }
});

test('thrusters that ran dry stay out until landing, unless jump is pressed again', () => {
  yard();
  const far = () => {
    const b = body('wraith', 0, 70, 140);
    b.energy = 20;
    return b;
  };
  const seen = play(far(), 60, 5, run(0, -1), { jump: [0] });
  assert.equal(seen.filter((m) => m === 'spent').length, 1, seen.join());
  assert.equal(play(far(), 60, 5, run(0, -1), { jump: [0, 3.5] }).filter((m) => m === 'takeoff').length, 2);
});

test('a kick goes the way someone wants to go, and posts are not walls to run along', () => {
  const kicked = (away: number) => {
    yard([2, 4, 0, 30, -200, 200]);
    const b = body('marine', 1.5, 0, 0);
    b.vel.z = -12;
    play(b, 60, 0.6, run(0.3, -1), { jump: [0.05] });
    play(b, 60, 1 / 60, (c) => run(-Math.sin(away), -Math.cos(away))(c), { jump: [0] });
    return b;
  };
  const [on, off] = [kicked(0.1), kicked(1.4)];
  assert.ok(-off.vel.x > -on.vel.x + 3 && Math.abs(flat(on) - flat(off)) < 0.5, `${on.vel.x} ${off.vel.x}`);
  yard([2, 4, 0, 30, -5, -3.6]);
  const b = body('marine', 1.5, 0, 0);
  b.vel.z = -12.75;
  assert.ok(!play(b, 60, 1, run(0, -1), { jump: [0.02] }).includes('wallRun'));
});

test('a mech with a toe on one crate does not go straight on up the next, and nobody gets onto the outer walls', () => {
  // Two crates side by side, walked at so that both corners are met
  yard([-3, 0, 0, 1.2, -6, -3], [0, 3, 0, 2.4, -6, -3]);
  for (const suit of CALLABLE)
    for (const x of [-0.6, -0.3, 0, 0.3]) {
      const b = body(suit, x, 0, 0);
      const ys: number[] = [0];
      play(b, 60, 2, run(0.35, -1), {}, () => ys.push(b.pos.y));
      const most = Math.max(...ys.map((y, i) => y - ys[Math.max(0, i - 6)]));
      assert.ok(most < 1.3, `${suit} at ${x}: ${most} m at once`);
    }
  yard([150, 154, 0, 18, -150, 150]);
  const b = body('marine', 149.6, 17.8, 0);
  b.airT = 1;
  play(b, 60, 1, run(1, 0));
  assert.ok(b.pos.y < 14 || b.grounded, String(b.pos.y));
});
