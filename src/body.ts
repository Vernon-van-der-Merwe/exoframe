/**
 * How a body moves, on foot and in every suit. People and bots both go through `stepBody`, so they play by the same
 * rules. Pure: keys come in as `Controls`, and what happened comes out as `moments`.
 */
import * as THREE from 'three';
import { FOOT, SIZES, SLAM, SUIT_UP, SUITS, type Flight, type SuitDef, type SuitId } from './suits.ts';
import { contact, current, GRAVITY, groundWithin, launch, moveAndCollide, padAt, roomAt, wallBeside, type Wall } from './world.ts';
import { FIELD, heavyAt } from './rules.ts';
import type { Move } from './moves.ts';

/** What a player or a bot wants to do. Presses last for one call; everything else is held. */
export interface Controls {
  /** which way to go over the ground: up to 1 long, shorter to go slower */
  wish: THREE.Vector3;
  /** which way flying flat out goes */
  look: THREE.Vector3;
  /** jump key held, and just pressed */
  up: boolean;
  jump: boolean;
  /** sprint key held */
  fast: boolean;
  /** slide and dash key just pressed, and held */
  burst: boolean;
  low?: boolean;
  /** jump at this speed instead of the usual, for bots that know how high they have to go */
  hop?: number;
}

export const controls = (): Controls => ({ wish: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), up: false, jump: false, fast: false, burst: false });

/** Something that just happened, for sounds and effects. */
export type Moment =
  | 'jump' | 'doubleJump' | 'wallRun' | 'wallKick' | 'climb' | 'slide' | 'dash' | 'takeoff' | 'cut' | 'spent' | 'land' | 'slam' | 'pad';

export function newBody() {
  return {
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    suit: 'marine' as SuitId,
    /** how much of the suit is on, from 0 when called to 1, where it stays. Until then it moves as on foot */
    suitT: 1,
    armor: 0,
    energy: 100,
    /** seconds of Overdrive left */
    overT: 0,
    grounded: false,
    thrusting: false,
    move: 'none' as Move,
    /** what happened during the last step, and how fast it was falling when it landed */
    moments: [] as Moment[],
    fell: 0,
    /** how far the last step moved it up, or down when negative, to follow stairs */
    rose: 0,
    /** seconds since it last stood on something */
    airT: 0,
    /** jumps used since then */
    jumps: 0,
    /** seconds for which an early press of jump, or of slide and dash, still counts */
    jumpAsk: 0,
    burstAsk: 0,
    /** seconds left of being thrown by a blast, when it can hardly steer */
    thrown: 0,
    /** seconds left of flying off a launch pad. Nothing steers it until it lands, or jumps or dashes out */
    ride: 0,
    /** a short move that is over at once but shown for a moment */
    mark: 'none' as Move,
    markT: 0,

    // On foot
    /** seconds of slide left, and until the next one gives a push */
    slideT: 0,
    slideRest: 0,
    /** seconds of wall run left; above 0 only while running. The wall's direction, and seconds since it was there */
    wallT: 0,
    wallN: new THREE.Vector3(),
    /** which curve that wall is part of; 0 for a straight one */
    wallCurve: 0,
    /** how fast a run is pulled to its wall. Round a tight curve that has to be more */
    wallPull: 1,
    /** how fast that run goes along the wall */
    wallPace: 0,
    wallGap: 0,
    /** seconds left in which jump still kicks off the wall just touched */
    wallGrace: 0,
    /** the last wall run along: direction, place and the height it was left at */
    lastWall: { x: 0, z: 0, at: 0, y: 0, curve: 0 },
    /** seconds left to finish a climb, the height it ends at and the speed it carries over the edge */
    climbT: 0,
    climbTop: 0,
    climbSpeed: 0,
    /** how fast it was going until just now, for what comes over an edge after a wall stopped it */
    came: 0,

    // In a suit
    flying: false,
    /** thrusters were cut on purpose, so held keys do not light them again */
    cut: false,
    /** ran out of energy in the air: held keys do not light the thrusters again until it has landed */
    dry: false,
    /** holds what is left of a dash, how long until the next, and the speed it goes back to */
    dashT: 0,
    dashRest: 0,
    dashKeep: 0,
    /** what it is up against: -1 or 1 away from a wall, -1 down from a roof, going back to 0 in a tenth of a second */
    blocked: { x: 0, y: 0, z: 0 },
    /** the same for a round wall: which way it faces, and how much is left of it, from 1 to 0 */
    curb: { x: 0, z: 0, left: 0 },
  };
}
export type Body = ReturnType<typeof newBody>;

