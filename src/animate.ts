/** Brings characters to life from what everyone already knows about a fighter: where they are, where they look and whether they fly. */
import * as THREE from 'three';
import type { Rig, V3 } from './rig.ts';
import type { Move } from './moves.ts';

export interface Mover {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  thrusting: boolean;
  grounded: boolean;
  /** seconds of slide left, or 0 */
  slideT: number;
  move: Move;
}

const X = new THREE.Vector3(1, 0, 0);
const v = new THREE.Vector3();
const t = new THREE.Vector3();
const bx = new THREE.Vector3();
const by = new THREE.Vector3();
const bz = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const e = new THREE.Euler();

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);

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

/** Puts the hands on the weapon. The arms move as one with it, so this only has to be done once. */
export function holdWeapon(r: Rig) {
  const { shoulder, arm, hands } = r.dims;
  hands.forEach((h: V3, i) => {
    const s = i ? -1 : 1;
    const n = i ? 'L' : 'R';
    t.set(h[0] - s * shoulder[0], h[1] - shoulder[1], h[2] - shoulder[2]);
    reach(r.bones['arm' + n], r.bones['fore' + n], arm[0], arm[1], t, v.set(s * -0.6, 1, -0.35), -1);
  });
}

/** Call when a fighter shoots: the weapon jumps, and stays up for a moment. */
export function recoil(avatar: THREE.Object3D, amount = 1) {
  const r = avatar.userData.rig as Rig | undefined;
  if (r) {
    r.recoil = amount;
    r.calm = 0;
  }
}

