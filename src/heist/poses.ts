/**
 * How spies and guards hold themselves. Each pose says where hips, chest, head, hands and feet are; `Poser` blends between
 * them, keeps planted feet where they are, and turns that into joints. Everything comes from what the room tells about a fighter.
 */
import * as THREE from 'three';
import { clamp, mix, ramp, reach, smooth, standUp, stepFeet, wrap, type Walk } from '../legs.ts';
import type { Rig } from '../rig.ts';
import { TORCH_AT } from './looks.ts';
import { SPY } from './numbers.ts';
import type { Fighter } from './rules.ts';

/** How high above a spy's feet the line is that they slide along. */
export const ZIP_LINE = 2.02;
/** A roll takes this long, whatever `stunt` says. */
const ROLL = 0.45;
/** The takedown, from getting hold to tearing out: TAKEDOWN.seconds in numbers.ts. */
const TEAR = 1.1;

// ---- a pose, as a list of numbers so that any two can be mixed

/** Body: place of the hips; then hips, chest and head as [forward, turned left, rolled left]; head: also how far it follows the eyes. */
const HIP = 0;
const HIPS = 3;
const CHEST = 6;
const HEAD = 9;
const EYES = 12;
/** The share of the feet that stays planted on the ground. */
const PLANT = 13;
/** Four limbs: right hand, left hand, right foot, left foot. */
const LIMB = 14;
/** Each: place, how firmly that place belongs to the world instead of the shoulder or hip, which way the elbow or knee points, wrist or sole. */
const PER = 10;
const SIZE = LIMB + PER * 4;

type Spot = [out: number, up: number, back: number];
class Shape {
  n = new Float64Array(SIZE);
  hip(x: number, y: number, z: number) {
    this.n.set([x, y, z], HIP);
  }
  hips(lean: number, turn = 0, roll = 0) {
    this.n.set([lean, turn, roll], HIPS);
  }
  chest(lean: number, turn = 0, roll = 0) {
    this.n.set([lean, turn, roll], CHEST);
  }
  /** On top of looking where they look; `eyes` is how much of that is left. */
  head(down = 0, turn = 0, roll = 0, eyes = 1) {
    this.n.set([down, turn, roll, eyes], HEAD);
  }
  /** `i` is 0 for right, 1 for left; `out` is away from the middle on either side. `at` is seen from the shoulder. */
  hand(i: number, at: Spot, elbow: Spot = [0.6, -0.7, 0.5], wrist: Spot = [0.1, 0, 0.1]) {
    this.limb(i, at, 0, elbow, wrist);
  }
  /** A hand on something: `at` is seen from the ground between their feet. */
  grip(i: number, at: Spot, elbow: Spot = [0.6, -0.7, 0.5], wrist: Spot = [0, 0, 0]) {
    this.limb(i, at, 1, elbow, wrist);
  }
  /** A loose foot, seen from the hip. */
  foot(i: number, at: Spot, toes = -0.5, knee: Spot = [0.15, 0.2, -1]) {
    this.limb(i + 2, at, 0, knee, [toes, 0, 0]);
  }
  /** A foot on something, seen from the ground. `sole` is toes up, turned out, tilted. */
  tread(i: number, at: Spot, sole: Spot = [0, 0, 0], knee: Spot = [0.15, 0.2, -1]) {
    this.limb(i + 2, at, 1, knee, sole);
  }
  /** What a pose says nothing about: feet straight down, and none of them planted. */
  clear() {
    this.n[PLANT] = 0;
    for (const i of [0, 1]) this.foot(i, [0.02, -0.82, 0]);
  }
  plant(k = 1) {
    this.n[PLANT] = k;
  }
  private limb(i: number, a: Spot, firm: number, b: Spot, c: Spot) {
    this.n.set([...a, firm, ...b, ...c], LIMB + i * PER);
  }
}

/** What a pose may look at. */
interface Now {
  t: number;
  /** seconds since this pose began */
  age: number;
  speed: number;
  /** 0 standing, 1 on the move; 0 walking, 1 running */
  moving: number;
  run: number;
  /** speed as they see it: right, up, ahead */
  vel: THREE.Vector3;
  /** where in a stride the feet are, 0 to 1 */
  phase: number;
  /** metres gone over the ground and upwards, for hands that hold on to something */
  gone: number;
  rise: number;
  /** metres gone to their right */
  aside: number;
}
type Draw = (p: Shape, c: Now) => void;

/**
 * One limb of a gait over `long` metres: held to one spot for half the way, then moved on. Gives how far it is from its
 * middle against the way they go, and how far it is lifted, 0 to 1.
 */
function gait(way: number, long: number, offset = 0): [off: number, up: number] {
  const u = (((way / long + offset) % 1) + 1) % 1;
  if (u < 0.5) return [(u - 0.25) * long, 0];
  const k = (u - 0.5) * 2;
  return [(0.25 - smooth(k) * 0.5) * long, Math.sin(k * Math.PI)];
}

// ---- the spy

/** Standing, walking and running: upright only as long as nothing is going on. */
const upright: Draw = (p, { t, moving: m, run: r, phase }) => {
  const swing = Math.sin(phase * Math.PI * 2) * m;
  const step = Math.cos((phase - 0.1) * Math.PI * 4) * m;
  const breath = Math.sin(t * 1.7) * (1 - m);
  p.hip(Math.cos((phase - 0.14) * Math.PI * 2) * 0.014 * m, 0.875 - 0.03 * m - 0.075 * r + step * mix(-0.01, 0.026, r) + breath * 0.004, mix(0.01, 0.07, r));
  p.hips(mix(mix(0.08, 0.2, m), 0.62, r), mix(0.28, 0, m) - swing * 0.1, 0);
  p.chest(mix(mix(0.2, 0.32, m), 0.98, r) + breath * 0.012, mix(-0.1, 0, m) + swing * mix(0.1, 0.14, r), swing * 0.03);
  p.head(mix(0, 0.08, r));
  // Hands low and open; at a run both trail behind like the ends of the scarf
  for (const i of [0, 1]) {
    const s = i ? -1 : 1;
    const fore = -swing * s;
    const rest: Spot = i ? [0.13, -0.43, -0.2] : [0.15, -0.49, 0.04];
    const stalk: Spot = [0.1, -0.45, -0.06 - fore * 0.15];
    const trail: Spot = [0.17 + step * 0.012, -0.1 + fore * 0.035, 0.5];
    const at = rest.map((v, k) => mix(mix(v, stalk[k], m), trail[k], r)) as Spot;
    p.hand(i, at, [mix(0.7, 0.9, r), mix(-0.5, 0.35, r), mix(0.7, 0.2, r)], [mix(0.3, -0.25, r), 0, 0.12]);
  }
  p.plant();
};

