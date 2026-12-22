/** Magazines: rounds left in each gun, reloading, and swapping guns on foot. Pure, so people and bots share it. */
import { GAUNTLETS, PIERCER, SUITS, type SuitId, type Weapon } from './suits.ts';

/** Seconds it takes to bring up the other gun. */
export const SWAP = 0.4;
/** A press this many seconds before a gun or an ability is ready still counts, and a tap too short for a frame is not lost. */
export const EARLY = 0.18;
/** Seconds an empty gun waits before it starts reloading by itself. */
export const PAUSE = 0.2;

/** When things happen in a reload, as a share of it: the magazine drops, the new one clicks in, the gun is made ready. */
export const BEATS = { out: 0.2, in: 0.62, ready: 0.88 } as const;
export type Beat = keyof typeof BEATS;

/** The guns someone carries. */
export interface Arms {
  suit: SuitId;
  suitT: number;
  /** rounds left by weapon name; a gun that is not listed is full */
  ammo: Record<string, number>;
  /** on foot: 0 for the carbine, 1 for the piercer */
  held: number;
  /** how far along a reload is, from 0 when it starts to 1, where it stays */
  reloadT: number;
}

export const newArms = () => ({ ammo: {} as Record<string, number>, held: 0, reloadT: 1 });

/** Every gun full and the carbine in hand, for a respawn or a suit that broke. */
export function rearm(a: Arms) {
  a.ammo = {};
  a.held = 0;
  a.reloadT = 1;
}

/** The gun in hand. While a suit locks on, the one from before works until the gauntlets close. */
export const gunOf = (a: Pick<Arms, 'suit' | 'suitT' | 'held'>): Weapon =>
  a.suit !== 'marine' && a.suitT >= GAUNTLETS ? SUITS[a.suit].weapon : a.held ? PIERCER : SUITS.marine.weapon;

export const roundsIn = (a: Arms, w = gunOf(a)) => a.ammo[w.name] ?? w.mag;

/** Hands are free to reload on foot and in a finished suit, whatever the legs are doing. */
export function startReload(a: Arms) {
  if (a.reloadT < 1 || a.suitT < 1 || roundsIn(a) >= gunOf(a).mag) return false;
  a.reloadT = 0;
  return true;
}

/** Fills the gun in hand at once and ends its reload. */
export function refill(a: Arms) {
  delete a.ammo[gunOf(a).name];
  a.reloadT = 1;
}

/** Whatever takes the hands off the gun loses the reload: a grenade, a second weapon, the other gun, a suit. */
export function stopReload(a: Arms) {
  a.reloadT = 1;
}

/** Carries a reload on, and returns the beats it passed. */
export function tickReload(a: Arms, dt: number): Beat[] {
  if (a.reloadT >= 1) return [];
  const w = gunOf(a);
  const from = a.reloadT;
  a.reloadT = Math.min(1, from + dt / w.reload);
  if (a.reloadT > 0.9999) {
    a.reloadT = 1;
    delete a.ammo[w.name];
  }
  return beats(from, a.reloadT);
}

/** The beats between two moments of a reload. Going backwards means a new one started. */
export const beats = (from: number, to: number) => (Object.keys(BEATS) as Beat[]).filter((b) => BEATS[b] > (to < from ? 0 : from) && BEATS[b] <= to);

export const canFire = (a: Arms) => a.reloadT >= 1 && roundsIn(a) > 0;

/** Takes one round and returns how many are left. */
export const spend = (a: Arms) => (a.ammo[gunOf(a).name] = roundsIn(a) - 1);

/** Swaps between the two guns carried on foot. */
export function swap(a: Arms, to = a.held ? 0 : 1) {
  if (a.suit !== 'marine' || a.held === to) return false;
  stopReload(a);
  a.held = to;
  return true;
}

/** How many of the last rounds in a magazine this is, counting down to 1, or 0 when there are plenty. */
export const lastRounds = (left: number, w: Weapon) => (w.mag > 1 && left < Math.min(5, w.mag / 2) ? left + 1 : 0);
