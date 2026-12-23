/** Idea 1: a town on two slopes that face each other, with the seed hall over the stream between them. */
import * as THREE from 'three';
import { Build, V, type P } from './kit.ts';
import { firs, ridges, rough, terrain } from './land.ts';
import { arcade, bed, BLOOM, bench, cabin, columns, CROPS, DEEP, drawers, glasshouse, GREEN, house, lines, post, rail, rope, rover, stake, SAGE, stairs, stall, vaultDoor, washing } from './town.ts';
import type { Concept } from './stage.ts';

const HALF = 72;
const [T1, T2, T3, TOP] = [6, 12, 19, 33];
/** x from, x to, and where the walls up to the first, second and third terrace stand. */
const STEPS: [number, number, number, number, number][] = [
  [-72, -45, 19, 33, 48],
  [-45, -20, 23, 37, 51],
  [-20, 20, 28, 28, 47],
  [20, 46, 22, 36, 50],
  [46, 72, 18, 32, 47],
];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const height = (x: number, z: number) => {
  const a = Math.abs(z), out = Math.max(0, Math.abs(x) - HALF), base = x < 0 ? -out * 0.42 + Math.max(0, out - 190) * 0.42 : out * 0.2;
  const far = Math.max(0, a - 66), open = x < -HALF ? 1 / (1 + out * 0.004) : 1;
  const peaks = ridges(x, z, 520) * smooth(66, 260, a) * 175 * (1 - 0.35 * smooth(0, 300, out) * (x < 0 ? 1 : 0)) + (x > 0 ? smooth(140, 420, out) * (60 + 190 * ridges(x, z, 460)) : 0);
  return base + smooth(12 + (x < 0 ? out * 0.5 : 0), 74 + (x < 0 ? out * 0.6 : 0), a) * TOP + far * 0.42 * open + peaks + rough(x, z, 90) * 9 * smooth(0, 30, Math.max(out, far));
};

/** The ribs of the hall make the shape of a seed pod: widest in the middle, a point at both ends. */
const POD = { long: 27, wide: 12.5, tall: 16.5 };
const rib = (x: number, a: number, grow = 0) => {
  const t = Math.abs(x) / POD.long, k = Math.sqrt(Math.max(0, 1 - t ** 2.2)), y = (POD.tall + grow) * (0.42 + 0.58 * k), w = (POD.wide + grow) * (0.24 + 0.76 * k);
  return V(x, Math.sin(a) ** 0.82 * y + 5 * Math.max(0, t - 0.75) ** 1.3, Math.cos(a) * w);
};

