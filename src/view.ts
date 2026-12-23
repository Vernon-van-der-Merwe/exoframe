/** Camera, first-person gun and the local player model. */
import * as THREE from 'three';
import { SIZES, SUITS, type SuitId } from './suits.ts';
import { moveArm, newArm } from './arm.ts';
import { buildAvatar, disposeAvatar, fitShield, setGhost, makeShield, showShield } from './models.ts';
import { animateAvatar } from './animate.ts';
import { me, S, settings } from './state.ts';
import { scene, camera, fx, mood } from './scene.ts';
import { makeGun, SIGHT } from './gun.ts';
import { reloading } from './reloads.ts';
import { makeVisor, muzzleOf, plateOf, poseHands, seamOf, spentOf } from './hands.ts';
import { burst } from './plates.ts';
import { pulledOut } from './tape.ts';

export const myHolder = new THREE.Group();

export let myAvatar = buildAvatar('marine', me.color);

myHolder.add(myAvatar);

scene.add(myHolder);

export const myShield = makeShield();

myHolder.add(myShield);

// First-person weapon, shown while on foot
export const viewGun = new THREE.Group();

/** The gun is drawn small and close, which looks the same but keeps it out of walls. */
export const NEAR = 0.4;
viewGun.scale.setScalar(NEAR);

const gun = makeGun(me.color);

viewGun.add(gun.group, gun.lance.group);

camera.add(viewGun, ...gun.hands.map((h) => h.group));

const visor = makeVisor();

camera.add(visor.group);

scene.add(camera);

const muzzleAt = new THREE.Vector3();

fx.barrel = () => (viewGun.visible ? { p: muzzleOf(gun).getWorldPosition(muzzleAt).clone(), scale: NEAR * 0.75 } : undefined);

const wellAt = new THREE.Vector3();
fx.well = () => (viewGun.visible ? spentOf(gun).localToWorld(wellAt.set(0, -0.15, 0)).clone() : undefined);

