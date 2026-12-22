import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { aimAt, Clip, eyeOf, lengthOf, newLook, pace, pickMoment, SECONDS, Tape, type Aim } from '../src/tape.ts';
import { HITBOX, PROJ, SUIT_ORDER, SUITS } from '../src/suits.ts';
import { rayWorld } from '../src/world.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** High above the arena, so that no wall is in the way. */
const Y = 200;
const RIFLE = SUITS.marine.weapon.name;

interface State { x?: number; y?: number; z?: number; yaw?: number; pitch?: number; suit?: number; dead?: boolean; hp?: number }
const packet = ({ x = 0, y = Y, z = 0, yaw = 0, pitch = 0, suit = 0, dead = false, hp = 100 }: State) => [x, y, z, yaw, pitch, suit, dead ? 1 : 32, 0, 0, 1, 1, 1, 0, hp];

/** Records people for some seconds: called 60 times a second, with values that change 20 times a second. */
function record(who: Record<string, (t: number) => State | undefined>, seconds: number, happen: (tape: Tape, t: number) => void = () => {}) {
  const tape = new Tape();
  for (let i = 0; i <= seconds * 60; i++) {
    const t = i / 60;
    for (const id in who) {
      const s = who[id](Math.floor(i / 3) / 20);
      if (s) tape.sample(id, id, 0xffffff, t, packet(s));
    }
    happen(tape, t);
  }
  return tape;
}
/** Does something once, at the first frame from `when` on. */
const once = (when: number, f: (tape: Tape, t: number) => void) => {
  let done = false;
  return (tape: Tape, t: number) => {
    if (!done && t >= when - 1e-6) f(tape, t), (done = true);
  };
};
/** The angle between the middle of the picture and a spot. */
function off(clip: Clip, t: number, p: THREE.Vector3) {
  const at = V(0, 0, 0);
  const aim: Aim = { yaw: 0, pitch: 0 };
  const view = clip.camera(t, at, aim);
  const cp = Math.cos(aim.pitch);
  return { view, at, angle: p.clone().sub(at).angleTo(V(-Math.sin(aim.yaw) * cp, Math.sin(aim.pitch), -Math.cos(aim.yaw) * cp)) };
}

test('the record never grows and remembers only the last seconds', () => {
  const tape = new Tape();
  const { bytes } = tape;
  const p = [V(0, 0, 0), V(1, 1, 1)];
  for (let i = 0; i < 60 * 120; i++) {
    for (let n = 0; n < 14; n++) tape.sample(`p${n + (i > 3600 ? 5 : 0)}`, '', 0, i / 60, packet({ x: i / 60 }));
    tape.event('shot', i / 60, 'p1', p, RIFLE);
  }
  assert.equal(tape.bytes, bytes);
  assert.ok(bytes < 400_000, `${bytes} bytes`);
  assert.equal(tape.tracks.length, 10);
  const one = record({ a: (t) => ({ x: t }) }, 30);
  assert.equal(one.look('a', 30 - SECONDS + 0.5, newLook()), true);
  assert.equal(one.look('a', 5, newLook()), false);
  assert.ok(one.between(0, 99).length === 0);
});

test('a copy is not changed by what is recorded afterwards', () => {
  const tape = record({ a: (t) => ({ x: t }) }, 3);
  const copy = new Tape();
  copy.copy(tape);
  const before = newLook();
  copy.look('a', 2, before);
  for (let t = 3; t < 20; t += 1 / 60) tape.sample('a', 'a', 0, t, packet({ x: 500 })), tape.event('slam', t, 'a', [V(0, 0, 0)]);
  const after = newLook();
  assert.equal(copy.look('a', 2, after), true);
  assert.deepEqual(after.pos, before.pos);
  assert.equal(copy.between(0, 99).length, 0);
  assert.ok(Math.abs(copy.until - 3) < 0.03);
});

test('movement and turns sent 20 times a second come out even', () => {
  const tape = record({ a: (t) => ({ x: t * 10, yaw: 3 + t * 2 }) }, 4);
  const w = newLook();
  let x = 0;
  let yaw = 0;
  for (let t = 1; t < 3; t += 1 / 60) {
    assert.ok(tape.look('a', t, w));
    if (t > 1) {
      const v = (w.pos.x - x) * 60;
      const turned = Math.atan2(Math.sin(w.yaw - yaw), Math.cos(w.yaw - yaw)) * 60;
      assert.ok(v > 7.5 && v < 12.5, `${v} m/s`);
      assert.ok(turned > 1.4 && turned < 2.6, `${turned} rad/s`);
    }
    x = w.pos.x;
    yaw = w.yaw;
  }
});

