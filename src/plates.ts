/** Suits piece by piece: flying in and locking on around the pilot, loosening as armour goes, breaking off and bursting. */
import * as THREE from 'three';
import type { Mover } from './animate.ts';
import { animateAvatar, moments } from './animate.ts';
import { clamp, mix, ramp } from './legs.ts';
import { addOutline, buildAvatar } from './models.ts';
import type { Rig } from './rig.ts';
import type { Reloading } from './reloads.ts';
import { shed } from './scrap.ts';

/** The part of suiting up each piece spends flying in. */
const FLIGHT = 0.26;
/** The height of a person's hips, and how far below the suit's they ride. */
const SEAT = 0.93;

const p = new THREE.Vector3();
const from = new THREE.Vector3();
const want = new THREE.Vector3();
const spin = new THREE.Vector3();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const body = new THREE.Quaternion();
const m4 = new THREE.Matrix4();

const colorOf = (r: Rig) => (r.body.jets[0]?.color ?? 0xffffff);

/** A steady random number between -1 and 1 for each piece. */
const lot = (i: number, n: number) => Math.sin(i * 127.1 + n * 311.7) * 0.9;

export function wearSuit(avatar: THREE.Object3D, r: Rig, who: Mover, now: number, dt: number, armour: number, load: Reloading) {
  const suiting = who.suitT < 1;
  if (suiting || r.suitT < 1) fly(avatar, r, who.suitT, now, suiting);
  else wear(avatar, r, armour, now, dt);
  r.suitT = who.suitT;
  for (const x of r.pieces) {
    // Seams flare as a piece locks, then settle. A light runs up the body when the last one closes
    x.flash *= Math.exp(-8 * dt);
    if (x.flash < 0.004) x.flash = 0;
    const wave = Math.max(0, 1 - Math.abs((r.aux.done ?? 9) * 3.2 - r.rest[x.name].y * 0.2 - x.lock * 1.6) * 3);
    for (const name of x.parts) {
      const i = r.skeleton.bones.indexOf(r.bones[name]) * 2;
      // The gun goes dark while it is empty and flares as it is ready again
      const lit = x.name === 'gun' ? 1 - load.busy * 0.9 + load.click * 1.5 : 1;
      // Parts that move by themselves can also light up and run hot by themselves
      const own = name === x.name ? undefined : name;
      r.plates[i] = lit * (own ? (r.aux['lit' + own] ?? 1) : 1) + x.flash * 4 + wave * 3;
      r.plates[i + 1] = x.flash * x.flash * 0.75 + wave * 0.16 + (r.aux['hot' + x.name] ?? 0) + (own ? (r.aux['hot' + own] ?? 0) : 0);
    }
  }
  r.aux.done = suiting ? 0 : (r.aux.done ?? 9) + dt;
  pilot(avatar, r, who, now);
}

/** Brings the pieces in along curved paths. Each lines up, waits a beat and snaps on. */
function fly(avatar: THREE.Object3D, r: Rig, k: number, now: number, suiting: boolean) {
  avatar.updateWorldMatrix(true, false);
  avatar.matrixWorld.decompose(want, body, spin);
  for (const x of r.pieces) {
    const { bone } = x;
    const parent = bone.parent!;
    if (k >= x.lock || !suiting) {
      bone.position.copy(x.rest);
      bone.quaternion.identity();
      // Overshoots a little as it closes, like a clamp
      const since = (k - x.lock) / 0.07;
      bone.scale.setScalar(since < 1 && suiting ? 1 + 0.16 * (1 - since) ** 2 : 1);
      if (!x.on && !r.fresh) {
        x.flash = 1;
        r.dip[1] -= x.name === 'chestplate' || x.name === 'unit' ? 0.7 : 0.34;
        r.hitX[1] += -x.from.x * 1.3;
        r.hitZ[1] += -x.from.z * 1.1;
        moments.lock(parent.localToWorld(p.copy(x.rest)), colorOf(r), x.name === 'chestplate' || x.name === 'helm');
      }
      x.on = true;
      continue;
    }
    x.on = false;
    const t = 1 - (x.lock - k) / FLIGHT;
    // Not here yet, or carried along by a piece that is itself still flying
    if (t <= 0 || r.pieces.some((y) => y.bone === parent && !y.on)) {
      bone.scale.setScalar(t <= 0 ? 0.0001 : 1);
      bone.position.copy(x.rest);
      bone.quaternion.identity();
      continue;
    }
    // Far out it streaks in on a curve; the last stretch is a snap
    const near = 0.3 + 0.12 * Math.abs(lot(x.index, 3));
    const gap = t < 0.72 ? mix(6.5, near, 1 - (1 - t / 0.72) ** 2.2) : near * (1 - ((t - 0.72) / 0.28) ** 3);
    parent.updateWorldMatrix(true, false);
    want.copy(x.rest).applyMatrix4(parent.matrixWorld);
    from.copy(x.from);
    from.x += lot(x.index, 1) * 0.35;
    from.y += 0.15 + lot(x.index, 2) * 0.2;
    spin.set(-from.z, 0.35, from.x).multiplyScalar(Math.sin(Math.min(1, t / 0.72) * Math.PI) * 1.1);
    from.normalize().multiplyScalar(gap).add(spin).applyQuaternion(body);
    p.copy(want).add(from);
    p.y = Math.max(p.y, avatar.matrixWorld.elements[13] + 0.12);
    parent.getWorldQuaternion(q);
    const loose = 1 - ramp(t, 0.15, 0.7);
    spin.set(lot(x.index, 4), lot(x.index, 5), lot(x.index, 6)).normalize();
    q2.setFromAxisAngle(spin, loose * 5);
    bone.position.copy(p).applyMatrix4(m4.copy(parent.matrixWorld).invert());
    bone.quaternion.copy(q2);
    bone.scale.setScalar(0.35 + 0.65 * ramp(t, 0, 0.3));
  }
}

