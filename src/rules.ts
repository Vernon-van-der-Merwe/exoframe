/** Rules shared by people, bots and the simulation: how shots spread, what hits and blasts do, how suits are earned, and heavy ground. Pure. */
import * as THREE from 'three';
import { PROJ, SIZES, SLAM, SUITS, type SuitId, type Weapon } from './suits.ts';
import { current, rayWorld } from './world.ts';
import { mechOutside } from './nav.ts';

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

// ---- damage

/** What a hit is worth. The one who is hit knows best whether they still wear a suit, so both numbers are sent. */
export interface Harm {
  /** to someone on foot */
  foot: number;
  /** to a suit's armour */
  suit: number;
  /** it landed on the weak spot, which is already counted in `suit` */
  back?: boolean;
  /** it landed on someone's head, which is already counted in `foot` */
  head?: boolean;
  /** speed added to whoever is caught, for blasts that push */
  push?: THREE.Vector3;
}

/** Extra damage a suit takes from behind. */
export const WEAK = 1.5;

/** Whether something at `from` is behind someone facing `yaw`: within 65 degrees of straight behind. */
export function isBehind(yaw: number, feet: THREE.Vector3, from: THREE.Vector3) {
  const dx = from.x - feet.x;
  const dz = from.z - feet.z;
  return Math.sin(yaw) * dx + Math.cos(yaw) * dz > Math.cos((65 * Math.PI) / 180) * Math.hypot(dx, dz);
}

/** Where the head of someone on foot starts, as a share of their height. Suits have the weak spot instead. */
const NECK = 0.83;
/** Whether a hit at height `y` is one to the head. `tall` is less than 1 for someone sliding. */
export const isHead = (who: { suit: SuitId; pos: THREE.Vector3 }, y: number, tall = 1) => who.suit === 'marine' && y - who.pos.y > SIZES.marine.height * NECK * tall;

/** What so many pellets of a weapon do, from in front or from behind, and with so many of them to the head. */
export const shotHarm = (w: Weapon, pellets: number, back: boolean, heads = 0): Harm => ({
  foot: Math.round(w.damage * (pellets + heads * ((w.head ?? 1) - 1))),
  suit: Math.round(w.vsSuit * pellets * (back ? WEAK : 1)),
  back,
  head: heads > 0 && !!w.head,
});

interface Tough {
  suit: SuitId;
  suitT: number;
  armor: number;
  hp: number;
}

/** Takes a hit off someone's armour or health. `cut` is the share of it that gets past a shield. */
export function soak(who: Tough, harm: Harm, cut = 1): 'held' | 'broke' | 'died' {
  let foot = Math.round(harm.foot * cut);
  if (who.suit !== 'marine') {
    const suit = Math.round(harm.suit * cut);
    who.armor -= suit;
    if (who.suitT >= 1) return who.armor <= 0 ? 'broke' : 'held';
    // Half in a suit: what the pieces so far do not stop goes through
    const past = suit ? Math.max(0, -who.armor) / suit : 1;
    who.armor = Math.max(0, who.armor);
    foot = Math.round(foot * past);
  }
  who.hp -= foot;
  return who.hp <= 0 ? 'died' : 'held';
}

/** How close a Kestrel has to be to see someone who is cloaked, in metres. */
export const SPOT = 12;

/** Fortify: the share of damage and of shoves that still gets through. */
export const FORTIFY = { damage: 0.5, push: 0.4 };

/** What a hit takes off someone, as well as others can tell. */
export const worth = (harm: Harm, suit: SuitId, suitT: number) => (suit !== 'marine' && suitT >= 1 ? harm.suit : harm.foot);

// ---- health

export const HEALTH = {
  full: 100,
  /** seconds without a hit until it comes back, and how fast */
  wait: 5,
  rate: 15,
  /** alone in the core of an arena without suits it rises at once, and up to this */
  most: 150,
  core: 15,
} as const;

/** Lets health come back. What the core gave on top stays until it is shot off. */
export function heal(who: { hp: number }, sinceHit: number, aloneInCore: boolean, dt: number) {
  const more = (rate: number, most: number) => (who.hp = Math.max(who.hp, Math.min(most, who.hp + rate * dt)));
  if (sinceHit > HEALTH.wait) more(HEALTH.rate, HEALTH.full);
  if (aloneInCore && current.onFoot) more(HEALTH.core, HEALTH.most);
}

// ---- earning suits

export const CHARGE = {
  /** per second on foot, and alone in the core */
  slow: 1,
  core: 9,
  /** more per second when everyone else wears a suit, less when only some do */
  answer: 5,
  /** per point of damage done on foot */
  damage: 0.05,
  /** for breaking a suit and for killing someone, on foot and from inside a suit */
  broke: [35, 20],
  kill: [25, 5],
  /** the most a suit's wearer can save up for the next one, and the most scrapping gives back */
  saved: 60,
  scrap: 50,
} as const;

