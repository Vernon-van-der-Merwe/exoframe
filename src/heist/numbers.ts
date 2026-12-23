/** Every number of the spies and guards mode, in one place. First guesses, tuned with playtest/heist-sim.mjs. Metres, seconds, metres a second. */
import type { Size } from '../suits.ts';

export const SPY = {
  hp: 100,
  walk: 3.9,
  run: 7,
  /** crouched, and the same in a duct */
  sneak: 2.5,
  crawl: 2.2,
  climb: 3,
  hang: 2,
  /** collision: standing, and low, which fits through every gap and duct */
  tall: { half: 0.35, height: 1.8, step: 0.55 } as Size,
  low: { half: 0.35, height: 0.75, step: 0.55 } as Size,
  /** how high a crouched spy is where there is room */
  crouched: 1.15,
};

export const GUARD = {
  walk: 4,
  run: 5.8,
  size: { half: 0.6, height: 2.5, step: 0.55 } as Size,
  /** height of the eyes, and the field of view, which is narrow on purpose */
  eye: 2.2,
  fov: 66,
  /** out after a takedown, then back at a post far from there */
  down: 20,
};

export const GUN = { damage: 52, rate: 1.25, mag: 5, reload: 2.3, range: 60, spread: 0.008, /** wider while running */ hasty: 0.045 };

export const TORCH = { reach: 17, /** half the cone, in radians */ half: 0.27, /** exposure in the middle, right in front */ power: 1.15 };

export const SCAN = { reach: 13, /** the warning before it goes off */ wait: 0.8, /** movement this recent shows */ recent: 1.6, /** slower than this does not show */ still: 1.2, shown: 2.5, rest: 15 };

export const TRAP = { most: 2, reach: 1.7, /** slower than this creeps past */ still: 1.6, /** seconds before it works, and until the next one can be put down */ arm: 1.2, rest: 6 };

export const SMASH = { reach: 2.2, /** crawl ways this close are shaken too */ duct: 3.2, rest: 0.9, /** how long someone thrown out of a locker is dazed */ daze: 0.8 };

export const TAKEDOWN = { reach: 1.5, seconds: 1.1, /** from above: this much higher at least, and this far to the side at most */ above: 0.9, aside: 1.3, /** spy and guard further apart than this ends it */ apart: 2.6 };

export const GADGETS = {
  dart: { name: 'Dart', uses: 3, range: 26 },
  noise: { name: 'Noise maker', uses: 2, speed: 13, beeps: 4, every: 0.7 },
  smoke: { name: 'Smoke', uses: 1, speed: 12, radius: 3, seconds: 7 },
};
export type Gadget = keyof typeof GADGETS;
export const GADGET_ORDER: Gadget[] = ['dart', 'noise', 'smoke'];

/** How far a noise carries in the open. Walls and floors in between take their share, see heard() in rules.ts. */
export const LOUD = {
  sneak: 0, walk: 6, run: 14, crawl: 5, climb: 4, hang: 2.5, slide: 9, land: [7, 16],
  guardWalk: 17, guardRun: 24, guardLand: 26,
  dart: 3, glass: 10, decoy: 24, smoke: 12, vault: 9, locker: 5, takedown: 20,
  shot: 60, smash: 20, scan: 26, trap: 40, reload: 8, torch: 3,
  /** what is left of the distance behind a wall, and on another floor */
  wall: 0.62, floor: 0.6,
};

export const SEEN = {
  /** what light on someone counts for by how they stand */
  tall: 1, low: 0.62, hanging: 0.8,
  still: 0.72, walk: 1, run: 1.3,
  /** below `dark` nobody far away sees a thing, above `plain` everybody does */
  dark: 0.2, plain: 0.55,
  /** closer than this even the dark hides nobody */
  close: 2.6,
};

export const VAULT = { seconds: 11, /** speed with two */ two: 1.7, reach: 2.1, need: 2, /** guards are told from this share on */ alarm: 0.15, /** faster than this is running about, not opening */ still: 1 };

export const ROUND = {
  seconds: 210,
  /** everyone in place, nobody moves */
  ready: 5,
  /** the result stays up */
  end: 9,
  /** rounds to win */
  first: 4,
  /** spies also win when both guards are out at once */
  sweep: true,
  exit: 2.2,
};

export const BOTS = [
  /** seconds to be sure of a spy in plain view close by, to aim, how far off shots go, and how well spies plan */
  { name: 'Easy', notice: 0.9, aim: 0.75, miss: 0.075, hearing: 0.75, care: 0.5 },
  { name: 'Normal', notice: 0.55, aim: 0.5, miss: 0.045, hearing: 1, care: 1 },
  { name: 'Hard', notice: 0.35, aim: 0.32, miss: 0.028, hearing: 1.15, care: 1.4 },
];
