/** Shooting, projectiles, damage, death and respawning. */
import * as THREE from 'three';
import { SUITS, HITBOX, PROJ, type Weapon } from './suits.ts';
import { rayWorld, rayBox, inCore, pickSpawn } from './world.ts';
import { me, type Drone, remotes, rockets, nameOf, arr, S } from './state.ts';
import { scene, fx } from './scene.ts';
import { toast, hitmarker, feed } from './hud.ts';
import { el } from './dom.ts';
import { send, share } from './net.ts';
import { hosting, bots } from './session.ts';
import { drones, dronesActive } from './fighters.ts';
import { loseSuit } from './skills.ts';
import { kick, fwd, right, flat, camPos, pivot, tmp, tmp2 } from './view.ts';
import { play } from './sound.ts';

/** Flying suits cannot use weapons while their thrusters are firing; drifting or falling in the air is fine. */
export function weaponsLocked() {
  return S.match.phase === 'end' || SUITS[me.suit].lift > 0 && me.thrusting;
}

export type HitKind = 'none' | 'world' | 'player' | 'drone' | 'me';

export interface Hit {
  t: number;
  kind: HitKind;
  id?: string;
  drone?: Drone;
}

/** Nearest thing along a ray: arena, other players, drones and (optionally) the local player. */
export function castRay(o: THREE.Vector3, d: THREE.Vector3, max: number, skipId?: string, includeMe = false): Hit {
  const hit: Hit = { t: max, kind: 'none' };
  const w = rayWorld(o, d);
  if (w < hit.t) {
    hit.t = w;
    hit.kind = 'world';
  }
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen || id === skipId) continue;
    const p = r.pos;
    const [w2, h] = HITBOX[r.suit];
    const t = rayBox(o, d, p.x - w2, p.y, p.z - w2, p.x + w2, p.y + h, p.z + w2);
    if (t < hit.t) {
      hit.t = t;
      hit.kind = 'player';
      hit.id = id;
    }
  }
  if (dronesActive()) {
    for (const dr of drones) {
      if (dr.respawnAt) continue;
      const p = dr.pos;
      const t = rayBox(o, d, p.x - 0.8, p.y - 0.8, p.z - 0.8, p.x + 0.8, p.y + 0.8, p.z + 0.8);
      if (t < hit.t) {
        hit.t = t;
        hit.kind = 'drone';
        hit.drone = dr;
      }
    }
  }
  if (includeMe && !me.dead) {
    const p = me.pos;
    const [w2, h] = HITBOX[me.suit];
    const t = rayBox(o, d, p.x - w2, p.y, p.z - w2, p.x + w2, p.y + h, p.z + w2);
    if (t < hit.t) {
      hit.t = t;
      hit.kind = 'me';
    }
  }
  return hit;
}

/** Someone else is standing in the core. */
export function coreContested() {
  return [...remotes.values()].some((r) => r.seen && !r.dead && inCore(r.pos));
}

export function addCharge(amount: number) {
  if (me.suit === 'marine') me.charge = Math.min(100, me.charge + amount);
}

/** Delivers damage to whoever owns the target: this player, a bot run here, or another client. */
export function hurt(id: string, dmg: number, from: string) {
  if (id === me.id) applyDamage(dmg, from);
  else if (hosting() && remotes.get(id)?.bot) bots.damage(id, dmg, from);
  else send('hit', { t: id, d: dmg, by: from });
}

export function damagePlayer(id: string, dmg: number) {
  if (S.match.phase === 'end' || remotes.get(id)?.protected) return;
  hurt(id, dmg, me.id);
  hitmarker();
  addCharge(dmg * 0.15);
}

export function damageDrone(dr: Drone, dmg: number) {
  if (dr.respawnAt) return;
  dr.hp -= dmg;
  hitmarker();
  if (dr.hp <= 0) {
    dr.respawnAt = S.now + 3;
    dr.mesh.visible = false;
    fx.explosion(dr.pos, 2.5, 'drone');
    play('droneDown', { at: dr.pos });
    addCharge(25);
  }
}

export const aim = new THREE.Vector3();

export const muzzle = new THREE.Vector3();

