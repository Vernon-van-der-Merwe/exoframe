/**
 * Where the camera sits behind a suit. Pure.
 *
 * It goes out to the shoulder first, then straight back along the line of sight. So however far back it is, the crosshair
 * stays on the same spot, and the camera may come in past anything in its way without disturbing the aim. With a wall
 * beside the suit there is no room out there: then the shoulder swings up, and the camera looks over the suit's head.
 */
import * as THREE from 'three';
import { rayWorld } from './world.ts';
import type { Size } from './suits.ts';

/** Kept clear between the camera and a wall. */
const GAP = 0.25;
/** How many seconds ahead it looks at where the suit is going and turning, to be in before a wall gets there. */
const AHEAD = [0.06, 0.12, 0.18, 0.26, 0.36];
/** Seconds something has to hide the suit before the camera comes in past it, and be gone before it goes back. */
const HIDDEN = { in: 0.08, out: 0.4 };
/** Parts of a suit that should be in view: how far to the side, in half-widths, and how high. */
const PARTS = [[0, 0.8], [-0.7, 0.5], [0, 0.5], [0.7, 0.5], [0, 0.2]];
/** Places for the shoulder to try, from out to the side (0) to straight up (1). */
const LIFTS = [0, 0.33, 0.66, 1];
/**
 * It leaves the usual place when that leaves less than these shares of the way back, or of the way out, where the suit
 * would get in front of the aim. It goes to one with this many metres more behind it.
 */
const CRAMPED = { share: 0.45, out: 0.65, gain: 0.8 };
/**
 * Seconds the usual place has to be free again before the shoulder comes down, and how fast it swings. Slow, because all
 * of this moves the crosshair a little: along a row of walls it stays up instead of coming down between them.
 */
const CALM = { wait: 2.5, up: 5, down: 0.8 };
/** How fast the arm grows again where it was held in: out to the shoulder, which moves the aim, and back. */
const GROW = { side: 2, back: 9 };
/** The suit is as faint as it gets when the camera is this close to its head, and solid from the second distance on. */
const FAINT = { near: 1.7, far: 3 };

export const newArm = () => ({
  /** metres out to the shoulder, and back from there */
  side: 0,
  back: 0,
  /** how far the shoulder has swung up, 0 to 1, where it is going, and for how long the usual place has been free */
  lift: 0,
  to: 0,
  free: 0,
  /** 0 to 1: how sure it is that something hides the suit, and whether it comes in for that */
  veil: 0,
  past: false,
  /** how far back it can be with that thing behind it */
  before: Infinity,
  /** 0 to 1: how much of the view the suit would cover from here, so how faint it should be */
  fade: 0,
});
export type Arm = ReturnType<typeof newArm>;

export interface Rider {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: Size;
  /** how fast the player turns, in radians a second */
  turning: number;
}

const out = new THREE.Vector3();
const behind = new THREE.Vector3();
const from = new THREE.Vector3();
const way = new THREE.Vector3();
const part = new THREE.Vector3();
const shoulder = new THREE.Vector3();
const outThen = new THREE.Vector3();
const behindThen = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const room = { side: 0, back: 0 };
const smooth = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** The way out to the shoulder. Swung up it is as far out, only higher. */
function toShoulder(right: THREE.Vector3, side: number, up: number, lift: number) {
  const usual = Math.atan2(up, side);
  const angle = usual + (Math.PI / 2 - usual) * lift;
  return out.copy(right).multiplyScalar(Math.cos(angle)).setY(Math.sin(angle));
}

/** How far the camera can go from `pivot`: out to the side, and back from there. */
function reach(pivot: THREE.Vector3, out: THREE.Vector3, behind: THREE.Vector3, side: number, back: number) {
  room.side = Math.max(0, Math.min(side, rayWorld(pivot, out) - GAP));
  shoulder.copy(pivot).addScaledVector(out, room.side);
  room.back = Math.max(0, Math.min(back, rayWorld(shoulder, behind) - GAP));
  return room;
}

/** How far back the camera can be before something hides most of the suit, seen from `side` out and `back` back. */
function sight(who: Rider, pivot: THREE.Vector3, right: THREE.Vector3, { side, back }: typeof room) {
  from.copy(pivot).addScaledVector(out, side).addScaledVector(behind, back);
  let hidden = 0;
  let before = Infinity;
  for (const [x, y] of PARTS) {
    part.copy(who.pos).addScaledVector(right, x * who.size.half);
    part.y += y * who.size.height;
    way.subVectors(from, part);
    const far = way.length();
    const hit = rayWorld(part, way.divideScalar(far || 1));
    if (hit >= far) continue;
    hidden++;
    before = Math.min(before, part.addScaledVector(way, hit).sub(pivot).dot(behind) - GAP);
  }
  return hidden > PARTS.length / 2 ? Math.max(0, before) : Infinity;
}