/** Ends everything a body was in the middle of, for a respawn or when it loses its suit. */
export function settle(b: Body) {
  b.slideT = b.wallT = b.wallGrace = b.climbT = b.dashT = b.ride = b.thrown = b.jumpAsk = b.burstAsk = b.markT = b.airT = b.jumps = b.came = 0;
  b.lastWall.x = b.lastWall.z = b.lastWall.curve = 0;
  b.flying = b.cut = b.dry = b.thrusting = false;
  b.move = 'none';
}

/** Adds the next pieces of a called suit, and the armour that comes with them. Returns true at the moment it is complete. */
export function suitUp(b: Body, dt: number) {
  if (b.suitT >= 1) return false;
  const on = Math.min(dt / SUIT_UP, 1 - b.suitT);
  b.suitT += on;
  b.armor += SUITS[b.suit].armor * on;
  if (b.suitT < 0.9999) return false;
  b.suitT = 1;
  b.energy = 100;
  return true;
}

/** Throws a body. A suit going at full weight barely notices. */
export function shove(b: Body, v: THREE.Vector3, mul = 1) {
  if (b.suit === 'bastion' && Math.hypot(b.vel.x, b.vel.z) > SUITS.bastion.speed * 1.2) mul *= 0.3;
  b.vel.set(b.vel.x + v.x * mul, Math.max(0, b.vel.y) + v.y * mul, b.vel.z + v.z * mul);
  b.grounded = false;
  b.slideT = b.dashT = b.ride = b.wallT = b.climbT = 0;
  b.thrown = 0.45;
}

/** Longest single step. Slow computers take several per frame, so everyone jumps, runs and flies equally far. */
const STEP = 1 / 120;

export function stepBody(b: Body, c: Controls, dt: number) {
  b.moments.length = 0;
  b.rose = 0;
  if (c.jump) b.jumpAsk = FOOT.early;
  if (c.burst) b.burstAsk = FOOT.early;
  const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
  for (let i = 0; i < n; i++) tick(b, c, dt / n);
}

/**
 * Turns and changes speed over the ground. Speed above `top` is not cut off but lost at `bleed`, and turning by less than
 * a quarter keeps speed, so momentum can be steered. All in m/s and m/s².
 */
export function steer(v: THREE.Vector3, wish: THREE.Vector3, top: number, push: number, brake: number, bleed: number, h: number) {
  const speed = Math.hypot(v.x, v.z);
  const want = Math.min(1, Math.hypot(wish.x, wish.z));
  if (want < 0.01) {
    const k = speed > 0 ? Math.max(0, speed - Math.max(brake, speed > top ? bleed : 0) * h) / speed : 0;
    v.x *= k;
    v.z *= k;
    return;
  }
  // Asking for less than full speed is asking to slow down
  const most = Math.max(top * want, speed - (want < 0.99 ? push : bleed) * h);
  const tx = (wish.x / want) * most - v.x;
  const tz = (wish.z / want) * most - v.z;
  const far = Math.hypot(tx, tz);
  const k = far > push * h ? (push * h) / far : 1;
  const onward = v.x * wish.x + v.z * wish.z > 0;
  v.x += tx * k;
  v.z += tz * k;
  const now = Math.hypot(v.x, v.z);
  const keep = Math.min(speed, most);
  const to = onward && now < keep ? keep : Math.min(now, most);
  if (now > 0) {
    v.x *= to / now;
    v.z *= to / now;
  }
}

const toward = (v: number, to: number, by: number) => (Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by);

function show(b: Body, move: Move, seconds: number) {
  b.mark = move;
  b.markT = seconds;
}
/** Moves that a short one is shown over. */
const PLAIN = new Set<Move>(['none', 'cruise', 'hover', 'float', 'glide', 'brake', 'drop', 'charge', 'drift']);

const probe = new THREE.Vector3();

