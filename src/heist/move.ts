/**
 * How spies and guards move, for people and bots alike. Spies run, jump, slide, climb and run along walls as everybody in
 * the arena does (body.ts). The rest is here: prowling, going over things in their way, going up walls (what is at the end
 * of them is in walls.ts), swinging and leaping from beams and pipes, rolling out of a fall, lines from the roof, gaps and lockers.
 * Pure: keys come in as `Want`, what is left is in the `Fighter`.
 */
import * as THREE from 'three';
import { controls, newBody, settle, steer, stepBody, type Body } from '../body.ts';
import { FOOT, SIZES, SUITS, type Size } from '../suits.ts';
import { boxesNear, fitNear, GRAVITY, groundWithin, moveAndCollide, roomAt, wallBeside } from '../world.ts';
import { heist } from './map.ts';
import { GUARD, SPY } from './numbers.ts';
import { corner, crest, FLAT, holds, round, wallAhead, type Way } from './walls.ts';
import { newFighter, STUNTS, type Fighter, type Stunt } from './rules.ts';

/** What a player or a bot wants. Presses last for one call, the rest is held. */
export interface Want {
  /** which way over the ground, up to 1 long */
  wish: THREE.Vector3;
  /** forward and back keys, for going up and down pipes */
  ahead: number;
  /** where they look */
  yaw: number;
  run: boolean;
  low: boolean;
  jump: boolean;
  use: boolean;
  slide: boolean;
  /** takes hold of walls it runs or jumps at. Bots only want that where they mean to go up */
  grip: boolean;
}
export const newWant = (): Want => ({ wish: new THREE.Vector3(), ahead: 0, yaw: 0, run: false, low: false, jump: false, use: false, slide: false, grip: true });

export interface Mover {
  f: Fighter;
  body: Body;
  /** on the way between two places that no walking connects, such as onto a pipe or into a locker */
  over?: { from: THREE.Vector3; to: THREE.Vector3; t: number; len: number; hop: number; then: Fighter['how']; on: number; /** straight along a line */ line?: boolean; /** through these places */ by?: THREE.Vector3[]; /** speed to go on with */ carry?: THREE.Vector3 };
  /** cannot do a thing for this long */
  daze: number;
  /** seconds until it can take hold of something again */
  rest: number;
  /** seconds left of a stunt that is over at once but shown for a moment */
  show: number;
  /** which way the wall they are on faces */
  nx: number;
  nz: number;
  /** how long they have been pushing against a wall, and seconds since they found one too smooth */
  push: number;
  slick: number;
  /** how far they went round a corner with the same key held, and where they looked then: until they look round it too, that key goes on along the wall */
  bend: number;
  bentAt: number;
}

export function newMover(seat: number): Mover {
  const f = newFighter(seat);
  const body = newBody();
  body.pos = f.pos;
  body.vel = f.vel;
  return { f, body, daze: 0, rest: 0, show: 0, nx: 0, nz: 1, push: 0, slick: 9, bend: 0, bentAt: 0 };
}

export function place(m: Mover, at: ArrayLike<number>, yaw = 0) {
  settle(m.body);
  m.f.pos.set(at[0], at[1], at[2]);
  m.f.vel.set(0, 0, 0);
  Object.assign(m.f, { yaw, look: yaw, pitch: 0, low: false, how: 'foot', on: -1, stunt: 'none' });
  Object.assign(m, { over: undefined, daze: 0, rest: 0, show: 0, push: 0, slick: 9, bend: 0 });
}

const TALL = SPY.tall;
const LOW = SPY.low;
const FOOT_HALF = SIZES.marine.half;
/** How far below a beam the feet of someone under it are. */
export const HANG = SPY.crouched;
const c = controls();
const go = new THREE.Vector3();
const at = new THREE.Vector3();
const still = new THREE.Vector3();
const bend = new THREE.Vector3();

const turnTo = (f: Fighter, yaw: number, k: number) => {
  const d = Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw));
  f.yaw += Math.sign(d) * Math.min(Math.abs(d), k);
};
export const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

