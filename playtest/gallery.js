// Runs inside the game page for gallery.mjs: puts fighters, guns and effects in front of the game's own camera and picture.
import * as THREE from 'three';
import { act, animateAvatar, recoil } from '/src/animate.ts';
import { buildAvatar, disposeAvatar, fitShield, makeField, makeShield, showShield } from '/src/models.ts';
import { FIGHTERS } from '/src/post.ts';
import { applyQuality, camera, canvas, fx, render, renderer, scene } from '/src/scene.ts';
import { me, rockets, S, settings } from '/src/state.ts';
import { updatePads } from '/src/pads.ts';
import { addField, FIELD, fields, tickFields } from '/src/rules.ts';
import { PROJ, SIZES, SUITS, SLUG } from '/src/suits.ts';
import { current, launch, rayWorld } from '/src/world.ts';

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
  avatar.traverse((m) => !o.own && m.isMesh && !m.material.transparent && m.layers.enable(FIGHTERS));
  holder.add(avatar);
  scene.add(holder);
  const f = { suit, avatar, holder, t: 100, who: { pos: v(...at), yaw, pitch: o.pitch ?? 0, thrusting: !!o.thrust, grounded: !o.air, slideT: o.slide ? 1 : 0, move: o.move ?? 'none', suitT: 1, reloadT: o.reload ?? 1, held: o.held ?? 0 }, vel: v(...(o.vel ?? [0, 0, 0])), state: { armour: o.armour ?? 1, fort: !!o.fort, over: !!o.over } };
  if (o.fort) {
    f.shield = makeShield();
    fitShield(f.shield, suit);
    showShield(f.shield, true, false);
    holder.add(f.shield);
  }
  cast.push(f);
  // Walks up to the spot, so the pose is settled when it gets there
  const secs = o.settle ?? 1;
  f.who.pos.addScaledVector(f.vel, -secs);
  for (let i = 0; i < secs * 60; i++) stepOne(f, 1 / 60);
  f.vel.set(0, 0, 0);
  if (o.act) act(avatar, o.act);
  f.cloaked = false;
  // Seen once as they are, so only what changes from here on shows
  if (!o.fresh) follow(f, 1 / 60);
  return f;
}

/** The stage's fighters are not players, so the effects are told about them here. */
function follow(f, dt) {
  fx.follow('stage' + cast.indexOf(f), { suit: f.suit, pos: f.who.pos, move: f.who.move, grounded: f.who.grounded, dead: false, fort: f.state.fort, over: f.state.over, cloaked: f.cloaked }, dt);
  f.avatar.visible = !f.cloaked;
}

/** Changes what a fighter is doing: a move with a speed, or an ability going on or off. */
export function set(f, { move, vel, fort, over, cloaked, grounded }) {
  if (move) f.who.move = move;
  if (vel) f.vel.set(...vel);
  if (fort !== undefined) {
    f.state.fort = fort;
    if (!f.shield) {
      f.shield = makeShield();
      fitShield(f.shield, f.suit);
      f.holder.add(f.shield);
    }
    showShield(f.shield, fort, false);
  }
  if (over !== undefined) f.state.over = over;
  if (cloaked !== undefined) f.cloaked = cloaked;
  if (grounded !== undefined) f.who.grounded = grounded;
}

/** Sends a projectile on its way, as combat.ts does. */
export function rocket(kind, from, to) {
  const P = PROJ[kind];
  const dir = v(...to).sub(v(...from)).normalize();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.7, 8), new THREE.MeshBasicMaterial({ color: P.color }));
  mesh.scale.setScalar(P.size);
  scene.add(mesh);
  rockets.push({ mesh, pos: v(...from), vel: dir.clone().multiplyScalar(P.speed), dir, auth: false, ownerId: '', life: 9, kind });
}

const UP = v(0, 1, 0);
function stepRockets(dt) {
  for (const r of rockets) {
    r.vel.y -= PROJ[r.kind].gravity * dt;
    r.dir.copy(r.vel).normalize();
    r.pos.addScaledVector(r.vel, dt);
    r.mesh.position.copy(r.pos);
    r.mesh.quaternion.setFromUnitVectors(UP, r.dir);
  }
}

/** Heavy ground, drawn the way fighters.ts draws it. */
let column;
export function field(at) {
  addField(v(...at), 'stage');
  column = makeField(FIELD.radius, FIELD.height, SUITS.gyre.color);
  column.position.set(...at);
  scene.add(column);
}
function drawColumn() {
  if (!column || !fields.length) return;
  const left = fields[0].left;
  const size = Math.min(1, (FIELD.seconds - left) * 5 + 0.1, left * 4 + 0.05);
  column.scale.set(size, 1, size);
  column.userData.rings.forEach((ring, i, all) => {
    const k = (S.now * 0.7 + i / all.length) % 1;
    ring.position.y = FIELD.height * (1 - k) ** 2;
    ring.material.opacity = 0.65 * Math.min(1, k * 4);
  });
}

