/** What happens to fighters' bodies in a fight: shots and throws seen, hits felt, suits coming apart, deaths and cloaks. */
import * as THREE from 'three';
import { act, animateAvatar, flinch, moments, recoil } from './animate.ts';
import { startFall, stepFall, type Fall } from './falls.ts';
import type { Fx } from './fx.ts';
import { throwHand } from './hands.ts';
import { FIGHTERS } from './post.ts';
import { makeShimmer, shimmerAt } from './models.ts';
import type { Pose, Rig } from './rig.ts';
import { blast } from './rules.ts';
import { camera, fx, scene } from './scene.ts';
import { clearScrap, scrap, updateScrap } from './scrap.ts';
import { play } from './sound.ts';
import { note } from './replay.ts';
import { me, remotes, type Remote } from './state.ts';
import { HITBOX, PROJ, SLUG, weaponNamed, type SuitId } from './suits.ts';
import { myAvatar } from './view.ts';

scene.add(scrap);

// ---- moments the poses give rise to

moments.step = (p, power) => fx.stomp(p, 0.35 * power);
moments.land = (p, scale, hard) => {
  if (scale > 1.3) fx.stomp(p, hard * scale);
};
moments.lock = (p, color, big) => {
  fx.lockOn(p, color, big);
  play('lock', { at: p, kind: big ? 'big' : undefined });
};
moments.shed = (p, color) => {
  fx.plateOff(p, color);
  play('shed', { at: p });
};

// ---- shots, throws and hits

interface Body {
  avatar: THREE.Object3D;
  pos: THREE.Vector3;
  yaw: number;
  suit: SuitId;
}
const mine = (): Body => ({ avatar: myAvatar, pos: me.pos, yaw: me.yaw, suit: me.suit });
const bodyOf = (id: string): Body | undefined => (id === me.id ? mine() : remotes.get(id));

/** The last thing that hit each fighter, for the way they fall. */
const lastHit = new Map<string, { push: THREE.Vector3; blast: boolean; at: number }>();
let clock = 0;

function felt(id: string, b: Body, x: number, z: number, damage: number, blown: boolean) {
  const amount = Math.min(1, damage / (b.suit === 'marine' ? 45 : 90));
  flinch(b.avatar, b.yaw, x, z, 0.25 + amount * 0.75);
  const was = lastHit.get(id);
  const push = new THREE.Vector3(x, 0, z).setLength(0.2 + amount * 0.8);
  // Pellets and quick shots add up
  if (was && clock - was.at < 0.15) push.add(was.push).clampLength(0, 1);
  lastHit.set(id, { push, blast: blown, at: clock });
}

/** Someone fired: their weapon kicks, and everyone the shots reached jerks back. */
export function shotBy(id: string, from: THREE.Vector3, ends: THREE.Vector3[], weapon?: string) {
  note('shot', id, [from, ...ends], weapon);
  const by = bodyOf(id);
  if (by) {
    recoil(by.avatar);
    if (weapon === SLUG.name) act(by.avatar, 'slug');
  }
  const each = weaponNamed(weapon)?.damage ?? 10;
  const reached = (other: string, b: Body) => {
    if (other === id) return;
    const [half, tall] = HITBOX[b.suit];
    let n = 0;
    for (const e of ends) if (Math.abs(e.x - b.pos.x) < half + 0.35 && Math.abs(e.z - b.pos.z) < half + 0.35 && e.y > b.pos.y - 0.2 && e.y < b.pos.y + tall + 0.2) n++;
    if (n) felt(other, b, ends[0].x - from.x, ends[0].z - from.z, n * each, false);
  };
  for (const [other, r] of remotes) if (!r.dead && r.seen) reached(other, r);
  if (!me.dead) reached(me.id, mine());
}

const tip = new THREE.Vector3();
const ahead = new THREE.Vector3();
const turned = new THREE.Quaternion();
const rigOf = (b: Pick<Body, 'avatar'>) => b.avatar.userData.rig as Rig | undefined;