function start(m: Mover, to: ArrayLike<number>, then: Fighter['how'], on = -1, hop = 0, speed = 5) {
  settle(m.body);
  const goal = new THREE.Vector3(to[0], to[1], to[2]);
  m.over = { from: m.f.pos.clone(), to: goal, t: 0, len: Math.max(0.16, m.f.pos.distanceTo(goal) / speed), hop, then, on };
  m.f.how = 'over';
  m.f.vel.set(0, 0, 0);
  return m.over;
}
const stunt = (m: Mover, s: Stunt, seconds: number) => ((m.f.stunt = s), (m.show = seconds));
/** Goes there by way of some places, at the same speed all along. */
function pass(m: Mover, { to, by }: Way, then: Fighter['how'], speed: number) {
  const o = start(m, to.toArray(), then);
  o.by = [o.from, ...by, o.to];
  o.len = Math.max(0.12, o.by.slice(1).reduce((s, p, i) => s + p.distanceTo(o.by![i]), 0) / speed);
  return o;
}
/** Where somebody is on such a way, `k` from 0 to 1. */
function along(by: THREE.Vector3[], k: number, out: THREE.Vector3) {
  let left = k * by.slice(1).reduce((s, p, i) => s + p.distanceTo(by[i]), 0);
  for (let i = 1; i < by.length; i++) {
    const d = by[i].distanceTo(by[i - 1]);
    if (left <= d || i === by.length - 1) return out.lerpVectors(by[i - 1], by[i], d ? Math.min(1, left / d) : 1);
    left -= d;
  }
  return out;
}
/** Which way the wall faces, for somebody on it of whom only that is known: they look at it. */
export function facing(m: Mover) {
  const [x, z] = [Math.sin(m.f.yaw), Math.cos(m.f.yaw)];
  [m.nx, m.nz] = Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z) || 1];
}
/** Lets go of a beam, a pipe or a line and flies on that way. */
function leap(m: Mover, x: number, z: number, out: number = SPY.leap[0], up: number = SPY.leap[1]) {
  const len = Math.hypot(x, z) || 1;
  letGo(m, (x / len) * out, (z / len) * out);
  m.f.vel.y = up;
  m.body.grounded = false;
  m.rest = 0.22;
  stunt(m, 'leap', 0.5);
}
/** Lets go of whatever it is holding on to. */
export function letGo(m: Mover, vx = 0, vz = 0) {
  if (m.f.how === 'foot') return;
  settle(m.body);
  m.over = undefined;
  m.f.how = 'foot';
  m.f.on = -1;
  m.f.vel.set(vx, 0, vz);
  m.rest = 0.35;
  if (!roomAt(m.f.pos, LOW)) m.f.pos.copy(fitNear(m.f.pos, LOW) ?? m.f.pos);
}

// ---- what is in reach

export const pipeNear = (p: THREE.Vector3) => heist.pipes.findIndex(({ at: [x, y, z], top }) => Math.hypot(p.x - x, p.z - z) < 1 && p.y > y - 0.3 && p.y < top + 0.3);
/** A pipe one can get onto from one of its landings. */
export const pipeFrom = (p: THREE.Vector3) => heist.pipes.findIndex((q) => q.stops.some(([x, y, z]) => Math.hypot(p.x - x, p.z - z) < 0.9 && Math.abs(p.y - y) < 0.7));
/** `flying` is for someone in the air, who gets no higher than their arms reach. */
export function beamNear(p: THREE.Vector3, flying = false) {
  return heist.beams.findIndex(({ from: [ax, y, az], to: [bx, , bz] }) => {
    const x = Math.max(Math.min(ax, bx) + 0.5, Math.min(Math.max(ax, bx) - 0.5, p.x));
    const z = Math.max(Math.min(az, bz) + 0.5, Math.min(Math.max(az, bz) - 0.5, p.z));
    const [cx, cz] = ax === bx ? [ax, z] : [x, az];
    const up = y - p.y;
    return Math.hypot(p.x - cx, p.z - cz) < 0.9 && up > 1.2 && up < (flying ? 2.5 : 3.65) && roomAt(at.set(cx, y - HANG, cz), { ...LOW, height: HANG - 0.02 });
  });
}
export const zipNear = (p: THREE.Vector3) => heist.zips.findIndex(({ from: [x, y, z] }) => Math.hypot(p.x - x, p.z - z) < 3.6 && Math.abs(p.y - y) < 1.6);
export const lockerNear = (p: THREE.Vector3) => heist.lockers.findIndex((l) => l.sides.some(([x, y, z]) => Math.hypot(p.x - x, p.z - z) < 0.95 && Math.abs(p.y - y) < 0.6) || (Math.hypot(p.x - l.at[0], p.z - l.at[2]) < 1.35 && Math.abs(p.y - l.at[1]) < 0.6));

