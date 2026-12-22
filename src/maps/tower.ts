import * as THREE from 'three';
import { kit, type MapDef } from './kit.ts';

const { boxes, add, walls, building, container } = kit();
const half = 44;
walls(half);

// Central tower with stairs on two sides
// The base is split in two with a lintel on top, leaving a tunnel through the middle
add(0, 3, 10, 4, 0, 5, 0x323a4d, 0xff8a3d);
add(0, -3, 10, 4, 0, 5, 0x323a4d, 0xff8a3d);
add(0, 0, 10, 2, 2.4, 2.6, 0x323a4d, 0xff8a3d);
add(0, 0, 4, 4, 5, 4, 0x3b4459, 0xff8a3d);
for (const s of [1, -1]) {
  add(0, s * 6, 4, 2, 0, 4, 0x2c3344);
  add(0, s * 8, 4, 2, 0, 3, 0x2c3344);
  add(0, s * 10, 4, 2, 0, 2, 0x2c3344);
  add(0, s * 12, 4, 2, 0, 1, 0x2c3344);
}

// Corner bunkers with step-ups, pillars and floating pads above
for (const sx of [1, -1]) {
  for (const sz of [1, -1]) {
    building(sx * 26, sz * 26, 10, 10, 3, sx, sz);
    add(sx * 28, sz * 28, 1.6, 1.6, 0, 1.2, 0x3a3f33, 0xffe08a);
    add(sx * 13, sz * 13, 2.5, 2.5, 0, 16, 0x252c3b, 0x35b8ff);
    add(sx * 19, sz * 19, 6, 6, 9, 0.6, 0x39445c, 0x35b8ff);
  }
}

// Cover walls and crates
for (const s of [1, -1]) {
  add(s * 17, 0, 1.5, 8, 0, 2.4, 0x2f384b);
  add(0, s * 24, 8, 1.5, 0, 2.4, 0x2f384b);
  add(s * 8, s * 19, 2, 2, 0, 1.2, 0x3a3f33, 0xffe08a);
  add(s * 21, s * -7, 2, 2, 0, 1.2, 0x3a3f33, 0xffe08a);
  add(s * 31, s * 3, 2.4, 2.4, 0, 1.2, 0x3a3f33, 0xffe08a);
  add(s * -9, s * 33, 2.4, 2.4, 0, 1.2, 0x3a3f33, 0xffe08a);
  // High platforms only suits can reach
  add(0, s * 32, 10, 6, 13, 0.6, 0x39445c, 0x35b8ff);
  add(s * 35, 0, 6, 6, 17, 0.6, 0x39445c, 0x35b8ff);
  // Covered passages to slip through on foot
  container(s * 30, s * -14, 8);
  container(s * -24, s * -3, 7);
}

const spawns: [number, number][] = [
  [38, 10],
  [-38, -10],
  [10, -38],
  [-10, 38],
  [38, -14],
  [-38, 14],
  [-14, -38],
  [14, 38],
];

export const tower: MapDef = {
  id: 'tower',
  name: 'Tower',
  half,
  ceiling: 40,
  boxes,
  spawns,
  places: [
    ...spawns.map(([x, z]): [number, number, number] => [x, 0, z]),
    ...[1, -1].flatMap((x) => [1, -1].map((z): [number, number, number] => [x * 26, 0, z * 25])),
    [0, 0, 0],
  ],
  core: { x: 0, z: 0, half: 5.4, floor: 5, top: 8.5, spots: [[4, 5, 0], [-4, 5, 0], [0, 5, 4], [0, 5, -4]] },
  drones: [
    [0, 12, 0],
    [18, 3, 10],
    [-18, 4, -10],
    [10, 6, -24],
    [-10, 2.5, 24],
    [30, 10, -28],
  ],
  look: { sky: 0x0a0d14, floor: 0x222a3a, grid: [0x2b5a85, 0x1c2738], core: 0xffb347 },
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
