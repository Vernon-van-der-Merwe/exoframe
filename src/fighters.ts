/** Other players, bots and practice drones as seen on this screen. */
import * as THREE from 'three';
import { SUIT_ORDER } from './suits.ts';
import { current } from './world.ts';
import { buildAvatar, disposeAvatar, setFlames, makeShield, addOutline } from './models.ts';
import { type Remote, type Drone, remotes, S } from './state.ts';
import { scene, fx } from './scene.ts';
import { feed } from './hud.ts';
import { swapAvatar } from './view.ts';
import { play } from './sound.ts';

// Practice drones, only shown while nobody else is in the room
export const drones: Drone[] = [];
/** Puts the practice drones where the current map wants them. */
export function placeDrones() {
  for (const d of drones.splice(0)) scene.remove(d.mesh);
  current.drones.forEach(([x, y, z], i) => {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.7, 0),
      new THREE.MeshStandardMaterial({ color: 0x30363f, emissive: 0xff4d4d, emissiveIntensity: 0.9, flatShading: true }),
    );
    mesh.castShadow = true;
    scene.add(mesh);
    const base = new THREE.Vector3(x, y, z);
    drones.push({ base, pos: base.clone(), mesh, hp: 50, respawnAt: 0, phase: i * 1.7 });
  });
}
placeDrones();

export function removeFighter(id: string) {
  const r = remotes.get(id);
  if (!r) return;
  scene.remove(r.holder);
  disposeAvatar(r.avatar);
  remotes.delete(id);
  feed(`${r.name} left`);
}

export function addFighter(id: string, name: string, color: number, bot: boolean, packet: Remote['packet'], shared: Remote['shared']) {
  const holder = new THREE.Group();
  const avatar = buildAvatar('marine', color);
  addOutline(avatar, color);
  holder.add(avatar);
  const shield = makeShield();
  holder.add(shield);
  holder.visible = false;
  scene.add(holder);
  remotes.set(id, {
    bot,
    packet,
    shared,
    name,
    color,
    holder,
    avatar,
    shield,
    suit: 'marine',
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    yaw: 0,
    targetYaw: 0,
    dead: true,
    seen: false,
    protected: false,
    cloaked: false,
  });
  feed(`${name} joined`);
}

export function dronesActive() {
  return S.match.phase === 'warmup';
}

export function updateRemotes(dt: number) {
  const k = 1 - Math.exp(-16 * dt);
  for (const r of remotes.values()) {
    const s = r.packet();
    if (!s) {
      r.holder.visible = false;
      continue;
    }
    r.target.set(s[0], s[1], s[2]);
    r.targetYaw = s[3];
    const suit = SUIT_ORDER[s[5]] ?? 'marine';
    if (suit !== r.suit) {
      r.suit = suit;
      r.avatar = swapAvatar(r.holder, r.avatar, suit, r.color);
      addOutline(r.avatar, r.color);
    }
    const wasDead = r.dead;
    r.dead = (s[6] & 1) === 1;
    if (!r.seen || (wasDead && !r.dead) || r.pos.distanceToSquared(r.target) > 400) {
      r.pos.copy(r.target);
      r.yaw = r.targetYaw;
      r.seen = true;
    } else {
      r.pos.lerp(r.target, k);
      const dy = Math.atan2(Math.sin(r.targetYaw - r.yaw), Math.cos(r.targetYaw - r.yaw));
      r.yaw += dy * k;
    }
    if (!wasDead && r.dead) {
      fx.death(r.pos);
      play('death', { at: r.pos });
    }
    // Cloaked players (flag 8) are not drawn at all
    r.holder.visible = !r.dead && !r.cloaked;
    r.shield.visible = (s[6] & 4) === 4;
    r.protected = (s[6] & 16) === 16;
    r.cloaked = (s[6] & 8) === 8;
    r.holder.position.copy(r.pos);
    r.avatar.rotation.y = r.yaw;
    setFlames(r.avatar, (s[6] & 2) === 2, S.now);
  }
}

export function updateDrones() {
  const active = dronesActive();
  for (const dr of drones) {
    if (dr.respawnAt && S.now >= dr.respawnAt) {
      dr.respawnAt = 0;
      dr.hp = 50;
    }
    dr.pos.set(
      dr.base.x + Math.sin(S.now * 0.7 + dr.phase) * 3,
      dr.base.y + Math.sin(S.now * 1.3 + dr.phase) * 1,
      dr.base.z + Math.cos(S.now * 0.5 + dr.phase) * 3,
    );
    dr.mesh.position.copy(dr.pos);
    dr.mesh.rotation.y = S.now;
    dr.mesh.visible = active && !dr.respawnAt;
  }
}
