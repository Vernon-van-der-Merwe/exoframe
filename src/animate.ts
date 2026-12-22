/** Brings characters to life from what everyone already knows about a fighter: where they are, where they look and what they are doing. */
import * as THREE from 'three';
import { POSES, type Foot, type Pose, type Rig, type V3 } from './rig.ts';
import type { Move } from './moves.ts';
import { clamp, mix, ramp, reach, smooth, standUp, stepFeet, wrap, type Walk } from './legs.ts';
import { wearSuit } from './plates.ts';
import { reloading, SWAPPED, swapping, type Reloading } from './reloads.ts';

export interface Mover {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  thrusting: boolean;
  grounded: boolean;
  /** seconds of slide left, or 0 */
  slideT: number;
  move: Move;
  /** how much of a suit is on, 0 to 1 */
  suitT: number;
  /** how far along a reload is, and on foot which gun is in hand */
  reloadT?: number;
  held?: number;
}

/** What else shows on a body. */
export interface State {
  /** armour left, 0 to 1 */
  armour?: number;
  fort?: boolean;
  over?: boolean;
  /** no dust from heavy feet, for someone cloaked */
  quiet?: boolean;
}

/** Moments other parts of the game may want to hear or see. fighters.ts fills these in. */
export const moments = {
  /** a heavy foot came down */
  step: (_p: THREE.Vector3, _scale: number) => {},
  /** hit the ground after a fall, 0 to 1 hard */
  land: (_p: THREE.Vector3, _scale: number, _hard: number) => {},
  /** a piece of a suit locked on */
  lock: (_p: THREE.Vector3, _color: number, _big: boolean) => {},
  /** a plate broke off */
  shed: (_p: THREE.Vector3, _color: number) => {},
};

const Z = new THREE.Vector3(0, 0, 1);
const v = new THREE.Vector3();
const t = new THREE.Vector3();
const u = new THREE.Vector3();
const o = new THREE.Vector3();
const pole = new THREE.Vector3();
const hipQ = new THREE.Quaternion();
const hipInv = new THREE.Quaternion();
const chestQ = new THREE.Quaternion();
/** This frame's reload. */
let load: Reloading;
const aimQ = new THREE.Quaternion();
const headQ = new THREE.Quaternion();
const chestP = new THREE.Vector3();
const aimP = new THREE.Vector3();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const e = new THREE.Euler();
const walk: Walk = { pos: new THREE.Vector3(), yaw: 0, side: 0, ahead: 0, speed: 0, moving: 0, run: 0, turn: 0, scale: 1, stance: 0 };

const euler = (x: number, y: number, z: number) => e.set(x, y, z, 'YXZ');

/** Seconds to blend into and out of poses: snappy in, softer out. */
const QUICK: Partial<Record<Pose, [number, number]>> = {
  dash: [40, 9], wallKick: [40, 8], doubleJump: [38, 9], slideJump: [30, 8], mantle: [26, 14], takeoff: [26, 7], slam: [45, 6], brake: [20, 7], climb: [22, 14],
  slide: [18, 13], cruise: [9, 7], dive: [8, 7], hover: [8, 9], glide: [7, 7], float: [6, 7], drift: [9, 7], charge: [9, 7], ride: [14, 9], carry: [9, 16], fly: [9, 8], fort: [16, 9], over: [10, 4],
};

/**
 * Where hands and feet go in each pose, measured from the shoulder and the hip in lengths of the whole limb:
 * outwards, up, and backwards. Hands without an entry stay on the weapon.
 */