/** The barrel a shot came out of. Shots start a little ahead of the chest, so the nearest fighter there is the one who fired. */
export function barrelOf(all: Pick<Body, 'avatar' | 'pos' | 'suit'>[], from: THREE.Vector3, single: boolean) {
  let near: (typeof all)[0] | undefined;
  let best = 3.2;
  for (const b of all) {
    const d = Math.hypot(from.x - b.pos.x, from.z - b.pos.z);
    if (d < best && from.y > b.pos.y && from.y < b.pos.y + HITBOX[b.suit][1]) (best = d), (near = b);
  }
  const rig = near && rigOf(near);
  if (!near || !rig) return;
  const other = near.suit === 'marine' ? rig.held === 1 : near.suit === 'wraith' && single;
  return { p: rig.bones[other ? 'muzzleB' : 'muzzle'].getWorldPosition(tip).clone(), suit: near.suit };
}
fx.gun = (from, single) => {
  const all: Body[] = [...remotes.values()].filter((r) => !r.dead && r.seen);
  if (!me.dead && me.suit !== 'marine') all.push(mine());
  return barrelOf(all, from, single);
};

/** The flame and smoke of a suit's launcher. */
export function launcherFires(b: Pick<Body, 'avatar'>, kind: number, on: Fx) {
  const rig = rigOf(b);
  if ((kind !== 0 && kind !== 3) || !rig?.bones.muzzleB) return;
  rig.bones.muzzleB.getWorldPosition(tip);
  on.launch(tip, ahead.set(0, 0, -1).applyQuaternion(rig.bones.muzzleB.getWorldQuaternion(turned)), PROJ[kind].color, kind ? 0 : 1.7);
}

/** Someone let a projectile go. */
export function launched(id: string, kind: number) {
  const b = bodyOf(id);
  if (!b) return;
  if (kind !== 2) recoil(b.avatar, kind === 1 ? 0.7 : 1.6);
  act(b.avatar, (['siege', 'salvo', 'throw', 'lob'] as Pose[])[kind] ?? 'throw');
  if (id === me.id && kind === 2) throwHand();
  launcherFires(b, kind, fx);
}

/** Someone set off heavy ground. */
export function weighed(id: string) {
  const b = bodyOf(id);
  if (b) act(b.avatar, 'field');
}

/** A projectile went off: everyone it reached is thrown about by it. */
export function blastAt(p: THREE.Vector3, kind: number, owner: string) {
  const reached = (id: string, b: Body) => {
    const hit = blast(kind, p, b.pos, id === owner, HITBOX[b.suit][1]);
    if (hit) felt(id, b, b.pos.x - p.x || 0.01, b.pos.z - p.z, Math.max(hit.foot, 25), true);
  };
  for (const [id, r] of remotes) if (!r.dead && r.seen) reached(id, r);
  if (!me.dead) reached(me.id, mine());
}

// ---- leaving: the dead fall, and a cloak lets go of the body it hides

/** A fighter's own model, taken out of their hands until it is needed again. */
interface Leaving {
  r: Remote;
  avatar: THREE.Group;
  t: number;
  fall?: Fall;
}
const leaving = new Map<string, Leaving>();

function take(id: string, r: Remote): Leaving {
  giveBack(id);
  const { avatar } = r;
  // Not marked as a fighter any more: no outline, no ink
  const flames = avatar.userData.flames as THREE.Object3D | undefined;
  if (flames) flames.visible = false;
  avatar.traverse((o) => o.layers.disable(FIGHTERS));
  r.holder.remove(avatar);
  scene.add(avatar);
  avatar.position.copy(r.pos);
  avatar.rotation.set(0, r.yaw, 0);
  const l = { r, avatar, t: 0 };
  leaving.set(id, l);
  return l;
}

