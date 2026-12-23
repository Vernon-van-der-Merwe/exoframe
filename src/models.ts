import * as THREE from 'three';
import { autocannon, cutter, repeater, scattergun } from './arms';
import { CLOTH, DARK, look, STEEL, WHITE } from './armour';
import { HITBOX, SUITS, type SuitId } from './suits';
import { assemble, ball, barrel, block, Body, chip, hoop, plate, tube, type Baked, type Dims, type Rig, type V3 } from './rig';
import type { Reloading } from './reloads';

// ---- characters. Everything is placed as they stand at rest, facing -Z with their feet at the origin.
// Suits are drawn over the marine's own body, so there is always a person inside.

const SELF: Dims = { hip: [0.11, 0.93, 0], leg: [0.42, 0.42, 0.09], chest: 1.05, neck: 1.52, shoulder: [0.21, 1.43, 0], arm: [0.28, 0.27], hands: [[0.15, 1.24, -0.17], [0.07, 1.27, -0.42]] };

/** Mirrors an outline for the left side. */
const flip = (s: number, pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [x * s, y]);

/** On foot. The same person rides inside every suit. */
function marine(tint: number): Body {
  const b = new Body(SELF, { stride: 0.95, lift: 0.2, stance: 0.12, crouch: 0.04, prowl: 0.03, hunch: 0.12, bob: 0.028, rock: 0.018, thud: 0.012, lean: 1, swagger: 0.16, heft: 0.07, drift: 0, prone: 0.3 });
  const cloth = 0x66758a;
  const plateCol = 0x3d4857;
  const strap = 0x262c36;
  b.joint('handR', 'foreR', [0.21, 0.88, 0]);
  b.joint('handL', 'foreL', [-0.21, 0.88, 0]);
  // Put away while riding in a suit
  b.joint('carbine', 'aim', [0.13, 1.3, -0.2]);
  const soft = <T extends THREE.BufferGeometry>(g: T) => look(g, CLOTH);
  // Legs: trousers, knee pads, boots
  b.pair('leg*', () => soft(tube(0.07, 0.098, 0.44, 10)), cloth, [0.11, 0.72, 0]);
  b.pair('leg*', () => soft(tube(0.081, 0.084, 0.05, 10)), strap, [0.11, 0.69, 0]);
  b.pair('leg*', () => block(0.045, 0.17, 0.12, { bevel: 0.012 }), plateCol, [0.195, 0.75, 0.01]);
  b.pair('leg*', () => block(0.05, 0.05, 0.125, { bevel: 0.01 }), strap, [0.197, 0.81, 0.01]);
  b.pair('leg*', () => block(0.1, 0.19, 0.035, { top: [1.1, 1], bevel: 0.014 }), plateCol, [0.115, 0.76, -0.085], [0.05, 0, 0]);
  b.pair('shin*', () => soft(tube(0.055, 0.075, 0.36, 10)), cloth, [0.11, 0.32, 0.01]);
  b.pair('shin*', () => block(0.12, 0.14, 0.07, { top: [0.8, 0.7], bevel: 0.022 }), plateCol, [0.11, 0.5, -0.055]);
  b.pair('shin*', () => block(0.07, 0.02, 0.02, { bevel: 0.006 }), tint, [0.11, 0.545, -0.088]);
  b.pair('shin*', () => block(0.09, 0.22, 0.03, { top: [1.15, 1], bevel: 0.012 }), plateCol, [0.11, 0.3, -0.062], [0.04, 0, 0]);
  b.pair('shin*', () => tube(0.07, 0.074, 0.17, 10), strap, [0.11, 0.17, 0.01]);
  for (const y of [0.13, 0.19]) b.pair('shin*', () => tube(0.077, 0.077, 0.022, 10), DARK, [0.11, y, 0.01]);
  b.pair('foot*', () => block(0.112, 0.1, 0.27, { top: [0.82, 0.66], shift: [0, 0.03], bevel: 0.026 }), strap, [0.11, 0.057, -0.035]);
  b.pair('foot*', () => block(0.108, 0.026, 0.262, { bevel: 0.008 }), DARK, [0.11, 0.013, -0.035]);
  b.pair('foot*', () => block(0.08, 0.035, 0.07, { top: [0.8, 0.6], bevel: 0.01 }), plateCol, [0.11, 0.075, -0.13], [0.2, 0, 0]);
  b.add('hips', soft(block(0.3, 0.17, 0.2, { top: [0.95, 0.95], bevel: 0.045 })), cloth, [0, 0.96, 0]);
  b.add('hips', block(0.32, 0.055, 0.22, { bevel: 0.02 }), strap, [0, 1.045, 0]);
  b.add('hips', block(0.06, 0.04, 0.02, { bevel: 0.006 }), STEEL, [0, 1.045, -0.115]);
  for (const x of [-0.12, 0.12]) b.add('hips', block(0.075, 0.09, 0.055, { bevel: 0.014 }), strap, [x, 1.0, 0.125]);
  // Torso: jacket under a plate carrier
  b.add('chest', soft(block(0.31, 0.4, 0.2, { top: [1.18, 1.1] })), cloth, [0, 1.27, 0]);
  b.add('chest', tube(0.085, 0.07, 0.08, 12), strap, [0, 1.49, 0]);
  b.add('chest', block(0.33, 0.24, 0.1, { top: [0.86, 0.8], bevel: 0.035 }), plateCol, [0, 1.345, -0.13]);
  b.add('chest', block(0.29, 0.1, 0.08, { top: [1.1, 1], bevel: 0.025 }), plateCol, [0, 1.185, -0.125]);
  b.pair('chest', () => block(0.05, 0.035, 0.24, { bevel: 0.012 }), strap, [0.115, 1.485, 0], [0, 0, -0.12]);
  b.add('chest', block(0.1, 0.055, 0.03, { bevel: 0.01, marks: { front: ['bars', 0.055] } }), tint, [0.085, 1.4, -0.177], [0.08, 0, 0]);
  b.add('chest', block(0.055, 0.12, 0.045, { bevel: 0.012 }), DARK, [-0.1, 1.375, -0.185], [0.08, 0, 0]);
  b.add('chest', tube(0.006, 0.004, 0.2, 5), DARK, [-0.115, 1.5, -0.165], [0.2, 0, 0.1]);
  b.add('chest', chip(0.026, 0.012, 0.012), 0x7dffb0, [-0.1, 1.405, -0.208], [0, 0, 0], true);
  for (const x of [-0.1, 0, 0.1]) {
    b.add('chest', block(0.085, 0.11, 0.05, { bevel: 0.014 }), strap, [x, 1.18, -0.182]);
    b.add('chest', block(0.088, 0.035, 0.056, { bevel: 0.008 }), plateCol, [x, 1.218, -0.184]);
  }
  // Jump kit: two small jets low on the back, for the second jump and for slides
  b.add('chest', block(0.31, 0.32, 0.08, { bevel: 0.03 }), plateCol, [0, 1.31, 0.13]);
  b.add('chest', block(0.2, 0.22, 0.1, { top: [0.8, 0.8], bevel: 0.026, marks: { back: ['arrow', 0.09, 0, -0.03] } }), strap, [0, 1.27, 0.2]);
  b.pair('chest', () => tube(0.05, 0.04, 0.17, 8), STEEL, [0.12, 1.13, 0.2], [-0.35, 0, 0]);
  b.pair('chest', () => tube(0.056, 0.053, 0.035, 10), DARK, [0.12, 1.075, 0.22], [-0.35, 0, 0]);
  b.pair('chest', () => block(0.05, 0.02, 0.02, { bevel: 0.005 }), 0xffc46b, [0.05, 1.36, 0.245], [0, 0, 0], true);
  // Arms
  b.pair('arm*', () => soft(tube(0.048, 0.062, 0.3, 10)), cloth, [0.21, 1.29, 0]);
  b.pair('arm*', () => block(0.13, 0.15, 0.17, { top: [0.65, 0.75], shift: [-0.012, 0], bevel: 0.035, marks: { right: ['tally', 0.085, 0, -0.01], left: ['tally', 0.085, 0, -0.01] } }), tint, [0.23, 1.41, 0], [0, 0, 0.12]);
  b.pair('arm*', () => block(0.12, 0.035, 0.155, { bevel: 0.012 }), plateCol, [0.232, 1.325, 0], [0, 0, 0.12]);
  b.pair('arm*', () => ball(0.05, 1), strap, [0.21, 1.15, 0.006]);
  b.pair('fore*', () => soft(tube(0.036, 0.046, 0.25, 10)), cloth, [0.21, 1.02, 0]);
  b.pair('fore*', () => block(0.08, 0.14, 0.085, { top: [1.15, 1.1], bevel: 0.018 }), plateCol, [0.21, 1.0, 0]);
  b.pair('fore*', () => tube(0.042, 0.042, 0.025, 10), strap, [0.21, 0.905, 0]);
  b.pair('hand*', () => block(0.06, 0.1, 0.075), strap, [0.21, 0.85, 0]);
  b.pair('hand*', () => block(0.03, 0.045, 0.06, { bevel: 0.01 }), plateCol, [0.232, 0.87, 0]);
  // Head: face, helmet with goggles, a stripe in the player's colour
  b.add('head', soft(block(0.18, 0.2, 0.2, { top: [0.95, 0.95], bevel: 0.05 })), 0xb98a68, [0, 1.62, -0.005]);
  b.add('head', block(0.21, 0.075, 0.06, { bevel: 0.022 }), DARK, [0, 1.638, -0.1]);
  b.add('head', block(0.165, 0.036, 0.014, { bevel: 0.006 }), 0xffc46b, [0, 1.64, -0.131], [0, 0, 0], true);
  b.add('head', block(0.17, 0.085, 0.06, { top: [1, 1.1], bevel: 0.022 }), strap, [0, 1.565, -0.09]);
  b.pair('head', () => barrel(0.022, 0.024, 0.03, 9), STEEL, [0.045, 1.555, -0.125], [0.15, -0.35, 0]);
  b.add('head', ball(0.155, 2).scale(1, 0.87, 1.12), plateCol, [0, 1.7, 0.01]);
  b.add('head', block(0.25, 0.035, 0.12, { bevel: 0.015 }), plateCol, [0, 1.693, -0.145], [-0.12, 0, 0]);
  b.pair('head', () => block(0.035, 0.09, 0.15, { top: [0.8, 0.8], bevel: 0.012 }), plateCol, [0.143, 1.665, 0.03], [0, 0, 0.1]);
  b.pair('head', () => tube(0.045, 0.045, 0.05, 10), strap, [0.14, 1.62, 0.02], [0, 0, Math.PI / 2]);
  b.pair('head', () => tube(0.024, 0.024, 0.06, 9), tint, [0.142, 1.62, 0.02], [0, 0, Math.PI / 2]);
  // Follows the curve of the helmet from brow to neck
  b.add('head', hoop(0.142, 0.017, 20, Math.PI * 0.78).scale(1.16, 0.93, 1.5).rotateY(Math.PI / 2), tint, [0, 1.7, 0.01], [0.12, 0, 0]);
  // Carbine
  b.add('carbine', block(0.055, 0.1, 0.26, { bevel: 0.014, marks: { right: ['bars', 0.05, 0.05] } }), 0x4a535e, [0.13, 1.325, -0.25]);
  b.add('carbine', block(0.05, 0.07, 0.24, { bevel: 0.012 }), 0x4a535e, [0.13, 1.335, -0.47]);
  for (const z of [-0.41, -0.47, -0.53]) b.add('carbine', chip(0.054, 0.02, 0.03), DARK, [0.13, 1.34, z]);
  b.add('carbine', chip(0.03, 0.014, 0.42), DARK, [0.13, 1.382, -0.36]);
  b.add('carbine', block(0.046, 0.045, 0.14, { bevel: 0.01 }), DARK, [0.13, 1.325, -0.06]);
  b.add('carbine', block(0.048, 0.12, 0.05, { bevel: 0.012 }), 0x4a535e, [0.13, 1.295, 0.03]);
  b.add('carbine', block(0.036, 0.1, 0.045, { bevel: 0.01 }), DARK, [0.13, 1.24, -0.15], [-0.3, 0, 0]);
  b.add('carbine', barrel(0.014, 0.018, 0.24, 7), STEEL, [0.13, 1.335, -0.69]);
  b.add('carbine', barrel(0.026, 0.026, 0.085, 8), DARK, [0.13, 1.335, -0.82]);
  b.add('carbine', block(0.058, 0.02, 0.07, { bevel: 0.006 }), tint, [0.13, 1.345, -0.16]);
  b.joint('muzzle', 'carbine', [0.13, 1.335, -0.88]);
  b.joint('mag', 'carbine', [0.13, 1.2, -0.29]);
  b.add('mag', block(0.04, 0.17, 0.075), DARK, [0.13, 1.2, -0.29], [0.2, 0, 0]);
  b.add('mag', block(0.042, 0.03, 0.08, { bevel: 0.008 }), tint, [0.13, 1.115, -0.307], [0.2, 0, 0]);
  // The other gun, against suits: a long coil lance fired from the shoulder. Whichever is not in hand rides on the back
  b.joint('piercer', 'aim', [0.15, 1.43, -0.2]);
  b.joint('breech', 'piercer', [0.15, 1.5, 0.06]);
  b.joint('dart', 'piercer', [0.15, 1.45, 0.12]);
  b.joint('muzzleB', 'piercer', [0.15, 1.45, -0.96]);
  const lance = (joint: string, put: (at: V3) => V3, rot: V3) => {
    const part = (geo: THREE.BufferGeometry, color: number, at: V3, glow = false) => b.add(joint, geo, color, put(at), rot, glow);
    part(block(0.085, 0.1, 0.34, { bevel: 0.02 }), 0x39424f, [0.15, 1.44, -0.12]);
    part(barrel(0.024, 0.028, 0.66, 8), STEEL, [0.15, 1.45, -0.6]);
    for (const x of [-0.034, 0.034]) part(block(0.016, 0.05, 0.62, { bevel: 0.006 }), DARK, [0.15 + x, 1.45, -0.56]);
    for (const z of [-0.36, -0.54, -0.72]) part(barrel(0.05, 0.05, 0.035, 8), WHITE, [0.15, 1.45, z]);
    part(block(0.02, 0.012, 0.5, { bevel: 0.004 }), 0xff5ad1, [0.15, 1.487, -0.55], true);
    part(block(0.05, 0.05, 0.14, { bevel: 0.012 }), DARK, [0.2, 1.52, -0.12]);
  };
  lance('piercer', (at) => at, [0, 0, 0]);
  b.add('piercer', block(0.035, 0.12, 0.05), DARK, [0.15, 1.35, -0.16], [-0.2, 0, 0]);
  b.add('piercer', block(0.035, 0.09, 0.05), DARK, [0.15, 1.36, -0.46]);
  b.add('breech', block(0.09, 0.09, 0.15, { bevel: 0.02 }), 0x39424f, [0.15, 1.45, 0.12]);
  b.add('dart', barrel(0.004, 0.022, 0.2, 7), 0xff5ad1, [0.15, 1.45, 0.02], [0, 0, 0], true);
  // On the back: turned upright, muzzle down
  b.joint('slungP', 'chest', [-0.17, 1.3, 0.24]);
  lance('slungP', ([x, y, z]) => [-0.19 + (x - 0.15) - (z + 0.25) * 0.3, 1.3 + (z + 0.25) * 0.94, 0.27 + (y - 1.45)], [-Math.PI / 2, 0, 0.31]);
  b.joint('slungC', 'chest', [-0.17, 1.3, 0.24]);
  b.add('slungC', block(0.055, 0.5, 0.1, { bevel: 0.014 }), 0x4a535e, [-0.19, 1.28, 0.27], [0, 0, 0.31]);
  b.add('slungC', block(0.03, 0.36, 0.03), STEEL, [-0.06, 0.88, 0.27], [0, 0, 0.31]);
  b.add('carbine', block(0.04, 0.05, 0.1, { bevel: 0.01 }), DARK, [0.13, 1.415, -0.24]);
  b.add('carbine', chip(0.026, 0.028, 0.104), 0x7fe3ff, [0.13, 1.418, -0.24], [0, 0, 0], true);
  for (const x of [0.12, -0.12]) b.jet('back', 'chest', [x, 1.05, 0.23], 0.55, 0xffa040, -0.5);
  return b;
}

