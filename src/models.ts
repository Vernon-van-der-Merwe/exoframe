import * as THREE from 'three';
import { SUITS, type SuitId } from './suits';
import { assemble, ball, barrel, block, Body, hoop, plate, skin, tube, type Baked, type Dims, type Rig, type V3 } from './rig';

// ---- characters. Everything is placed as they stand at rest, facing -Z with their feet at the origin.
// Suits are drawn over the marine's own body, so there is always a person inside.

const DARK = 0x1b1f27;
const STEEL = 0x5c6675;
const WHITE = 0xdfe6ee;

const SELF: Dims = { hip: [0.11, 0.93, 0], leg: [0.42, 0.42, 0.09], chest: 1.05, neck: 1.52, shoulder: [0.21, 1.43, 0], arm: [0.28, 0.27], hands: [[0.15, 1.24, -0.17], [0.07, 1.27, -0.42]] };

/** Mirrors an outline for the left side. */
const flip = (s: number, pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [x * s, y]);

/** The marine: also who is seen inside every suit, before it closes and where plates have come off. */
function person(b: Body, tint: number, suited: boolean) {
  const cloth = 0x47515e;
  const plateCol = 0x2f3742;
  const strap = 0x1f242c;
  const hx = b.wear.hip[0];
  const sx = b.wear.shoulder[0];
  // Bulky gear sits on joints of its own, so a suit can close over it
  b.joint('cap', 'head', [0, 1.68, 0]);
  b.joint('kit', 'chest', [0, 1.3, 0]);
  b.joint('padR', 'armR', [sx, 1.42, 0]);
  b.joint('padL', 'armL', [-sx, 1.42, 0]);
  b.joint('carbine', 'aim', [0.13, 1.3, -0.25]);
  // Legs: trousers, knee pads, boots
  b.pair('leg*', () => tube(0.072, 0.098, 0.44, 8), cloth, [hx, 0.72, 0]);
  b.pair('leg*', () => block(0.045, 0.17, 0.12), strap, [hx + 0.085, 0.74, 0.01]);
  b.pair('shin*', () => tube(0.055, 0.075, 0.36, 8), cloth, [hx, 0.32, 0.01]);
  b.pair('shin*', () => block(0.12, 0.14, 0.07, { top: [0.8, 0.7] }), plateCol, [hx, 0.5, -0.055]);
  b.pair('shin*', () => tube(0.07, 0.074, 0.17, 8), strap, [hx, 0.17, 0.01]);
  b.pair('foot*', () => block(0.11, 0.1, 0.28, { top: [0.85, 0.72], shift: [0, 0.03] }), strap, [hx, 0.052, -0.05]);
  // Hips and belt
  b.add('hips', block(0.3, 0.2, 0.21), cloth, [0, 0.96, 0]);
  b.add('hips', block(0.33, 0.06, 0.24), strap, [0, 1.05, 0]);
  // Torso: jacket under a plate carrier
  b.add('chest', block(0.31, 0.4, 0.2, { top: [1.18, 1.1] }), cloth, [0, 1.27, 0]);
  b.add('chest', block(0.13, 0.08, 0.13), strap, [0, 1.49, 0]);
  b.add('kit', block(0.33, 0.32, 0.1, { top: [0.86, 0.8], bevel: 0.035 }), plateCol, [0, 1.3, -0.13]);
  b.add('kit', block(0.09, 0.05, 0.03, { bevel: 0.01 }), tint, [0.09, 1.38, -0.175]);
  for (const x of [-0.1, 0, 0.1]) b.add('kit', block(0.085, 0.11, 0.05), strap, [x, 1.16, -0.18]);
  // Jump kit: two small jets low on the back, for the second jump and for slides
  b.add('kit', block(0.31, 0.32, 0.08, { bevel: 0.03 }), plateCol, [0, 1.31, 0.13]);
  b.add('kit', block(0.2, 0.22, 0.1, { top: [0.8, 0.8] }), strap, [0, 1.27, 0.2]);
  b.pair('kit', () => tube(0.05, 0.04, 0.17, 8), STEEL, [0.12, 1.13, 0.2], [-0.35, 0, 0]);
  b.pair('kit', () => block(0.05, 0.02, 0.02, { bevel: 0.005 }), 0xffc46b, [0.05, 1.36, 0.255], [0, 0, 0], true);
  // Arms
  b.pair('arm*', () => tube(0.048, 0.062, 0.3, 8), cloth, [sx, 1.29, 0]);
  b.pair('pad*', () => block(0.13, 0.15, 0.17, { top: [0.65, 0.75], shift: [-0.012, 0], bevel: 0.035 }), tint, [sx + 0.02, 1.41, 0], [0, 0, 0.12]);
  b.pair('fore*', () => tube(0.036, 0.046, 0.25, 8), cloth, [sx, 1.02, 0]);
  b.pair('fore*', () => block(0.08, 0.13, 0.085), plateCol, [sx, 1.0, 0]);
  b.pair('hand*', () => block(0.06, 0.1, 0.075), strap, [sx, 0.85, 0]);
  // Head: face, helmet with goggles, a stripe in the player's colour
  b.add('head', block(0.18, 0.2, 0.2, { top: [0.95, 0.95], bevel: 0.05 }), 0xb98a68, [0, 1.62, -0.005]);
  b.add('head', block(0.19, 0.06, 0.05, { bevel: 0.02 }), DARK, [0, 1.635, -0.1]);
  b.add('head', block(0.15, 0.026, 0.012, { bevel: 0.005 }), 0xffc46b, [0, 1.638, -0.128], [0, 0, 0], true);
  b.add('head', block(0.17, 0.08, 0.05, { top: [1, 1.1], bevel: 0.02 }), strap, [0, 1.565, -0.09]);
  b.add('cap', ball(0.155, 2).scale(1, 0.85, 1.12), plateCol, [0, 1.7, 0.01]);
  b.add('cap', block(0.25, 0.035, 0.12, { bevel: 0.015 }), plateCol, [0, 1.685, -0.15], [-0.12, 0, 0]);
  b.pair('cap', () => tube(0.045, 0.045, 0.05, 8), strap, [0.135, 1.62, 0.02], [0, 0, Math.PI / 2]);
  b.add('cap', block(0.05, 0.03, 0.3, { bevel: 0.012 }), tint, [0, 1.835, 0.02]);
  // Carbine
  b.add('carbine', block(0.055, 0.1, 0.36), 0x2f343c, [0.13, 1.32, -0.3]);
  b.add('carbine', block(0.05, 0.11, 0.2, { top: [1, 0.8] }), DARK, [0.13, 1.29, -0.02]);
  b.add('carbine', barrel(0.016, 0.02, 0.36, 6), STEEL, [0.13, 1.335, -0.64]);
  b.add('carbine', barrel(0.028, 0.028, 0.1, 6), DARK, [0.13, 1.335, -0.8]);
  b.add('carbine', block(0.04, 0.17, 0.075), DARK, [0.13, 1.2, -0.29], [0.2, 0, 0]);
  b.add('carbine', block(0.035, 0.05, 0.13), DARK, [0.13, 1.4, -0.27]);
  if (suited) b.covers.push(['cap', 'helm'], ['kit', 'chestplate'], ['padR', 'shoulderR'], ['padL', 'shoulderL'], ['carbine', 'gun']);
  else b.jet('back', 'kit', [0.12, 1.05, 0.23], 0.5, 0xffa040, -0.5), b.jet('back', 'kit', [-0.12, 1.05, 0.23], 0.5, 0xffa040, -0.5);
}

