import type * as THREE from 'three';

/** Building blocks for arenas. Everything solid is an axis-aligned box. */

export interface Box {
  min: [number, number, number];
  max: [number, number, number];
  color: number;
  glow: number;
}

type Spot = [x: number, y: number, z: number];

export interface MapDef {
  id: string;
  name: string;
  /** half the arena's width; it is always square and centred on 0,0 */
  half: number;
  /** nobody can fly above this */
  ceiling: number;
  boxes: Box[];
  /** x, z on the floor; at least 8, spread out */
  spawns: [number, number][];
  /** where bots wander, as standable spots */
  places: Spot[];
  /** power core: a square zone charging the suit of whoever holds it alone on foot */
  core: { x: number; z: number; half: number; floor: number; top: number; spots: Spot[] };
  /** practice drones shown in warm-up */
  drones: Spot[];
  look: { sky: number; floor: number; grid: [number, number]; core: number };
  /** extra scenery with no collision */
  decorate?: (group: THREE.Group) => void;
}

export function kit() {
  const boxes: Box[] = [];
  function add(cx: number, cz: number, w: number, d: number, y0: number, h: number, color = 0x2a3140, glow = 0x35b8ff) {
    boxes.push({ min: [cx - w / 2, y0, cz - d / 2], max: [cx + w / 2, y0 + h, cz + d / 2], color, glow });
  }

  /** Walls around the edge. */
  function walls(half: number, height = 14, color = 0x1b2130, glow = 0x22304a) {
    const w = half * 2 + 4;
    for (const s of [1, -1]) {
      add(0, s * (half + 1), w, 2, 0, height, color, glow);
      add(s * (half + 1), 0, 2, w, 0, height, color, glow);
    }
  }

  /** Hollow hideout: thin walls, a roof, and doorways on the two sides facing the arena centre. */
  function building(cx: number, cz: number, w: number, d: number, h: number, sx: number, sz: number) {
    const t = 0.5;
    const door = 1.8;
    const dh = 2.2;
    const col = 0x2d3547;
    const glow = 0xb06bff;
    add(cx, cz, w, d, h, 0.4, col, glow);
    for (const s of [1, -1]) {
      const z = cz + s * (d / 2 - t / 2);
      if (s === -sz) {
        const seg = (w - door) / 2;
        add(cx - (door + seg) / 2, z, seg, t, 0, h, col, glow);
        add(cx + (door + seg) / 2, z, seg, t, 0, h, col, glow);
        add(cx, z, door, t, dh, h - dh, col, glow);
      } else {
        add(cx, z, w, t, 0, h, col, glow);
      }
      const x = cx + s * (w / 2 - t / 2);
      const len = d - 2 * t;
      if (s === -sx) {
        const seg = (len - door) / 2;
        add(x, cz - (door + seg) / 2, t, seg, 0, h, col, glow);
        add(x, cz + (door + seg) / 2, t, seg, 0, h, col, glow);
        add(x, cz, t, door, dh, h - dh, col, glow);
      } else {
        add(x, cz, t, len, 0, h, col, glow);
      }
    }
  }

  /** Open-ended covered passage running along z. */
  function container(cx: number, cz: number, len: number) {
    add(cx - 1.5, cz, 0.3, len, 0, 2.4, 0x34403a, 0x3ddc84);
    add(cx + 1.5, cz, 0.3, len, 0, 2.4, 0x34403a, 0x3ddc84);
    add(cx, cz, 3.3, len, 2.4, 0.3, 0x34403a, 0x3ddc84);
  }

  return { boxes, add, walls, building, container };
}