// ---- suits. Drawn at a person's size, then built `size` times bigger: about 3 m tall, with the pilot inside the chest.
// Each is a dark frame that holds the pilot and moves, with coloured plates over it that armour damage knocks off.

const FRAME: Dims = { hip: [0.15, 0.97, 0], leg: [0.46, 0.44, 0.07], chest: 1.07, neck: 1.54, shoulder: [0.31, 1.43, 0], arm: [0.3, 0.3], hands: [[0.36, 1.17, -0.12], [0.02, 1.2, -0.44]] };

/** The frame under every suit's plates, limb by limb in the order it closes around the pilot. `w` is how thick it is. */
function frame(b: Body, d: Dims, w: number, seam: number, fire: number, power: number) {
  const hx = d.hip[0];
  const sx = d.shoulder[0];
  b.piece('boot*', 'foot*', [hx, 0.07, 0], 0.1, 0, [0.5, 0.1, 1]);
  b.piece('shank*', 'shin*', [hx, 0.3, 0], 0.17, 0, [0.9, 0.1, 0.6]);
  b.pair('shank*', () => ball(0.066 * w, 1), STEEL, [hx, 0.51, 0]);
  b.pair('shank*', () => tube(0.042 * w, 0.058 * w, 0.36, 8), DARK, [hx, 0.3, 0]);
  b.pair('shank*', () => tube(0.014 * w, 0.014 * w, 0.3, 6), STEEL, [hx + 0.02, 0.3, 0.062 * w]);
  // Ankle: a ball in a cuff, so a foot never looks like it came off
  b.pair('shank*', () => ball(0.046 * w, 1), STEEL, [hx, 0.1, 0]);
  b.pair('boot*', () => tube(0.05 * w, 0.042 * w, 0.075, 10), DARK, [hx, 0.085, 0.005]);
  b.pair('boot*', () => tube(0.011 * w, 0.011 * w, 0.11, 6), STEEL, [hx, 0.11, 0.05 * w], [0.25, 0, 0]);
  b.piece('haunch*', 'leg*', [hx, 0.75, 0], 0.25, 0, [1, 0.2, 0.4]);
  b.pair('haunch*', () => ball(0.08 * w, 1), STEEL, [hx, 0.96, 0]);
  b.pair('haunch*', () => tube(0.056 * w, 0.074 * w, 0.4, 8), DARK, [hx, 0.74, 0]);
  b.pair('haunch*', () => tube(0.013 * w, 0.013 * w, 0.3, 6), STEEL, [hx + 0.055 * w, 0.72, 0.04 * w]);
  b.piece('belt', 'hips', [0, 0.98, 0], 0.32, 0, [0, 0.1, 1]);
  b.add('belt', block(hx * 2 + 0.04, 0.13, 0.2 * w, { top: [0.9, 1], bevel: 0.03 }), DARK, [0, 0.97, 0]);
  // The cage the pilot sits in: open at the front until the chest plate closes
  b.piece('cage', 'chest', [0, 1.25, 0.05], 0.38, 0, [0, 0.3, 1]);
  b.add('cage', block(0.3, 0.42, 0.05, { bevel: 0.015 }), DARK, [0, 1.26, 0.12]);
  b.add('cage', block(0.32, 0.05, 0.2, { bevel: 0.015 }), DARK, [0, 1.07, 0.01]);
  // Rams at the back of the waist
  b.pair('cage', () => tube(0.017 * w, 0.017 * w, 0.2, 7), STEEL, [0.1, 1.05, 0.105 * w], [0, 0, 0.2]);
  b.pair('cage', () => tube(0.026 * w, 0.026 * w, 0.09, 8), DARK, [0.11, 1.1, 0.105 * w], [0, 0, 0.2]);
  b.add('cage', block(sx * 2 - 0.08, 0.07, 0.13, { bevel: 0.025 }), DARK, [0, 1.47, 0.06]);
  b.pair('cage', () => block(0.028, 0.4, 0.06, { bevel: 0.01 }), STEEL, [0.17, 1.26, -0.05], [0.12, 0, 0]);
  b.pair('cage', () => block(0.012, 0.32, 0.02, { bevel: 0.004 }), seam, [0.152, 1.27, -0.03], [0.12, 0, 0], true);
  b.add('cage', tube(0.055, 0.05, 0.09, 8), DARK, [0, 1.52, 0.03]);
  b.piece('upper*', 'arm*', [sx, 1.4, 0], 0.44, 0, [1, 0.6, 0]);
  b.pair('upper*', () => ball(0.07 * w, 1), STEEL, [sx, 1.43, 0]);
  b.pair('upper*', () => tube(0.04 * w, 0.05 * w, 0.27, 8), DARK, [sx, 1.29, 0]);
  b.piece('gauntlet*', 'fore*', [sx, 1.0, 0], 0.5, 0, [0.9, 0, -0.7]);
  b.pair('gauntlet*', () => ball(0.052 * w, 1), STEEL, [sx, 1.13, 0]);
  b.pair('gauntlet*', () => tube(0.036 * w, 0.044 * w, 0.24, 8), DARK, [sx, 0.98, 0]);
  // Hands, with an emitter in the palm
  for (const s of [1, -1]) b.joint(s > 0 ? 'handR' : 'handL', s > 0 ? 'gauntletR' : 'gauntletL', [s * sx, 0.83, 0]);
  b.pair('hand*', () => block(0.05 * w, 0.075, 0.07 * w, { bevel: 0.015 }), STEEL, [sx, 0.795, 0]);
  for (const z of [-0.026, 0, 0.026]) b.pair('hand*', () => block(0.022 * w, 0.06, 0.02 * w, { bevel: 0.006 }), DARK, [sx - 0.008, 0.735, z * w], [0, 0, -0.35]);
  b.pair('hand*', () => tube(0.02 * w, 0.02 * w, 0.012, 9), seam, [sx - 0.028 * w, 0.8, 0], [0, 0, Math.PI / 2], true);
  b.jet('hand', 'hand*', [sx, 0.75, 0], 0.4 * power, fire);
}