test('a respawn does not slide across the arena', () => {
  const tape = record({ a: (t) => (t < 1 ? { x: 0 } : t < 2 ? { x: 0, dead: true } : { x: 80 }) }, 4);
  const w = newLook();
  for (let t = 0.2; t < 3.8; t += 0.01) {
    assert.ok(tape.look('a', t, w));
    assert.ok(w.pos.x < 0.01 || w.pos.x > 79.99, `${w.pos.x} at ${t}`);
  }
  assert.ok(Math.abs(tape.aliveSince('a', 3) - 2) < 0.06);
  assert.ok(tape.aliveSince('a', 0.9) < 0.06);
});

test('a killing shot is found, and the crosshair is on the victim when it lands', () => {
  for (const suit of [0, ...SUIT_ORDER.map((_, i) => i)]) {
    // The killer's view is sent late and a little off, and the victim runs across it
    const hit = V(4.1, Y + 1.2, -20);
    const tape = record(
      { k: (t) => ({ yaw: -0.05 - t * 0.02, pitch: 0.03, suit }), v: (t) => ({ x: t * 2, z: -20 }) },
      4,
      once(2.1, (tp, t) => {
        tp.event('shot', t - 0.4, 'k', [V(0, Y + 1.5, 0), V(20, Y, -60)], RIFLE);
        tp.event('shot', t, 'k', [V(0, Y + 1.5, 0), hit], RIFLE);
      }),
    );
    // Word of the kill comes a little before the shot itself
    const m = pickMoment(tape, 'k', 'v', 2.06);
    assert.equal(m.how, 'shot');
    assert.equal(m.weapon, RIFLE);
    assert.ok(Math.abs(m.t - 2.1) < 0.02);
    const clip = new Clip(tape, m, 1.5, 0.5);
    const w = newLook();
    assert.ok(clip.look('v', m.t - 1e-4, w));
    const [half] = HITBOX[w.suit];
    // Well inside the box, as the body fills only its middle
    const seen = off(clip, m.t, V(w.pos.x, m.p.y, w.pos.z));
    assert.equal(seen.view, 'killer');
    assert.ok(seen.angle < Math.atan((half * 0.55) / 20) + 0.002, `${seen.angle} rad off`);
    assert.ok(Math.abs(m.p.x - w.pos.x) <= half + 0.02 && Math.abs(m.p.z - w.pos.z) <= half + 0.02, 'the body is where the shot went');
    clip.look('v', m.t, w);
    assert.ok(w.dead);
    // No jump on the way there
    let last = off(clip, clip.start, m.p).at;
    for (let t = clip.start; t < clip.end; t += 1 / 60) {
      const { at } = off(clip, t, m.p);
      assert.ok(at.distanceTo(last) < 0.5);
      last = at;
    }
  }
});

test('the view stays on the victim when the killer turns away at once', () => {
  const tape = record({ k: (t) => ({ x: Math.max(0, t - 2) * 9, yaw: t < 2 ? 0 : (t - 2) * 6 }), v: () => ({ z: -20 }) }, 4, once(2, (tp, t) => tp.event('shot', t, 'k', [V(0, Y + 1.5, 0), V(0, Y + 1, -20)], RIFLE)));
  const clip = new Clip(tape, pickMoment(tape, 'k', 'v', 2), 1.5, 0.5);
  assert.ok(off(clip, 2.5, V(0, Y + 1, -20)).angle < 0.65);
  assert.ok(off(clip, 2.2, V(0, Y + 1, -20)).angle < 0.3);
});

test('someone else shooting at the same time is not blamed', () => {
  const tape = record(
    { k: () => ({}), o: () => ({ x: 9 }), v: () => ({ z: -20 }) },
    4,
    once(2, (tp, t) => {
      tp.event('shot', t, 'o', [V(9, Y + 1.5, 0), V(0, Y + 1, -20)], 'Other');
      tp.event('shot', t - 0.1, 'k', [V(0, Y + 1.5, 0), V(0, Y + 1, -20)], RIFLE);
      tp.event('shot', t + 0.1, 'k', [V(0, Y + 1.5, 0), V(30, Y + 1, -20)], 'Missed');
    }),
  );
  assert.equal(pickMoment(tape, 'k', 'v', 2).weapon, RIFLE);
});

