import * as THREE from 'three';
import { SUITS, type SuitId } from './suits';
import { assemble, ball, barrel, block, Body, hoop, plate, skin, tube, type Baked, type Rig } from './rig';

interface PartOpts {
  emissive?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  metal?: number;
}

function part(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  o: PartOpts = {},
) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: o.metal ? 0.35 : 0.8,
    metalness: o.metal ?? 0.1,
    emissive: o.emissive ?? 0x000000,
    emissiveIntensity: o.emissive ? 2 : 0,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  m.castShadow = true;
  g.add(m);
  return m;
}

// ---- characters. Everything is placed as they stand at rest, facing -Z with their feet at the origin.

const DARK = 0x1b1f27;
const STEEL = 0x5c6675;
const WHITE = 0xdfe6ee;

function marine(tint: number): Body {
  const b = new Body(
    { hip: [0.11, 0.93, 0], leg: [0.42, 0.42, 0.09], bend: 1, chest: 1.05, neck: 1.52, shoulder: [0.21, 1.43, 0], arm: [0.28, 0.27], hands: [[0.15, 1.24, -0.17], [0.07, 1.27, -0.42]] },
    { stride: 0.95, lift: 0.2, stance: 0.13, crouch: 0.035, hunch: 0.12, bob: 0.03, fly: 0.3 },
  );
  const cloth = 0x4d573f;
  const plateCol = 0x353d33;
  const strap = 0x23261f;
  // Legs: trousers, knee pads, boots
  b.pair('leg*', () => tube(0.075, 0.1, 0.44, 8), cloth, [0.11, 0.72, 0]);
  b.pair('leg*', () => block(0.05, 0.17, 0.13), strap, [0.2, 0.74, 0.01]);
  b.pair('shin*', () => tube(0.06, 0.078, 0.36, 8), cloth, [0.11, 0.32, 0.01]);
  b.pair('shin*', () => block(0.13, 0.14, 0.07, { top: [0.8, 0.7] }), plateCol, [0.11, 0.5, -0.06]);
  b.pair('shin*', () => tube(0.075, 0.08, 0.17, 8), strap, [0.11, 0.17, 0.01]);
  b.pair('foot*', () => block(0.12, 0.1, 0.29, { top: [0.85, 0.72], shift: [0, 0.03] }), strap, [0.11, 0.052, -0.05]);
  // Hips and belt
  b.add('hips', block(0.31, 0.2, 0.22, { top: [1, 1] }), cloth, [0, 0.96, 0]);
  b.add('hips', block(0.35, 0.07, 0.25), strap, [0, 1.05, 0]);
  b.pair('hips', () => block(0.08, 0.11, 0.08), 0x5a5340, [0.13, 1.0, -0.13]);
  // Torso: jacket, plate carrier, pouches, radio pack
  b.add('chest', block(0.33, 0.4, 0.21, { top: [1.18, 1.1] }), cloth, [0, 1.27, 0]);
  b.add('chest', block(0.33, 0.33, 0.1, { top: [0.86, 0.8], bevel: 0.035 }), plateCol, [0, 1.3, -0.13]);
  b.add('chest', block(0.33, 0.35, 0.08, { bevel: 0.03 }), plateCol, [0, 1.29, 0.13]);
  for (const x of [-0.1, 0, 0.1]) b.add('chest', block(0.085, 0.12, 0.06), strap, [x, 1.19, -0.2]);
  b.add('chest', block(0.26, 0.32, 0.14, { top: [0.85, 0.8] }), 0x434a38, [0, 1.31, 0.23]);
  b.add('chest', tube(0.008, 0.006, 0.42, 5), DARK, [-0.12, 1.62, 0.24], [0.12, 0, 0]);
  b.add('chest', block(0.1, 0.05, 0.02), tint, [0.09, 1.39, -0.19], [0, 0, 0], true);
  b.add('chest', tube(0.07, 0.065, 0.12, 8), 0xa87b5c, [0, 1.52, 0]);
  // Arms: tinted shoulder guards mark whose side they are on
  b.pair('arm*', () => tube(0.058, 0.072, 0.29, 8), cloth, [0.23, 1.3, 0]);
  b.pair('arm*', () => block(0.13, 0.15, 0.18, { top: [0.72, 0.8], shift: [0, 0] }), tint, [0.255, 1.4, 0], [0, 0, 0.12]);
  b.pair('fore*', () => tube(0.045, 0.058, 0.22, 8), cloth, [0.22, 1.05, 0]);
  b.pair('fore*', () => block(0.085, 0.11, 0.09), strap, [0.215, 0.89, 0]);
  // Head: helmet with a brim, goggles and headset
  b.add('head', block(0.18, 0.2, 0.2, { top: [0.95, 0.95], bevel: 0.05 }), 0xb98a68, [0, 1.62, -0.005]);
  b.add('head', ball(0.155, 2).scale(1, 0.85, 1.12), plateCol, [0, 1.7, 0.01]);
  b.add('head', block(0.25, 0.035, 0.12, { bevel: 0.015 }), plateCol, [0, 1.685, -0.15], [-0.12, 0, 0]);
  b.add('head', block(0.2, 0.065, 0.05, { bevel: 0.02 }), DARK, [0, 1.635, -0.105]);
  b.add('head', block(0.15, 0.028, 0.012, { bevel: 0.005 }), 0xffc46b, [0, 1.638, -0.135], [0, 0, 0], true);
  b.pair('head', () => tube(0.045, 0.045, 0.05, 8), strap, [0.135, 1.62, 0.02], [0, 0, Math.PI / 2]);
  b.add('head', block(0.05, 0.03, 0.3, { bevel: 0.012 }), tint, [0, 1.835, 0.02]);
  // Carbine
  b.add('aim', block(0.055, 0.1, 0.36), 0x2f343c, [0.13, 1.32, -0.3]);
  b.add('aim', block(0.05, 0.11, 0.2, { top: [1, 0.8] }), DARK, [0.13, 1.29, -0.02]);
  b.add('aim', barrel(0.016, 0.02, 0.36, 6), STEEL, [0.13, 1.335, -0.64]);
  b.add('aim', barrel(0.028, 0.028, 0.1, 6), DARK, [0.13, 1.335, -0.8]);
  b.add('aim', block(0.04, 0.17, 0.075), DARK, [0.13, 1.2, -0.29], [0.2, 0, 0]);
  b.add('aim', block(0.035, 0.05, 0.13), DARK, [0.13, 1.4, -0.27]);
  return b;
}