/**
 * Moves the arm on by `dt` and puts the camera in `camera`. `right` and `fwd` are where the player looks, `side`, `up` and
 * `back` where the camera would like to be from `pivot`.
 */
export function moveArm(arm: Arm, who: Rider, pivot: THREE.Vector3, right: THREE.Vector3, fwd: THREE.Vector3, [side, up, back]: [number, number, number], dt: number, camera: THREE.Vector3) {
  const wide = Math.hypot(side, up);
  behind.copy(fwd).negate();

  // Where the shoulder has room: the usual place if it can, or as little further up as helps
  const view = (lift: number) => {
    toShoulder(right, side, up, lift);
    const r = reach(pivot, out, behind, wide, back);
    return r.side < wide * CRAMPED.out ? 0 : Math.min(r.back, sight(who, pivot, right, r));
  };
  const usual = view(0);
  const enough = back * CRAMPED.share;
  arm.free = usual >= enough ? arm.free + dt : 0;
  if (usual < enough) {
    const there = arm.to ? view(arm.to) : usual;
    if (there < enough) {
      let best = Math.max(usual, there) + CRAMPED.gain;
      for (const l of LIFTS) {
        if (!l || l === arm.to) continue;
        const v = view(l);
        if (v <= best) continue;
        arm.to = l;
        best = v;
        if (v >= enough) break;
      }
    }
  } else if (arm.free > CALM.wait) arm.to = 0;
  const swing = arm.to - arm.lift;
  arm.lift += swing * (1 - Math.exp(-(swing > 0 ? CALM.up : CALM.down) * dt));
  if (Math.abs(arm.to - arm.lift) < 0.002) arm.lift = arm.to;

  toShoulder(right, side, up, arm.lift);
  const now = { ...reach(pivot, out, behind, wide, back) };
  // Something that hides the suit, seen from where the camera would be
  const before = sight(who, pivot, right, now);
  const veiled = before < Infinity;
  arm.veil = Math.max(0, Math.min(1, arm.veil + (veiled ? dt / HIDDEN.in : -dt / HIDDEN.out)));
  if (arm.veil === 1) arm.past = true;
  if (arm.veil === 0) arm.past = false;
  if (veiled) arm.before = before;
  const goal = { side: now.side, back: arm.past ? Math.min(now.back, arm.before) : now.back };

  // On the way to a wall it comes in just fast enough to be there in time
  const speed = who.vel.length();
  const pull = { side: 0, back: arm.past ? Math.max(0, arm.back - goal.back) * 8 : 0 };
  way.copy(who.vel).divideScalar(speed || 1);
  const far = speed > 1 ? rayWorld(pivot, way) - who.size.half : 0;
  if (speed > 1 || Math.abs(who.turning) > 0.1) for (const t of AHEAD) {
    from.copy(pivot).addScaledVector(way, Math.max(0, Math.min(far, speed * t)));
    const then = reach(from, outThen.copy(out).applyAxisAngle(UP, who.turning * t), behindThen.copy(behind).applyAxisAngle(UP, who.turning * t), wide, back);
    pull.side = Math.max(pull.side, (arm.side - then.side) / t);
    pull.back = Math.max(pull.back, (arm.back - then.back) / t);
    goal.side = Math.min(goal.side, then.side);
    goal.back = Math.min(goal.back, then.back);
  }
  const step = (k: 'side' | 'back', most: number) => {
    if (arm[k] < goal[k]) arm[k] = Math.min(goal[k], arm[k] + (goal[k] - arm[k]) * (1 - Math.exp(-GROW[k] * dt)) + GROW[k] * 0.002);
    else arm[k] = Math.max(goal[k], arm[k] - pull[k] * dt);
    // Never through a wall, however late that shows
    arm[k] = Math.max(0, Math.min(arm[k], most));
  };
  step('side', now.side);
  // The way back starts from where the shoulder really is, which may still be on its way out
  shoulder.copy(pivot).addScaledVector(out, arm.side);
  step('back', arm.side < now.side - 0.01 ? rayWorld(shoulder, behind) - GAP : now.back);
  camera.copy(shoulder).addScaledVector(behind, arm.back);

  // Close up, or with the line of sight through the suit, it would be in the way
  const { half, height } = who.size;
  const past = Math.max(out.dot(right) * arm.side - half * 0.85, pivot.y + out.y * arm.side - who.pos.y - height);
  const inWay = Math.max(1 - (camera.distanceTo(pivot) - FAINT.near) / (FAINT.far - FAINT.near), 1 - (past + 0.1) / 0.35);
  arm.fade += (smooth(inWay) - arm.fade) * (1 - Math.exp(-14 * dt));
}