/** Close to the ground: a cat's prowl, and a crouch on three points when still. */
const prowl: Draw = (p, { t, moving, phase }) => {
  const m = moving;
  const a = phase * Math.PI * 2;
  const swing = Math.sin(a) * m;
  const breath = Math.sin(t * 1.4) * (1 - m) * 0.006;
  p.hip(mix(0.05, Math.cos(a - 0.9) * 0.022, m), mix(0.4, 0.53, m) + breath, mix(0.06, 0.2, m));
  p.hips(mix(0.72, 1.16, m), swing * -0.14 + (1 - m) * -0.22, swing * 0.05);
  p.chest(mix(0.92, 1.27, m) + breath, swing * 0.17 + (1 - m) * 0.1, swing * -0.05);
  p.head(0.05 * m);
  // Each hand reaches out with the foot across from it and all but touches the ground
  for (const i of [0, 1]) {
    const b = a + (i ? 0 : Math.PI) + 0.5;
    const up = Math.max(0, Math.sin(b));
    const move: Spot = [0.13 + up * 0.03, 0.14 + up * 0.16, -0.5 - Math.cos(b) * 0.2];
    const wait: Spot = i ? [0.3, 0.42, 0.36] : [0.17, 0.125, -0.5];
    p.grip(i, move.map((v, k) => mix(wait[k], v, m)) as Spot, i ? [mix(0.4, 0.8, m), mix(0.8, 0.1, m), 0.6] : [0.8, 0.1, 0.6], [mix(i ? 0.1 : 0.7, 0.5 - up * 0.9, m), 0, i ? 0.2 * (1 - m) : 0]);
  }
  p.plant(m);
  p.tread(0, [0.15, 0.11, 0.0], [-0.35, 0.35, 0], [0.75, 0.2, -1]);
  p.tread(1, [0.52, 0.09, 0.04], [0, 0.5, 0], [0.35, 0.7, -1]);
  if (m > 0.5) for (const i of [0, 1]) p.tread(i, [0.12, 0.09, 0.2], [0, 0.1, 0], [0.4, 0, -1]);
};

/** Flat on the belly where nobody could sit up. */
const crawl: Draw = (p, { t, gone, moving: m }) => {
  const long = 0.8;
  const w = (gone / long) * Math.PI * 2;
  p.hip(Math.sin(w) * 0.02, 0.27 + Math.abs(Math.sin(w)) * 0.012, 0.24);
  p.hips(1.47, Math.sin(w) * 0.16, Math.sin(w) * 0.07);
  p.chest(1.4, -Math.sin(w) * 0.14, -Math.sin(w) * 0.06);
  p.head(0.1 + Math.sin(t * 0.9) * 0.02 * (1 - m));
  for (const i of [0, 1]) {
    const [off, up] = gait(gone, long, i * 0.5);
    p.grip(i, [0.17, 0.09 + up * 0.05, -0.6 + off], [1, -0.05, 0.4], [1.2, 0, 0]);
    const [back, lift] = gait(gone, long, i * 0.5 + 0.5);
    p.tread(i, [0.2, 0.2 + lift * 0.04, 0.76 + back], [-1.35, 0.3, 0], [1, 0.05, -0.5]);
  }
};

/** Up and down a pipe, 0.46 m ahead: hands one above the other, soles against its sides. */
const pipe: Draw = (p, { rise, t }) => {
  const long = 0.92;
  const w = (rise / long) * Math.PI * 2;
  p.hip(Math.sin(w) * 0.035, 0.84 + Math.sin(t * 1.6) * 0.004, -0.02);
  p.hips(0.02, Math.sin(w) * 0.1, Math.sin(w) * 0.07);
  p.chest(0.16, -Math.sin(w) * 0.16, -Math.sin(w) * 0.06);
  p.head(-0.12);
  for (const i of [0, 1]) {
    const [off, up] = gait(rise, long, i * 0.5);
    p.grip(i, [0.045 + up * 0.05, (i ? 1.47 : 1.52) - off, -0.36 + up * 0.09], [0.9, -0.6, 0.3], [0.3, 0, 0.5]);
    const [low, lift] = gait(rise, long, i * 0.5 + 0.5);
    p.tread(i, [0.115 + lift * 0.06, 0.38 - low, -0.3 + lift * 0.08], [0.45, 0.5, 0], [1, 0.35, -0.75]);
  }
};

/** Straight up a wall with a few quick holds. */
const wallClimb: Draw = (p, { rise }) => {
  const long = 1.1;
  const w = (rise / long) * Math.PI * 2;
  p.hip(Math.sin(w) * 0.03, 0.84, 0.0);
  p.hips(0.1, Math.sin(w) * 0.08, Math.sin(w) * 0.08);
  p.chest(0.02, -Math.sin(w) * 0.14, -Math.sin(w) * 0.05);
  p.head(-0.55);
  for (const i of [0, 1]) {
    const [off, up] = gait(rise, long, i * 0.5);
    p.grip(i, [0.19, 1.66 - off, -0.31 + up * 0.1], [0.8, -0.5, 0.7], [0.5, 0, 0]);
    const [low, lift] = gait(rise, long, i * 0.5 + 0.5);
    p.tread(i, [0.16, 0.42 - low, -0.24 + lift * 0.12], [0.95, 0.3, 0], [0.7, 0.4, -0.9]);
  }
};

