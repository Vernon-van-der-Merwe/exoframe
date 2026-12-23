import * as THREE from 'three';
import { both, bothPads, kit, turned, type MapDef, type Pad, type Sides } from './kit.ts';

/**
 * A packed brickworks. The core lies on the floor of the firing hall in the middle, overlooked by a gallery and open to
 * the sky, so holding it means being shot at from above. The close, indoor middle is ringed by works on a larger scale: two
 * flues to fly up through, aqueducts, silos and warehouses. Everything is built once and turned half a turn.
 */

const BRICK = 0x7a4634;
const EMBER = 0xff7a3d;
const PLASTER = 0x5c716e;
const TEAL = 0x3ee0c0;
const CLAY = 0x96684a;
const SAND = 0xffc98a;
const STEEL = 0x6a625c;
/** The west and north side is painted ochre where the east and south side is teal. */
const PAINT = { [PLASTER]: 0x8f7440, [TEAL]: 0xffd45e };

const whole = kit();
const part = kit();
const half = 66;
whole.walls(half, 18, 0x33262a, 0x6b4038);

// ---- Firing hall: pit in the middle, gallery at 4 m, roof with a wide skylight at 8 m
whole.slab(-9.5, 9.5, -9.5, 9.5, 4, [-6.5, 6.5, -6.5, 6.5], STEEL, EMBER);
whole.slab(-10, 10, -10, 10, 8.4, [-5, 5, -5, 5], BRICK, EMBER);
whole.add(0, 0, 8, 8, 0, 0.4, STEEL, TEAL);
// South and east walls; the turned copy makes north and west
part.wall('x', 9.75, -10, 10, 0, 4, [[5, 3, 2.8]], BRICK, EMBER);
part.wall('x', 9.75, -10, 10, 4, 8, [[-1, 2.4, 2.6], [5, 3, 1.6, 1]], BRICK, EMBER);
part.wall('z', 9.75, -9.5, 9.5, 0, 4, [[-5, 3, 2.8]], BRICK, EMBER);
part.wall('z', 9.75, -9.5, 9.5, 4, 8, [[0, 2.4, 2.6], [-6, 2.4, 1.6, 1]], BRICK, EMBER);
part.add(6.8, 6.8, 0.6, 0.6, 0, 3.6, STEEL, EMBER);
part.add(-6.8, 6.8, 0.6, 0.6, 0, 3.6, STEEL, EMBER);
// Stacks climbing from the pit to the gallery
part.block(-5, -3, 4.5, 6.5, 0, 1, CLAY, SAND);
part.block(-3, -1, 4.5, 6.5, 0, 2, CLAY, SAND);
part.block(-1, 1, 4.5, 6.5, 0, 3, CLAY, SAND);
// Cover in the pit: hides you from one side at a time
part.block(1, 3.6, 1.2, 2.2, 0.4, 1.7, CLAY, TEAL);
// Beams across the skylight, to land on and to drop between. Mechs can shoot down through them but do not fit
part.block(-5, 5, 2.4, 3.7, 8, 8.4, STEEL, EMBER);
part.block(-5, 5, 0.7, 1.4, 8, 8.4, STEEL, EMBER);
// Vents on the roof
part.block(6, 8.5, -8.5, -6.5, 8.4, 10, STEEL, EMBER);
// Parapet on part of the gallery
part.block(6.5, 6.8, -2.5, 3, 4, 5, STEEL, EMBER);