function tick(b: Body, c: Controls, h: number) {
  // Half in a suit still moves as on foot
  const suit = b.suitT < 1 ? 'marine' : b.suit;
  const def = SUITS[suit];
  const heavy = !!heavyAt(b.pos, (b as { id?: string }).id ?? '');
  const v = b.vel;
  b.move = 'none';
  b.thrusting = false;
  for (const t of ['jumpAsk', 'burstAsk', 'thrown', 'ride', 'markT', 'slideRest', 'wallGrace', 'dashRest'] as const) b[t] -= h;
  // Presses during a dash wait for its end
  if (b.dashT > 0) (b.jumpAsk += h), (b.burstAsk += h);
  if (!b.grounded) b.airT += h;
  if (suit !== 'marine') b.slideT = b.wallT = b.climbT = 0;
  else b.flying = false;

  if (b.ride > 0 && (b.jumpAsk > 0 || b.burstAsk > 0)) b.ride = 0;
  if (b.ride > 0) {
    b.move = 'ride';
    v.y -= GRAVITY * h;
  } else if (def.fly) inSuit(b, c, def, def.fly, heavy, h);
  else onFoot(b, c, def, heavy, h);

  const falling = v.y;
  const wasGrounded = b.grounded;
  b.came = Math.max(Math.hypot(v.x, v.z), b.came - 30 * h);
  // The faster it flies, the higher an edge it is carried over. Hovering up to one, it has to rise by itself
  const lift = b.flying ? Math.max(FOOT.climb.lip, Math.min(SIZES[b.suit].step, Math.hypot(v.x, v.z) * 0.1)) : FOOT.climb.lip;
  b.grounded = moveAndCollide(b.pos, v, h, SIZES[b.suit], lift);
  b.rose += contact.step;
  b.blocked.x = contact.nx || toward(b.blocked.x, 0, h * 10);
  b.blocked.y = contact.roof ? -1 : toward(b.blocked.y, 0, h * 10);
  b.blocked.z = contact.nz || toward(b.blocked.z, 0, h * 10);
  if (contact.rx || contact.rz) (b.curb.x = contact.rx), (b.curb.z = contact.rz), (b.curb.left = 1);
  else b.curb.left = toward(b.curb.left, 0, h * 10);
  // Onto an edge it was stopped by a moment ago: gets back what the edge took
  const pace = Math.hypot(v.x, v.z);
  const want = Math.hypot(c.wish.x, c.wish.z);
  if (!wasGrounded && contact.step > 0 && want > 0.5 && pace < b.came * 0.95) {
    v.x = (c.wish.x / want) * b.came * 0.95;
    v.z = (c.wish.z / want) * b.came * 0.95;
  }
  // Stairs under a slide speed it up on the way down and slow it down on the way up
  if (b.slideT > 0 && contact.step) {
    const now = Math.hypot(v.x, v.z);
    const next = Math.min(FOOT.slide.top, Math.sqrt(Math.max(0, now * now - 2 * GRAVITY * 0.9 * contact.step)));
    if (now > 0) (v.x *= next / now), (v.z *= next / now);
  }
  // Flying flat out along a floor skims it. Pointing down at it, or easing off, lands
  if (b.grounded && b.flying && c.fast && c.look.y > -0.35 && falling > -9) b.grounded = false;
  if (!b.grounded) {
    if (suit === 'marine' && b.ride <= 0) walls(b, c, heavy, h);
  } else {
    if (!wasGrounded) touchDown(b, c, def, falling);
    b.airT = b.jumps = 0;
    b.flying = b.cut = b.dry = false;
    b.wallT = b.climbT = 0;
    b.lastWall.x = b.lastWall.z = b.lastWall.curve = 0;
    const pad = padAt(b.pos);
    if (pad) {
      b.ride = launch(pad, b.pos, v, h);
      b.grounded = false;
      b.jumps = 1;
      b.slideT = b.dashT = b.jumpAsk = b.burstAsk = 0;
      b.moments.push('pad');
    }
  }

  if (b.markT > 0 && PLAIN.has(b.move)) b.move = b.mark;
  if (b.grounded) b.energy += def.regen * h;
  else if (!b.flying) b.energy += def.regen * 0.15 * h;
  b.energy = b.overT > 0 ? 100 : Math.max(0, Math.min(100, b.energy));
}

function touchDown(b: Body, c: Controls, def: SuitDef, falling: number) {
  const v = b.vel;
  if (falling < -4) {
    b.fell = -falling;
    b.moments.push('land');
  }
  if (b.ride > 0) {
    // Coming off a pad keeps its speed, up to what legs can carry
    b.ride = 0;
    const speed = Math.hypot(v.x, v.z);
    const k = Math.min(1, (def.fly ? def.fly.cruise : FOOT.slide.top) / (speed || 1));
    v.x *= k;
    v.z *= k;
  }
  // Holding the key all the way down slides too
  if (c.low && !def.fly && b.slideT <= 0) b.burstAsk = Math.max(b.burstAsk, 0.02);
  if (b.slideT > 0 || (b.burstAsk > 0 && !def.fly && c.wish.lengthSq() > 0)) {
    // Dropping into a slide turns part of the fall into speed
    const speed = Math.hypot(v.x, v.z);
    const next = Math.min(FOOT.slide.top, speed + Math.max(0, -falling - 6) * 0.3);
    if (speed > 1 && next > speed) (v.x *= next / speed), (v.z *= next / speed);
  }
  if (def.id === 'bastion' && -falling > SLAM.from) {
    show(b, 'slam', 0.4);
    b.moments.push('slam');
    v.x *= 0.35;
    v.z *= 0.35;
  }
}