type Reach = [out: number, up: number, back: number];
const LEFT_HAND: Partial<Record<Pose, Reach>> = {
  wallLeft: [0.72, 0.1, -0.35], wallRight: [0.45, -0.55, 0.1], climb: [-0.1, 0.9, -0.42], mantle: [0.1, -0.7, -0.5],
  dash: [0.45, -0.6, 0.5], cruise: [0.24, -0.92, 0.26], dive: [0.14, -0.97, 0.18], hover: [0.58, -0.68, -0.18], float: [0.8, -0.3, -0.15],
  ride: [0.75, -0.25, 0.15], takeoff: [0.42, -0.86, 0.12], glide: [0.78, -0.5, 0.2], brake: [0.5, -0.12, -0.75], drop: [0.7, -0.25, -0.1],
  slam: [0.35, -0.8, -0.45], charge: [-0.12, -0.42, -0.4], drift: [0.72, -0.55, -0.05], wallKick: [0.62, 0.15, 0.45], doubleJump: [0.75, 0.1, 0.1], slideJump: [0.75, -0.1, 0.35],
  slide: [0.55, -0.72, 0.38], fort: [-0.3, -0.12, -0.75], siege: [0.08, 0.5, -0.4],
};
/** The right hand lets the weapon hang with it: these only turn the whole arm, see `stow`. */
const STOW: Partial<Record<Pose, [pitch: number, yaw: number, share: number]>> = {
  carry: [-0.5, 0.6, 1], cruise: [-1.45, -0.12, 1], dive: [-1.55, -0.05, 1], climb: [-0.95, 0.3, 0.9], mantle: [-0.7, 0.3, 0.8], ride: [-0.55, 0.35, 0.7],
  doubleJump: [-0.35, 0.3, 0.6], slideJump: [-0.3, 0.35, 0.6], takeoff: [-0.6, 0.15, 0.7], slam: [-0.4, 0.1, 0.5], charge: [-0.5, -0.1, 0.7], wallKick: [-0.3, 0.3, 0.5],
};
type Legs = [right: Reach, left: Reach, toeR: number, toeL: number];
const RISE: Legs = [[0.05, -0.72, -0.24], [0.05, -0.93, 0.2], -0.5, -0.9];
const FALL: Legs = [[0.09, -0.86, -0.16], [0.12, -0.93, 0.12], -0.15, -0.4];
const AIR: Partial<Record<Pose, Legs>> = {
  dash: [[0.08, -0.82, 0.32], [0.08, -0.93, 0.22], -0.9, -0.7], cruise: [[0.03, -0.985, 0.1], [0.04, -0.94, 0.2], -1.25, -1.2], dive: [[0.01, -0.99, 0.06], [0.02, -0.98, 0.1], -1.35, -1.3],
  hover: [[0.1, -0.92, -0.08], [0.12, -0.8, 0.24], -0.45, -0.8], float: [[0.16, -0.72, -0.3], [0.2, -0.84, 0.1], -0.35, -0.7], glide: [[0.08, -0.93, 0.12], [0.14, -0.84, 0.28], -0.9, -1],
  brake: [[0.16, -0.76, -0.52], [0.2, -0.84, -0.36], 0.45, 0.35], drop: [[0.2, -0.88, -0.14], [0.22, -0.9, 0.04], 0.1, 0], takeoff: [[0.07, -0.99, 0.02], [0.09, -0.93, 0.14], -1, -1.1],
  ride: [[0.08, -0.6, -0.42], [0.08, -0.96, 0.2], -0.4, -1], wallKick: [[0.12, -0.62, -0.42], [0.1, -0.93, 0.34], -0.3, -1.1], doubleJump: [[0.09, -0.52, -0.4], [0.1, -0.6, -0.05], -0.35, -0.9],
  slideJump: [[0.06, -0.62, -0.66], [0.08, -0.66, 0.62], 0.2, -1.1], mantle: [[0.12, -0.44, -0.46], [0.06, -0.97, 0.12], -0.1, -0.9],
};
/** How hard the thrusters work in each pose: hands, feet, back. */
const JETS: Partial<Record<Pose, V3>> = {
  cruise: [0.7, 1, 1.25], dive: [0.2, 0.5, 0.7], hover: [0.85, 0.6, 0.5], float: [0.3, 0.3, 0.2], glide: [0.15, 0.25, 0.35], brake: [1.25, 1.15, 0.3], takeoff: [1, 1.5, 1.4],
  dash: [0.6, 0.8, 1.5], drift: [0, 0.6, 0.2], charge: [0, 0, 1], fly: [0, 0.6, 0.7], over: [0.25, 0.4, 0.5], doubleJump: [0, 0, 1.6], slideJump: [0, 0, 0.8], wallKick: [0, 0, 0.7], slide: [0, 0, 0.35], ride: [0, 0, 0.25],
};
const NAMES = POSES as readonly Pose[];

/** Call when a fighter shoots: the weapon jumps, and stays up for a moment. */
export function recoil(avatar: THREE.Object3D, amount = 1) {
  const r = avatar.userData.rig as Rig | undefined;
  if (r) {
    r.recoil = Math.min(2.4, r.recoil + amount);
    r.calm = 0;
  }
}

/** Starts a one-off action, such as a throw. */
export function act(avatar: THREE.Object3D, what: Pose) {
  const r = avatar.userData.rig as Rig | undefined;
  if (r) {
    // One after another, as in a salvo, holds the pose
    r.acts[what] = (r.acts[what] ?? 9) < ACTS[what]![0] ? 0.06 : 0;
    r.calm = 0;
  }
}

/** Jerks a body away from a hit. `x` and `z` are the way the shot was going, in the world; `amount` is 0 to 1. */
export function flinch(avatar: THREE.Object3D, yaw: number, x: number, z: number, amount: number) {
  const r = avatar.userData.rig as Rig | undefined;
  const len = Math.hypot(x, z);
  if (!r || !len) return;
  const push = (amount * 11) / len;
  r.hitX[1] = clamp(r.hitX[1] + (x * Math.cos(yaw) - z * Math.sin(yaw)) * push, -13, 13);
  r.hitZ[1] = clamp(r.hitZ[1] + (-x * Math.sin(yaw) - z * Math.cos(yaw)) * push, -13, 13);
}

/** A spring pulled back to 0, as [position, speed]. Exact enough at any frame rate. */
function spring(s: [number, number], stiff: number, damp: number, dt: number) {
  for (let left = dt; left > 1e-5; left -= 1 / 90) {
    const h = Math.min(left, 1 / 90);
    s[1] += (-stiff * s[0] - damp * s[1]) * h;
    s[0] += s[1] * h;
  }
  return s[0];
}

