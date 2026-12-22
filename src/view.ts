/** Camera, first-person gun and the local player model. */
import * as THREE from 'three';
import { SUITS, type SuitId } from './suits.ts';
import { contact, rayWorld } from './world.ts';
import { buildAvatar, disposeAvatar, setFlames, setGhost, makeShield, makeViewGun } from './models.ts';
import { animateAvatar } from './animate.ts';
import { me, S, settings } from './state.ts';
import { scene, camera } from './scene.ts';

export const myHolder = new THREE.Group();

export let myAvatar = buildAvatar('marine', me.color);

myHolder.add(myAvatar);

scene.add(myHolder);

export const myShield = makeShield();

myHolder.add(myShield);

// First-person weapon, shown while on foot
export const viewGun = makeViewGun();

camera.add(viewGun);

scene.add(camera);

export let gunKick = 0;

/** Rebuilds the local player's model after a suit change. */
export function showMySuit() {
  myAvatar = swapAvatar(myHolder, myAvatar, me.suit, me.color);
  ghost = false;
}

/** Pushes the first-person gun back. */
export function kick(amount: number) {
  gunKick = amount;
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

export let ghost = false;

/** How far the camera trails behind after walking up a step, so stairs feel like a slope. */
let trail = 0;

export function updateCamera() {
  const fp = me.suit === 'marine';
  const fov = fp ? (me.ads ? 46 : settings.fov) : settings.fov - 10;
  if (Math.abs(camera.fov - fov) > 0.1) {
    camera.fov += (fov - camera.fov) * 0.25;
    camera.updateProjectionMatrix();
  }

  trail = (trail + (me.dead ? 0 : contact.step)) * 0.78;
  let dist = 0;
  if (fp) {
    // On foot: first person, eye drops while sliding
    eye += ((me.slideT > 0 ? 0.95 : 1.62) - eye) * 0.3;
    camPos.copy(me.pos);
    camPos.y += eye - trail;
    pivot.copy(camPos);
  } else {
    // In a suit: over the right shoulder, further out for the bulky suit, so it never covers the crosshair
    pivot.copy(me.pos);
    pivot.y += 1.55 - trail;
    const [side, back, up] = SUITS[me.suit].camera;
    tmp.copy(right).multiplyScalar(side).addScaledVector(fwd, -back);
    tmp.y += up;
    const len = tmp.length();
    tmp.divideScalar(len);
    const blocked = rayWorld(pivot, tmp);
    dist = Math.max(0.4, Math.min(len, blocked - 0.25));
    camPos.copy(pivot).addScaledVector(tmp, dist);
  }
  camera.position.copy(camPos);
  camera.rotation.set(me.pitch, me.yaw, 0);

  myHolder.position.copy(me.pos);
  myHolder.rotation.y = me.yaw;
  myHolder.visible = !fp && !me.dead && dist > 1.2;
  myShield.visible = me.fortT > 0;
  animateAvatar(myAvatar, me, S.now);
  setFlames(myAvatar, me.thrusting, S.now);
  const cloaked = me.cloakT > 0;
  if (cloaked !== ghost) {
    ghost = cloaked;
    setGhost(myAvatar, cloaked);
  }

  gunKick *= 0.8;
  viewGun.visible = fp && !me.dead;
  viewGun.position.set(me.ads ? 0 : 0.2, me.ads ? -0.1 : -0.17, -0.42 + gunKick);
}
