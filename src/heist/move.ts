/**
 * How spies and guards move, for people and bots alike. Upright spies run, jump, slide, climb and run along walls as
 * everybody in the arena does (body.ts), only slower; the rest is here: crouching through gaps, pipes, beams, lockers.
 * Pure: keys come in as `Want`, what is left is in the `Fighter`.
 */
import * as THREE from 'three';
import { controls, newBody, settle, steer, stepBody, type Body } from '../body.ts';
import { FOOT, SUITS, type Size } from '../suits.ts';
import { boxesNear, fitNear, GRAVITY, groundWithin, moveAndCollide, roomAt, wallBeside } from '../world.ts';
import { heist } from './map.ts';
import { GUARD, SPY } from './numbers.ts';
import { newFighter, type Fighter } from './rules.ts';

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
}
export const newWant = (): Want => ({ wish: new THREE.Vector3(), ahead: 0, yaw: 0, run: false, low: false, jump: false, use: false, slide: false });

export interface Mover {
  f: Fighter;
  body: Body;
  /** on the way between two places that no walking connects, such as onto a pipe or into a locker */
  over?: { from: THREE.Vector3; to: THREE.Vector3; t: number; len: number; hop: number; then: Fighter['how']; on: number };
  /** cannot do a thing for this long */
  daze: number;
  /** seconds until it can take hold of something again */
  rest: number;
  /** shown height, which follows the feet smoothly up stairs */
  lag: number;
}

export function newMover(seat: number): Mover {
  const f = newFighter(seat);
  const body = newBody();
  body.pos = f.pos;
  body.vel = f.vel;
  return { f, body, daze: 0, rest: 0, lag: 0 };
}

export function place(m: Mover, at: ArrayLike<number>, yaw = 0) {
  settle(m.body);
  m.f.pos.set(at[0], at[1], at[2]);
  m.f.vel.set(0, 0, 0);
  Object.assign(m.f, { yaw, look: yaw, pitch: 0, low: false, how: 'foot', on: -1 });
  Object.assign(m, { over: undefined, daze: 0, rest: 0, lag: 0 });
}

const TALL = SPY.tall;
const LOW = SPY.low;
/** How far below a beam the feet of someone under it are. */
export const HANG = SPY.crouched;
const c = controls();
const go = new THREE.Vector3();
const at = new THREE.Vector3();
const still = new THREE.Vector3();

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
export function beamNear(p: THREE.Vector3) {
  return heist.beams.findIndex(({ from: [ax, y, az], to: [bx, , bz] }) => {
    const x = Math.max(Math.min(ax, bx) + 0.5, Math.min(Math.max(ax, bx) - 0.5, p.x));
    const z = Math.max(Math.min(az, bz) + 0.5, Math.min(Math.max(az, bz) - 0.5, p.z));
    const [cx, cz] = ax === bx ? [ax, z] : [x, az];
    const up = y - p.y;
    return Math.hypot(p.x - cx, p.z - cz) < 0.9 && up > 1.3 && up < 3.65 && roomAt(at.set(cx, y - HANG, cz), { ...LOW, height: HANG - 0.02 });
  });
}
export const lockerNear = (p: THREE.Vector3) => heist.lockers.findIndex((l) => l.sides.some(([x, y, z]) => Math.hypot(p.x - x, p.z - z) < 0.95 && Math.abs(p.y - y) < 0.6) || (Math.hypot(p.x - l.at[0], p.z - l.at[2]) < 1.35 && Math.abs(p.y - l.at[1]) < 0.6));

/** An edge or an opening in front that a spy can pull up into, even where there is only room to crawl. */
function ledge(m: Mover, wish: THREE.Vector3) {
  const p = m.f.pos;
  const wall = wallBeside(p, 0.3, LOW, 0.4) ?? wallBeside(p, 0.3, LOW, 1.2);
  if (!wall || -(wall.nx * wish.x + wall.nz * wish.z) < 0.6) return;
  for (let up = 0.6; up <= FOOT.climb.reach; up += 0.1) {
    at.set(p.x - wall.nx * (LOW.half + wall.gap + 0.4), p.y + up, p.z - wall.nz * (LOW.half + wall.gap + 0.4));
    if (!roomAt(at, LOW) || !groundWithin(at, 0.14, { ...LOW, half: 0.1 })) continue;
    return roomAt(p, { ...LOW, height: up + LOW.height }) ? at.toArray() : undefined;
  }
}

