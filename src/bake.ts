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
/** Points are worked out in patches this many wide, which share one short list of what is near enough to matter. */
const PATCH = 16;
/** Anything that starts this high up, and walls taller than this, are mostly seen from afar, so half as fine will do. */
const HIGH = 12;
/** Numbers kept per lamp, and the least light worth adding. */
const LAMP = 11;
const FAINT = 0.006;

/** Things near each square of floor, so each patch only checks its neighbours. */
function byCell<T>(half: number, items: T[], bounds: (t: T) => [number, number, number, number]) {
  const n = Math.ceil((half * 2 + 8) / CELL);
  const cells: number[][] = Array.from({ length: n * n }, () => []);
  const at = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + half + 4) / CELL)));
  items.forEach((item, k) => {
    const [x0, z0, x1, z1] = bounds(item);
    for (let i = at(x0); i <= at(x1); i++) for (let j = at(z0); j <= at(z1); j++) cells[j * n + i].push(k);
  });
  const seen = new Uint32Array(items.length);
  let turn = 0;
  /** Everything over this stretch of floor that passes the check. */
  return (x0: number, z0: number, x1: number, z1: number, keep: (t: T) => boolean) => {
    const out: T[] = [];
    turn++;
    for (let j = at(z0); j <= at(z1); j++) {
      for (let i = at(x0); i <= at(x1); i++) {
        for (const k of cells[j * n + i]) {
          if (seen[k] === turn) continue;
          seen[k] = turn;
          if (keep(items[k])) out.push(items[k]);
        }
      }
    }
    return out;
  };
}