function marine(tint: number): Body {
  const b = new Body(SELF, { stride: 0.95, lift: 0.2, stance: 0.12, crouch: 0.04, prowl: 0.03, hunch: 0.12, bob: 0.028, rock: 0.018, thud: 0.012, lean: 1, swagger: 0.16, heft: 0.07, drift: 0, prone: 0.3 });
  person(b, tint, false);
  return b;
}

/** Slim jet flyer: pointed boots, a keeled chest, and wings of three blades that fan open in the air. */
function kestrel(tint: number): Body {
  const c = SUITS.kestrel.color;
  const deep = 0x1769a8;
  const seam = 0x9beaff;
  const fire = 0x2a9dff;
  const b = new Body(
    { ...SELF, hands: [[0.18, 1.2, -0.14], [0.07, 1.25, -0.4]] },
    { stride: 1.05, lift: 0.2, stance: 0.11, crouch: 0.03, prowl: 0, hunch: 0.05, bob: 0.02, rock: 0.012, thud: 0.004, lean: 1.1, swagger: 0.1, heft: 0.09, drift: 0.004, prone: 1.05 },
    1.02, 0.06,
  );
  person(b, tint, true);
  b.piece('boot*', 'foot*', [0.11, 0.09, 0], 0.1, 0, [0.6, -0.05, 1]);
  b.pair('boot*', () => block(0.13, 0.13, 0.34, { top: [0.75, 0.5], shift: [0, 0.06] }), deep, [0.11, 0.007, -0.05]);
  b.pair('boot*', () => block(0.14, 0.1, 0.15, { top: [0.95, 0.9] }), c, [0.11, 0.08, 0.035]);
  b.pair('boot*', () => block(0.095, 0.05, 0.12, { top: [0.7, 0.4], shift: [0, 0.04], bevel: 0.015 }), WHITE, [0.11, 0.015, -0.21]);
  b.jet('foot', 'boot*', [0.11, -0.03, 0.07], 0.75, fire, -0.12);
  b.piece('greave*', 'shin*', [0.11, 0.3, 0], 0.18, 0.72);
  b.pair('greave*', () => block(0.14, 0.34, 0.16, { top: [1.2, 1.15], shift: [0, -0.01], bevel: 0.035 }), c, [0.11, 0.27, 0]);
  b.pair('greave*', () => block(0.125, 0.17, 0.08, { top: [0.65, 0.5], shift: [0, 0.03] }), WHITE, [0.11, 0.49, -0.085]);
  b.pair('greave*', () => block(0.02, 0.22, 0.03, { bevel: 0.005 }), seam, [0.186, 0.28, -0.03], [0, 0, 0], true);
  b.joint('calfR', 'greaveR', [0.11, 0.42, 0.085], { loose: true });
  b.joint('calfL', 'greaveL', [-0.11, 0.42, 0.085], { loose: true });
  b.pair('calf*', () => block(0.1, 0.26, 0.035, { top: [1.2, 1], bevel: 0.012 }), deep, [0.11, 0.3, 0.095]);
  b.piece('cuisse*', 'leg*', [0.11, 0.72, 0], 0.27, 0.45);
  b.pair('cuisse*', () => block(0.155, 0.32, 0.175, { top: [1.12, 1.08], shift: [0.012, 0], bevel: 0.04 }), c, [0.123, 0.75, -0.015]);
  b.pair('cuisse*', () => block(0.03, 0.24, 0.1, { top: [1, 0.6], bevel: 0.01 }), WHITE, [0.205, 0.76, -0.01]);
  b.piece('belt', 'hips', [0, 0.97, 0], 0.32, 0, [0, 0.1, 1]);
  b.add('belt', block(0.33, 0.1, 0.255), DARK, [0, 1.01, 0]);
  b.pair('belt', () => block(0.07, 0.2, 0.22, { top: [0.9, 0.85], bevel: 0.025 }), WHITE, [0.19, 0.96, 0.01], [0, 0, 0.14]);
  b.add('belt', block(0.13, 0.15, 0.05, { top: [1.4, 1] }), deep, [0, 0.95, -0.125]);
  b.piece('chestplate', 'chest', [0, 1.3, -0.1], 0.39, 0.1, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.24, 0.17, 0.19, { top: [1.2, 1] }), DARK, [0, 1.12, -0.03]);
  b.add('chestplate', block(0.35, 0.3, 0.17, { top: [1.24, 0.85], shift: [0, 0.02], bevel: 0.05 }), c, [0, 1.33, -0.09]);
  b.add('chestplate', block(0.13, 0.33, 0.08, { top: [1.8, 0.6], shift: [0, 0.04], bevel: 0.03 }), WHITE, [0, 1.3, -0.19]);
  b.pair('chestplate', () => block(0.12, 0.022, 0.02, { bevel: 0.005 }), seam, [0.14, 1.39, -0.17], [0, 0, 0.35], true);
  b.piece('spine', 'chest', [0, 1.3, 0.12], 0.43, 0.24, [0, 0.4, 1]);
  b.add('spine', block(0.33, 0.36, 0.13, { top: [1.2, 0.9], bevel: 0.04 }), c, [0, 1.31, 0.09]);
  b.add('spine', block(0.2, 0.1, 0.18, { top: [0.9, 0.8] }), DARK, [0, 1.5, 0.03]);
  b.piece('shoulder*', 'arm*', [0.22, 1.43, 0], 0.47, 0.87, [1, 0.5, 0.2]);
  b.pair('shoulder*', () => block(0.17, 0.17, 0.22, { top: [0.55, 0.75], shift: [-0.02, 0.03], bevel: 0.045 }), tint, [0.255, 1.46, 0], [0, 0, 0.2]);
  b.pair('shoulder*', () => block(0.12, 0.13, 0.17, { top: [1.05, 1.05], bevel: 0.03 }), c, [0.25, 1.32, 0], [0, 0, 0.08]);
  b.piece('gauntlet*', 'fore*', [0.21, 1.02, 0], 0.51, 0.57, [0.8, 0, -0.8]);
  b.pair('gauntlet*', () => block(0.115, 0.25, 0.13, { top: [1.15, 1.15], bevel: 0.03 }), c, [0.215, 1.01, 0]);
  b.pair('gauntlet*', () => block(0.022, 0.24, 0.14, { top: [1, 0.5], shift: [0, 0.05], bevel: 0.008 }), WHITE, [0.285, 1.03, 0.03]);
  b.pair('hand*', () => tube(0.032, 0.032, 0.012, 10), seam, [0.21, 0.795, 0], [0, 0, 0], true);
  b.jet('hand', 'gauntlet*', [0.21, 0.8, 0], 0.42, fire);
  b.piece('unit', 'chest', [0, 1.38, 0.2], 0.62, 0, [0, 0.7, 1]);
  b.add('unit', block(0.23, 0.36, 0.12, { top: [0.8, 0.8], bevel: 0.035 }), deep, [0, 1.36, 0.2]);
  b.pair('unit', () => tube(0.055, 0.07, 0.28, 9), DARK, [0.1, 1.29, 0.27], [-0.3, 0, 0]);
  b.pair('unit', () => tube(0.075, 0.06, 0.06, 9), STEEL, [0.1, 1.15, 0.31], [-0.3, 0, 0]);
  b.add('unit', block(0.03, 0.24, 0.02, { bevel: 0.005 }), seam, [0, 1.38, 0.265], [0.03, 0, 0], true);
  b.jet('back', 'unit', [0.1, 1.12, 0.32], 1, fire, -0.5);
  b.jet('back', 'unit', [-0.1, 1.12, 0.32], 1, fire, -0.5);
  // Wings: three blades a side, each on its own joint
  b.piece('wing*', 'unit', [0.1, 1.46, 0.22], 0.62, 0.66, [1, 0.8, 0.6]);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('blade' + n, 'wing' + n, [s * 0.12, 1.44, 0.235], { loose: true });
    b.joint('quill' + n, 'wing' + n, [s * 0.12, 1.42, 0.25], { loose: true });
    const at: V3 = [s * 0.1, 1.46, 0.22];
    b.add('wing' + n, plate(flip(s, [[0, -0.07], [0.08, 0.09], [0.42, 0.2], [0.86, 0.36], [0.62, 0.09], [0.3, -0.07]]), 0.045), c, at);
    b.add('wing' + n, plate(flip(s, [[0.56, 0.12], [0.89, 0.38], [0.71, 0.13]]), 0.065), tint, at);
    b.add('wing' + n, ball(0.065, 1), STEEL, at);
    b.add('blade' + n, plate(flip(s, [[0.02, -0.04], [0.3, 0.04], [0.74, 0.12], [0.5, -0.08], [0.2, -0.12]]), 0.032), WHITE, [s * 0.12, 1.42, 0.235]);
    b.add('quill' + n, plate(flip(s, [[0.02, -0.06], [0.25, -0.03], [0.58, -0.02], [0.38, -0.16], [0.14, -0.17]]), 0.028), deep, [s * 0.12, 1.4, 0.25]);
  }
  b.piece('gun', 'aim', [0.17, 1.28, -0.3], 0.57, 0, [0.7, -0.2, -1]);
  b.add('gun', block(0.065, 0.12, 0.38, { bevel: 0.022 }), DARK, [0.17, 1.28, -0.26]);
  b.add('gun', block(0.08, 0.05, 0.46, { bevel: 0.018 }), WHITE, [0.17, 1.345, -0.32]);
  b.add('gun', block(0.026, 0.026, 0.56, { bevel: 0.008 }), 0x7fe3ff, [0.17, 1.3, -0.56], [0, 0, 0], true);
  for (const x of [0.144, 0.196]) b.add('gun', block(0.018, 0.06, 0.46, { bevel: 0.007 }), STEEL, [x, 1.3, -0.62]);
  b.add('gun', block(0.12, 0.045, 0.055), DARK, [0.11, 1.25, -0.4]);
  b.piece('helm', 'head', [0, 1.7, 0.02], 0.69, 0, [0, 1, 0.5]);
  b.add('helm', block(0.255, 0.27, 0.28, { top: [0.76, 0.8], bevel: 0.055 }), c, [0, 1.715, 0.03]);
  b.pair('helm', () => block(0.04, 0.13, 0.17, { top: [0.6, 0.8], bevel: 0.012 }), WHITE, [0.125, 1.67, 0.03], [0, 0, 0.1]);
  b.add('helm', block(0.036, 0.09, 0.32, { top: [0.6, 0.6], shift: [0, 0.12], bevel: 0.012 }), tint, [0, 1.86, 0.08], [-0.25, 0, 0]);
  b.piece('mask', 'head', [0, 1.64, -0.12], 0.77, 0.17, [0, 0.4, -1]);
  b.add('mask', block(0.17, 0.12, 0.09, { top: [1.25, 1.2], shift: [0, 0.01], bevel: 0.025 }), DARK, [0, 1.58, -0.105]);
  b.add('mask', block(0.225, 0.05, 0.06, { bevel: 0.018 }), 0xa9f1ff, [0, 1.668, -0.125], [0, 0, 0], true);
  b.add('mask', block(0.2, 0.075, 0.16, { top: [0.6, 0.7], shift: [0, 0.05], bevel: 0.02 }), WHITE, [0, 1.735, -0.115], [-0.25, 0, 0]);
  b.extra = (r, dt) => {
    const e = 1 - Math.exp(-9 * dt);
    const w = r.w;
    const burst = Math.max(w.over ?? 0, w.salvo ?? 0);
    const want = Math.max(w.fly, r.air * 0.7, w.brake ?? 0, burst);
    const open = (r.aux.open = (r.aux.open ?? 0) + (want - (r.aux.open ?? 0)) * e);
    const fold = (r.aux.fold = (r.aux.fold ?? 0) + ((w.cruise ?? 0) * 0.55 + (w.dive ?? 0) * 0.8 - (r.aux.fold ?? 0)) * e);
    const bank = THREE.MathUtils.clamp(r.vel.x * 0.02, -0.25, 0.25) * r.air;
    for (const s of [1, -1]) {
      const n = s > 0 ? 'R' : 'L';
      const shake = Math.sin(r.at * 31 + s) * 0.02 * w.fly;
      const up = open * 0.2 - fold * 0.75 + (w.brake ?? 0) * 0.35 + (w.salvo ?? 0) * 0.3 + shake - s * bank;
      r.bones['wing' + n].rotation.set(0, s * (-1.15 + open * 1.05 - fold * 0.35), s * (-0.45 + up), 'YXZ');
      r.bones['blade' + n].rotation.z = s * (0.42 - open * 0.62 + fold * 0.2);
      r.bones['quill' + n].rotation.z = s * (0.8 - open * 1.25 + fold * 0.4);
      r.bones['calf' + n].rotation.x = -0.5 * Math.max(w.fly * (1 - fold), w.brake ?? 0) - 0.12 * r.air;
    }
  };
  return b;
}