/** Rises at once and dies away: how strongly an action that began `age` seconds ago shows. */
const fade = (age: number | undefined, hold: number, out: number) => (age === undefined || age > hold + out ? 0 : ramp(age, -0.03, 0.05) * (1 - ramp(age, hold, hold + out)));

const ACTS: Partial<Record<Pose, [hold: number, out: number]>> = { throw: [0.24, 0.26], salvo: [0.5, 0.35], siege: [0.3, 0.45], slug: [0.12, 0.4], lob: [0.22, 0.35], field: [0.42, 0.45] };

/** Poses a character for this frame. `now` is in seconds. */
export function animateAvatar(avatar: THREE.Object3D, who: Mover, now: number, state: State = {}) {
  const r = avatar.userData.rig as Rig | undefined;
  if (!r) return;
  const { bones, rest, dims, style, w } = r;
  const legLen = dims.leg[0] + dims.leg[1];
  const armLen = dims.arm[0] + dims.arm[1];
  const scale = legLen / 0.84;
  const heavy = Math.sqrt(scale);
  // Out of sight for a while, or somewhere else entirely: start afresh
  const first = !r.last || now - r.at > 0.3 || r.last.distanceToSquared(who.pos) > 25;
  r.last ??= who.pos.clone();
  if (first) {
    r.last.copy(who.pos);
    r.vel.set(0, 0, 0);
    r.slow.set(0, 0, 0);
    r.step = 0;
    r.yaw = who.yaw;
  }
  const dt = first ? 0 : clamp(now - r.at, 0, 0.1);
  r.at = now;
  const ease = (rate: number) => 1 - Math.exp(-rate * dt);

  // ---- how it is moving, from its own point of view
  v.subVectors(who.pos, r.last);
  r.last.copy(who.pos);
  // Climbing a step moves the body at once; it catches up smoothly
  if (who.grounded && r.airT === 0) r.step = clamp(r.step - v.y, -0.32, 0.32) * Math.exp(-15 * dt);
  else r.step *= Math.exp(-15 * dt);
  const sin = Math.sin(who.yaw);
  const cos = Math.cos(who.yaw);
  if (dt > 0) {
    v.divideScalar(dt);
    r.vel.lerp(u.set(v.x * cos - v.z * sin, v.y, -v.x * sin - v.z * cos), ease(16));
    r.slow.lerp(r.vel, ease(5));
  }
  const side = r.vel.x;
  const ahead = r.vel.z;
  const speed = Math.hypot(side, ahead);
  const moving = ramp(speed, 0, 1.5 * heavy);
  const run = clamp((speed - 3) / 6, 0, 1);
  const spin = dt > 0 ? clamp(wrap(who.yaw - r.yaw) / dt, -9, 9) : 0;
  r.yaw = who.yaw;
  r.turnLag[0] += (spin - r.turnLag[0]) * ease(8);

  // ---- poses: each has a share between 0 and 1
  for (const n of ['throw', 'salvo', 'siege', 'slug', 'lob', 'field'] as const) {
    const age = r.acts[n];
    if (age !== undefined) r.acts[n] = age + dt;
    w[n] = fade(age, ...ACTS[n]!);
  }
  r.calm += dt;
  const suiting = who.suitT < 1;
  const named = who.move;
  const flying = named === 'cruise' || named === 'dive';
  const want = (n: Pose) =>
    n === 'slide' ? who.slideT > 0 : n === 'fly' ? who.thrusting || flying : n === 'fort' ? !!state.fort : n === 'over' ? !!state.over : n === 'suitUp' ? suiting
      : n === 'carry' ? who.grounded && !r.pieces.length && speed > 9.5 && ahead > 6 && r.calm > 0.6 && who.slideT <= 0 : n === named;
  for (const n of NAMES) {
    if (ACTS[n] || n === 'none') continue;
    const [on, off] = QUICK[n] ?? [16, 10];
    const to = want(n) ? 1 : 0;
    w[n] += (to - w[n]) * ease(to ? on : off);
    if (w[n] < 0.002) w[n] = 0;
  }
  const wall = w.wallLeft + w.wallRight;
  // Firing brings the weapon up out of any pose that puts it away
  const ready = 1 - ramp(r.calm, 0.35, 0.7);

  // ---- leaving and meeting the ground
  if (who.grounded) {
    if (r.airT > 0.1 && !first) {
      r.landT = 0;
      r.landed = clamp(r.fallen / 13, 0.12, 1.25);
      walk.stance = style.stance;
      Object.assign(walk, { yaw: who.yaw, side, ahead, scale, turn: r.turn });
      walk.pos.copy(who.pos);
      standUp(r, walk, 0.05);
      if (r.landed > 0.3 && !state.quiet) moments.land(who.pos, scale, r.landed);
    }
    r.airT = r.fallen = 0;
  } else {
    r.airT += dt;
    r.fallen = Math.max(r.fallen * Math.exp(-3 * dt), -r.vel.y);
  }
  r.landT += dt;
  // Stair steps are too short to count as being in the air
  const up = !who.grounded && (r.airT > 0.07 || r.vel.y > 4.5);
  r.air += ((up ? 1 : 0) - r.air) * ease(up ? 16 : 24);
  if (first) r.air = who.grounded ? 0 : 1;
  const air = r.air;
  const ground = 1 - air;

  // ---- springs: footfalls, landings and hits shake the body and settle
  const stiff = 190 / heavy;
  const dip = spring(r.dip, stiff, 17 / heavy, dt);
  const give = 1 / Math.sqrt(heavy);
  const hitX = spring(r.hitX, 210, 17, dt) * give;
  const hitZ = spring(r.hitZ, 210, 17, dt) * give;
  // The slug throws the whole upper body back; a grenade is wound up and thrown from the hips
  const blast = w.slug * (1 - ramp(r.acts.slug ?? 9, 0.03, 0.4));
  const release = ramp(r.acts.throw ?? 9, 0.05, 0.2);
  r.recoil *= Math.exp((-13 / heavy) * dt);
  // Speeding up leans it in, slowing down leans it back
  const gainX = clamp((side - r.slow.x) * 0.034, -0.4, 0.4) * style.lean;
  const gainZ = clamp((ahead - r.slow.z) * 0.034, -0.36, 0.42) * style.lean;

  // ---- hips
  const hips = bones.hips;
  const steer = clamp(speed > 0.5 ? Math.atan2(-side, Math.abs(ahead) + 0.2) * (ahead < -0.5 ? -1 : 1) : 0, -1.15, 1.15) * 0.62;
  // Standing still, the hips follow the feet until these step round
  const planted = clamp((wrap(r.feet[0].yaw - who.yaw) + wrap(r.feet[1].yaw - who.yaw)) / 2, -0.8, 0.8);
  const slideTurn = clamp(Math.atan2(-side, Math.max(0.2, ahead)), -1.2, 1.2) * w.slide;
  let turnTo = mix(planted, steer, moving) * ground * (1 - wall) * (1 - w.slide) + slideTurn;
  turnTo += w.charge * -0.35 - w.slug * 0.45 + (w.wallRight - w.wallLeft) * 0.15;
  r.turn += (turnTo - r.turn) * ease(13);
  const turn = r.turn;

  const land = r.landT < 1 ? r.landed * (r.landT / style.heft) * Math.exp(1 - r.landT / style.heft) : 0;
  const breath = Math.sin(now * (1.9 / heavy) + rest.head.y * 40);
  const float = style.drift ? Math.sin(now * 1.35 + rest.chest.y * 9) * style.drift : 0;
  // Running drops over each foot and flies between them; walking rises over it
  const step = Math.cos((r.phase - 0.1) * Math.PI * 4);
  const onFoot = moving * ground * (1 - w.slide) * (1 - w.drift);
  const bounce = step * style.bob * mix(-0.5, 1, run) * onFoot;
  const rock = Math.cos((r.phase - 0.14) * Math.PI * 2) * onFoot;
  const squat =
    style.crouch + style.prowl * moving * ground + land * 0.32 * legLen + run * moving * 0.05 * scale * ground + w.slide * 0.44 * scale + w.fort * 0.13 * scale +
    w.slam * 0.42 * scale + w.charge * 0.12 * scale + w.drift * 0.16 * scale + w.siege * 0.08 * scale + w.field * 0.14 * scale + w.slug * 0.1 * scale + w.over * 0.07 * scale * ground + w.throw * 0.06 * scale - dip * scale;
  // A suit builds around someone standing on the ground, then stands up with them inside
  const rise = suiting ? ramp(who.suitT, 0.14, 0.46) : 1;
  const low = (1 - rise) * Math.max(0, rest.hips.y - 0.98);
  hips.position.copy(rest.hips);
  hips.position.x += rock * style.rock;
  // Thrown clear of a suit: starts where its chest was
  r.aux.eject = (r.aux.eject ?? 0) * Math.exp(-7 * dt);
  hips.position.y += r.aux.eject - squat * mix(1, 0.25, air) + bounce + breath * 0.004 * scale + float + r.step * ground - low;

  // Lying into flight: aimed along the way it goes, so looking up while cruising stands it up
  const prone = clamp(style.prone - who.pitch * 0.9, 0, 1.9);
  const flat = w.cruise * prone + w.dive * clamp(prone + 0.35, 0, 1.9);
  let lean =
    ahead * mix(0.012, 0.006, air) + gainZ * mix(1, 0.7, air) + style.hunch * 0.4 + land * 0.2 + w.fort * 0.1 + w.salvo * 0.18 + w.siege * (0.1 - r.recoil * 0.12) + w.charge * 0.42 + w.slam * 0.5 + w.slug * 0.12 - blast * 0.3 + w.over * 0.14 * ground + w.field * 0.2 +
    w.glide * 0.32 - w.brake * 0.5 - w.slide * 0.62 + w.climb * -0.12 + w.mantle * 0.5 + w.slideJump * 0.1 + w.doubleJump * 0.3 + w.takeoff * 0.12 + w.float * -0.1 + w.ride * clamp(r.vel.y * -0.02, -0.25, 0.3) + w.wallKick * 0.15 + w.drift * 0.12;
  lean = clamp(lean + hitZ * 0.3, -0.85, 0.95) * (1 - w.cruise * 0.85 - w.dive * 0.9) + flat;
  lean += w.dash * clamp(ahead * 0.035, -0.55, 0.75);
  const bank = clamp(side * 0.02 - r.turnLag[0] * speed * 0.016, -0.95, 0.95);
  let roll = -clamp(side * 0.012 + gainX * 0.9, -0.4, 0.4) - bank * Math.max(w.cruise, w.glide * 0.8, w.dive * 0.6, w.drift * 0.5, w.hover * 0.35);
  roll += (w.wallRight - w.wallLeft) * 0.42 - w.dash * clamp(side * 0.03, -0.6, 0.6) - hitX * 0.28 + rock * style.rock * 0.5 - w.slide * 0.12;
  hipQ.setFromEuler(euler(-lean, turn, roll));
  hips.quaternion.copy(hipQ);
  // Lying down swings the body round its middle, not round its feet
  hips.position.z += Math.sin(clamp(lean, -1, 1.6)) * 0.1 * legLen * air;

  // ---- chest: faces the target, undoes most of the lean, turns against the hips
  const swing = Math.sin(r.phase * Math.PI * 2) * onFoot;
  const keep = mix(0.45, 0.92, Math.max(w.cruise, w.dive, w.slide * 0.75, w.brake * 0.6));
  const chestPitch = clamp(who.pitch, -1.2, 1.2) * 0.3 * (1 - Math.max(w.cruise, w.dive)) - lean * keep - style.hunch * 0.6 - land * 0.12 + hitZ * -0.75 + blast * 0.22 + w.throw * mix(0.2, -0.28, release) + r.recoil * 0.05 + w.slide * 0.1 - w.climb * 0.1 + w.siege * 0.12 * r.recoil;
  const chestYaw = swing * style.swagger - w.charge * 0.55 - w.slug * 0.5 + w.throw * mix(0.7, -0.6, release) + w.lob * -0.4 - r.recoil * 0.06 + (w.wallRight - w.wallLeft) * -0.12 - w.fort * 0.3 + r.turnLag[0] * 0.02 * ground;
  chestQ.setFromEuler(euler(chestPitch, chestYaw, roll * mix(0.45, 0.95, air) + swing * 0.03 - hitX * 0.7 - rock * style.rock * 0.4));
  hipInv.copy(hipQ).invert();
  bones.chest.quaternion.multiplyQuaternions(hipInv, chestQ);
  chestP.copy(rest.chest).applyQuaternion(hipQ).add(hips.position);

  // ---- head: on the target
  headQ.setFromEuler(euler(clamp(who.pitch, -1.25, 1.25) * 0.88 + hitZ * -0.45, 0, roll * 0.35 - hitX * 0.4));
  q.copy(chestQ).invert();
  const off = chestQ.angleTo(headQ);
  if (off > 1.25) headQ.slerp(chestQ, 1 - 1.25 / off);
  bones.head.quaternion.multiplyQuaternions(q, headQ);

  // ---- reloading and changing guns
  const tucked = 1 - Math.max(w.cruise, w.dive);
  load = reloading(who.reloadT);
  const held = who.held ?? 0;
  if (held !== r.held) {
    r.held = held;
    r.swapT = first ? 9 : 0;
  }
  r.swapT += dt;
  const lowered = swapping(r.swapT);
  const { carbine, piercer } = bones;
  if (carbine) {
    const heavy = r.swapT < SWAPPED ? !held : !!held;
    carbine.scale.setScalar(heavy ? 0.0001 : 1);
    piercer.scale.setScalar(heavy ? 1 : 0.0001);
    bones.slungC.scale.setScalar(heavy ? 1 : 0.0001);
    bones.slungP.scale.setScalar(heavy ? 0.0001 : 1);
    r.aux.up = (r.aux.up ?? 0) + ((heavy ? 1 : 0) - (r.aux.up ?? 0)) * (first ? 1 : ease(16));
    const cell = heavy ? bones.dart : bones.mag;
    const s = load.shown ? 1 : 0.0001;
    cell.scale.setScalar(s);
    cell.position.copy(rest[cell.name]);
    if (heavy) cell.position.z += load.out * 0.22;
    else cell.position.y -= load.out * 0.2;
    bones.breech.rotation.x = load.open * 1.1;
  }

  // ---- weapon: true to where they aim whatever the body does, unless it is put away
  const breathe = breath * 0.004;
  aimQ.setFromEuler(euler(clamp(who.pitch, -1.45, 1.45) + r.recoil * 0.07 + blast * 0.42 + breathe - w.siege * 0.04, -swing * 0.04, swing * 0.02 - r.recoil * 0.02));
  let stow = 0;
  let sp = 0;
  let sy = 0;
  for (const n of NAMES) {
    const s = STOW[n];
    if (!s || !w[n]) continue;
    const k = w[n] * s[2];
    stow += k;
    sp += s[0] * k;
    sy += s[1] * k;
  }
  stow *= 1 - load.busy;
  if (stow > 0.001) {
    q2.setFromEuler(euler(sp / stow, sy / stow - swing * 0.18, -0.12)).premultiply(chestQ);
    aimQ.slerp(q2, Math.min(1, stow) * (1 - ready));
  }
  const busy = load.busy * tucked;
  if (busy || lowered) aimQ.multiply(q2.setFromEuler(euler(busy * (0.2 - load.click * 0.12) - lowered * 1.1, busy * 0.22 + lowered * 0.3, busy * -0.34)));
  bones.aim.quaternion.multiplyQuaternions(q, aimQ);
  bones.aim.position.copy(rest.aim);
  bones.aim.position.y += (Math.abs(swing) * 0.012 + breath * 0.005) * scale;
  bones.aim.position.z += (r.recoil * 0.06 + blast * 0.12) * scale;
  aimP.copy(bones.aim.position).applyQuaternion(chestQ).add(chestP);
  arms(r, armLen, first);

  // ---- legs
  Object.assign(walk, { yaw: who.yaw, side, ahead, speed, moving, run, scale, turn });
  walk.pos.copy(who.pos);
  walk.stance = style.stance * mix(1, 0.62, moving * run) * (1 + w.fort * 0.6 + w.slam * 0.5 + w.siege * 0.3 + w.field * 0.4);
  if (first) {
    standUp(r, walk, 0);
    r.landed = 0;
  }
  let hit: Foot | undefined;
  if (ground > 0.02 && who.grounded) hit = stepFeet(r, walk, dt);
  if (hit && moving > 0.4 && ground > 0.8 && !w.drift) {
    r.dip[1] -= style.thud * (0.5 + run) * (190 / 17) * 0.55 * (1 / scale);
    if (scale > 1.3 && !suiting && !state.quiet) moments.step(hit.p, scale * (0.5 + style.thud * 6));
  }
  legs(r, who, legLen, scale, now, dt, sin, cos);

  jets(avatar, r, now, suiting, !!who.thrusting && !NAMES.some((n) => n !== 'fly' && JETS[n] && w[n] > 0.3));
  r.extra?.(r, dt, load);
  if (r.pieces.length) wearSuit(avatar, r, who, now, dt, state.armour ?? 1, load);
  r.fresh = false;
}