/** Slim jet flyer: pointed boots, a keeled chest, and wings of three blades that fan open in the air. */
function kestrel(tint: number): Body {
  const c = SUITS.kestrel.color;
  const deep = 0x1769a8;
  const seam = 0x9beaff;
  const fire = 0x2a9dff;
  const b = new Body(
    FRAME,
    { stride: 1, lift: 0.34, stance: 0.24, crouch: 0.06, prowl: 0, hunch: 0.05, bob: 0.035, rock: 0.03, thud: 0.012, lean: 1, swagger: 0.12, heft: 0.1, drift: 0.006, prone: 1.05 },
    1.6, 0.1,
  );
  frame(b, FRAME, 0.95, seam, fire, 1.1);
  const [hx, sx] = [0.15, 0.31];
  b.pair('boot*', () => block(0.11, 0.09, 0.29, { top: [0.75, 0.5], shift: [0, 0.05], bevel: 0.022 }), deep, [hx, -0.014, -0.05]);
  b.pair('boot*', () => block(0.12, 0.09, 0.13, { top: [0.9, 0.85], bevel: 0.022 }), c, [hx, 0.055, 0.03]);
  b.pair('boot*', () => block(0.08, 0.04, 0.12, { top: [0.7, 0.4], shift: [0, 0.04], bevel: 0.012 }), WHITE, [hx, -0.008, -0.19]);
  b.pair('boot*', () => block(0.04, 0.05, 0.09, { bevel: 0.01 }), DARK, [hx, -0.03, 0.12]);
  b.jet('foot', 'boot*', [hx, -0.045, 0.06], 0.75, fire, -0.12);
  b.piece('greave*', 'shin*', [hx, 0.3, 0], 0.42, 0.76);
  b.pair('greave*', () => block(0.115, 0.32, 0.135, { top: [1.25, 1.2], shift: [0, -0.01], bevel: 0.03 }), c, [hx, 0.28, -0.005]);
  b.pair('greave*', () => block(0.1, 0.15, 0.06, { top: [0.65, 0.5], shift: [0, 0.025], bevel: 0.018 }), WHITE, [hx, 0.5, -0.08]);
  b.pair('greave*', () => block(0.06, 0.018, 0.012, { bevel: 0.004 }), tint, [hx, 0.415, -0.092]);
  b.pair('greave*', () => block(0.05, 0.22, 0.02, { top: [1.3, 1], bevel: 0.006 }), WHITE, [hx, 0.3, -0.08], [0.05, 0, 0]);
  b.pair('greave*', () => block(0.014, 0.2, 0.02, { bevel: 0.004 }), seam, [hx + 0.066, 0.29, -0.035], [0, 0, -0.05], true);
  for (const s of [1, -1]) b.joint(s > 0 ? 'calfR' : 'calfL', s > 0 ? 'greaveR' : 'greaveL', [s * hx, 0.42, 0.075], { loose: true });
  b.pair('calf*', () => block(0.08, 0.24, 0.028, { top: [1.25, 1], bevel: 0.01 }), deep, [hx, 0.3, 0.088]);
  b.piece('cuisse*', 'leg*', [hx, 0.74, 0], 0.46, 0.48);
  b.pair('cuisse*', () => block(0.135, 0.31, 0.15, { top: [1.15, 1.1], shift: [0.012, 0], bevel: 0.034 }), c, [hx + 0.008, 0.76, -0.015]);
  b.pair('cuisse*', () => block(0.024, 0.24, 0.09, { top: [1, 0.55], bevel: 0.008, marks: { right: ['tally', 0.07, 0, -0.06], left: ['tally', 0.07, 0, -0.06] } }), WHITE, [hx + 0.085, 0.77, -0.01], [0, 0, -0.05]);
  b.pair('cuisse*', () => block(0.07, 0.014, 0.012, { bevel: 0.004 }), DARK, [hx, 0.69, -0.092]);
  b.pair('belt', () => block(0.05, 0.17, 0.18, { top: [0.9, 0.8], bevel: 0.018 }), WHITE, [0.2, 0.96, 0.01], [0, 0, 0.16]);
  b.add('belt', block(0.1, 0.15, 0.04, { top: [1.5, 1], bevel: 0.014 }), deep, [0, 0.95, -0.105]);
  b.piece('spine', 'chest', [0, 1.3, 0.14], 0.4, 0.2, [0, 0.4, 1]);
  b.add('spine', block(0.36, 0.36, 0.09, { top: [1.25, 0.9], bevel: 0.03 }), c, [0, 1.31, 0.16]);
  b.piece('shoulder*', 'arm*', [sx, 1.45, 0], 0.58, 0.87, [1, 0.6, 0.2]);
  b.pair('shoulder*', () => block(0.16, 0.13, 0.21, { top: [0.55, 0.7], shift: [-0.02, 0.03], bevel: 0.035 }), tint, [sx + 0.05, 1.485, 0], [0, 0, 0.18]);
  b.pair('shoulder*', () => block(0.09, 0.14, 0.15, { top: [1.15, 1.1], bevel: 0.022, marks: { right: ['wing', 0.12], left: ['wing', 0.12] } }), c, [sx + 0.05, 1.35, 0], [0, 0, 0.08]);
  b.pair('shoulder*', () => block(0.012, 0.012, 0.13, { bevel: 0.004 }), seam, [sx + 0.103, 1.4, 0], [0, 0, 0], true);
  b.piece('vambrace*', 'fore*', [sx, 1.0, 0], 0.6, 0.58, [1, 0, -0.6]);
  b.pair('vambrace*', () => block(0.095, 0.23, 0.11, { top: [1.15, 1.15], bevel: 0.024 }), c, [sx + 0.004, 0.985, 0]);
  b.pair('vambrace*', () => block(0.018, 0.24, 0.12, { top: [1, 0.5], shift: [0, 0.05], bevel: 0.006 }), WHITE, [sx + 0.066, 1.01, 0.03]);
  b.piece('chestplate', 'chest', [0, 1.3, -0.12], 0.68, 0.36, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.25, 0.15, 0.11, { top: [1.25, 1.1], bevel: 0.025 }), DARK, [0, 1.12, -0.1]);
  b.add('chestplate', block(0.37, 0.27, 0.12, { top: [1.35, 0.85], shift: [0, 0.02], bevel: 0.04 }), c, [0, 1.33, -0.14]);
  b.add('chestplate', block(0.1, 0.31, 0.06, { top: [2, 0.6], shift: [0, 0.035], bevel: 0.02 }), WHITE, [0, 1.29, -0.215]);
  // Intakes, and a layered belly
  b.pair('chestplate', () => barrel(0.046, 0.04, 0.06, 12), STEEL, [0.155, 1.405, -0.19], [0.1, -0.12, 0]);
  b.pair('chestplate', () => barrel(0.034, 0.034, 0.064, 10), DARK, [0.155, 1.405, -0.192], [0.1, -0.12, 0]);
  for (const [y, w] of [[1.165, 0.2], [1.115, 0.17], [1.065, 0.14]]) b.add('chestplate', block(w, 0.042, 0.05, { top: [1.12, 1], bevel: 0.012 }), deep, [0, y, -0.175 + (1.165 - y) * 0.3], [-0.12, 0, 0]);
  b.pair('chestplate', () => block(0.12, 0.014, 0.014, { bevel: 0.004 }), seam, [0.145, 1.35, -0.202], [0, 0, 0.35], true);
  b.piece('unit', 'chest', [0, 1.38, 0.22], 0.64, 0, [0, 0.7, 1]);
  b.add('unit', block(0.2, 0.34, 0.09, { top: [0.85, 0.8], bevel: 0.026 }), deep, [0, 1.35, 0.23]);
  // Two small upright fins between the wings
  b.pair('unit', () => plate([[0, 0], [0.13, 0], [0.19, 0.17], [0.11, 0.15]], 0.016).rotateY(-Math.PI / 2), c, [0.075, 1.5, 0.21], [0, 0, -0.35]);
  b.pair('unit', () => plate([[0.09, 0.115], [0.155, 0.115], [0.195, 0.18], [0.11, 0.155]], 0.024).rotateY(-Math.PI / 2), tint, [0.075, 1.5, 0.21], [0, 0, -0.35]);
  b.pair('unit', () => tube(0.045, 0.058, 0.25, 9), DARK, [0.09, 1.27, 0.285], [-0.3, 0, 0]);
  b.pair('unit', () => tube(0.062, 0.05, 0.05, 9), STEEL, [0.09, 1.15, 0.32], [-0.3, 0, 0]);
  b.add('unit', block(0.02, 0.22, 0.016, { bevel: 0.004 }), seam, [0, 1.37, 0.28], [0.03, 0, 0], true);
  for (const x of [0.09, -0.09]) b.jet('back', 'unit', [x, 1.12, 0.33], 1.05, fire, -0.5);
  // Wings: three blades a side, each on its own joint
  b.piece('wing*', 'unit', [0.09, 1.45, 0.24], 0.65, 0.66, [1, 0.8, 0.6]);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('blade' + n, 'wing' + n, [s * 0.11, 1.43, 0.255], { loose: true });
    b.joint('quill' + n, 'wing' + n, [s * 0.11, 1.41, 0.27], { loose: true });
    const at: V3 = [s * 0.09, 1.45, 0.24];
    b.add('wing' + n, plate(flip(s, [[0, -0.06], [0.07, 0.075], [0.38, 0.17], [0.76, 0.31], [0.55, 0.07], [0.27, -0.06]]), 0.035), c, at);
    b.add('wing' + n, plate(flip(s, [[0.49, 0.1], [0.79, 0.33], [0.63, 0.11]]), 0.052), tint, at);
    b.add('wing' + n, ball(0.05, 1), STEEL, at);
    b.add('blade' + n, plate(flip(s, [[0.02, -0.03], [0.27, 0.035], [0.66, 0.1], [0.45, -0.07], [0.18, -0.1]]), 0.025), WHITE, [s * 0.11, 1.41, 0.255]);
    b.add('quill' + n, plate(flip(s, [[0.02, -0.05], [0.22, -0.02], [0.52, -0.01], [0.34, -0.14], [0.12, -0.15]]), 0.022), deep, [s * 0.11, 1.39, 0.27]);
  }
  const weapon = repeater(b, tint, c);
  b.piece('helm', 'head', [0, 1.65, 0.02], 0.73, 0, [0, 1, 0.5]);
  b.add('helm', block(0.17, 0.18, 0.2, { top: [0.76, 0.8], bevel: 0.038 }), c, [0, 1.655, 0.02]);
  b.pair('helm', () => block(0.026, 0.09, 0.12, { top: [0.6, 0.8], bevel: 0.008 }), WHITE, [0.085, 1.625, 0.02], [0, 0, 0.1]);
  b.add('helm', block(0.024, 0.065, 0.24, { top: [0.6, 0.6], shift: [0, 0.1], bevel: 0.008 }), tint, [0, 1.76, 0.07], [-0.25, 0, 0]);
  b.piece('mask', 'head', [0, 1.62, -0.09], 0.79, 0.28, [0, 0.4, -1]);
  b.add('mask', block(0.11, 0.075, 0.06, { top: [1.25, 1.2], shift: [0, 0.01], bevel: 0.016 }), DARK, [0, 1.572, -0.075]);
  b.add('mask', block(0.15, 0.034, 0.04, { bevel: 0.012 }), 0xa9f1ff, [0, 1.627, -0.09], [0, 0, 0], true);
  b.add('mask', block(0.135, 0.05, 0.11, { top: [0.6, 0.7], shift: [0, 0.035], bevel: 0.013 }), WHITE, [0, 1.672, -0.082], [-0.25, 0, 0]);
  b.extra = (r, dt, load) => {
    dropCell(r, load);
    weapon(r, dt, load);
    const e = 1 - Math.exp(-9 * dt);
    const w = r.w;
    const want = Math.max(w.fly, r.air * 0.7, w.brake, w.over, w.salvo);
    const open = (r.aux.open = (r.aux.open ?? 0) + (want - (r.aux.open ?? 0)) * e);
    const fold = (r.aux.fold = (r.aux.fold ?? 0) + (w.cruise * 0.55 + w.dive * 0.8 - (r.aux.fold ?? 0)) * e);
    const bank = THREE.MathUtils.clamp(r.vel.x * 0.02, -0.25, 0.25) * r.air;
    for (const s of [1, -1]) {
      const n = s > 0 ? 'R' : 'L';
      const shake = Math.sin(r.at * 31 + s) * 0.02 * w.fly;
      const up = open * 0.2 - fold * 0.75 + w.brake * 0.35 + w.salvo * 0.3 + w.over * 0.32 + shake - s * bank;
      r.bones['wing' + n].rotation.set(0, s * (-1.15 + open * 1.05 - fold * 0.35), s * (-0.45 + up), 'YXZ');
      r.bones['blade' + n].rotation.z = s * (0.42 - open * 0.62 + fold * 0.2);
      r.bones['quill' + n].rotation.z = s * (0.8 - open * 1.25 + fold * 0.4);
      r.bones['calf' + n].rotation.x = -0.5 * Math.max(w.fly * (1 - fold), w.brake) - 0.12 * r.air;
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
  const d: Dims = { ...FRAME, hip: [0.18, 0.97, 0], shoulder: [0.34, 1.43, 0], hands: [[0.41, 1.13, -0.14], [-0.24, 1.06, -0.36]] };
  const b = new Body(
    d,
    { stride: 0.92, lift: 0.26, stance: 0.36, crouch: 0.1, prowl: 0.04, hunch: 0.12, bob: 0.05, rock: 0.1, thud: 0.1, lean: 0.75, swagger: 0.2, heft: 0.13, drift: 0, prone: 0.6 },
    1.76, 0.17,
  );
  frame(b, d, 1.2, seam, fire, 1.4);
  const [hx, sx] = [0.18, 0.34];
  b.pair('boot*', () => block(0.23, 0.15, 0.36, { top: [0.72, 0.6], shift: [0, 0.045], bevel: 0.032 }), deep, [hx + 0.008, -0.018, -0.035]);
  for (const x of [-0.05, 0.062]) b.pair('boot*', () => block(0.09, 0.06, 0.12, { top: [0.85, 0.6], shift: [0, 0.03], bevel: 0.016 }), STEEL, [hx + x, -0.064, -0.2]);
  b.pair('boot*', () => block(0.17, 0.02, 0.05, { bevel: 0.006 }), DARK, [hx + 0.008, 0.035, -0.1], [-0.35, 0, 0]);
  b.jet('foot', 'boot*', [hx, -0.07, 0.05], 1, fire, -0.1);
  b.piece('greave*', 'shin*', [hx, 0.3, 0], 0.42, 0.74);
  b.pair('greave*', () => block(0.2, 0.33, 0.23, { top: [0.95, 0.92], bevel: 0.04 }), c, [hx + 0.008, 0.28, 0]);
  b.pair('greave*', () => block(0.16, 0.17, 0.09, { top: [0.8, 0.55], shift: [0, 0.025], bevel: 0.024 }), STEEL, [hx + 0.005, 0.49, -0.115]);
  b.pair('greave*', () => block(0.12, 0.17, 0.02, { bevel: 0.006 }), DARK, [hx + 0.008, 0.28, -0.112], [0.02, 0, 0]);
  for (const y of [0.24, 0.3]) b.pair('greave*', () => block(0.09, 0.014, 0.012, { bevel: 0.004 }), seam, [hx + 0.008, y, -0.122], [0, 0, 0], true);
  // Heel spurs swing out to brace it
  for (const s of [1, -1]) b.joint(s > 0 ? 'spurR' : 'spurL', s > 0 ? 'greaveR' : 'greaveL', [s * (hx + 0.008), 0.36, 0.115], { loose: true });
  b.pair('spur*', () => block(0.13, 0.3, 0.045, { top: [0.8, 1], bevel: 0.015, marks: { back: ['hazard', 0.1, 0, -0.07] } }), deep, [hx + 0.008, 0.21, 0.132]);
  b.piece('cuisse*', 'leg*', [hx, 0.74, 0], 0.46, 0.46);
  b.pair('cuisse*', () => block(0.19, 0.29, 0.21, { top: [1.05, 1], bevel: 0.04 }), c, [hx + 0.016, 0.76, -0.008]);
  b.pair('cuisse*', () => block(0.035, 0.19, 0.14, { bevel: 0.012 }), deep, [hx + 0.115, 0.76, 0]);
  b.add('belt', block(0.15, 0.22, 0.05, { top: [1.35, 1], bevel: 0.018 }), c, [0, 0.93, -0.145]);
  for (const s of [1, -1]) b.joint(s > 0 ? 'skirtR' : 'skirtL', 'belt', [s * 0.24, 1.04, 0], { loose: true });
  b.pair('skirt*', () => block(0.05, 0.24, 0.26, { top: [1, 0.8], bevel: 0.018, marks: { right: ['HALVEK', 0.16, 0, -0.03], left: ['HALVEK', 0.16, 0, -0.03] } }), deep, [0.31, 0.95, 0], [0, 0, 0.16]);
  b.piece('spine', 'chest', [0, 1.3, 0.16], 0.4, 0.2, [0, 0.4, 1]);
  b.add('spine', block(0.5, 0.38, 0.16, { top: [1.15, 0.9], bevel: 0.045 }), DARK, [0, 1.32, 0.17]);
  b.piece('shoulder*', 'chest', [0.36, 1.45, 0], 0.58, 0.87, [1, 0.6, 0.2]);
  b.pair('shoulder*', () => block(0.24, 0.23, 0.37, { top: [0.68, 0.78], shift: [-0.04, 0], bevel: 0.045, marks: { right: ['wall', 0.17], left: ['wall', 0.17] } }), c, [0.41, 1.54, 0], [0, 0, -0.16]);
  b.pair('shoulder*', () => block(0.255, 0.055, 0.385, { bevel: 0.018 }), tint, [0.425, 1.435, 0], [0, 0, -0.16]);
  b.pair('shoulder*', () => block(0.17, 0.09, 0.29, { bevel: 0.022 }), deep, [0.42, 1.37, 0], [0, 0, -0.16]);
  b.pair('shoulder*', () => block(0.1, 0.02, 0.02, { bevel: 0.005 }), DARK, [0.41, 1.58, -0.17], [0, 0, -0.16]);
  b.piece('vambrace*', 'fore*', [sx, 1.0, 0], 0.6, 0.56, [1, 0, -0.6]);
  b.pair('vambrace*', () => block(0.17, 0.25, 0.18, { top: [0.92, 0.92], bevel: 0.032 }), c, [sx, 0.99, 0]);
  b.pair('vambrace*', () => block(0.024, 0.13, 0.014, { bevel: 0.004 }), seam, [sx, 1.0, -0.092], [0, 0, 0], true);
  b.piece('chestplate', 'chest', [0, 1.3, -0.14], 0.68, 0.36, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.38, 0.17, 0.18, { top: [1.15, 1.1], bevel: 0.03 }), DARK, [0, 1.11, -0.09]);
  b.add('chestplate', block(0.52, 0.33, 0.17, { top: [1.12, 0.85], shift: [0, 0.03], bevel: 0.055 }), c, [0, 1.33, -0.17]);
  b.add('chestplate', block(0.36, 0.22, 0.08, { top: [1.25, 0.6], shift: [0, 0.035], bevel: 0.028 }), deep, [0, 1.34, -0.265]);
  for (const y of [1.29, 1.34, 1.39]) b.add('chestplate', block(0.17, 0.016, 0.018, { bevel: 0.005 }), seam, [0, y, -0.306 + (y - 1.29) * 0.18], [0, 0, 0], true);
  b.pair('chestplate', () => block(0.055, 0.15, 0.2, { top: [0.7, 0.8], bevel: 0.018 }), c, [0.15, 1.56, -0.06], [0, 0, -0.14]);
  // Work lamps, and ribs over the belly
  b.pair('chestplate', () => barrel(0.036, 0.032, 0.04, 12), STEEL, [0.215, 1.43, -0.25], [0, -0.1, 0]);
  b.pair('chestplate', () => barrel(0.026, 0.026, 0.044, 10), 0xffe6b0, [0.215, 1.43, -0.251], [0, -0.1, 0], true);
  for (const y of [1.15, 1.1, 1.05]) b.add('chestplate', block(0.3, 0.036, 0.05, { bevel: 0.012 }), STEEL, [0, y, -0.18 + (1.15 - y) * 0.25]);
  b.pair('chestplate', () => block(0.09, 0.05, 0.02, { bevel: 0.006, marks: { front: ['B4', 0.075] } }), c, [0.115, 1.235, -0.272], [0.25, 0, 0]);
  b.piece('unit', 'chest', [0, 1.4, 0.3], 0.64, 0, [0, 0.7, 1]);
  b.add('unit', block(0.42, 0.4, 0.14, { top: [0.9, 0.8], bevel: 0.038, marks: { back: ['wall', 0.13, 0, -0.1] } }), deep, [0, 1.36, 0.3]);
  // Cooling slats on both sides of the lights, and a whip aerial
  b.pair('unit', () => block(0.05, 0.2, 0.03, { bevel: 0.01 }), DARK, [0.155, 1.41, 0.365]);
  for (const y of [1.35, 1.385, 1.42, 1.455, 1.49]) b.pair('unit', () => chip(0.044, 0.014, 0.02), STEEL, [0.155, y, 0.376], [0.5, 0, 0]);
  b.add('unit', tube(0.007, 0.004, 0.55, 5), DARK, [0.2, 1.8, 0.28], [0.12, 0, -0.06]);
  b.add('unit', ball(0.014, 1), tint, [0.217, 2.07, 0.313]);
  b.pair('unit', () => tube(0.045, 0.055, 0.2, 8), STEEL, [0.15, 1.58, 0.31], [0.25, 0, 0]);
  b.pair('unit', () => tube(0.085, 0.066, 0.1, 9), DARK, [0.13, 1.14, 0.33], [-0.2, 0, 0]);
  for (const y of [1.47, 1.41]) b.add('unit', block(0.2, 0.026, 0.016, { bevel: 0.005 }), 0xffa040, [0, y, 0.374], [0, 0, 0], true);
  for (const x of [0.13, -0.13]) b.jet('back', 'unit', [x, 1.09, 0.35], 1.3, fire, -0.3);
  const weapon = autocannon(b, tint, c, deep);
  b.piece('helm', 'head', [0, 1.65, 0.02], 0.73, 0, [0, 1, 0.5]);
  b.add('helm', block(0.2, 0.17, 0.21, { top: [0.76, 0.78], bevel: 0.036 }), c, [0, 1.655, 0.01]);
  b.add('helm', block(0.04, 0.034, 0.18, { bevel: 0.012 }), tint, [0, 1.744, 0.01]);
  b.piece('mask', 'head', [0, 1.6, -0.1], 0.79, 0.26, [0, 0.4, -1]);
  b.add('mask', block(0.18, 0.08, 0.07, { top: [1.05, 1], bevel: 0.02 }), deep, [0, 1.57, -0.09]);
  b.add('mask', block(0.18, 0.05, 0.05, { bevel: 0.014 }), DARK, [0, 1.632, -0.092]);
  b.add('mask', block(0.14, 0.022, 0.02, { bevel: 0.007 }), 0xffd9a0, [0, 1.632, -0.116], [0, 0, 0], true);
  b.extra = (r, dt, load) => {
    dropCell(r, load);
    weapon(r, dt, load);
    const e = 1 - Math.exp(-14 * dt);
    const brace = Math.max(r.w.fort, r.w.siege, r.w.slam, r.landT < 0.5 ? r.landed * 0.8 : 0, r.air * 0.3);
    r.aux.brace = (r.aux.brace ?? 0) + (brace - (r.aux.brace ?? 0)) * e;
    for (const s of [1, -1]) {
      const n = s > 0 ? 'R' : 'L';
      r.bones['spur' + n].rotation.x = -0.95 * r.aux.brace;
      // Heavy plates lag behind the body
      r.bones['skirt' + n].rotation.set(-r.vel.z * 0.03, 0, s * (0.05 + Math.max(0, r.dip[0]) * -0.8 + 0.25 * r.air));
      r.bones['shoulder' + n].rotation.z = s * (r.dip[0] * 0.6 - r.w.fort * 0.12);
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
  const d: Dims = { ...FRAME, hip: [0.14, 0.98, 0], shoulder: [0.28, 1.43, 0], arm: [0.31, 0.32], hands: [[0.33, 1.12, -0.13], [0.02, 1.14, -0.4]] };
  const b = new Body(
    d,
    { stride: 1.08, lift: 0.4, stance: 0.24, crouch: 0.13, prowl: 0.16, hunch: 0.38, bob: 0.02, rock: 0.035, thud: 0, lean: 1.2, swagger: 0.14, heft: 0.09, drift: 0, prone: 0.8 },
    1.62, 0.1,
  );
  frame(b, d, 0.85, seam, fire, 1);
  const [hx, sx] = [0.14, 0.28];
  b.pair('boot*', () => block(0.085, 0.08, 0.3, { top: [0.8, 0.4], shift: [0, 0.08], bevel: 0.016 }), ink, [hx, -0.02, -0.07]);
  b.pair('boot*', () => block(0.1, 0.08, 0.1, { top: [0.9, 0.9], bevel: 0.018 }), shell, [hx, 0.045, 0.02]);
  b.pair('boot*', () => block(0.03, 0.04, 0.1, { top: [1, 0.5], bevel: 0.008 }), c, [hx, -0.035, 0.11]);
  b.jet('foot', 'boot*', [hx, -0.04, 0.05], 0.65, fire, -0.15);
  b.piece('greave*', 'shin*', [hx, 0.3, 0], 0.42, 0.76);
  b.pair('greave*', () => block(0.095, 0.34, 0.115, { top: [1.25, 1.2], shift: [0, -0.01], bevel: 0.024 }), shell, [hx, 0.29, 0]);
  b.pair('greave*', () => block(0.06, 0.28, 0.05, { top: [0.4, 0.3], shift: [0, -0.02], bevel: 0.012 }), c, [hx, 0.49, -0.075]);
  b.pair('greave*', () => plate([[0, -0.12], [0.03, 0.1], [0.15, 0.24], [0.08, 0]], 0.018).rotateY(-Math.PI / 2), c, [hx + 0.005, 0.36, 0.05]);
  b.pair('greave*', () => block(0.012, 0.25, 0.028, { bevel: 0.003 }), seam, [hx + 0.054, 0.3, -0.02], [0, 0, -0.04], true);
  b.piece('cuisse*', 'leg*', [hx, 0.74, 0], 0.46, 0.48);
  b.pair('cuisse*', () => block(0.115, 0.31, 0.135, { top: [1.2, 1.15], shift: [0.012, 0], bevel: 0.026 }), shell, [hx + 0.008, 0.77, -0.012]);
  b.pair('cuisse*', () => block(0.022, 0.25, 0.08, { top: [1, 0.3], bevel: 0.008 }), c, [hx + 0.076, 0.74, 0], [0, 0, -0.05]);
  for (const [y, w] of [[1.16, 0.19], [1.11, 0.16], [1.06, 0.14]]) b.add('chestplate', block(w, 0.04, 0.045, { top: [1.15, 1], bevel: 0.01 }), shell, [0, y, -0.165 + (1.16 - y) * 0.3], [-0.12, 0, 0]);
  b.pair('belt', () => block(0.036, 0.19, 0.14, { top: [1, 0.6], bevel: 0.01 }), shell, [0.19, 0.95, 0.02], [0, 0, 0.22]);
  b.add('belt', block(0.07, 0.17, 0.03, { top: [1.7, 1], bevel: 0.01 }), c, [0, 0.95, -0.095]);
  b.piece('spine', 'chest', [0, 1.3, 0.14], 0.4, 0.2, [0, 0.4, 1]);
  b.add('spine', block(0.3, 0.34, 0.075, { top: [1.4, 0.9], bevel: 0.024 }), shell, [0, 1.32, 0.15]);
  b.piece('shoulder*', 'arm*', [sx, 1.45, 0], 0.58, 0.87, [1, 0.6, 0.2]);
  b.pair('shoulder*', () => block(0.12, 0.13, 0.2, { top: [0.4, 0.6], shift: [0.035, 0.06], bevel: 0.024 }), tint, [sx + 0.045, 1.49, 0], [0, 0, 0.1]);
  b.pair('shoulder*', () => block(0.085, 0.13, 0.13, { bevel: 0.02, marks: { right: ['claw', 0.1], left: ['claw', 0.1] } }), shell, [sx + 0.045, 1.35, 0], [0, 0, 0.06]);
  b.piece('vambrace*', 'fore*', [sx, 1.0, 0], 0.6, 0.58, [1, 0, -0.6]);
  b.pair('vambrace*', () => block(0.08, 0.24, 0.1, { top: [1.2, 1.2], bevel: 0.02 }), shell, [sx + 0.004, 0.98, 0]);
  b.pair('vambrace*', () => plate([[0, -0.1], [0.03, 0.12], [0.17, 0.34], [0.09, 0.02]], 0.02).rotateY(-Math.PI / 2), c, [sx + 0.012, 1.0, 0.04]);
  b.piece('chestplate', 'chest', [0, 1.3, -0.12], 0.68, 0.36, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.2, 0.16, 0.1, { top: [1.45, 1.1], bevel: 0.024 }), ink, [0, 1.12, -0.095]);
  b.add('chestplate', block(0.3, 0.28, 0.12, { top: [1.6, 0.8], bevel: 0.032 }), shell, [0, 1.33, -0.135]);
  b.pair('chestplate', () => block(0.02, 0.24, 0.016, { bevel: 0.004 }), seam, [0.08, 1.31, -0.195], [-0.07, 0, -0.42], true);
  b.add('chestplate', block(0.07, 0.17, 0.03, { top: [2, 1], bevel: 0.01 }), c, [0, 1.38, -0.192], [-0.07, 0, 0]);
  b.piece('unit', 'chest', [0, 1.4, 0.19], 0.64, 0, [0, 0.7, 1]);
  b.add('unit', block(0.17, 0.24, 0.07, { top: [1.2, 0.8], bevel: 0.02 }), ink, [0, 1.38, 0.21]);
  b.pair('unit', () => block(0.012, 0.18, 0.014, { bevel: 0.003 }), seam, [0.05, 1.38, 0.248], [0, 0, 0.15], true);
  for (const x of [0.07, -0.07]) b.jet('back', 'unit', [x, 1.26, 0.25], 0.85, fire, -0.75);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('tail' + n, 'unit', [s * 0.12, 1.46, 0.2], { loose: true });
    b.add('tail' + n, plate(flip(s, [[-0.035, 0.06], [0.07, 0.045], [0.14, -0.42], [0.08, -0.92], [0.01, -0.47]]), 0.024), shell, [s * 0.12, 1.46, 0.225]);
    b.add('tail' + n, plate(flip(s, [[0.085, -0.38], [0.14, -0.44], [0.085, -0.9], [0.065, -0.66]]), 0.036), tint, [s * 0.12, 1.46, 0.225]);
    b.add('tail' + n, block(0.013, 0.34, 0.032, { bevel: 0.004 }), seam, [s * 0.15, 1.24, 0.225], [0, 0, s * 0.12], true);
    b.joint('tip' + n, 'unit', [s * 0.045, 1.42, 0.21], { loose: true });
    b.add('tip' + n, plate(flip(s, [[-0.025, 0.04], [0.04, 0.04], [0.065, -0.38], [0.015, -0.74], [-0.015, -0.38]]), 0.02), ink, [s * 0.045, 1.42, 0.25]);
  }
  const weapon = scattergun(b, tint, c, shell, ink);
  // Hood: a peaked cowl, then a blade of a mask with two bright eyes
  b.piece('helm', 'head', [0, 1.65, 0.02], 0.73, 0, [0, 1, 0.5]);
  b.add('helm', block(0.18, 0.115, 0.23, { top: [0.35, 0.72], shift: [0, 0.04], bevel: 0.024 }), shell, [0, 1.715, 0.01], [-0.12, 0, 0]);
  b.pair('helm', () => block(0.03, 0.16, 0.19, { top: [0.75, 0.85], bevel: 0.01 }), shell, [0.08, 1.63, 0.02], [0, 0, 0.1]);
  b.add('helm', block(0.022, 0.055, 0.24, { top: [0.6, 0.5], shift: [0, 0.12], bevel: 0.008 }), tint, [0, 1.77, 0.06], [-0.2, 0, 0]);
  b.piece('mask', 'head', [0, 1.6, -0.08], 0.79, 0.28, [0, 0.4, -1]);
  b.add('mask', block(0.08, 0.14, 0.05, { top: [1.6, 1.2], bevel: 0.015 }), ink, [0, 1.6, -0.072]);
  b.pair('mask', () => block(0.04, 0.016, 0.014, { bevel: 0.004 }), seam, [0.031, 1.625, -0.101], [0, 0, 0.32], true);
  b.extra = (r, dt, load) => {
    weapon(r, dt, load);
    const drag = Math.min(1.35, 0.1 + Math.max(0, r.vel.z) * 0.06 + Math.max(0, -r.vel.y) * 0.05 + r.w.dash * 0.6 + r.w.brake * 0.5);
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
  const d: Dims = { ...FRAME, hip: [0.16, 0.97, 0], shoulder: [0.31, 1.42, 0], hands: [[0.37, 1.13, -0.12], [-0.27, 1.14, -0.44]] };
  const b = new Body(
    d,
    { stride: 1.25, lift: 0.28, stance: 0.27, crouch: 0.1, prowl: 0, hunch: 0.02, bob: 0.05, rock: 0.04, thud: 0, lean: 0.85, swagger: 0.07, heft: 0.15, drift: 0.035, prone: 0.45 },
    1.6, 0.13,
  );
  frame(b, d, 1.05, light, fire, 1.1);
  const [hx, sx] = [0.16, 0.31];
  b.pair('boot*', () => block(0.14, 0.11, 0.28, { top: [0.72, 0.6], shift: [0, 0.03], bevel: 0.036 }), shell, [hx, -0.018, -0.035]);
  b.pair('boot*', () => block(0.12, 0.025, 0.22, { bevel: 0.009 }), light, [hx, -0.068, -0.025], [0, 0, 0], true);
  b.jet('foot', 'boot*', [hx, -0.065, 0], 0.7, fire);
  b.piece('greave*', 'shin*', [hx, 0.3, 0], 0.42, 0.74);
  b.pair('greave*', () => tube(0.066, 0.095, 0.32, 10), c, [hx, 0.29, 0]);
  b.pair('greave*', () => ball(0.076, 1).scale(1, 1.1, 0.8), shell, [hx, 0.5, -0.045]);
  b.pair('greave*', () => hoop(0.1, 0.011, 18).rotateX(Math.PI / 2), light, [hx, 0.22, 0], [0, 0, 0], true);
  b.piece('cuisse*', 'leg*', [hx, 0.74, 0], 0.46, 0.46);
  b.pair('cuisse*', () => tube(0.083, 0.108, 0.29, 10), c, [hx + 0.006, 0.76, -0.004]);
  b.pair('cuisse*', () => tube(0.1, 0.105, 0.05, 10), shell, [hx + 0.006, 0.72, -0.004]);
  b.pair('boot*', () => hoop(0.066, 0.014, 18).rotateX(Math.PI / 2), c, [hx, 0.062, 0]);
  b.pair('cuisse*', () => block(0.035, 0.18, 0.11, { top: [1, 0.7], bevel: 0.013 }), deep, [hx + 0.1, 0.77, 0]);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('petal' + n, 'belt', [s * 0.2, 1.0, 0.02], { loose: true });
    b.add('petal' + n, block(0.036, 0.25, 0.22, { top: [1, 0.75], bevel: 0.016, marks: { right: ['orbit', 0.13, 0, -0.01], left: ['orbit', 0.13, 0, -0.01] } }), c, [s * 0.3, 0.94, 0.02], [0, 0, s * 0.2]);
    b.add('petal' + n, chip(0.02, 0.012, 0.15), light, [s * 0.297, 1.035, 0.02], [0, 0, s * 0.2], true);
  }
  b.piece('spine', 'chest', [0, 1.3, 0.14], 0.4, 0.2, [0, 0.4, 1]);
  b.add('spine', block(0.36, 0.36, 0.1, { top: [1.2, 0.85], bevel: 0.042 }), shell, [0, 1.32, 0.16]);
  b.add('spine', barrel(0.066, 0.055, 0.07, 10), DARK, [0, 1.36, 0.235]);
  b.add('spine', hoop(0.085, 0.014, 22), c, [0, 1.36, 0.215]);
  b.pair('spine', () => block(0.07, 0.24, 0.05, { top: [1.1, 0.8], bevel: 0.016 }), c, [0.145, 1.34, 0.205]);
  for (const y of [1.17, 1.2, 1.23]) b.add('spine', chip(0.12, 0.012, 0.02), STEEL, [0, y, 0.207]);
  b.piece('shoulder*', 'arm*', [sx, 1.43, 0], 0.58, 0.87, [1, 0.6, 0.2]);
  b.pair('shoulder*', () => ball(0.108, 2).scale(1, 0.95, 1.05), c, [sx + 0.045, 1.44, 0]);
  b.pair('shoulder*', () => hoop(0.11, 0.014, 20).rotateX(Math.PI / 2), tint, [sx + 0.045, 1.405, 0]);
  b.piece('vambrace*', 'fore*', [sx, 1.0, 0], 0.6, 0.56, [1, 0, -0.6]);
  b.pair('vambrace*', () => tube(0.052, 0.068, 0.24, 10), shell, [sx, 0.985, 0]);
  b.pair('vambrace*', () => hoop(0.07, 0.014, 16).rotateX(Math.PI / 2), c, [sx, 0.895, 0]);
  b.pair('vambrace*', () => hoop(0.068, 0.007, 16).rotateX(Math.PI / 2), light, [sx, 1.02, 0], [0, 0, 0], true);
  b.piece('chestplate', 'chest', [0, 1.3, -0.12], 0.68, 0.36, [0.15, 0.25, -1]);
  b.add('chestplate', block(0.25, 0.16, 0.12, { top: [1.3, 1.1], bevel: 0.035 }), shell, [0, 1.12, -0.09]);
  b.add('chestplate', block(0.38, 0.32, 0.15, { top: [1.3, 0.8], bevel: 0.058 }), shell, [0, 1.32, -0.135]);
  b.pair('chestplate', () => block(0.17, 0.26, 0.07, { top: [1.25, 0.8], shift: [0.03, 0.015], bevel: 0.026 }), c, [0.115, 1.34, -0.195], [0, -0.2, 0]);
  b.add('chestplate', block(0.02, 0.22, 0.02, { bevel: 0.006 }), tint, [0, 1.34, -0.225], [0, 0, 0], true);
  b.piece('unit', 'chest', [0, 1.4, 0.3], 0.64, 0, [0, 0.7, 1]);
  b.add('unit', ball(0.055, 1), light, [0, 1.38, 0.3], [0, 0, 0], true);
  b.jet('back', 'unit', [0, 1.3, 0.32], 0.8, fire, -0.4);
  b.joint('ring', 'unit', [0, 1.4, 0.35], { loose: true });
  b.add('ring', hoop(0.44, 0.03, 40), shell, [0, 1.4, 0.35]);
  b.add('ring', hoop(0.402, 0.013, 40), light, [0, 1.4, 0.35], [0, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add('ring', block(0.2, 0.095, 0.1, { top: [0.75, 0.85], bevel: 0.022 }), i ? c : tint, [-Math.sin(a) * 0.45, 1.4 + Math.cos(a) * 0.45, 0.35], [0, 0, a]);
  }
  const weapon = cutter(b, tint, c, shell, light);
  b.piece('helm', 'head', [0, 1.65, 0.02], 0.73, 0, [0, 1, 0.5]);
  b.add('helm', ball(0.12, 2).scale(0.92, 0.98, 1), c, [0, 1.65, 0.015]);
  b.pair('helm', () => tube(0.038, 0.038, 0.034, 10), tint, [0.104, 1.63, 0.02], [0, 0, Math.PI / 2]);
  // A dark face with one round lens, set to the side
  b.piece('mask', 'head', [0, 1.61, -0.09], 0.79, 0.26, [0, 0.4, -1]);
  b.add('mask', ball(0.09, 2).scale(1, 1.05, 0.6), DARK, [0, 1.615, -0.062]);
  b.add('mask', tube(0.028, 0.028, 0.02, 12), light, [0.028, 1.635, -0.113], [Math.PI / 2, 0, 0], true);
  b.pair('mask', () => tube(0.009, 0.009, 0.014, 8), light, [0.021, 1.585, -0.109], [Math.PI / 2, 0, 0], true);
  b.extra = (r, dt, load) => {
    const w = r.w;
    weapon(r, dt, load);
    // Turns lazily, and winds up when it fires or leaves the ground. It leans against the body, like a top
    const ring = r.bones.ring;
    const pull = Math.max(w.field, w.lob);
    const drift = Math.max(w.glide, w.float, w.cruise);
    r.aux.spin = ((r.aux.spin ?? 0) + dt * (0.7 + 7 * Math.exp(-r.calm * 2) + 6 * r.air + 14 * pull)) % (Math.PI * 2);
    const e = 1 - Math.exp(-5 * dt);
    const lay = drift * -1.2 + pull * -1.2 + THREE.MathUtils.clamp(r.vel.z * 0.03, -0.3, 0.4) + Math.sin(r.at * 0.9) * 0.05;
    r.aux.lay = (r.aux.lay ?? 0) + (lay - (r.aux.lay ?? 0)) * e;
    r.aux.roll = (r.aux.roll ?? 0) + (r.vel.x * -0.03 - (r.aux.roll ?? 0)) * e;
    ring.rotation.set(r.aux.lay, r.aux.roll, r.aux.spin, 'XYZ');
    ring.position.copy(r.rest.ring);
    ring.position.y += Math.sin(r.at * 1.7) * 0.03 + drift * 0.2;
    ring.position.z += drift * -0.12;
    for (const s of [1, -1]) {
      const p = r.bones[s > 0 ? 'petalR' : 'petalL'];
      p.position.copy(r.rest[p.name]);
      p.position.y += Math.sin(r.at * 1.9 + s) * 0.02 + r.air * 0.05;
      p.position.x += s * (0.02 + r.air * 0.08 + pull * 0.12);
      p.rotation.set(-r.vel.z * 0.02, 0, s * (0.05 + r.air * 0.4 + pull * 0.5));
    }
  };
  return b;
}

/** The magazine slides out under the gun, is gone, and comes back full. */
function dropCell(r: Rig, load: Reloading) {
  const { mag } = r.bones;
  mag.position.copy(r.rest.mag);
  mag.position.y -= load.out * 0.22 * r.style.reach;
  mag.scale.setScalar(load.shown ? 1 : 0.0001);
}

const MAKE: Record<SuitId, (tint: number) => Body> = { marine, kestrel, bastion, wraith, gyre };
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
  const avatar = assemble(body, baked);
  avatar.userData.tint = tint;
  return avatar;
}