/** Stands up where there is room, and lies low where there is not. */
const headroom = (p: THREE.Vector3) => roomAt(p, TALL);

export function stepSpy(m: Mover, w: Want, dt: number) {
  const { f, body: b } = m;
  m.daze -= dt;
  m.rest -= dt;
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
    if (Math.abs(up) > 0.3) f.pos.y = o.from.y + up * Math.min(1, up > 0 ? k * 1.8 : Math.max(0, (k - 0.45) * 1.82));
    f.pos.y += Math.sin(o.t * Math.PI) * o.hop;
    f.vel.subVectors(f.pos, go).divideScalar(Math.max(dt, 1e-4)).clampLength(0, 5);
    if (Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z) > 0.1) turnTo(f, yawTo(o.to.x - o.from.x, o.to.z - o.from.z), dt * 14);
    f.low = !headroom(f.pos);
    if (o.t < 1) return;
    f.pos.copy(o.to);
    f.how = o.then;
    f.on = o.on;
    f.vel.set(0, 0, 0);
    m.over = undefined;
    m.rest = 0.2;
    return;
  }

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
    if (best && (w.use || w.jump || (Math.abs(w.ahead) < 0.4 && best.side > 0.5) || (w.ahead > 0.4 && f.pos.y >= pipe.top - 0.01))) return start(m, best.s, 'foot', -1, 0.1, 4);
    if (w.jump || w.use) return letGo(m, -pipe.pipe[0] * 2.5, -pipe.pipe[1] * 2.5);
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
    if (m.rest <= 0 && (w.jump || w.use || w.slide)) letGo(m);
    return;
  }

  if (f.how === 'hide') {
    f.vel.set(0, 0, 0);
    f.low = false;
    if (m.rest <= 0 && (w.use || w.jump)) start(m, sideOf(f.on, w.yaw), 'foot', -1, 0, 4);
    return;
  }
  if (f.how === 'hold') return;

  // ---- on foot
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
    const beam = w.jump || !b.grounded ? beamNear(f.pos) : -1;
    if (beam >= 0 && (w.jump || f.vel.y > 0)) {
      const { from, to } = heist.beams[beam];
      const x = from[0] === to[0] ? from[0] : Math.max(Math.min(from[0], to[0]) + 0.5, Math.min(Math.max(from[0], to[0]) - 0.5, f.pos.x));
      const z = from[0] === to[0] ? Math.max(Math.min(from[2], to[2]) + 0.5, Math.min(Math.max(from[2], to[2]) - 0.5, f.pos.z)) : from[2];
      return start(m, [x, from[1] - HANG, z], 'hang', beam, 0, 6);
    }
  }
  const up = (w.jump || !b.grounded) && moving && f.vel.y < 4 ? ledge(m, wish) : undefined;
  if (up && (w.jump || f.low || !headroom(at.fromArray(up)))) return start(m, up, 'foot', -1, 0, 5);

  const high = headroom(f.pos);
  const sliding = b.slideT > 0;
  const low = !high || (w.low && !sliding && !w.slide);
  if (moving) turnTo(f, yawTo(wish.x, wish.z), dt * 13);
  if (!low) {
    const speed = w.run ? SPY.run : SPY.walk;
    const { speed: base } = SUITS.marine;
    c.wish.copy(wish).multiplyScalar(Math.min(1, speed / base));
    c.jump = w.jump;
    c.burst = w.slide && w.run;
    c.low = w.low;
    c.fast = false;
    // No second jump: spies go up by pipes and ledges
    if (!b.grounded) b.jumps = 2;
    stepBody(b, c, dt);
    b.moments.length = 0;
    const now = Math.hypot(f.vel.x, f.vel.z);
    if (now > TOP) (f.vel.x *= TOP / now), (f.vel.z *= TOP / now);
    f.low = b.slideT > 0;
    return;
  }
  settle(b);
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
}
/** The most speed that slides and wall runs give in here, where rooms are small. */
const TOP = 9;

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
