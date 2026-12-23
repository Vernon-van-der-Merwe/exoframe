import * as THREE from 'three';
import { both, bothPads, kit, turned, type MapDef, type Pad, type Spot } from './kit.ts';

/**
 * A city block around a plaza. The core lies on the terrace at the foot of an open spire, whose rings hang above it for
 * flyers to land on. Four kinds of district close the plaza in: terraces, a gate, a hangar and a canyon of towers.
 * One half is built, then turned half a turn.
 */

const DECK = 0x323a4d;
const STONE = 0x2c3344;
const PANEL = 0x39445c;
const CRATE = 0x3a3f33;
const AMBER = 0xff8a3d;
const BLUE = 0x35b8ff;
const VIOLET = 0xb06bff;
const YELLOW = 0xffe08a;
const ROSE = 0xff5fa2;
const GREEN = 0x3ddc84;
/** The north and west half trades blue for rose, so people know which way they face. */
const PAINT = { [BLUE]: ROSE };

const whole = kit();
const p = kit();
const half = 84;
whole.walls(half, 20);

// ---- Spire: the terrace with the core, a tunnel through its base, and three rings on four legs
whole.add(0, 3, 10, 4, 0, 5, DECK, AMBER);
whole.add(0, -3, 10, 4, 0, 5, DECK, AMBER);
whole.add(0, 0, 10, 2, 2.4, 2.6, DECK, AMBER);
whole.add(0, 0, 4, 4, 5, 4, 0x3b4459, AMBER);
whole.slab(-13, 13, -13, 13, 18, [-7, 7, -7, 7], PANEL, AMBER, 0.7);
whole.slab(-12, 12, -12, 12, 31, [-6, 6, -6, 6], PANEL, AMBER, 0.7);
whole.slab(-11, 11, -11, 11, 46, [-4.5, 4.5, -4.5, 4.5], PANEL, AMBER, 0.7);
p.block(8, 10.4, 8, 10.4, 0, 48, DECK, AMBER);
p.block(8, 10.4, -10.4, -8, 0, 48, DECK, AMBER);
p.steps(0, 14, '-z', 4, 0, 5, STONE, BLUE);
p.block(5, 7, 3, 5, 0, 3.75, STONE, YELLOW);
p.block(7, 9, 3, 5, 0, 2.5, STONE, YELLOW);
p.block(9, 11, 3, 5, 0, 1.25, STONE, YELLOW);

// ---- Plaza: bunkers with mast houses on top, cover, passages and boards on legs that block the long views
for (const sz of [1, -1]) {
  p.building(26, sz * 26, 10, 10, 3, 1, sz);
  p.add(28, sz * 28, 1.6, 1.6, 0, 1.2, CRATE, YELLOW);
  p.block(23, 29, sz * 26 - 3, sz * 26 + 3, 3.4, sz > 0 ? 15 : 11, PANEL, BLUE);
}
p.add(17, 0, 1.5, 8, 0, 2.4, STONE, BLUE);
p.add(0, 24, 8, 1.5, 0, 2.4, STONE, BLUE);
p.add(8, 19, 2, 2, 0, 1.2, CRATE, YELLOW);
p.add(21, -7, 2, 2, 0, 1.2, CRATE, YELLOW);
p.add(31, 3, 2.4, 2.4, 0, 1.2, CRATE, YELLOW);
p.add(-9, 33, 2.4, 2.4, 0, 1.2, CRATE, YELLOW);
p.container(30, -14, 8);
p.container(-24, -3, 7);
p.block(38, 39.2, 6, 22, 4, 16, PANEL, BLUE);
p.block(38, 39.2, 7, 8.2, 0, 4, STONE, BLUE);
p.block(38, 39.2, 19.8, 21, 0, 4, STONE, BLUE);
p.block(-24, -6, 38, 39.2, 4, 16, PANEL, BLUE);
p.block(-23, -21.8, 38, 39.2, 0, 4, STONE, BLUE);
p.block(-8.2, -7, 38, 39.2, 0, 4, STONE, BLUE);