/** An edge or an opening in front that a spy can pull up into, even where there is only room to crawl. */
function ledge(m: Mover, wish: THREE.Vector3) {
  const p = m.f.pos;
  const wall = wallBeside(p, 0.3, LOW, 0.4) ?? wallBeside(p, 0.3, LOW, 1.2);
  if (!wall || -(wall.nx * wish.x + wall.nz * wish.z) < 0.6) return;
  for (let up = 0.6; up <= FOOT.climb.reach; up += 0.1) {
    at.set(p.x - wall.nx * (LOW.half + wall.gap + 0.4), p.y + up, p.z - wall.nz * (LOW.half + wall.gap + 0.4));
    // Not onto the wall round the grounds
    if (Math.max(Math.abs(at.x), Math.abs(at.z)) > heist.half - LOW.half || !roomAt(at, LOW) || !groundWithin(at, 0.14, { ...LOW, half: 0.1 })) continue;
    return roomAt(p, { ...LOW, height: up + LOW.height }) ? at.toArray() : undefined;
  }
}

/** Stands up where there is room, and lies low where there is not. */
const headroom = (p: THREE.Vector3) => roomAt(p, TALL);
/** The body that runs is a little wider than the one that crawls. Standing up needs that room too, or the walls would throw someone out of a gap on the wrong side. */
const UPRIGHT = { ...TALL, half: FOOT_HALF + 0.005 };
function standUp(p: THREE.Vector3) {
  if (roomAt(p, UPRIGHT)) return true;
  if (!headroom(p)) return false;
  const d = UPRIGHT.half - LOW.half + 0.01;
  for (const [x, z] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [d, -d], [-d, d], [-d, -d]]) {
    if (roomAt(at.set(p.x + x, p.y, p.z + z), UPRIGHT)) return p.copy(at), true;
  }
  return false;
}