// ---- East: two-storey workshop, joined to the gallery by a bridge
part.wall('z', 16.25, -8, 8, 0, 4, [[-3, 3, 2.8], [5, 2.4, 2.8]], PLASTER, TEAL);
part.wall('z', 16.25, -8, 8, 4, 7.6, [[0, 2.4, 2.6], [5, 2.4, 1.6, 1]], PLASTER, TEAL);
part.wall('z', 26.75, -8, 8, 0, 4, [[-5, 3, 2.8]], PLASTER, TEAL);
part.wall('z', 26.75, -8, 8, 4, 7.6, [[-5, 3, 1.6, 1]], PLASTER, TEAL);
part.wall('x', -7.75, 16.5, 26.5, 0, 4, [[20, 2.4, 2.8]], PLASTER, TEAL);
part.wall('x', -7.75, 16.5, 26.5, 4, 7.6, [[20, 2.4, 2.6]], PLASTER, TEAL);
part.wall('x', 7.75, 16.5, 26.5, 0, 4, [[23, 2.4, 2.8]], PLASTER, TEAL);
part.wall('x', 7.75, 16.5, 26.5, 4, 7.6, [[20, 2.4, 2.6]], PLASTER, TEAL);
part.slab(16.5, 26.5, -7.5, 7.5, 4, [24, 26.5, -2, 3], STEEL, TEAL);
part.slab(16, 27, -8, 8, 8, undefined, PLASTER, TEAL);
part.steps(25.25, 5, '-z', 2.5, 0, 4, STEEL, TEAL);
part.wall('z', 21, -2, 4, 0, 3.6, [], PLASTER, TEAL, 0.4);
part.wall('x', -2, 18.4, 21.2, 0, 3.6, [], PLASTER, TEAL, 0.4);
part.wall('x', 0.8, 18.8, 22.4, 4, 7.6, [], PLASTER, TEAL, 0.4);
part.block(18, 20, -4.5, -2.5, 4, 5.2, CLAY, SAND);
part.block(21, 22, 1, 4, 4, 5.2, CLAY, SAND);
part.block(17.5, 20.5, 3, 6, 8, 10.6, CLAY, TEAL);
part.block(23, 25, -6, -4, 8, 9.2, STEEL, TEAL);
part.slab(10, 16, -1.5, 1.5, 4, undefined, STEEL, EMBER);
part.block(10, 16, -1.5, -1.2, 4, 5, STEEL, EMBER);

// ---- South-east: tunnel kilns with a walkable top and the tall chimney
for (const [z0, z1] of [[14, 18], [20, 23]]) {
  part.block(18, 20, z0, z1, 0, 2.7, BRICK, EMBER);
  part.block(22, 24, z0, z1, 0, 2.7, BRICK, EMBER);
  part.block(26, 27, z0, z1, 0, 2.7, BRICK, EMBER);
}
part.block(14, 16, 14, 23, 0, 2.7, BRICK, EMBER);
part.slab(14, 27, 14, 23, 3.5, undefined, BRICK, EMBER, 0.8);
part.steps(13, 24, '-z', 2, 0, 3.5, STEEL, EMBER);
part.block(12, 14, 16, 18, 0, 3.5, STEEL, EMBER);
part.block(17.5, 20.5, 19.5, 22.5, 3.5, 32, BRICK, EMBER);
part.block(22, 24, 15, 17, 3.5, 10, BRICK, EMBER);
part.slab(18.8, 21.2, 8, 14, 4, undefined, STEEL, TEAL);

// ---- South: conveyor up to the gallery, and the drying shed behind it
part.steps(8, 14, '-x', 2.4, 0, 4, STEEL, EMBER);
part.slab(-3, 1, 12.8, 15.2, 4, undefined, STEEL, EMBER);
part.slab(-2.2, 0.2, 10, 12.8, 4, undefined, STEEL, EMBER);
part.block(-3, -2.4, 14.6, 15.2, 0, 3.6, STEEL, EMBER);
part.wall('x', 19.25, -12, 10, 0, 3.1, [[-8, 2.4, 2.6], [0, 3, 2.6], [7, 2.4, 2.6]], PLASTER, SAND);
part.wall('x', 24.75, -12, 10, 0, 3.1, [[-4, 3, 2.6], [4, 2.4, 2.6]], PLASTER, SAND);
part.wall('z', -5, 19.5, 24.5, 0, 3.1, [[21, 2.4, 2.6]], PLASTER, SAND, 0.4);
part.wall('z', 3, 19.5, 24.5, 0, 3.1, [[23, 2.4, 2.6]], PLASTER, SAND, 0.4);
part.wall('z', 9.75, 19.5, 24.5, 0, 3.1, [[21.5, 2.4, 2.6]], PLASTER, SAND);
part.wall('z', -11.75, 19.5, 24.5, 0, 3.1, [[20.35, 1.7, 2.6]], PLASTER, SAND);
part.block(-11, -7, 22.4, 22.7, 3.1, 3.5, STEEL, SAND);
part.slab(-12, 10, 19, 25, 3.5, [-11, -7, 21, 24], PLASTER, SAND);
part.block(-11, -9, 21, 23, 0, 1.2, CLAY, SAND);
part.block(-11, -9, 23, 24.5, 0, 2.4, CLAY, SAND);
part.block(4, 7, 21, 23, 3.5, 4.8, CLAY, SAND);

