import * as THREE from 'three';
import { kit, turned, type MapDef } from './kit.ts';

/**
 * A packed brickworks. The core lies on the floor of the firing hall in the middle, overlooked by a gallery and open to
 * the sky, so holding it means being shot at from above. Everything around it is built once and turned half a turn.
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
const half = 30;
whole.walls(half, 12, 0x33262a, 0x6b4038);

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
// Beams across the skylight, to land on and to drop from
part.block(-5, 5, 2.4, 3.4, 8, 8.4, STEEL, EMBER);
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
part.block(18, 20, -4.5, -2.5, 4, 5.2, CLAY, SAND);
part.block(21, 22, 1, 4, 4, 5.2, CLAY, SAND);
part.block(17.5, 20.5, 3, 6, 8, 10.6, CLAY, TEAL);
part.block(23, 25, -6, -4, 8, 9.2, STEEL, TEAL);
part.slab(10, 16, -1.5, 1.5, 4, undefined, STEEL, EMBER);
part.block(10, 16, -1.5, -1.2, 4, 5, STEEL, EMBER);

// ---- South-east: tunnel kilns with a walkable top and the tall chimney
for (const [z0, z1] of [[14, 18], [20, 23]]) {
  part.block(18, 20, z0, z1, 0, 3.1, BRICK, EMBER);
  part.block(22, 24, z0, z1, 0, 3.1, BRICK, EMBER);
  part.block(26, 27, z0, z1, 0, 3.1, BRICK, EMBER);
}
part.block(14, 16, 14, 23, 0, 3.1, BRICK, EMBER);
part.slab(14, 27, 14, 23, 3.5, undefined, BRICK, EMBER);
part.steps(13, 24, '-z', 2, 0, 3.5, STEEL, EMBER);
part.block(12, 14, 16, 18, 0, 3.5, STEEL, EMBER);
part.block(17.5, 20.5, 19.5, 22.5, 3.5, 21, BRICK, EMBER);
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

// ---- Stubs that break up the long lanes along the edge
part.block(28.9, 30, 3, 5, 0, 3, STEEL, EMBER);
part.block(27, 28.1, -3, -1, 0, 3, STEEL, EMBER);
part.block(0, 1, 27, 30, 0, 3.4, STEEL, EMBER);
part.block(11, 12, 25, 28, 0, 3.4, STEEL, EMBER);
part.block(-10, -9, 27, 30, 0, 3.4, STEEL, EMBER);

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
  [17, 3.07, 18.5, 0.2, 0.06, 8, EMBER],
  [21, 3.07, 18.5, 0.2, 0.06, 8, EMBER],
  [25, 3.07, 18.5, 0.2, 0.06, 8, EMBER],
  [-1, 3.07, 22, 6.5, 0.06, 0.25, SAND],
  [6.5, 3.07, 22, 5, 0.06, 0.25, SAND],
  [19, 19.6, 21, 3.08, 0.35, 3.08, EMBER],
  [19, 18.6, 21, 3.08, 0.15, 3.08, EMBER],
  [23, 9.5, 16, 2.08, 0.2, 2.08, EMBER],
  [23, 2.37, -26, 0.2, 0.06, 4, TEAL],
  [21.2, 11.1, -21, 15, 0.1, 1.24, TEAL],
];

type Spot = [number, number, number];
const both = (list: Spot[]): Spot[] => list.flatMap(([x, y, z]): Spot[] => [[x, y, z], [-x, y, -z]]);
const spawnHalf: [number, number][] = [[29, 27], [6, 28], [-5, 28], [28, -28], [14, -28], [29, 0]];

export const kiln: MapDef = {
  id: 'kiln',
  name: 'Kiln',
  half,
  ceiling: 32,
  boxes: [...whole.boxes, ...part.boxes, ...turned(part.boxes, PAINT)],
  pads: [],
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
  ]),
  core: { x: 0, z: 0, half: 4.2, floor: 0.4, top: 3.4, spots: [[0, 0.4, 0], [3, 0.4, -3], [-3, 0.4, 3], [3, 0.4, 0], [-3, 0.4, 0]] },
  drones: both([
    [13, 3, 8],
    [0, 10, 0],
    [20, 9, -18],
  ]),
  look: { sky: 0x1a0f16, floor: 0x3a2d2b, grid: [0x8a5236, 0x3d2a28], core: 0x4dffd2 },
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