export function stepSpy(m: Mover, w: Want, dt: number) {
  const { f, body: b } = m;
  m.daze -= dt;
  m.rest -= dt;
  m.show -= dt;
  m.slick += dt;
  if (f.how !== 'foot' && m.show <= 0) f.stunt = 'none';
  b.rose = 0;
  if (m.daze > 0) w = { ...newWant(), low: w.low };
  const { wish } = w;
  const moving = wish.lengthSq() > 0.01;

  if (m.over) {
    const o = m.over;
    o.t = Math.min(1, o.t + dt / o.len);
    const k = o.t * o.t * (3 - 2 * o.t);
    go.copy(f.pos);
    f.pos.lerpVectors(o.from, o.to, k);
    // Up first and then across, or the other way round on the way down, so that nobody goes through an edge
    const up = o.to.y - o.from.y;
    if (o.by) along(o.by, o.t, f.pos);
    else if (o.line) f.pos.lerpVectors(o.from, o.to, o.t);
    else if (Math.abs(up) > 0.3) f.pos.y = o.from.y + up * Math.min(1, up > 0 ? k * 1.8 : Math.max(0, (k - 0.45) * 1.82));
    f.pos.y += Math.sin(o.t * Math.PI) * o.hop;
    f.vel.subVectors(f.pos, go).divideScalar(Math.max(dt, 1e-4)).clampLength(0, o.line || o.carry ? 12 : 5);
    if (o.line && w.jump && o.t > 0.1) return leap(m, f.vel.x, f.vel.z, Math.min(SPY.top, Math.hypot(f.vel.x, f.vel.z)), 3);
    if (o.then === 'wall') turnTo(f, yawTo(-m.nx, -m.nz), dt * 14);
    else if (Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z) > 0.1) turnTo(f, yawTo(o.to.x - o.from.x, o.to.z - o.from.z), dt * 14);
    f.low = !headroom(f.pos);
    if (o.t < 1) return;
    f.pos.copy(o.to);
    f.how = o.then;
    f.on = o.on;
    f.vel.set(0, 0, 0);
    if (o.carry) f.vel.copy(o.carry);
    m.over = undefined;
    m.rest = o.carry ? 0.05 : 0.2;
    return;
  }

  if (f.how === 'wall') return onWall(m, w, dt);

  if (f.how === 'climb') {
    const pipe = heist.pipes[f.on];
    f.vel.set(0, w.ahead * SPY.climb * (w.run ? 1.35 : 1), 0);
    const was = f.pos.y;
    f.pos.y = Math.max(pipe.at[1], Math.min(pipe.top, f.pos.y + f.vel.y * dt));
    f.vel.y = (f.pos.y - was) / Math.max(dt, 1e-4);
    turnTo(f, yawTo(pipe.pipe[0], pipe.pipe[1]), dt * 14);
    f.low = false;
    if (m.rest > 0) return;
    const best = pipe.stops.filter((s) => Math.abs(s[1] - f.pos.y) < 0.8).map((s) => {
      go.set(s[0] - f.pos.x, 0, s[2] - f.pos.z).normalize();
      return { s, side: go.dot(wish) };
    }).sort((p, q) => q.side - p.side)[0];
    // Off sideways where there is something to step onto; the top is a landing of its own
    if (best && (w.use || (Math.abs(w.ahead) < 0.4 && best.side > 0.5) || (w.ahead > 0.4 && f.pos.y >= pipe.top - 0.01))) return start(m, best.s, 'foot', -1, 0.1, 4);
    // Off with a leap, out from the wall unless they want to go some other way
    if (w.jump) return moving && wish.x * pipe.pipe[0] + wish.z * pipe.pipe[1] < 0.5 ? leap(m, wish.x, wish.z) : leap(m, -pipe.pipe[0], -pipe.pipe[1]);
    if (w.use) return letGo(m, -pipe.pipe[0] * 2.5, -pipe.pipe[1] * 2.5);
    if (w.ahead < -0.4 && f.pos.y <= pipe.at[1] + 0.01) letGo(m);
    return;
  }

  if (f.how === 'hang') {
    const { from, to } = heist.beams[f.on];
    const k = from[0] === to[0] ? 2 : 0;
    const speed = (k ? wish.z : wish.x) * SPY.hang;
    const axis = k ? 'z' : 'x';
    const was = f.pos[axis];
    go.copy(f.pos);
    go[axis] = Math.max(Math.min(from[k], to[k]) + 0.5, Math.min(Math.max(from[k], to[k]) - 0.5, was + speed * dt));
    if (roomAt(go, { ...LOW, height: HANG - 0.02 })) f.pos.copy(go);
    f.vel.set(0, 0, 0);
    f.vel[axis] = (f.pos[axis] - was) / Math.max(dt, 1e-4);
    if (Math.abs(speed) > 0.2) turnTo(f, k ? yawTo(0, speed) : yawTo(speed, 0), dt * 8);
    f.low = true;
    if (m.rest > 0) return;
    if (w.use || w.slide) return letGo(m);
    if (!w.jump) return;
    // Across the beam: swing and leap. Otherwise up onto it where there is room, or along it with a leap
    const across = moving ? Math.abs(k ? wish.x : wish.z) : 0;
    if (across > 0.5) return leap(m, wish.x, wish.z);
    const top = at.set(f.pos.x, heist.beams[f.on].top + 0.01, f.pos.z);
    if (roomAt(top, LOW)) return void start(m, top.toArray(), 'foot', -1, 0, 5);
    return moving ? leap(m, wish.x, wish.z) : letGo(m);
  }

  if (f.how === 'hide') {
    f.vel.set(0, 0, 0);
    f.low = false;
    if (m.rest <= 0 && (w.use || w.jump)) start(m, sideOf(f.on, w.yaw), 'foot', -1, 0, 4);
    return;
  }
  if (f.how === 'hold') return;

  // ---- on foot
  if (m.rest <= 0 && (w.use || w.jump)) {
    const zip = zipNear(f.pos);
    if (zip >= 0) {
      const { from, to } = heist.zips[zip];
      const o = start(m, to, 'foot', -1, 0, SPY.zip);
      o.from.fromArray(from);
      o.line = true;
      o.len = o.from.distanceTo(o.to) / SPY.zip;
      o.carry = new THREE.Vector3().subVectors(o.to, o.from).setY(0).setLength(SPY.run * 0.8);
      return stunt(m, 'zip', o.len);
    }
  }
  if (m.rest <= 0 && (w.use || w.jump || (!b.grounded && moving))) {
    const pipe = pipeNear(f.pos);
    const landing = pipe < 0 ? pipeFrom(f.pos) : pipe;
    const { at: [x, y, z], pipe: [px, pz], top } = heist.pipes[Math.max(0, landing)];
    // In the air it is enough to go towards it
    if (landing >= 0 && (w.use || (pipe >= 0 && (w.jump ? !moving || wish.x * px + wish.z * pz > 0.3 : wish.x * px + wish.z * pz > 0.5))))
      return start(m, [x, Math.max(y + 0.3, Math.min(top - 0.1, f.pos.y + (f.pos.y < y + 0.5 ? 0.5 : 0))), z], 'climb', landing, 0, 5);
    if (w.use) {
      const locker = lockerNear(f.pos);
      if (locker >= 0) return start(m, heist.lockers[locker].at, 'hide', locker, 0, 4);
    }
    // In the air hands take what they can reach, unless crouch is held
    const beam = w.jump || (!b.grounded && !w.low) ? beamNear(f.pos, !b.grounded) : -1;
    if (beam >= 0) {
      const { from, to } = heist.beams[beam];
      const x = from[0] === to[0] ? from[0] : Math.max(Math.min(from[0], to[0]) + 0.5, Math.min(Math.max(from[0], to[0]) - 0.5, f.pos.x));
      const z = from[0] === to[0] ? Math.max(Math.min(from[2], to[2]) + 0.5, Math.min(Math.max(from[2], to[2]) - 0.5, f.pos.z)) : from[2];
      return start(m, [x, from[1] - HANG, z], 'hang', beam, 0, 6);
    }
  }
  const up = (w.jump || !b.grounded) && moving && f.vel.y < 4 ? ledge(m, wish) : undefined;
  if (up && (w.jump || f.low || !headroom(at.fromArray(up)))) return start(m, up, 'foot', -1, 0, 5);

  if (m.rest <= 0 && w.grip && !w.low && moving && runUp(m, w, dt)) return;
  const high = headroom(f.pos);
  if (w.run && moving && high && b.grounded && m.rest <= 0 && !w.low) {
    const over = vault(m, wish);
    if (over) return;
  }
  const sliding = b.slideT > 0;
  // In the air crouch only says how to land
  const low = !high || (w.low && !sliding && !w.slide && b.grounded && m.show <= 0) || !standUp(f.pos);
  if (moving) turnTo(f, yawTo(wish.x, wish.z), dt * 13);
  if (!low) {
    const speed = w.run ? SPY.run : SPY.walk;
    const { speed: base } = SUITS.marine;
    c.wish.copy(wish).multiplyScalar(Math.min(1, speed / base));
    c.jump = w.jump;
    c.burst = w.slide && w.run;
    c.low = false;
    c.fast = false;
    // No second jump: spies go up by pipes and ledges
    if (!b.grounded) b.jumps = 2;
    stepBody(b, c, dt);
    if (w.low && b.fell > SPY.roll.from && b.moments.includes('land')) {
      stunt(m, 'roll', SPY.roll.seconds);
      const [x, z] = moving ? [wish.x, wish.z] : [f.vel.x, f.vel.z];
      const len = Math.hypot(x, z);
      if (len > 0.3) (f.vel.x = (x / len) * SPY.run), (f.vel.z = (z / len) * SPY.run);
    }
    b.moments.length = 0;
    if (!b.grounded && w.grip && !w.low && moving && m.rest <= 0 && b.climbT <= 0 && b.wallT <= 0 && f.vel.y > -15 && take(m, wish, 0.14)) return;
    const now = Math.hypot(f.vel.x, f.vel.z);
    if (now > SPY.top) (f.vel.x *= SPY.top / now), (f.vel.z *= SPY.top / now);
    f.low = b.slideT > 0 || m.f.stunt === 'roll';
    const beam = b.grounded ? beamUnder(f.pos) : undefined;
    if (beam && !w.run) balance(f, beam, wish, dt);
    if (m.show <= 0) {
      const is = STUNTS.find((s) => s !== 'none' && s === b.move);
      f.stunt = is ?? (b.slideT > 0 ? 'slide' : !b.grounded && now > SPY.walk * 1.2 ? 'leap' : beam ? 'balance' : 'none');
    }
    return;
  }
  settle(b);
  m.push = 0;
  const tight = !high;
  for (let left = dt; left > 1e-6; left -= 1 / 60) {
    const h = Math.min(left, 1 / 60);
    steer(f.vel, moving ? wish : still, tight ? SPY.crawl * (w.run ? 1.6 : 1) : SPY.sneak, b.grounded ? 40 : 8, b.grounded ? 40 : 2, 30, h);
    f.vel.y -= GRAVITY * h;
    if (w.jump && b.grounded && high) f.vel.y = SUITS.marine.jump * 0.9;
    b.grounded = moveAndCollide(f.pos, f.vel, h, LOW, FOOT.climb.lip);
    w.jump = false;
  }
  f.low = true;
  const beam = b.grounded ? beamUnder(f.pos) : undefined;
  if (beam) balance(f, beam, wish, dt);
  if (m.show <= 0) f.stunt = beam ? 'balance' : 'none';
}