// ---- North-east: brickyard with pallets to climb under a gantry crane
part.slab(18.8, 23.2, -10, -8, 4, undefined, STEEL, TEAL);
part.block(21.2, 23.2, -9.6, -8, 4, 6, CLAY, SAND);
part.block(18.8, 21.2, -12, -10, 0, 3, CLAY, SAND);
part.block(18.8, 21.2, -14, -12, 0, 2, CLAY, SAND);
part.block(18.8, 21.2, -16, -14, 0, 1, CLAY, SAND);
part.block(13, 16, -16, -13, 0, 3.6, CLAY, SAND);
part.block(13, 16, -18.4, -16, 0, 2.4, CLAY, SAND);
part.block(24, 27, -16, -13, 0, 2.4, CLAY, SAND);
part.block(24, 27, -21, -18, 0, 3.6, CLAY, SAND);
part.block(18, 21, -22, -19, 0, 2.4, CLAY, SAND);
part.block(16, 18, -26, -24, 0, 1.2, CLAY, SAND);
part.container(23, -26, 5);
part.add(14, -21, 1, 1, 0, 11, STEEL, TEAL);
part.add(28.5, -21, 1, 1, 0, 11, STEEL, TEAL);
part.block(13, 29.5, -21.6, -20.4, 11, 11.8, STEEL, TEAL);
part.block(21, 24, -22.5, -19.5, 6, 7.6, CLAY, TEAL);
part.add(22.5, -21, 0.3, 0.3, 7.6, 3.4, STEEL, TEAL);

// ---- Over the hall: two crane rails from flue to flue, with a load hanging from each
part.block(-38, 38, 7.5, 9.5, 23, 24, STEEL, EMBER);
part.block(-12, -8, 6.5, 10.5, 17, 21, CLAY, SAND);
part.add(-10, 8.5, 0.4, 0.4, 21, 2, STEEL, EMBER);

// ---- East: the great flue, a hollow shaft open to the sky, with arches to fly through and a ledge halfway up
part.room(38, 58, -10, 10, 0, 13, { w: [[-3, 4, 3.4]], e: [[3, 3, 3]], n: [[48, 3, 3]], s: [[48, 3, 3]] }, BRICK, EMBER, 0.8);
part.slab(38, 58, -10, 10, 13.6, [43, 53, -5, 5], STEEL, EMBER, 0.6);
part.room(38, 58, -10, 10, 13.6, 28, { w: [[0, 8, 8]], e: [[0, 8, 8]], n: [[48, 6, 8, 3]], s: [[48, 6, 8, 3]] }, BRICK, EMBER, 0.8);
part.room(38, 58, -10, 10, 28, 44, { w: [[-3, 6, 8, 2]], e: [[3, 6, 8, 2]], n: [[48, 8, 9, 3]], s: [[48, 8, 9, 3]] }, BRICK, EMBER, 0.8);
part.block(40, 42, 5, 8, 0, 2.4, CLAY, SAND);
part.block(53, 55, -7, -4, 0, 2.4, CLAY, SAND);
part.block(54.5, 56, -9, -6, 13.6, 16, STEEL, EMBER);

