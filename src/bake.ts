/** Works out soft shadows in corners and coloured light from the strips once per map, so neither costs anything per frame. */
import * as THREE from 'three';
import type { Box } from './world.ts';

/** One flat rectangle of the arena. `u` and `v` are unit vectors along its sides, w and h its size in metres. */
export interface Face {
  o: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
  n: THREE.Vector3;
  w: number;
  h: number;
  /** where it landed in the baked texture: x, y, width, height from 0 to 1 */
  light: [number, number, number, number];
}

/** A small light facing `n`. */
export interface Lamp {
  p: THREE.Vector3;
  n: THREE.Vector3;
  color: THREE.Color;
  reach: number;
}

const CELL = 4;
const PER_METRE = 4;
const WIDTH = 1024;

/** Things near each square of floor, so each point only checks its neighbours. */
function byCell<T>(half: number, items: T[], bounds: (t: T) => [number, number, number, number]) {
  const n = Math.ceil((half * 2 + 8) / CELL);
  const cells: T[][] = Array.from({ length: n * n }, () => []);
  const at = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + half + 4) / CELL)));
  for (const item of items) {
    const [x0, z0, x1, z1] = bounds(item);
    for (let i = at(x0); i <= at(x1); i++) for (let j = at(z0); j <= at(z1); j++) cells[j * n + i].push(item);
  }
  return (x: number, z: number) => cells[at(z) * n + at(x)];
}

export function bakeLight(faces: Face[], boxes: Box[], lamps: Lamp[], half: number) {
  // Pack the faces in rows, tallest first
  let x = 0;
  let y = 0;
  let row = 0;
  const spots = new Map<Face, [number, number, number, number]>();
  const texels = (m: number) => Math.min(WIDTH, Math.max(2, Math.ceil(m * PER_METRE) + 1));
  for (const f of [...faces].sort((a, b) => b.h - a.h)) {
    const w = texels(f.w);
    const h = texels(f.h);
    if (x + w > WIDTH) {
      x = 0;
      y += row;
      row = 0;
    }
    spots.set(f, [x, y, w, h]);
    x += w;
    row = Math.max(row, h);
  }
  const height = y + row;
  const light = new Uint16Array(WIDTH * height * 4);
  const shade = new Uint8Array(WIDTH * height);

  const near = byCell(half, boxes, (b) => [b.min.x - 2, b.min.z - 2, b.max.x + 2, b.max.z + 2]);
  const lit = byCell(half, lamps, (l) => [l.p.x - l.reach, l.p.z - l.reach, l.p.x + l.reach, l.p.z + l.reach]);
  const half16 = THREE.DataUtils.toHalfFloat;

  /** Distance to the nearest solid thing. */
  const room = (list: Box[], px: number, py: number, pz: number) => {
    let best = py * py * Math.sign(py);
    for (const { min, max } of list) {
      const dx = px < min.x ? min.x - px : px > max.x ? px - max.x : 0;
      const dy = py < min.y ? min.y - py : py > max.y ? py - max.y : 0;
      const dz = pz < min.z ? min.z - pz : pz > max.z ? pz - max.z : 0;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return best > 0 ? Math.sqrt(best) : 0;
  };
  /** How much the sky overhead is covered, by nearby roofs most. */
  const cover = (px: number, py: number, pz: number) => {
    let c = 0;
    for (const { min, max } of near(px, pz)) {
      if (px > min.x && px < max.x && pz > min.z && pz < max.z && max.y > py) c = Math.max(c, Math.exp(-Math.max(0, min.y - py) / 6));
    }
    return c;
  };

  for (const [f, [ax, ay, w, h]] of spots) {
    f.light = [(ax + 0.5) / WIDTH, (ay + 0.5) / height, (w - 1) / WIDTH, (h - 1) / height];
    const { o, u, v, n } = f;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        // Stay just inside the edge so corners are not read as covered
        const s = Math.max(0.02, Math.min(f.w - 0.02, (i / (w - 1)) * f.w));
        const t = Math.max(0.02, Math.min(f.h - 0.02, (j / (h - 1)) * f.h));
        const px = o.x + u.x * s + v.x * t;
        const py = o.y + u.y * s + v.y * t;
        const pz = o.z + u.z * s + v.z * t;
        const list = near(px, pz);
        let dark = 0;
        for (const [r, k] of TAPS) dark += k * Math.max(0, 1 - room(list, px + n.x * r, py + n.y * r, pz + n.z * r) / r);
        const qx = px + n.x * 0.4;
        const qy = py + n.y * 0.4 + 0.05;
        const qz = pz + n.z * 0.4;
        const roof = (cover(qx, qy, qz) * 2 + cover(qx + 1.1, qy, qz) + cover(qx - 1.1, qy, qz) + cover(qx, qy, qz + 1.1) + cover(qx, qy, qz - 1.1)) / 6;
        const at = (ay + j) * WIDTH + ax + i;
        shade[at] = 255 * Math.max(0.12, 1 - dark) * (1 - 0.6 * roof);

        let r = 0;
        let g = 0;
        let b = 0;
        for (const l of lit(px, pz)) {
          const lx = l.p.x - px;
          const ly = l.p.y - py;
          const lz = l.p.z - pz;
          const d2 = lx * lx + ly * ly + lz * lz;
          if (d2 > l.reach * l.reach) continue;
          const d = Math.sqrt(d2) + 0.001;
          const facing = (lx * n.x + ly * n.y + lz * n.z) / d;
          const away = -(lx * l.n.x + ly * l.n.y + lz * l.n.z) / d;
          if (facing <= 0 || away <= -0.2) continue;
          const fade = 1 - d / l.reach;
          const e = ((facing * (away + 0.2)) / (d2 + 0.35)) * fade * fade;
          r += l.color.r * e;
          g += l.color.g * e;
          b += l.color.b * e;
        }
        light[at * 4] = half16(Math.min(r, 60));
        light[at * 4 + 1] = half16(Math.min(g, 60));
        light[at * 4 + 2] = half16(Math.min(b, 60));
        light[at * 4 + 3] = half16(1);
      }
    }
  }

  const tex = (t: THREE.DataTexture) => {
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.channel = 1;
    t.needsUpdate = true;
    return t;
  };
  return {
    lightMap: tex(new THREE.DataTexture(light, WIDTH, height, THREE.RGBAFormat, THREE.HalfFloatType)),
    aoMap: tex(new THREE.DataTexture(shade, WIDTH, height, THREE.RedFormat)),
  };
}

/** How far out to feel for corners, and how much each counts. */
const TAPS: [number, number][] = [[0.12, 0.2], [0.35, 0.25], [0.8, 0.25], [1.7, 0.25]];