function hall(b: Build) {
  const bays = 10, step = (POD.long * 2) / bays;
  for (let i = 0; i <= bays; i++) {
    const x = -POD.long + step * i, line = Array.from({ length: 37 }, (_, k) => rib(x, (k / 36) * Math.PI));
    b.sweep('wood', i % 2 ? 0xc4915a : 0xb07d48, line, 0.5, 0.95, { side: [1, 0, 0], taper: (t) => 1.25 - 0.5 * Math.sin(t * Math.PI) });
    for (const s of [0, Math.PI]) { const f = rib(x, s); b.box('ceramic', 0xece6d8, x, 0, f.z, 1.5, 1.1, 1.7); b.box('copper', 0xc07c48, x, 1.1, f.z, 0.8, 0.22, 1.3); }
  }
  // Long timbers, and a keel that runs on into a point at both ends
  for (const a of [0.55, 0.85, 1.2, Math.PI - 1.2, Math.PI - 0.85, Math.PI - 0.55]) b.sweep('wood', 0xb98650, Array.from({ length: 41 }, (_, k) => rib(-POD.long + (POD.long * 2 * k) / 40, a)), 0.26, 0.36, { up: [0, 1, 0] });
  b.sweep('wood', 0x9a6a3c, [V(-POD.long - 5, 15.5), V(-POD.long - 2.6, 12.6), ...Array.from({ length: 41 }, (_, k) => rib(-POD.long + (POD.long * 2 * k) / 40, Math.PI / 2, 0.5)), V(POD.long + 2.6, 12.6), V(POD.long + 5, 15.5)], 0.7, 0.9, { side: [0, 0, 1], taper: (t) => 0.35 + 0.65 * Math.min(1, Math.min(t, 1 - t) * 9) });
  // The shell: scales that make power, white seams, and a glass ridge. Below head height of a mech it is open
  for (let i = 0; i < bays; i++) for (const s of [0, 1]) {
    const x0 = -POD.long + step * i + 0.3, x1 = x0 + step - 0.6, at = (a: number) => (s ? Math.PI - a : a);
    const sheet = (k: 'solar' | 'wood' | 'glass' | 'ceramic', c: number, a0: number, a1: number, g: number, nv = 14) => b.grid(k, c, 6, nv, (u, v) => rib(x0 + (x1 - x0) * u, at(a0 + (a1 - a0) * v), g), (u, v) => [u * 5.2, v * (a1 - a0) * 13.5]);
    const low = 0.42 + 0.1 * (i % 2);
    sheet('solar', 0x1d4684, low, 1.1, 0.62);
    sheet('wood', 0xd0a06a, low, 1.1, 0.4);
    sheet('ceramic', 0xf0eadc, low - 0.03, low, 0.6, 1);
    sheet('ceramic', 0xf0eadc, 1.1, 1.15, 0.6, 1);
    sheet('glass', 0xd8f4ee, 1.15, Math.PI / 2, 0.45, 6);
  }
  // Leaves along the lower edge
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const a = rib(-20 + i * 9, 0.44, 0.7), c = rib(-14 + i * 9, 0.44, 0.7); b.trail([a.x, a.y, s * a.z], [c.x, c.y, s * c.z], [0, 0, s], 2.2, GREEN, 0.85, BLOOM); }

  // The place to hold: a round floor over the water, and the column with every seed they keep
  b.arc('stone', 0xd8cfba, 0, 0, 3.2, 8.6, 0, 1, 0, Math.PI * 2, 'tile', 0x2f8a86);
  b.arc('copper', 0xc98a50, 0, 0, 7.6, 8.62, 0.98, 1.06);
  b.arc('ceramic', 0xf0eadc, 0, 0, 5.3, 5.6, 0.99, 1.05);
  b.arc('ceramic', 0xece6d8, 0, 0, 0, 3.4, 0, 1.4);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; drawers(b, Math.sin(a) * 2.35, 1.4, Math.cos(a) * 2.35, a, 1.28, 6.2); }
  b.arc('copper', 0xc98a50, 0, 0, 0, 3.0, 7.7, 8.0);
  b.arc('algae', 0x6fd08a, 0, 0, 0, 1.6, 8, 13.2);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.beam('wood', 0xb07d48, [Math.cos(a) * 1.75, 8, Math.sin(a) * 1.75], [Math.cos(a) * 1.75, 13.2, Math.sin(a) * 1.75], 0.2, 0.24); }
  b.arc('copper', 0xc07c48, 0, 0, 0, 2.1, 13.2, 13.6);
  b.tube('metal', 0x4b545c, Array.from({ length: 49 }, (_, i) => V(Math.cos((i / 48) * 6.2832) * 4.1, 1.12, Math.sin((i / 48) * 6.2832) * 4.1)), 0.07, 6);
  b.arm(Math.sin(0.9) * 4.4, 1.0, Math.cos(0.9) * 4.4, 0.9 + Math.PI, 0xf2ede0, 0xe2703a, 1.15);
  b.arm(Math.sin(0.9 + Math.PI) * 4.4, 1.0, Math.cos(0.9 + Math.PI) * 4.4, 0.9, 0xf2ede0, 0xe2703a, 1.15);
}

