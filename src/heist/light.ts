/**
 * How bright a place is, from 0 to 1. One answer for everything: the walls are lit by it (draw.ts), the spy's meter shows it,
 * guards' screens fade a spy by it and bots see by it. Pure.
 */
import * as THREE from 'three';
import { rayWorld } from '../world.ts';
import type { Lamp } from './map.ts';
import { SPY, TORCH } from './numbers.ts';

/** Always there, even in a crawl way; and under the open sky at night. */
export const GLOOM = 0.035;
export const MOON = 0.17;
/** Where the moon stands. scene.ts puts its big light in the same place. */
export const MOON_AT = new THREE.Vector3(30, 60, 20).normalize();

const way = new THREE.Vector3();
const from = new THREE.Vector3();

export const clear = (a: THREE.Vector3, b: THREE.Vector3) => {
  way.subVectors(b, a);
  const d = way.length();
  return d < 0.05 || rayWorld(a, way.divideScalar(d)) > d - 0.05;
};

/** What a lamp gives at a distance, before anything stands in between. */
export const fade = (l: Lamp, d: number) => (d >= l.reach ? 0 : l.power * 1.5 * (1 - d / l.reach) ** 1.5);

export function lampAt(l: Lamp, p: THREE.Vector3) {
  from.set(...l.at);
  const e = fade(l, from.distanceTo(p));
  return e > 0.004 && clear(p, from) ? e : 0;
}
export const moonAt = (p: THREE.Vector3) => (rayWorld(p, MOON_AT) === Infinity ? MOON : 0);

/** Lamps close enough to matter and the moon, worked out once for each half metre of the building. */
interface Known {
  moon: number;
  lamps: [number, number][];
}

export class Light {
  lamps: Lamp[];
  /** lamps that are out, by number */
  out = new Set<number>();
  private known = new Map<number, Known>();
  constructor(lamps: Lamp[]) {
    this.lamps = lamps;
  }

  private look(p: THREE.Vector3): Known {
    const lamps: [number, number][] = [];
    this.lamps.forEach((l, i) => {
      const e = lampAt(l, p);
      if (e) lamps.push([i, e]);
    });
    return { moon: moonAt(p), lamps };
  }
  private sum(k: Known) {
    let e = GLOOM + k.moon;
    for (const [i, v] of k.lamps) if (!this.out.has(i)) e += v;
    return Math.min(1, e);
  }

  /** Exactly here. */
  at(p: THREE.Vector3) {
    return this.sum(this.look(p));
  }
  /** Near enough for bots, and quick. */
  near(p: THREE.Vector3) {
    const [x, y, z] = [Math.round(p.x * 2), Math.round(p.y * 2), Math.round(p.z * 2)];
    const key = ((y + 4) * 128 + z + 64) * 128 + x + 64;
    let k = this.known.get(key);
    if (!k) this.known.set(key, (k = this.look(at.set(x / 2, y / 2 + 0.03, z / 2))));
    return this.sum(k);
  }
}
const at = new THREE.Vector3();

/** A cloud nobody sees through. */
export interface Smoke {
  p: THREE.Vector3;
  r: number;
}
/** Whether the way between two places goes through enough smoke to hide what is behind it. */
export function smoked(a: THREE.Vector3, b: THREE.Vector3, clouds: Smoke[]) {
  for (const { p, r } of clouds) {
    way.subVectors(b, a);
    const len = way.length() || 1;
    way.divideScalar(len);
    const t = Math.max(0, Math.min(len, from.subVectors(p, a).dot(way)));
    if (from.copy(a).addScaledVector(way, t).distanceTo(p) < r * 0.8) return true;
  }
  return false;
}

export interface Torch {
  /** where it shines from and which way */
  from: THREE.Vector3;
  dir: THREE.Vector3;
}
const spot = new THREE.Vector3();
/** How brightly a torch lights a place. */
export function beamAt({ from: o, dir }: Torch, p: THREE.Vector3, clouds: Smoke[]) {
  spot.subVectors(p, o);
  const d = spot.length();
  if (d > TORCH.reach || d < 0.01) return 0;
  const angle = Math.acos(Math.max(-1, Math.min(1, spot.dot(dir) / d)));
  const edge = TORCH.half * 1.12;
  if (angle > edge) return 0;
  const e = TORCH.power * (1 - (d / TORCH.reach) ** 3) * Math.min(1, (edge - angle) / (edge * 0.45));
  return e > 0.01 && clear(o, p) && !smoked(o, p, clouds) ? e : 0;
}

/** Places on a body that light can fall on and eyes can find, from the feet up. */
export const parts = (tall: number) => [tall * 0.3, tall * 0.88];
export const heightOf = (low: boolean) => (low ? SPY.crouched : SPY.tall.height);