function jumpOff(b: Body, up: number) {
  b.vel.y = up;
  b.grounded = false;
  b.jumpAsk = 0;
  b.jumps = 1;
  // Too late to jump again off the same edge
  b.airT = FOOT.late;
  b.moments.push('jump');
}
/** Whether it can jump from the ground: it is standing, or only just walked off an edge. */
const footed = (b: Body) => b.grounded || (b.jumps === 0 && b.airT < FOOT.late);

/** Pushes off the wall just touched, keeping the speed along it. Someone who wants to go straight away from it gets further out. */
function kick(b: Body, c: Controls) {
  const { x, z } = b.wallN;
  const v = b.vel;
  const into = v.x * x + v.z * z;
  let ax = v.x - into * x;
  let az = v.z - into * z;
  const along = Math.hypot(ax, az);
  const next = Math.max(along, Math.min(FOOT.top, along + FOOT.wall.gain));
  if (along > 2) (ax *= next / along), (az *= next / along);
  v.set(ax + x * FOOT.wall.out, FOOT.wall.kick, az + z * FOOT.wall.out);
  const away = Math.max(0, Math.min(1, (c.wish.x * x + c.wish.z * z - 0.3) / 0.6));
  if (away > 0) {
    // The same speed, pointed further out
    const whole = Math.hypot(v.x, v.z);
    const out = Math.min(whole, FOOT.wall.out + away * FOOT.wall.aside);
    const on = along > 0.1 ? Math.sqrt(whole * whole - out * out) / Math.hypot(ax, az) : 0;
    v.x = ax * on + x * out;
    v.z = az * on + z * out;
  }
  // Kicks do not add up past the top speed
  const speed = Math.hypot(v.x, v.z);
  if (speed > FOOT.top) (v.x *= FOOT.top / speed), (v.z *= FOOT.top / speed);
  leaveWall(b);
  b.wallGrace = b.jumpAsk = 0;
  b.jumps = 1;
  show(b, 'wallKick', 0.25);
  b.moments.push('wallKick');
}

/** Remembers the wall it is at. */
function faces(b: Body, wall: Wall) {
  b.wallN.set(wall.nx, 0, wall.nz);
  b.wallCurve = wall.curve;
  b.wallPull = wall.curve ? Math.min(4, 1 + Math.max(0, wall.gap) * 60) : 1;
}

/** Whether the wall is on its left or its right, going the way it goes. */
const wallSide = (b: Body): Move => (b.wallN.z * b.vel.x - b.wallN.x * b.vel.z > 0 ? 'wallLeft' : 'wallRight');
const placeOf = (b: Body) => b.wallN.x * b.pos.x + b.wallN.z * b.pos.z;
function leaveWall(b: Body) {
  b.wallT = 0;
  Object.assign(b.lastWall, { x: b.wallN.x, z: b.wallN.z, at: placeOf(b), y: b.pos.y, curve: b.wallCurve });
}

// ---- on foot