// Screens to run along, leading from the districts to the core. Neighbours are one kick apart
p.block(14, 25, -12.2, -11.4, 0, 6.5, PANEL, BLUE);
p.block(23, 35, -5, -4.2, 0, 6.5, PANEL, BLUE);
p.block(-10.8, -10, 17, 30, 0, 6.5, PANEL, BLUE);
p.block(10.5, 11.3, 30, 42, 0, 6.5, PANEL, BLUE);

// ---- East: terraces, three blocks stepping up from 7 to 14 to 22 m, all hollow
p.room(48, 60, -20, 20, 0, 6.6, { w: [[-14, 3, 3], [-5, 4, 3.4]], n: [[54, 3, 3]], s: [[54, 3, 3]], e: null }, DECK, BLUE);
p.room(60, 70, -20, 20, 0, 6.6, { w: [[-9, 3, 3], [4, 3, 3], [15, 3, 3]], n: [[65, 3, 3]], s: [[65, 3, 3]], e: null }, DECK, BLUE);
p.slab(48, 70, -20, 20, 7, undefined, PANEL, BLUE);
p.steps(46.5, 14, '-z', 3, 0, 7, STONE, BLUE);
p.block(53, 55, -9, -7, 0, 6.6, STONE, BLUE);
p.block(53, 55, 7, 9, 0, 6.6, STONE, BLUE);
p.add(57, 0, 2, 2, 0, 1.2, CRATE, YELLOW);
p.add(65, 9, 2.4, 2.4, 0, 1.2, CRATE, YELLOW);
p.block(63, 67, -3, -1.5, 0, 2.4, STONE, BLUE);
p.room(60, 70, -20, 20, 7, 13.6, { w: [[-12, 6, 4.5], [10, 6, 4.5]], n: [[65, 4, 4]], s: [[65, 4, 4]], e: null }, DECK, BLUE);
// The hole is short enough that no mech gets down the stairs
p.slab(60, 70, -20, 20, 14, [66, 69.4, 5, 12], PANEL, BLUE);
p.steps(67.75, 18, '-z', 3.3, 7, 14, STONE, BLUE);
p.block(63, 64.5, -4, 4, 7, 9.4, STONE, BLUE);
p.room(70, 80, -20, 20, 0, 13.6, { w: [[0, 3, 3], [-12, 4, 4, 7]], n: [[75, 4, 4]], s: [[75, 4, 4]], e: [[8, 3, 3]] }, DECK, BLUE);
p.slab(70, 80, -20, 20, 14, undefined, PANEL, BLUE);
p.block(73, 77, 8, 12, 0, 5, STONE, BLUE);
p.block(74, 76, -8, -2, 0, 2.4, CRATE, YELLOW);
p.room(70, 80, -20, 20, 14, 21.6, { w: [[0, 12, 6]], n: [[75, 7, 6]], s: [[75, 7, 6]] }, DECK, BLUE);
p.slab(70, 80, -20, 20, 22, undefined, PANEL, BLUE);
p.block(74, 76, -9, -5, 14, 16.4, STONE, BLUE);
p.block(52, 53.5, -2, 6, 7, 9.4, STONE, BLUE);
p.block(72, 74, 6, 10, 22, 24.4, STONE, BLUE);

