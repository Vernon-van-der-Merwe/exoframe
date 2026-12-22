/** Feet that stay where they are put. Each foot is planted at a spot in the world, and only moves by taking a step. */
import * as THREE from 'three';
import { rayWorld } from './world.ts';
import type { Foot, Rig } from './rig.ts';

const X = new THREE.Vector3(1, 0, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const bx = new THREE.Vector3();
const by = new THREE.Vector3();
const bz = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const o = new THREE.Vector3();
const goal = new THREE.Vector3();

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (k: number) => k * k * (3 - 2 * k);
/** 0 before `from`, 1 after `to`, smooth between. */
export const ramp = (n: number, from: number, to: number) => smooth(clamp((n - from) / (to - from), 0, 1));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Bends a two-part limb so its end reaches `to`, given relative to the limb's root.
 * Its front turns to face `pole`; the middle joint pushes out that way, or the other way when `bend` is -1.
 */
export function reach(upper: THREE.Bone, lower: THREE.Bone, a: number, b: number, to: THREE.Vector3, pole: THREE.Vector3, bend = 1) {
  const d = clamp(to.length(), Math.abs(a - b) + 0.01, (a + b) * 0.999);
  by.copy(to).normalize().negate();
  bz.copy(pole).negate();
  bz.addScaledVector(by, -bz.dot(by)).normalize();
  bx.crossVectors(by, bz);
  upper.quaternion.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
  upper.quaternion.multiply(q.setFromAxisAngle(X, bend * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1))));
  lower.quaternion.setFromAxisAngle(X, bend * (Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)) - Math.PI));
}

/** Height of the ground under a spot, or `feet` where there is a drop or a wall instead. */
function floorAt(x: number, feet: number, z: number, step: number) {
  o.set(x, feet + step, z);
  const y = o.y - rayWorld(o, DOWN);
  return y > feet - step * 1.1 && y < feet + step - 0.01 ? y : feet;
}

export interface Walk {
  pos: THREE.Vector3;
  yaw: number;
  /** speed as the character sees it, and how fast that is */
  side: number;
  ahead: number;
  speed: number;
  /** 0 standing, 1 on the move; and 0 walking, 1 running */
  moving: number;
  run: number;
  /** which way the hips point, compared with the body */
  turn: number;
  /** legs compared with a person's */
  scale: number;
  /** half the gap between the feet right now */
  stance: number;
}