function slope(b: Build) {
  const r = b.rnd;
  STEPS.forEach(([x0, x1, z1, z2, z3], i) => {
    const w = x1 - x0, mid = (x0 + x1) / 2, vault = z1 === z2;
    const wall = (z: number, y0: number, y1: number, deep: number) => columns(b, mid, y0 - 0.3, z, Math.PI, w, y1 - y0 + 0.3, deep, 0x8b867e);
    if (vault) {
      columns(b, -13.4, -0.3, z1, Math.PI, 13.2, T2 + 0.3, 5.5, 0x8b867e);
      columns(b, 13.4, -0.3, z1, Math.PI, 13.2, T2 + 0.3, 5.5, 0x8b867e);
      columns(b, 0, 9.9, z1, Math.PI, 14, T2 - 10, 5.5, 0x8b867e);
    } else {
      wall(z1, 0, T1, 5.5);
      wall(z2, T1, T2, 5.5);
    }
    wall(z3, T2, T3, 5);
    // The floors, with a paved way along each edge
    const top = (y: number, z0: number, zz: number) => { b.box('turf', 0x7a9a45, mid, y - 0.3, (z0 + zz) / 2 + 0.6, w, 0.3, zz - z0 - 1.2); b.box('stone', 0xcfc5ae, mid, y - 0.05, z0 + 2.7, w, 0.09, 3.4); };
    if (!vault) top(T1, z1, z2 + 1);
    top(T2, z2, z3 + 1);
    top(T3, z3, 67);
    for (const [y, z] of vault ? [[T2, z2]] : [[T1, z1], [T2, z2], [T3, z3]]) rail(b, [x0 + 1, y, z + 0.9], [x1 - 1, y, z + 0.9], 0.8);
    void i;
  });
  columns(b, 0, T3 - 0.3, 66, Math.PI, 144, TOP - T3, 6, 0x857f78, 2.6, 1.9, false);

  // Homes, no two quite the same
  const W = [0xf2e8d5, 0xe8d3ae, 0xf0e6d6, 0xdcb98c, 0xe9e2d2], S = [0x3f7f86, 0xc9543a, 0x5d8a4a, 0xd99a35, 0x3d6590], R = [0x9a5c3e, 0x7d6a58, 0xa8663f];
  const homes: [number, number, number, number, number, ('solar' | 'meadow' | 'plain')?, number?][] = [
    [-62, T1, 27.5, 9, 6.5, 'solar', 2], [-51, T1, 27, 7, 6, 'meadow', 1], [-39, T1, 31, 8.5, 6.5, 'solar', 2], [-26.5, T1, 31, 7, 6.5, 'plain', 2],
    [27, T1, 30, 8, 6.5, 'solar', 2], [39, T1, 30.5, 9.5, 6.5, 'meadow', 2], [52, T1, 26, 8, 6.5, 'plain', 1], [64, T1, 26, 9, 6.5, 'solar', 2],
    [-65, T2, 42, 8, 6.5, 'meadow', 2], [-54, T2, 41.5, 7, 6, 'solar', 1], [30, T2, 44, 8, 6.5, 'plain', 2], [55, T2, 41, 8.5, 6.5, 'solar', 2], [66, T2, 41, 7, 6, 'plain', 2],
    [-30, T3, 59, 9, 6.5, 'solar', 2], [-60, T3, 58, 8, 6.5, 'plain', 2], [-10, T3, 58, 8, 6.5, 'meadow', 2], [3, T3, 58, 7, 6.5, 'solar', 1], [36, T3, 59.5, 9, 6.5, 'solar', 2], [60, T3, 58, 8, 6.5, 'meadow', 2],
  ];
  homes.forEach(([x, y, z, w, d, top, levels], i) => house(b, x, y, z, Math.PI, w, d, { wall: W[i % 5], shut: S[(i * 2) % 5], roof: R[i % 3], top, levels, door: S[(i * 3 + 1) % 5] }));
  washing(b, [-57.2, T1 + 4.4, 24.3], [-54.5, T1 + 3.6, 24.2]);
  washing(b, [-34.4, T1 + 4.6, 27.6], [-30.2, T1 + 4.6, 27.6]);
  washing(b, [31.2, T1 + 4.6, 26.6], [34.2, T1 + 4.6, 27]);
  washing(b, [-24, T3 + 4.6, 55.5], [-15.5, T3 + 4.6, 54.8]);

  // The vault in the rock
  vaultDoor(b, 0, 0.6, 27.45, Math.PI, 4.1);
  b.box('soil', 0x3a3a40, 0, 0, 36, 12, 11, 1);
  rover(b, -21, 0, 6.8, 1.4, 0xe2703a); rover(b, 40, 0, 16.5, 2.3, 0x3f8f8a, 'pots'); rover(b, -30, T1, 25.2, 1.57, 0xe0a63c, 'pots');
  for (const [q, w] of [[-65.6, 6.6], [-47.8, 6.6], [-36, 6.6]]) stake(b, q, 0, w, Math.PI);
  lines(b, [-13, 3.4, 27.6], [-7.2, 3.4, 27.6], [0, 0, -1]); lines(b, [7.2, 3.4, 27.6], [19.6, 3.4, 27.6], [0, 0, -1]);
  b.box('ceramic', 0xe4dccb, 0, 0, 24.5, 9, 0.6, 7);
  stairs(b, 0, 0, 20.6, Math.PI, 7, 0.6, 0xe4dccb, false);
  // Glasshouses over it, and gardens in rows
  glasshouse(b, -1, T2, 40.2, 0, 30, 4.4);
  bed(b, -36, T2, 44, 10, 5); bed(b, -36, T2, 44, 10, 5); bed(b, 44.5, T2, 43.5, 9, 5);
  bed(b, 18, T3, 58, 9, 6); bed(b, 24, T3 + 0, 63, 6, 2.4); bed(b, -45, T3, 59, 9, 6);
  for (const [x, z, w] of [[-58, 8.5, 13], [-58, 13, 13], [-42, 8.5, 11], [-42, 13, 11]]) bed(b, x, 0, z, w, 3.2);
  b.arm(-50.2, 0, 10.8, 1.2, 0xf2ede0, 0x3f8f8a, 1.1);
  b.rack(-49, 0, 17.6, Math.PI);

  // Ways up
  stairs(b, -48, 0, 9.6 + 0.3, Math.PI, 3.4, T1);
  stairs(b, 48.6, 0, 8.8, Math.PI, 3.4, T1);
  stairs(b, -19, T1, 27.4, Math.PI, 3, T1);
  stairs(b, 21.6, T1, 26.6, Math.PI, 3, T1);
  stairs(b, 47.6, T2, 39.4, Math.PI, 3, T3 - T2);
  stairs(b, -46.6, T2, 40.2, Math.PI, 3, T3 - T2);

  // The square: stalls, benches, trees
  stall(b, 27, 0, 12, Math.PI, 0xe2703a); stall(b, 32.4, 0, 12.4, Math.PI + 0.12, 0x3f8f8a); stall(b, 37.8, 0, 11.6, Math.PI - 0.1, 0xe0a63c);
  stall(b, 30, 0, 18, 0.05, 0x5d8a4a);
  for (const [x, z] of [[23.6, 9.4], [24.8, 9.2], [24.1, 10.6], [35.4, 8.6]]) b.crate(x, 0, z, r() * 3);
  b.crate(24.1, 0.6, 9.4, 0.4);
  bench(b, 17, 0, 9, Math.PI); bench(b, -17, 0, 9, Math.PI); bench(b, 41.5, 0, 6.2, Math.PI);
  for (const [x, z, t] of [[14, 7, 0], [44, 7, 0], [-14, 7, 1], [-35, 6.2, 2], [22, 20, 2], [58, 7, 0], [-64, 6.2, 0]]) post(b, x, 0, z, t);
  for (const [x, z, h] of [[18, 16, 8], [-18, 16, 8.5], [43, 14, 7.5], [-30, 14, 8], [57, 11, 7], [66, 9.5, 7.5]]) b.tree(x, 0, z, h, r() < 0.5 ? GREEN : DEEP, { fruit: r() < 0.6 ? 0xe8842e : undefined });
  for (const [x, y, z, h] of [[-45, T1, 27, 6], [46, T1, 25.6, 6], [-70, T1, 27, 6], [-28, T2, 44, 6], [38, T2, 45, 6], [-20, T2, 43, 6.5], [19, T2, 41, 6.5], [-52, T3, 61, 6], [48, T3, 60, 7], [-2.5, T3, 63.4, 6]]) b.tree(x, y, z, h, b.pick([GREEN, SAGE, DEEP]), { fruit: r() < 0.5 ? 0xe05a3a : undefined, thick: 3.4 });
  for (const x of [-68, -37, -21, 11, 27, 45, 53, 68]) b.spire(x, T3, 63.5, b.r(7, 11), DEEP);
  // Leaves over the walls
  for (const [x0, x1, y, z] of [[-66, -58, T1, 19], [-42, -33, T1, 23], [24, 33, T1, 22], [54, 63, T1, 18], [-19, -11, T2, 28], [9, 18, T2, 28], [-40, -30, T2, 37], [26, 36, T2, 36], [50, 60, T2, 32]]) b.trail([x0, y, z - 0.1], [x1, y, z - 0.1], [0, 0, -1], 3, GREEN, 0.8, BLOOM);
  // Hedges to hide behind
  b.hedge(-27, 0, 8, 6, 1.5, 1.2, DEEP); b.hedge(50, 0, 13, 1.2, 1.6, 6, DEEP);
  // A mast with a wheel for the ropes
  b.put(-34, T3, 54.4, 0.0, () => mast(b));
  b.pad(-9, 0, 12); b.pad(36, T1, 24.6); b.pad(-58, T2, 35);
  b.scaffold(17.6, 0, 26.6, 4.8, 8, 0);
  for (const x of [30, 57]) bridge(b, x);
}

