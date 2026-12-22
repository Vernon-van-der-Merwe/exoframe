/** Rules shared by people, bots and the simulation: how shots spread, what blasts do, and heavy ground. Pure. */
import * as THREE from 'three';
import { PROJ, SLAM, type Weapon } from './suits.ts';
import { rayWorld } from './world.ts';

const DOWN = new THREE.Vector3(0, -1, 0);

/** Direction of one pellet: scattered at random, or laid out in a level line for weapons with a `fan`. */
export function pelletDir(aim: THREE.Vector3, w: Weapon, i: number, mul = 1): THREE.Vector3 {
  const d = aim.clone();
  if (w.fan) {
    const side = new THREE.Vector3(-aim.z, 0, aim.x).normalize();
    d.addScaledVector(side, w.fan * ((2 * i) / (w.pellets - 1) - 1));
  }
  const s = w.spread * mul;
  d.x += (Math.random() * 2 - 1) * s;
  d.y += (Math.random() * 2 - 1) * s;
  d.z += (Math.random() * 2 - 1) * s;
  return d.normalize();
}

export interface Blast {
  dmg: number;
  /** speed added to whoever is caught, for projectiles that push */
  push?: THREE.Vector3;
}

/** What an explosion at `p` does to someone standing at `feet`, or undefined when out of reach. */
export function blast(kind: number, p: THREE.Vector3, feet: THREE.Vector3, own: boolean, height = 1.8): Blast | undefined {
  const P = PROJ[kind] ?? PROJ[0];
  // From the nearest part of the body's middle line, so a tall body is not safe from what goes off at its feet
  const away = feet.clone().setY(Math.max(feet.y + 0.9, Math.min(feet.y + height - 0.9, p.y))).sub(p);
  const near = 1 - 0.6 * (away.length() / P.splash);
  if (near <= 0.4) return;
  const dmg = Math.round(P.damage * near * (own ? 0.4 : 1));
  if (!P.push) return { dmg };
  const push = away.setY(0);
  if (push.lengthSq() > 0.01) push.normalize().multiplyScalar(P.push * near);
  return { dmg, push: push.setY(P.push * 0.9) };
}

/** What a Bastion landing at `p` after falling at speed `fell` does to someone at `feet`, or undefined when out of reach. */
export function slamAt(fell: number, p: THREE.Vector3, feet: THREE.Vector3): Blast | undefined {
  const hard = Math.min(1, fell / SLAM.from - 1);
  const at = ([low, high]: readonly [number, number]) => low + (high - low) * hard;
  const away = feet.clone().sub(p);
  // It runs through the ground, so people in the air above it are safe
  if (hard < 0 || away.y > 1.6 || away.y < -1.6) return;
  const near = 1 - 0.5 * (away.setY(0).length() / at(SLAM.radius));
  if (near <= 0.5) return;
  const push = away.lengthSq() > 0.01 ? away.normalize() : away.set(0, 0, 0);
  return { dmg: Math.round(at(SLAM.damage) * near), push: push.multiplyScalar(at(SLAM.push) * near).setY(at(SLAM.push) * 0.7) };
}

// ---- heavy ground: the Gyre's ability

export const FIELD = { radius: 7, height: 15, seconds: 6, gravity: 2.2, speed: 0.62, shellDrop: 150 };

export interface Field {
  p: THREE.Vector3;
  owner: string;
  left: number;
}

export const fields: Field[] = [];

/** Where a field lands when it is set off at `feet`: the ground straight below. */
export function groundBelow(feet: THREE.Vector3) {
  const o = feet.clone().setY(feet.y + 0.1);
  return feet.clone().setY(Math.max(0, o.y - rayWorld(o, DOWN)));
}

export function addField(p: THREE.Vector3, owner: string) {
  fields.push({ p, owner, left: FIELD.seconds });
}

export function tickFields(dt: number) {
  for (let i = fields.length - 1; i >= 0; i--) if ((fields[i].left -= dt) <= 0) fields.splice(i, 1);
}

/** The heavy ground this spot is in, unless it belongs to `id`. */
export function heavyAt(p: THREE.Vector3, id: string) {
  return fields.find(
    (f) => f.owner !== id && p.y > f.p.y - 1 && p.y < f.p.y + FIELD.height && Math.hypot(p.x - f.p.x, p.z - f.p.z) < FIELD.radius,
  );
}
