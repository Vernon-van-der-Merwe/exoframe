/** Deaths: a person goes down the way they were hit, comes to rest and is gone soon after. */
import * as THREE from 'three';
import { clamp, mix, ramp, reach } from './legs.ts';
import type { Rig } from './rig.ts';
import { shed } from './scrap.ts';
import { rayWorld } from './world.ts';

type Limb = [out: number, up: number, back: number];
/** Where the limbs end up, in lengths of the limb, and how far the back bends. */
interface Lie {
  arms: [Limb, Limb];
  legs: [Limb, Limb];
  bend: number;
  head: number;
}

const BACK: Lie = { arms: [[0.82, 0.3, 0.22], [0.7, -0.45, 0.28]], legs: [[0.2, -0.78, -0.42], [0.3, -0.94, 0.05]], bend: -0.12, head: 0.25 };
const FRONT: Lie = { arms: [[0.55, 0.66, -0.2], [0.72, -0.35, -0.3]], legs: [[0.16, -0.97, 0.02], [0.34, -0.8, -0.05]], bend: 0.1, head: 0.5 };
const SIDE: Lie = { arms: [[0.2, -0.1, -0.85], [0.3, 0.35, -0.75]], legs: [[0.05, -0.72, -0.5], [0.12, -0.9, -0.15]], bend: -0.3, head: -0.2 };

export interface Fall {
  avatar: THREE.Object3D;
  rig: Rig;
  t: number;
  /** when it hit the ground, or 0 */
  down: number;
  lie: Lie;
  /** the hips, in the world, and how fast they go */
  p: THREE.Vector3;
  v: THREE.Vector3;
  yaw: number;
  twist: number;
  /** level axis it goes over, and how far it has */
  axis: THREE.Vector3;
  over: number;
  blast: boolean;
  from: Map<THREE.Bone, THREE.Quaternion>;
}

/** Seconds it lies there before it goes, and how long going takes. */
const STAY = 1.5;
const GO = 0.45;

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const o = new THREE.Vector3();
const d = new THREE.Vector3();
const pole = new THREE.Vector3();
const to = new THREE.Vector3();
const e = new THREE.Euler();

/**
 * Starts a fall from the pose the character is in. `push` is the way the last hit went, and its length how hard, up to 1.
 * The avatar must be in the world by itself, not inside anything that moves.
 */
export function startFall(avatar: THREE.Object3D, feet: THREE.Vector3, yaw: number, vel: THREE.Vector3, push: THREE.Vector3, blast: boolean): Fall {
  const rig = avatar.userData.rig as Rig;
  const flat = Math.hypot(vel.x, vel.z);
  // Goes the way it was hit. Someone running flat out keeps going that way unless it was a hard hit
  d.set(push.x, 0, push.z);
  const hard = Math.min(1, d.length());
  if (d.lengthSq() < 1e-4) d.set(vel.x, 0, vel.z);
  else if (!blast) d.normalize().multiplyScalar(4 + hard * 5).add(o.set(vel.x, 0, vel.z));
  if (d.lengthSq() < 0.01) d.set(Math.sin(yaw), 0, Math.cos(yaw));
  d.normalize();
  // Not through a wall: over whichever side has room
  o.copy(feet).y += 0.5;
  let best = rayWorld(o, d);
  if (best < 1.7) {
    const first = d.clone();
    for (const turn of [1, -1, 2]) {
      const side = first.clone().applyAxisAngle(UP, (turn * Math.PI) / 2);
      const room = rayWorld(o, side);
      if (room > best + 0.3) {
        best = room;
        d.copy(side);
      }
    }
  }
  const ahead = -(d.x * Math.sin(yaw) + d.z * Math.cos(yaw));
  const lie = ahead > 0.6 ? FRONT : ahead < -0.45 ? BACK : SIDE;
  const hips = rig.bones.hips.position;
  const v = new THREE.Vector3(vel.x * 0.7, clamp(vel.y, -12, 4), vel.z * 0.7).addScaledVector(d, blast ? 3 + hard * 5 : 0.8 + hard * 2.2);
  if (blast) v.y += 3 + hard * 3.5;
  if (flat > 14) v.multiplyScalar(14 / flat);
  const name = rig.held ? 'piercer' : 'carbine';
  const gun = rig.bones[name];
  if (gun) {
    avatar.updateWorldMatrix(true, true);
    shed(rig, name, gun.matrixWorld, o.copy(v).multiplyScalar(0.7).setY(3.2));
    gun.scale.setScalar(0.0001);
  }
  return {
    avatar, rig, t: 0, down: 0, lie, yaw, blast, over: 0,
    p: new THREE.Vector3(feet.x, feet.y + hips.y, feet.z), v,
    twist: (Math.random() - 0.5) * (blast ? 1.6 : 0.9),
    axis: new THREE.Vector3(d.z, 0, -d.x),
    from: new Map(Object.values(rig.bones).map((b) => [b, b.quaternion.clone()])),
  };
}