// ---- South: the gate, two towers joined by bridges with a boulevard under them
p.highrise(12, 24, 54, 68, 32, { n: [[18, 3, 3]], s: [[18, 3, 3]], w: [[61, 3, 3]], e: [[61, 3, 3]] }, DECK, VIOLET);
p.highrise(-24, -12, 54, 68, 41, { n: [[-18, 3, 3]], s: [[-18, 3, 3]], w: [[61, 3, 3]], e: [[58, 3, 3]] }, DECK, VIOLET);
p.block(-12, 12, 57, 65, 20.6, 22, PANEL, VIOLET);
p.block(-12, 12, 59, 63, 31, 32, PANEL, VIOLET);
p.block(-4, -2.5, 58, 64, 22, 24.4, STONE, VIOLET);
p.block(-7, 7, 44, 47, 0, 3.6, STONE, BLUE);
p.block(-7, -5, 47, 49, 0, 2.4, CRATE, YELLOW);
p.block(-5, -3, 47, 49, 0, 1.2, CRATE, YELLOW);
p.block(-9, -1, 60, 61.5, 0, 2.6, STONE, VIOLET);
p.block(2, 9, 67, 68.5, 0, 2.6, STONE, VIOLET);
p.room(-18, 14, 74, 81, 0, 4.6, { n: [[-12, 3, 3], [0, 3, 3], [9, 3, 3]], s: [[-6, 3, 3], [5, 3, 3]], w: [[78, 2.4, 3]], e: [[77, 2.4, 3]] }, DECK, VIOLET);
p.wall('z', -3, 74.5, 80.5, 0, 4.6, [[79, 2.4, 2.8]], DECK, VIOLET);
p.slab(-18, 14, 74, 81, 5, undefined, PANEL, VIOLET);

// ---- South-east: a hangar big enough to fly through, with a slot in its roof and a mast on it
p.room(46, 78, 46, 72, 0, 13, { n: [[57, 11, 8]], s: [[66, 11, 8]], w: [[53, 9, 7]], e: [[62, 4, 4]] }, DECK, AMBER, 0.8);
p.slab(46, 78, 46, 72, 13.6, [55, 70, 54, 64], PANEL, AMBER, 0.6);
p.slab(46.8, 60, 67.5, 71.2, 5, undefined, PANEL, AMBER);
p.steps(48.4, 58, '+z', 3.2, 0, 5, STONE, AMBER);
p.container(66, 52, 8);
p.container(72, 62, 8);
p.block(56, 59, 60, 63, 0, 2.4, CRATE, YELLOW);
p.block(59, 61, 61, 63, 0, 1.2, CRATE, YELLOW);
p.block(52, 54, 50, 52, 0, 1.2, CRATE, YELLOW);
p.block(72, 78, 66, 72, 13.6, 31, PANEL, AMBER);
p.block(48, 51, 48, 51, 13.6, 16, STONE, AMBER);
p.container(50, 78, 7);
p.container(58, 78, 7);
p.block(64, 70, 76, 79, 0, 5, STONE, AMBER);

// ---- North-east: the canyon, towers with narrow streets and bridges between them
p.highrise(46, 55, -56, -47, 16, { n: [[51, 3, 3]], s: [[51, 3, 3]], w: [[-51, 3, 3]] }, DECK, BLUE);
p.highrise(60, 70, -58, -47, 16, { w: [[-53, 3, 3]], e: [[-51, 3, 3]], s: [[64, 3, 3]] }, DECK, BLUE);
p.block(64, 70, -58, -50, 16, 30, DECK, BLUE);
p.block(55, 60, -53.2, -50.8, 15.5, 16, PANEL, BLUE);
p.highrise(75, 81, -58, -46, 23, { n: [[78, 2.4, 3]], s: [[78, 2.4, 3]], w: [[-52, 3, 3]] }, DECK, BLUE);
p.highrise(46, 57, -74, -62, 38, { s: [[52, 3, 3]], e: [[-68, 3, 3]], n: [[49, 3, 3]] }, DECK, VIOLET);
p.highrise(62, 71, -74, -63, 19, { w: [[-68, 3, 3]], s: [[66, 3, 3]], n: [[67, 3, 3]] }, DECK, BLUE);
p.block(75, 81, -76, -63, 0, 44, DECK, VIOLET);
p.block(71, 75, -69, -66.6, 18.5, 19, PANEL, VIOLET);
p.block(48, 60, -81, -79, 0, 3, STONE, BLUE);
p.add(66, -79, 2.4, 2.4, 0, 1.2, CRATE, YELLOW);

