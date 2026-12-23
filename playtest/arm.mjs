// How the camera behind a suit copes with walls, without a browser: a pretend pilot flies every suit about an arena.
//   node playtest/arm.mjs [tower|kiln] [minutes per suit] [seed]
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { controls, newBody, stepBody } from '../src/body.ts';
import { moveArm, newArm } from '../src/arm.ts';
import { CALLABLE, SIZES, SUITS } from '../src/suits.ts';
import { current, loadMap, rayBox, rayWorld, roomAt } from '../src/world.ts';

const STEP = 1 / 60;
const FOV = Math.tan((36 * Math.PI) / 180);
/** Points of the screen to look through, from -1 to 1. The first is the crosshair. */
const SCREEN = [[0, 0]];
for (let y = 0; y < 7; y++) for (let x = 0; x < 13; x++) SCREEN.push([(x - 6) / 6.5, (y - 3) / 3.5]);
const PARTS = [[0, 0.8], [-0.7, 0.5], [0, 0.5], [0.7, 0.5], [0, 0.2]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Flies one suit and looks at the camera in every frame. `each` can watch along. */
export function fly(suit, minutes, seed, each, move = moveArm) {
  let s = seed * 7919 + 13;
  const chance = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const size = SIZES[suit];
  const [side, back, up] = SUITS[suit].camera;
  const b = Object.assign(newBody(), { suit, armor: 1 });
  do b.pos.set((chance() * 2 - 1) * (current.half - 3), 2 + chance() * 20, (chance() * 2 - 1) * (current.half - 3));
  while (!roomAt(b.pos, size));
  const c = controls();
  const [fwd, right, pivot, cam, off, was, d, at, o] = Array.from({ length: 9 }, () => new THREE.Vector3());
  let arm = newArm();
  let yaw = 0, pitch = 0, toYaw = 0, toPitch = 0, turning = 0, stretch = 0, plan = 0, until = 0, strafe = 0, faint = 0;
  const sum = { frames: 0, close: 0, tight: 0, over: 0, seenOver: 0, cover: 0, half: 0, seenHalf: 0, hidden: 0, snaps: 0, steps: 0, inside: 0, faint: 0, back: 0, slip: 0, quick: 0 };
  b.flying = true;
  for (let i = 0; i < minutes * 3600; i++) {
    const t = i * STEP;
    if (t >= until) {
      // Going somewhere, fighting someone while circling them, or having a rest
      plan = chance();
      until = t + 0.6 + chance() * 1.6;
      toYaw = yaw + (chance() * 2 - 1) * 2;
      toPitch = clamp((chance() - 0.55) * 0.9, -0.6, 0.4);
      strafe = chance() < 0.5 ? -1 : 1;
    }
    const last = yaw;
    yaw += clamp((toYaw - yaw) * 6, -5, 5) * STEP;
    pitch += clamp((toPitch - pitch) * 6, -3, 3) * STEP;
    turning += ((yaw - last) / STEP - turning) * (1 - Math.exp(-9 * STEP));
    fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    c.look.copy(fwd);
    c.fast = plan < 0.5;
    if (c.fast) c.wish.set(fwd.x, 0, fwd.z).normalize();
    else c.wish.copy(right).multiplyScalar(strafe).addScaledVector(d.set(fwd.x, 0, fwd.z), plan < 0.8 ? 0.5 : -0.5).normalize();
    c.up = !c.fast && b.pos.y < 14;
    c.jump = b.grounded || !b.flying;
    c.burst = chance() < 0.003;
    b.energy = 100;
    stepBody(b, c, STEP);
    if (c.fast && Math.hypot(b.vel.x, b.vel.z) < 3) toYaw = yaw + 1.5 + chance(), (until = t + 0.6);
    stretch += (clamp((b.vel.length() - 10) / 25, 0, 1) * 1.4 - stretch) * (1 - Math.exp(-4 * STEP));
    pivot.copy(b.pos).setY(b.pos.y + size.height * 0.86);
    move(arm, { pos: b.pos, vel: b.vel, size, turning }, pivot, right, fwd, [side, up, back + stretch], STEP, cam);
    off.subVectors(cam, pivot);
    // As the player sees it: turning swings the camera round without anything seeming to jump
    d.set(off.dot(right), off.dot(at.crossVectors(right, fwd)), off.dot(fwd));
    const jump = i ? d.distanceTo(was) : 0;
    const slip = i ? Math.hypot(d.x - was.x, d.y - was.y) : 0;
    was.copy(d);
    if (i < 60 || !b.flying) continue;

    const dist = off.length();
    faint = arm.fade ?? (dist > 1.2 ? 0 : 1);
    sum.frames++;
    sum.back += dist;
    if (dist < 3) sum.close++;
    if (dist < 1.8) sum.tight++;
    if (jump > 1) sum.snaps++;
    if (jump > 0.6) sum.steps++;
    if (faint > 0.05) sum.faint++;
    if (!roomAt(cam, { half: 0, height: 0 })) sum.inside++;
    sum.slip += slip;
    sum.quick = Math.max(sum.quick, slip);
    // The suit as a box that turns with it, seen through points all over the screen
    const [sin, cos] = [Math.sin(-yaw), Math.cos(-yaw)];
    const turn = (v) => v.set(v.x * cos + v.z * sin, v.y, -v.x * sin + v.z * cos);
    turn(o.subVectors(cam, b.pos));
    let covered = 0;
    for (const [n, [x, y]] of SCREEN.entries()) {
      turn(d.copy(fwd).addScaledVector(right, x * FOV * 1.78).addScaledVector(at.crossVectors(right, fwd), y * FOV)).normalize();
      if (rayBox(o, d, -size.half * 0.85, 0, -size.half * 0.6, size.half * 0.85, size.height, size.half * 0.6) >= 1e4) continue;
      if (n) covered++;
      else (sum.over++, faint < 0.5 && sum.seenOver++);
    }
    covered /= SCREEN.length - 1;
    sum.cover += covered;
    if (covered > 0.3) (sum.half++, faint < 0.5 && sum.seenHalf++);
    const lost = PARTS.filter(([x, y]) => {
      at.copy(b.pos).addScaledVector(right, x * size.half);
      at.y += y * size.height;
      d.subVectors(cam, at);
      const far = d.length();
      return rayWorld(at, d.divideScalar(far || 1)) < far - 0.01;
    }).length;
    if (lost > 2) sum.hidden++;
    each?.({ b, arm, cam, pivot, dist, covered, jump, lost, yaw, pitch, t, faint });
  }
  return sum;
}

export const row = (list) => {
  const all = {};
  for (const s of list) for (const k in s) all[k] = k === 'quick' ? Math.max(all[k] ?? 0, s[k]) : (all[k] ?? 0) + s[k];
  const pct = (n) => +((n / all.frames) * 100).toFixed(2);
  const per = (n) => +(n / (all.frames / 3600)).toFixed(2);
  return {
    'mean m': +(all.back / all.frames).toFixed(2), 'under 3 m %': pct(all.close), 'under 1.8 m %': pct(all.tight), 'suit over aim %': pct(all.over), 'and solid %': pct(all.seenOver),
    'suit over a third %': pct(all.half), 'solid too %': pct(all.seenHalf), 'suit hidden %': pct(all.hidden), 'jumps > 1 m a min': per(all.snaps), '> 0.6 m': per(all.steps), 'aim slips m a min': per(all.slip), 'most in a frame': +all.quick.toFixed(2), 'faint %': pct(all.faint), 'in a wall': all.inside,
  };
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [map = 'tower', minutes = '12', seed = '1'] = process.argv.slice(2);
  loadMap(map);
  const each = CALLABLE.map((s) => [s, fly(s, +minutes, +seed)]);
  console.log(`${map}, ${minutes} minutes with every suit`);
  console.table({ ...Object.fromEntries(each.map(([s, r]) => [s, row([r])])), all: row(each.map(([, r]) => r)) });
}