/** Puts a borrowed model back in its owner's hands. Call before changing or throwing away someone's avatar. */
export function giveBack(id: string) {
  const l = leaving.get(id);
  if (!l) return;
  leaving.delete(id);
  const { avatar, r } = l;
  const rig = avatar.userData.rig as Rig;
  scene.remove(avatar);
  avatar.position.set(0, 0, 0);
  avatar.rotation.set(0, r.yaw, 0);
  avatar.visible = true;
  shade(avatar, 1);
  rig.gone.value = 0;
  // Afresh, not from the pose they fell in
  rig.last = undefined;
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m.material as THREE.Material).transparent) m.layers.enable(FIGHTERS);
  });
  r.holder.add(avatar);
}

/** Darkens someone, for the dead. */
export const shade = (avatar: THREE.Object3D, k: number) => {
  for (const o of avatar.children) if ((o as THREE.Mesh).isMesh && o !== avatar.userData.flames) ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setScalar(k);
};

/** Someone on foot went down. */
export function fell(id: string, r: Remote, vel: THREE.Vector3) {
  animateAvatar(r.avatar, r, clock);
  const hit = lastHit.get(id);
  const fresh = hit && clock - hit.at < 0.7 ? hit : undefined;
  const l = take(id, r);
  l.fall = startFall(l.avatar, r.pos, r.yaw, vel, fresh?.push ?? new THREE.Vector3(), !!fresh?.blast);
}

/** Someone cloaked: their shape breaks up where it was. From then on only a shimmer moves with them. */
export function vanished(id: string, r: Remote) {
  take(id, r);
}

/** What can still be seen of those who are cloaked, by player. */
const shimmers = new Map<string, { avatar: THREE.Object3D; mesh: THREE.SkinnedMesh }>();

function drawShimmers(now: number) {
  for (const [id, s] of shimmers) {
    s.mesh.visible = false;
    if (remotes.get(id)?.avatar === s.avatar) continue;
    scene.remove(s.mesh);
    (s.mesh.material as THREE.Material).dispose();
    shimmers.delete(id);
  }
  for (const [id, r] of remotes) {
    if (!r.cloaked || r.spotted || r.dead || !r.seen) continue;
    const l = leaving.get(id);
    if (l) {
      // First the shape they had has to be gone
      if (l.avatar.visible) continue;
      l.avatar.position.copy(r.pos);
      l.avatar.rotation.set(0, r.yaw, 0);
    }
    let s = shimmers.get(id);
    if (!s) {
      shimmers.set(id, (s = { avatar: r.avatar, mesh: makeShimmer(r.avatar) }));
      scene.add(s.mesh);
    }
    animateAvatar(r.avatar, r, now, { armour: r.armor01, quiet: true });
    s.mesh.visible = true;
    s.mesh.position.copy(r.pos);
    const u = (s.mesh.material as THREE.ShaderMaterial).uniforms;
    u.time.value = now;
    u.strength.value = shimmerAt(r.pos.distanceTo(camera.position), (r.avatar.userData.rig as Rig).vel.length());
  }
}

/** Every frame, after fighters have moved. */
export function updateBodies(dt: number, now: number) {
  clock = now;
  updateScrap(dt, camera.position);
  for (const [id, l] of leaving) {
    l.t += dt;
    const rig = l.avatar.userData.rig as Rig;
    let gone: number;
    if (l.fall) {
      gone = stepFall(l.fall, dt);
      shade(l.avatar, 1 - 0.45 * Math.min(1, l.t * 2.5));
    } else gone = Math.min(1, l.t / 0.32);
    rig.gone.value = gone;
    l.avatar.visible = gone < 1;
    // Someone who left, or turned up again
    if (!remotes.has(id)) {
      scene.remove(l.avatar);
      leaving.delete(id);
    } else if (l.fall ? !l.r.dead : !l.r.cloaked) giveBack(id);
  }
  drawShimmers(now);
}

/** On another map nothing of the last fight is left lying about. */
export function clearBodies() {
  clearScrap();
  for (const id of [...leaving.keys()]) giveBack(id);
  lastHit.clear();
}