// ---- Between the districts: low houses, pylons and stacks
p.room(28, 41, 54, 67, 0, 4.6, { n: [[34, 3, 3]], w: [[61, 3, 3]], e: [[58, 3, 3]], s: [[37, 3, 3]] }, DECK, BLUE);
p.slab(28, 41, 54, 67, 5, undefined, PANEL, BLUE);
p.block(32, 38, 58, 64, 5, 13, PANEL, BLUE);
p.block(33, 36, 59, 60.5, 0, 2.4, STONE, BLUE);
p.block(26, 38, 74, 75.5, 0, 3, STONE, BLUE);
p.block(38, 41, 78, 81, 0, 8, STONE, VIOLET);
p.block(56, 60, 28, 32, 0, 28, PANEL, BLUE);
p.block(70, 78, 26, 38, 0, 9, DECK, BLUE);
p.block(66, 70, 30, 34, 0, 1.2, CRATE, YELLOW);
p.block(46, 48, 28, 40, 0, 3, STONE, BLUE);
p.block(52, 64, 38, 39.5, 0, 2.6, STONE, BLUE);
p.block(56, 62, -40, -30, 0, 7, DECK, BLUE);
p.steps(63, -28, '-z', 2, 0, 7, STONE, BLUE);
p.block(70, 74, -34, -30, 0, 25, PANEL, BLUE);
p.block(46, 50, -34, -32.5, 0, 2.6, STONE, BLUE);
p.block(66, 78, -42, -40.5, 0, 3, STONE, BLUE);
p.highrise(28, 38, -66, -56, 12, { n: [[33, 3, 3]], s: [[33, 3, 3]], w: [[-61, 3, 3]] }, DECK, BLUE);
p.block(30, 42, -76, -74.5, 0, 3, STONE, BLUE);
p.block(26, 29, -48, -45, 0, 2.4, CRATE, YELLOW);
p.block(38, 40, -46, -42, 0, 3, STONE, BLUE);

const pads: Pad[] = [
  // Up onto the first ring of the spire
  { at: [24, 0, 12], to: [10, 18, 3], apex: 22 },
  // Terraces: street to first roof, second roof to third
  { at: [44, 0, -10], to: [54, 7, -10], apex: 11 },
  { at: [63, 14, -14], to: [75, 22, -14], apex: 26 },
  // Terrace roof back to the plaza
  { at: [50, 7, 16], to: [32, 0, 34], apex: 12 },
  // Gate: boulevard to the bridge, bridge to the spire
  { at: [4, 0, 50], to: [4, 22, 61], apex: 27 },
  { at: [8, 22, 62], to: [0, 18, 10], apex: 29 },
  // Hangar floor out through the roof, and from the roof to the plaza
  { at: [63, 0, 59], to: [52, 13.6, 59], apex: 19 },
  { at: [48, 13.6, 56], to: [32, 0, 34], apex: 17 },
  // Canyon: street to the first roof, across to the next, and back to the plaza
  { at: [42, 0, -50], to: [50, 16, -51], apex: 22 },
  { at: [61, 16, -57], to: [65, 19, -69], apex: 24 },
  { at: [47, 16, -48], to: [34, 0, -20], apex: 20 },
  // Low and fast from the far streets towards the middle
  { at: [43, 0, 43], to: [14, 0, 27], apex: 7 },
];

const spawnHalf: [number, number][] = [
  [74, 14], [32, 65], [-48, 64], [-29, 26], [-8, 76], [-75, 28], [26, 29], [66, 48], [50, 0], [-22, 56], [-64, 49], [16, 80], [14, 56],
];