/** The heaviest suit: thick plates in two layers, a cannon on the right arm, a siege tube over the left shoulder. */
function bastion(tint: number): Body {
  const c = SUITS.bastion.color;
  const deep = 0xa84f1c;
  const seam = 0xffb060;
  const fire = 0xff6a14;
  const b = new Body(
    { ...SELF, hip: [0.155, 0.93, 0], shoulder: [0.27, 1.43, 0], hands: [[0.4, 1.16, -0.2], [-0.2, 1.12, -0.4]] },
    { stride: 0.95, lift: 0.15, stance: 0.22, crouch: 0.06, prowl: 0.02, hunch: 0.12, bob: 0.03, rock: 0.055, thud: 0.05, lean: 0.75, swagger: 0.2, heft: 0.12, drift: 0, prone: 0.6 },
    1.07, 0.13,
  );
  person(b, tint, true);
  b.piece('boot*', 'foot*', [0.155, 0.09, 0], 0.1, 0, [0.6, -0.05, 1]);
  b.pair('boot*', () => block(0.27, 0.2, 0.42, { top: [0.75, 0.62], shift: [0, 0.05], bevel: 0.04 }), deep, [0.165, -0.02, -0.04]);
  for (const x of [0.105, 0.225]) b.pair('boot*', () => block(0.1, 0.08, 0.13, { top: [0.85, 0.6], shift: [0, 0.03], bevel: 0.02 }), STEEL, [x, -0.08, -0.235]);
  b.jet('foot', 'boot*', [0.165, -0.1, 0.05], 1.05, fire, -0.1);
  b.piece('greave*', 'shin*', [0.155, 0.3, 0], 0.18, 0.7);
  b.pair('greave*', () => block(0.23, 0.36, 0.27, { top: [0.92, 0.9], bevel: 0.05 }), c, [0.165, 0.27, 0]);
  b.pair('greave*', () => block(0.19, 0.2, 0.11, { top: [0.8, 0.55], shift: [0, 0.03], bevel: 0.03 }), STEEL, [0.16, 0.48, -0.12]);
  b.pair('greave*', () => block(0.14, 0.16, 0.03), DARK, [0.165, 0.27, -0.13], [0.03, 0, 0]);
  b.pair('greave*', () => block(0.12, 0.022, 0.02, { bevel: 0.005 }), seam, [0.165, 0.31, -0.146], [0, 0, 0], true);
  // Heel spurs swing out to brace it
  b.joint('spurR', 'greaveR', [0.165, 0.34, 0.13], { loose: true });
  b.joint('spurL', 'greaveL', [-0.165, 0.34, 0.13], { loose: true });
  b.pair('spur*', () => block(0.15, 0.32, 0.06, { top: [0.8, 1], bevel: 0.02 }), deep, [0.165, 0.2, 0.155]);
  b.piece('cuisse*', 'leg*', [0.155, 0.72, 0], 0.27, 0.43);
  b.pair('cuisse*', () => block(0.22, 0.32, 0.25, { top: [1.05, 1], bevel: 0.05 }), c, [0.175, 0.74, -0.01]);
  b.pair('cuisse*', () => block(0.05, 0.2, 0.16, { bevel: 0.015 }), deep, [0.295, 0.74, 0]);
  b.piece('belt', 'hips', [0, 0.97, 0], 0.32, 0, [0, 0.1, 1]);
  b.add('belt', block(0.42, 0.15, 0.31, { bevel: 0.04 }), DARK, [0, 1.0, 0]);
  b.add('belt', block(0.17, 0.26, 0.07, { top: [1.35, 1] }), c, [0, 0.93, -0.17]);
  b.joint('skirtR', 'belt', [0.22, 1.04, 0], { loose: true });
  b.joint('skirtL', 'belt', [-0.22, 1.04, 0], { loose: true });
  b.pair('skirt*', () => block(0.07, 0.27, 0.3, { top: [1, 0.8], bevel: 0.025 }), deep, [0.28, 0.93, 0], [0, 0, 0.18]);
  b.piece('chestplate', 'chest', [0, 1.3, -0.12], 0.39, 0.1, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.4, 0.19, 0.28, { top: [1.15, 1.1] }), DARK, [0, 1.13, -0.04]);
  b.add('chestplate', block(0.56, 0.36, 0.26, { top: [1.18, 0.85], shift: [0, 0.03], bevel: 0.07 }), c, [0, 1.34, -0.12]);
  b.add('chestplate', block(0.4, 0.24, 0.1, { top: [1.25, 0.6], shift: [0, 0.04], bevel: 0.035 }), deep, [0, 1.35, -0.25]);
  for (const y of [1.29, 1.35, 1.41]) b.add('chestplate', block(0.2, 0.022, 0.025, { bevel: 0.006 }), seam, [0, y, -0.302 + (y - 1.29) * 0.2], [0, 0, 0], true);
  b.pair('chestplate', () => block(0.07, 0.17, 0.26, { top: [0.7, 0.8], bevel: 0.025 }), c, [0.17, 1.6, -0.03], [0, 0, -0.14]);
  b.piece('spine', 'chest', [0, 1.3, 0.15], 0.43, 0.24, [0, 0.4, 1]);
  b.add('spine', block(0.54, 0.42, 0.24, { top: [1.15, 0.9], bevel: 0.06 }), DARK, [0, 1.33, 0.14]);
  b.piece('shoulder*', 'chest', [0.32, 1.45, 0], 0.47, 0.87, [1, 0.5, 0.2]);
  b.pair('shoulder*', () => block(0.31, 0.27, 0.44, { top: [0.68, 0.78], shift: [-0.05, 0], bevel: 0.06 }), c, [0.43, 1.52, 0], [0, 0, -0.16]);
  b.pair('shoulder*', () => block(0.33, 0.075, 0.46, { bevel: 0.025 }), tint, [0.45, 1.4, 0], [0, 0, -0.16]);
  b.pair('shoulder*', () => block(0.24, 0.1, 0.36, { bevel: 0.03 }), deep, [0.44, 1.32, 0], [0, 0, -0.16]);
  b.piece('gauntlet*', 'fore*', [0.27, 1.02, 0], 0.51, 0.55, [0.8, 0, -0.8]);
  b.pair('gauntlet*', () => block(0.2, 0.28, 0.21, { top: [0.9, 0.9], bevel: 0.04 }), c, [0.27, 1.01, 0]);
  b.pair('gauntlet*', () => block(0.17, 0.12, 0.17, { bevel: 0.03 }), STEEL, [0.27, 0.86, 0]);
  b.pair('gauntlet*', () => block(0.03, 0.14, 0.02, { bevel: 0.005 }), seam, [0.27, 1.02, -0.108], [0, 0, 0], true);
  b.jet('hand', 'gauntlet*', [0.27, 0.8, 0], 0.62, fire);
  b.piece('unit', 'chest', [0, 1.4, 0.3], 0.62, 0, [0, 0.7, 1]);
  b.add('unit', block(0.46, 0.44, 0.18, { top: [0.9, 0.8], bevel: 0.05 }), deep, [0, 1.38, 0.3]);
  b.pair('unit', () => tube(0.06, 0.072, 0.26, 8), STEEL, [0.16, 1.63, 0.32], [0.25, 0, 0]);
  b.pair('unit', () => tube(0.1, 0.08, 0.12, 9), DARK, [0.15, 1.13, 0.34], [-0.2, 0, 0]);
  b.add('unit', block(0.24, 0.04, 0.025, { bevel: 0.008 }), 0xffa040, [0, 1.46, 0.393], [0, 0, 0], true);
  b.add('unit', block(0.24, 0.04, 0.025, { bevel: 0.008 }), 0xffa040, [0, 1.36, 0.4], [0, 0, 0], true);
  b.jet('back', 'unit', [0.15, 1.08, 0.36], 1.3, fire, -0.3);
  b.jet('back', 'unit', [-0.15, 1.08, 0.36], 1.3, fire, -0.3);
  b.piece('siege', 'chest', [-0.4, 1.76, 0.04], 0.65, 0.34, [-1, 0.9, 0.4]);
  b.add('siege', barrel(0.1, 0.1, 0.68, 10), DARK, [-0.4, 1.77, 0.04]);
  b.add('siege', barrel(0.128, 0.115, 0.16, 10), c, [-0.4, 1.77, -0.28]);
  b.add('siege', barrel(0.078, 0.078, 0.02, 10), 0xffa040, [-0.4, 1.77, -0.365], [0, 0, 0], true);
  b.add('siege', block(0.13, 0.12, 0.24), STEEL, [-0.4, 1.68, 0.06]);
  // Three barrels around the right forearm
  b.piece('gun', 'aim', [0.4, 1.18, -0.3], 0.57, 0, [0.8, -0.2, -1]);
  b.add('gun', block(0.25, 0.25, 0.38, { bevel: 0.05 }), c, [0.4, 1.19, -0.27]);
  b.add('gun', barrel(0.12, 0.13, 0.12, 10), DARK, [0.4, 1.19, -0.5]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.52;
    b.add('gun', barrel(0.034, 0.034, 0.34, 7), STEEL, [0.4 + Math.cos(a) * 0.064, 1.19 + Math.sin(a) * 0.064, -0.69]);
  }
  b.add('gun', barrel(0.112, 0.112, 0.045, 10), DARK, [0.4, 1.19, -0.77]);
  b.add('gun', block(0.1, 0.2, 0.22, { bevel: 0.03 }), DARK, [0.56, 1.18, -0.21]);
  b.piece('helm', 'head', [0, 1.7, 0.02], 0.7, 0, [0, 1, 0.5]);
  b.add('helm', block(0.3, 0.26, 0.31, { top: [0.76, 0.78], bevel: 0.055 }), c, [0, 1.71, 0.02]);
  b.add('helm', block(0.06, 0.05, 0.27, { bevel: 0.018 }), tint, [0, 1.845, 0.02]);
  b.piece('mask', 'head', [0, 1.62, -0.13], 0.77, 0.17, [0, 0.4, -1]);
  b.add('mask', block(0.27, 0.13, 0.1, { top: [1.05, 1], bevel: 0.03 }), deep, [0, 1.58, -0.12]);
  b.add('mask', block(0.27, 0.07, 0.07, { bevel: 0.02 }), DARK, [0, 1.675, -0.125]);
  b.add('mask', block(0.21, 0.034, 0.03, { bevel: 0.01 }), 0xffd9a0, [0, 1.675, -0.158], [0, 0, 0], true);
  b.extra = (r, dt) => {
    const e = 1 - Math.exp(-14 * dt);
    const brace = Math.max(r.w.fort ?? 0, r.w.siege ?? 0, r.w.slam ?? 0, r.landT < 0.5 ? r.landed * 0.8 : 0, r.air * 0.3);
    r.aux.brace = (r.aux.brace ?? 0) + (brace - (r.aux.brace ?? 0)) * e;
    for (const s of [1, -1]) {
      const n = s > 0 ? 'R' : 'L';
      r.bones['spur' + n].rotation.x = -0.95 * r.aux.brace;
      // Heavy plates lag behind the body
      r.bones['skirt' + n].rotation.set(-r.vel.z * 0.03, 0, s * (0.05 + Math.max(0, r.dip[0]) * -1.2 + 0.25 * r.air));
      r.bones['shoulder' + n].rotation.z = s * (r.dip[0] * 0.9 - (r.w.fort ?? 0) * 0.12);
    }
  };
  return b;
}