/** A value that springs back to zero after being pushed. */
class Spring {
  x = 0;
  v = 0;
  private stiff: number;
  private damp: number;
  constructor(stiff: number, damp: number) {
    this.stiff = stiff;
    this.damp = damp;
  }
  step(dt: number) {
    // Small steps keep it steady at low frame rates
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += (-this.stiff * this.x - this.damp * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

const back = new Spring(420, 26);
const climb = new Spring(300, 20);
const twist = new Spring(260, 16);
const zoom = new Spring(260, 24);
const dip = new Spring(170, 17);
// Quick and small: a gun that swings after the view makes the mouse feel late
const swayX = new Spring(600, 48);
const swayY = new Spring(600, 48);
const lean = new Spring(120, 18);

/** How far into each pose the gun is, 0 to 1. */
const pose = { aim: 0, run: 0, slide: 0, heat: 0 };
let stride = 0;
let last = { now: 0, yaw: 0, pitch: 0, hurt: 0 };

/** Rebuilds the local player's model after a suit change. A suit that `burst` leaves its plates flying. */
export function showMySuit(broken = false) {
  if (broken) burst(myAvatar, me.vel);
  myAvatar = swapAvatar(myHolder, myAvatar, me.suit, me.color);
  solid = 1;
  fitShield(myShield, me.suit);
  gun.paint(plateOf(), seamOf());
  visor.paint(plateOf(), seamOf());
}

/** Recoil from firing. The view never turns, so shots still land on the crosshair. */
export function kick(amount: number) {
  const calm = me.ads ? 0.45 : 1;
  back.v += amount * 22 * calm;
  climb.v += amount * 26 * calm;
  twist.v += (Math.random() - 0.5) * amount * 40 * calm;
  zoom.v += amount * (firstPerson() ? 60 : 190);
  pose.heat = Math.min(1, pose.heat + amount * 1.2);
  if (!firstPerson()) fx.shake = Math.min(1, fx.shake + amount * 0.9);
}

export function swapAvatar(holder: THREE.Group, old: THREE.Group, suit: SuitId, tint: number) {
  holder.remove(old);
  disposeAvatar(old);
  const next = buildAvatar(suit, tint);
  holder.add(next);
  return next;
}

export const fwd = new THREE.Vector3();

export const right = new THREE.Vector3();

export const flat = new THREE.Vector3();

export const camPos = new THREE.Vector3();

export const pivot = new THREE.Vector3();

export const tmp = new THREE.Vector3();

export const tmp2 = new THREE.Vector3();

export let eye = 1.62;

/** How solid the player's own suit is drawn, 0 to 1: less while cloaked, or where it would cover the view. */
let solid = 1;

/** How far out the camera is: 0 in first person, 1 behind the suit. It pulls back once a suit's helmet has closed. */
export let camOut = 0;
export const firstPerson = () => camOut < 0.5;

/** How far the camera trails behind after walking up a step, so stairs feel like a slope. */
let trail = 0;

/** Going down: seconds since this player died, which side they fall to, and how far they are down, 0 to 1. */
const fall = { t: 0, side: 1, k: 0 };
/** Seconds until the view has come to rest. The replay takes over soon after, see replay.ts. */
const FALL = 0.55;
/** How high the eyes end up, and how far the head tips over. */
const LYING = { eye: 0.34, roll: 0.42 };

function goDown(dt: number) {
  const down = me.dead && me.deployed;
  if (down && !fall.t) fall.side = Math.random() < 0.5 ? -1 : 1;
  fall.t = down ? fall.t + dt : 0;
  // Slowly at first, as the knees give, and one small settle at the end. Without camera motion the view stays where it was
  const k = Math.min(1, fall.t / FALL);
  fall.k = (k * k * (3 - 2 * k) + Math.sin(THREE.MathUtils.clamp((fall.t - FALL) / 0.18, 0, 1) * Math.PI) * -0.035) * settings.motion;
}

/** The gun slips out of the hands, which go limp. */
function dropGun() {
  const { t, side } = fall;
  const g = 2.6 * t * t;
  viewGun.position.x += side * 0.12 * t;
  viewGun.position.y += (0.25 * t - g) * NEAR;
  viewGun.position.z -= 0.35 * t * NEAR;
  viewGun.rotation.x -= 2.2 * t;
  viewGun.rotation.z += side * 3.4 * t;
  gun.hands.forEach((h, i) => {
    h.group.position.x += (i ? -1 : 1) * 0.1 * t;
    h.group.position.y -= 1.1 * t * t;
  });
}

export function updateCamera() {
  camOut = pulledOut(me.suit, me.suitT);
  const fp = firstPerson();
  const dt = Math.min(1 / 30, Math.max(0, S.now - last.now));
  const ease = (rate: number) => 1 - Math.exp(-rate * dt);
  move(dt, ease);
  goDown(dt);
  const fov = me.ads ? 46 : settings.fov - 10 * camOut;
  baseFov += (fov - baseFov) * ease(17);
  const wide = baseFov + widen * settings.motion - zoom.step(dt);
  if (Math.abs(camera.fov - wide) > 0.01) {
    camera.fov = wide;
    camera.updateProjectionMatrix();
  }

  trail = (trail + (me.dead ? 0 : me.rose)) * Math.exp(-15 * dt);
  let dist = 0;
  // On foot: first person, eye drops while sliding
  eye += ((me.slideT > 0 ? 0.95 : 1.62) - eye) * ease(21);
  pivot.copy(me.pos);
  pivot.y += THREE.MathUtils.lerp(eye, SIZES[me.suit].height * 0.86, camOut) - trail;
  camPos.copy(pivot);
  if (camOut > 0) {
    // In a suit: over the right shoulder, further out for the bulky suit, so it never covers the crosshair
    const [side, back, up] = SUITS[me.suit].camera;
    const place: [number, number, number] = [side * camOut, up * camOut, (back + stretch * settings.motion) * camOut];
    moveArm(arm, { pos: me.pos, vel: me.vel, size: SIZES[me.suit], turning }, pivot, right, fwd, place, dt, camPos);
    dist = camPos.distanceTo(pivot);
  } else arm = newArm();
  // Out of a broken suit the view glides back into the eyes. Only the picture does: shots leave from the eyes at once
  if (fp && !me.dead && outside) {
    glide.from.copy(camera.position).sub(camPos);
    glide.k = settings.motion;
  }
  outside = !fp;
  glide.k = me.dead || !fp ? 0 : Math.max(0, glide.k - dt / GLIDE);
  camPos.y += (dip.x + Math.sin(stride) ** 2 * 0.035 * walking * (1 - pose.aim * 0.8)) * settings.motion;
  camPos.y -= (camPos.y - me.pos.y - LYING.eye) * fall.k;
  // Shaking rolls and nudges the camera but never turns it, so the crosshair stays true
  const s = fx.shake * fx.shake * settings.motion;
  const t = S.now;
  camPos.addScaledVector(right, wobble(t, 1) * s * 0.12);
  camPos.y += wobble(t, 2) * s * 0.12;
  camera.position.copy(camPos).addScaledVector(glide.from, glide.k * glide.k * (3 - 2 * glide.k));
  // Lying down it looks along the ground, not into it
  camera.rotation.set(THREE.MathUtils.lerp(me.pitch, 0.08, fall.k * 0.7), me.yaw, wobble(t, 3) * s * 0.075 + lean.x * settings.motion + fall.side * LYING.roll * fall.k);

  myHolder.position.copy(me.pos);
  myHolder.rotation.y = me.yaw;
  myHolder.visible = camOut > 0 && !me.dead && dist > 1.2;
  showShield(myShield, me.fortT > 0, false);
  // Also while it still goes on out of sight, so its pieces are heard as they lock
  if (camOut > 0 || (me.suitT < 1 && !me.dead)) animateAvatar(myAvatar, me, S.now, { armour: me.armor / (SUITS[me.suit].armor || 1), fort: me.fortT > 0, over: me.overT > 0 });
  const show = Math.min(me.cloakT > 0 ? 0.25 : 1, camOut < 1 || arm.fade < 0.02 ? 1 : 1 - 0.85 * arm.fade);
  if (show !== solid) setGhost(myAvatar, (solid = show));

  // The view passes out through the helmet: hands and gun stay behind in the suit
  viewGun.visible = fp && (!me.dead || (fall.t > 0 && fall.t < 0.6)) && camOut < 0.12;
  if (viewGun.visible) poseGun();
  for (const h of gun.hands) h.group.visible = viewGun.visible;
  poseHands(gun, viewGun, NEAR, viewGun.visible);
  if (viewGun.visible && me.dead) dropGun();
  visor.pose(me.suit === 'marine' || me.dead ? 0 : me.suitT, camOut, camera);
}

let baseFov = 82;
/** Degrees the view widens with speed, metres the camera falls behind, and how fast the player turns, all smoothed. */
let widen = 0;
let stretch = 0;
let turning = 0;
/** How hard each character's landings push the view down. */
const LANDING: Record<SuitId, number> = { marine: 1, kestrel: 1, bastion: 1.9, wraith: 0.7, gyre: 0.5 };
let arm = newArm();
/** The way from the eyes to where the view was behind a suit, and how much of it is left, 1 to 0. */
const glide = { from: new THREE.Vector3(), k: 0 };
/** Seconds that takes. */
const GLIDE = 0.3;
let outside = false;
let walking = 0;

/** Smooth random movement between -1 and 1. */
const wobble = (t: number, seed: number) => Math.sin(t * 47 + seed * 11) * 0.5 + Math.sin(t * 31 + seed * 5) * 0.35 + Math.sin(t * 73 + seed * 3) * 0.15;

/** Works out how the player is moving, for everything that sways, bobs and dips. */
function move(dt: number, ease: (rate: number) => number) {
  const speed = Math.hypot(me.vel.x, me.vel.z);
  const running = me.grounded && speed > 9.5 && me.slideT <= 0;
  const on = firstPerson() && !me.dead;
  if (me.moments.includes('land')) dip.v -= Math.min(3, me.fell * 0.13) * LANDING[me.suit];
  if (me.hurtAt !== last.hurt) {
    fx.shake = Math.min(1, fx.shake + 0.22);
    twist.v += Math.random() > 0.5 ? 1.2 : -1.2;
  }
  // Turning drags the gun behind; the shortest way round avoids a jump at respawn
  const turn = Math.atan2(Math.sin(me.yaw - last.yaw), Math.cos(me.yaw - last.yaw));
  const calm = me.ads ? 0.25 : 1;
  swayX.v += THREE.MathUtils.clamp(turn, -0.15, 0.15) * 7 * calm;
  swayY.v += THREE.MathUtils.clamp(me.pitch - last.pitch, -0.15, 0.15) * 7 * calm;
  const side = me.vel.x * right.x + me.vel.z * right.z;
  // Tilts away from a wall it runs along, leans into turns when flying, and only ever rolls, so the aim stays put
  const flying = me.flying && !me.dead;
  turning += ((dt > 0 ? turn / dt : 0) - turning) * ease(9);
  const bank = THREE.MathUtils.clamp(turning * speed * 0.009, -0.3, 0.3);
  const wall = me.move === 'wallLeft' ? -0.2 : me.move === 'wallRight' ? 0.2 : 0;
  const tilt = me.dead ? 0 : wall + (flying ? bank - side * 0.004 : on ? -side * 0.0016 : 0) + (me.slideT > 0 ? 0.045 : 0);
  const all = me.dead ? 0 : me.vel.length();
  // On foot by the speed over the ground, so that hopping along does not make the view breathe. Only long falls add to it
  const fast = !firstPerson()
    ? THREE.MathUtils.clamp((all - 12) / 24, 0, 1) * 15
    : me.dead ? 0 : THREE.MathUtils.clamp((speed - 8.5) / 13.5, 0, 1) * 14 + THREE.MathUtils.clamp((-me.vel.y - 14) / 20, 0, 1) * 5;
  widen += (fast * (me.ads ? 0.2 : 1) + (me.dashT > 0 ? 6 : 0) - widen) * ease(me.dashT > 0 ? 20 : 6);
  stretch += (THREE.MathUtils.clamp((all - 10) / 25, 0, 1) * 1.4 - stretch) * ease(4);
  // Aiming down the sights, the view stays closer to level
  lean.v += tilt * (me.ads ? 0.4 : 1) * 120 * dt;

  pose.aim += ((on && me.ads ? 1 : 0) - pose.aim) * ease(16);
  pose.run += ((on && running && !me.ads && S.now > me.nextShot + 0.15 ? 1 : 0) - pose.run) * ease(10);
  pose.slide += ((on && me.slideT > 0 ? 1 : 0) - pose.slide) * ease(12);
  pose.heat *= Math.exp(-0.9 * dt);
  walking += ((on && me.grounded && me.slideT <= 0 ? Math.min(1, speed / 8.5) : 0) - walking) * ease(10);
  stride += Math.min(speed, 14) * dt * 0.95;

  // Speed lines: sliding, dashing and flying flat out
  const rush = me.dead ? 0 : me.slideT > 0 || me.dashT > 0 ? 1 : THREE.MathUtils.clamp((Math.hypot(speed, me.vel.y * 0.6) - 13.5) / 5, 0, 0.8);
  mood.rush += (rush - mood.rush) * ease(rush > mood.rush ? 14 : 5);

  for (const spring of [back, climb, twist, dip, swayX, swayY, lean]) spring.step(dt);
  last = { now: S.now, yaw: me.yaw, pitch: me.pitch, hurt: me.hurtAt };
}

export const HIP = new THREE.Vector3(0.2, -0.2, -0.5);
const AIM = new THREE.Vector3(0, -SIGHT, -0.36);

function poseGun() {
  // A reload needs both hands, so the gun leaves the eye for it even with the view still zoomed in
  const aim = pose.aim * (1 - reloading(me.reloadT).busy);
  const free = 1 - aim * 0.85;
  const air = me.grounded ? 0 : THREE.MathUtils.clamp(-me.vel.y * 0.003, -0.03, 0.03);
  const p = viewGun.position.lerpVectors(HIP, AIM, aim);
  p.x += Math.sin(stride) * 0.013 * walking * free - swayX.x * 0.12 - pose.run * 0.05;
  p.y += (-Math.abs(Math.cos(stride)) * 0.014 * walking + air) * free - dip.x * 0.25 - swayY.x * 0.12 - pose.run * 0.05 + Math.sin(S.now * 1.6) * 0.0018 * free;
  // Comes up into the view as that arrives from behind a suit
  p.y -= glide.k * 0.9;
  p.z += back.x;
  p.multiplyScalar(NEAR);
  viewGun.rotation.set(
    climb.x * free * 0.5 + climb.x * 0.12 + swayY.x * 0.5 - pose.run * 0.22,
    swayX.x * 0.5 + pose.run * 0.55 + (1 - aim) * 0.05,
    twist.x * free * 0.4 + swayX.x * 0.35 + pose.run * 0.12 - pose.slide * 0.35 + Math.sin(stride) * 0.02 * walking * free,
  );
  gun.bolt.position.z = Math.max(0, Math.min(0.05, back.x * 1.6));
  gun.heat.emissiveIntensity = pose.heat * pose.heat * 5;
}
