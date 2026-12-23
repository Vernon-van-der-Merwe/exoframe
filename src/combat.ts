/** Shooting, projectiles, damage, death and respawning. */
import * as THREE from 'three';
import { SIZES, SUITS, HITBOX, SLIDE_HEIGHT, PROJ, type SuitId, type Weapon } from './suits.ts';
import { blast, charge, CHARGE, FIELD, FORTIFY, heavyAt, isBehind, isHead, pelletDir, reward, shotHarm, slamAt, slamReach, soak, worth, type Harm } from './rules.ts';
import { current, rayWorld, rayBox, inCore, pickSpawn } from './world.ts';
import { me, type Drone, type Remote, remotes, rockets, nameOf, arr, S } from './state.ts';
import { beats, canFire, EARLY, gunOf, lastRounds, PAUSE, rearm, roundsIn, spend, startReload, SWAP, swap, tickReload, type Beat } from './ammo.ts';
import { input } from './input.ts';
import { scene, fx } from './scene.ts';
import { toast, hitmarker, feed, showFoe, warnBack } from './hud.ts';
import { hitBySuit, hitSuit } from './tips.ts';
import { el } from './dom.ts';
import { send, share } from './net.ts';
import { hosting, bots } from './session.ts';
import { drones, dronesActive } from './fighters.ts';
import { loseSuit } from './skills.ts';
import { pushMe } from './movement.ts';
import { settle } from './body.ts';
import { lookFrom } from './nav.ts';
import { firstPerson, kick, fwd, right, flat, camPos, pivot, tmp, tmp2 } from './view.ts';
import { blastAt, launched, shotBy } from './bodies.ts';
import { play } from './sound.ts';
import { killed, note } from './replay.ts';

/** Flying flat out takes both hands. Hovering, gliding, rising and dashing leave them free. */
export function weaponsLocked() {
  return S.match.phase === 'end' || me.move === 'cruise' || me.move === 'dive';
}

export type HitKind = 'none' | 'world' | 'player' | 'drone' | 'me';

export interface Hit {
  t: number;
  kind: HitKind;
  id?: string;
  drone?: Drone;
}

/** Where a ray meets a fighter's hitbox, which drops while they slide. */
function rayFighter(o: THREE.Vector3, d: THREE.Vector3, f: { pos: THREE.Vector3; suit: SuitId; slideT: number }) {
  const p = f.pos;
  const [w, h] = HITBOX[f.suit];
  return rayBox(o, d, p.x - w, p.y, p.z - w, p.x + w, p.y + h * (f.slideT > 0 ? SLIDE_HEIGHT : 1), p.z + w);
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
    const t = rayFighter(o, d, r);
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
    const t = rayFighter(o, d, me);
    if (t < hit.t) {
      hit.t = t;
      hit.kind = 'me';
    }
  }
  return hit;
}

/** Someone else is standing in the core on foot. Mechs neither charge there nor keep others from it. */
export function coreContested() {
  return [...remotes.values()].some((r) => r.seen && !r.dead && r.suit === 'marine' && inCore(r.pos));
}

/** How many others wear a suit, and how many others there are. */
export function enemySuits(): [suited: number, all: number] {
  const all = [...remotes.values()].filter((r) => r.seen);
  return [all.filter((r) => !r.dead && r.suit !== 'marine').length, all.length];
}

export const addCharge = (amount: number) => charge(me, amount);

/** Delivers damage, and any shove that comes with it, to whoever owns the target: this player, a bot run here, or another client. */
export function hurt(id: string, harm: Harm, from: string) {
  if (id === me.id) applyDamage(harm, from);
  else if (hosting() && remotes.get(id)?.bot) bots.damage(id, harm, from);
  else send('hit', { t: id, d: harm.foot, a: harm.suit, by: from, ...(harm.back && { b: 1 }), ...(harm.push && { v: arr(harm.push) }) });
}