export const tower: MapDef = {
  id: 'tower',
  name: 'Tower',
  half,
  ceiling: 64,
  boxes: [...whole.boxes, ...p.boxes, ...turned(p.boxes, PAINT)],
  pads: bothPads(pads),
  spawns: spawnHalf.flatMap(([x, z]): [number, number][] => [[x, z], [-x, -z]]),
  places: [
    [0, 0, 0],
    ...both([
      [26, 0, 25],
      [26, 0, -25],
      [10, 18, 3],
      [54, 0, -3],
      [54, 7, -14],
      [65, 7, 0],
      [75, 14, 3],
      [75, 0, 0],
      [18, 0, 55.4],
      [4, 22, 61],
      [0, 0, 78],
      [62, 0, 56],
      [53, 5, 69],
      [52, 13.6, 59],
      [58, 0, -51],
      [50, 16, -51],
      [66, 19, -69],
      [34, 0, 57],
      [44, 0, 30],
      [44, 0, -30],
    ]),
  ],
  perches: [[9, 46, 0], [0, 31, -9], ...both([[18, 32, 57], [-18, 41, 61], [51, 38, -68], [78, 44, -70], [78, 23, -52], [75, 31, 69], [67, 30, -54], [75, 22, 2], [58, 28, 30]])],
  core: { x: 0, z: 0, half: 5.4, floor: 5, top: 8.5, spots: [[4, 5, 0], [-4, 5, 0], [0, 5, 4], [0, 5, -4]] },
  drones: [[0, 14, 0], ...both([[18, 5, 20], [36, 9, -10], [0, 14, 48], [54, 14, 4]] satisfies Spot[])],
  look: {
    sky: 0x0a0d14,
    floor: 0x4c4b52,
    grid: [0x2b5a85, 0x1c2738],
    core: 0xffb347,
    // The south and east half is teal, navy and bare concrete, the other brick red, rose and plaster
    coats: [
      {
        [BLUE]: [[0x8a8e90, 0x2f6a70, 'concrete'], [0x3c7476, 0xd9cfb4, 'wall'], [0x586a80, 0x5c8c8e, 'wall'], [0x9a917f, 0x3a5a76, 'concrete']],
        [VIOLET]: [[0x77727e, 0x3a6c74, 'concrete']],
        [AMBER]: [[0x96603e, 0xd99a3a, 'wall']],
        [YELLOW]: [[0xb98a35, 0x3a3630, 'wall'], [0x66733f, 0xc9b98a, 'wall'], [0x8c4a34, 0xd8c8a0, 'wall']],
        [GREEN]: [[0x4d6b4a, 0xc8b46a, 'ribs']],
      },
      {
        [ROSE]: [[0x9c8580, 0x94424c, 'concrete'], [0x8f3f36, 0xdcc4a4, 'wall'], [0x7a4a5c, 0xb87078, 'wall'], [0xa08a72, 0x9a3540, 'concrete']],
        [VIOLET]: [[0x80696f, 0x9c4a5c, 'concrete']],
        [AMBER]: [[0x96603e, 0xd99a3a, 'wall']],
        [YELLOW]: [[0xb98a35, 0x3a3630, 'wall'], [0x66733f, 0xc9b98a, 'wall'], [0x3f6470, 0xd8c8a0, 'wall']],
        [GREEN]: [[0x8a5538, 0xd8b45a, 'ribs']],
      },
    ],
    bounds: [[0x5d6b78, 0x35626a, 'concrete'], [0x7a625f, 0x7e3c42, 'concrete']],
    wet: 0.5,
    air: { top: 0x0a1626, haze: 0x3a4a62, warm: 0xff8a45, fog: 0x34425a, power: [1, 1, 0.8, 0.9] },
    town: { color: 0x2b3650, lit: 0.18 },
    light: { sun: 0xffd6ab, up: 0xc6d0de, down: 0x94877a, fill: 0xb4c0d8, around: 2.4, exposure: 1.14 },
  },
  decorate(group) {
    // Glowing band around the column in the middle of the core
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(4.15, 0.5, 4.15),
      new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    band.position.y = 6.6;
    group.add(band);
  },
};