/** Lean and hooded, all edges: bladed forearms and four long tails that stream out behind. */
function wraith(tint: number): Body {
  const c = SUITS.wraith.color;
  const shell = 0x5b3a96;
  const ink = 0x1c1626;
  const seam = 0xe3c2ff;
  const fire = 0x9a4dff;
  const b = new Body(
    { ...SELF, hands: [[0.18, 1.16, -0.16], [0.06, 1.18, -0.38]] },
    { stride: 1.12, lift: 0.24, stance: 0.13, crouch: 0.08, prowl: 0.09, hunch: 0.38, bob: 0.014, rock: 0.02, thud: 0, lean: 1.25, swagger: 0.13, heft: 0.08, drift: 0, prone: 0.8 },
    1.01, 0.05,
  );
  person(b, tint, true);
  b.piece('boot*', 'foot*', [0.11, 0.09, 0], 0.1, 0, [0.6, -0.05, 1]);
  b.pair('boot*', () => block(0.105, 0.11, 0.33, { top: [0.8, 0.45], shift: [0, 0.08], bevel: 0.022 }), ink, [0.11, 0.005, -0.07]);
  b.pair('boot*', () => block(0.13, 0.1, 0.13, { top: [0.9, 0.9], bevel: 0.025 }), shell, [0.11, 0.08, 0.03]);
  b.jet('foot', 'boot*', [0.11, -0.02, 0.07], 0.65, fire, -0.15);
  b.piece('greave*', 'shin*', [0.11, 0.3, 0], 0.18, 0.72);
  b.pair('greave*', () => block(0.115, 0.36, 0.14, { top: [1.2, 1.2], shift: [0, -0.01], bevel: 0.03 }), shell, [0.11, 0.29, 0]);
  b.pair('greave*', () => block(0.075, 0.3, 0.06, { top: [0.4, 0.3], shift: [0, -0.02], bevel: 0.014 }), c, [0.11, 0.5, -0.085]);
  b.pair('greave*', () => plate([[0, -0.12], [0.03, 0.1], [0.15, 0.24], [0.08, 0]], 0.022).rotateY(-Math.PI / 2), c, [0.12, 0.36, 0.06]);
  b.pair('greave*', () => block(0.016, 0.26, 0.04, { bevel: 0.004 }), seam, [0.176, 0.3, -0.02], [0, 0, 0], true);
  b.piece('cuisse*', 'leg*', [0.11, 0.72, 0], 0.27, 0.45);
  b.pair('cuisse*', () => block(0.135, 0.33, 0.155, { top: [1.2, 1.15], shift: [0.012, 0], bevel: 0.032 }), shell, [0.122, 0.75, -0.015]);
  b.pair('cuisse*', () => block(0.03, 0.26, 0.09, { top: [1, 0.3], bevel: 0.01 }), c, [0.2, 0.72, 0]);
  b.piece('belt', 'hips', [0, 0.97, 0], 0.32, 0, [0, 0.1, 1]);
  b.add('belt', block(0.32, 0.11, 0.245, { bevel: 0.03 }), ink, [0, 1.01, 0]);
  b.pair('belt', () => block(0.05, 0.2, 0.17, { top: [1, 0.6], bevel: 0.014 }), shell, [0.18, 0.95, 0.02], [0, 0, 0.2]);
  b.piece('chestplate', 'chest', [0, 1.3, -0.1], 0.39, 0.1, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.2, 0.18, 0.17, { top: [1.35, 1.1] }), ink, [0, 1.12, -0.035]);
  b.add('chestplate', block(0.3, 0.29, 0.16, { top: [1.4, 0.8], bevel: 0.04 }), shell, [0, 1.34, -0.085]);
  b.pair('chestplate', () => block(0.028, 0.24, 0.02, { bevel: 0.006 }), seam, [0.075, 1.32, -0.165], [-0.08, 0, -0.38], true);
  b.add('chestplate', block(0.09, 0.15, 0.04, { top: [1.7, 1], bevel: 0.012 }), c, [0, 1.39, -0.16], [-0.08, 0, 0]);
  b.piece('spine', 'chest', [0, 1.3, 0.12], 0.43, 0.24, [0, 0.4, 1]);
  b.add('spine', block(0.29, 0.35, 0.11, { top: [1.35, 0.9], bevel: 0.03 }), shell, [0, 1.32, 0.09]);
  b.piece('shoulder*', 'arm*', [0.22, 1.43, 0], 0.47, 0.87, [1, 0.5, 0.2]);
  b.pair('shoulder*', () => block(0.13, 0.15, 0.22, { top: [0.45, 0.65], shift: [0.03, 0.06], bevel: 0.03 }), tint, [0.245, 1.46, 0], [0, 0, 0.1]);
  b.pair('shoulder*', () => block(0.1, 0.14, 0.15, { bevel: 0.025 }), shell, [0.24, 1.32, 0], [0, 0, 0.06]);
  b.piece('gauntlet*', 'fore*', [0.21, 1.02, 0], 0.51, 0.57, [0.8, 0, -0.8]);
  b.pair('gauntlet*', () => block(0.095, 0.25, 0.115, { top: [1.2, 1.2], bevel: 0.025 }), shell, [0.215, 1.01, 0]);
  b.pair('gauntlet*', () => plate([[0, -0.1], [0.03, 0.12], [0.17, 0.34], [0.09, 0.02]], 0.024).rotateY(-Math.PI / 2), c, [0.225, 1.02, 0.045]);
  b.jet('hand', 'gauntlet*', [0.21, 0.8, 0], 0.4, fire);
  b.piece('unit', 'chest', [0, 1.4, 0.17], 0.62, 0, [0, 0.7, 1]);
  b.add('unit', block(0.2, 0.26, 0.09, { top: [1.2, 0.8], bevel: 0.025 }), ink, [0, 1.38, 0.18]);
  b.pair('unit', () => block(0.018, 0.2, 0.02, { bevel: 0.004 }), seam, [0.06, 1.38, 0.228], [0, 0, 0.15], true);
  b.jet('back', 'unit', [0.08, 1.26, 0.22], 0.85, fire, -0.75);
  b.jet('back', 'unit', [-0.08, 1.26, 0.22], 0.85, fire, -0.75);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('tail' + n, 'unit', [s * 0.13, 1.46, 0.17], { loose: true });
    b.add('tail' + n, plate(flip(s, [[-0.04, 0.07], [0.08, 0.05], [0.17, -0.45], [0.1, -0.98], [0.01, -0.5]]), 0.03), shell, [s * 0.13, 1.46, 0.2]);
    b.add('tail' + n, plate(flip(s, [[0.1, -0.4], [0.17, -0.47], [0.105, -0.96], [0.08, -0.7]]), 0.044), tint, [s * 0.13, 1.46, 0.2]);
    b.add('tail' + n, block(0.018, 0.36, 0.04, { bevel: 0.005 }), seam, [s * 0.165, 1.22, 0.2], [0, 0, s * 0.12], true);
    b.joint('tip' + n, 'unit', [s * 0.05, 1.42, 0.18], { loose: true });
    b.add('tip' + n, plate(flip(s, [[-0.03, 0.05], [0.05, 0.05], [0.08, -0.4], [0.02, -0.78], [-0.02, -0.4]]), 0.026), ink, [s * 0.05, 1.42, 0.23]);
  }
  b.piece('gun', 'aim', [0.17, 1.22, -0.3], 0.57, 0, [0.7, -0.2, -1]);
  b.add('gun', block(0.09, 0.13, 0.32, { bevel: 0.028 }), ink, [0.17, 1.22, -0.23]);
  b.add('gun', block(0.18, 0.08, 0.26, { bevel: 0.022 }), STEEL, [0.17, 1.25, -0.47]);
  b.add('gun', block(0.145, 0.04, 0.02, { bevel: 0.006 }), seam, [0.17, 1.25, -0.605], [0, 0, 0], true);
  b.add('gun', block(0.12, 0.045, 0.065), ink, [0.12, 1.185, -0.38]);
  // Hood: a peaked cowl, then a blade of a mask with two bright eyes
  b.piece('helm', 'head', [0, 1.7, 0.02], 0.7, 0, [0, 1, 0.5]);
  b.add('helm', block(0.26, 0.17, 0.33, { top: [0.35, 0.72], shift: [0, 0.05], bevel: 0.035 }), shell, [0, 1.79, 0.02], [-0.12, 0, 0]);
  b.pair('helm', () => block(0.045, 0.23, 0.27, { top: [0.75, 0.85], bevel: 0.015 }), shell, [0.118, 1.665, 0.03], [0, 0, 0.1]);
  b.add('helm', block(0.032, 0.08, 0.32, { top: [0.6, 0.5], shift: [0, 0.16], bevel: 0.011 }), tint, [0, 1.87, 0.09], [-0.2, 0, 0]);
  b.piece('mask', 'head', [0, 1.62, -0.11], 0.77, 0.17, [0, 0.4, -1]);
  b.add('mask', block(0.12, 0.2, 0.07, { top: [1.6, 1.2], bevel: 0.022 }), ink, [0, 1.62, -0.105]);
  b.pair('mask', () => block(0.058, 0.022, 0.02, { bevel: 0.006 }), seam, [0.045, 1.655, -0.146], [0, 0, 0.32], true);
  b.extra = (r, dt) => {
    const drag = Math.min(1.35, 0.1 + Math.max(0, r.vel.z) * 0.07 + Math.max(0, -r.vel.y) * 0.05 + (r.w.dash ?? 0) * 0.6 + (r.w.brake ?? 0) * 0.5);
    for (const s of [1, -1]) {
      const n = s > 0 ? 'R' : 'L';
      for (const [name, share, late] of [['tail', 1, 9], ['tip', 0.7, 6]] as const) {
        const t = r.bones[name + n];
        const flutter = Math.sin(r.at * 7 + s * 1.3 + late) * 0.05 * (1 + drag);
        t.rotation.x += (-drag * share - flutter + 0.15 + Math.max(0, r.vel.y) * 0.02 - t.rotation.x) * (1 - Math.exp(-late * dt));
        t.rotation.z = s * (0.1 + drag * 0.2 * share) - r.vel.x * 0.02;
      }
    }
  };
  return b;
}