export function disposeAvatar(avatar: THREE.Object3D) {
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.shared) m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  });
  const rig = avatar.userData.rig as Rig | undefined;
  rig?.skeleton.dispose();
  // The person inside is a character of their own
  if (rig?.pilot) disposeAvatar(rig.pilot);
}

/** Makes an avatar see-through: for the local player's own cloak, or as much as asked, from 1 for solid down to 0. */
export function setGhost(avatar: THREE.Object3D, on: boolean | number) {
  const most = on === true ? 0.25 : on === false ? 1 : on;
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    const solid = (mat.userData.solid ??= { opacity: mat.opacity, transparent: mat.transparent }) as { opacity: number; transparent: boolean };
    const transparent = most < 1 || solid.transparent;
    mat.opacity = Math.min(solid.opacity, most);
    if (mat.transparent === transparent) return;
    mat.transparent = transparent;
    mat.needsUpdate = true;
  });
}

/**
 * What others see of a cloaked suit: thin light that ripples along its edges. It moves with the bones of `avatar`, which
 * stays hidden, and has no outline, shadow or lamps.
 */
export function makeShimmer(avatar: THREE.Object3D): THREE.SkinnedMesh {
  const body = avatar.children.find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh;
  const mat = new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 }, time: { value: 0 } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vRest, vN, vEye;
      void main(){
        vRest = position;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 at = modelViewMatrix * vec4(transformed, 1.);
        vN = normalMatrix * objectNormal;
        vEye = -at.xyz;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      uniform float strength, time;
      varying vec3 vRest, vN, vEye;
      void main(){
        float edge = 1. - abs(dot(normalize(vN), normalize(vEye)));
        // Two slow waves that never line up, so it looks like heat in the air and not like a pattern
        float wave = sin(vRest.y * 9. + vRest.x * 5. - time * 5.) * sin(vRest.y * 4. - vRest.z * 6. + time * 3.1);
        // Up close only its edges, so its parts do not show through each other; far away edges are too thin to see
        float fill = mix(.05, .2, smoothstep(5., 25., length(vEye)));
        float lit = mix(fill, 1., edge * edge * edge) * (.35 + .65 * smoothstep(-.3, .8, wave));
        gl_FragColor = vec4(mix(vec3(.45, .3, .95), vec3(.85, .85, 1.), edge), lit * strength);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const m = new THREE.SkinnedMesh(body.geometry, mat);
  m.bind(body.skeleton, new THREE.Matrix4());
  m.boundingSphere = body.boundingSphere;
  m.visible = false;
  return m;
}

/**
 * How clearly a cloaked suit shows, 0 to 1: more when it is near (metres) or moves fast (metres a second). Something to
 * notice as it goes past, never a shape to aim at: only a Kestrel close by sees that.
 */
export const shimmerAt = (away: number, speed: number) =>
  (0.07 + 0.22 * Math.min(1, speed / 16)) * (0.25 + 0.75 * (1 - THREE.MathUtils.smoothstep(away, 4, 24)));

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

/** The bubble of someone who cannot be hurt yet is plain to see. Fortify has plates of its own and needs only a breath of it. */
export function showShield(shield: THREE.Mesh, on: boolean, safe: boolean) {
  shield.visible = on;
  (shield.material as THREE.MeshBasicMaterial).opacity = safe ? 0.22 : 0.06;
}

/** Makes a shield cover whoever is inside it. */
export function fitShield(shield: THREE.Mesh, suit: SuitId) {
  const [half, tall] = HITBOX[suit];
  shield.scale.set((half + 0.62) / 1.1, tall / 2.35, (half + 0.62) / 1.1);
  shield.position.y = tall * 0.5;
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
  add(new THREE.CylinderGeometry(radius, radius, height, 48, 1, true).translate(0, height / 2, 0), 0.025);
  g.userData.rings = Array.from({ length: 4 }, () => add(new THREE.TorusGeometry(radius, 0.035, 4, 64).rotateX(Math.PI / 2), 0.6));
  return g;
}