/** Slim jet fighter of a suit: beaked helmet, swept wings that fold away on the ground, thrusters on the back and calves. */
function kestrel(tint: number): Body {
  const c = SUITS.kestrel.color;
  const deep = 0x1769a8;
  const b = new Body(
    { hip: [0.13, 1.03, 0], leg: [0.47, 0.46, 0.1], bend: 1, chest: 1.17, neck: 1.66, shoulder: [0.31, 1.55, 0], arm: [0.31, 0.3], hands: [[0.25, 1.3, -0.14], [0.12, 1.35, -0.42]] },
    { stride: 1.05, lift: 0.22, stance: 0.14, crouch: 0.05, hunch: 0.08, bob: 0.03, fly: 0.52 },
  );
  // Legs: slim thighs, calves that hold thrusters, pointed toes
  b.pair('leg*', () => tube(0.07, 0.095, 0.4, 8), DARK, [0.13, 0.82, 0]);
  b.pair('leg*', () => block(0.17, 0.36, 0.17, { top: [1.15, 1.1], shift: [0.02, 0], bevel: 0.04 }), c, [0.145, 0.84, -0.03]);
  b.pair('shin*', () => ball(0.075, 1), STEEL, [0.13, 0.56, -0.01]);
  b.pair('shin*', () => block(0.13, 0.17, 0.09, { top: [0.6, 0.5], shift: [0, 0.03] }), WHITE, [0.13, 0.6, -0.075]);
  b.pair('shin*', () => block(0.13, 0.4, 0.13, { top: [1.25, 1.25], shift: [0, -0.01], bevel: 0.035 }), c, [0.13, 0.32, -0.015]);
  b.pair('shin*', () => tube(0.055, 0.075, 0.26, 8), DARK, [0.13, 0.36, 0.115]);
  b.pair('foot*', () => block(0.12, 0.1, 0.32, { top: [0.75, 0.55], shift: [0, 0.06] }), deep, [0.13, 0.055, -0.06]);
  b.pair('foot*', () => block(0.05, 0.05, 0.12), DARK, [0.13, 0.05, 0.13]);
  // Hips and waist
  b.add('hips', block(0.3, 0.17, 0.22, { top: [0.85, 0.9] }), DARK, [0, 1.04, 0]);
  b.pair('hips', () => block(0.09, 0.22, 0.24, { top: [0.8, 0.8], shift: [-0.02, 0] }), WHITE, [0.2, 1.03, 0], [0, 0, 0.16]);
  b.add('chest', block(0.24, 0.2, 0.2, { top: [1.15, 1.1] }), DARK, [0, 1.2, 0.01]);
  // Chest: a keel down the front with air intakes either side
  b.add('chest', block(0.36, 0.38, 0.27, { top: [1.4, 1], shift: [0, 0.01], bevel: 0.05 }), c, [0, 1.44, 0]);
  b.add('chest', block(0.16, 0.34, 0.12, { top: [1.5, 0.7], shift: [0, 0.03], bevel: 0.035 }), WHITE, [0, 1.43, -0.15]);
  b.pair('chest', () => block(0.11, 0.13, 0.12, { bevel: 0.02 }), DARK, [0.185, 1.5, -0.13]);
  b.pair('chest', () => block(0.08, 0.025, 0.02, { bevel: 0.005 }), 0x9beaff, [0.185, 1.5, -0.195], [0, 0, 0], true);
  b.add('chest', block(0.07, 0.07, 0.02, { bevel: 0.02 }), tint, [0, 1.47, -0.205], [0, 0, 0], true);
  b.add('chest', tube(0.08, 0.07, 0.1, 8), DARK, [0, 1.66, 0.01]);
  // Engines
  b.add('chest', block(0.3, 0.36, 0.16, { top: [0.8, 0.8], bevel: 0.04 }), deep, [0, 1.46, 0.2]);
  b.pair('chest', () => tube(0.075, 0.095, 0.42, 10), DARK, [0.15, 1.35, 0.27], [-0.25, 0, 0]);
  b.pair('chest', () => tube(0.1, 0.08, 0.08, 10), STEEL, [0.15, 1.13, 0.325], [-0.25, 0, 0]);
  // Wings, on their own joints so they can fold
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    b.joint('wing' + n, 'chest', [s * 0.16, 1.56, 0.26]);
    const flip = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [x * s, y]);
    b.add('wing' + n, plate(flip([[0, -0.1], [0.12, 0.1], [0.52, 0.28], [0.95, 0.56], [0.74, 0.14], [0.4, -0.12]]), 0.05), c, [s * 0.16, 1.56, 0.27]);
    b.add('wing' + n, plate(flip([[0.06, -0.14], [0.36, -0.14], [0.62, -0.02], [0.42, -0.3], [0.18, -0.32]]), 0.04), WHITE, [s * 0.16, 1.56, 0.3]);
    b.add('wing' + n, plate(flip([[0.61, 0.23], [0.97, 0.59], [0.8, 0.23]]), 0.075), tint, [s * 0.16, 1.56, 0.27]);
    b.add('wing' + n, ball(0.075, 1), STEEL, [s * 0.17, 1.56, 0.26]);
  }
  // Arms
  b.pair('arm*', () => tube(0.055, 0.065, 0.3, 8), DARK, [0.31, 1.4, 0]);
  b.pair('arm*', () => block(0.17, 0.2, 0.24, { top: [0.6, 0.75], shift: [-0.02, 0.02], bevel: 0.045 }), tint, [0.36, 1.57, 0], [0, 0, 0.2]);
  b.pair('fore*', () => block(0.11, 0.27, 0.12, { top: [1.15, 1.15], bevel: 0.03 }), c, [0.315, 1.1, 0]);
  b.pair('fore*', () => block(0.08, 0.1, 0.09), DARK, [0.31, 0.93, 0]);
  // Head: narrow, with a beak over the visor and a crest swept back
  b.add('head', block(0.2, 0.23, 0.24, { top: [0.8, 0.85], bevel: 0.05 }), c, [0, 1.79, 0.01]);
  b.add('head', block(0.15, 0.06, 0.2, { top: [0.7, 0.8], shift: [0, 0.03], bevel: 0.02 }), WHITE, [0, 1.865, -0.1], [-0.3, 0, 0]);
  b.add('head', block(0.21, 0.055, 0.07, { bevel: 0.02 }), 0xa9f1ff, [0, 1.8, -0.1], [0, 0, 0], true);
  b.add('head', block(0.13, 0.1, 0.1, { top: [1.2, 1.1], shift: [0, 0.02] }), DARK, [0, 1.71, -0.09]);
  b.add('head', block(0.04, 0.12, 0.34, { top: [0.6, 0.6], shift: [0, 0.14], bevel: 0.015 }), tint, [0, 1.93, 0.1], [-0.25, 0, 0]);
  // Pulse repeater: long and thin with a glowing rail
  b.add('aim', block(0.075, 0.14, 0.42, { bevel: 0.025 }), DARK, [0.25, 1.38, -0.28]);
  b.add('aim', block(0.09, 0.06, 0.5, { bevel: 0.02 }), WHITE, [0.25, 1.45, -0.36]);
  b.add('aim', block(0.03, 0.03, 0.62, { bevel: 0.01 }), 0x7fe3ff, [0.25, 1.4, -0.62], [0, 0, 0], true);
  for (const x of [0.22, 0.28]) b.add('aim', block(0.02, 0.07, 0.5, { bevel: 0.008 }), STEEL, [x, 1.4, -0.68]);
  b.add('aim', block(0.05, 0.14, 0.06), DARK, [0.25, 1.28, -0.14], [0.25, 0, 0]);
  b.add('aim', block(0.14, 0.05, 0.06), DARK, [0.18, 1.35, -0.42]);
  // Thrust
  for (const s of [1, -1]) {
    b.flame('chest', [s * 0.15, 1.1, 0.33], 0.95, 0x2a9dff, -0.45);
    b.flame('shin' + (s > 0 ? 'R' : 'L'), [s * 0.13, 0.24, 0.115], 0.5, 0x2a9dff, -0.25);
  }
  let open = 0;
  b.extra = (r, dt) => {
    open += (Math.max(r.fly, r.air * 0.75) - open) * (1 - Math.exp(-8 * dt));
    for (const s of [1, -1]) {
      const shake = Math.sin(r.at * 31 + s) * 0.02 * r.fly;
      r.bones[s > 0 ? 'wingR' : 'wingL'].rotation.set(0, s * (-1 + open * 0.85), s * (-0.2 + open * 0.12 + shake), 'YXZ');
    }
  };
  return b;
}