// ---- South: an aqueduct at 15 m on pillars, the clay yard in front of it and the glazing shed behind
part.slab(-34, 38, 44, 48, 15, undefined, CLAY, SAND, 1.2);
for (const x of [-32, -18, -4, 10, 24]) part.block(x - 1, x + 1, 44.8, 47.2, 0, 13.8, BRICK, SAND);
part.block(-17, -5, 45.4, 46.6, 0, 3.4, BRICK, SAND);
part.block(11, 23, 45.4, 46.6, 0, 3.4, BRICK, SAND);
part.block(-2, 0, 44, 46, 15, 17.2, CLAY, SAND);
part.block(22, 24, 46, 48, 15, 17.2, CLAY, SAND);
part.block(-34, -20, 47.6, 48, 15, 16.1, CLAY, SAND);
part.block(-6, -2, 30, 33, 0, 2.4, CLAY, SAND);
part.block(5, 10, 34, 36, 0, 3.6, CLAY, SAND);
part.block(14, 17, 29, 31, 0, 1.2, CLAY, SAND);
part.container(20, 36, 7);
part.block(-20, -17, 30, 36, 0, 3.6, CLAY, SAND);
part.block(-29, -25, 33, 37, 0, 30, BRICK, EMBER);
part.block(27, 29, 30, 38, 0, 3.4, STEEL, EMBER);
part.block(5, 7, 28, 30, 0, 14, BRICK, EMBER);
// A screen to run along, from the far corner towards the hall
part.block(31, 31.8, 40, 53, 0, 6.5, BRICK, SAND);
part.room(-20, 14, 52, 62, 0, 5.5, { n: [[-14, 3, 3], [-2, 4, 3.4], [9, 3, 3]], s: [[-8, 3, 3], [5, 3, 3]], w: [[57, 3, 3]], e: [[57, 3, 3]] }, PLASTER, SAND);
part.wall('z', -5, 52.5, 61.5, 0, 5.5, [[55, 3, 3]], PLASTER, SAND);
part.wall('z', 5, 52.5, 61.5, 0, 5.5, [[59, 3, 3]], PLASTER, SAND);
part.slab(-20, 14, 52, 62, 6, [-13, -7, 55, 59], PLASTER, SAND, 0.5);
part.block(-13, -11, 57, 59, 0, 1.2, CLAY, SAND);
part.block(-11, -9, 57, 59, 0, 2.4, CLAY, SAND);
part.block(-9, -7, 57, 59, 0, 3.6, CLAY, SAND);
part.block(-7, -5.25, 57, 59, 0, 4.8, CLAY, SAND);
part.block(-3, 6, 56.4, 57.6, 6, 14, PLASTER, SAND);
part.block(20, 27, 54, 60, 0, 11, BRICK, EMBER);
part.block(-32, -26, 53, 59, 0, 8, BRICK, EMBER);
part.block(-31, -28, 54, 57, 8, 27, BRICK, EMBER);
part.block(-24, -22.8, 62, 66, 0, 3.4, STEEL, EMBER);
part.block(16, 17.2, 62, 66, 0, 3.4, STEEL, EMBER);
part.block(-3, -1.8, 63.8, 66, 0, 3.4, STEEL, EMBER);

// ---- South-east: silos on legs, with catwalks from roof to roof
const under = (x: number, z: number): Sides => ({ n: [[x, 4.4, 3]], s: [[x, 4.4, 3]], w: [[z, 4.4, 3]], e: [[z, 4.4, 3]] });
part.highrise(36, 44, 27, 35, 14, under(40, 31), STEEL, SAND, 3.4);
part.block(50, 58, 27, 35, 0, 22, STEEL, SAND);
part.highrise(38, 46, 42, 50, 15, under(42, 46), STEEL, SAND, 3.4);
part.highrise(52, 60, 42, 50, 22, under(56, 46), STEEL, SAND, 3.4);
part.block(44, 51, 55, 62, 0, 34, STEEL, SAND);
part.block(39, 41, 35, 42, 13.6, 14, STEEL, TEAL);
part.block(53, 55, 35, 42, 21.6, 22, STEEL, TEAL);
part.block(38, 40, 28, 30, 14, 16.4, CLAY, SAND);
part.block(57, 59, 46, 48, 22, 24.4, CLAY, SAND);
part.block(47, 48.2, 36, 41, 0, 3, STEEL, SAND);
part.block(33, 36, 55, 61, 0, 3.6, CLAY, SAND);
part.block(56, 62, 55, 56.2, 0, 3.4, STEEL, SAND);
part.block(61, 63.4, 36, 38, 0, 2.4, CLAY, SAND);

