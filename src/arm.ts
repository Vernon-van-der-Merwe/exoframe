/**
 * Where the camera sits behind a suit. Pure.
 *
 * It goes out to the shoulder first, then straight back along the line of sight. So however far back it is, the crosshair
 * stays on the same spot, and the camera may come in past anything in its way without disturbing the aim.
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
/** Coming in past a post, no closer than this. */
const CLOSEST = 1.2;
/** Parts of a suit that should be in view: how far to the side, in half-widths, and how high. */
const PARTS = [[0, 0.8], [-0.7, 0.5], [0, 0.5], [0.7, 0.5], [0, 0.2]];

export const newArm = () => ({
  /** metres out to the shoulder, and back from there */
  side: 0,
  back: 0,
  /** 0 to 1: how sure it is that something hides the suit, and whether it comes in for that */
  veil: 0,
  past: false,
  /** how far back it can be with that thing behind it */
  before: Infinity,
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

/** How far the camera can go from `pivot`: out to the side, and back from there. */
function reach(pivot: THREE.Vector3, out: THREE.Vector3, behind: THREE.Vector3, side: number, back: number) {
  room.side = Math.max(0, Math.min(side, rayWorld(pivot, out) - GAP));
  shoulder.copy(pivot).addScaledVector(out, room.side);
  room.back = Math.max(0, Math.min(back, rayWorld(shoulder, behind) - GAP));
  return room;
}

/**
 * Moves the arm on by `dt` and puts the camera in `camera`. `right` and `fwd` are where the player looks, `side`, `up` and
 * `back` where the camera would like to be from `pivot`.
 */
export function moveArm(arm: Arm, who: Rider, pivot: THREE.Vector3, right: THREE.Vector3, fwd: THREE.Vector3, [side, up, back]: [number, number, number], dt: number, camera: THREE.Vector3) {
  out.copy(right).multiplyScalar(side).setY(up);
  const wide = out.length();
  out.normalize();
  behind.copy(fwd).negate();
  const now = { ...reach(pivot, out, behind, wide, back) };

  // Something that hides the suit, seen from where the camera would be
  from.copy(pivot).addScaledVector(out, now.side).addScaledVector(behind, now.back);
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
  const veiled = hidden > PARTS.length / 2 && before > CLOSEST;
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
  for (const k of ['side', 'back'] as const) {
    if (arm[k] < goal[k]) arm[k] = Math.min(goal[k], arm[k] + (goal[k] - arm[k]) * (1 - Math.exp(-9 * dt)) + 0.02);
    else arm[k] = Math.max(goal[k], arm[k] - pull[k] * dt);
    // Never through a wall, however late that shows
    arm[k] = Math.min(arm[k], now[k]);
  }
  camera.copy(pivot).addScaledVector(out, arm.side).addScaledVector(behind, arm.back);
}