function mast(b: Build) {
  for (const s of [-1, 1]) b.sweep('wood', 0x9a6a3c, [V(s * 2.2, 0, 0), V(s * 1.7, 5, 0), V(s * 0.5, 11, 0)], 0.45, 0.5, { side: [0, 0, 1] });
  b.box('wood', 0xb98650, 0, 5.5, 0, 3.6, 0.35, 0.4);
  b.tube('copper', 0xc07c48, [V(-0.3, 11.4, 0), V(0.3, 11.4, 0)], 1.1, 28);
  b.box('metal', 0x4b545c, 0, 10.6, 0, 1.2, 0.5, 0.6);
}
function bridge(b: Build, x: number) {
  const arc = (z: number) => 0.25 + 1.15 * Math.cos((z / 5.4) * 1.45);
  b.grid('deck', 0xb08a60, 1, 14, (u, v) => { const z = -5 + 10 * v; return V(x + (u - 0.5) * 3.4, arc(z), z); }, (u, v) => [u * 3.4, v * 10.4]);
  for (const s of [-1, 1]) {
    const X = x + s * 1.7, line = Array.from({ length: 15 }, (_, i) => V(X, arc(-5 + (10 * i) / 14), -5 + (10 * i) / 14));
    b.sweep('wood', 0x9a6a3c, line.map((p) => p.clone().add(V(0, -0.15))), 0.2, 0.42, { side: [1, 0, 0] });
    b.sweep('wood', 0xb98650, line.map((p) => p.clone().add(V(0, 0.95))), 0.12, 0.12, { side: [1, 0, 0] });
    for (let i = 0; i < 15; i += 2) b.box('wood', 0x9c6f43, X, line[i].y, line[i].z, 0.1, 0.95, 0.1);
  }
}

