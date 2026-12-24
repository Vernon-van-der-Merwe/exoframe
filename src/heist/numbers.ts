/** Every number of the spies and guards mode, in one place. First guesses, tuned with playtest/heist-sim.mjs. Metres, seconds, metres a second. */
import type { Size } from '../suits.ts';

export const SPY = {
  hp: 100,
  /** light on their feet without any key held, and flat out */
  walk: 4.4,
  run: 8,
  /** a low prowl without a sound, and flat on the belly in a crawl way */
  sneak: 3.3,
  crawl: 2.6,
  climb: 4,
  hang: 3,
  /**
   * On a wall: up without a sound to speak of, up at a run, sideways as a share of that, and down. `rush` is the most speed a
   * run-up gives. `tall` is the room a climber takes up, `out` how far something overhead may stick out to be swung round
   */
  wall: { up: 2, run: 4.3, side: 0.8, down: 3.2, rush: 6.5, tall: 1.5, out: 2.2 },
  /** the most speed that slides, wall runs and leaps give in here, where rooms are small */
  top: 10.5,
  /** letting go of a beam or a pipe with a leap: out, and up */
  leap: [7.2, 7.4],
  /** running into something up to this high goes over it, as far as this */
  vault: { high: 1.4, far: 3.2 },
  /** down a line */
  zip: 11,
  /** falls faster than this end in a roll, for those who hold crouch: no noise, and on with the speed */
  roll: { from: 6.5, seconds: 0.45 },
  /** collision: standing, and low, which fits through every gap and duct */
  tall: { half: 0.35, height: 1.8, step: 0.55 } as Size,
  low: { half: 0.35, height: 0.75, step: 0.55 } as Size,
  /** how high a crouched spy is where there is room */
  crouched: 1.15,
};

export const GUARD = {
  walk: 4,
  run: 6.6,
  size: { half: 0.6, height: 2.5, step: 0.55 } as Size,
  /** height of the eyes, and the field of view, which is narrow on purpose */
  eye: 2.2,
  fov: 66,
  /** out after a takedown, then back at a post far from there */
  down: 15,
  /** how far up from where they look they see, in radians. Someone right above is out of sight */
  tall: 0.6,
};

export const GUN = { damage: 52, rate: 1.45, mag: 6, reload: 2.3, range: 60, spread: 0.008, /** wider while running */ hasty: 0.045 };

export const TORCH = { reach: 20, /** half the cone, in radians */ half: 0.37, /** exposure in the middle, right in front */ power: 1.15 };

export const SCAN = { reach: 13, /** the warning before it goes off */ wait: 0.8, /** movement this recent shows */ recent: 1.6, /** slower than this does not show */ still: 1.2, shown: 2.5, rest: 15 };

export const TRAP = { most: 2, reach: 1.7, /** slower than this creeps past */ still: 1.6, /** seconds before it works, and until the next one can be put down */ arm: 1.2, rest: 6 };

export const SMASH = { reach: 2.2, /** crawl ways this close are shaken too */ duct: 3.2, rest: 0.9, /** how long someone thrown out of a locker is dazed */ daze: 0.8 };

export const TAKEDOWN = { reach: 1.5, seconds: 1.1, /** from above: this much higher at least, and this far to the side at most */ above: 0.9, aside: 1.3, /** spy and guard further apart than this ends it */ apart: 2.6, /** what a spy with a bad connection saw counts for this many seconds, as long as the guard is no further off than this by now */ late: 1.6, gone: 5 };

export const GADGETS = {
  dart: { name: 'Dart', uses: 3, range: 26 },
  noise: { name: 'Noise maker', uses: 2, speed: 13, beeps: 4, every: 0.7 },
  smoke: { name: 'Smoke', uses: 1, speed: 12, radius: 3, seconds: 7 },
};
export type Gadget = keyof typeof GADGETS;
export const GADGET_ORDER: Gadget[] = ['dart', 'noise', 'smoke'];

/** How far a noise carries in the open. Walls and floors in between take their share, see heard() in rules.ts. */
export const LOUD = {
  sneak: 0, walk: 4.5, run: 12, wallRun: 7, crawl: 5, climb: 3, hang: 2, /** on a wall, slowly and at a run */ cling: 2.5, scramble: 10, slide: 8, zip: 9, land: [6, 15], roll: 3,
  guardWalk: 17, guardRun: 24, guardLand: 26,
  dart: 3, glass: 10, decoy: 24, smoke: 12, vault: 9, locker: 5, takedown: 20,
  shot: 60, smash: 20, scan: 26, trap: 40, reload: 8, torch: 3,
  /** what is left of the distance behind a wall, and on another floor */
  wall: 0.62, floor: 0.6,
};

export const SEEN = {
  /** what light on someone counts for by how they stand */
  tall: 1, low: 0.62, hanging: 0.8, /** flat against a wall */ wall: 0.9,
  still: 0.72, walk: 1, run: 1.3,
  /** below `dark` nobody far away sees a thing, above `plain` everybody does */
  dark: 0.2, plain: 0.55,
  /** closer than this even the dark hides nobody */
  close: 2.6,
};

export const VAULT = { seconds: 20, /** speed with two */ two: 1.7, reach: 2.1, need: 2, /** guards are told from this share on */ alarm: 0.1, /** faster than this is running about, not opening */ still: 1 };

export const ROUND = {
  seconds: 210,
  /** how fast the clock runs while a vault is being opened, as a share of the usual. It never runs out in the middle of that */
  slow: 0.5,
  /** with the last vault they need, spies have at least this long to get out */
  getaway: 20,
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
  /**
   * Guards: seconds to be sure of a spy in plain view close by, to aim, how far off shots go. Spies: how well they plan, how
   * close a guard has to be before they stop running, and how well lit they let themselves be with one looking
   */
  { name: 'Easy', notice: 0.58, aim: 0.55, miss: 0.052, hearing: 0.95, care: 0.5, near: 9, lit: 0.6 },
  { name: 'Normal', notice: 0.5, aim: 0.47, miss: 0.045, hearing: 1, care: 1, near: 15, lit: 0.42 },
  { name: 'Hard', notice: 0.42, aim: 0.4, miss: 0.038, hearing: 1.1, care: 1.4, near: 15, lit: 0.42 },
];