export function damagePlayer(id: string, harm: Harm) {
  const r = remotes.get(id);
  if (!r || S.match.phase === 'end' || r.protected) return;
  hurt(id, harm, me.id);
  if (r.suit === 'marine') hitmarker(harm.head ? 'head' : '');
  else {
    hitmarker(harm.suit < SUITS[r.suit].armor * 0.012 ? 'weak' : harm.back ? 'back' : '');
    showFoe(id);
    hitSuit(!!harm.back);
  }
  addCharge(worth(harm, r.suit, r.suitT) * CHARGE.damage);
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

/** Keeps the muzzle on this side of a wall someone is pressed against, or what they fire would go off inside it. */
function clearMuzzle(from: THREE.Vector3) {
  const far = tmp.subVectors(muzzle, from).length();
  const wall = rayWorld(from, tmp.divideScalar(far));
  if (wall < far + 0.05) muzzle.copy(from).addScaledVector(tmp, Math.max(0, wall - 0.05));
}

/** Works out where the crosshair points (`aim`) and where shots leave from (`muzzle`). Returns the shot direction. */
export function takeAim(): THREE.Vector3 {
  if (firstPerson()) {
    // First person: the camera is the eye
    const sight = castRay(camPos, fwd, 300);
    aim.copy(camPos).addScaledVector(fwd, sight.t);
    muzzle.copy(camPos).addScaledVector(right, 0.2).addScaledVector(fwd, 0.5);
    muzzle.y -= 0.16;
    clearMuzzle(camPos);
    if (sight.t < 1.2) return fwd.clone();
  } else {
    // Third person: ignore anything between the camera and the suit
    const skip = Math.max(0, tmp.subVectors(pivot, camPos).dot(fwd));
    tmp.copy(camPos).addScaledVector(fwd, skip);
    const sight = castRay(tmp, fwd, 300);
    aim.copy(tmp).addScaledVector(fwd, sight.t);
    const { half, height } = SIZES[me.suit];
    muzzle.copy(me.pos).addScaledVector(right, half * 0.8).addScaledVector(flat, half + 0.15);
    muzzle.y += height * 0.76;
    clearMuzzle(tmp2.copy(me.pos).setY(muzzle.y));
  }
  return tmp2.subVectors(aim, muzzle).normalize().clone();
}

let fireAsk = 0;

/** Once a frame: swapping, reloading and shooting. */
export function updateGun(dt: number) {
  const free = S.locked && !me.dead;
  // The second gun is for suits
  if (free && input.swapPressed && !current.onFoot && swap(me)) {
    me.nextShot = S.now + SWAP;
    play('swap');
  }
  if (free && input.reloadPressed) startReload(me);
  if (!me.dead) for (const b of tickReload(me, dt)) reloadBeat(b, gunOf(me));
  const ready = S.now >= me.nextShot;
  if (free && input.firePressed && roundsIn(me) <= 0) play('dry');
  if (free && input.firePressed) fireAsk = S.now + EARLY;
  if (free && ready && (input.firing || S.now < fireAsk) && !weaponsLocked() && canFire(me)) {
    fireAsk = 0;
    const w = gunOf(me);
    const left = spend(me);
    me.nextShot = S.now + 1 / w.rate + (left ? 0 : PAUSE);
    me.cloakT = 0;
    fire(w, me.ads ? 0.3 : 1);
    const last = lastRounds(left, w);
    if (last) play('lastRounds', { kind: last });
  } else if (!me.dead && ready && roundsIn(me) <= 0 && startReload(me) && input.firing) play('dry');
  input.swapPressed = input.reloadPressed = input.firePressed = false;
  watchOthers();
}

/** What is seen and heard of a reload at each of its beats. `by` is left out for this player. */
function reloadBeat(b: Beat, w: Weapon, by?: Remote) {
  const { pos, yaw, suit } = by ?? me;
  if (b === 'out') fx.magazine(pos, yaw, SIZES[suit].height, w.casing ? 0x3a414c : w.color, !by);
  play('reload', { kind: b, at: by && pos });
}

const reloading = new WeakMap<Remote, number>();
/** Everyone else's reloads, from what they share. */
function watchOthers() {
  for (const r of remotes.values()) {
    const from = reloading.get(r) ?? 1;
    reloading.set(r, r.reloadT);
    if (r.reloadT < 1 && r.holder.visible) for (const b of beats(from, r.reloadT)) reloadBeat(b, gunOf(r), r);
  }
}

export function fire(w: Weapon, spreadMul = 1) {
  me.protT = 0;
  const base = takeAim();
  const ends: THREE.Vector3[] = [];
  const dealt = new Map<string, [pellets: number, heads: number]>();
  // Close up the gun can be past the middle of whoever it hits, so what counts is where the shooter stands
  const behind = (id: string) => isBehind(remotes.get(id)!.yaw, remotes.get(id)!.pos, me.pos);
  for (let i = 0; i < w.pellets; i++) {
    const d = pelletDir(base, w, i, spreadMul);
    const hit = castRay(muzzle, d, w.range);
    const end = muzzle.clone().addScaledVector(d, hit.t);
    ends.push(end);
    if (hit.kind === 'player') {
      const r = remotes.get(hit.id!)!;
      const [pellets, heads] = dealt.get(hit.id!) ?? [0, 0];
      dealt.set(hit.id!, [pellets + 1, heads + (isHead(r, end.y, r.slideT > 0 ? SLIDE_HEIGHT : 1) ? 1 : 0)]);
    }
    else if (hit.kind === 'drone') damageDrone(hit.drone!, w.damage);
  }
  for (const [id, [pellets, heads]] of dealt) damagePlayer(id, shotHarm(w, pellets, behind(id), heads));
  fx.shot(muzzle, ends, w.color, w.casing);
  send('shot', { o: arr(muzzle), e: ends.map(arr), c: w.color, w: w.name });
  shotBy(me.id, muzzle, ends, w.name);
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
  // Lobbed ones leave a little above the crosshair
  if (kind >= 2) d.setY(d.y + (kind === 2 ? 0.18 : 0.08)).normalize();
  spawnRocket(muzzle.clone(), d, true, me.id, kind);
  send('rocket', { o: arr(muzzle), d: [+d.x.toFixed(3), +d.y.toFixed(3), +d.z.toFixed(3)], k: kind });
  kick(0.12);
  play('launch', { kind });
}

export const UPV = new THREE.Vector3(0, 1, 0);

export const rocketGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.7, 8);