/** Puts the right hand on the weapon, and the left there too unless a pose has other plans for it. */
function arms(r: Rig, armLen: number, first: boolean) {
  const { bones, rest, dims, w } = r;
  // Everything here is measured from the arm's own joint, in the turned space of the weapon
  let share = 0;
  t.set(0, 0, 0);
  const add = (p: Reach, k: number) => {
    share += k;
    t.x += -p[0] * k;
    t.y += p[1] * k;
    t.z += p[2] * k;
  };
  for (const n of NAMES) {
    const p = LEFT_HAND[n];
    if (p && w[n]) add(p, w[n] * (1 - load.busy));
  }
  // Down to the pouch for the next magazine
  if (load.pouch) add([0.12, -0.9, 0.02], load.pouch);
  // Actions follow a path of their own
  const path = (n: Pose, a: Reach, b: Reach, from: number, to: number) => {
    if (!w[n]) return;
    const k = ramp(r.acts[n] ?? 9, from, to);
    const s = w[n] * 3;
    add([mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)], s);
  };
  path('throw', [0.35, 0.72, 0.3], [-0.05, 0.05, -0.95], 0.02, 0.16);
  path('lob', [0.3, -0.3, -0.3], [0.05, 0.08, -0.97], 0, 0.1);
  path('field', [0.25, 0.92, -0.15], [0.5, -0.72, -0.4], 0.14, 0.3);
  const free = Math.min(1, share);
  const held = r.aux.held === 1 && !first && !load.busy && r.swapT > 0.6;
  if (free > 0.002) {
    // From the chest's space into the weapon's
    t.divideScalar(share).multiplyScalar(armLen);
    q2.copy(aimQ).invert();
    u.set(-dims.shoulder[0], 0, 0).applyQuaternion(chestQ).add(chestP);
    v.copy(rest.aim).applyQuaternion(chestQ);
    t.applyQuaternion(chestQ).add(u).add(v).sub(aimP).applyQuaternion(q2);
    t.x += dims.shoulder[0];
    r.aux.held = 0;
  } else r.aux.held = load.busy || r.swapT < 0.6 ? 0 : 1;
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1;
    const n = i ? 'L' : 'R';
    if (held && (!i || r.aux.held)) continue;
    const h = dims.hands[i];
    v.set(h[0], h[1], h[2]);
    // The heavy gun rests on the shoulder, with both hands under it
    if (r.aux.up) v.lerp(u.set(i ? 0.06 : 0.17, i ? 1.33 : 1.31, i ? -0.5 : -0.16), r.aux.up);
    if (i && load.busy && r.cell) {
      u.copy(r.cell);
      if (r.aux.up) u.lerp(o.set(0.13, 1.42, 0.16), r.aux.up);
      u.y -= load.out * 0.2 * r.style.reach;
      v.lerp(u, load.mag);
      u.copy(r.cell);
      u.y += 0.2 * r.style.reach;
      u.z += 0.1 * r.style.reach * (1 + load.pull);
      v.lerp(u, load.bolt);
    }
    v.x -= s * dims.shoulder[0];
    v.y -= dims.shoulder[1];
    v.z -= dims.shoulder[2];
    pole.set(s * -0.6, 1, -0.35);
    if (i && free > 0.002) {
      v.lerp(t, smooth(free));
      pole.set(mix(0.6, -0.5, free), mix(1, 0.7, free), mix(-0.35, -0.6, free));
    }
    reach(bones['arm' + n], bones['fore' + n], dims.arm[0], dims.arm[1], v, pole, -1);
  }
}