/** On a wall, 0.41 m ahead, going any way over it or keeping still: spread wide and close to the stone. */
const wallHold: Draw = (p, { rise, aside, vel, t }) => {
  const [x, y] = [Math.abs(vel.x), Math.abs(vel.y)];
  const go = ramp(x + y, 0.15, 1);
  const [kx, ky] = [(go * x) / (x + y + 1e-6), (go * y) / (x + y + 1e-6)];
  const [long, wide] = [mix(1, 1.35, ramp(y, 2.4, 4.2)), 0.8];
  const w = (rise / long) * Math.PI * 2;
  const sway = Math.sin(w) * ky;
  const breath = Math.sin(t * 1.6) * 0.006 * (1 - go);
  p.hip(sway * 0.05, 0.8 + breath, -0.05);
  p.hips(0.1, sway * 0.12, sway * 0.1);
  p.chest(0.08, sway * -0.18, sway * -0.07);
  // Up along the wall while going up it, otherwise over the shoulder at whatever they look at
  p.head(-0.35 * ky, 0, 0, 1 - 0.4 * ky);
  for (const i of [0, 1]) {
    const s = i ? -1 : 1;
    const [off, up] = gait(rise, long, i * 0.5);
    const [along, lift] = gait(aside, wide, i * 0.5);
    const clear = up * ky + lift * kx;
    p.grip(i, [mix(i ? 0.34 : 0.27, 0.2, ky) - s * along * kx * 0.8, mix(i ? 1.36 : 1.62, 1.58, go) - off * ky, -0.35 + clear * 0.13], [0.9, -0.6, 0.5], [0.5, 0, 0.1]);
    const [low, high] = gait(rise, long, i * 0.5 + 0.5);
    const [back, over] = gait(aside, wide, i * 0.5 + 0.5);
    const free = high * ky + over * kx;
    p.tread(i, [mix(i ? 0.3 : 0.22, 0.17, ky) - s * back * kx * 0.8, mix(i ? 0.14 : 0.48, 0.36, go) - low * ky * 0.9, -0.24 + free * 0.14], [0.9, 0.45, 0], [0.9, 0.4, -0.8]);
  }
};

/** Under a beam whose lower side is as high as someone crouched: hand over hand with the knees drawn up. */
const under: Draw = (p, { gone, t, moving: m }) => {
  const long = 0.86;
  const w = (gone / long) * Math.PI * 2;
  const sway = Math.sin(t * 1.5) * 0.05 * (1 - m);
  p.hip(Math.sin(w) * 0.045, 0.2 + Math.abs(Math.cos(w)) * 0.02 * m, 0.1 + sway * 0.2);
  p.hips(-0.5, Math.sin(w) * -0.22, Math.sin(w) * 0.16);
  p.chest(0.02 + 0.1 * m, Math.sin(w) * 0.24, Math.sin(w) * -0.08);
  p.head(-0.1);
  for (const i of [0, 1]) {
    const [off, up] = gait(gone, long, i * 0.5);
    p.grip(i, [0.18 - up * 0.03, 1.09 - up * 0.09, -0.06 + off + (i ? -0.05 : 0.05) * (1 - m)], [0.7, -0.6, -0.1], [0.15, 0, -0.25]);
    p.foot(i, [0.02, -0.3 + (i ? 0.05 : 0) + sway * 0.4, -0.2 - (i ? 0.05 : 0) - Math.sin(w) * 0.05], -0.8, [0.12, 0.7, -1]);
  }
};

/** On a guard's back, who stands 0.72 m ahead and 0.75 m lower: one arm round the neck, the other at the cell until it comes loose. */
const cling: Draw = (p, { age, t }) => {
  const pull = smooth(clamp((age - TEAR * 0.55) / (TEAR * 0.4), 0, 1));
  const work = (1 - pull) * Math.sin(t * 31) * 0.012 * ramp(age, 0.15, 0.3);
  const jolt = Math.sin(t * 9) * 0.03;
  p.hip(jolt, 0.72 - pull * 0.05, 0.02 + pull * 0.09);
  p.hips(0.12 - pull * 0.25, 0.1, jolt);
  p.chest(0.42 - pull * 0.55 + work, -0.1 - pull * 0.45, jolt * 1.5);
  p.head(0.25 - pull * 0.2, 0, 0, 0.3);
  p.grip(0, [mix(0.03, 0.24, pull), mix(1.1, 1.22, pull) + work, mix(-0.29, 0.26, pull) + work], [0.9, mix(0.5, -0.3, pull), 0.6], [0.5, 0, 0]);
  p.grip(1, [0.2, 1.24, -0.6 + pull * 0.05], [0.8, 0.2, 0.3], [0.6, 0, 0.6]);
  p.tread(0, [0.2, 0.42, -0.34], [0.2, 0.5, 0], [0.9, 0.5, -0.7]);
  p.tread(1, [0.21, 0.34, -0.36], [0.2, 0.5, 0], [0.9, 0.4, -0.7]);
};

/** In the air: gathered on the way up, spread and ready on the way down. */
const airborne: Draw = (p, { vel, run }) => {
  const k = ramp(vel.y, 4, -5);
  p.hip(0, 0.92, 0);
  p.hips(mix(0.35, 0.2, k), 0, 0);
  p.chest(mix(0.5, 0.45, k) + run * 0.15, 0.12, 0);
  p.head(0.05);
  p.hand(0, [mix(0.22, 0.42, k), mix(-0.2, 0.12, k), mix(0.36, 0.1, k)], [0.7, -0.2, 0.7], [-0.2, 0, 0.2]);
  p.hand(1, [mix(0.24, 0.4, k), mix(-0.12, 0.2, k), mix(-0.32, 0.02, k)], [0.7, -0.5, 0.4], [-0.2, 0, 0.2]);
  p.foot(0, [0.04, mix(-0.5, -0.6, k), mix(-0.34, -0.26, k)], -0.45);
  p.foot(1, [0.06, mix(-0.68, -0.62, k), mix(0.3, 0.02, k)], -0.8);
};

/** Along a wall beside them: soles on it, the body leaning out, one hand brushing over it. */
const wallRun = (on: 1 | -1): Draw => (p, { gone }) => {
  const long = 2.3;
  const w = (gone / long) * Math.PI * 2;
  p.hip(-on * 0.12, 0.8 + Math.cos(w * 2) * 0.03, 0.04);
  p.hips(0.4, on * -0.1, on * 0.52);
  p.chest(0.62, on * 0.12 + Math.sin(w) * 0.1, on * 0.36);
  p.head(0, 0, on * 0.2);
  for (const i of [0, 1]) {
    const s = i ? -1 : 1;
    const near = s === on;
    const [off, up] = gait(gone, long, i * 0.5);
    p.tread(i, [s * on * (0.31 - up * 0.17), (near ? 0.2 : 0.36) + up * 0.16, off * 0.8], [-0.5 * up, 0, near ? 1.1 : -1.1], [near ? 0.2 : -0.2, 0.35, -1]);
    if (near) p.grip(i, [0.33, 1.02, -0.22], [0.2, -0.8, 0.6], [0.3, 0, -0.8]);
    else p.hand(i, [0.36, 0.1, 0.32], [0.3, -0.3, 0.8], [-0.2, 0, 0.2]);
  }
};