export function spawnRocket(pos: THREE.Vector3, dir: THREE.Vector3, auth: boolean, ownerId: string, kind: number) {
  const P = PROJ[kind] ?? PROJ[0];
  const mesh = new THREE.Mesh(rocketGeo, new THREE.MeshBasicMaterial({ color: P.color }));
  mesh.scale.setScalar(P.size);
  mesh.quaternion.setFromUnitVectors(UPV, dir);
  mesh.position.copy(pos);
  scene.add(mesh);
  rockets.push({ mesh, pos, vel: dir.clone().multiplyScalar(P.speed), dir: dir.clone(), auth, ownerId, life: 4, kind });
  launched(ownerId, kind);
  note('launch', ownerId, [pos, dir], '', kind);
}

export function explode(p: THREE.Vector3, auth: boolean, kind: number, owner: string) {
  const radius = (PROJ[kind] ?? PROJ[0]).splash;
  fx.explosion(p, radius, kind);
  play('explode', { kind, at: p });
  blastAt(p, kind, owner);
  note('blast', owner, [p], '', kind);
  if (!auth) return;
  const byMe = owner === me.id;
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen) continue;
    const hit = blast(kind, p, r.pos, id === owner, SIZES[r.suit].height);
    if (!hit) continue;
    if (byMe) damagePlayer(id, hit);
    else hurt(id, hit, owner);
  }
  if (dronesActive()) {
    for (const dr of drones) {
      const hit = blast(kind, p, tmp.copy(dr.pos).setY(dr.pos.y - 0.9), false);
      if (hit) damageDrone(dr, hit.foot);
    }
  }
  const self = blast(kind, p, me.pos, byMe, SIZES[me.suit].height);
  if (self) applyDamage(self, owner);
}