function onFoot(b: Body, c: Controls, def: SuitDef, heavy: boolean, h: number) {
  const v = b.vel;
  const gravity = GRAVITY * (heavy ? FIELD.gravity : 1);
  const g = def.grip;
  const moving = c.wish.lengthSq() > 0;

  if (b.climbT > 0) {
    b.climbT -= h;
    const left = b.climbTop + 0.02 - b.pos.y;
    if (left > 0 && b.climbT > 0) {
      v.set(-b.wallN.x * 0.5, Math.min(FOOT.climb.speed, left / h), -b.wallN.z * 0.5);
      b.move = 'climb';
      return;
    }
    b.climbT = 0;
    if (left <= 0.01) {
      // Over the edge with most of the speed it came with, the way it wants to go
      const into = -(b.wallN.x * c.wish.x + b.wallN.z * c.wish.z);
      const len = Math.hypot(c.wish.x, c.wish.z);
      if (into > len * 0.3) v.set(c.wish.x / len, 0, c.wish.z / len).multiplyScalar(b.climbSpeed);
      else v.set(-b.wallN.x * b.climbSpeed, 0, -b.wallN.z * b.climbSpeed);
      show(b, 'mantle', 0.2);
    }
  }

  if (b.wallT > 0) {
    b.wallT -= h;
    const w = FOOT.wall;
    // Its own direction along the wall, whichever way that is
    const s = Math.sign(-b.wallN.z * v.x + b.wallN.x * v.z) || 1;
    const ax = -b.wallN.z * s;
    const az = b.wallN.x * s;
    const speed = Math.abs(-b.wallN.z * v.x + b.wallN.x * v.z);
    const next = speed < w.speed ? Math.min(w.speed, speed + w.accel * h) : speed - w.bleed * h;
    if (b.jumpAsk > 0) return kick(b, c);
    if (b.wallT > 0 && speed > w.min * 0.7 && ax * c.wish.x + az * c.wish.z > 0.2 && !heavy) {
      b.wallPace = next;
      v.set(ax * next - b.wallN.x * b.wallPull, v.y - w.gravity * h, az * next - b.wallN.z * b.wallPull);
      b.move = wallSide(b);
      return;
    }
    leaveWall(b);
    b.wallGrace = 0.2;
  }

  // ---- slide
  const speed = Math.hypot(v.x, v.z);
  if (b.burstAsk > 0 && b.slideT <= 0 && b.grounded && !heavy && (moving || speed > 4)) {
    const s = FOOT.slide;
    const next = Math.max(speed, Math.min(s.top, Math.max(speed, def.speed) + (b.slideRest <= 0 ? s.push : 0)));
    if (moving) v.set(c.wish.x, v.y, c.wish.z).multiply(probe.set(1 / Math.hypot(c.wish.x, c.wish.z), 1, 1 / Math.hypot(c.wish.x, c.wish.z)));
    else v.set(v.x / speed, v.y, v.z / speed);
    v.x *= next;
    v.z *= next;
    b.slideT = s.seconds;
    b.slideRest = s.rest;
    b.burstAsk = 0;
    b.moments.push('slide');
  }
  // Off an edge a jump ends the slide, unless it is about to land and can jump out of it
  if (b.slideT > 0 && b.jumpAsk > 0 && !footed(b) && !groundWithin(b.pos, Math.max(0, -v.y * 0.09), SIZES[b.suit])) b.slideT = 0;
  if (b.slideT > 0) {
    if (b.jumpAsk > 0 && footed(b)) {
      b.slideT = 0;
      jumpOff(b, def.jump);
      show(b, 'slideJump', 0.3);
    } else {
      b.slideT -= h;
      const now = Math.hypot(v.x, v.z);
      const next = b.grounded ? now - FOOT.slide.drag * h : now;
      if (next < FOOT.slide.end || heavy) b.slideT = 0;
      steer(v, moving ? c.wish : probe.set(v.x / (now || 1), 0, v.z / (now || 1)), next, FOOT.slide.turn, 0, FOOT.slide.drag, h);
      if (now > 0) {
        const got = Math.hypot(v.x, v.z) || 1;
        (v.x *= Math.min(1, next / got)), (v.z *= Math.min(1, next / got));
      }
      v.y -= gravity * h;
      return;
    }
  }

  // ---- run and jump
  const top = def.speed * (c.fast ? def.sprint : 1) * (heavy ? FIELD.speed : 1);
  const push = (b.grounded ? g.accel : g.air) * (b.thrown > 0 ? 0.2 : 1);
  steer(v, c.wish, top, push, b.thrown > 0 ? 1 : b.grounded ? g.brake : g.airBrake, heavy ? 40 : b.grounded ? g.bleed : g.airBleed, h);
  v.y -= gravity * h;
  if (b.jumpAsk > 0) {
    if (footed(b)) jumpOff(b, c.hop ?? def.jump);
    else if (b.wallGrace > 0) kick(b, c);
    // Just above the ground, the press waits for the landing
    else if (b.jumps < 2 && !heavy && !(v.y < 0 && groundWithin(b.pos, -v.y * 0.09, SIZES[b.suit]))) {
      v.y = def.jump;
      b.jumps = 2;
      b.jumpAsk = 0;
      // The second jump can change direction
      if (moving) steer(v, c.wish, Math.max(top, 4), 260, 0, 0, 1 / 60);
      show(b, 'doubleJump', 0.3);
      b.moments.push('doubleJump');
    }
  }
}