/** Walking bunker: head sunk between slab shoulders, a cannon for a right arm and a siege tube over the left. */
function bastion(tint: number): Body {
  const c = SUITS.bastion.color;
  const deep = 0xa84f1c;
  const b = new Body(
    { hip: [0.25, 1.0, 0], leg: [0.43, 0.42, 0.17], bend: 1, chest: 1.14, neck: 1.72, shoulder: [0.62, 1.62, 0], arm: [0.32, 0.34], hands: [[0.66, 1.3, -0.14], [-0.5, 1.2, -0.45]] },
    { stride: 1.05, lift: 0.16, stance: 0.29, crouch: 0.06, hunch: 0.1, bob: 0.045, fly: 0.2 },
  );
  // Legs like pillars
  b.pair('leg*', () => tube(0.13, 0.15, 0.4, 8), DARK, [0.25, 0.8, 0]);
  b.pair('leg*', () => block(0.3, 0.36, 0.33, { top: [1, 1], bevel: 0.06 }), c, [0.28, 0.82, -0.02]);
  b.pair('shin*', () => block(0.24, 0.2, 0.14, { top: [0.8, 0.6] }), STEEL, [0.25, 0.58, -0.16]);
  b.pair('shin*', () => block(0.36, 0.42, 0.4, { top: [0.78, 0.75], bevel: 0.06 }), c, [0.26, 0.36, 0]);
  b.pair('shin*', () => block(0.2, 0.24, 0.05), DARK, [0.26, 0.36, -0.2], [0.1, 0, 0]);
  b.pair('shin*', () => tube(0.09, 0.07, 0.16, 8), DARK, [0.26, 0.28, 0.21]);
  b.pair('foot*', () => block(0.37, 0.16, 0.5, { top: [0.8, 0.7], shift: [0, 0.04], bevel: 0.04 }), deep, [0.26, 0.085, -0.05]);
  b.pair('foot*', () => block(0.11, 0.08, 0.14, { bevel: 0.02 }), STEEL, [0.17, 0.045, -0.29]);
  b.pair('foot*', () => block(0.11, 0.08, 0.14, { bevel: 0.02 }), STEEL, [0.35, 0.045, -0.29]);
  // Hips
  b.add('hips', block(0.56, 0.22, 0.4, { bevel: 0.05 }), DARK, [0, 1.03, 0]);
  b.add('hips', block(0.24, 0.3, 0.12, { top: [1.3, 1] }), c, [0, 0.98, -0.2]);
  // Torso: wide barrel with a slab front and a grille
  b.add('chest', block(0.6, 0.24, 0.42, { top: [1.2, 1.1] }), DARK, [0, 1.22, 0]);
  b.add('chest', block(0.86, 0.5, 0.56, { top: [1.05, 0.86], bevel: 0.09 }), c, [0, 1.54, 0]);
  b.add('chest', block(0.6, 0.34, 0.14, { top: [1.15, 0.6], shift: [0, 0.05], bevel: 0.05 }), deep, [0, 1.54, -0.3]);
  for (const y of [1.44, 1.51, 1.58]) b.add('chest', block(0.3, 0.028, 0.03, { bevel: 0.008 }), 0xffb060, [0, y, -0.375 + (y - 1.44) * 0.22], [0, 0, 0], true);
  b.pair('chest', () => block(0.1, 0.1, 0.03), tint, [0.25, 1.62, -0.335], [0, 0, 0], true);
  // Collar that swallows the head
  b.add('chest', block(0.5, 0.14, 0.4, { top: [0.85, 0.85], bevel: 0.04 }), DARK, [0, 1.8, 0.03]);
  b.pair('chest', () => block(0.09, 0.2, 0.36, { top: [0.7, 0.8], bevel: 0.03 }), c, [0.25, 1.86, 0.02], [0, 0, -0.14]);
  // Reactor on the back
  b.add('chest', block(0.56, 0.56, 0.24, { top: [0.9, 0.8], bevel: 0.06 }), DARK, [0, 1.52, 0.36]);
  b.pair('chest', () => tube(0.07, 0.085, 0.3, 8), STEEL, [0.19, 1.86, 0.4], [0.25, 0, 0]);
  b.add('chest', block(0.3, 0.05, 0.03, { bevel: 0.01 }), 0xffa040, [0, 1.6, 0.485], [0, 0, 0], true);
  b.add('chest', block(0.3, 0.05, 0.03, { bevel: 0.01 }), 0xffa040, [0, 1.48, 0.495], [0, 0, 0], true);
  // Shoulders: tilted slabs edged in the player's colour
  b.pair('chest', () => block(0.42, 0.4, 0.62, { top: [0.72, 0.8], shift: [-0.05, 0], bevel: 0.07 }), c, [0.68, 1.72, 0], [0, 0, -0.14]);
  b.pair('chest', () => block(0.44, 0.1, 0.64, { bevel: 0.03 }), tint, [0.71, 1.57, 0], [0, 0, -0.14]);
  // Arms
  b.pair('arm*', () => tube(0.1, 0.12, 0.32, 8), DARK, [0.62, 1.46, 0]);
  b.add('foreL', block(0.26, 0.34, 0.28, { top: [0.8, 0.8], bevel: 0.05 }), c, [-0.62, 1.1, 0]);
  b.add('foreL', block(0.22, 0.17, 0.22, { bevel: 0.04 }), STEEL, [-0.62, 0.9, 0]);
  b.add('foreR', tube(0.1, 0.12, 0.26, 8), DARK, [0.62, 1.16, 0]);
  // Autocannon in place of the right hand: three barrels in a drum
  b.add('aim', block(0.32, 0.32, 0.46, { bevel: 0.06 }), c, [0.66, 1.32, -0.3]);
  b.add('aim', barrel(0.15, 0.16, 0.14, 10), DARK, [0.66, 1.32, -0.58]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.52;
    b.add('aim', barrel(0.042, 0.042, 0.42, 7), STEEL, [0.66 + Math.cos(a) * 0.08, 1.32 + Math.sin(a) * 0.08, -0.82]);
  }
  b.add('aim', barrel(0.14, 0.14, 0.05, 10), DARK, [0.66, 1.32, -0.92]);
  b.add('aim', block(0.2, 0.26, 0.26, { bevel: 0.04 }), DARK, [0.9, 1.3, -0.22]);
  // Siege tube
  b.add('chest', barrel(0.13, 0.13, 0.86, 10), DARK, [-0.56, 2.06, 0.02]);
  b.add('chest', barrel(0.165, 0.15, 0.2, 10), c, [-0.56, 2.06, -0.4]);
  b.add('chest', barrel(0.1, 0.1, 0.02, 10), 0xffa040, [-0.56, 2.06, -0.505], [0, 0, 0], true);
  b.add('chest', block(0.16, 0.16, 0.3), STEEL, [-0.56, 1.93, 0.06]);
  // Head: a low dome with one slot
  b.add('head', block(0.3, 0.24, 0.3, { top: [0.72, 0.75], bevel: 0.06 }), c, [0, 1.95, -0.05]);
  b.add('head', block(0.26, 0.055, 0.06, { bevel: 0.015 }), 0xffd9a0, [0, 1.95, -0.185], [0, 0, 0], true);
  b.add('head', block(0.06, 0.06, 0.28, { bevel: 0.02 }), tint, [0, 2.07, -0.03]);
  for (const s of [1, -1]) {
    b.flame('shin' + (s > 0 ? 'R' : 'L'), [s * 0.26, 0.2, 0.21], 0.6, 0xff6a14, -0.15);
    b.flame('chest', [s * 0.17, 1.24, 0.38], 0.9, 0xff6a14, -0.3);
  }
  return b;
}