/** Gravity suit: smooth pods over the limbs, plates that float around the waist, and a turning ring held behind by nothing. */
function gyre(tint: number): Body {
  const c = SUITS.gyre.color;
  const deep = 0x55761a;
  const shell = 0x39413a;
  const light = 0xe2ff9a;
  const fire = 0xb8ff4a;
  const b = new Body(
    { ...SELF, hip: [0.12, 0.93, 0], shoulder: [0.23, 1.43, 0], hands: [[0.24, 1.18, -0.18], [-0.24, 1.2, -0.44]] },
    { stride: 1.35, lift: 0.17, stance: 0.14, crouch: 0.05, prowl: 0, hunch: 0.02, bob: 0.03, rock: 0.02, thud: 0, lean: 0.9, swagger: 0.06, heft: 0.13, drift: 0.022, prone: 0.45 },
    1.04, 0.1,
  );
  person(b, tint, true);
  b.piece('boot*', 'foot*', [0.12, 0.09, 0], 0.1, 0, [0.6, -0.05, 1]);
  b.pair('boot*', () => block(0.17, 0.14, 0.32, { top: [0.72, 0.6], shift: [0, 0.03], bevel: 0.05 }), shell, [0.125, -0.02, -0.04]);
  b.pair('boot*', () => block(0.15, 0.04, 0.26, { bevel: 0.015 }), light, [0.125, -0.07, -0.03], [0, 0, 0], true);
  b.jet('foot', 'boot*', [0.125, -0.07, 0], 0.7, fire);
  b.piece('greave*', 'shin*', [0.12, 0.3, 0], 0.18, 0.7);
  b.pair('greave*', () => tube(0.075, 0.11, 0.34, 10), c, [0.125, 0.28, 0]);
  b.pair('greave*', () => ball(0.09, 1).scale(1, 1.1, 0.8), shell, [0.12, 0.49, -0.045]);
  b.pair('greave*', () => hoop(0.118, 0.016, 18).rotateX(Math.PI / 2), light, [0.125, 0.2, 0], [0, 0, 0], true);
  b.piece('cuisse*', 'leg*', [0.12, 0.72, 0], 0.27, 0.43);
  b.pair('cuisse*', () => tube(0.095, 0.128, 0.31, 10), c, [0.13, 0.75, -0.005]);
  b.pair('cuisse*', () => block(0.05, 0.2, 0.13, { top: [1, 0.7], bevel: 0.018 }), deep, [0.235, 0.76, 0]);
  b.piece('belt', 'hips', [0, 0.97, 0], 0.32, 0, [0, 0.1, 1]);
  b.add('belt', tube(0.17, 0.175, 0.12, 12).scale(1, 1, 0.8), shell, [0, 1.0, 0]);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('petal' + n, 'belt', [s * 0.2, 0.98, 0.02], { loose: true });
    b.add('petal' + n, block(0.05, 0.27, 0.24, { top: [1, 0.75], bevel: 0.022 }), c, [s * 0.29, 0.92, 0.02], [0, 0, s * 0.22]);
    b.add('petal' + n, block(0.02, 0.16, 0.03, { bevel: 0.005 }), light, [s * 0.32, 0.92, 0.02], [0, 0, s * 0.22], true);
  }
  b.piece('chestplate', 'chest', [0, 1.3, -0.1], 0.39, 0.1, [0.15, 0.25, -1]);
  b.add('chestplate', tube(0.13, 0.15, 0.17, 12), shell, [0, 1.12, -0.02]);
  b.add('chestplate', block(0.36, 0.33, 0.19, { top: [1.25, 0.8], bevel: 0.075 }), shell, [0, 1.33, -0.08]);
  b.pair('chestplate', () => block(0.17, 0.28, 0.1, { top: [1.25, 0.8], shift: [0.03, 0.02], bevel: 0.035 }), c, [0.115, 1.35, -0.155], [0, -0.22, 0]);
  b.add('chestplate', block(0.03, 0.24, 0.03, { bevel: 0.008 }), tint, [0, 1.35, -0.2], [0, 0, 0], true);
  b.piece('spine', 'chest', [0, 1.3, 0.12], 0.43, 0.24, [0, 0.4, 1]);
  b.add('spine', block(0.36, 0.36, 0.15, { top: [1.2, 0.85], bevel: 0.06 }), shell, [0, 1.32, 0.09]);
  b.add('spine', barrel(0.07, 0.085, 0.1, 10), DARK, [0, 1.36, 0.19]);
  b.piece('shoulder*', 'arm*', [0.24, 1.43, 0], 0.47, 0.87, [1, 0.5, 0.2]);
  b.pair('shoulder*', () => ball(0.125, 2).scale(1, 0.95, 1.05), c, [0.285, 1.43, 0]);
  b.pair('shoulder*', () => hoop(0.128, 0.018, 20).rotateX(Math.PI / 2), tint, [0.285, 1.39, 0]);
  b.piece('gauntlet*', 'fore*', [0.23, 1.02, 0], 0.51, 0.55, [0.8, 0, -0.8]);
  b.pair('gauntlet*', () => tube(0.062, 0.08, 0.26, 10), shell, [0.235, 1.01, 0]);
  b.pair('gauntlet*', () => hoop(0.084, 0.018, 16).rotateX(Math.PI / 2), c, [0.235, 0.92, 0]);
  b.pair('gauntlet*', () => hoop(0.082, 0.01, 16).rotateX(Math.PI / 2), light, [0.235, 1.04, 0], [0, 0, 0], true);
  b.jet('hand', 'gauntlet*', [0.23, 0.8, 0], 0.5, fire);
  b.piece('unit', 'chest', [0, 1.4, 0.32], 0.62, 0, [0, 0.7, 1]);
  b.add('unit', ball(0.075, 1), light, [0, 1.38, 0.3], [0, 0, 0], true);
  b.jet('back', 'unit', [0, 1.3, 0.32], 0.8, fire, -0.4);
  b.joint('ring', 'unit', [0, 1.4, 0.36], { loose: true });
  b.add('ring', hoop(0.5, 0.038, 36), shell, [0, 1.4, 0.36]);
  b.add('ring', hoop(0.455, 0.018, 36), light, [0, 1.4, 0.36], [0, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add('ring', block(0.24, 0.12, 0.13, { top: [0.75, 0.85], bevel: 0.03 }), i ? c : tint, [-Math.sin(a) * 0.51, 1.4 + Math.cos(a) * 0.51, 0.36], [0, 0, a]);
  }
  b.piece('gun', 'aim', [0.24, 1.22, -0.3], 0.57, 0, [0.7, -0.2, -1]);
  b.add('gun', block(0.14, 0.15, 0.36, { bevel: 0.04 }), shell, [0.24, 1.22, -0.25]);
  b.add('gun', block(0.46, 0.08, 0.14, { bevel: 0.028 }), c, [0.24, 1.24, -0.46]);
  b.add('gun', block(0.4, 0.028, 0.028, { bevel: 0.008 }), light, [0.24, 1.24, -0.535], [0, 0, 0], true);
  for (const s of [1, -1]) b.add('gun', block(0.06, 0.1, 0.23, { top: [0.7, 0.7], bevel: 0.018 }), DARK, [0.24 + s * 0.22, 1.24, -0.51]);
  b.piece('helm', 'head', [0, 1.7, 0.02], 0.7, 0, [0, 1, 0.5]);
  b.add('helm', ball(0.172, 2).scale(0.92, 0.98, 1), c, [0, 1.7, 0.025]);
  b.pair('helm', () => tube(0.055, 0.055, 0.05, 10), tint, [0.15, 1.67, 0.03], [0, 0, Math.PI / 2]);
  // A dark face with one round lens, set to the side
  b.piece('mask', 'head', [0, 1.64, -0.13], 0.77, 0.17, [0, 0.4, -1]);
  b.add('mask', ball(0.13, 2).scale(1, 1.05, 0.6), DARK, [0, 1.65, -0.085]);
  b.add('mask', tube(0.04, 0.04, 0.03, 12), light, [0.04, 1.68, -0.158], [Math.PI / 2, 0, 0], true);
  b.pair('mask', () => tube(0.012, 0.012, 0.02, 8), light, [0.03, 1.605, -0.152], [Math.PI / 2, 0, 0], true);
  b.extra = (r, dt) => {
    const w = r.w;
    // Turns lazily, and winds up when it fires or leaves the ground. It leans against the body, like a top
    const ring = r.bones.ring;
    const pull = Math.max(w.field ?? 0, w.lift ?? 0);
    ring.rotation.z += dt * (0.7 + 7 * Math.exp(-r.calm * 2) + 6 * r.air + 14 * pull);
    const e = 1 - Math.exp(-5 * dt);
    const lay = (w.glide ?? 0) * -1.15 + (w.float ?? 0) * -1.3 + pull * -1.2 + THREE.MathUtils.clamp(r.vel.z * 0.03, -0.3, 0.4) + Math.sin(r.at * 0.9) * 0.05;
    const tip = (r.aux.lay = (r.aux.lay ?? 0) + (lay - (r.aux.lay ?? 0)) * e);
    const roll = (r.aux.roll = (r.aux.roll ?? 0) + (r.vel.x * -0.03 - (r.aux.roll ?? 0)) * e);
    const spin = ring.rotation.z;
    ring.rotation.set(tip, roll, spin, 'XYZ');
    ring.position.copy(r.rest.ring);
    ring.position.y += Math.sin(r.at * 1.7) * 0.02 + Math.max(w.glide ?? 0, w.float ?? 0) * 0.12;
    ring.position.z += Math.max(w.glide ?? 0, w.float ?? 0) * -0.1;
    for (const s of [1, -1]) {
      const p = r.bones[s > 0 ? 'petalR' : 'petalL'];
      p.position.copy(r.rest[p.name]);
      p.position.y += Math.sin(r.at * 1.9 + s) * 0.012 + r.air * 0.03;
      p.position.x += s * (0.02 + r.air * 0.05 + pull * 0.08);
      p.rotation.set(-r.vel.z * 0.02, 0, s * (0.05 + r.air * 0.4 + pull * 0.5));
    }
  };
  return b;
}