// ---- East, either side of the flue: a store, beehive kilns with chimneys, and stubs along the outer lane
part.room(42, 56, 14, 22, 0, 4, { n: [[45, 3, 2.8]], s: [[52, 3, 2.8]], w: [[18, 2.4, 2.8]], e: [[18, 2.4, 2.8]] }, PLASTER, TEAL);
part.slab(42, 56, 14, 22, 4.4, undefined, PLASTER, TEAL);
part.block(47, 52, 16, 20, 4.4, 11, PLASTER, TEAL);
part.block(46.5, 51, 17.6, 18.2, 0, 4, PLASTER, TEAL);
part.highrise(40, 48, -26, -16, 7, { n: [[44, 3, 3]], s: [[44, 3, 3]], e: [[-21, 3, 3]] }, BRICK, EMBER, 3.6);
part.block(42.5, 45.5, -22.5, -19.5, 7, 25, BRICK, EMBER);
part.highrise(54, 61, -30, -18, 9, { n: [[57, 3, 3]], w: [[-24, 3, 3]], e: [[-22, 3, 3]] }, BRICK, EMBER, 3.6);
part.block(31, 33, -18, -13, 0, 3.4, STEEL, EMBER);
part.block(33, 35, 11, 16, 0, 3.4, STEEL, EMBER);
part.block(30, 34, 20, 23, 0, 2.4, CLAY, SAND);
part.block(32, 34, 1, 4, 0, 1.2, CLAY, SAND);
part.container(33, -26, 6);
part.block(48, 51, -34.5, -32, 0, 2.6, CLAY, SAND);
part.block(62, 66, -8, -6.8, 0, 3.4, STEEL, EMBER);
part.block(58, 62, 6, 7.2, 0, 3.4, STEEL, EMBER);
part.block(62, 66, 20, 21.2, 0, 3.4, STEEL, EMBER);

// ---- North-east: a warehouse with a saw-tooth roof, open under every tooth
part.wall('x', -61.7, 36, 62, 0, 8.4, [[45, 6, 5]], PLASTER, TEAL, 0.6);
part.wall('x', -38.3, 36, 62, 0, 9, [[49, 10, 8]], PLASTER, TEAL, 0.6);
part.wall('x', -38.3, 36, 62, 9, 18.4, [[43, 6, 6, 1], [55, 6, 6, 1]], PLASTER, TEAL, 0.6);
for (const [x, door] of [[36.3, -58], [61.7, -56]]) {
  part.wall('z', x, -61.4, -54, 0, 8.4, [[door, 3, 3]], PLASTER, TEAL, 0.6);
  part.wall('z', x, -54, -46, 0, 13.4, [[-50, 6, 6, 6]], PLASTER, TEAL, 0.6);
  part.wall('z', x, -46, -38.6, 0, 18.4, [[-42, 3, 3]], PLASTER, TEAL, 0.6);
}
part.slab(36, 62, -62, -54, 9, undefined, PLASTER, TEAL, 0.6);
part.slab(36, 62, -54, -46, 14, undefined, PLASTER, TEAL, 0.6);
part.slab(36, 62, -46, -38, 19, undefined, PLASTER, TEAL, 0.6);
part.block(48, 50, -55, -54, 0, 8.4, STEEL, TEAL);
part.block(48, 50, -47, -46, 0, 13.4, STEEL, TEAL);
part.slab(52, 61.4, -61.4, -48, 5, undefined, STEEL, TEAL);
part.steps(59.8, -39, '-z', 3.2, 0, 5, STEEL, TEAL);
part.block(54, 57, -52, -50, 5, 6.2, CLAY, SAND);
part.container(42, -50, 7);
part.block(46, 49, -60, -58, 0, 2.4, CLAY, SAND);
part.block(53, 55, -44, -42, 0, 1.2, CLAY, SAND);
part.block(39, 42, -44, -41.5, 0, 3, CLAY, SAND);
part.block(44, 47, -44, -41, 19, 21.4, STEEL, TEAL);
part.block(64, 66, -44, -42.8, 0, 3.4, STEEL, EMBER);
part.block(62, 64, -53, -51.8, 0, 3.4, STEEL, EMBER);