/** Off a wall: one leg still long from the push, the other knee already up. */
const kickOff: Draw = (p, { age }) => {
  const k = ramp(age, 0, 0.25);
  p.hip(0, 0.92, 0);
  p.hips(0.45, 0.25, 0.1);
  p.chest(0.35, -0.25, 0.05);
  p.head(-0.1);
  p.hand(0, [0.35, mix(0.05, 0.3, k), -0.32], [0.6, -0.6, 0.3], [-0.2, 0, 0.2]);
  p.hand(1, [0.38, -0.05, 0.36], [0.6, -0.3, 0.7], [-0.2, 0, 0.2]);
  p.foot(0, [0.05, -0.38, -0.36], -0.3);
  p.foot(1, [0.1, mix(-0.78, -0.6, k), mix(0.28, 0.4, k)], -1.1);
};

/** Over an edge: both arms press down, a knee comes up beside the hands. */
const mantle: Draw = (p, { age }) => {
  const k = ramp(age, 0, 0.3);
  p.hip(0.03, 0.78, 0.06);
  p.hips(0.75, 0, 0.08);
  p.chest(mix(0.95, 0.75, k), 0, 0);
  p.head(-0.05);
  p.hand(0, [0.07, mix(-0.38, -0.53, k), -0.12], [0.9, 0.1, 0.6], [1, 0, 0]);
  p.hand(1, [0.07, mix(-0.38, -0.53, k), -0.12], [0.9, 0.1, 0.6], [1, 0, 0]);
  p.foot(0, [0.12, -0.36, -0.3], 0.2, [0.7, 0.5, -1]);
  p.foot(1, [0.05, -0.74, 0.3], -0.9);
};

/** Sideways over something low: the weight on one hand, both legs swung past it. */
const vault: Draw = (p, { age }) => {
  const k = ramp(age, 0, 0.35);
  p.hip(0.1, 0.62, 0.02);
  p.hips(0.1, mix(-0.5, 0.2, k), 0.85);
  p.chest(0.45, mix(-0.3, 0.1, k), 0.45);
  p.head(0, 0, 0.1);
  p.grip(1, [0.3, 0.12, mix(-0.12, 0.14, k)], [0.8, 0, 0.7], [1.2, 0, 0]);
  p.hand(0, [0.42, 0.12, -0.05], [0.4, -0.5, 0.7], [-0.2, 0, 0.2]);
  p.tread(0, [0.72, mix(0.62, 0.5, k), mix(0.1, -0.42, k)], [-0.6, 0, 0.6], [0.4, 0.9, -0.5]);
  p.tread(1, [-0.56, mix(0.42, 0.34, k), mix(0.16, -0.38, k)], [-0.6, 0, 0.6], [-0.4, 0.9, -0.5]);
};

/** Curled up round the knees. `Poser` turns the whole body over. */
const tuck: Draw = (p, { age }) => {
  const out = ramp(age, ROLL * 0.72, ROLL);
  p.hip(0, 0.34, 0.12);
  p.hips(0.85, 0, 0.08);
  p.chest(mix(1.95, 1.3, out), 0.12, 0);
  p.head(0.7 * (1 - out), 0, 0, out);
  for (const i of [0, 1]) {
    p.hand(i, [0.02, mix(-0.3, -0.42, out), mix(-0.02, -0.3, out)], [1, 0.1, 0.2], [0.7, 0, 0]);
    p.foot(i, [0.03, mix(-0.22, -0.3, out), mix(-0.18, i ? 0.05 : -0.2, out)], -0.3, [0.35, 0.9, -1]);
  }
};

/** A long jump: legs apart as far as they go. */
const leap: Draw = (p, { age, vel }) => {
  const k = ramp(age, 0, 0.16);
  const fall = ramp(vel.y, 1, -6);
  p.hip(0, 0.92, 0);
  p.hips(0.5, -0.15, 0);
  p.chest(mix(0.35, 0.72, fall), 0.25, 0.05);
  p.head(0);
  p.hand(1, [0.2, mix(0.1, -0.05, fall), -0.5], [0.5, -0.8, 0.2], [-0.2, 0, 0]);
  p.hand(0, [0.3, mix(0.12, 0.25, fall), 0.46], [0.5, -0.4, 0.4], [-0.3, 0, 0]);
  p.foot(0, [0.02, mix(-0.6, -0.34 - fall * 0.2, k), mix(-0.2, -0.68, k)], -0.35, [0.1, 0.8, -1]);
  p.foot(1, [0.05, mix(-0.7, -0.4, k), mix(0.3, 0.68, k)], -1.2, [0.1, -0.5, -1]);
};

/** Along a line: hanging from one hand, everything else trails. */
const line: Draw = (p, { t, age }) => {
  const w = Math.sin(t * 2.6);
  const k = ramp(age, 0, 0.3);
  p.hip(-0.06, 0.98, mix(0.05, 0.2, k));
  p.hips(mix(0.1, 0.62, k), 0.32, 0.14 + w * 0.05);
  p.chest(mix(0, 0.3, k), 0.2, 0.2 + w * 0.03);
  p.head(0.05, 0, -0.1);
  p.grip(0, [0.02, ZIP_LINE - 0.07, -0.02], [0.7, -0.5, 0.4], [0, 0, 0]);
  p.hand(1, [0.34, -0.28, 0.3 + w * 0.03], [0.5, 0, 0.8], [-0.3, 0, 0.2]);
  p.foot(0, [0.03, -0.72, 0.3 + w * 0.05], -1.1);
  p.foot(1, [0.0, -0.46, 0.44 - w * 0.05], -1.2);
};

/** On top of a beam: one foot before the other, arms out and never quite still. */
const balance: Draw = (p, { t, phase, moving: m }) => {
  const a = phase * Math.PI * 2;
  const wobble = Math.sin(t * 2.3) * 0.05 + Math.sin(t * 3.7) * 0.03;
  p.hip(Math.cos(a - 0.9) * 0.03 * m + wobble * 0.3, 0.8 - 0.02 * Math.cos(a * 2) * m, 0.03);
  p.hips(0.2, Math.sin(a) * -0.12 * m, wobble * -0.6);
  p.chest(0.3, Math.sin(a) * 0.1 * m, wobble);
  p.head(0.12);
  p.hand(0, [0.48, 0.1 + wobble * 1.6, 0.02 - Math.sin(a) * 0.06 * m], [0.2, -1, 0.3], [-0.25, 0, 0.35]);
  p.hand(1, [0.48, 0.1 - wobble * 1.6, 0.02 + Math.sin(a) * 0.06 * m], [0.2, -1, 0.3], [-0.25, 0, 0.35]);
  p.plant();
};

