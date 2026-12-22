/** How a reload looks, moment by moment, the same in first and third person. The beats themselves are in ammo.ts. */
import { BEATS, SWAP } from './ammo.ts';
import { ramp } from './legs.ts';

export interface Reloading {
  /** how much the hands and gun are busy with it */
  busy: number;
  /** the left hand: on the magazine, down at the pouch, or on the bolt. What is left over is where it usually is */
  mag: number;
  pouch: number;
  bolt: number;
  /** how far the magazine is out of the gun, 0 to 1, and whether there is one to see */
  out: number;
  shown: boolean;
  /** how far the bolt is pulled back */
  pull: number;
  /** jolts as the magazine clicks in and the bolt springs shut */
  click: number;
  /** a break-open gun: how far it is open */
  open: number;
}

const NONE: Reloading = { busy: 0, mag: 0, pouch: 0, bolt: 0, out: 0, shown: true, pull: 0, click: 0, open: 0 };
const now: Reloading = { ...NONE };

/** The state of a reload `t` of the way through. The result is reused, so read it before asking again. */
export function reloading(t = 1): Reloading {
  if (t >= 1) return NONE;
  const { out, in: seat, ready } = BEATS;
  now.busy = ramp(t, 0, 0.1) * (1 - ramp(t, ready + 0.01, 1));
  now.pouch = ramp(t, out - 0.01, out + 0.13) * (1 - ramp(t, out + 0.2, seat - 0.03));
  now.bolt = ramp(t, seat + 0.05, ready - 0.12) * (1 - ramp(t, ready + 0.02, 1));
  now.mag = Math.max(0, ramp(t, 0.01, out - 0.07) - now.pouch - now.bolt) * (1 - ramp(t, ready + 0.02, 1));
  now.out = t < 0.4 ? ramp(t, out - 0.06, out + 0.06) : 1 - ramp(t, seat - 0.16, seat);
  now.shown = t < out + 0.005 || t > out + 0.25;
  now.pull = ramp(t, ready - 0.11, ready - 0.02) * (1 - ramp(t, ready, ready + 0.025));
  const jolt = (at: number) => (t < at ? 0 : Math.exp(-(t - at) * 28));
  now.click = jolt(seat) + jolt(ready) * 0.8;
  now.open = ramp(t, 0.06, out - 0.02) * (1 - ramp(t, ready - 0.07, ready));
  return now;
}

/** Changing guns: how far the hands are down, and whether the new one shows yet, `age` seconds in. */
export const swapping = (age: number) => (age >= SWAP ? 0 : age < SWAP * 0.42 ? ramp(age, 0, SWAP * 0.42) : 1 - ramp(age, SWAP * 0.42, SWAP));
export const SWAPPED = SWAP * 0.42;