/** Shows how much armour is left: plates that are about to go rattle and glow at the edges, then fly off. */
function wear(avatar: THREE.Object3D, r: Rig, armour: number, now: number, dt: number) {
  for (const x of r.pieces) {
    if (!x.breakAt) continue;
    if (x.on && armour <= x.breakAt) {
      x.on = false;
      if (!r.fresh) {
        x.bone.updateWorldMatrix(true, true);
        x.bone.getWorldPosition(p);
        // Outwards from the body, and up
        from.set(p.x - avatar.matrixWorld.elements[12], 0, p.z - avatar.matrixWorld.elements[14]).normalize().multiplyScalar(4.5);
        from.y = 4;
        for (const name of x.parts) shed(r, name, r.bones[name].matrixWorld, from);
        moments.shed(p, colorOf(r));
        r.dip[1] -= 0.6;
      }
      x.bone.scale.setScalar(0.0001);
      r.aux['hot' + x.name] = 0;
    } else if (!x.on && armour > x.breakAt + 0.04) {
      // Someone new in the same suit, or armour given back
      x.on = true;
      x.bone.scale.setScalar(1);
    }
    if (!x.on) continue;
    const loose = clamp((x.breakAt + 0.12 - armour) / 0.12, 0, 1);
    const was = r.aux['loose' + x.name] ?? 0;
    if (!loose && !was) continue;
    r.aux['loose' + x.name] = loose;
    const shake = Math.sin(now * 23 + x.index * 2) * 0.03 * loose;
    x.bone.quaternion.setFromAxisAngle(from.set(lot(x.index, 1), lot(x.index, 2), lot(x.index, 3)).normalize(), loose * 0.2 + shake);
    x.bone.position.copy(x.rest).addScaledVector(from.copy(x.rest).setY(0).normalize(), loose * 0.05);
    r.aux['hot' + x.name] = loose * (0.35 + 0.2 * Math.sin(now * 9 + x.index));
  }
}

/** The person inside: on their own feet at first, then lifted into the cage, and seen again once the chest plate is gone. */
function pilot(avatar: THREE.Object3D, r: Rig, who: Mover, now: number) {
  const hatch = r.pieces.find((x) => x.name === 'chestplate');
  const seen = who.suitT < 1 || (hatch && !hatch.on);
  if (!seen) {
    if (r.pilot) r.pilot.visible = false;
    return;
  }
  if (!r.pilot) {
    r.pilot = buildAvatar('marine', avatar.userData.tint ?? 0x4cc9f0);
    if (avatar.userData.edge) addOutline(r.pilot, avatar.userData.tint);
    avatar.add(r.pilot);
    r.pilot.traverse((o) => (o.layers.mask = avatar.children[0].layers.mask));
  }
  const me = r.pilot;
  me.visible = true;
  const inner = me.userData.rig as Rig;
  const rise = ramp(who.suitT, 0.14, 0.46);
  animateAvatar(me, rise < 1 ? { ...who, suitT: 1, grounded: who.grounded && rise < 0.1 } : SEATED, now);
  if (rise < 1) SEATED.pos.copy(who.pos);
  // Hips to hips, turning with the cage
  const hips = r.bones.hips;
  me.position.set(0, (hips.position.y - SEAT - 0.02) * rise, 0.02 * rise);
  me.quaternion.identity().slerp(q.copy(hips.quaternion).multiply(r.bones.chest.quaternion), rise);
  if (rise > 0) me.position.add(p.set(0, SEAT, 0).sub(from.set(0, SEAT, 0).applyQuaternion(me.quaternion)));
  // Legs and arms go into the suit's own, which are closed by then
  const legs = r.pieces.find((x) => x.name === 'haunchL')?.on ? 0.0001 : 1;
  const hands = r.pieces.find((x) => x.name === 'gauntletL')?.on ? 0.0001 : 1;
  for (const s of ['R', 'L']) {
    inner.bones['leg' + s].scale.setScalar(legs);
    inner.bones['fore' + s].scale.setScalar(hands);
  }
  if (who.suitT > 0.5) for (const n of ['carbine', 'piercer', 'slungC', 'slungP']) inner.bones[n].scale.setScalar(0.0001);
}

const SEATED: Mover = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, thrusting: false, grounded: true, slideT: 0, move: 'none', suitT: 1 };

/** Blows every piece off a suit and leaves the rest of it to be thrown away. `speed` is how the wearer was moving. */
export function burst(avatar: THREE.Object3D, speed: THREE.Vector3) {
  const r = avatar.userData.rig as Rig | undefined;
  if (!r?.pieces.length) return;
  avatar.updateWorldMatrix(true, true);
  const mid = r.bones.chest.getWorldPosition(new THREE.Vector3());
  for (const x of r.pieces) {
    if (!x.on) continue;
    for (const name of x.parts) {
      const bone = r.bones[name];
      bone.getWorldPosition(p).sub(mid);
      p.y *= 0.6;
      p.normalize().multiplyScalar(5 + Math.random() * 5);
      p.y += 3 + Math.random() * 3;
      shed(r, name, bone.matrixWorld, p.addScaledVector(speed, 0.6));
    }
  }
}