/** Carries a fall on. Returns how much of the body is gone, 0 to 1. */
export function stepFall(f: Fall, dt: number): number {
  const { rig, p, v, lie } = f;
  const { bones, dims, rest } = rig;
  f.t += dt;
  const { t } = f;
  const leg = dims.leg[0] + dims.leg[1];
  const speed = Math.hypot(v.x, v.z);
  if (speed > 0.2) {
    o.copy(p);
    d.set(v.x / speed, 0, v.z / speed);
    if (rayWorld(o, d) < 0.45 + speed * dt) v.x = v.z = 0;
  }
  o.copy(p).y += 0.3;
  const floor = o.y - rayWorld(o, DOWN);
  // Knees give first, then the whole body tips over them like a felled post
  const air = f.blast ? 0.42 : 0.58;
  const k = clamp(t / air, 0, 1);
  f.over = (Math.PI / 2) * (f.blast ? 1 - (1 - k) ** 2 : k ** 1.9);
  const buckle = ramp(t, 0, air * 0.8) * (1 - ramp(t, air * 0.75, air + 0.25)) * (f.blast ? 0.35 : 1);
  const post = Math.max(0.15, (leg + dims.leg[2]) * Math.cos(f.over) * (1 - 0.42 * buckle));
  v.y -= 22 * dt;
  p.x += v.x * dt;
  p.z += v.z * dt;
  p.y += v.y * dt;
  const low = floor + post;
  if (p.y <= low || (!f.blast && p.y - low < 0.35 && v.y < 1)) {
    if (!f.down && k >= 1) f.down = t;
    p.y = low;
    v.y = Math.max(0, v.y);
    // Slides to a stop
    const drag = Math.exp(-(k < 1 ? 1.5 : 6) * dt);
    v.x *= drag;
    v.z *= drag;
  }
  const since = f.down ? t - f.down : 0;
  // One small bounce as it lands
  const bounce = f.down ? Math.max(0, Math.sin(Math.min(1, since / 0.2) * Math.PI)) * 0.06 : 0;
  q.setFromAxisAngle(f.axis, f.over - bounce * 1.2);
  q2.setFromAxisAngle(UP, f.yaw + f.twist * ramp(t, 0, air));
  f.avatar.quaternion.copy(q).multiply(q2);
  // The hips lie where the fall has them; the rest of the body hangs from there
  const give = 1 - Math.exp(-9 * t);
  bones.hips.quaternion.copy(f.from.get(bones.hips)!).slerp(q.identity(), give);
  bones.hips.position.lerp(rest.hips, 1 - Math.exp(-9 * dt));
  o.copy(bones.hips.position).applyQuaternion(f.avatar.quaternion);
  f.avatar.position.copy(p).sub(o);
  f.avatar.position.y += bounce;

  // Limbs trail behind the fall, then drop where they will lie
  const drop = ramp(t, air * 0.7, air + 0.16);
  const flail = (1 - drop) * ramp(t, 0, 0.18);
  const loose = 1 - Math.exp(-11 * t);
  const settle = f.down ? Math.exp(-since * 9) * Math.sin(since * 30) * 0.12 : 0;
  const pose = (b: THREE.Bone, x: number, y: number, z: number) => b.quaternion.setFromEuler(e.set(x, y, z, 'YXZ')).slerp(q.copy(f.from.get(b)!), 1 - loose);
  pose(bones.chest, lie.bend * drop + (lie === FRONT ? 0.35 : -0.35) * -flail + settle, 0, 0);
  pose(bones.head, lie.head * drop + (lie === FRONT ? 0.4 : -0.45) * flail - settle, lie === BACK ? 0.5 * drop : 0.2 * drop, 0);
  pose(bones.aim, 0, 0, 0);
  const arm = dims.arm[0] + dims.arm[1];
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1;
    const n = i ? 'L' : 'R';
    const a = lie.arms[i];
    const back = lie === FRONT ? 0.45 : -0.75;
    to.set(s * mix(a[0], 0.6, flail), mix(a[1], 0.25, flail), mix(a[2], back, flail)).multiplyScalar(arm * 0.97);
    limb(f, 'arm' + n, 'fore' + n, dims.arm[0], dims.arm[1], pole.set(s * -0.4, 0.3, -1), -1, loose);
    const l = lie.legs[i];
    const bent = 1 - 0.45 * buckle;
    to.set(s * l[0], mix(l[1], -bent, 1 - drop), mix(l[2], (i ? 0.12 : -0.12) + 0.3 * buckle, 1 - drop)).multiplyScalar(leg * 0.98);
    limb(f, 'leg' + n, 'shin' + n, dims.leg[0], dims.leg[1], pole.set(s * 0.25, 0, -1), 1, loose);
    pose(bones['foot' + n], -0.7 * drop, -s * 0.5 * drop, 0);
  }
  return clamp((t - STAY) / GO, 0, 1);
}

function limb(f: Fall, a: string, b: string, la: number, lb: number, face: THREE.Vector3, bend: number, loose: number) {
  const { bones } = f.rig;
  reach(bones[a], bones[b], la, lb, to, face, bend);
  bones[a].quaternion.slerp(q.copy(f.from.get(bones[a])!), 1 - loose);
  bones[b].quaternion.slerp(q.copy(f.from.get(bones[b])!), 1 - loose);
}