/** Legs: on the ground they reach for the planted feet, in the air and on walls they follow the pose. */
function legs(r: Rig, who: Mover, legLen: number, scale: number, now: number, dt: number, sin: number, cos: number) {
  const { bones, dims, w } = r;
  const hips = bones.hips;
  const air = r.air;
  const wall = Math.min(1, w.wallLeft + w.wallRight);
  const speed = Math.hypot(r.vel.x, r.vel.z);
  const body = Math.max(w.slide, w.drift);
  const dirX = speed > 0.3 ? r.vel.x / speed : 0;
  const dirZ = speed > 0.3 ? -r.vel.z / speed : -1;
  const spots = [v, u];
  // The hips sink so that both planted feet can reach the ground
  let top = Infinity;
  r.feet.forEach((f, i) => {
    const p = spots[i];
    const wx = f.p.x - who.pos.x;
    const wz = f.p.z - who.pos.z;
    p.set(wx * cos - wz * sin, f.p.y - who.pos.y + dims.leg[2] + Math.max(0, Math.sin(-f.tip)) * 0.17 * scale + Math.max(0, Math.sin(f.tip)) * 0.06 * scale, wx * sin + wz * cos);
    if (!f.down || air > 0.5) return;
    const out = Math.hypot(p.x - hips.position.x - (i ? -1 : 1) * dims.hip[0], p.z - hips.position.z);
    top = Math.min(top, p.y + Math.sqrt(Math.max(0.09 * legLen * legLen, (legLen * 0.995) ** 2 - out * out)));
  });
  const over = clamp(hips.position.y - top, 0, 0.3 * legLen) * (1 - Math.max(air, body));
  r.aux.sink = (r.aux.sink ?? 0) + (over - (r.aux.sink ?? 0)) * (over > (r.aux.sink ?? 0) ? 0.6 : 0.25);
  hips.position.y -= r.aux.sink;
  // Air poses take the share the ground leaves them; rising and falling fill what no named pose claims
  let named = 0;
  for (const n of NAMES) if (AIR[n]) named += w[n];
  const loose = Math.max(0, 1 - named);
  const falling = ramp(r.vel.y, 5, -6);
  const drag = clamp(r.vel.z * 0.012, -0.12, 0.2) * loose;
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1;
    const n = i ? 'L' : 'R';
    const leg = bones['leg' + n];
    const shin = bones['shin' + n];
    const f = r.feet[i];
    t.copy(spots[i]);
    let tip = f.tip;
    let yaw = wrap(f.yaw - who.yaw);
    if (w.slide > 0.01) {
      // One leg out in front along the way it slides, the other folded under
      const reachOut = i ? 0.45 : 0.78;
      pole.set(dirX * reachOut * legLen + dirZ * -s * 0.1, dims.leg[2] + (i ? 0.1 : 0.03) * scale, dirZ * reachOut * legLen + dirX * s * 0.1);
      t.lerp(pole, w.slide);
      tip = mix(tip, i ? -0.2 : 0.7, w.slide);
      yaw = mix(yaw, r.turn, w.slide);
    }
    if (w.drift > 0.01) {
      // Skating: both feet stay under the body, one ahead, and swing out in turns
      const lead = Math.sin(now * 1.1) * 0.04;
      pole.set(s * 0.24 * scale - dirX * 0.1, dims.leg[2] + 0.03 * scale, s * (-0.24 + lead) * scale);
      t.lerp(pole, w.drift);
      tip = mix(tip, 0, w.drift);
      yaw = mix(yaw, -s * 0.25, w.drift);
    }
    if (wall > 0.01) {
      // Along a wall: soles against it, as wide of the body as the wall is
      const on = w.wallRight > w.wallLeft ? 1 : -1;
      const k = (r.aux.wallPhase ?? 0) + (i ? 0.5 : 0);
      const c = Math.cos(k * Math.PI * 2);
      const lifted = Math.max(0, Math.sin(k * Math.PI * 2));
      const pace = ramp(speed, 1, 6);
      pole.set(on * (0.4 - lifted * 0.2 * pace), 0.3 + (s === on ? -0.06 : 0.24) + lifted * 0.14, -c * 0.44 * pace + (1 - pace) * s * 0.16);
      t.lerp(pole, wall);
      tip = mix(tip, -0.35 * lifted, wall);
      yaw *= 1 - wall;
    }
    if (w.climb > 0.01) {
      const k = Math.sin(now * 13 + (i ? Math.PI : 0));
      pole.set(s * 0.15, 0.42 + k * 0.3, -0.36 + Math.max(0, k) * 0.08);
      t.lerp(pole, w.climb);
      tip = mix(tip, -0.7, w.climb);
    }
    t.sub(hips.position).applyQuaternion(hipInv);
    t.x -= s * dims.hip[0];
    const grip = Math.max(wall, w.climb);
    const hang = air * (1 - grip);
    if (hang > 0.01) {
      pole.set(0, 0, 0);
      let toe = 0;
      const add = (p: Legs, k: number) => {
        const a = p[i] as Reach;
        pole.x += a[0] * s * k;
        pole.y += a[1] * k;
        pole.z += a[2] * k;
        toe += (p[2 + i] as number) * k;
      };
      if (loose) {
        add(RISE, loose * (1 - falling));
        add(FALL, loose * falling);
      }
      for (const m of NAMES) {
        const p = AIR[m];
        if (p && w[m]) add(p, w[m]);
      }
      const all = Math.max(1, loose + named);
      pole.divideScalar(all);
      pole.z += drag;
      if (w.hover || w.float) {
        // Never quite still in the air
        const sway = Math.sin(now * 2.1 + i * 2.4) * 0.035 * (w.hover + w.float);
        pole.z += sway - clamp(r.vel.z * 0.012, -0.14, 0.14) * -1;
        pole.x -= clamp(r.vel.x * 0.014, -0.16, 0.16);
      }
      t.lerp(pole.multiplyScalar(legLen), hang);
      tip = mix(tip, toe / all, hang);
    }
    // Knees follow the foot, half way round from the hips
    const knee = (yaw - r.turn) * 0.5 * (1 - hang);
    pole.set(s * 0.14 - Math.sin(knee), 0, -Math.cos(knee));
    // A leg pointing far forwards needs its knee up rather than out
    if (t.z < -0.3 * legLen) pole.y = 0.6;
    reach(leg, shin, dims.leg[0], dims.leg[1], t, pole);
    // Soles stay level with the ground whatever the leg above them does
    const foot = bones['foot' + n];
    q.copy(hipQ).multiply(leg.quaternion).multiply(shin.quaternion).invert();
    foot.quaternion.setFromEuler(euler(tip, yaw, 0));
    if (wall > 0.01) foot.quaternion.slerp(q2.setFromAxisAngle(Z, (w.wallRight > w.wallLeft ? 1 : -1) * 1.1), wall);
    if (hang > 0.01) foot.quaternion.slerp(q2.copy(hipQ).multiply(foot.quaternion), hang);
    foot.quaternion.premultiply(q);
    if (air > 0.5 || grip > 0.3 || body > 0.5) {
      // Remember where the foot is, so it carries on from there once it is down
      f.down = false;
      t.applyQuaternion(hipQ);
      const x = t.x + hips.position.x + s * dims.hip[0];
      const z = t.z + hips.position.z;
      f.p.set(who.pos.x + x * cos + z * sin, who.pos.y, who.pos.z - x * sin + z * cos);
      f.from.copy(f.p);
      f.k = Math.min(f.k, 0.5);
      f.k0 = 0;
      f.yaw = f.fromYaw = who.yaw + yaw;
    }
  }
  if (wall > 0.01) r.aux.wallPhase = ((r.aux.wallPhase ?? 0) + Math.min(3, speed * 0.216) * dt) % 1;
}