/** `detail` is a share of the usual points along each side: half of them takes a quarter of the time. */
export function bakeLight(faces: Face[], boxes: Box[], lamps: Lamp[], half: number, detail = 1) {
  // Pack the faces in rows, tallest first
  let x = 0;
  let y = 0;
  let row = 0;
  const spots = new Map<Face, [number, number, number, number]>();
  const texels = (m: number, fine: number) => Math.min(WIDTH, Math.max(2, Math.ceil(m * fine) + 1));
  for (const f of [...faces].sort((a, b) => b.h - a.h)) {
    const fine = Math.min(f.o.y, f.o.y + f.v.y * f.h) > HIGH || (f.v.y && f.h > HIGH) ? (PER_METRE * detail) / 2 : PER_METRE * detail;
    const w = texels(f.w, fine);
    const h = texels(f.h, fine);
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

  const near = byCell(half, boxes, (b) => [b.min.x, b.min.z, b.max.x, b.max.z]);
  const lit = byCell(half, lamps, (l) => [l.p.x - l.reach, l.p.z - l.reach, l.p.x + l.reach, l.p.z + l.reach]);
  let roofs: Box[] = [];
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
    for (const { min, max } of roofs) {
      if (px > min.x && px < max.x && pz > min.z && pz < max.z && max.y > py) c = Math.max(c, Math.exp(-Math.max(0, min.y - py) / 6));
    }
    return c;
  };

  const patch = new THREE.Box3();
  const ahead = new THREE.Box3();
  const corner = new THREE.Vector3();
  const lamp = new Float64Array(LAMP * 512);
  for (const [f, [ax, ay, w, h]] of spots) {
    f.light = [(ax + 0.5) / WIDTH, (ay + 0.5) / height, (w - 1) / WIDTH, (h - 1) / height];
    const { o, u, v, n } = f;
    const along = (i: number) => Math.max(0.02, Math.min(f.w - 0.02, (i / (w - 1)) * f.w));
    const up = (j: number) => Math.max(0.02, Math.min(f.h - 0.02, (j / (h - 1)) * f.h));
    for (let j0 = 0; j0 < h; j0 += PATCH) for (let i0 = 0; i0 < w; i0 += PATCH) {
      const j1 = Math.min(h, j0 + PATCH);
      const i1 = Math.min(w, i0 + PATCH);
      patch.makeEmpty();
      for (const s of [along(i0), along(i1 - 1)]) for (const t of [up(j0), up(j1 - 1)]) patch.expandByPoint(corner.copy(o).addScaledVector(u, s).addScaledVector(v, t));
      const { min: lo, max: hi } = patch;
      roofs = near(lo.x - 1.6, lo.z - 1.6, hi.x + 1.6, hi.z + 1.6, (b) => b.max.y > lo.y && b.max.x > lo.x - 1.6 && b.min.x < hi.x + 1.6 && b.max.z > lo.z - 1.6 && b.min.z < hi.z + 1.6);
      // Lamps in front of the surface that add enough to see, as plain numbers: place, direction, colour, reach and
      // how far they are in front, which is the same for the whole surface
      let lights = 0;
      for (const l of lit(lo.x, lo.z, hi.x, hi.z, () => true)) {
        const front = (l.p.x - o.x) * n.x + (l.p.y - o.y) * n.y + (l.p.z - o.z) * n.z;
        const d = patch.distanceToPoint(l.p);
        if (front <= 0 || d >= l.reach) continue;
        const { r, g, b } = l.color;
        if (((Math.max(r, g, b) * 1.2) / (d * d + 0.35)) * (1 - d / l.reach) ** 2 < FAINT) continue;
        lamp.set([l.p.x, l.p.y, l.p.z, l.n.x, l.n.y, l.n.z, r, g, b, l.reach, front], lights);
        lights += LAMP;
        if (lights === lamp.length) break;
      }
      // Corners are felt for up to FAR in front of the surface, and that far around there
      patch.union(ahead.copy(patch).translate(corner.copy(n).multiplyScalar(FAR))).expandByScalar(FAR);
      const list = near(lo.x, lo.z, hi.x, hi.z, (b) => patch.intersectsBox(b as unknown as THREE.Box3));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        // Stay just inside the edge so corners are not read as covered
        const s = along(i);
        const t = up(j);
        const px = o.x + u.x * s + v.x * t;
        const py = o.y + u.y * s + v.y * t;
        const pz = o.z + u.z * s + v.z * t;
        let dark = 0;
        for (const [r, k] of TAPS) dark += k * Math.max(0, 1 - room(list, px + n.x * r, py + n.y * r, pz + n.z * r) / r);
        const qx = px + n.x * 0.4;
        const qy = py + n.y * 0.4 + 0.05;
        const qz = pz + n.z * 0.4;
        const roof = !roofs.length ? 0 : (cover(qx, qy, qz) * 2 + cover(qx + 1.1, qy, qz) + cover(qx - 1.1, qy, qz) + cover(qx, qy, qz + 1.1) + cover(qx, qy, qz - 1.1)) / 6;
        const at = (ay + j) * WIDTH + ax + i;
        shade[at] = 255 * Math.max(0.12, 1 - dark) * (1 - 0.6 * roof);

        let r = 0;
        let g = 0;
        let b = 0;
        for (let k = 0; k < lights; k += LAMP) {
          const lx = lamp[k] - px;
          const ly = lamp[k + 1] - py;
          const lz = lamp[k + 2] - pz;
          const reach = lamp[k + 9];
          const d2 = lx * lx + ly * ly + lz * lz;
          if (d2 > reach * reach) continue;
          const d = Math.sqrt(d2) + 0.001;
          const away = 0.2 - (lx * lamp[k + 3] + ly * lamp[k + 4] + lz * lamp[k + 5]) / d;
          if (away <= 0) continue;
          const fade = 1 - d / reach;
          const e = ((lamp[k + 10] * away) / (d * (d2 + 0.35))) * fade * fade;
          r += lamp[k + 6] * e;
          g += lamp[k + 7] * e;
          b += lamp[k + 8] * e;
        }
        // Under a roof light goes from wall to wall, so no corner of a room is black
        light[at * 4] = half16(Math.min(r + roof * BOUNCE, 60));
        light[at * 4 + 1] = half16(Math.min(g + roof * BOUNCE * 0.86, 60));
        light[at * 4 + 2] = half16(Math.min(b + roof * BOUNCE * 0.74, 60));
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
const FAR = TAPS[TAPS.length - 1][0];
const BOUNCE = 0.42;