/** Starts and ends wall runs and climbs, after moving. */
function walls(b: Body, c: Controls, heavy: boolean, h: number) {
  const v = b.vel;
  if (b.climbT > 0) return;
  const w = FOOT.wall;
  const size = SIZES[b.suit];
  const wall = wallBeside(b.pos, b.wallT > 0 ? 0.6 : 0.3, size);
  if (b.wallT > 0) {
    // A door or a window in the wall does not end the run, but its corner does
    const on = wall && (wall.curve ? wall.nx * b.wallN.x + wall.nz * b.wallN.z > 0.9 : wall.nx === b.wallN.x && wall.nz === b.wallN.z);
    b.wallGap = on ? 0 : b.wallGap + h;
    // Round a curve, the way along it keeps turning
    if (on && wall.curve) {
      faces(b, wall);
      // The pull to the wall is no push along it
      const pace = -wall.nz * v.x + wall.nx * v.z;
      const more = pace - Math.sign(pace) * b.wallPace;
      if (Math.abs(pace) > b.wallPace) (v.x += wall.nz * more), (v.z -= wall.nx * more);
    }
    if (b.wallGap < w.gap) return;
    leaveWall(b);
    b.wallGrace = 0.2;
    return;
  }
  if (climbs(b, c, wall, heavy) || !wall) return;
  const into = -(wall.nx * c.wish.x + wall.nz * c.wish.z);
  const { nx, nz } = wall;
  const along = Math.abs(-nz * v.x + nx * v.z);
  const last = b.lastWall;
  const same = wall.curve ? last.curve === wall.curve : last.x === nx && last.z === nz && Math.abs(last.at - (nx * b.pos.x + nz * b.pos.z)) < 0.5;
  // Close enough to kick off, even without running along it. The same wall again only from lower down, or it would be a ladder
  if (wall.gap < 0.1 && !(same && b.pos.y > last.y - 0.5)) {
    b.wallGrace = 0.2;
  }
  faces(b, wall);
  if (heavy || b.thrown > 0 || along < w.min || into > 0.85 || into < -0.35 || b.airT < 0.08 || v.y < -13 || (same && b.pos.y > last.y - 2.5)) return;
  if (groundWithin(b.pos, 0.35, size)) return;
  const s = Math.sign(-nz * v.x + nx * v.z);
  if (s * (-nz * c.wish.x + nx * c.wish.z) < 0.3) return;
  // Not on a post or the last bit of a wall, which it would only trip over
  const on = wallBeside(probe.set(b.pos.x - nz * s * w.length, b.pos.y, b.pos.z + nx * s * w.length), wall.curve ? w.round : 0.6, size);
  if (!on || (wall.curve ? on.curve !== wall.curve : on.nx !== nx || on.nz !== nz)) return;
  b.wallT = w.seconds;
  b.wallPace = Infinity;
  b.wallGap = 0;
  b.slideT = 0;
  b.jumps = 1;
  // A run into the wall at a slant keeps most of its speed along it
  const speed = Math.max(along, Math.min(b.came * 0.95, FOOT.top));
  v.set(-nz * s * speed, v.y < -3 ? 0.5 : Math.min(w.rise + 1.5, Math.max(w.rise, v.y)), nx * s * speed);
  b.move = wallSide(b);
  b.moments.push('wallRun');
}

/** Starts a climb onto an edge in front that hands can reach. Edges lower than the hips are not walls to run along. */
function climbs(b: Body, c: Controls, wall: Wall | undefined, heavy: boolean) {
  const size = SIZES[b.suit];
  const high = wall && wall.gap < 0.1;
  const ledge = high ? wall : wallBeside(b.pos, 0.1, size, size.step + 0.01);
  if (!ledge || heavy || b.vel.y < -14) return false;
  const { nx, nz, top } = ledge;
  const reach = top - b.pos.y;
  if (-(nx * c.wish.x + nz * c.wish.z) < (high ? 0.6 : 0.35) || reach < 0.1 || reach > FOOT.climb.reach) return false;
  const over = probe.set(b.pos.x - nx * (size.half + 0.2), top + 0.02, b.pos.z - nz * (size.half + 0.2));
  // Free all the way up, or it would hang under a roof
  if (Math.max(Math.abs(over.x), Math.abs(over.z)) > current.half - size.half || !roomAt(over, size) || !roomAt(b.pos, { ...size, height: reach + size.height + 0.02 })) return false;
  faces(b, ledge);
  b.climbT = 0.6;
  b.climbTop = top;
  b.climbSpeed = Math.min(12, Math.max(5.5, b.came * (high ? 0.85 : 0.95)));
  b.wallGrace = b.slideT = 0;
  b.jumps = 1;
  b.moments.push('climb');
  return true;
}