/** A Bastion hits the ground: hurts and throws whoever stands close. `fell` is how fast it came down. */
export function slam(p: THREE.Vector3, fell: number, owner = me.id) {
  const reach = slamReach(fell);
  showSlam(p, owner, reach);
  send('slam', { p: arr(p), by: owner, r: +reach.toFixed(2) });
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen || id === owner) continue;
    const hit = slamAt(fell, p, r.pos);
    if (!hit) continue;
    if (owner === me.id) damagePlayer(id, hit);
    else hurt(id, hit, owner);
  }
  const hit = owner !== me.id && !me.dead && slamAt(fell, p, me.pos);
  if (hit) applyDamage(hit, owner);
}

/** The ring along the ground stops where the landing stops hurting. */
export function showSlam(p: THREE.Vector3, owner: string, reach: number) {
  note('slam', owner, [p], '', reach);
  fx.slam(p, reach);
  if (p.distanceTo(me.pos) < 14) fx.shake = Math.min(1, fx.shake + (owner === me.id ? 0.55 : 0.3));
  play('slam', owner === me.id ? {} : { at: p.clone() });
}

export function updateRockets(dt: number) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.vel.y -= (PROJ[r.kind].gravity + (heavyAt(r.pos, r.ownerId) ? FIELD.shellDrop : 0)) * dt;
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

export function applyDamage(harm: Harm, from: string) {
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
  if (src && src.suit !== 'marine') hitBySuit();
  if (harm.push) pushMe(harm.push, me.fortT > 0 ? FORTIFY.push : 1);
  if (harm.back && me.suit !== 'marine') warnBack();
  const suit = me.suit;
  const end = soak(me, harm, me.fortT > 0 ? FORTIFY.damage : 1);
  if (end === 'died') die(from);
  if (end !== 'broke') return;
  loseSuit(true);
  send('broke', { k: from, v: me.id, s: suit });
  onBroke(from, me.id, suit);
}

/** Someone's armour ran out. Whoever did it earns a good part of a suit. */
export function onBroke(by: string, victim: string, suit: SuitId) {
  if (by === victim) return;
  feed(`${nameOf(by)} ▸ ${nameOf(victim)}'s ${SUITS[suit].name}`, by, victim);
  if (hosting()) bots.broke(by);
  if (by !== me.id) return;
  reward(me, 'broke');
  toast(`${SUITS[suit].name.toUpperCase()} BROKEN`);
}

export function die(from: string) {
  me.dead = true;
  me.hp = 0;
  me.deaths++;
  me.respawnAt = S.now + 3;
  const killer = remotes.get(from);
  const how = !killer ? '' : killer.suit === 'marine' ? ' on foot' : ` in the ${SUITS[killer.suit].name}`;
  el.deadBy.textContent = `${from === me.id ? 'That one was on you' : `${nameOf(from)} got you${how}`} · redeploying…`;
  loseSuit(false);
  fx.death(me.pos);
  play('death', { at: me.pos });
  share();
  send('kill', { k: from, v: me.id });
  onKill(from, me.id);
}

export function onKill(killer: string, victim: string) {
  killed(killer, victim);
  feed(killer === victim ? `${nameOf(victim)} blew themselves up` : `${nameOf(killer)} ▸ ${nameOf(victim)}`, killer, victim);
  if (killer !== victim && hosting()) bots.credit(killer);
  if (killer === me.id && victim !== me.id) {
    me.kills++;
    reward(me, 'kill');
    share();
    toast(`YOU GOT ${nameOf(victim)}`);
    play('kill');
  }
}

export function respawn() {
  const enemies = [...remotes.values()].filter((r) => r.seen && !r.dead).map((r) => r.pos);
  const spot = pickSpawn(enemies);
  const [x, z, y = 0] = spot;
  me.pos.set(x, y, z);
  me.vel.set(0, 0, 0);
  settle(me);
  rearm(me);
  me.yaw = lookFrom(spot);
  me.pitch = 0;
  me.hp = 100;
  me.protT = 2;
  me.dead = false;
}