/** Low under something at speed: one leg out in front, a hand on the ground behind. */
const slide: Draw = (p, { t }) => {
  p.hip(0.02, 0.25, 0.05);
  p.hips(-0.5, 0.3, -0.12 + Math.sin(t * 21) * 0.01);
  p.chest(-0.1, 0.1, -0.22);
  p.head(-0.05);
  p.tread(0, [0.1, 0.1, -0.74], [0.5, 0.1, 0], [0.2, 1, -0.4]);
  p.tread(1, [0.2, 0.1, -0.16], [-0.1, 0.5, 0], [0.9, 0.8, -0.8]);
  p.hand(0, [0.3, -0.05, -0.36], [0.7, -0.5, 0.4], [-0.3, 0, 0.2]);
  p.grip(1, [0.36, 0.1, 0.34], [0.6, 0.2, 0.8], [0.9, 0, 0]);
};

const SPY_POSES = { upright, prowl, crawl, pipe, wallHold, wallClimb, under, cling, airborne, wallLeft: wallRun(-1), wallRight: wallRun(1), kickOff, mantle, vault, tuck, leap, line, balance, slide };

// ---- the guard

/** Its weight goes from one foot to the other, and each part stops a moment before the next one moves. */
const march: Draw = (p, { moving: m, run: r, phase }) => {
  const a = phase * Math.PI * 2;
  // A swing that holds at both ends, as a motor that has arrived does
  const swing = clamp(Math.sin(a) * 1.7, -1, 1) * m;
  const over = clamp(Math.cos(a - 0.88) * 1.5, -1, 1) * m;
  p.hip(over * 0.055, 1.04 - 0.03 * m - 0.03 * r + Math.cos((phase - 0.1) * Math.PI * 4) * mix(-0.014, 0.024, r) * m, 0.02);
  p.hips(0.05 + 0.08 * m + 0.12 * r, swing * -0.12, over * 0.05);
  p.chest(0.12 + 0.05 * m + 0.16 * r, swing * 0.1, over * -0.035);
  p.head(0);
  p.hand(0, [0, -0.6, -0.2]);
  p.hand(1, [0, -0.6, -0.2]);
  p.plant();
};
const drop: Draw = (p, { vel }) => {
  const k = ramp(vel.y, 2, -8);
  p.hip(0, 1.08, 0.02);
  p.hips(0.1);
  p.chest(0.1);
  p.head(0);
  p.hand(0, [0, -0.6, -0.2]);
  p.hand(1, [0, -0.6, -0.2]);
  p.foot(0, [0.05, mix(-0.75, -0.88, k), -0.2], -0.1);
  p.foot(1, [0.05, mix(-0.85, -0.8, k), 0.12], -0.35);
};
/** Out: on its knees where it stood, with everything hanging that can hang. */
const slump: Draw = (p, { age }) => {
  const sway = Math.exp(-3.2 * age) * Math.sin(age * 11) * 0.08;
  p.hip(0.03, 0.6, 0.16);
  p.hips(0.42 + sway * 0.5, 0.06, 0.05);
  p.chest(1.02 + sway, -0.08, 0.12);
  p.head(0.75, 0.15, 0.22, 0);
  p.hand(0, [0.06, -0.72, -0.06], [0.7, 0, 0.7], [0.4, 0, 0]);
  p.hand(1, [0.1, -0.71, -0.14], [0.7, 0, 0.7], [0.5, 0, 0]);
  p.tread(0, [0.24, 0.17, 0.44], [-1.05, 0.12, 0], [0.12, -0.5, -1]);
  p.tread(1, [0.3, 0.17, 0.4], [-1.05, 0.25, 0], [0.3, -0.5, -1]);
};
/** Somebody is on its back: it bends away and reaches for them. */
const grabbed: Draw = (p, { t, age }) => {
  const k = ramp(age, 0, 0.18);
  const w = Math.sin(t * 7.5);
  p.hip(w * 0.05, 0.98, -0.02);
  p.hips(-0.1 * k, w * 0.12, w * 0.05);
  p.chest(-0.22 * k, w * 0.3, w * 0.12);
  p.head(-0.3, w * -0.25, w * 0.1, 0.4);
  p.hand(0, [0.42, 0.18 + w * 0.12, 0.1], [0.8, -0.4, -0.3], [0.4, 0, 0]);
  p.hand(1, [0.3, 0.32 - w * 0.14, 0.16], [0.9, 0.1, -0.5], [0.4, 0, 0]);
  p.plant();
};
const GUARD_POSES = { march, drop, slump, grabbed };

type Name = keyof typeof SPY_POSES | keyof typeof GUARD_POSES;
const POSES: Record<string, Draw> = { ...SPY_POSES, ...GUARD_POSES };
/** How fast each takes over: quick for what happens in an instant. */
const QUICK: Partial<Record<Name, number>> = { tuck: 34, kickOff: 34, vault: 26, leap: 20, mantle: 20, wallHold: 18, wallLeft: 22, wallRight: 22, slide: 22, airborne: 16, cling: 18, slump: 6, grabbed: 14, crawl: 10, prowl: 11, upright: 11 };

// ---- from poses to joints

const euler = new THREE.Euler();
const turned = (out: THREE.Quaternion, lean: number, turn: number, roll: number) => out.setFromEuler(euler.set(-lean, turn, roll, 'YXZ'));
const drawn = new Shape();
const hipP = new THREE.Vector3();
const hipQ = new THREE.Quaternion();
const hipInv = new THREE.Quaternion();
const chestP = new THREE.Vector3();
const chestQ = new THREE.Quaternion();
const chestInv = new THREE.Quaternion();
const headQ = new THREE.Quaternion();
const aimQ = new THREE.Quaternion();
const aimP = new THREE.Vector3();
const root = new THREE.Vector3();
const to = new THREE.Vector3();
const pole = new THREE.Vector3();
const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const step = [new THREE.Vector3(), new THREE.Vector3()];

/** A spring pulled back to 0, as [position, speed]. */
function spring(s: [number, number], stiff: number, damp: number, dt: number) {
  for (let left = dt; left > 1e-5; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    s[1] += (-stiff * s[0] - damp * s[1]) * h;
    s[0] += s[1] * h;
  }
  return s[0];
}

export interface Doing {
  /** out of action, without a cell */
  down: boolean;
  /** a guard with a spy on its back */
  held: boolean;
  /** a spy between two floors */
  tight: boolean;
}