// ---- in a suit

function inSuit(b: Body, c: Controls, def: SuitDef, f: Flight, heavy: boolean, h: number) {
  const v = b.vel;
  const over = b.overT > 0 ? 1.3 : 1;
  const wishing = c.wish.lengthSq() > 0;
  const loose = b.thrown > 0 ? 0.2 : 1;
  if (heavy) b.flying = false;

  // ---- dash, or cut the thrusters when no direction is held
  if (b.dashT > 0) {
    b.dashT -= h;
    b.thrusting = true;
    b.move = 'dash';
    if (b.dashT > 0) return;
    // Comes out at the speed it went in with
    const speed = Math.hypot(v.x, v.z) || 1;
    v.x *= b.dashKeep / speed;
    v.z *= b.dashKeep / speed;
  }
  if (b.burstAsk > 0 && !heavy) {
    if (wishing) {
      const wall = f.wallDash && wallBeside(b.pos, 0.9, SIZES[b.suit]);
      const cost = f.dash.cost * (wall ? f.wallDash! : 1);
      if ((b.dashRest <= 0 || wall) && b.energy >= cost) {
        const flat = Math.hypot(v.x, v.z);
        const len = Math.hypot(c.wish.x, c.wish.z);
        b.dashKeep = Math.max(def.speed, (flat * Math.max(0, v.x * c.wish.x + v.z * c.wish.z)) / (flat * len || 1));
        const go = Math.max(f.dash.speed, b.dashKeep * 1.25);
        v.set((c.wish.x / len) * go, 0, (c.wish.z / len) * go);
        b.dashT = f.dash.seconds;
        b.dashRest = f.dash.seconds + f.dash.rest;
        b.energy -= cost;
        b.burstAsk = 0;
        b.move = 'dash';
        b.thrusting = true;
        b.moments.push('dash');
        return;
      }
    } else if (!b.grounded && !b.cut) {
      b.flying = false;
      b.cut = true;
      b.burstAsk = 0;
      v.y = Math.min(v.y, -8);
      b.moments.push('cut');
    }
  }

  if (b.flying) return fly(b, c, def, f, over, loose, h);

  // ---- on the ground, or falling
  const g = def.grip;
  const top = def.speed * over * (c.fast && (b.grounded || heavy) ? def.sprint : 1) * (heavy ? FIELD.speed : 1);
  steer(v, c.wish, top, (b.grounded ? g.accel : g.air) * loose, (b.grounded ? g.brake : g.airBrake) * loose, heavy ? 40 : b.grounded ? g.bleed : g.airBleed, h);
  if (b.cut && !b.grounded) {
    v.y = Math.max(v.y - GRAVITY * 1.4 * h, -f.dive);
    b.move = 'drop';
  } else {
    v.y -= GRAVITY * (heavy ? FIELD.gravity : f.weight) * h;
    if (!heavy && v.y < -f.fall) v.y = toward(v.y, -f.fall, 40 * h);
    if (!b.grounded && f.weight < 0.6 && v.y < 0 && !heavy) b.move = 'float';
  }
  const speed = Math.hypot(v.x, v.z);
  if (b.grounded && c.fast && speed > def.speed * 1.15) {
    if (def.id === 'bastion') b.move = 'charge';
    if (def.id === 'gyre') b.move = 'drift';
  }
  if (b.jumpAsk > 0) {
    if (footed(b)) return jumpOff(b, c.hop ?? def.jump);
    if (f.wallDash && b.wallGrace > 0) return kick(b, c);
  }
  if (f.wallDash && !b.grounded) {
    const wall = wallBeside(b.pos, 0.3, SIZES[b.suit]);
    if (wall) {
      faces(b, wall);
      b.wallGrace = 0.2;
    }
  }
  // ---- take off: press jump again, or keep a key held out of a jump
  const pressed = b.jumpAsk > 0;
  const held = !b.cut && !b.dry && ((c.up && b.airT > FOOT.late + 0.2) || (c.fast && b.airT > FOOT.late + 0.08));
  if (b.grounded || heavy || !(pressed || held) || b.energy < 6) return;
  b.flying = true;
  b.cut = false;
  b.jumpAsk = 0;
  // Catches a fall, but not all at once
  v.y = Math.max(v.y, Math.min(f.rise * 0.8, v.y + f.catch));
  show(b, 'takeoff', 0.3);
  b.moments.push('takeoff');
}