/** Moves both feet for this frame. Returns the foot that came down, if one did. */
export function stepFeet(r: Rig, w: Walk, dt: number): Foot | undefined {
  const { dims, style } = r;
  const leg = dims.leg[0] + dims.leg[1];
  const { speed, scale } = w;
  const sin = Math.sin(w.yaw);
  const cos = Math.cos(w.yaw);
  // The faster, the longer the stride and the less of it each foot spends down
  const cycle = (0.95 + (0.38 * speed) / Math.sqrt(scale)) * style.stride * scale;
  const duty = clamp((leg * 1.12) / cycle, 0.2, 0.62);
  const travel = duty * cycle;
  const dx = speed > 0.01 ? (w.side * cos - w.ahead * sin) / speed : 0;
  const dz = speed > 0.01 ? (-w.side * sin - w.ahead * cos) / speed : 0;
  const going = speed > 0.7 * Math.sqrt(scale);
  const facing = w.yaw + w.turn;
  const step = 0.55 + 0.1 * scale;
  let landed: Foot | undefined;

  if (going && !r.aux.going) {
    // Set off with the foot that is further behind
    const [a, b] = r.feet;
    const lag = (f: Foot) => (f.p.x - w.pos.x) * dx + (f.p.z - w.pos.z) * dz;
    r.phase = lag(a) < lag(b) ? duty * 0.98 : (duty * 0.98 + 0.5) % 1;
  }
  r.aux.going = going ? 1 : 0;
  if (going) r.phase = (r.phase + (speed * dt) / cycle) % 1;

  r.feet.forEach((f, i) => {
    const s = i ? -1 : 1;
    // Where this foot belongs under the body. At rest one is a little ahead of the other
    const lx = s * w.stance;
    const lz = dims.hip[2] + (1 - w.moving) * s * 0.07 * scale;
    const homeX = w.pos.x + lx * cos + lz * sin;
    const homeZ = w.pos.z - lx * sin + lz * cos;
    const home = facing - s * 0.12 * (1 - w.moving);
    if (going) {
      const u = (r.phase + i * 0.5) % 1;
      if (u >= duty) {
        const k = (u - duty) / (1 - duty);
        if (f.down) lift(f, k);
        const kk = clamp((k - f.k0) / (1 - f.k0 || 1), 0, 1);
        const left = ((1 - k) * (1 - duty) * cycle + travel / 2) * 1;
        goal.set(homeX + dx * left, 0, homeZ + dz * left);
        if (f.k <= 0.5 !== kk <= 0.5 || f.k === 0) f.floor = floorAt(goal.x, w.pos.y, goal.z, step);
        f.k = Math.max(kk, 1e-4);
        carry(f, home, kk, Math.sin(Math.PI * Math.pow(kk, 0.8)) * style.lift * (0.45 + 0.75 * w.run));
        f.tip = mix(-0.9 * w.run - 0.25, 0.25, smooth(kk));
      } else {
        const along = (0.5 - u / duty) * travel;
        if (!f.down) {
          goal.set(homeX + dx * along, 0, homeZ + dz * along);
          plant(f, home, floorAt(goal.x, w.pos.y, goal.z, step));
          landed = f;
        }
        f.tip = -0.4 * w.run * ramp(u / duty, 0.55, 1);
      }
    } else {
      goal.set(homeX, 0, homeZ);
      const off = Math.hypot(f.p.x - homeX, f.p.z - homeZ);
      const twist = Math.abs(wrap(home - f.yaw));
      const other = r.feet[1 - i];
      if (f.down) {
        f.tip *= Math.exp(-14 * dt);
        // Steps when it is left behind or twisted, one foot at a time unless it is far out
        const far = Math.max(off / (0.17 * scale), twist / 0.5);
        const next = Math.max(Math.hypot(other.p.x - w.pos.x, other.p.z - w.pos.z) / (0.4 * scale), 0);
        if (far > 1 && (other.down || far > 2.4) && far >= next * 0.6) lift(f, 0);
      }
      if (!f.down) {
        const hurry = 1 + Math.max(0, twist - 0.6);
        f.k = Math.min(1, f.k + (dt * hurry) / (0.2 * Math.sqrt(scale)));
        const kk = f.k;
        f.floor = floorAt(homeX, w.pos.y, homeZ, step);
        carry(f, home, kk, Math.sin(Math.PI * kk) * style.lift * 0.45);
        f.tip = -0.3 * (1 - kk);
        if (kk >= 1) {
          plant(f, home, f.floor);
          landed = f;
        }
      }
    }
    // Nobody can stand with a foot twisted right round
    const over = wrap(f.yaw - facing);
    if (Math.abs(over) > 1.3) f.yaw = facing + Math.sign(over) * 1.3;
  });
  return landed;
}

function lift(f: Foot, k: number) {
  f.down = false;
  f.from.copy(f.p);
  f.fromYaw = f.yaw;
  f.k0 = k;
  f.k = 0;
}

/** Puts a foot down at `goal`. */
function plant(f: Foot, yaw: number, y: number) {
  f.down = true;
  f.p.set(goal.x, y, goal.z);
  f.yaw = yaw;
  f.k = 1;
}

/** Carries a foot part of the way from where it was lifted to `goal`. */
function carry(f: Foot, yaw: number, k: number, up: number) {
  const e = smooth(k);
  f.p.set(mix(f.from.x, goal.x, e), mix(f.from.y, f.floor, e) + up, mix(f.from.z, goal.z, e));
  f.yaw = f.fromYaw + wrap(yaw - f.fromYaw) * e;
}

/** Puts both feet straight down under the body: after a landing, or on turning up somewhere new. */
export function standUp(r: Rig, w: Walk, ahead: number) {
  const sin = Math.sin(w.yaw);
  const cos = Math.cos(w.yaw);
  const step = 0.55 + 0.1 * w.scale;
  r.feet.forEach((f, i) => {
    const s = i ? -1 : 1;
    const lx = s * w.stance + w.side * ahead;
    const lz = r.dims.hip[2] + s * 0.1 * w.scale - w.ahead * ahead;
    goal.set(w.pos.x + lx * cos + lz * sin, 0, w.pos.z - lx * sin + lz * cos);
    plant(f, w.yaw + w.turn, floorAt(goal.x, w.pos.y, goal.z, step));
    f.tip = 0;
  });
  r.aux.going = 0;
}