/** Lets a launch pad of the arena go off as if someone had just left it. */
export function pad(i) {
  const at = v(...current.pads[i].at);
  const way = v(0, 0, 0);
  launch(current.pads[i], at, way);
  fx.padLaunch(at, way, new THREE.Color(0x9dff57));
}
/** Where a level line along -z meets a wall. */
export const wallAt = ([x, y, z]) => [z - rayWorld(v(x, y, z), v(0, 0, -1))];

let plain;
export const face = () => plain;
/** Finds the plain wall beside `at`, and where the camera sees it from, a few steps in front. */
export function wall([x, y, z]) {
  const eye = v(x - 1.5, y, wallAt([x, y, z])[0] + 3);
  plain = [eye.x + rayWorld(eye, v(1, 0, 0)), y, eye.z];
  return { at: [plain[0] - 3.4, y + 0.1, plain[2] + 0.5], look: [plain[0], y, plain[2] - 0.7], fov: 60 };
}

/** Four shots into that wall, one beside the other, from behind the camera. */
export function strike(suit) {
  const from = v(plain[0] - 7, 2.6, plain[2] + 3.5);
  fx.gun = () => undefined;
  for (let i = 0; i < 4; i++) {
    const dir = v(plain[0], plain[1] - 0.5 + i * 0.35, plain[2] - 2 + i * 0.8).sub(from).normalize();
    fx.shot(from, [from.clone().addScaledVector(dir, rayWorld(from, dir))], SUITS[suit].weapon.color);
  }
}

export const pads = () => current.pads.map((p) => p.at);

function stepOne(f, dt) {
  f.t += dt;
  f.who.pos.addScaledVector(f.vel, dt);
  f.holder.position.copy(f.who.pos);
  f.avatar.rotation.y = f.who.yaw;
  animateAvatar(f.avatar, f.who, f.t, f.state);
}

let view;
/** Puts the camera where a picture is taken from. The game's own loop keeps moving it back to the player. */
function look({ at, look, yaw = 0, pitch = 0, fov = 50 }) {
  camera.position.set(...at);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  if (look) {
    const d = v(...look).sub(camera.position);
    camera.rotation.set(Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(-d.x, -d.z), 0, 'YXZ');
  }
  // The menu behind the stage zooms its own view
  camera.zoom = 1;
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

/** Points the camera without drawing. */
export const aim = (from) => look((view = from));

export const step = (secs) => {
  if (view) look(view);
  for (let left = secs; left > 1e-6; left -= 1 / 60) {
    const dt = Math.min(left, 1 / 60);
    S.now += dt;
    for (const f of cast) {
      stepOne(f, dt);
      follow(f, dt);
    }
    stepRockets(dt);
    tickFields(dt);
    drawColumn();
    updatePads(dt);
    fx.update(dt);
  }
};

export function clear() {
  for (const f of cast.splice(0)) {
    scene.remove(f.holder);
    disposeAvatar(f.avatar);
  }
  for (const r of rockets.splice(0)) scene.remove(r.mesh);
  fields.length = 0;
  column?.removeFromParent();
  column = undefined;
  fx.update(30);
  fx.newMap();
  seed = 5;
}

/** Draws as much as step `n` of TIERS from here on, whatever this computer can do. */
export function tier(n) {
  Object.assign(settings, { graphics: 'auto', tier: n });
  applyQuality();
  settings.graphics = 'high'; // so it does not step down by itself
}

let last;
/** The picture just taken, smaller, for a sheet of many. */
export function thumb(w = 640) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = (last.height * w) / last.width;
  c.getContext('2d').drawImage(last, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}

/** Draws once through the game's own renderer and returns part of the picture. */
export async function snap(from) {
  view = from;
  for (let i = 0; i < 400; i++) {
    look(view);
    fx.shake = 0;
    const was = renderer.info.render.frame;
    render();
    if (renderer.info.render.frame !== was) {
      const [x, y, w, h] = view.clip ?? [0, 0, canvas.width, canvas.height];
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
      last = c;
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

/** A shot that ends on a fighter on the stage. */
export function hit(f, at) {
  const from = f.who.pos.clone().setY(f.who.pos.y + 2.2);
  const end = v(...at).addScaledVector(from.clone().sub(v(...at)).normalize(), 0.45);
  fx.gun = () => ({ p: f.avatar.userData.rig.bones.muzzle.getWorldPosition(v(0, 0, 0)), suit: f.suit });
  fx.shot(from, [end], SUITS[f.suit].weapon.color);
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