// ---- walls

/** Takes hold of the wall this way leads into, with the speed they come with. */
function take(m: Mover, wish: THREE.Vector3, within: number) {
  const { f, body } = m;
  const wall = wallAhead(f.pos, wish.x, wish.z, within);
  if (!wall) return false;
  if (wall === 'smooth') return (m.slick = 0), false;
  const up = Math.max(f.vel.y, 0);
  const pace = Math.max(Math.hypot(f.vel.x, f.vel.z), body.came);
  settle(body);
  f.pos.copy(wall.at);
  Object.assign(m, { nx: wall.nx, nz: wall.nz, push: 0, rest: 0.12, bend: 0 });
  Object.assign(f, { how: 'wall', on: -1, low: false, stunt: 'none' });
  // A run-up carries on up the wall
  f.vel.set(0, Math.min(SPY.wall.rush, Math.max(up, pace > SPY.walk * 1.1 ? pace * 0.85 : 0)), 0);
  return true;
}
/** Running at a wall goes up it. What is low enough is gone over instead, see `vault`. */
function runUp(m: Mover, w: Want, dt: number) {
  const { f, body } = m;
  if (!w.run || !body.grounded || f.low) return (m.push = 0), false;
  const pace = Math.hypot(f.vel.x, f.vel.z);
  const wall = wallBeside(f.pos, 0.1 + pace * 0.03, SIZES.marine, 1.1);
  const len = w.wish.length();
  if (!wall || -(wall.nx * w.wish.x + wall.nz * w.wish.z) < 0.8 * len || wall.top - f.pos.y <= SPY.vault.high) return (m.push = 0), false;
  m.push += dt;
  // Brushing against it on the way past does not count
  return (pace > SPY.walk || m.push > 0.12) && take(m, w.wish, 0.4);
}
/** Where they want to go, seen from the wall they are on now, see `Mover.bend`. */
function bent(m: Mover, { wish, yaw }: Want) {
  if (!m.bend) return wish;
  if (wish.lengthSq() < 0.01) return (m.bend = 0), wish;
  const way = Math.sign(m.bend);
  const seen = Math.atan2(Math.sin(yaw - m.bentAt), Math.cos(yaw - m.bentAt)) * way;
  const a = way * Math.max(0, Math.abs(m.bend) - Math.max(0, seen));
  if (!a) m.bend = 0;
  return bend.set(wish.x * Math.cos(a) + wish.z * Math.sin(a), 0, wish.z * Math.cos(a) - wish.x * Math.sin(a));
}
/** On a wall: towards it is up, away from it is down, and along it is along it. */
function onWall(m: Mover, w: Want, dt: number) {
  const { f, body: b } = m;
  const { nx, nz } = m;
  const wish = bent(m, w);
  const N = SPY.wall;
  b.grounded = false;
  f.low = false;
  turnTo(f, yawTo(-nx, -nz), dt * 14);
  const up = -(wish.x * nx + wish.z * nz);
  const [tx, tz] = [-nz, nx];
  const side = wish.x * tx + wish.z * tz;
  const fast = w.run ? N.run : N.up;
  if (m.rest <= 0) {
    if (w.jump) return wish.lengthSq() > 0.01 && up < 0.5 ? leap(m, wish.x + nx * 0.35, wish.z + nz * 0.35) : leap(m, nx, nz);
    if (w.slide || w.use) return letGo(m, nx * 1.2, nz * 1.2);
  }
  const goalY = up > 0.3 ? up * fast : up < -0.3 ? up * (w.run ? N.down * 1.6 : N.down) : 0;
  const goalS = Math.abs(side) > 0.3 ? side * fast * N.side : 0;
  // The run-up wears off, everything else answers at once
  f.vel.y += (goalY - f.vel.y) * (1 - Math.exp(-(f.vel.y > goalY && up > 0.3 ? 3.5 : 16) * dt));
  let s = f.vel.x * tx + f.vel.z * tz;
  s += (goalS - s) * (1 - Math.exp(-16 * dt));
  const from = go.copy(f.pos);
  const [wasX, wasY, wasZ] = [from.x, from.y, from.z];
  const fits = (p: THREE.Vector3) => roomAt(p, FLAT) && holds(p, nx, nz);
  for (let left = dt; left > 1e-6; left -= 1 / 60) {
    const h = Math.min(left, 1 / 60);
    if (f.vel.y) {
      if (up > 0.25) {
        const over = crest(f.pos, nx, nz);
        if (over) {
          const o = pass(m, over, 'foot', w.run ? 7.5 : 4.5);
          o.carry = new THREE.Vector3(-nx, 0, -nz).multiplyScalar(w.run ? SPY.walk : 1.5);
          return void stunt(m, 'mantle', o.len);
        }
      }
      at.copy(f.pos).setY(f.pos.y + f.vel.y * h);
      if (at.y <= 0) at.y = 0;
      if (fits(at)) f.pos.y = at.y;
      else {
        // Feet on the ground, or on something that sticks out
        if (f.vel.y < 0) return groundWithin(f.pos, 0.12) ? letGo(m) : void (f.vel.y = 0);
        const way = up > 0.25 && !roomAt(at, FLAT) ? round(f.pos, nx, nz) : undefined;
        if (way) {
          const o = pass(m, way, 'foot', w.run ? 6.5 : 4);
          return void stunt(m, 'climb', o.len);
        }
        f.vel.y = 0;
      }
      if (f.vel.y < 0 && f.pos.y <= 0) return letGo(m);
    }
    if (Math.abs(s) > 0.05) {
      at.set(f.pos.x + tx * s * h, f.pos.y, f.pos.z + tz * s * h);
      if (fits(at)) f.pos.copy(at);
      else if (Math.abs(side) > 0.3) {
        // On round the corner, inwards or outwards
        const d = Math.sign(s);
        const inner = roomAt(at, FLAT) ? undefined : wallAhead(f.pos, tx * d, tz * d, 0.3);
        const next = inner && inner !== 'smooth' ? { to: inner.at, by: [], nx: inner.nx, nz: inner.nz } : !inner ? corner(f.pos, nx, nz, d) : undefined;
        if (next && Math.abs(side) > 0.6) {
          stunt(m, 'climb', pass(m, next, 'wall', w.run ? 4.5 : 2.5).len);
          const turn = yawTo(-next.nx, -next.nz) - yawTo(-nx, -nz);
          Object.assign(m, { nx: next.nx, nz: next.nz, bend: Math.atan2(Math.sin(turn), Math.cos(turn)), bentAt: w.yaw });
          return;
        }
        s = 0;
      } else s = 0;
    }
  }
  if (dt > 0) f.vel.set((f.pos.x - wasX) / dt, f.vel.y && (f.pos.y - wasY) / dt, (f.pos.z - wasZ) / dt);
}