/** Lean and hooded, all edges: bladed forearms and long tails that stream out behind it. */
function wraith(tint: number): Body {
  const c = SUITS.wraith.color;
  const shell = 0x5b3a96;
  const ink = 0x1c1626;
  const seam = 0xe3c2ff;
  const b = new Body(
    { hip: [0.11, 1.0, 0], leg: [0.48, 0.46, 0.08], bend: 1, chest: 1.12, neck: 1.56, shoulder: [0.27, 1.5, 0], arm: [0.31, 0.31], hands: [[0.23, 1.22, -0.16], [0.1, 1.24, -0.4]] },
    { stride: 1.15, lift: 0.26, stance: 0.17, crouch: 0.11, hunch: 0.36, bob: 0.022, fly: 0.7 },
  );
  // Legs: long shins ending in a point
  b.pair('leg*', () => tube(0.055, 0.085, 0.44, 7), ink, [0.11, 0.78, 0]);
  b.pair('leg*', () => block(0.13, 0.36, 0.13, { top: [1.2, 1.2], bevel: 0.03 }), shell, [0.135, 0.82, -0.03]);
  b.pair('shin*', () => block(0.1, 0.46, 0.12, { top: [1.15, 1.3], shift: [0, -0.02], bevel: 0.03 }), shell, [0.11, 0.33, -0.01]);
  b.pair('shin*', () => block(0.07, 0.3, 0.07, { top: [0.4, 0.3], shift: [0, -0.02], bevel: 0.015 }), c, [0.11, 0.58, -0.09]);
  b.pair('shin*', () => block(0.018, 0.3, 0.05, { bevel: 0.004 }), seam, [0.168, 0.34, -0.02], [0, 0, 0], true);
  b.pair('foot*', () => block(0.09, 0.09, 0.3, { top: [0.8, 0.5], shift: [0, 0.07], bevel: 0.02 }), ink, [0.11, 0.05, -0.07]);
  // Body: narrow waist, wedge of a chest
  b.add('hips', block(0.25, 0.17, 0.2, { top: [0.8, 0.85] }), ink, [0, 1.02, 0]);
  b.add('chest', block(0.18, 0.24, 0.17, { top: [1.3, 1.15] }), ink, [0, 1.18, 0]);
  b.add('chest', block(0.26, 0.32, 0.23, { top: [1.7, 1], bevel: 0.045 }), shell, [0, 1.4, 0]);
  b.pair('chest', () => block(0.03, 0.26, 0.02, { bevel: 0.006 }), seam, [0.07, 1.4, -0.12], [0, 0, -0.35], true);
  b.add('chest', block(0.1, 0.16, 0.05, { top: [1.6, 1] }), c, [0, 1.44, -0.12]);
  // Arms with blades standing off the elbows
  b.pair('arm*', () => tube(0.045, 0.06, 0.3, 7), ink, [0.27, 1.35, 0]);
  b.pair('arm*', () => block(0.12, 0.15, 0.22, { top: [0.5, 0.7], shift: [0.03, 0.05], bevel: 0.03 }), tint, [0.3, 1.53, 0.01], [0, 0, 0.1]);
  b.pair('fore*', () => block(0.09, 0.29, 0.1, { top: [1.2, 1.2], bevel: 0.025 }), shell, [0.27, 1.05, 0]);
  b.pair('fore*', () => plate([[0, -0.1], [0.03, 0.12], [0.17, 0.36], [0.09, 0.02]], 0.025).rotateY(-Math.PI / 2), c, [0.28, 1.08, 0.04]);
  b.pair('fore*', () => block(0.07, 0.09, 0.08), ink, [0.27, 0.87, 0]);
  // Hood: a peaked cowl with the face in shadow and two bright eyes
  b.add('head', block(0.17, 0.2, 0.18, { bevel: 0.04 }), ink, [0, 1.68, -0.01]);
  b.add('head', block(0.25, 0.16, 0.3, { top: [0.35, 0.75], shift: [0, 0.05], bevel: 0.035 }), shell, [0, 1.81, 0.01], [-0.12, 0, 0]);
  b.pair('head', () => block(0.04, 0.24, 0.26, { top: [0.7, 0.8], bevel: 0.015 }), shell, [0.115, 1.68, 0.02], [0, 0, 0.1]);
  b.pair('head', () => block(0.055, 0.022, 0.02, { bevel: 0.006 }), seam, [0.042, 1.705, -0.105], [0, 0, 0.3], true);
  b.add('head', block(0.035, 0.09, 0.34, { top: [0.6, 0.5], shift: [0, 0.18], bevel: 0.012 }), tint, [0, 1.9, 0.08], [-0.2, 0, 0]);
  // Tails
  for (const s of [1, -1]) {
    const n = s > 0 ? 'R' : 'L';
    const flip = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [x * s, y]);
    b.joint('tail' + n, 'chest', [s * 0.13, 1.5, 0.12]);
    b.add('tail' + n, plate(flip([[-0.05, 0.08], [0.09, 0.05], [0.2, -0.5], [0.12, -1.05], [0.02, -0.55]]), 0.035), shell, [s * 0.13, 1.5, 0.15]);
    b.add('tail' + n, plate(flip([[0.13, -0.42], [0.2, -0.52], [0.125, -1.03], [0.1, -0.75]]), 0.05), tint, [s * 0.13, 1.5, 0.15]);
    b.add('tail' + n, block(0.02, 0.4, 0.045, { bevel: 0.005 }), seam, [s * 0.17, 1.24, 0.15], [0, 0, s * 0.12], true);
  }
  // Scattergun: short, with a wide flat mouth
  b.add('aim', block(0.1, 0.14, 0.34, { bevel: 0.03 }), ink, [0.23, 1.29, -0.24]);
  b.add('aim', block(0.2, 0.09, 0.28, { bevel: 0.025 }), STEEL, [0.23, 1.32, -0.5]);
  b.add('aim', block(0.16, 0.045, 0.02, { bevel: 0.006 }), seam, [0.23, 1.32, -0.645], [0, 0, 0], true);
  b.add('aim', block(0.14, 0.05, 0.07), ink, [0.17, 1.25, -0.4]);
  b.add('aim', block(0.045, 0.13, 0.05), ink, [0.23, 1.2, -0.15], [0.25, 0, 0]);
  for (const s of [1, -1]) b.flame('tail' + (s > 0 ? 'R' : 'L'), [s * 0.2, 0.9, 0.18], 0.7, 0x9a4dff, -0.4);
  b.extra = (r, dt) => {
    const drag = Math.min(1.25, 0.12 + Math.max(0, r.vel.z) * 0.075 + Math.max(0, -r.vel.y) * 0.05);
    for (const s of [1, -1]) {
      const t = r.bones[s > 0 ? 'tailR' : 'tailL'];
      const flutter = Math.sin(r.at * 7 + s * 1.3) * 0.05 * (1 + drag);
      t.rotation.x += (-drag - flutter + 0.2 - t.rotation.x) * (1 - Math.exp(-9 * dt));
      t.rotation.z = s * (0.12 + drag * 0.16) - r.vel.x * 0.015;
    }
  };
  return b;
}

