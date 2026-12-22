/** What every sound is made of. `loud` is the mix: change it to make a sound louder or quieter. */
import type { Kit } from './synth.ts';

export type Group = 'shot' | 'boom' | 'step' | 'body' | 'alert' | 'ui' | 'loop' | 'music';

export interface Recipe {
  group: Group;
  /** seconds */
  length: number;
  /** loudness in dB at the source, as measured by `loudness` in synth.ts */
  loud: number;
  /** how many different takes to make, so repeats do not sound copied */
  takes?: number;
  /** saturation; higher is dirtier */
  drive?: number;
  /** repeats without a gap: 'noise' or 'tone', by what it is mostly made of */
  loop?: 'noise' | 'tone';
  /** in tune with the music, so it follows the music's key */
  tuned?: boolean;
  make: (k: Kit) => void;
}

/** Pitch in Hz, counted in semitones from the D above middle C. The music is in D minor. */
export const note = (semitones: number) => 293.66 * 2 ** (semitones / 12);

/** Named `moment` or `moment:kind`. An unknown kind falls back to `moment:default`. */
export const RECIPES: Record<string, Recipe> = {
  // ---- Weapons, by weapon name ----
  'shot:Carbine': {
    group: 'shot', length: 0.32, loud: -19, takes: 5, drive: 1.8,
    make(k) {
      k.noise({ d: 0.012, g: 1.1, type: 'highpass', f: 2800 });
      k.noise({ d: k.near(0.075), g: 1, type: 'bandpass', f: k.near(2100, 0.12), f2: 650, q: 0.8 });
      k.tone({ d: 0.085, g: 0.95, wave: 'triangle', f: k.near(210), f2: 68, slide: 0.06 });
      k.clank(0.048, k.near(1900), 0.03, 0.07);
      k.noise({ t: 0.01, d: 0.28, g: 0.34, f: k.near(1300, 0.15), f2: 350 });
    },
  },
  'shot:Pulse repeater': {
    group: 'shot', length: 0.24, loud: -20, takes: 5, drive: 1.3,
    make(k) {
      k.tone({ d: 0.09, g: 0.7, wave: 'sawtooth', f: k.near(2300), f2: 330, slide: 0.07, lp: 6000, lp2: 1200 });
      k.tone({ d: 0.11, g: 0.55, f: k.near(1150), f2: 420, slide: 0.05, fm: [1.51, 1.4] });
      k.tone({ d: 0.07, g: 0.6, f: 260, f2: 95 });
      k.noise({ d: 0.02, g: 0.35, type: 'highpass', f: 6000 });
      k.noise({ t: 0.015, d: 0.18, g: 0.12, type: 'bandpass', f: k.near(1500, 0.15), f2: 700, q: 4 });
    },
  },
  'shot:Autocannon': {
    group: 'shot', length: 0.62, loud: -16, takes: 4, drive: 2.6,
    make(k) {
      k.noise({ d: 0.02, g: 0.8, type: 'highpass', f: 1600 });
      k.tone({ d: 0.17, g: 1, f: k.near(150), f2: 42, slide: 0.1 });
      k.noise({ d: k.near(0.13), g: 1.2, type: 'bandpass', f: k.near(1100, 0.15), f2: 330, q: 0.6 });
      k.tone({ d: 0.1, g: 0.4, wave: 'square', f: 235, f2: 90, lp: 1800 });
      k.clank(0.004, k.near(430), 0.14, 0.26);
      k.clank(0.085, k.near(760), 0.06, 0.08);
      k.noise({ t: 0.02, d: 0.56, g: 0.55, f: 800, f2: 150 });
    },
  },
  'shot:Scattergun': {
    group: 'shot', length: 0.95, loud: -13.5, takes: 3, drive: 2.8,
    make(k) {
      k.noise({ d: 0.03, g: 1, type: 'highpass', f: 2200 });
      k.noise({ d: k.near(0.24), g: 1.3, f: 7000, f2: 420 });
      k.tone({ d: 0.26, g: 1.2, f: k.near(175), f2: 42, slide: 0.13 });
      k.tone({ d: 0.3, g: 0.18, wave: 'sawtooth', f: 740, f2: 180, lp: 2400 });
      k.noise({ t: 0.03, d: 0.8, g: 0.6, f: 1000, f2: 160 });
      // The next shell being pumped in
      k.clank(0.4, k.near(820), 0.05, 0.1);
      k.noise({ t: 0.4, d: 0.05, g: 0.14, type: 'bandpass', f: 1700, q: 1.5 });
      k.clank(0.53, k.near(560), 0.07, 0.13);
      k.noise({ t: 0.53, d: 0.05, g: 0.16, type: 'bandpass', f: 1100, q: 1.5 });
    },
  },
  'shot:Slug': {
    group: 'shot', length: 1.25, loud: -13, takes: 3, drive: 2.2,
    make(k) {
      k.noise({ d: 0.016, g: 1.2, type: 'highpass', f: 3800 });
      k.tone({ d: 0.42, g: 1.1, wave: 'sawtooth', f: k.near(3600), f2: 130, slide: 0.16, lp: 9000, lp2: 700 });
      k.tone({ d: 0.22, g: 0.8, f: 120, f2: 40, slide: 0.18 });
      k.noise({ d: 0.07, g: 0.6, type: 'bandpass', f: 3000, f2: 900, q: 0.9 });
      k.tone({ t: 0.02, d: 1.05, g: 0.2, f: k.near(620), f2: 540, fm: [2.76, 0.9] });
      k.noise({ t: 0.03, d: 1.1, g: 0.4, type: 'bandpass', f: 1500, f2: 300, q: 1.2 });
    },
  },
  'shot:Shear cutter': {
    group: 'shot', length: 0.5, loud: -16.5, takes: 4, drive: 1.6,
    make(k) {
      // A wide blade: a pull inwards, then a hollow slice
      k.tone({ d: 0.2, g: 0.9, wave: 'triangle', f: k.near(520), f2: 88, slide: 0.12, fm: [0.503, 1.6] });
      k.noise({ a: 0.01, d: 0.19, g: 0.8, type: 'bandpass', f: k.near(3400, 0.1), f2: 760, q: 3 });
      k.tone({ d: 0.13, g: 0.9, f: 120, f2: 48 });
      k.noise({ t: 0.03, d: 0.42, g: 0.24, type: 'bandpass', f: 620, f2: 230, q: 1.4 });
    },
  },
  'shot:Piercer': {
    group: 'shot', length: 1.1, loud: -13.5, takes: 3, drive: 2.4,
    make(k) {
      // A hard crack, a steel dart leaving, and its ring dying away
      k.noise({ d: 0.018, g: 1.3, type: 'highpass', f: 3200 });
      k.tone({ d: 0.3, g: 1.2, f: k.near(210), f2: 36, slide: 0.15 });
      k.noise({ d: 0.12, g: 1, type: 'bandpass', f: 1500, f2: 420, q: 0.7 });
      k.clank(0.006, k.near(1240), 0.5, 0.2);
      k.tone({ t: 0.01, d: 0.5, g: 0.16, wave: 'triangle', f: k.near(2500), f2: 1500, fm: [1.41, 0.5] });
      k.noise({ t: 0.03, d: 0.95, g: 0.5, f: 900, f2: 150 });
    },
  },
  'shot:default': {
    group: 'shot', length: 0.4, loud: -18, takes: 4, drive: 2,
    make(k) {
      k.noise({ d: 0.014, g: 0.8, type: 'highpass', f: 2400 });
      k.tone({ d: 0.13, g: 0.6, wave: 'square', f: k.near(780), f2: 130, slide: 0.09, lp: 3800, lp2: 500 });
      k.tone({ d: 0.14, g: 1, f: k.near(180), f2: 52, slide: 0.09 });
      k.noise({ d: 0.09, g: 0.7, type: 'bandpass', f: 1500, f2: 500, q: 0.8 });
      k.noise({ t: 0.02, d: 0.34, g: 0.34, f: 900, f2: 220 });
    },
  },

  // ---- Magazines ----
  lastRounds: {
    group: 'body', length: 0.16, loud: -23, takes: 2,
    make(k) {
      // The hollow ring of an emptying magazine, over the shot itself
      k.tone({ d: 0.12, g: 0.7, f: k.near(1180, 0.02), fm: [2.76, 0.4] });
      k.tone({ d: 0.05, g: 0.5, wave: 'triangle', f: 1770 });
    },
  },
  dry: {
    group: 'body', length: 0.12, loud: -22, takes: 3,
    make(k) {
      k.noise({ d: 0.014, g: 1, type: 'bandpass', f: k.near(2900), q: 1.4 });
      k.clank(0.002, k.near(1500), 0.03, 0.2);
      k.noise({ t: 0.045, d: 0.012, g: 0.4, type: 'bandpass', f: 1700, q: 1.5 });
    },
  },
  'reload:out': {
    group: 'body', length: 0.4, loud: -23, takes: 3, drive: 1.3,
    make(k) {
      k.noise({ d: 0.016, g: 0.8, type: 'bandpass', f: k.near(2300), q: 1.4 });
      k.noise({ t: 0.03, a: 0.02, d: 0.1, g: 0.5, type: 'bandpass', f: 1500, f2: 3000, q: 1.2 });
      k.clank(0.004, k.near(900), 0.05, 0.2);
      // It lands
      k.clank(0.29 + k.rnd() * 0.03, k.near(560), 0.06, 0.16);
    },
  },
  'reload:in': {
    group: 'body', length: 0.26, loud: -20, takes: 3, drive: 1.5,
    make(k) {
      k.noise({ a: 0.03, d: 0.03, g: 0.4, type: 'bandpass', f: 1200, f2: 2100, q: 1.2 });
      k.tone({ t: 0.06, d: 0.07, g: 1, f: k.near(230), f2: 90 });
      k.clank(0.06, k.near(760), 0.06, 0.32);
      k.noise({ t: 0.06, d: 0.02, g: 0.9, type: 'bandpass', f: 2600, q: 1 });
    },
  },
  'reload:ready': {
    group: 'body', length: 0.26, loud: -21, takes: 3, drive: 1.4,
    make(k) {
      k.noise({ d: 0.04, g: 0.6, type: 'bandpass', f: 2100, f2: 1300, q: 1.4 });
      k.clank(0.002, k.near(1150), 0.04, 0.2);
      k.clank(0.1, k.near(1420), 0.06, 0.3);
      k.noise({ t: 0.1, d: 0.018, g: 0.9, type: 'highpass', f: 2600 });
    },
  },
  swap: {
    group: 'body', length: 0.3, loud: -25, takes: 2,
    make(k) {
      k.noise({ a: 0.03, d: 0.14, g: 0.7, type: 'bandpass', f: 900, f2: 2100, q: 0.9 });
      k.clank(0.15, k.near(700), 0.06, 0.2);
    },
  },

  // ---- Projectiles leaving: 0 siege rocket, 1 micro missile, 2 grenade ----
  'launch:0': {
    group: 'shot', length: 1.05, loud: -14.5, takes: 2, drive: 2.2,
    make(k) {
      k.tone({ d: 0.26, g: 1.2, f: 135, f2: 38, slide: 0.14 });
      k.noise({ d: 0.16, g: 0.9, f: 1800, f2: 300 });
      k.noise({ t: 0.05, d: 0.85, g: 0.6, a: 0.09, type: 'bandpass', f: 520, f2: 1700, q: 0.8 });
      k.clank(0.01, 240, 0.12, 0.14);
    },
  },
  'launch:1': {
    group: 'shot', length: 0.4, loud: -19, takes: 4, drive: 1.4,
    make(k) {
      k.noise({ d: 0.3, g: 0.9, a: 0.008, type: 'bandpass', f: k.near(1500, 0.15), f2: 5200, q: 1.6 });
      k.tone({ d: 0.12, g: 0.35, wave: 'triangle', f: k.near(480), f2: 1250 });
      k.tone({ d: 0.06, g: 0.7, f: 230, f2: 90 });
    },
  },
  'launch:2': {
    group: 'shot', length: 0.34, loud: -20, takes: 3, drive: 1.2,
    make(k) {
      k.tone({ d: 0.13, g: 1, f: k.near(410), f2: 170, slide: 0.07 });
      k.noise({ d: 0.06, g: 0.6, type: 'bandpass', f: 720, q: 2.5 });
      k.noise({ t: 0.02, d: 0.22, g: 0.12, a: 0.03, type: 'bandpass', f: 1200, f2: 500, q: 0.9 });
      k.clank(0.09, 2600, 0.05, 0.05);
    },
  },
  'launch:3': {
    group: 'shot', length: 0.5, loud: -18.5, takes: 3, drive: 1.3,
    make(k) {
      k.tone({ d: 0.2, g: 1, f: k.near(130), f2: 360, slide: 0.16 });
      k.tone({ a: 0.03, d: 0.36, g: 0.35, f: k.near(610), f2: 240, slide: 0.3, fm: [0.499, 1.2] });
      k.noise({ d: 0.09, g: 0.5, type: 'bandpass', f: 900, q: 2 });
    },
  },
  'launch:default': {
    group: 'shot', length: 0.55, loud: -17, takes: 3, drive: 1.6,
    make(k) {
      k.tone({ d: 0.16, g: 1, f: 170, f2: 60, slide: 0.1 });
      k.noise({ d: 0.42, g: 0.7, a: 0.02, type: 'bandpass', f: 900, f2: 2600, q: 1 });
    },
  },

  // ---- Explosions, same kinds ----
  'explode:0': {
    group: 'boom', length: 2.3, loud: -9.5, takes: 3, drive: 3.2,
    make(k) {
      k.noise({ d: 0.03, g: 1, type: 'highpass', f: 1500 });
      k.tone({ d: 0.85, g: 1.2, f: k.near(92), f2: 27, slide: 0.45 });
      k.noise({ d: 0.55, g: 1.7, f: 5200, f2: 240 });
      k.noise({ d: 0.4, g: 0.9, type: 'bandpass', f: 1300, f2: 420, q: 0.6 });
      k.noise({ t: 0.04, d: 2.2, g: 1.3, f: 620, f2: 90 });
      k.crackle(0.18, 1.2, 26, 0.3, 2100);
    },
  },
  'explode:1': {
    group: 'boom', length: 0.85, loud: -14.5, takes: 4, drive: 2.4,
    make(k) {
      k.noise({ d: 0.02, g: 1.1, type: 'highpass', f: 2500 });
      k.tone({ d: 0.2, g: 1, f: k.near(190), f2: 52, slide: 0.12 });
      k.noise({ d: k.near(0.2), g: 1.2, f: 5200, f2: 420 });
      k.noise({ t: 0.02, d: 0.78, g: 0.5, f: 1000, f2: 180 });
    },
  },
  'explode:2': {
    group: 'boom', length: 1.5, loud: -11.5, takes: 3, drive: 2.8,
    make(k) {
      k.noise({ d: 0.025, g: 1.3, type: 'highpass', f: 2000 });
      k.tone({ d: 0.5, g: 1.2, f: k.near(135), f2: 34, slide: 0.24 });
      k.noise({ d: 0.34, g: 1.4, f: 6200, f2: 260 });
      // Shrapnel
      for (let i = 0; i < 6; i++) k.clank(0.05 + k.rnd() * 0.32, k.near(2700, 0.45), 0.16, 0.045);
      k.noise({ t: 0.03, d: 1.4, g: 0.8, f: 800, f2: 110 });
    },
  },
  'explode:3': {
    group: 'boom', length: 1.3, loud: -12.5, takes: 3, drive: 1.9,
    make(k) {
      // Air rushing in, then everything thrown upwards
      k.noise({ a: 0.07, d: 0.05, g: 0.7, type: 'bandpass', f: 600, f2: 2600, q: 1.2 });
      k.tone({ t: 0.08, d: 0.5, g: 1.2, f: k.near(52), f2: 150, slide: 0.36 });
      k.tone({ t: 0.08, d: 0.6, g: 0.3, f: k.near(300), f2: 940, slide: 0.45, fm: [0.503, 1.4] });
      k.noise({ t: 0.08, d: 0.24, g: 1.1, f: 4200, f2: 500 });
      k.noise({ t: 0.12, d: 1.1, g: 0.5, type: 'bandpass', f: 380, f2: 1500, q: 0.8 });
    },
  },
  droneDown: {
    group: 'boom', length: 0.9, loud: -15.5, takes: 2, drive: 1.8,
    make(k) {
      k.noise({ d: 0.18, g: 1, f: 4500, f2: 500 });
      k.tone({ d: 0.6, g: 0.45, wave: 'sawtooth', f: 720, f2: 70, lp: 2600, lp2: 300, fm: [0.07, 0.5] });
      k.tone({ d: 0.16, g: 0.8, f: 170, f2: 55 });
      k.crackle(0.08, 0.6, 14, 0.4, 3600);
    },
  },

  // ---- Landing and taking hits ----
  hit: {
    group: 'alert', length: 0.1, loud: -21, takes: 3,
    make(k) {
      k.tone({ d: 0.045, g: 0.8, f: k.near(2350, 0.02), f2: 1900 });
      k.tone({ d: 0.03, g: 0.4, wave: 'triangle', f: 3520 });
      k.noise({ d: 0.008, g: 0.6, type: 'highpass', f: 5000 });
      k.tone({ d: 0.05, g: 0.4, f: 420, f2: 220 });
    },
  },
  'hit:back': {
    group: 'alert', length: 0.3, loud: -17, takes: 2,
    make(k) {
      k.tone({ d: 0.05, g: 0.8, f: k.near(1750, 0.02), f2: 1500 });
      k.clank(0.012, k.near(980), 0.18, 0.4);
      k.tone({ d: 0.1, g: 0.8, f: 260, f2: 90 });
    },
  },
  'hurt:back': {
    group: 'alert', length: 0.45, loud: -15,
    make(k) {
      // Two falling notes: a warning, not just another hit
      k.tone({ d: 0.14, g: 0.6, wave: 'square', f: 880, f2: 700, lp: 2600 });
      k.tone({ t: 0.13, d: 0.26, g: 0.6, wave: 'square', f: 590, f2: 440, lp: 2200 });
      k.clank(0, 420, 0.2, 0.3);
    },
  },
  'hurt:body': {
    group: 'alert', length: 0.3, loud: -16.5, takes: 3, drive: 1.8,
    make(k) {
      k.tone({ d: 0.12, g: 0.8, f: k.near(170), f2: 65, slide: 0.08 });
      k.noise({ d: 0.1, g: 1.5, type: 'bandpass', f: k.near(750), f2: 300, q: 0.9 });
      k.tone({ t: 0.004, d: 0.2, g: 0.3, wave: 'sawtooth', f: 233, f2: 208, lp: 1500 });
    },
  },
  'hurt:suit': {
    group: 'alert', length: 0.45, loud: -17, takes: 4, drive: 1.6,
    make(k) {
      k.clank(0, k.near(520, 0.14), 0.26, 0.45);
      k.tone({ d: 0.11, g: 0.9, f: 135, f2: 58 });
      k.noise({ d: 0.05, g: 0.7, type: 'bandpass', f: 2600, q: 0.8 });
    },
  },
  kill: {
    group: 'alert', length: 0.95, loud: -16, tuned: true, drive: 1.1,
    make(k) {
      k.tone({ d: 0.1, g: 0.9, f: 170, f2: 60 });
      k.noise({ d: 0.03, g: 0.35, type: 'bandpass', f: 3000, q: 0.8 });
      [0, 7, 12].forEach((n, i) => {
        k.tone({ t: 0.02 + i * 0.062, d: i === 2 ? 0.68 : 0.2, g: 0.45, wave: 'triangle', f: note(n + 12) });
        k.tone({ t: 0.02 + i * 0.062, d: 0.24, g: 0.14, f: note(n + 24), fm: [2, 1] });
      });
    },
  },
  'death:me': {
    group: 'alert', length: 2.1, loud: -13.5, drive: 2,
    make(k) {
      k.noise({ d: 0.3, g: 1, f: 3800, f2: 180 });
      k.tone({ d: 0.5, g: 1.1, f: 125, f2: 32, slide: 0.3 });
      k.tone({ t: 0.05, d: 1.7, g: 0.42, wave: 'sawtooth', f: note(-12), f2: note(-31), lp: 1700, lp2: 120 });
      k.tone({ t: 0.05, d: 1.7, g: 0.42, wave: 'sawtooth', f: note(-11.7), f2: note(-30.4), lp: 1700, lp2: 120 });
    },
  },
  'death:other': {
    group: 'boom', length: 0.95, loud: -15, takes: 3, drive: 2,
    make(k) {
      k.noise({ d: k.near(0.16), g: 1.1, f: 3600, f2: 280 });
      k.tone({ d: 0.22, g: 1, f: k.near(165), f2: 44 });
      k.tone({ t: 0.03, d: 0.55, g: 0.24, wave: 'square', f: 520, f2: 62, lp: 1900, lp2: 260 });
      k.crackle(0.05, 0.6, 10, 0.24, 2600);
    },
  },

  // ---- Suits ----
  suitDrop: {
    group: 'boom', length: 2.2, loud: -11.5, drive: 2.4,
    make(k) {
      k.tone({ d: 0.02, a: 0.13, g: 0.14, wave: 'sawtooth', f: 1500, f2: 420, lp: 2600 });
      // Impact
      k.tone({ t: 0.13, d: 0.6, g: 1.4, f: 118, f2: 28, slide: 0.3 });
      k.noise({ t: 0.13, d: 0.4, g: 1.1, f: 3400, f2: 160 });
      k.clank(0.13, 185, 0.7, 0.4);
      // Plates locking on, then power coming up
      [0.46, 0.6, 0.71].forEach((t, i) => k.clank(t, 460 + i * 170, 0.09, 0.2));
      [0, 7, 12].forEach((n) => k.tone({ t: 0.5, a: 0.75, d: 0.75, g: 0.13, wave: 'sawtooth', f: note(n - 24), f2: note(n - 12), slide: 0.75, lp: 500, lp2: 3200 }));
      k.tone({ t: 1.25, d: 0.7, g: 0.16, wave: 'triangle', f: note(12) });
    },
  },
  suitBreak: {
    group: 'boom', length: 1.8, loud: -12, takes: 2, drive: 2.2,
    make(k) {
      k.noise({ d: 0.3, g: 1.2, f: 7000, f2: 380 });
      k.tone({ d: 0.42, g: 1.1, f: 150, f2: 36, slide: 0.24 });
      for (let i = 0; i < 9; i++) k.clank(0.02 + k.rnd() ** 1.6 * 0.95, k.near(900, 0.6), 0.22, 0.15 - i * 0.01);
      k.tone({ t: 0.05, d: 1.1, g: 0.24, wave: 'sawtooth', f: 880, f2: 46, lp: 2600, lp2: 200, fm: [0.05, 0.3] });
      k.crackle(0.1, 1, 18, 0.24, 4200);
    },
  },
  ready: {
    group: 'alert', length: 1.1, loud: -19, tuned: true,
    make(k) {
      [0, 7, 12, 19].forEach((n, i) => k.tone({ t: i * 0.085, d: 0.55, g: 0.4 - i * 0.05, wave: 'triangle', f: note(n) }));
      k.tone({ d: 0.45, a: 0.3, g: 0.14, wave: 'sawtooth', f: note(-12), lp: 400, lp2: 2400 });
    },
  },

  // ---- Abilities, by suit ----
  'ability:kestrel': {
    group: 'body', length: 1.4, loud: -16, drive: 1.7,
    make(k) {
      k.noise({ a: 0.32, d: 0.8, g: 0.9, type: 'bandpass', f: 380, f2: 3400, q: 1.1 });
      k.tone({ a: 0.3, d: 0.75, g: 0.34, wave: 'sawtooth', f: 105, f2: 640, slide: 0.42, lp: 700, lp2: 4500 });
      k.tone({ a: 0.3, d: 0.6, g: 0.15, f: 850, f2: 3300, slide: 0.42 });
      k.tone({ t: 0.32, d: 0.4, g: 0.9, f: 125, f2: 45 });
    },
  },
  'ability:bastion': {
    group: 'body', length: 1.6, loud: -15, drive: 1.8,
    make(k) {
      k.tone({ d: 0.34, g: 1, f: 62, f2: 118, slide: 0.12 });
      [0, 0.17, 7, 7.13].forEach((n) => k.tone({ a: 0.05, d: 1.3, g: 0.3, wave: 'sawtooth', f: note(n - 24), lp: 2400, lp2: 190 }));
      k.tone({ t: 0.04, d: 1.1, g: 0.13, f: note(19), fm: [1.41, 1.1] });
      k.clank(0.01, 300, 0.2, 0.18);
    },
  },
  'ability:wraith': {
    group: 'body', length: 1.2, loud: -18, drive: 1.2,
    make(k) {
      k.noise({ a: 0.24, d: 0.7, g: 0.8, type: 'bandpass', f: 4800, f2: 420, q: 2.4 });
      [0, 3.2, 6.7].forEach((n) => k.tone({ a: 0.18, d: 0.85, g: 0.2, f: note(n + 17), f2: note(n - 7), fm: [0.502, 0.6] }));
      k.tone({ d: 0.35, g: 0.5, f: 210, f2: 70 });
    },
  },
  'ability:gyre': {
    group: 'body', length: 1.7, loud: -14, drive: 1.8,
    make(k) {
      // Sinks and stays down
      k.tone({ d: 1.1, g: 1.1, f: 150, f2: 38, slide: 0.5 });
      [0, 3, 7].forEach((n) => k.tone({ a: 0.03, d: 1.3, g: 0.26, wave: 'sawtooth', f: note(n - 12), f2: note(n - 24), slide: 0.5, lp: 2600, lp2: 260 }));
      k.noise({ a: 0.03, d: 0.8, g: 0.5, f: 2600, f2: 140 });
    },
  },
  'ability:default': {
    group: 'body', length: 1.2, loud: -16.5, drive: 1.5,
    make(k) {
      [0, 7, 12].forEach((n) => k.tone({ a: 0.14, d: 0.85, g: 0.3, wave: 'sawtooth', f: note(n - 24), f2: note(n - 12), slide: 0.22, lp: 600, lp2: 2600 }));
      k.tone({ d: 0.26, g: 0.9, f: 140, f2: 50 });
      k.noise({ a: 0.12, d: 0.5, g: 0.35, type: 'bandpass', f: 900, f2: 3000, q: 1.2 });
    },
  },

  // ---- Moving: 0 on foot, 1 light suit, 2 heavy suit ----
  'step:0': {
    group: 'step', length: 0.16, loud: -20.5, takes: 6, drive: 1.2,
    make(k) {
      k.tone({ d: 0.05, g: 0.9, f: k.near(175, 0.12), f2: 75 });
      k.noise({ d: 0.03, g: 0.7, type: 'bandpass', f: k.near(1500, 0.2), q: 1 });
      k.noise({ t: 0.03 + k.rnd() * 0.012, d: 0.06, g: 0.32, type: 'bandpass', f: k.near(2900, 0.2), q: 0.9 });
    },
  },
  'step:1': {
    group: 'step', length: 0.34, loud: -18.5, takes: 5, drive: 1.6,
    make(k) {
      k.tone({ d: 0.1, g: 1, f: k.near(125, 0.1), f2: 48 });
      k.clank(0, k.near(640, 0.12), 0.1, 0.24);
      k.noise({ d: 0.045, g: 0.6, type: 'bandpass', f: 1700, q: 0.9 });
      k.tone({ t: 0.09, a: 0.03, d: 0.13, g: 0.1, wave: 'sawtooth', f: k.near(330), f2: 520, lp: 1800 });
    },
  },
  'step:2': {
    group: 'step', length: 0.6, loud: -15, takes: 5, drive: 2.2,
    make(k) {
      k.tone({ d: 0.2, g: 1, f: k.near(100, 0.1), f2: 36, slide: 0.12 });
      k.noise({ d: 0.09, g: 1.2, type: 'bandpass', f: 800, f2: 300, q: 0.6 });
      k.clank(0.004, k.near(370, 0.1), 0.2, 0.42);
      k.tone({ t: 0.17, a: 0.06, d: 0.2, g: 0.12, wave: 'sawtooth', f: k.near(210), f2: 360, lp: 1800 });
      k.noise({ t: 0.03, d: 0.4, g: 0.12, f: 420, f2: 110 });
    },
  },
  'land:0': {
    group: 'step', length: 0.28, loud: -21, takes: 3, drive: 1.5,
    make(k) {
      k.tone({ d: 0.1, g: 1.1, f: k.near(135), f2: 50 });
      k.noise({ d: 0.07, g: 0.8, type: 'bandpass', f: 1100, q: 0.8 });
      k.noise({ t: 0.05, d: 0.12, g: 0.22, type: 'bandpass', f: 2500, q: 0.8 });
    },
  },
  'land:1': {
    group: 'step', length: 0.55, loud: -17, takes: 3, drive: 1.9,
    make(k) {
      k.tone({ d: 0.2, g: 1.2, f: k.near(110), f2: 38 });
      k.noise({ d: 0.12, g: 0.8, f: 2300, f2: 300 });
      k.clank(0.002, k.near(430), 0.2, 0.26);
      k.tone({ t: 0.12, d: 0.24, a: 0.04, g: 0.11, wave: 'sawtooth', f: 480, f2: 230, lp: 1700 });
    },
  },
  'land:2': {
    group: 'step', length: 1, loud: -13, takes: 3, drive: 2.6,
    make(k) {
      k.tone({ d: 0.36, g: 1.1, f: k.near(92), f2: 30, slide: 0.2 });
      k.noise({ d: 0.2, g: 1.4, type: 'bandpass', f: 1000, f2: 260, q: 0.5 });
      k.clank(0.003, 310, 0.36, 0.5);
      k.noise({ t: 0.04, d: 0.75, g: 0.2, f: 420, f2: 80 });
      k.crackle(0.08, 0.5, 9, 0.14, 1700);
    },
  },
  // ---- A suit's pieces: each closes with a latch and a short servo; chest and helmet with a seal. Plates tear off
  lock: {
    group: 'body', length: 0.22, loud: -23, takes: 5, drive: 1.5,
    make(k) {
      k.clank(0.002, k.near(980, 0.2), 0.05, 0.3);
      k.clank(0.034, k.near(620, 0.15), 0.07, 0.34);
      k.tone({ d: 0.07, g: 0.7, f: k.near(170), f2: 62 });
      k.tone({ t: 0.03, d: 0.13, a: 0.02, g: 0.1, wave: 'sawtooth', f: k.near(520, 0.2), f2: 880, lp: 2600 });
    },
  },
  'lock:big': {
    group: 'body', length: 0.6, loud: -18, takes: 2, drive: 1.8,
    make(k) {
      k.tone({ d: 0.2, g: 1.1, f: k.near(120), f2: 40 });
      k.clank(0.002, k.near(420), 0.16, 0.4);
      k.clank(0.05, k.near(730), 0.08, 0.26);
      k.noise({ t: 0.07, d: 0.4, a: 0.03, g: 0.28, type: 'highpass', f: 3400 });
    },
  },
  shed: {
    group: 'body', length: 0.6, loud: -18, takes: 4, drive: 2.2,
    make(k) {
      k.noise({ d: 0.07, g: 1, type: 'bandpass', f: k.near(1900, 0.2), f2: 700, q: 0.8 });
      k.clank(0.004, k.near(540, 0.2), 0.2, 0.5);
      k.tone({ d: 0.12, g: 0.7, f: k.near(150), f2: 50 });
      k.clank(0.3, k.near(890, 0.2), 0.09, 0.14);
      k.crackle(0.03, 0.35, 7, 0.16, 2600);
    },
  },
  pad: {
    group: 'boom', length: 0.8, loud: -19, takes: 2, drive: 1.5,
    make(k) {
      k.tone({ d: 0.16, g: 1.1, f: 90, f2: 210, slide: 0.12 });
      k.tone({ a: 0.02, d: 0.5, g: 0.4, wave: 'sawtooth', f: 190, f2: 940, slide: 0.35, lp: 900, lp2: 3400 });
      k.noise({ a: 0.02, d: 0.6, g: 0.7, type: 'bandpass', f: 500, f2: 2600, q: 0.8 });
      k.clank(0.0, k.near(320), 0.12, 0.16);
    },
  },
  'jump:0': {
    group: 'body', length: 0.2, loud: -27, takes: 3,
    make(k) {
      k.noise({ d: 0.1, g: 0.8, a: 0.01, type: 'bandpass', f: 700, f2: 1700, q: 0.9 });
      k.tone({ d: 0.05, g: 0.7, f: 160, f2: 230 });
    },
  },
  'jump:1': {
    group: 'body', length: 0.4, loud: -22, takes: 3, drive: 1.4,
    make(k) {
      k.tone({ d: 0.1, g: 1, f: 95, f2: 170 });
      k.tone({ a: 0.03, d: 0.18, g: 0.2, wave: 'sawtooth', f: 240, f2: 610, lp: 2000 });
      k.noise({ a: 0.02, d: 0.25, g: 0.4, type: 'bandpass', f: 600, f2: 1800, q: 0.8 });
    },
  },
  airJump: {
    group: 'body', length: 0.34, loud: -23, takes: 3,
    make(k) {
      k.noise({ a: 0.006, d: 0.24, g: 1, type: 'bandpass', f: 3000, f2: 750, q: 1 });
      k.tone({ d: 0.09, g: 0.7, f: 185, f2: 330 });
    },
  },
  wallKick: {
    group: 'body', length: 0.3, loud: -22, takes: 3, drive: 1.4,
    make(k) {
      k.tone({ d: 0.08, g: 1.1, f: 210, f2: 85 });
      k.noise({ d: 0.05, g: 0.9, type: 'bandpass', f: 1500, q: 1 });
      k.noise({ t: 0.03, a: 0.01, d: 0.18, g: 0.35, type: 'bandpass', f: 1100, f2: 3000, q: 1 });
    },
  },
  slide: {
    group: 'body', length: 0.85, loud: -23, takes: 2,
    make(k) {
      k.noise({ a: 0.02, hold: 0.2, d: 0.6, g: 1, type: 'bandpass', f: 1500, f2: 480, q: 0.8 });
      k.noise({ a: 0.02, hold: 0.2, d: 0.5, g: 0.3, type: 'bandpass', f: 4200, f2: 1700, q: 2 });
      k.tone({ d: 0.09, g: 0.7, f: 140, f2: 65 });
    },
  },
  dash: {
    group: 'body', length: 0.6, loud: -18, takes: 3, drive: 1.5,
    make(k) {
      k.noise({ a: 0.03, d: 0.4, g: 1, type: 'bandpass', f: 900, f2: 5200, q: 1.3 });
      k.tone({ a: 0.01, d: 0.3, g: 0.34, wave: 'sawtooth', f: 860, f2: 115, lp: 3600, lp2: 500 });
      k.tone({ d: 0.16, g: 0.8, f: 170, f2: 52 });
    },
  },

  wallRun: {
    group: 'body', length: 0.4, loud: -25, takes: 2,
    make(k) {
      k.tone({ d: 0.07, g: 0.8, f: 190, f2: 95 });
      k.noise({ a: 0.02, d: 0.34, g: 0.8, type: 'bandpass', f: 1300, f2: 2600, q: 1 });
    },
  },
  climb: {
    group: 'body', length: 0.32, loud: -25, takes: 3,
    make(k) {
      k.noise({ d: 0.05, g: 0.9, type: 'bandpass', f: k.near(1100), q: 1 });
      k.noise({ t: 0.1, a: 0.02, d: 0.16, g: 0.6, type: 'bandpass', f: 700, f2: 1500, q: 0.8 });
      k.tone({ d: 0.06, g: 0.7, f: 150, f2: 80 });
    },
  },
  takeoff: {
    group: 'body', length: 0.7, loud: -19, takes: 2, drive: 1.6,
    make(k) {
      k.tone({ d: 0.2, g: 1, f: 75, f2: 190, slide: 0.14 });
      k.noise({ a: 0.03, d: 0.55, g: 0.9, type: 'bandpass', f: 500, f2: 2900, q: 0.8 });
    },
  },
  'takeoff:wraith': {
    group: 'body', length: 0.4, loud: -26, takes: 2,
    make(k) {
      k.noise({ a: 0.04, d: 0.3, g: 1, type: 'bandpass', f: 1800, f2: 4200, q: 1.6 });
    },
  },
  cut: {
    group: 'body', length: 0.35, loud: -23,
    make(k) {
      k.tone({ d: 0.26, g: 0.7, wave: 'sawtooth', f: 420, f2: 70, slide: 0.2, lp: 1600, lp2: 200 });
      k.clank(0, 420, 0.06, 0.2);
    },
  },
  spent: {
    group: 'alert', length: 0.6, loud: -20, drive: 1.3,
    make(k) {
      for (const t of [0, 0.14, 0.28]) k.noise({ t, d: 0.08, g: 0.8 - t, type: 'bandpass', f: 900 - t * 1500, q: 1.2 });
      k.tone({ d: 0.5, g: 0.5, wave: 'sawtooth', f: 330, f2: 60, slide: 0.45, lp: 1500, lp2: 160 });
    },
  },
  slam: {
    group: 'boom', length: 1.5, loud: -11.5, takes: 2, drive: 3,
    make(k) {
      k.tone({ d: 0.6, g: 1.3, f: k.near(80), f2: 25, slide: 0.35 });
      k.noise({ d: 0.3, g: 1.5, f: 2600, f2: 160 });
      k.clank(0.004, 230, 0.5, 0.45);
      k.crackle(0.1, 0.9, 16, 0.22, 1400);
    },
  },
  refused: {
    group: 'ui', length: 0.3, loud: -20,
    make(k) {
      for (const t of [0, 0.12]) k.tone({ t, d: 0.09, g: 0.6, wave: 'square', f: 190, f2: 160, lp: 1100 });
    },
  },

  // ---- Round and menu ----
  round: {
    group: 'ui', length: 2, loud: -15.5, drive: 1.7, tuned: true,
    make(k) {
      k.noise({ a: 0.3, d: 0.03, g: 0.35, type: 'bandpass', f: 500, f2: 5000, q: 1 });
      for (const [t, d, g] of [[0.3, 0.16, 0.8], [0.52, 1.25, 1]]) {
        k.tone({ t, d: 0.3, g, f: 125, f2: 40, slide: 0.15 });
        k.noise({ t, d: 0.1, g: g * 0.4, f: 4000, f2: 500 });
        [-24, -12, -5, 0].forEach((n) => k.tone({ t, a: 0.012, d, g: 0.24 * g, wave: 'sawtooth', f: k.near(note(n), 0.004), lp: 3000, lp2: 380 }));
      }
    },
  },
  win: {
    group: 'ui', length: 3, loud: -14.5, drive: 1.3,
    make(k) {
      // Rises out of the minor key into the major
      [0, 5, 9, 12].forEach((n, i) => {
        const t = i * 0.15;
        const d = i === 3 ? 2 : 0.4;
        k.tone({ t, d, g: 0.42, wave: 'triangle', f: note(n) });
        k.tone({ t, d, g: 0.16, wave: 'sawtooth', f: note(n - 12) * 1.003, lp: 2600, lp2: 600 });
        k.tone({ t, d: d * 0.6, g: 0.1, f: note(n + 12), fm: [2, 0.8] });
      });
      [-7, 0, 5, 9].forEach((n) => k.tone({ t: 0.45, a: 0.02, d: 2.1, g: 0.18, wave: 'sawtooth', f: k.near(note(n), 0.003), lp: 2800, lp2: 420 }));
      k.tone({ t: 0.45, d: 0.5, g: 0.8, f: 110, f2: 42 });
      k.noise({ t: 0.45, d: 1.4, g: 0.14, type: 'highpass', f: 5000 });
    },
  },
  lose: {
    group: 'ui', length: 2.7, loud: -16.5, drive: 1.3,
    make(k) {
      [7, 3, 0, -4].forEach((n, i) => {
        const t = i * 0.24;
        const d = i === 3 ? 1.6 : 0.5;
        k.tone({ t, a: 0.01, d, g: 0.4, wave: 'triangle', f: note(n - 12) });
        k.tone({ t, a: 0.02, d, g: 0.24, wave: 'sawtooth', f: note(n - 12) * 1.004, lp: 1900, lp2: 380 });
      });
      k.tone({ t: 0.72, d: 0.7, g: 0.45, f: 85, f2: 38 });
    },
  },
  click: {
    group: 'ui', length: 0.12, loud: -24, tuned: true,
    make(k) {
      k.tone({ d: 0.06, g: 0.7, wave: 'triangle', f: note(12), f2: note(7) });
      k.noise({ d: 0.007, g: 0.6, type: 'bandpass', f: 3400, q: 1 });
      k.tone({ d: 0.03, g: 0.6, f: 230, f2: 120 });
    },
  },
  hover: {
    group: 'ui', length: 0.07, loud: -34, tuned: true,
    make(k) {
      k.tone({ a: 0.003, d: 0.04, g: 0.6, f: note(19) });
    },
  },
  heartbeat: {
    group: 'alert', length: 0.5, loud: -23, drive: 1.6,
    make(k) {
      // The harmonics carry it on small speakers, which cannot play the low part
      for (const [t, g] of [[0, 1], [0.17, 0.7]]) {
        k.tone({ t, a: 0.006, d: 0.12, g: g * 0.7, f: 88, f2: 48 });
        k.tone({ t, a: 0.006, d: 0.1, g: g * 0.8, wave: 'triangle', f: 205, f2: 120 });
        k.noise({ t, a: 0.004, d: 0.05, g: g * 0.6, f: 520 });
      }
    },
  },

  // ---- Continuous ----
  'loop:jet': {
    group: 'loop', length: 2.4, loud: -17, loop: 'noise', drive: 1.5,
    make(k) {
      k.noise({ a: 0.01, hold: 9, d: 0.1, g: 0.8, type: 'bandpass', f: 520, q: 0.6 });
      k.noise({ a: 0.01, hold: 9, d: 0.1, g: 0.9, f: 170 });
      k.noise({ a: 0.01, hold: 9, d: 0.1, g: 0.22, type: 'bandpass', f: 2700, q: 0.8 });
    },
  },
  'loop:air': {
    group: 'loop', length: 3, loud: -24, loop: 'noise',
    make(k) {
      k.noise({ a: 0.01, hold: 9, d: 0.1, g: 1, type: 'bandpass', f: 330, q: 0.5 });
      k.noise({ a: 0.01, hold: 9, d: 0.1, g: 0.18, type: 'bandpass', f: 1100, q: 0.7 });
    },
  },
  'loop:cloak': {
    group: 'loop', length: 2, loud: -24, loop: 'tone',
    make(k) {
      // Whole numbers of cycles in two seconds, so the ends meet
      for (const [f, g] of [[587, 0.4], [588.5, 0.4], [880, 0.2], [881, 0.2], [1319, 0.08], [147, 0.4]]) k.tone({ a: 0.01, hold: 9, d: 0.1, g, f });
      k.noise({ a: 0.01, hold: 9, d: 0.1, g: 0.18, type: 'bandpass', f: 3600, q: 3 });
    },
  },
  'loop:core': {
    group: 'loop', length: 2, loud: -20, loop: 'tone', drive: 1.4,
    make(k) {
      for (const [f, g] of [[73.5, 0.8], [74, 0.6], [147, 0.35], [220, 0.3], [220.5, 0.25], [440, 0.08]]) k.tone({ a: 0.01, hold: 9, d: 0.1, g, f });
    },
  },
  'loop:charge': {
    group: 'loop', length: 2, loud: -22, loop: 'tone',
    make(k) {
      for (const [f, g] of [[147, 0.5], [148, 0.4], [220, 0.35], [294, 0.3], [295.5, 0.25], [440, 0.16], [588, 0.12], [591, 0.12]]) k.tone({ a: 0.01, hold: 9, d: 0.1, g, wave: 'triangle', f });
    },
  },

  // ---- Instruments, at the pitch named in music.ts ----
  'music:kick': {
    group: 'music', length: 0.4, loud: -19, drive: 1.7,
    make(k) {
      k.tone({ d: 0.3, g: 1.2, f: 145, f2: 43, slide: 0.075 });
      k.noise({ d: 0.008, g: 0.35, type: 'bandpass', f: 2500 });
    },
  },
  'music:snare': {
    group: 'music', length: 0.4, loud: -21, takes: 2, drive: 1.4,
    make(k) {
      k.noise({ d: 0.2, g: 0.8, type: 'bandpass', f: 1900, q: 0.6 });
      k.noise({ t: 0.012, d: 0.24, g: 0.35, type: 'highpass', f: 4000 });
      k.tone({ d: 0.1, g: 0.8, wave: 'triangle', f: 215, f2: 150 });
    },
  },
  'music:hat': {
    group: 'music', length: 0.08, loud: -31, takes: 3,
    make: (k) => k.noise({ d: 0.045, g: 1, type: 'highpass', f: 8000 }),
  },
  'music:openHat': {
    group: 'music', length: 0.32, loud: -31, takes: 2,
    make: (k) => k.noise({ d: 0.26, g: 1, type: 'highpass', f: 7000 }),
  },
  'music:tom': {
    group: 'music', length: 0.45, loud: -21, drive: 1.5,
    make(k) {
      k.tone({ d: 0.32, g: 1, f: 165, f2: 78, slide: 0.12 });
      k.noise({ d: 0.05, g: 0.3, f: 1600 });
    },
  },
  'music:crash': {
    group: 'music', length: 2.4, loud: -28,
    make(k) {
      k.noise({ d: 2.2, g: 0.8, type: 'highpass', f: 4500 });
      k.noise({ d: 0.8, g: 0.6, type: 'bandpass', f: 3000, q: 0.7 });
    },
  },
  'music:riser': {
    group: 'music', length: 2.1, loud: -28,
    make: (k) => k.noise({ a: 2, d: 0.05, g: 1, type: 'bandpass', f: 350, f2: 6500, q: 1.6 }),
  },
  'music:bass': {
    group: 'music', length: 0.42, loud: -20, drive: 1.6,
    make(k) {
      k.tone({ a: 0.004, d: 0.36, g: 0.55, wave: 'sawtooth', f: note(-24), lp: 1500, lp2: 160 });
      k.tone({ a: 0.004, d: 0.34, g: 0.45, wave: 'square', f: note(-24) * 1.004, lp: 700, lp2: 130 });
      k.tone({ a: 0.004, d: 0.36, g: 0.6, f: note(-36) });
    },
  },
  'music:pluck': {
    group: 'music', length: 0.4, loud: -26,
    make(k) {
      k.tone({ a: 0.003, d: 0.26, g: 0.6, wave: 'sawtooth', f: note(0), lp: 3600, lp2: 420 });
      k.tone({ a: 0.003, d: 0.32, g: 0.5, wave: 'triangle', f: note(0) * 1.003 });
    },
  },
  'music:bell': {
    group: 'music', length: 2.2, loud: -26,
    make(k) {
      k.tone({ a: 0.004, d: 1.9, g: 0.6, f: note(12), fm: [3.01, 0.55] });
      k.tone({ a: 0.004, d: 1.3, g: 0.25, f: note(0) });
      k.tone({ a: 0.004, d: 0.5, g: 0.12, f: note(24.05) });
    },
  },
  'music:lead': {
    group: 'music', length: 0.75, loud: -23, drive: 1.3,
    make(k) {
      for (const cents of [-0.07, 0, 0.08]) k.tone({ a: 0.012, hold: 0.12, d: 0.55, g: 0.3, wave: 'sawtooth', f: note(cents), lp: 4200, lp2: 800 });
      k.tone({ a: 0.01, hold: 0.1, d: 0.5, g: 0.25, wave: 'square', f: note(-12), lp: 1400 });
    },
  },
};