/** The beam somebody stands on. */
const beamUnder = (p: THREE.Vector3) => heist.beams.find(({ from: [ax, , az], to: [bx, , bz], top }) =>
  Math.abs(p.y - top) < 0.05 && p.x > Math.min(ax, bx) - 0.45 && p.x < Math.max(ax, bx) + 0.45 && p.z > Math.min(az, bz) - 0.45 && p.z < Math.max(az, bz) + 0.45);
/** Keeps someone who goes along a beam on the middle of it. */
function balance(f: Fighter, { from, to }: (typeof heist.beams)[number], wish: THREE.Vector3, dt: number) {
  const across = from[0] === to[0] ? 'x' : 'z';
  if (Math.abs(wish[across]) > 0.6 * wish.length()) return;
  const off = from[across === 'x' ? 0 : 2] - f.pos[across];
  f.pos[across] += off * Math.min(1, dt * 8);
  f.vel[across] *= Math.max(0, 1 - dt * 14);
}

/** Over whatever is in the way of someone who runs: across it, or up onto it when there is no other side in reach. */
function vault(m: Mover, wish: THREE.Vector3) {
  const { f } = m;
  const pace = Math.hypot(f.vel.x, f.vel.z);
  if (pace < SPY.walk) return false;
  const len = wish.length();
  const [dx, dz] = [wish.x / len, wish.z / len];
  const wall = wallBeside(f.pos, 0.2 + pace * 0.05, TALL, 0.6);
  if (!wall || -(wall.nx * dx + wall.nz * dz) < 0.75) return false;
  const high = wall.top - f.pos.y;
  if (high < TALL.step || high > SPY.vault.high) return false;
  const carry = new THREE.Vector3(dx, 0, dz).multiplyScalar(Math.max(SPY.run * 0.9, Math.min(pace, SPY.top)));
  const onTop = (d: number) => roomAt(at.set(f.pos.x + dx * d, wall.top + 0.02, f.pos.z + dz * d), LOW) && Math.max(Math.abs(at.x), Math.abs(at.z)) < heist.half - LOW.half;
  for (let d = 1; d <= SPY.vault.far; d += 0.2) {
    if (!onTop(d)) return false;
    if (!roomAt(at.set(f.pos.x + dx * d, f.pos.y + 0.02, f.pos.z + dz * d), TALL)) continue;
    // Down again on the other side, or on through the air where the ground is lower
    const o = start(m, at.toArray(), 'foot', -1, high + 0.1, Math.max(6.5, pace));
    o.carry = carry;
    stunt(m, 'vault', o.len);
    return true;
  }
  if (!onTop(0.9)) return false;
  const o = start(m, at.toArray(), 'foot', -1, 0, 6.5);
  o.carry = carry;
  stunt(m, 'mantle', o.len);
  return true;
}

