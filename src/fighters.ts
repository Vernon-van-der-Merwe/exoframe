/** Other players, bots and practice drones as seen on this screen. */
import * as THREE from 'three';
import { SUITS, SUIT_ORDER } from './suits.ts';
import { current } from './world.ts';
import { buildAvatar, disposeAvatar, fitShield, makeShield, makeField, setGhost, showShield } from './models.ts';
import { animateAvatar } from './animate.ts';
import { fell, giveBack, vanished } from './bodies.ts';
import { burst } from './plates.ts';
import { MOVES } from './moves.ts';
import type { Rig } from './rig.ts';
import { FIELD, fields, SPOT, type Field } from './rules.ts';
import { me, type Remote, type Drone, names, remotes, S } from './state.ts';
import { scene, fx } from './scene.ts';
import { feed } from './hud.ts';
import { swapAvatar } from './view.ts';
import { play } from './sound.ts';

// Practice drones, only shown while nobody else is in the room
export const drones: Drone[] = [];
/** Puts the practice drones where the current map wants them. */
export function placeDrones() {
  for (const d of drones.splice(0)) {
    scene.remove(d.mesh);
    disposeAvatar(d.mesh);
  }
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
  giveBack(id);
  scene.remove(r.holder);
  disposeAvatar(r.avatar);
  disposeAvatar(r.shield);
  remotes.delete(id);
  feed(`${r.name} left`);
}

/** Someone's name or colour turned out different: what others know of them can lag behind when they enter. */
export function renameFighter(id: string, name: string, color: number) {
  const r = remotes.get(id);
  if (!r || (r.name === name && r.color === color)) return;
  r.name = name;
  names.set(id, name);
  if (r.color === color) return;
  r.color = color;
  giveBack(id);
  r.avatar = swapAvatar(r.holder, r.avatar, r.suit, color);
}

export function addFighter(id: string, name: string, color: number, bot: boolean, packet: Remote['packet'], shared: Remote['shared']) {
  const holder = new THREE.Group();
  const avatar = buildAvatar('marine', color);
  holder.add(avatar);
  const shield = makeShield();
  holder.add(shield);
  holder.visible = false;
  scene.add(holder);
  names.set(id, name);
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
    pitch: 0,
    thrusting: false,
    grounded: true,
    slideT: 0,
    move: 'none',
    suitT: 1,
    armor01: 0,
    reloadT: 1,
    held: 0,
    overT: 0,
    dead: true,
    seen: false,
    protected: false,
    cloaked: false,
    spotted: false,
    beat: -1,
    heardAt: S.now,
  });
  feed(`${name} joined`);
}

export function dronesActive() {
  return S.match.phase === 'warmup';
}

export function updateRemotes(dt: number) {
  const k = 1 - Math.exp(-16 * dt);
  for (const [id, r] of remotes) {
    const s = r.packet();
    if (s && s[7] !== r.beat) {
      r.beat = s[7];
      r.heardAt = S.now;
    }
    // Someone whose connection died is taken out of the arena, not left standing there soaking up shots
    if (!s || (!r.bot && S.now - r.heardAt > 10)) {
      r.holder.visible = false;
      r.seen = false;
      continue;
    }
    r.target.set(s[0], s[1], s[2]);
    r.targetYaw = s[3];
    const suit = SUIT_ORDER[s[5]] ?? 'marine';
    if (suit !== r.suit) {
      giveBack(id);
      // The plates fly off where they stood, unless they went somewhere else entirely, as at the start of a round
      if (suit === 'marine' && r.seen && !r.dead && r.pos.distanceToSquared(r.target) < 36) burst(r.avatar, speed.subVectors(r.target, r.pos).multiplyScalar(10));
      r.suit = suit;
      r.spotted = false;
      fitShield(r.shield, suit);
      r.avatar = swapAvatar(r.holder, r.avatar, suit, r.color);
      if (suit === 'marine') (r.avatar.userData.rig as Rig).aux.eject = 0.75;
    }
    const wasDead = r.dead;
    const wasCloaked = r.cloaked;
    const wasSpotted = r.spotted;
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
    r.pitch += (s[4] - r.pitch) * k;
    r.thrusting = (s[6] & 2) === 2;
    r.grounded = (s[6] & 32) === 32;
    r.slideT = s[6] & 64 ? 1 : 0;
    r.move = MOVES[s[8]] ?? 'none';
    r.suitT = s[9] ?? 1;
    r.armor01 = s[10] ?? 1;
    r.reloadT = s[11] ?? 1;
    r.held = s[12] ?? 0;
    r.overT = s[6] & 128 ? 1 : 0;
    if (!wasDead && r.dead) {
      fx.death(r.pos);
      fell(id, r, speed.subVectors(r.target, r.pos).multiplyScalar(12).clampLength(0, 14));
      play('death', { at: r.pos });
    }
    // Of cloaked players (flag 8) only a shimmer is left, see bodies.ts; a Kestrel close by sees them
    r.protected = (s[6] & 16) === 16;
    showShield(r.shield, (s[6] & 4) === 4, r.protected);
    r.cloaked = (s[6] & 8) === 8;
    // A little further once seen, or they would flicker at the edge
    const spotted = r.cloaked && !r.dead && !me.dead && me.suit === 'kestrel' && me.suitT >= 1 && r.pos.distanceTo(me.pos) < SPOT + (r.spotted ? 1.5 : 0);
    if (spotted !== r.spotted) {
      r.spotted = spotted;
      giveBack(id);
      setGhost(r.avatar, spotted);
    }
    if (r.cloaked && !spotted && !r.dead && !wasDead && (!wasCloaked || wasSpotted)) vanished(id, r);
    r.holder.visible = !r.dead && (!r.cloaked || spotted);
    r.holder.position.copy(r.pos);
    r.avatar.rotation.y = r.yaw;
    if (!r.holder.visible) continue;
    animateAvatar(r.avatar, r, S.now, { armour: r.armor01, fort: r.shield.visible && !r.protected, over: r.overT > 0 });
    if (suit !== 'marine' && r.suitT >= 1 && !r.cloaked) fx.weakSpot(r.avatar, suit, dt);
  }
  drawFields();
}

const speed = new THREE.Vector3();

const shownFields = new Map<Field, THREE.Group>();

/** Shows heavy ground for as long as it lasts: rings sink down the column to say what it does. */
function drawFields() {
  for (const [f, g] of shownFields) {
    if (fields.includes(f)) continue;
    scene.remove(g);
    disposeAvatar(g);
    shownFields.delete(f);
  }
  for (const f of fields) {
    let g = shownFields.get(f);
    if (!g) {
      g = makeField(FIELD.radius, FIELD.height, SUITS.gyre.color);
      g.position.copy(f.p);
      shownFields.set(f, g);
      scene.add(g);
    }
    // Opens fast and closes in the last moments
    poseField(g, f.left, S.now);
  }
}

export function poseField(g: THREE.Group, left: number, now: number) {
  const size = Math.min(1, (FIELD.seconds - left) * 5 + 0.1, left * 4 + 0.05);
  g.scale.set(size, 1, size);
  (g.userData.rings as THREE.Mesh[]).forEach((ring, i, all) => {
    const k = (now * 0.7 + i / all.length) % 1;
    ring.position.y = FIELD.height * (1 - k) ** 2;
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.65 * Math.min(1, k * 4);
  });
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
