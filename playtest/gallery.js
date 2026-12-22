// Runs inside the game page for gallery.mjs: puts fighters, guns and effects in front of the game's own camera and picture.
import * as THREE from 'three';
import { act, animateAvatar, recoil } from '/src/animate.ts';
import { addOutline, buildAvatar, disposeAvatar, fitShield, makeField, makeShield } from '/src/models.ts';
import { FIGHTERS } from '/src/post.ts';
import { camera, canvas, fx, render, renderer, scene } from '/src/scene.ts';
import { me, S } from '/src/state.ts';
import { PROJ, SIZES, SUITS, SLUG } from '/src/suits.ts';
import { rayWorld } from '/src/world.ts';

export const TINTS = { marine: 0x4cc9f0, kestrel: 0xffd166, bastion: 0x3ddc84, wraith: 0xff5d73, gyre: 0xff8fd8 };
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const cast = [];

/** The same luck every time, so two versions of the game make the same picture. */
let seed = 5;
Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Puts a fighter in the arena. `yaw` is where they look: 0 is along -z. */
export function add(suit, at, yaw = 0, o = {}) {
  const tint = o.tint ?? TINTS[suit];
  const holder = new THREE.Group();
  const avatar = buildAvatar(suit, tint);
  if (!o.own) addOutline(avatar, tint);
  avatar.traverse((m) => !o.own && m.isMesh && !m.material.transparent && m.layers.enable(FIGHTERS));
  holder.add(avatar);
  scene.add(holder);
  const f = { suit, avatar, holder, t: 100, who: { pos: v(...at), yaw, pitch: o.pitch ?? 0, thrusting: !!o.thrust, grounded: !o.air, slideT: o.slide ? 1 : 0, move: o.move ?? 'none', suitT: 1, reloadT: o.reload ?? 1, held: o.held ?? 0 }, vel: v(...(o.vel ?? [0, 0, 0])), state: { armour: o.armour ?? 1, fort: !!o.fort, over: !!o.over } };
  if (o.fort) {
    f.shield = makeShield();
    fitShield(f.shield, suit);
    f.shield.visible = true;
    holder.add(f.shield);
  }
  cast.push(f);
  // Walks up to the spot, so the pose is settled when it gets there
  const secs = o.settle ?? 1;
  f.who.pos.addScaledVector(f.vel, -secs);
  for (let i = 0; i < secs * 60; i++) stepOne(f, 1 / 60);
  f.vel.set(0, 0, 0);
  if (o.act) act(avatar, o.act);
  return f;
}

function stepOne(f, dt) {
  f.t += dt;
  f.who.pos.addScaledVector(f.vel, dt);
  f.holder.position.copy(f.who.pos);
  f.avatar.rotation.y = f.who.yaw;
  animateAvatar(f.avatar, f.who, f.t, f.state);
}

export const step = (secs) => {
  for (let left = secs; left > 1e-6; left -= 1 / 60) {
    const dt = Math.min(left, 1 / 60);
    for (const f of cast) stepOne(f, dt);
    fx.update(dt);
  }
};

export function clear() {
  for (const f of cast.splice(0)) {
    scene.remove(f.holder);
    disposeAvatar(f.avatar);
  }
  fx.update(9);
  fx.newMap();
  seed = 5;
}

/** Draws once through the game's own renderer and returns part of the picture. */
export async function snap({ at, look, yaw = 0, pitch = 0, fov = 50, clip }) {
  for (let i = 0; i < 400; i++) {
    camera.position.set(...at);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (look) {
      const d = v(...look).sub(camera.position);
      camera.rotation.set(Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(-d.x, -d.z), 0, 'YXZ');
    }
    camera.fov = fov;
    camera.updateProjectionMatrix();
    fx.shake = 0;
    const was = renderer.info.render.frame;
    render();
    if (renderer.info.render.frame !== was) {
      const [x, y, w, h] = clip ?? [0, 0, canvas.width, canvas.height];
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
      return c.toDataURL('image/png');
    }
    await new Promise((r) => setTimeout(r, 4));
  }
  throw new Error('nothing was drawn');
}

/** `angle` in degrees: 0 looks at the face of someone facing -z, 90 at their right-hand side, 180 at the back. */
export const around = (at, angle, distance, height, up = 0) => {
  const a = (angle * Math.PI) / 180;
  return { at: [at[0] + Math.sin(a) * distance, at[1] + height + up, at[2] - Math.cos(a) * distance], look: [at[0], at[1] + height, at[2]] };
};

/** What the wearer of a suit sees: the camera behind the shoulder. */
export function behind(suit, at, yaw = 0) {
  const [side, back, up] = SUITS[suit].camera;
  return { at: [at[0] + side * Math.cos(yaw) + back * Math.sin(yaw), at[1] + SIZES[suit].height * 0.86 + up, at[2] - side * Math.sin(yaw) + back * Math.cos(yaw)], yaw, fov: 72 };
}

/** Fires what a suit has in hand, as everyone sees it. */
export function shoot(f, to, w = SUITS[f.suit].weapon, land = true) {
  const { half, height } = SIZES[f.suit];
  const c = Math.cos(f.who.yaw);
  const s = Math.sin(f.who.yaw);
  const from = f.who.pos.clone().add(v(c * half * 0.8 - s * (half + 0.15), height * (f.suit === 'marine' ? 0.74 : 0.76), -s * half * 0.8 - c * (half + 0.15)));
  const dir = v(...to).sub(from).normalize();
  const ends = Array.from({ length: w.pellets }, (_, i) => {
    const d = dir.clone().add(v(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(w.pellets > 1 ? 0.09 : 0.01)).normalize();
    return from.clone().addScaledVector(d, land ? Math.min(w.range, rayWorld(from, d)) : 30);
  });
  recoil(f.avatar);
  // The stage's fighters are not players, so say whose gun it is
  if (fx.gun) fx.gun = (_, single) => ({ p: f.avatar.userData.rig.bones[single && f.suit === 'wraith' && f.avatar.userData.rig.bones.muzzleB ? 'muzzleB' : 'muzzle'].getWorldPosition(v(0, 0, 0)), suit: f.suit });
  fx.shot(from, ends, w.color, w.casing);
}

export { THREE, SLUG, PROJ, SUITS, SIZES, S, me, fx, scene, makeField, v };