const water = (g: CanvasRenderingContext2D) => g;
export default {
  half: HALF,
  mood: { lamp: 0.3, snow: 105, moss: 0.55 },
  light: {
    sun: [0xfff0d0, 5.2, [-34, 46, 30]], hemi: [0xcfe4ff, 0x9c8c68, 1.35], fill: [0xa9c4e6, 0.5], fog: [0xb4d2e4, 90, 620], env: 0.55, exposure: 0.95,
    sky: { top: 0x1f63c0, mid: 0x6cb2e6, low: 0xbfe0ee, warm: 0xffd8a0, cloud: 0xffffff, shade: 0xa9c0d8, cover: 0.5 },
    city: { yaw: Math.PI / 2, far: 380, foot: -96, body: 0x1d2748, haze: 0.24, lit: 0.45, wide: 0.62 },
  },
  ground: {
    size: 150, gravel: 0xbfae8a, slab: 0xb9af9a, grass: [0x55802f, 0x86a544],
    draw(g) {
      water(g);
      for (const s of [1, -1]) {
        g.save(); g.scale(s, s);
        g.fillStyle = '#f00';
        for (const [x, z, w, d] of [[-70, 5.5, 34, 11.5], [46, 9, 25, 9], [-33, 7, 14, 12], [14, 15, 8, 9], [-24, 14, 9, 9]]) g.fillRect(x, z, w, d);
        g.fillStyle = '#00f';
        g.fillRect(-72, 2.6, 144, 2.6);
        g.beginPath(); g.ellipse(31, 13, 11.5, 8, 0, 0, 7); g.fill();
        g.fillRect(-4.5, 5, 9, 18); g.fillRect(-49.7, 4, 3.4, 8); g.fillRect(46.9, 4, 3.4, 8);
        g.restore();
      }
      g.fillStyle = '#00f'; g.beginPath(); g.ellipse(0, 0, 25, 11, 0, 0, 7); g.fill();
    },
  },
  build(b) {
    hall(b);
    b.both(() => slope(b));
    // The stream, led through the middle between low kerbs
    for (const s of [-1, 1]) {
      b.grid('water', 0x2f9aa0, 1, 1, (u, v) => V(-73 + 146 * u, 0.06, s * 2.45 * (1 - v)), (u, v) => [u * 146, v * 2.4 + 0.0]);
      b.box('stone', 0xe0d6bf, 0, 0, s * 2.65, 146, 0.34, 0.5);
    }
    for (const s of [-1, 1]) arcade(b, s * 72, -0.2, 0, Math.PI / 2, 4, 9.5, 10.5, 3, { fill: 'gate' });
    const line = rope(b, [-34, T3 + 12.4, 54.4], [34, T3 + 12.4, -54.4], 2.6, 0.06);
    const a = line(0.36), c = line(0.72);
    cabin(b, a.x, a.y, a.z, -0.56, 0xe2703a); cabin(b, c.x, c.y, c.z, -0.56, 0x3f8f8a);
    b.drone(13, 12, 13, 0.6); b.drone(-22, 9, -12, 2.4);
    terrain(b, height, 0x8a8d96, 72);
    firs(b, 1500, height, 85, 330, (x, z, y) => (Math.abs(z) > 70 || Math.abs(x) > 82) && Math.abs(z) > 16 && y < 92);
  },
  views: {
    above: { at: [104, 50, 30], look: [0, 8, -4], fov: 54 },
    foot: { at: [43, 1.65, 3.9], look: [12, 5.4, 6.5], fov: 78 },
    mech: { at: [13.4, 1.75, 22.6], look: [1.5, 4.4, 6], fov: 74, cast: [['bastion', [9.4, 0, 15.6], -2.75], ['marine', [4.4, 0, 16], -2.4, { move: 'run', vel: [3, 0, 4] }]] },
    lane: { at: [-66, T1 + 1.7, 20.8], look: [-20, T1 + 2.5, 23], fov: 76 },
    inside: { at: [15.4, 1.7, 5.6], look: [-2, 5.4, 0], fov: 84 },
  },
} satisfies Concept as Concept;
export { STEPS };
void THREE; void CROPS; void ({} as P);