/** Out of a locker on the side they look at. */
export function sideOf(locker: number, yaw: number) {
  const { at: [x, , z], sides } = heist.lockers[locker];
  const look = (s: ArrayLike<number>) => -Math.sin(yaw) * (s[0] - x) - Math.cos(yaw) * (s[2] - z);
  return look(sides[0]) > look(sides[1]) ? sides[0] : sides[1];
}

/** On a guard's back, wherever that goes. */
export function ride(m: Mover, guard: Fighter) {
  const { f } = m;
  m.over = undefined;
  settle(m.body);
  f.how = 'hold';
  f.stunt = 'none';
  f.on = guard.seat;
  f.low = false;
  f.yaw = guard.yaw;
  f.vel.copy(guard.vel);
  f.pos.set(guard.pos.x + Math.sin(guard.yaw) * 0.72, guard.pos.y + 0.75, guard.pos.z + Math.cos(guard.yaw) * 0.72);
}

export function stepGuard(m: Mover, w: Want, dt: number, slow = 1) {
  const { f, body: b } = m;
  m.daze -= dt;
  m.rest -= dt;
  b.rose = 0;
  const size: Size = GUARD.size;
  for (let left = dt; left > 1e-6; left -= 1 / 60) {
    const h = Math.min(left, 1 / 60);
    steer(f.vel, w.wish, (w.run ? GUARD.run : GUARD.walk) * slow, b.grounded ? 38 : 6, b.grounded ? 44 : 1, 40, h);
    f.vel.y -= GRAVITY * h;
    const was = f.pos.y;
    b.grounded = moveAndCollide(f.pos, f.vel, h, size, 0);
    if (b.grounded) b.rose += f.pos.y - was;
  }
}

/** In a crawl way: between two floors, with no room to sit up. */
export const inDuct = (p: THREE.Vector3) => Math.abs(p.x) < 13 && Math.abs(p.z) < 13 && ((p.y > 3.6 && p.y < 4.8) || (p.y > 8.6 && p.y < 9.8)) && boxesNear(p).length > 0 && !roomAt(p, { ...LOW, height: 1.3 });