/** Moves the joints of one fighter. */
export class Poser {
  private rig: Rig;
  private guard: boolean;
  private share = new Map<string, number>();
  private now: Now = { t: 0, age: 0, speed: 0, moving: 0, run: 0, vel: new THREE.Vector3(), phase: 0, gone: 0, rise: 0, aside: 0 };
  private began = new Map<string, number>();
  private last?: THREE.Vector3;
  private sum = new Float64Array(SIZE);
  /** hands and feet that hold on to something, apart from those that hang loose */
  private firm = new Float64Array(4 * 3);
  private walk: Walk = { pos: new THREE.Vector3(), yaw: 0, side: 0, ahead: 0, speed: 0, moving: 0, run: 0, turn: 0, scale: 1, stance: 0 };
  private dip: [number, number] = [0, 0];
  private nod: [number, number] = [0, 0];
  private stair = 0;
  private flying = false;
  private calm = 0;
  private fell = 0;
  /** the shape of a body half way over a roll */
  private roll = -1;
  /** that roll has been shown already */
  private rolled = false;
  private look = 0;
  /** where a robot's body points, a little behind its head */
  yaw = 0;
  /** how long a spy has been at a guard's cell */
  pulled = 0;

  constructor(rig: Rig, guard: boolean) {
    this.rig = rig;
    this.guard = guard;
  }

  private pick(f: Fighter, { down, held, tight }: Doing): Name {
    if (this.guard) return down ? 'slump' : held ? 'grabbed' : this.flying ? 'drop' : 'march';
    if (f.how === 'hang') return 'under';
    if (f.how === 'hold') return 'cling';
    if (f.how === 'climb') return 'pipe';
    if (f.how === 'wall') return 'wallHold';
    if (this.roll >= 0) return 'tuck';
    switch (f.stunt) {
      case 'wallLeft': case 'wallRight': case 'mantle': case 'vault': case 'leap': case 'balance': case 'slide': return f.stunt;
      case 'wallKick': return 'kickOff';
      case 'climb': return 'wallClimb';
      case 'zip': return 'line';
    }
    if (tight) return 'crawl';
    if (f.how === 'over') return f.vel.y > 1.2 ? 'wallClimb' : f.vel.y < -1.2 ? 'airborne' : 'mantle';
    if (f.low) return Math.hypot(f.vel.x, f.vel.z) > SPY.sneak * 1.7 ? 'slide' : 'prowl';
    return this.flying ? 'airborne' : 'upright';
  }

  /** Whether they are off the ground. Nobody is told, but falling and jumping show in the speed. */
  private airborne(f: Fighter, dt: number) {
    const y = f.vel.y;
    const landed = this.flying && this.fell < -2 && y > -0.6;
    this.calm = Math.abs(y) < 0.6 ? this.calm + dt : 0;
    if (landed || this.calm > 0.09 || f.how !== 'foot') this.flying = false;
    else if (y > 2.6 || y < -3.4) this.flying = true;
    if (landed) {
      const hard = clamp(-this.fell / 12, 0.15, 1.2);
      this.dip[1] -= hard * (this.guard ? 1.9 : 2.7);
      this.nod[1] += hard * (this.guard ? 2.2 : 1.6);
    }
    this.fell = this.flying ? y : 0;
    return landed;
  }