/** Works out where the crosshair points (`aim`) and where shots leave from (`muzzle`). Returns the shot direction. */
export function takeAim(): THREE.Vector3 {
  if (me.suit === 'marine') {
    // First person: the camera is the eye
    const sight = castRay(camPos, fwd, 300);
    aim.copy(camPos).addScaledVector(fwd, sight.t);
    muzzle.copy(camPos).addScaledVector(right, 0.2).addScaledVector(fwd, 0.5);
    muzzle.y -= 0.16;
    if (sight.t < 1.2) return fwd.clone();
  } else {
    // Third person: ignore anything between the camera and the suit
    const skip = Math.max(0, tmp.subVectors(pivot, camPos).dot(fwd));
    tmp.copy(camPos).addScaledVector(fwd, skip);
    const sight = castRay(tmp, fwd, 300);
    aim.copy(tmp).addScaledVector(fwd, sight.t);
    muzzle.copy(me.pos).addScaledVector(right, 0.35).addScaledVector(flat, 0.6);
    muzzle.y += 1.4;
  }
  return tmp2.subVectors(aim, muzzle).normalize().clone();
}

export function fire(w: Weapon, spreadMul = 1) {
  me.protT = 0;
  const base = takeAim();
  const spread = w.spread * spreadMul;
  const ends: THREE.Vector3[] = [];
  const dealt = new Map<string, number>();
  for (let i = 0; i < w.pellets; i++) {
    const d = base.clone();
    d.x += (Math.random() - 0.5) * 2 * spread;
    d.y += (Math.random() - 0.5) * 2 * spread;
    d.z += (Math.random() - 0.5) * 2 * spread;
    d.normalize();
    const hit = castRay(muzzle, d, w.range);
    const end = muzzle.clone().addScaledVector(d, hit.t);
    ends.push(end);
    if (hit.kind === 'player') dealt.set(hit.id!, (dealt.get(hit.id!) ?? 0) + w.damage);
    else if (hit.kind === 'drone') damageDrone(hit.drone!, w.damage);
  }
  for (const [id, dmg] of dealt) damagePlayer(id, dmg);
  fx.shot(muzzle, ends, w.color);
  send('shot', { o: arr(muzzle), e: ends.map(arr), c: w.color, w: w.name });
  kick(0.08);
  play('shot', { kind: w.name });
}

/** Fires an explosive projectile of the given kind at the crosshair. */
export function launch(kind: number, spread = 0) {
  me.protT = 0;
  const d = takeAim();
  if (spread) {
    d.x += (Math.random() - 0.5) * 2 * spread;
    d.y += (Math.random() - 0.5) * 2 * spread;
    d.z += (Math.random() - 0.5) * 2 * spread;
    d.normalize();
  }
  if (kind === 2) d.setY(d.y + 0.18).normalize();
  spawnRocket(muzzle.clone(), d, true, me.id, kind);
  send('rocket', { o: arr(muzzle), d: [+d.x.toFixed(3), +d.y.toFixed(3), +d.z.toFixed(3)], k: kind });
  kick(0.12);
  play('launch', { kind });
}

export const UPV = new THREE.Vector3(0, 1, 0);

export const rocketGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.7, 8);

export function spawnRocket(pos: THREE.Vector3, dir: THREE.Vector3, auth: boolean, ownerId: string, kind: number) {
  const P = PROJ[kind] ?? PROJ[0];
  const mesh = new THREE.Mesh(rocketGeo, new THREE.MeshBasicMaterial({ color: 0xffc27a }));
  mesh.scale.setScalar(P.size);
  mesh.quaternion.setFromUnitVectors(UPV, dir);
  mesh.position.copy(pos);
  scene.add(mesh);
  rockets.push({ mesh, pos, vel: dir.clone().multiplyScalar(P.speed), dir: dir.clone(), auth, ownerId, life: 4, kind });
}