/** Gravity rig: a great turning ring behind it, legs that bend backwards, one round eye and a wide flat cutter. */
function gyre(tint: number): Body {
  const c = SUITS.gyre.color;
  const deep = 0x55761a;
  const shell = 0x39413a;
  const light = 0xe2ff9a;
  const b = new Body(
    { hip: [0.2, 1.16, 0.04], leg: [0.46, 0.68, 0.1], bend: -1, chest: 1.26, neck: 1.72, shoulder: [0.4, 1.6, 0], arm: [0.32, 0.32], hands: [[0.44, 1.32, -0.18], [-0.34, 1.36, -0.5]] },
    { stride: 1.1, lift: 0.24, stance: 0.25, crouch: 0.12, hunch: 0.1, bob: 0.03, fly: 0.3 },
  );
  // Legs: heavy haunches, thin shanks, three-toed feet
  b.pair('leg*', () => tube(0.075, 0.1, 0.42, 8), DARK, [0.2, 0.94, 0.04]);
  b.pair('leg*', () => block(0.19, 0.4, 0.27, { top: [1.15, 1.15], bevel: 0.05 }), c, [0.225, 0.98, 0.03]);
  b.pair('shin*', () => ball(0.095, 1), STEEL, [0.2, 0.7, 0.04]);
  b.pair('shin*', () => block(0.12, 0.62, 0.13, { top: [1.35, 1.35], bevel: 0.035 }), shell, [0.2, 0.41, 0.04]);
  b.pair('shin*', () => block(0.09, 0.34, 0.06, { top: [1.25, 1] }), c, [0.2, 0.46, 0.13]);
  b.pair('foot*', () => block(0.17, 0.1, 0.2, { top: [0.8, 0.8], bevel: 0.03 }), DARK, [0.2, 0.065, 0.03]);
  b.pair('foot*', () => block(0.075, 0.07, 0.24, { top: [0.8, 0.6], shift: [0, 0.03], bevel: 0.02 }), deep, [0.14, 0.04, -0.13], [0, 0.22, 0]);
  b.pair('foot*', () => block(0.075, 0.07, 0.24, { top: [0.8, 0.6], shift: [0, 0.03], bevel: 0.02 }), deep, [0.26, 0.04, -0.13], [0, -0.22, 0]);
  b.pair('foot*', () => block(0.07, 0.06, 0.14, { bevel: 0.02 }), deep, [0.2, 0.04, 0.17]);
  // Hips and body: an egg of dark shell with bright plates on top
  b.add('hips', block(0.44, 0.18, 0.3, { bevel: 0.05 }), DARK, [0, 1.17, 0.02]);
  b.add('chest', tube(0.12, 0.17, 0.16, 10), STEEL, [0, 1.28, 0.02]);
  b.add('chest', block(0.4, 0.42, 0.36, { top: [1.45, 1], bevel: 0.08 }), shell, [0, 1.5, 0]);
  b.pair('chest', () => block(0.2, 0.34, 0.14, { top: [1.25, 0.8], shift: [0.05, 0.03], bevel: 0.04 }), c, [0.15, 1.53, -0.15], [0, -0.2, 0]);
  b.add('chest', tube(0.075, 0.075, 0.05, 12), DARK, [0, 1.48, -0.19], [Math.PI / 2, 0, 0]);
  b.add('chest', tube(0.055, 0.055, 0.03, 12), tint, [0, 1.48, -0.215], [Math.PI / 2, 0, 0], true);
  // Ring: tinted weights riding on a dark hoop, with a lit track inside
  b.add('chest', barrel(0.1, 0.12, 0.26, 10), DARK, [0, 1.56, 0.26]);
  b.joint('ring', 'chest', [0, 1.56, 0.42]);
  b.add('ring', hoop(0.58, 0.05, 36), shell, [0, 1.56, 0.42]);
  b.add('ring', hoop(0.525, 0.022, 36), light, [0, 1.56, 0.42], [0, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add('ring', block(0.26, 0.15, 0.17, { top: [0.75, 0.85], bevel: 0.035 }), i ? c : tint, [-Math.sin(a) * 0.6, 1.56 + Math.cos(a) * 0.6, 0.42], [0, 0, a]);
    b.add('ring', block(0.05, 0.46, 0.05, { bevel: 0.015 }), STEEL, [-Math.sin(a + 1.05) * 0.29, 1.56 + Math.cos(a + 1.05) * 0.29, 0.42], [0, 0, a + 1.05]);
  }
  b.add('ring', barrel(0.1, 0.1, 0.12, 10), c, [0, 1.56, 0.42]);
  // Head: a wide low cap with one round eye
  b.add('head', block(0.34, 0.2, 0.32, { top: [0.62, 0.7], bevel: 0.05 }), c, [0, 1.87, 0]);
  b.add('head', block(0.26, 0.12, 0.26, { bevel: 0.03 }), DARK, [0, 1.75, 0]);
  b.add('head', tube(0.075, 0.075, 0.06, 12), DARK, [0, 1.82, -0.16], [Math.PI / 2, 0, 0]);
  b.add('head', tube(0.05, 0.05, 0.04, 12), light, [0, 1.82, -0.185], [Math.PI / 2, 0, 0], true);
  b.pair('head', () => block(0.05, 0.16, 0.18, { top: [0.6, 0.6], shift: [0, 0.05], bevel: 0.015 }), tint, [0.185, 1.9, 0.05], [0, 0, 0.15]);
  // Arms: the left one steers the pull with an open palm
  b.pair('arm*', () => tube(0.065, 0.08, 0.32, 8), DARK, [0.4, 1.44, 0]);
  b.pair('arm*', () => block(0.22, 0.22, 0.27, { top: [0.65, 0.75], shift: [-0.02, 0], bevel: 0.05 }), c, [0.44, 1.62, 0], [0, 0, 0.12]);
  b.pair('arm*', () => block(0.23, 0.05, 0.28, { bevel: 0.015 }), tint, [0.455, 1.53, 0], [0, 0, 0.12]);
  b.pair('fore*', () => block(0.14, 0.28, 0.15, { top: [1.15, 1.15], bevel: 0.035 }), shell, [0.4, 1.12, 0]);
  b.add('foreL', hoop(0.1, 0.022, 16).rotateX(Math.PI / 2), c, [-0.4, 0.9, 0]);
  b.add('foreL', ball(0.06, 1), light, [-0.4, 0.88, 0], [0, 0, 0], true);
  // Shear cutter: a flat bar as wide as the shot it fires
  b.add('aim', block(0.16, 0.17, 0.4, { bevel: 0.04 }), shell, [0.44, 1.36, -0.26]);
  b.add('aim', block(0.52, 0.09, 0.16, { bevel: 0.03 }), c, [0.44, 1.38, -0.5]);
  b.add('aim', block(0.46, 0.03, 0.03, { bevel: 0.008 }), light, [0.44, 1.38, -0.585], [0, 0, 0], true);
  for (const s of [1, -1]) b.add('aim', block(0.07, 0.12, 0.26, { top: [0.7, 0.7], bevel: 0.02 }), DARK, [0.44 + s * 0.25, 1.38, -0.56]);
  b.extra = (r, dt) => {
    // Turns lazily, and winds up when it fires or leaves the ground
    r.bones.ring.rotation.z += dt * (0.7 + 7 * Math.exp(-r.calm * 2) + 5 * r.air);
    r.bones.ring.rotation.x = Math.sin(r.at * 0.9) * 0.05;
  };
  return b;
}

const MAKE: Record<SuitId, (tint: number) => Body> = { marine, kestrel, bastion, wraith, gyre };
const METAL: Record<SuitId, number> = { marine: 0.05, kestrel: 0.4, bastion: 0.35, wraith: 0.4, gyre: 0.4 };
const shapes = new Map<SuitId, Baked>();
const painted = new Map<string, Baked>();

/** Builds a character facing -Z with its feet at the origin. `tint` is the player's own colour. */
export function buildAvatar(suit: SuitId, tint: number): THREE.Group {
  const body = MAKE[suit](tint);
  const key = `${suit} ${tint}`;
  if (!shapes.has(suit)) shapes.set(suit, body.bake());
  if (!painted.has(key)) painted.set(key, body.paint(shapes.get(suit)!));
  return assemble(body, painted.get(key)!, METAL[suit]);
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

/** First-person carbine, parented to the camera. */
export function makeViewGun(): THREE.Group {
  const g = new THREE.Group();
  part(g, 0.07, 0.1, 0.55, 0x4a515c, 0, 0, 0, { metal: 0.4 });
  part(g, 0.05, 0.05, 0.3, 0x2a2f38, 0, 0.02, -0.4, { metal: 0.8 });
  part(g, 0.06, 0.16, 0.08, 0x3a4048, 0, -0.12, 0.12, { metal: 0.4 });
  part(g, 0.05, 0.14, 0.07, 0x3d4630, 0, -0.11, -0.08);
  part(g, 0.02, 0.04, 0.02, 0xffe08a, 0, 0.07, -0.2, { emissive: 0xffe08a });
  g.scale.setScalar(0.62);
  g.traverse((o) => {
    o.castShadow = false;
  });
  return g;
}