function fly(b: Body, c: Controls, def: SuitDef, f: Flight, over: number, loose: number, h: number) {
  const v = b.vel;
  const flat = Math.hypot(v.x, v.z);
  b.jumpAsk = 0;
  if (b.energy <= 0) {
    b.flying = b.cut = false;
    b.dry = true;
    b.moments.push('spent');
    return;
  }
  if (c.fast) {
    const to = aimed(c);
    cruise(v, to, f, over * along(to, b.blocked, b.curb), loose, h);
    const climb = v.y / (v.length() || 1);
    b.energy -= f.burn * Math.max(0.25, 1 + 0.7 * climb) * h;
    b.thrusting = true;
    b.move = climb < -0.5 ? 'dive' : 'cruise';
    return;
  }
  // Easing off: carried on by its speed while a direction is held, or flaring to a stop
  const wishing = c.wish.lengthSq() > 0;
  const fast = flat > f.hover * 1.35;
  steer(v, c.wish, f.hover * over, f.turn * loose, f.brake * loose, f.glide, h);
  v.y = toward(v.y, c.up ? f.rise : 0, f.steady * loose * h);
  b.energy -= (fast && wishing ? f.idle * 0.4 : c.up ? f.idle * 1.35 : f.idle) * h;
  b.thrusting = !fast || !wishing;
  b.move = fast ? (wishing ? 'glide' : 'brake') : 'hover';
}

const dir = new THREE.Vector3();
/** Where flying flat out goes: along the view, leaning to a side or upwards when those keys are held. */
function aimed(c: Controls) {
  dir.copy(c.look);
  const len = Math.hypot(dir.x, dir.z) || 1;
  const side = (c.wish.x * -dir.z + c.wish.z * dir.x) / len;
  dir.x += (-dir.z / len) * side * 0.6;
  dir.z += (c.look.x / len) * side * 0.6;
  if (c.up) dir.y += 0.8;
  return dir.normalize();
}

/**
 * Pushing at a wall or a roof goes along it instead, or the push would be spent on the wall. Turns `to` that way and
 * says what share of its speed it can still reach.
 */
function along(to: THREE.Vector3, blocked: Body['blocked'], curb: Body['curb']) {
  const free = (k: 'x' | 'y' | 'z') => (to[k] * blocked[k] < 0 ? 0 : to[k]);
  let x = free('x');
  let z = free('z');
  const into = curb.left > 0 ? x * curb.x + z * curb.z : 0;
  if (into < 0) (x -= curb.x * into), (z -= curb.z * into);
  const left = Math.hypot(x, free('y'), z);
  // Head on there is nowhere to go
  if (left < 0.05) return 1;
  to.set(x, free('y'), z).divideScalar(left);
  return Math.min(1, Math.sqrt(left));
}

/**
 * Flying flat out: speed builds towards cruising speed, diving adds to it and climbing costs it. Turning swings the whole
 * speed round, and hard turns lose some.
 */
export function cruise(v: THREE.Vector3, to: THREE.Vector3, f: Flight, over: number, loose: number, h: number) {
  let speed = v.length();
  const top = f.cruise * over;
  if (speed < 1) v.copy(to).multiplyScalar((speed = Math.max(speed, 0.01)));
  const angle = Math.acos(Math.max(-1, Math.min(1, v.dot(to) / speed)));
  // Slow means nimble: nearly standing still, it can leave any way it likes
  const swing = Math.min(angle, ((f.turn * loose) / Math.max(4, speed)) * h);
  if (angle > 0.0005) {
    const k = swing / angle;
    const s = Math.sin(angle);
    if (s > 0.001) {
      const [p, q] = [Math.sin((1 - k) * angle) / s, Math.sin(k * angle) / s];
      v.multiplyScalar(p / speed).addScaledVector(to, q);
    } else v.divideScalar(speed).add(probe.set(-v.z, 0, v.x).multiplyScalar(0.02));
    v.normalize().multiplyScalar(speed);
  }
  const climb = v.y / speed;
  speed += f.thrust * loose * (speed < top ? 1 - (speed / top) ** 2 : -0.35 * Math.min(1, speed / top - 1)) * h;
  speed -= f.pull * climb * h + swing * f.scrub;
  v.setLength(Math.max(0.5, Math.min(f.dive * over, speed)));
}