/** Works the thrusters. Every flame of a character is one shape, so a single draw covers them all. */
function jets(avatar: THREE.Object3D, r: Rig, now: number, suiting: boolean, plain: boolean) {
  const flames = avatar.userData.flames as THREE.Object3D | undefined;
  if (!flames) return;
  let hand = 0;
  let foot = 0;
  let back = 0;
  for (const n of NAMES) {
    const p = JETS[n];
    const k = n === 'fly' && !plain ? 0 : r.w[n];
    if (!p || !k) continue;
    hand = Math.max(hand, p[0] * k);
    foot = Math.max(foot, p[1] * k);
    back = Math.max(back, p[2] * k);
  }
  if (suiting) hand = foot = back = 0;
  r.jet = { hand, foot, back };
  flames.visible = hand + foot + back > 0.03;
  if (!flames.visible) return;
  // The right hand holds the weapon, so its thruster only helps when that is put away
  for (const j of r.jets) {
    const power = j.kind === 'hand' && j.bone.parent!.name === 'handR' ? hand * Math.max(r.w.cruise, r.w.dive, r.w.takeoff * 0.6) : r.jet[j.kind];
    const flicker = 0.85 + Math.sin(now * 43 + j.index * 2.1) * 0.18 + Math.sin(now * 71 + j.index) * 0.12;
    const wide = j.size * Math.min(1.25, 0.45 + power * 0.6);
    if (power < 0.03) j.bone.scale.setScalar(0.0001);
    else j.bone.scale.set(wide, j.size * power * flicker, wide);
  }
}