  /** `avatar` stands at the fighter's feet and is turned here. */
  pose(avatar: THREE.Object3D, f: Fighter, doing: Doing, time: number, dt: number) {
    const { rig: r, guard, share, sum, firm, now } = this;
    const { bones, rest, dims } = r;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const leg = dims.leg[0] + dims.leg[1];
    const scale = leg / 0.84;
    const first = !this.last || this.last.distanceToSquared(f.pos) > 9;
    if (first) {
      this.last ??= new THREE.Vector3();
      this.last.copy(f.pos);
      share.clear();
      this.began.clear();
      this.yaw = f.yaw;
      this.stair = 0;
      this.roll = -1;
      now.vel.set(0, 0, 0);
    }
    if (dt <= 0 && !first) return;

    // ---- how they move
    // The robot's head and torch turn at once; its body follows
    this.yaw = guard && !doing.down ? this.yaw + wrap(f.yaw - this.yaw) * (first ? 1 : ease(11)) : guard ? this.yaw : f.yaw;
    if (guard) this.yaw = f.yaw + clamp(wrap(this.yaw - f.yaw), -0.6, 0.6) * (doing.down ? 0 : 1);
    const { yaw } = this;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const landed = this.airborne(f, dt);
    const up = f.pos.y - this.last!.y;
    const over = Math.hypot(f.pos.x - this.last!.x, f.pos.z - this.last!.z);
    // Climbing a step moves the body at once; it catches up smoothly
    const footed = f.how === 'foot' && !this.flying;
    this.stair = footed && Math.abs(up) < 0.6 && Math.abs(up) > 0.03 ? clamp(this.stair - up, -0.35, 0.35) : this.stair;
    this.stair *= Math.exp(-13 * dt);
    this.last!.copy(f.pos);
    now.t = time;
    now.gone += over;
    now.rise += up;
    now.aside += first ? 0 : (f.pos.x - this.last!.x) * cos - (f.pos.z - this.last!.z) * sin;
    v.set(f.vel.x * cos - f.vel.z * sin, f.vel.y, -f.vel.x * sin - f.vel.z * cos);
    now.vel.lerp(v, first ? 1 : ease(guard ? 14 : 18));
    const [side, ahead] = [now.vel.x, now.vel.z];
    now.speed = Math.hypot(side, ahead);
    now.moving = ramp(now.speed, 0.15, guard ? 1.5 : 1.3);
    now.run = guard ? ramp(now.speed, 4, 5.8) : ramp(now.speed, SPY.walk * 1.08, SPY.run * 0.94);
    if (f.stunt === 'roll' && !this.rolled) this.roll = 0;
    this.rolled = f.stunt === 'roll';
    if (this.roll >= 0 && (this.roll += dt) >= ROLL) this.roll = -1;

    // ---- which poses count, and how much
    const name = this.pick(f, doing);
    if (!share.has(name)) share.set(name, 0);
    if (this.began.get(name) === undefined) this.began.set(name, time);
    let all = 0;
    const rate = first ? Infinity : (QUICK[name] ?? 14);
    for (const [n, k] of share) {
      const next = first ? +(n === name) : k + (+(n === name) - k) * ease(rate);
      if (n !== name && next < 0.004) (share.delete(n), this.began.delete(n));
      else share.set(n, next), (all += next);
    }
    now.phase = r.phase;
    sum.fill(0);
    firm.fill(0);
    const hold = [0, 0, 0, 0];
    const planted = this.stepping(f, name, first, landed, side, ahead, scale, dt);
    now.phase = r.phase;
    for (const [n, k] of share) {
      now.age = n === 'tuck' && this.roll >= 0 ? this.roll : time - (this.began.get(n) ?? time);
      drawn.clear();
      POSES[n](drawn, now);
      const w = k / all;
      for (let i = 0; i < SIZE; i++) {
        const l = i - LIMB;
        const part = l % PER;
        if (l >= 0 && part < 3) {
          const g = drawn.n[i - part + 3];
          sum[i] += w * (1 - g) * drawn.n[i];
          firm[((l / PER) | 0) * 3 + part] += w * g * drawn.n[i];
        } else sum[i] += w * drawn.n[i];
      }
      for (let i = 0; i < 4; i++) hold[i] += w * drawn.n[LIMB + i * PER + 3];
    }
    if (name === 'cling') this.pulled = time - this.began.get(name)!;
    else this.pulled = 0;
    const plant = planted ? sum[PLANT] : 0;

    // ---- body
    const shake = spring(this.dip, 190, guard ? 15 : 17, dt) * scale;
    const nod = spring(this.nod, guard ? 520 : 190, guard ? 13 : 17, dt);
    hipP.set(sum[HIP], sum[HIP + 1] + shake + this.stair, sum[HIP + 2]);
    if (!guard && plant > 0.5) {
      // Leans into turns
      const turn = first ? 0 : clamp(wrap(f.yaw - this.look) / Math.max(dt, 1e-3), -8, 8);
      r.aux.lean = (r.aux.lean ?? 0) + (clamp(turn * now.speed * 0.012, -0.4, 0.4) - (r.aux.lean ?? 0)) * ease(9);
    } else r.aux.lean = (r.aux.lean ?? 0) * Math.exp(-9 * dt);
    this.look = f.yaw;
    const tilt = r.aux.lean;
    turned(hipQ, sum[HIPS] + nod * 0.4, sum[HIPS + 1], sum[HIPS + 2] + tilt);
    turned(chestQ, sum[CHEST] + nod, sum[CHEST + 1], sum[CHEST + 2] + tilt * 1.2);
    // A robot aims with its whole upper body
    const armed = guard ? clamp(((share.get('march') ?? 0) + (share.get('drop') ?? 0)) / all, 0, 1) : 0;
    if (guard) chestQ.multiply(q.setFromAxisAngle(v.set(1, 0, 0), clamp(f.pitch, -0.8, 0.8) * 0.3 * armed));
    for (const [i, foot] of r.feet.entries()) this.sole(f, foot, i, sin, cos, scale);
    if (plant > 0.01) this.sink(leg, plant);

    bones.hips.position.copy(hipP);
    bones.hips.quaternion.copy(hipQ);
    hipInv.copy(hipQ).invert();
    chestP.copy(rest.chest).applyQuaternion(hipQ).add(hipP);
    chestInv.copy(chestQ).invert();
    bones.chest.quaternion.multiplyQuaternions(hipInv, chestQ);

    // ---- head: where they look, as far as a neck turns
    const see = clamp(wrap(f.look - yaw), -1.15, 1.15);
    r.aux.see = guard ? see : (r.aux.see ?? 0) + (see - (r.aux.see ?? 0)) * (first ? 1 : ease(13));
    const eyes = sum[EYES];
    turned(q, -clamp(f.pitch, -0.9, 0.9) * 0.8, r.aux.see, 0);
    headQ.copy(chestQ).slerp(q, eyes).multiply(turned(q, sum[HEAD], sum[HEAD + 1], sum[HEAD + 2]));
    const off = chestQ.angleTo(headQ);
    if (off > 1.3) headQ.slerp(chestQ, 1 - 1.3 / off);
    bones.head.quaternion.multiplyQuaternions(chestInv, headQ);

    // ---- arms
    aimP.copy(rest.aim);
    if (guard) {
      // The gun is level with what they look at, or hangs from one hand
      turned(aimQ, -clamp(f.pitch, -1.3, 1.3), wrap(f.look - yaw) * 0.9, 0);
      turned(q, 1.25, 0.12, 0.3);
      q2.copy(chestQ).multiply(q);
      aimQ.slerp(q2, 1 - armed);
      bones.aim.position.copy(aimP);
      bones.aim.quaternion.multiplyQuaternions(chestInv, aimQ);
    } else {
      aimQ.copy(chestQ);
      bones.aim.quaternion.identity();
    }
    aimP.applyQuaternion(chestQ).add(chestP);
    const gunInv = q2.copy(aimQ).invert();
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const n = i ? 'L' : 'R';
      const at = LIMB + i * PER;
      root.set(s * dims.shoulder[0], 0, 0).applyQuaternion(aimQ).add(aimP);
      const g = hold[i];
      to.set(s * sum[at], sum[at + 1], sum[at + 2]).addScaledVector(root, 1 - g);
      to.x += s * firm[i * 3];
      to.y += firm[i * 3 + 1];
      to.z += firm[i * 3 + 2];
      to.sub(root).applyQuaternion(gunInv);
      pole.set(s * sum[at + 4], sum[at + 5], sum[at + 6]).applyQuaternion(gunInv).negate();
      if (guard && armed > 0) {
        const h = dims.hands[i];
        to.lerp(v.set(h[0] - s * dims.shoulder[0], h[1] - dims.shoulder[1], h[2] - dims.shoulder[2]), smooth(i ? armed : Math.max(armed, 0)));
        pole.lerp(v.set(s * -0.75, 1, -0.5), armed);
      }
      reach(bones['arm' + n], bones['fore' + n], dims.arm[0], dims.arm[1], to, pole, -1);
      if (guard) {
        // Shoulder plates give a little where the arm goes, no more
        const pad = bones['pad' + n];
        pad.quaternion.copy(bones.aim.quaternion).multiply(bones['arm' + n].quaternion);
        pad.quaternion.slerp(q.identity(), 0.78);
      }
      bones['hand' + n].quaternion.setFromEuler(euler.set(sum[at + 7] * (1 - armed) + armed * (i ? 0.35 : 0.5), 0, s * -sum[at + 9] * (1 - armed) + (guard ? armed * s * -0.1 : 0), 'YXZ'));
    }