export function explode(p: THREE.Vector3, auth: boolean, kind: number, owner: string) {
  const P = PROJ[kind] ?? PROJ[0];
  const radius = P.splash;
  fx.explosion(p, radius, kind);
  play('explode', { kind, at: p });
  if (!auth) return;
  const byMe = owner === me.id;
  const falloff = (dist: number) => Math.round(P.damage * (1 - 0.6 * (dist / radius)));
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen) continue;
    const dist = tmp.copy(r.pos).setY(r.pos.y + 0.9).distanceTo(p);
    if (dist >= radius) continue;
    if (byMe) damagePlayer(id, falloff(dist));
    else hurt(id, Math.round(falloff(dist) * (id === owner ? 0.4 : 1)), owner);
  }
  if (dronesActive()) {
    for (const dr of drones) {
      const dist = dr.pos.distanceTo(p);
      if (dist < radius) damageDrone(dr, falloff(dist));
    }
  }
  const self = tmp.copy(me.pos).setY(me.pos.y + 0.9).distanceTo(p);
  if (self < radius) applyDamage(Math.round(falloff(self) * (byMe ? 0.4 : 1)), owner);
}

export function updateRockets(dt: number) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.vel.y -= PROJ[r.kind].gravity * dt;
    const speed = r.vel.length();
    r.dir.copy(r.vel).divideScalar(speed);
    const step = speed * dt;
    const hit = castRay(r.pos, r.dir, step, r.ownerId, r.ownerId !== me.id);
    r.life -= dt;
    if (hit.kind !== 'none' || r.life <= 0) {
      r.pos.addScaledVector(r.dir, Math.max(0, hit.t - 0.05));
      explode(r.pos, r.auth, r.kind, r.ownerId);
      scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
      rockets.splice(i, 1);
    } else {
      r.pos.addScaledVector(r.dir, step);
      r.mesh.position.copy(r.pos);
      r.mesh.quaternion.setFromUnitVectors(UPV, r.dir);
    }
  }
}

export function applyDamage(dmg: number, from: string) {
  if (me.dead || me.protT > 0 || S.match.phase === 'end') return;
  me.hurtAt = S.now;
  play('hurt');
  const src = remotes.get(from);
  el.hurtDir.style.visibility = src ? 'visible' : 'hidden';
  if (src) {
    tmp.subVectors(src.pos, me.pos);
    const ahead = -Math.sin(me.yaw) * tmp.x - Math.cos(me.yaw) * tmp.z;
    const side = Math.cos(me.yaw) * tmp.x - Math.sin(me.yaw) * tmp.z;
    el.hurtDir.style.transform = `rotate(${Math.atan2(side, ahead)}rad)`;
  }
  if (me.fortT > 0) dmg = Math.round(dmg * 0.4);
  if (me.suit !== 'marine') {
    me.armor -= dmg;
    if (me.armor <= 0) loseSuit(true);
  } else {
    me.hp -= dmg;
    if (me.hp <= 0) die(from);
  }
}

export function die(from: string) {
  me.dead = true;
  me.hp = 0;
  me.deaths++;
  me.respawnAt = S.now + 3;
  const killer = remotes.get(from);
  el.deadBy.textContent = killer
    ? `${killer.name} got you${killer.suit === 'marine' ? ' on foot' : ` in the ${SUITS[killer.suit].name}`} · redeploying…`
    : 'That one was on you · redeploying…';
  loseSuit(false);
  fx.death(me.pos);
  play('death', { at: me.pos });
  share();
  send('kill', { k: from, v: me.id });
  onKill(from, me.id);
}

export function onKill(killer: string, victim: string) {
  feed(killer === victim ? `${nameOf(victim)} blew themselves up` : `${nameOf(killer)} ▸ ${nameOf(victim)}`);
  if (killer !== victim && hosting()) bots.credit(killer);
  if (killer === me.id && victim !== me.id) {
    me.kills++;
    addCharge(35);
    share();
    toast(`YOU GOT ${nameOf(victim)}`);
    play('kill');
  }
}

export function respawn() {
  const enemies = [...remotes.values()].filter((r) => r.seen && !r.dead).map((r) => r.pos);
  const [x, z] = pickSpawn(enemies);
  me.pos.set(x, 0, z);
  me.vel.set(0, 0, 0);
  me.yaw = Math.atan2(x, z);
  me.pitch = 0;
  me.hp = 100;
  me.protT = 2;
  me.dead = false;
}