const pads: Pad[] = [
  // Lane to the workshop roof
  { at: [32, 0, -3], to: [23, 8, 0], apex: 12 },
  // Up the flue to its ledge, and out through its arch onto the hall
  { at: [48, 0, 0], to: [40.6, 13.6, 0], apex: 18 },
  { at: [41.5, 13.6, 2], to: [8.6, 8.4, 1], apex: 17 },
  // Yard to the aqueduct, and from there onto the hall
  { at: [-12, 0, 37], to: [-12, 15, 46], apex: 20 },
  { at: [10, 15, 46], to: [1, 8.4, 8], apex: 19 },
  // Silos: ground, first roof, second roof
  { at: [47.5, 0, 32], to: [41, 14, 32], apex: 19 },
  { at: [44, 15, 46], to: [55, 22, 45], apex: 26 },
  // Warehouse: yard to the middle tooth, top tooth to the workshop roof
  { at: [32, 0, -50], to: [40, 14, -50], apex: 19 },
  { at: [58, 14, -51], to: [57, 19, -42], apex: 23 },
  { at: [50, 19, -41], to: [23, 8, 0], apex: 24 },
];

// ---- Lamps, drawn only: centre, then size
const LAMPS: [number, number, number, number, number, number, number][] = [
  // Around the pit and under the hall roof
  [0, 3.8, 6.47, 13, 0.1, 0.06, TEAL],
  [6.47, 3.8, 0, 0.06, 0.1, 13, TEAL],
  [0, 0.34, 4.01, 8, 0.08, 0.04, TEAL],
  [4.01, 0.34, 0, 0.04, 0.08, 8, TEAL],
  [0, 3.57, 8, 14, 0.06, 0.2, EMBER],
  [8, 3.57, 0, 0.2, 0.06, 14, EMBER],
  [0, 7.97, 7.4, 15, 0.06, 0.25, EMBER],
  [7.4, 7.97, 0, 0.25, 0.06, 15, EMBER],
  // Fire showing through slits in the hall
  ...[-7.6, -6.4, -5.2].map((x): [number, number, number, number, number, number, number] => [x, 1.7, 10.01, 0.22, 1.8, 0.04, EMBER]),
  ...[3.6, 4.8, 6, 7.2].map((z): [number, number, number, number, number, number, number] => [10.01, 1.7, z, 0.04, 1.8, 0.22, EMBER]),
  // Workshop floors
  [18.8, 3.57, 0, 0.2, 0.06, 13, TEAL],
  [23, 3.57, 0, 0.2, 0.06, 13, TEAL],
  [18.8, 7.57, 0, 0.2, 0.06, 13, TEAL],
  [24, 7.57, 0, 0.2, 0.06, 13, TEAL],
  // Tunnels, the drying shed and the chimneys
  [17, 2.67, 18.5, 0.2, 0.06, 8, EMBER],
  [21, 2.67, 18.5, 0.2, 0.06, 8, EMBER],
  [25, 2.67, 18.5, 0.2, 0.06, 8, EMBER],
  [-1, 3.07, 22, 6.5, 0.06, 0.25, SAND],
  [6.5, 3.07, 22, 5, 0.06, 0.25, SAND],
  [19, 30.6, 21, 3.08, 0.35, 3.08, EMBER],
  [19, 29.6, 21, 3.08, 0.15, 3.08, EMBER],
  [23, 9.5, 16, 2.08, 0.2, 2.08, EMBER],
  [23, 2.37, -26, 0.2, 0.06, 4, TEAL],
  [21.2, 11.1, -21, 15, 0.1, 1.24, TEAL],
];

const spawnHalf: [number, number][] = [
  [-38, 49], [54, 12], [18, 59], [-59, 23], [-26, 23], [24, 25], [-10, 54], [50, 39], [-42, 7], [-63, 4], [3, 35], [-42, 24], [0, 64],
];