    // ---- legs
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const n = i ? 'L' : 'R';
      const at = LIMB + (i + 2) * PER;
      const foot = r.feet[i];
      const g = hold[i + 2];
      root.set(s * dims.hip[0], 0, dims.hip[2]).applyQuaternion(hipQ).add(hipP);
      to.set(s * sum[at], sum[at + 1], sum[at + 2]).addScaledVector(root, Math.max(0, 1 - g));
      to.x += s * firm[(i + 2) * 3];
      to.y += firm[(i + 2) * 3 + 1];
      to.z += firm[(i + 2) * 3 + 2];
      const yawed = wrap(foot.yaw - yaw);
      to.lerp(step[i], plant);
      pole.set(s * sum[at + 4], sum[at + 5], sum[at + 6]);
      // Knees go the way the foot points
      const knee = yawed * 0.6;
      pole.lerp(v.set(s * mix(0.16, 0.42, share.get('prowl') ?? 0) - Math.sin(knee), 0.12, -Math.cos(knee)), plant);
      const spot = v.copy(to);
      to.sub(root).applyQuaternion(hipInv);
      pole.applyQuaternion(hipInv);
      const bone = bones['foot' + n];
      const x = spot.x;
      const z = spot.z;
      reach(bones['leg' + n], bones['shin' + n], dims.leg[0], dims.leg[1], to, pole);
      // Soles: level with what they stand on, or loose at the end of the leg
      q.copy(hipQ).multiply(bones['leg' + n].quaternion).multiply(bones['shin' + n].quaternion).invert();
      headQ.setFromEuler(euler.set(sum[at + 7], s * -sum[at + 8], s * sum[at + 9], 'YXZ')).premultiply(q);
      q.multiply(q2.setFromEuler(euler.set(foot.tip, yawed, 0, 'YXZ')));
      bone.quaternion.setFromEuler(euler.set(sum[at + 7], 0, 0)).slerp(headQ, clamp(g, 0, 1)).slerp(q, plant);
      if (plant < 0.5) {
        // Remembers where the foot is, so it carries on from there once it is down
        foot.down = false;
        foot.p.set(f.pos.x + x * cos + z * sin, f.pos.y, f.pos.z - x * sin + z * cos);
        foot.from.copy(foot.p);
        foot.k = Math.min(foot.k, 0.5);
        foot.k0 = 0;
        foot.yaw = foot.fromYaw = yaw;
      }
    }

    // ---- the torch, exactly where its light comes from
    if (bones.torch) {
      const d = wrap(f.yaw - yaw);
      v.set(TORCH_AT[0] * Math.cos(d) + TORCH_AT[2] * Math.sin(d), TORCH_AT[1], TORCH_AT[2] * Math.cos(d) - TORCH_AT[0] * Math.sin(d));
      v.sub(chestP).applyQuaternion(chestInv);
      const k = doing.down ? 0 : 1;
      r.aux.torch = (r.aux.torch ?? k) + (k - (r.aux.torch ?? k)) * ease(8);
      bones.torch.position.copy(rest.torch).lerp(v, smooth(r.aux.torch));
      turned(q, -f.pitch, d, 0).premultiply(chestInv);
      bones.torch.quaternion.setFromEuler(euler.set(-0.7, 0.3, 0.2)).slerp(q, smooth(r.aux.torch));
    }

    // ---- the whole body: turned, and over its own head in a roll
    avatar.rotation.set(0, yaw, 0);
    avatar.position.set(0, 0, 0);
    if (this.roll >= 0) {
      const a = -smooth(clamp(this.roll / ROLL, 0, 1)) * Math.PI * 2;
      const mid = 0.36;
      q.setFromAxisAngle(v.set(1, 0, 0), a);
      avatar.quaternion.multiply(q);
      v.set(0, mid, 0).applyQuaternion(avatar.quaternion);
      avatar.position.set(-v.x, mid - v.y, -v.z);
    }
  }

  /** Moves the planted feet. False while no pose wants any. */
  private stepping(f: Fighter, name: Name, first: boolean, landed: boolean, side: number, ahead: number, scale: number, dt: number) {
    const { rig: r, walk, now, guard } = this;
    const wants = name === 'upright' || name === 'balance' || name === 'march' || name === 'grabbed' || (name === 'prowl' && now.moving > 0.02);
    Object.assign(walk, { yaw: this.yaw, side, ahead, speed: now.speed, moving: now.moving, run: now.run, scale, turn: 0 });
    walk.pos.copy(f.pos);
    walk.stance = name === 'balance' ? 0.012 : name === 'prowl' ? 0.12 : r.style.stance * mix(1, guard ? 0.75 : 0.5, now.run);
    // Low, the feet come up less and go further
    r.style.lift = guard ? 0.17 : name === 'prowl' ? 0.13 : mix(0.13, 0.24, now.run);
    r.style.stride = guard ? 0.86 : name === 'prowl' ? 0.86 : mix(0.86, 1.02, now.run);
    if (first || landed) standUp(r, walk, landed ? 0.05 : 0);
    if (!wants) return false;
    const hit = stepFeet(r, walk, first ? 0 : dt);
    if (hit && guard && now.moving > 0.4) {
      // Every step stops dead, and the rest of the machine a moment later
      this.dip[1] -= 0.3 + now.run * 0.28;
      this.nod[1] += 0.55 + now.run * 0.4;
    } else if (hit && now.moving > 0.4 && name === 'upright') this.dip[1] -= 0.12 * now.run;
    return true;
  }

  /** Where the ankle of a planted foot is, as the body sees it. */
  private sole(f: Fighter, foot: Rig['feet'][0], i: number, sin: number, cos: number, scale: number) {
    const x = foot.p.x - f.pos.x;
    const z = foot.p.z - f.pos.z;
    const long = this.guard ? 0.22 : 0.17;
    step[i].set(x * cos - z * sin, foot.p.y - f.pos.y + this.rig.dims.leg[2] + Math.max(0, Math.sin(-foot.tip)) * long * scale + Math.max(0, Math.sin(foot.tip)) * 0.06 * scale, x * sin + z * cos);
  }

  /** The hips go down until both planted feet reach the ground. */
  private sink(leg: number, plant: number) {
    const { rig: r } = this;
    let top = Infinity;
    r.feet.forEach((foot, i) => {
      if (!foot.down) return;
      root.set((i ? -1 : 1) * r.dims.hip[0], 0, r.dims.hip[2]).applyQuaternion(hipQ);
      const out = Math.hypot(step[i].x - hipP.x - root.x, step[i].z - hipP.z - root.z);
      top = Math.min(top, step[i].y - root.y + Math.sqrt(Math.max(0.09 * leg * leg, (leg * 0.995) ** 2 - out * out)));
    });
    const over = clamp(hipP.y - top, 0, 0.3 * leg) * plant;
    const was = r.aux.sink ?? 0;
    r.aux.sink = was + (over - was) * (over > was ? 0.6 : 0.25);
    hipP.y -= r.aux.sink;
  }
}