const MAKE: Record<SuitId, (tint: number) => Body> = { marine, kestrel, bastion, wraith, gyre };
const METAL: Record<SuitId, number> = { marine: 0.05, kestrel: 0.4, bastion: 0.35, wraith: 0.4, gyre: 0.3 };
const shapes = new Map<SuitId, Baked>();
const made = new Map<string, { body: Body; baked: Baked }>();

/** Works out a character's shapes. The first time takes a few milliseconds, so do it before a fight needs it. */
export function prepare(suit: SuitId, tint: number) {
  const key = `${suit} ${tint}`;
  let m = made.get(key);
  if (!m) {
    const body = MAKE[suit](tint).done();
    if (!shapes.has(suit)) shapes.set(suit, body.bake());
    made.set(key, (m = { body, baked: body.paint(shapes.get(suit)!) }));
  }
  return m;
}

/** Builds a character facing -Z with its feet at the origin. `tint` is the player's own colour. */
export function buildAvatar(suit: SuitId, tint: number): THREE.Group {
  const { body, baked } = prepare(suit, tint);
  return assemble(body, baked, METAL[suit]);
}

/** Adds a bright edge around the whole character so it stands out against the dark arena. Walls still hide it. */
export function addOutline(avatar: THREE.Group, tint: number) {
  const rig = avatar.userData.rig as Rig;
  const mat = new THREE.MeshBasicMaterial({ color: tint, side: THREE.BackSide, fog: false, toneMapped: false });
  // Sits a little further back than it looks, so the body covers it everywhere but around the edge.
  // Not at the feet, where the floor would swallow it
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 behind = projectionMatrix * (mvPosition - vec4(0.0, 0.0, mix(0.02, 0.35, smoothstep(0.05, 0.6, transformed.y)), 0.0));
      gl_Position.z = behind.z / behind.w * gl_Position.w;`,
    );
  };
  avatar.add(skin(rig.hull, mat, rig.skeleton));
}

export function setFlames(avatar: THREE.Group, on: boolean, t: number) {
  const flames = avatar.userData.flames as THREE.Mesh[] | undefined;
  if (!flames) return;
  flames.forEach((f, i) => {
    f.visible = on;
    if (!on) return;
    const size = f.userData.size as number;
    f.scale.set(size, size * (0.85 + Math.sin(t * 43 + i * 2.1) * 0.18 + Math.sin(t * 71 + i) * 0.12), size);
  });
}

export function disposeAvatar(avatar: THREE.Object3D) {
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.shared) m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  });
  (avatar.userData.rig as Rig | undefined)?.skeleton.dispose();
}

/** Makes an avatar see-through (used for the local player's own cloak). */
export function setGhost(avatar: THREE.Object3D, on: boolean) {
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    const solid = (mat.userData.solid ??= { opacity: mat.opacity, transparent: mat.transparent }) as { opacity: number; transparent: boolean };
    mat.transparent = on || solid.transparent;
    mat.opacity = on ? 0.25 : solid.opacity;
    mat.needsUpdate = true;
  });
}

/** Translucent bubble shown around a fortified suit. */
export function makeShield(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 20, 14),
    new THREE.MeshBasicMaterial({
      color: 0xffa040,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  m.position.y = 1.1;
  m.visible = false;
  return m;
}

/** Column of heavy ground: a lit rim, a faint wall and rings that sink. Its middle is at the feet. */
export function makeField(radius: number, height: number, color: number): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, opacity: number) => {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    g.add(m);
    return m;
  };
  add(new THREE.RingGeometry(radius - 0.18, radius, 64).rotateX(-Math.PI / 2), 0.9).position.y = 0.05;
  add(new THREE.CircleGeometry(radius, 48).rotateX(-Math.PI / 2), 0.1).position.y = 0.04;
  add(new THREE.CylinderGeometry(radius, radius, height, 48, 1, true).translate(0, height / 2, 0), 0.05);
  g.userData.rings = Array.from({ length: 4 }, () => add(new THREE.TorusGeometry(radius, 0.035, 4, 64).rotateX(Math.PI / 2), 0.6));
  return g;
}