test('a grenade thrown before turning away is followed to its blast', () => {
  const P = PROJ[2];
  const from = V(0, Y + 1.5, 0);
  const dir = V(0, 0.2, -1).normalize();
  const at = from.clone().addScaledVector(dir, P.speed);
  at.y -= P.gravity / 2;
  const tape = record({ k: (t) => ({ yaw: t < 1.3 ? 0 : 2.5 }), v: () => ({ x: at.x + 1, y: at.y - 0.5, z: at.z }) }, 4, (tp, t) => {
    if (Math.abs(t - 1) < 1e-6) tp.event('launch', t, 'k', [from, dir], '', 2);
    if (Math.abs(t - 2) < 1e-6) tp.event('blast', t, 'k', [at], '', 2);
  });
  const m = pickMoment(tape, 'k', 'v', 2);
  assert.equal(m.how, 'blast');
  assert.equal(m.weapon, SUITS.marine.ability.name);
  assert.ok(m.flight);
  const clip = new Clip(tape, m, 2, 0.5);
  assert.equal(clip.loose.length, 0);
  assert.equal(clip.viewAt(0.9), 'killer');
  const seen = off(clip, m.t, m.p);
  assert.equal(seen.view, 'chase');
  assert.ok(seen.angle < 0.5 && seen.at.distanceTo(at) > 1);
});

test('a slam and a blast of your own are watched from outside', () => {
  const tape = record(
    { k: (t) => ({ suit: 1, yaw: 3, dead: t > 2.6 }), v: () => ({ z: -3 }) },
    4,
    (tp, t) => {
      if (Math.abs(t - 2) < 1e-6) tp.event('slam', t, 'k', [V(0, Y, 0)]);
      if (Math.abs(t - 2.6) < 0.001) tp.event('blast', t, 'k', [V(0.5, Y, 0)], '', 0);
    },
  );
  const slam = new Clip(tape, pickMoment(tape, 'k', 'v', 2), 2, 0.5);
  assert.equal(slam.m.how, 'slam');
  assert.equal(slam.viewAt(slam.m.t), 'outside');
  const own = new Clip(tape, pickMoment(tape, 'k', 'k', 2.6), 2, 0.5);
  assert.equal(own.m.how, 'blast');
  assert.equal(own.viewAt(own.start), 'outside');
  const seen = off(own, own.m.t, V(0, Y + 1, 0));
  assert.ok(seen.angle < 0.3 && seen.at.distanceTo(V(0, Y + 1, 0)) > 2);
});

test('a kill nothing is known about still gives a clip', () => {
  const tape = record({ v: () => ({}) }, 4);
  for (const killer of ['gone', 'v']) {
    const m = pickMoment(tape, killer, 'v', 3);
    assert.equal(m.how, 'unknown');
    const clip = new Clip(tape, m, 2, 0.5);
    assert.ok(clip.start < 3 && clip.end > 3);
    const seen = off(clip, 3, V(0, Y + 1, 0));
    assert.equal(seen.view, 'outside');
    assert.ok(Number.isFinite(seen.angle));
  }
  const empty = new Clip(new Tape(), pickMoment(new Tape(), 'a', 'b', 3), 2, 0.5);
  assert.ok(Number.isFinite(empty.start) && empty.end >= empty.start);
});

test('a clip starts after a respawn, and ends where the record does', () => {
  const tape = record({ k: (t) => ({ z: 20, dead: t < 1.5 }), v: () => ({}) }, 2.2, once(2, (tp, t) => tp.event('shot', t, 'k', [V(0, Y + 1.5, 20), V(0, Y + 1, 0)], RIFLE)));
  const clip = new Clip(tape, pickMoment(tape, 'k', 'v', 2), 2, 1);
  assert.ok(clip.start > 1.5 && clip.start <= clip.m.t - 0.35);
  assert.ok(clip.end <= 2.21);
});

test('slow motion is only around the hit, and its length is known', () => {
  assert.equal(pace(1, 3, true), 1);
  assert.equal(pace(3, 3, false), 1);
  assert.ok(pace(3.1, 3, true) < 0.2);
  assert.equal(pace(4, 3, true), 1);
  const c = { m: { t: 3 }, end: 4 } as Clip;
  assert.ok(Math.abs(lengthOf(c, 1, false) - 3) < 1e-9);
  let t = 1;
  let n = 0;
  for (; t < 4; n++) t += pace(t, 3, true) / 60;
  assert.ok(Math.abs(n / 60 - lengthOf(c, 1, true)) < 0.1);
  assert.ok(n / 60 < 6, `${n / 60}`);
});

test('aiming accounts for the camera moving as it turns', () => {
  for (const suit of SUIT_ORDER) {
    const w = { ...newLook(), suit, pos: V(0, Y, 0) };
    const p = V(3, Y + 4, -9);
    const a = aimAt(w, 1.62, p);
    const d = p.clone().sub(eyeOf(w, 1.62, a.yaw, a.pitch));
    assert.ok(Math.abs(Math.atan2(-d.x, -d.z) - a.yaw) < 0.002);
  }
  assert.ok(rayWorld(V(0, Y, 0), V(0, 0, -1)) > 50);
});