/** Charge per second on foot. Enemies in suits speed it up by their share of all enemies: alone against one, a suit is soon answered, and a crowd does not get them for free. */
export const chargeRate = (aloneInCore: boolean, suited: number, enemies: number) =>
  (aloneInCore ? CHARGE.core : CHARGE.slow) + (suited ? (CHARGE.answer * suited) / enemies : 0);

/** Adds to someone's charge on foot. Where there are no suits, there is nothing to charge. */
export function charge(who: { suit: SuitId; charge: number }, amount: number) {
  if (who.suit === 'marine' && !current.onFoot) who.charge = Math.min(100, who.charge + amount);
}

/** Someone's charge after breaking a suit or killing someone. */
export function reward(who: { suit: SuitId; charge: number }, what: 'broke' | 'kill') {
  if (current.onFoot) return;
  const suited = who.suit !== 'marine';
  who.charge = Math.min(suited ? CHARGE.saved : 100, who.charge + CHARGE[what][suited ? 1 : 0]);
}

/** Charge after scrapping a suit: what was saved up, and up to half for the armour left. */
export const scrapped = (who: { suit: SuitId; charge: number; armor: number }) =>
  Math.min(CHARGE.saved, Math.round(who.charge + (Math.max(0, who.armor) / SUITS[who.suit].armor) * CHARGE.scrap));

// ---- blasts

/** Whether someone is indoors, where no mech can follow. Standing in a doorway does not count. */
export const sheltered = (feet: THREE.Vector3) => !mechOutside(feet);
/** Share of a suit's explosives that reaches people indoors. */
export const INDOORS = 0.3;

const probe = new THREE.Vector3();
const ray = new THREE.Vector3();
/** Whether a blast has a clear way to any part of a body. */
function reaches(p: THREE.Vector3, feet: THREE.Vector3, height: number) {
  return [0.3, height / 2, height - 0.2].some((h) => {
    ray.copy(probe.set(feet.x, feet.y + h, feet.z)).sub(p);
    const far = ray.length();
    return far < 0.1 || rayWorld(p, ray.divideScalar(far)) > far - 0.05;
  });
}

/** What an explosion at `p` does to someone standing at `feet`, or undefined when out of reach. */
export function blast(kind: number, p: THREE.Vector3, feet: THREE.Vector3, own: boolean, height = 1.8): Harm | undefined {
  const P = PROJ[kind] ?? PROJ[0];
  // From the nearest part of the body's middle line, so a tall body is not safe from what goes off at its feet
  const away = feet.clone().setY(Math.max(feet.y + 0.9, Math.min(feet.y + height - 0.9, p.y))).sub(p);
  const near = 1 - 0.6 * (away.length() / P.splash);
  if (near <= 0.4) return;
  // Walls stop it, and what a suit fires does little to people indoors
  if (!reaches(p, feet, height)) return;
  const mul = near * (own ? 0.4 : 1) * (P.heavy && height < 2 && sheltered(feet) ? INDOORS : 1);
  const harm: Harm = { foot: Math.round(P.damage * mul), suit: Math.round(P.vsSuit * mul) };
  if (!P.push) return harm;
  const push = away.setY(0);
  if (push.lengthSq() > 0.01) push.normalize().multiplyScalar(P.push * mul);
  return { ...harm, push: push.setY(P.push * 0.9 * (mul / near)) };
}

const share = (fell: number, [low, high]: readonly [number, number]) => low + (high - low) * Math.max(0, Math.min(1, fell / SLAM.from - 1));
/** How far from a Bastion's landing it hurts, after falling at speed `fell`. */
export const slamReach = (fell: number) => share(fell, SLAM.radius);

/** What a Bastion landing at `p` after falling at speed `fell` does to someone at `feet`, or undefined when out of reach. */
export function slamAt(fell: number, p: THREE.Vector3, feet: THREE.Vector3): Harm | undefined {
  const at = (range: readonly [number, number]) => share(fell, range);
  const away = feet.clone().sub(p);
  // It runs through the ground, so people in the air above it are safe
  if (fell < SLAM.from || away.y > 1.6 || away.y < -1.6) return;
  const near = 1 - 0.5 * (away.setY(0).length() / slamReach(fell));
  if (near <= 0.5) return;
  const push = away.lengthSq() > 0.01 ? away.normalize() : away.set(0, 0, 0);
  return { foot: Math.round(at(SLAM.damage) * near), suit: Math.round(at(SLAM.vsSuit) * near), push: push.multiplyScalar(at(SLAM.push) * near).setY(at(SLAM.push) * 0.7) };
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