/** Poses a character for this frame. `now` is in seconds. */
export function animateAvatar(avatar: THREE.Object3D, who: Mover, now: number) {
  const r = avatar.userData.rig as Rig | undefined;
  if (!r) return;
  const { bones, rest, dims, style } = r;
  if (!r.last) {
    r.last = who.pos.clone();
    r.at = now;
    holdWeapon(r);
  }
  const dt = clamp(now - r.at, 0, 0.1);
  r.at = now;
  const ease = (rate: number) => 1 - Math.exp(-rate * dt);

  // ---- how it is moving, from its own point of view
  v.subVectors(who.pos, r.last);
  r.last.copy(who.pos);
  if (dt > 0 && v.lengthSq() < 9) {
    v.divideScalar(dt);
    const sin = Math.sin(who.yaw);
    const cos = Math.cos(who.yaw);
    v.set(v.x * cos - v.z * sin, v.y, -v.x * sin - v.z * cos);
    r.vel.lerp(v, ease(11));
  }
  const side = r.vel.x;
  const ahead = r.vel.z;
  const speed = Math.hypot(side, ahead);
  const moving = smooth(clamp(speed / 1.6, 0, 1));

  if (who.grounded) {
    if (r.airT > 0.18) {
      r.landT = 0;
      r.landed = clamp(r.airT * 0.9, 0.25, 1);
    }
    r.airT = 0;
  } else r.airT += dt;
  r.landT += dt;
  // Stair steps are too short to count as being in the air
  r.air += ((r.airT > 0.07 ? 1 : 0) - r.air) * ease(who.grounded ? 22 : 13);
  r.fly += ((who.thrusting ? 1 : 0) - r.fly) * ease(9);
  r.slide += ((who.slideT > 0 ? 1 : 0) - r.slide) * ease(14);
  r.recoil *= Math.exp(-13 * dt);
  r.calm += dt;
  // Runs with the weapon across the chest unless it has just been fired
  const running = speed > 9.5 && ahead > 6 && r.calm > 0.6 && r.air < 0.5 ? 1 : 0;
  r.carry += (running - r.carry) * ease(9);

  // ---- strides: the longer they are, the less time each foot spends down, so feet never skate
  const legLen = dims.leg[0] + dims.leg[1];
  const cycle = (0.95 + 0.38 * speed) * style.stride;
  const duty = clamp((legLen * 1.15) / cycle, 0.2, 0.62);
  const travel = duty * cycle;
  r.phase = (r.phase + (speed * dt) / cycle) % 1;
  const dirX = speed > 0.01 ? side / speed : 0;
  const dirZ = speed > 0.01 ? -ahead / speed : 0;
  const run = clamp((speed - 3) / 6, 0, 1);

  // ---- body
  const land = r.landed * (r.landT / 0.07) * Math.exp(1 - r.landT / 0.07);
  const ground = 1 - r.air;
  const breath = Math.sin(now * 1.9 + rest.head.y * 40);
  const bounce = Math.cos(r.phase * Math.PI * 4) * style.bob * moving * ground;
  const hips = bones.hips;
  const drop = style.crouch + land * 0.24 * legLen + moving * run * 0.05 * ground + r.slide * 0.42;
  hips.position.copy(rest.hips);
  hips.position.y += -drop + bounce + breath * 0.004;
  // Turn the hips towards where it is going; the chest keeps facing the target
  let turn = speed > 0.5 ? Math.atan2(-side, Math.abs(ahead)) * (ahead < -0.5 ? -1 : 1) : 0;
  turn = clamp(turn, -1.1, 1.1) * 0.6 * moving * ground;
  const flat = mix(1, 0.35, r.air);
  const tiltX = -clamp(ahead * 0.012 * flat + r.fly * r.air * clamp(ahead * 0.05, -0.3, style.fly) + style.hunch * 0.4 + land * 0.15, -0.5, 0.8) + r.slide * 0.75;
  const tiltZ = -clamp(side * 0.012 + r.fly * r.air * side * 0.022, -0.35, 0.35);
  hips.rotation.set(tiltX, turn, tiltZ, 'YXZ');
  const swing = Math.sin(r.phase * Math.PI * 2) * moving * ground;
  // The spine takes a share of looking up and down and undoes most of the lean
  const spine = clamp(who.pitch, -1.2, 1.2) * 0.3;
  bones.chest.rotation.set(spine - style.hunch * 0.6 - r.slide * 0.2, -turn + swing * 0.09, -tiltZ * 0.5 + swing * 0.03, 'YXZ');
  const left = who.pitch - tiltX * Math.cos(turn) - bones.chest.rotation.x;
  const look = clamp(left, -1.3, 1.3);
  bones.head.rotation.set(look * 0.85, 0, 0);
  bones.aim.rotation.set(
    look + r.recoil * 0.07 + r.air * 0.02 - r.carry * 0.45 + swing * 0.02,
    -swing * 0.05 + r.carry * 0.55,
    r.carry * -0.15,
  );
  bones.aim.position.copy(rest.aim);
  bones.aim.position.y += Math.abs(swing) * 0.012 + breath * 0.005;
  bones.aim.position.z += r.recoil * 0.07;

  // ---- legs
  q2.copy(hips.quaternion).invert();
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    const leg = bones['leg' + n];
    const u = (r.phase + (s > 0 ? 0 : 0.5)) % 1;
    let along: number;
    let up = 0;
    let tip = 0;
    if (u < duty) {
      along = (0.5 - u / duty) * travel;
      tip = -0.35 * run * smooth(clamp((u / duty - 0.6) / 0.4, 0, 1));
    } else {
      const k = (u - duty) / (1 - duty);
      along = (smooth(k) - 0.5) * travel;
      up = Math.sin(Math.PI * Math.pow(k, 0.8)) * style.lift * (0.45 + 0.75 * run);
      tip = mix(-0.9 * run - 0.25, 0.25, smooth(k));
    }
    const base = style.stance * mix(1, 0.72, moving * run);
    // On the ground: a spot in the world. At rest one foot is a little ahead of the other
    t.set(
      s * base + dirX * along * moving,
      dims.leg[2] + up * moving,
      dims.hip[2] + dirZ * along * moving + (1 - moving) * s * 0.07 * style.stride,
    );
    if (r.slide > 0.01) t.lerp(v.set(s * 0.13, dims.leg[2] + (s > 0 ? 0.05 : 0.16), -0.62 - s * 0.12), r.slide);
    t.sub(hips.position).applyQuaternion(q2);
    t.x -= s * dims.hip[0];
    if (r.air > 0.01) {
      // In the air: relative to the body. Knees come up on the way up and reach down on the way down
      const rise = clamp(r.vel.y / 8, -1, 1);
      const tuck = legLen * (0.12 + 0.2 * Math.max(0, rise));
      v.set(s * 0.03, -legLen + tuck * (s > 0 ? 1.4 : 0.7), s > 0 ? -0.2 : 0.14);
      // Flying: legs trail behind, one a little higher
      v.lerp(bx.set(s * 0.02, -legLen * (s > 0 ? 0.93 : 0.86), 0.1 + 0.2 * clamp(ahead / 9, -0.6, 1)), r.fly);
      t.lerp(v, r.air);
      tip = mix(tip * moving, mix(-0.4, -1, r.fly), r.air);
    } else tip *= moving;
    v.set(s * 0.16, 0, -1);
    reach(leg, bones['shin' + n], dims.leg[0], dims.leg[1], t, v, dims.bend);
    // Soles stay level with the ground whatever the leg above them does
    const foot = bones['foot' + n];
    q.copy(hips.quaternion).multiply(leg.quaternion).multiply(bones['shin' + n].quaternion).invert();
    foot.quaternion.setFromEuler(e.set(tip + r.slide * 0.5, turn * 0.7 - s * 0.12 * (1 - moving), 0, 'YXZ'));
    if (r.air > 0.01) foot.quaternion.slerp(q3.copy(hips.quaternion).multiply(foot.quaternion), r.air);
    foot.quaternion.premultiply(q);
  }
  r.extra?.(r, dt);
}