export const kiln: MapDef = {
  id: 'kiln',
  name: 'Kiln',
  half,
  ceiling: 56,
  boxes: [...whole.boxes, ...part.boxes, ...turned(part.boxes, PAINT)],
  pads: bothPads(pads),
  spawns: spawnHalf.flatMap(([x, z]): [number, number][] => [[x, z], [-x, -z]]),
  places: both([
    [19, 0, 0],
    [19, 4, 4],
    [21, 0, 19],
    [16, 3.5, 19],
    [0, 0, 22],
    [-1, 4, 14],
    [8, 4, 6],
    [22, 0, -17],
    [13, 0, 0],
    [23, 8, 0],
    [8, 8.4, 0],
    [48, 0, -4],
    [40.5, 13.6, 0],
    [-12, 15, 46],
    [30, 15, 46],
    [0, 0, 57],
    [0, 0, 40],
    [40, 14, 32],
    [56, 22, 44],
    [39.5, 0, 46],
    [49, 0, 15.5],
    [41.5, 0, -21],
    [50, 0, -50],
    [56, 5, -56],
    [40, 14, -50],
    [52, 19, -42],
  ]),
  perches: both([[47, 34, 58], [54, 22, 30], [-27, 30, 35], [14, 24, 8.5], [44, 25, -21], [39, 19, -43], [-29.5, 27, 55.5], [23, 11, 57]]),
  core: { x: 0, z: 0, half: 4.2, floor: 0.4, top: 3.4, spots: [[0, 0.4, 0], [3, 0.4, -3], [-3, 0.4, 3], [3, 0.4, 0], [-3, 0.4, 0]] },
  drones: both([
    [13, 3, 8],
    [0, 10, 0],
    [20, 9, -18],
    [48, 18, 0],
    [0, 19, 40],
    [34, 16, -44],
  ]),
  look: {
    sky: 0x1a0f16,
    floor: 0x7d6a60,
    grid: [0x8a5236, 0x3d2a28],
    core: 0x4dffd2,
    clad: { [BRICK]: 'brick', [CLAY]: 'brick', [STEEL]: 'ribs', [PLASTER]: 'wall', [PAINT[PLASTER]]: 'wall' },
    // Sea green paint to the east and south, ochre to the west and north, on the same bricks and rust
    coats: [
      {
        [BRICK]: [[0xb07050, 0x47807a], [0xa0705a, 0xc9b490]],
        [CLAY]: [[0xa9794f, 0x47807a], [0x94705a, 0x5a7f78]],
        [STEEL]: [[0x8c7f74, 0x47807a], [0x96735a, 0xc08a4a]],
        [PLASTER]: [[0x5c8a84, 0xd8cba8], [0x6c9084, 0x9a5a44]],
      },
      {
        [BRICK]: [[0xb07050, 0xc08a3a], [0xa0705a, 0xc9b490]],
        [CLAY]: [[0xa9794f, 0xb98438], [0x94705a, 0xa87838]],
        [STEEL]: [[0x8c7f74, 0xb98438], [0x96735a, 0xc08a4a]],
        [PAINT[PLASTER]]: [[0xb08a44, 0xe0cfa4], [0xb09262, 0x9a5a44]],
      },
    ],
    bounds: [[0x8c6a5c, 0x47807a, 'brick'], [0x8c6a5c, 0xa87838, 'brick']],
    wet: 0.3,
    air: { top: 0x221c3c, haze: 0x7a4a58, warm: 0xff5a24, fog: 0x6a3c48, power: [1, 0.9, 0.9, 0.9] },
    town: { color: 0x4a2a38, lit: 0.45 },
    light: { sun: 0xffc48a, up: 0xd8c4cc, down: 0x9a7a68, fill: 0xc8b4d0, around: 3, exposure: 1.34 },
  },
  decorate(group) {
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), LAMPS.length * 2);
    const at = new THREE.Matrix4();
    const color = new THREE.Color();
    LAMPS.forEach(([x, y, z, w, h, d, tint], i) => {
      for (const s of [1, -1]) {
        const n = i * 2 + (s === 1 ? 0 : 1);
        lamps.setMatrixAt(n, at.makeScale(w, h, d).setPosition(s * x, y, s * z));
        lamps.setColorAt(n, color.set(s === 1 ? tint : ((PAINT as Record<number, number>)[tint] ?? tint)));
      }
    });
    group.add(lamps);
  },
};
