/** Idea 3: a town along a mountain ridge at dusk, with the seed bank on the summit under a flower that follows the sun. */
import * as THREE from 'three';
import { Build, V, type P } from './kit.ts';
import { cloudSea, firs, ridges, rough, terrain, type Light } from './land.ts';
import { bed, BLOOM, bench, cabin, catcher, DEEP, drawers, glasshouse, GREEN, house, layers, lines, post, rail, rope, rover, SAGE, stairs, stake, stall, vaultDoor, washing } from './town.ts';
import type { Concept } from './stage.ts';

const HALF = 72, TAU = Math.PI * 2;
const [TOP, MID, LOW, SHELF, STEP] = [24, 18, 12, 14, 7];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const height = (x: number, z: number) => {
  const out = Math.max(Math.abs(x), Math.abs(z)) - HALF, r = Math.hypot(x, z), a = Math.atan2(z, x), city = smooth(0.1, 0.95, Math.cos(a + 0.3));
  return -1.5 - 70 * smooth(1, 60, out) + rough(x, z, 40) * 16 * smooth(4, 40, out) + (1 - city) * smooth(150, 380, r) * (40 + 200 * ridges(x, z, 430)) - city * 30;
};
const at = (a: number, r: number, y = 0) => V(Math.cos(a) * r, y, Math.sin(a) * r);
const inward = (a: number) => Math.atan2(-Math.cos(a), -Math.sin(a));

function flower(b: Build) {
  const Y = TOP;
  b.arc('stone', 0xd8cdb8, 0, 0, 0, 14.6, Y - 0.3, Y + 0.12);
  b.arc('tile', 0x3d5f92, 0, 0, 0, 6, Y, Y + 0.17);
  b.arc('copper', 0xc98a50, 0, 0, 5.8, 6.1, Y, Y + 0.24);
  b.arc('ceramic', 0xf0eadc, 0, 0, 8.7, 8.95, Y, Y + 0.17);
  // Seven bent legs carry a cup, and the petals grow from its rim
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.22, line = Array.from({ length: 21 }, (_, k) => { const t = k / 20; return at(a + t * 0.75, 11.6 * (1 - t) ** 1.25 + 3.1 + 1.1 * t * t, Y + 12.4 * Math.sin((t * Math.PI) / 2) ** 0.9); });
    b.sweep('wood', 0xc4915a, line, 0.6, 1.0, { taper: (t) => 1.25 - 0.5 * t });
    const f = at(a, 14.4, Y); b.put(f.x, f.y, f.z, -a, () => { b.box('ceramic', 0xf0eadc, 0, 0, 0, 2, 0.8, 1.3); b.box('copper', 0xc07c48, -0.2, 0.8, 0, 1.4, 0.16, 1); });
  }
  b.lathe('ceramic', 0xf0eadc, 0, 0, [[0, Y + 11.4], [2.4, Y + 11.7], [4.0, Y + 12.6], [4.6, Y + 13.6], [4.2, Y + 13.7], [3.4, Y + 13]], 64);
  for (const [n, long, rise, wide, turn, lift_, kind, c] of [[11, 17, 6.5, 6.6, 0, 0, 'solar', 0x24508c], [11, 10.5, 8.4, 4.6, 0.285, 0.5, 'ceramic', 0xf6ece0], [6, 5.6, 7.4, 3.2, 0, 0.9, 'plaster', 0xe88a62]] as const) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + turn, leaf = (up: number) => (u: number, v: number) => { const s = u - 0.5, w = Math.sin(0.42 + v ** 0.85 * 2.66) * wide * s, r = 3.7 + v * long * (1 - 0.1 * v), y = Y + 13.2 + lift_ + Math.sin(v * 1.62) * rise + Math.abs(s) ** 1.6 * 2.6 * Math.sin(v * 3) - 0.0 + up - v * v * rise * 0.25; return V(Math.cos(a) * r - Math.sin(a) * w, y, Math.sin(a) * r + Math.cos(a) * w); };
    b.grid(kind, c, 10, 22, leaf(0.16), (u, v) => [u * wide * 0.79, v * long * 0.98]);
    b.grid(kind === 'solar' ? 'wood' : kind, kind === 'solar' ? 0xc08c55 : c, 10, 22, leaf(0), (u, v) => [v * long, u * wide]);
    const edge = [...Array.from({ length: 23 }, (_, k) => leaf(0.08)(0, k / 22)), ...Array.from({ length: 23 }, (_, k) => leaf(0.08)(1, 1 - k / 22))];
    b.sweep('ceramic', 0xf6eedc, edge, 0.16, 0.24);
    if (kind === 'solar') for (const u of [0.22, 0.5, 0.78]) b.sweep('wood', 0x9a6a3c, Array.from({ length: 21 }, (_, k) => leaf(-0.14)(0.5 + (u - 0.5) * (0.35 + 0.65 * (k / 20)), k / 20)), 0.18, u === 0.5 ? 0.5 : 0.28, { side: [-Math.sin(a), 0, Math.cos(a)], taper: (t) => 1.1 - 0.7 * t });
  }
  // The drawers hang from the cup like the heart of the flower; arms on the floor reach up to them
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; b.put(0, Y + 5, 0, a, () => drawers(b, 0, 0, 1.9, 0, 1.36, 5.4, 0xe88a62)); }
  b.arc('copper', 0xc07c48, 0, 0, 0, 2.5, Y + 4.6, Y + 5); b.arc('copper', 0xc07c48, 0, 0, 0, 2.5, Y + 10.6, Y + 11.6);
  b.lathe('glow', 0xffd9a0, 0, 0, [[0, Y + 4.1], [1.5, Y + 4.35], [1.9, Y + 4.6]], 32);
  for (let i = 0; i < 9; i++) { const p = at((i / 9) * TAU + 0.35, 2.25); b.beam('copper', 0xc98a50, [p.x, Y + 5, p.z], [p.x, Y + 10.6, p.z], 0.14, 0.14); }
  for (const s of [0, Math.PI]) { const p = at(0.5 + s, 4.4, Y + 0.15); b.arm(p.x, p.y, p.z, inward(0.5 + s), 0xf2ede0, 0x3d6590, 1.45); }
}

/** The rock and everything on one side; the other is the same turned half a turn. */
function side(b: Build) {
  const rock = 0xcdbfa8, W = [0xf4ecdc, 0xf0dcc4, 0xe9e2d6, 0xf4e6cc], S = [0x3d6590, 0xd9694a, 0x3f8f8a, 0xe0a63c], R = [0x4f6f8c, 0xc27a56, 0x5f7f78];
  const home = (x: number, y: number, z: number, turn: number, w: number, d: number, i: number, levels = 2, top: 'solar' | 'meadow' | 'plain' = 'plain') => house(b, x, y, z, turn, w, d, { wall: W[i % 4], shut: S[i % 4], roof: R[i % 3], door: S[(i + 1) % 4], levels, top });
  // The ridge steps down from the summit
  layers(b, 17, 42, -11, 14, -0.5, MID, rock);
  layers(b, 42, 72.5, -13, 12, -0.5, LOW, rock);
  // Shelves on its flank, and stacks of rock standing free in front
  layers(b, -34, 13, 17, 31, -0.5, SHELF, rock);
  layers(b, 13, 46, 14, 31, -0.5, STEP, rock);
  layers(b, -54, -34, 15, 36, -0.5, STEP, rock);
  layers(b, -50, -36, 46, 60, -0.5, 19, rock); layers(b, -47, -39.5, 49.5, 57, 19, 21.4, rock);
  layers(b, 34, 44, 44, 55, -0.5, 10, rock);
  // The street along the ridge
  b.box('stone', 0xd8cdb8, 29.5, MID - 0.02, 0, 25, 0.08, 5); b.box('stone', 0xd8cdb8, 57, LOW - 0.02, -1, 30, 0.08, 5);
  stairs(b, 24.9, MID, 0, Math.PI / 2, 5, TOP - MID, 0xd8cdb8); stairs(b, 51.6, LOW, 0, Math.PI / 2, 5, MID - LOW, 0xd8cdb8);
  // Homes on the ridge, the shelf and below
  home(31, MID, 10, Math.PI, 8, 6, 0, 2, 'solar'); home(38.6, MID, -7.4, 0, 6.5, 5.6, 1, 1, 'meadow'); home(28.8, MID, -7.6, 0, 7, 5.6, 2, 2);
  home(59, LOW, 8, Math.PI, 8.5, 6, 3, 2, 'solar'); home(68, LOW, 7.6, Math.PI, 6.5, 6, 4, 1); home(56, LOW, -9, 0, 7, 6, 5, 2, 'meadow'); home(66, LOW, -9, 0, 8, 6, 6, 2);
  home(-28, SHELF, 22, 0, 8.5, 6.5, 1, 2, 'solar'); home(-18, SHELF, 21.6, 0, 7.5, 6, 6, 1, 'meadow'); home(-9.7, SHELF, 21.6, 0, 7, 6, 3, 2); home(9.9, SHELF, 22, 0, 6, 6.5, 4, 2, 'solar');
  home(40, STEP, 19.6, 0, 8, 6.5, 2, 2); home(-49, STEP, 21, 0, 7, 6, 5, 2, 'meadow'); home(-40, STEP, 20.4, 0, 6.5, 6, 0, 1);
  home(18, 0, 38, 0, 8, 6.5, 7, 2, 'solar'); home(62, 0, 24, -1.57, 8, 6.5, 1, 2); home(-62, 0, 48, 1.57, 8, 6.5, 2, 1, 'meadow');
  washing(b, [-23.4, SHELF + 4.4, 25.6], [-14.2, SHELF + 3.4, 25.4]); washing(b, [62.6, LOW + 4.4, 4.6], [65.6, LOW + 3.4, 4.6]);
  // The vault goes into the rock under the summit
  layers(b, -17, 17, -0.2, 10.5, -0.5, TOP, rock);
  layers(b, -17, -3.7, 10.5, 18, -0.5, TOP, rock); layers(b, 2.7, 17, 10.5, 18, -0.5, TOP, rock);
  layers(b, -3.7, 2.7, 10.5, 18, -0.5, SHELF, rock); layers(b, -3.7, 2.7, 10.5, 18, SHELF + 6.1, TOP, rock);
  vaultDoor(b, -0.5, SHELF, 18.1, 0, 2.9, 0xe88a62, 0xffe0b0);
  lines(b, [6.2, SHELF + 6.8, 18.1], [15, SHELF + 6.8, 18.1], [0, 0, 1]); lines(b, [-15, SHELF + 6.8, 18.1], [-6.2, SHELF + 6.8, 18.1], [0, 0, 1]);
  // Edges
  for (const [f, t] of [[[-33.4, SHELF, 30.4], [12.4, SHELF, 30.4]], [[19, MID, 13.4], [41.4, MID, 13.4]], [[43, LOW, 11.4], [71, LOW, 11.4]], [[42.8, LOW, -12.4], [71, LOW, -12.4]], [[13.6, STEP, 30.4], [45.4, STEP, 30.4]], [[-53.4, STEP, 35.4], [-34.6, STEP, 35.4]], [[-16.4, TOP, 17.4], [16.4, TOP, 17.4]]] as [P, P][]) rail(b, f, t, 0.9);
  for (const [x0, x1, y, z] of [[-30, -18, SHELF, 31], [0, 9, SHELF, 31], [22, 34, MID, 14], [48, 60, LOW, 12], [18, 30, STEP, 31], [-14, -4, TOP, 18]]) b.trail([x0, y, z + 0.05], [x1, y, z + 0.05], [0, 0, 1], 3.6, GREEN, 0.8, BLOOM);
  // Wind catchers, taller than everything but the flower
  catcher(b, 22, MID, -8.4, 15, 1.7, 0xe6c49c); catcher(b, 47, LOW, 8.6, 17, 1.9, 0xe6c49c); catcher(b, -43.2, 21.4, 53.2, 14, 1.8, 0xe6c49c); catcher(b, 69.4, LOW, -2, 13, 1.5, 0xe6c49c);
  // Gardens and glass
  glasshouse(b, 27, STEP, 24.6, 0, 16, 3.6);
  glasshouse(b, -14, 0, 56, 0, 30, 5.2);
  for (const [x, z] of [[16, 50], [16, 55], [27, 60], [27, 65], [-14, 42], [-26, 42]]) { bed(b, x, 0, z, 9, 3.4); stake(b, x + 5, 0, z + 1.4, 0.3); }
  bed(b, 9.4, SHELF, 29, 6, 2.2); bed(b, -40, STEP, 30, 7, 3); bed(b, 36, MID, -1.0 + 5.6, 5, 2);
  b.arm(21.6, 0, 52.6, -1.6, 0xf2ede0, 0x3d6590, 1.15); b.rack(-20.4, 0, 39.4, 0);
  rover(b, 7.6, SHELF, 27, 1.9, 0xe88a62); rover(b, 8, 0, 46, 0.7, 0x3f8f8a, 'pots'); rover(b, 45, LOW, 1.6, 1.5, 0xe0a63c, 'pots');
  stall(b, 33.6, MID, 4.4 - 9.3 + 9.4 - 1, Math.PI, 0xe88a62, 3); stall(b, 63, LOW, 2.8, Math.PI, 0x3f8f8a, 3.4); stall(b, 58.6, LOW, 2.8, Math.PI, 0xe0a63c, 3.4);
  bench(b, 12.6, TOP + 0.05, 13, -2.4); bench(b, -12.6, TOP + 0.05, 13, 2.4); bench(b, -3, SHELF, 29.2, Math.PI);
  for (const [x, y, z, t] of [[20.4, MID, 3.2, 1.6], [33.8, MID, -3.2, 3], [44.6, LOW, -3.4, 0], [60, LOW, -3.8, 3], [-22, SHELF, 29, 0], [-5, SHELF, 26.6, 0], [10.6, TOP, 14.8, 2], [-10.6, TOP, 14.8, 1], [20, STEP, 29, 0], [36, STEP, 28.6, 0], [2, 0, 40, 1], [24, 0, 46, 2], [-30, 0, 46, 0]] as [number, number, number, number][]) post(b, x, y, z, t);
  for (const [x, y, z, h, k] of [[-9, TOP, 15.4, 5, 0], [-14.4, TOP, 15.6, 5.6, 1], [-22.6, SHELF, 27.4, 6, 0], [13.2 - 1, SHELF, 28.6, 5, 1], [25, MID, 10.4, 6, 1], [52, LOW, 8.6, 6, 0], [48.6, LOW, -9.6, 6, 1], [-36.4, STEP, 33, 6, 0], [16.6, STEP, 27.6, 6, 1], [4, 0, 38, 8, 0], [34, 0, 37, 8, 1], [48, 0, 36, 8.6, 0], [52, 0, 44, 8, 1], [48, 0, 60, 8.4, 0], [60, 0, 54, 8, 1], [62, 0, 38, 8.4, 0], [-30, 0, 58, 8, 1], [-58, 0, 60, 8, 0], [-64, 0, 34, 8, 1], [4, 0, 64, 8, 1], [57, 0, 64, 7.6, 0]] as [number, number, number, number, number][]) b.tree(x, y, z, h, k ? SAGE : GREEN, { fruit: k ? undefined : 0xe8842e, thick: 3.2 });
  for (const [x, y, z] of [[-33, SHELF, 18.6], [-13, SHELF, 18.8], [13.4, MID - 11, 28], [70, LOW, 3], [35, 10, 46], [42.6, 10, 53], [-37.6, 19, 47.6], [-48.6, 19, 58.6]]) b.spire(x, y, z, b.r(6, 9), DEEP);
  // Hanging bridges from the shelf to the stack
  span(b, [-34.6, SHELF, 27], [-39, 19, 46.4]);
  span(b, [13, SHELF, 29.4], [35.5, 10, 44.6]);
   stairs(b, 26, 0, 42.2, 0, 3.6, STEP, 0xd8cdb8); stairs(b, -44, 0, 47.2 - 0.2, 0, 3.4, STEP, 0xd8cdb8);
  b.pad(-2, 0, 36); b.pad(56, 0, 17); b.pad(-28, SHELF, 28.6); b.pad(39.4, 10, 47);
  b.scaffold(-45, 0, 62, 5, 10);
  b.hedge(-6, 0, 47, 8, 1.6, 1.2, DEEP); b.hedge(36, 0, 62, 1.2, 1.6, 8, DEEP);
  // A low wall where the ground ends, and cloth against the wind
  for (let i = -7; i < 7; i++) { const x = i * 10.3 + 5; b.box('layers', rock, x, -0.4, 71.6, 10.3, 1.5, 1.2); for (const s of [-1, 1]) b.rod('wood', 0x9c6f43, [x + s * 4.6, 1, 71.6], [x + s * 4.9, 5.4, 71.9], 0.12, 7); if (i % 3) b.grid('cloth', i % 2 ? 0xe88a62 : 0x3d6590, 12, 6, (u, v) => V(x + (u - 0.5) * 9.4, 1.5 + v * 3.4 + Math.cos((u - 0.5) * 3) * 0.3 * v, 71.7 + Math.sin(u * 3.14) * 0.7 * Math.sin(v * 3.1)), (u, v) => [u * 9.4, v * 3.4]); }
  for (const [z0, z1] of [[14, 40], [40, 71]]) for (const s of [1, -1]) b.box('layers', rock, s * 71.6, -0.4, (z0 + z1) / 2, 1.2, 1.5, z1 - z0);
  mast(b, -43, 21.4, 50.8, -1.15);
}
function mast(b: Build, x: number, y: number, z: number, turn: number) {
  b.put(x, y, z, turn, () => { for (const s of [-1, 1]) b.sweep('wood', 0x9a6a3c, [V(s * 2, 0, 0), V(s * 1.5, 4, 0), V(s * 0.4, 9, 0)], 0.42, 0.5, { side: [0, 0, 1] }); b.tube('copper', 0xc07c48, [V(-0.3, 9.4, 0), V(0.3, 9.4, 0)], 1, 28); });
}
/** A hanging bridge of boards between two places. */
function span(b: Build, from: P, to: P, w = 2.6) {
  const A = V(...from), B = V(...to), n = 40, long = A.distanceTo(B), across = V(-(B.z - A.z), 0, B.x - A.x).normalize(), pt = (t: number, h = 0) => A.clone().lerp(B, t).add(V(0, h - long * 0.05 * 4 * t * (1 - t)));
  b.grid('deck', 0xb98a5a, 1, n, (u, v) => pt(v, 0.05).addScaledVector(across, (u - 0.5) * w), (u, v) => [u * w, v * long]);
  b.grid('wood', 0x8a5f3a, 1, n, (u, v) => pt(v, -0.12).addScaledVector(across, (u - 0.5) * w), (u, v) => [u * w, v * long]);
  for (const s of [-0.5, 0.5]) {
    b.tube('metal', 0x5a4632, Array.from({ length: 21 }, (_, i) => pt(i / 20, 1.15 + 0.7 * (Math.abs(i / 10 - 1)) ** 2).addScaledVector(across, s * w)), 0.06, 6);
    for (let i = 1; i < 20; i++) { const p = pt(i / 20).addScaledVector(across, s * w); b.rod('metal', 0x5a4632, [p.x, p.y, p.z], [p.x, p.y + 1.15 + 0.7 * (Math.abs(i / 10 - 1)) ** 2, p.z], 0.03, 5); }
    for (const e of [A, B]) { const p = e.clone().addScaledVector(across, s * w); b.box('wood', 0x9a6a3c, p.x, p.y - 0.2, p.z, 0.34, 2.3, 0.34); }
  }
}

const light: Light = {
  sun: [0xffa868, 6, [40, 21, 44]], hemi: [0xc0cbf0, 0xa88478, 1.6], fill: [0x9fb0ea, 0.9], fog: [0xb98f9c, 95, 640], env: 0.7, exposure: 1.12,
  sky: { top: 0x1f3a72, mid: 0x7a7fb8, low: 0xf6a878, warm: 0xff7a34, cloud: 0xffc49a, shade: 0x7d6a98, cover: 0.6 },
  city: { yaw: -Math.PI / 2 + 0.34, far: 330, foot: -70, mist: -18, body: 0x141a3c, haze: 0.1, lit: 0.8, wide: 0.7 },
};
export default {
  half: HALF,
  mood: { lamp: 0.95, snow: 88, moss: 0.4 },
  look: { uGlow: 0.3 },
  light,
  ground: {
    size: 146, gravel: 0xb9a587, slab: 0xb8ab98, grass: [0x4f7a35, 0x86a04c],
    draw(g) {
      g.fillStyle = '#f00'; g.fillRect(-72, -72, 144, 144);
      g.strokeStyle = '#000'; g.lineWidth = 4.4;
      for (const s of [0, Math.PI]) { g.save(); g.rotate(s); g.beginPath(); g.moveTo(60, 12); g.bezierCurveTo(52, 40, 34, 36, 26, 44); g.bezierCurveTo(14, 48, -8, 50, -30, 50); g.bezierCurveTo(-52, 46, -58, 30, -60, 12); g.stroke(); g.beginPath(); g.moveTo(24, 46); g.lineTo(22, 70); g.stroke(); g.fillStyle = '#00f'; g.beginPath(); g.ellipse(-3, 37, 9, 4.6, 0, 0, 7); g.fill(); g.restore(); }
    },
  },
  build(b) {
    flower(b);
    b.both(() => side(b));
    b.both(() => {
      const line = rope(b, [-43, 30.8, 50.8], [70, LOW + 9.4, 4.4], 2.2, 0.06);
      for (const [t, c] of [[0.3, 0xe88a62], [0.72, 0x3d6590]] as const) { const p = line(t); cabin(b, p.x, p.y, p.z, -1.15, c); }
      mast(b, 70, LOW, 4.4, -1.15);
    });
    b.drone(22, 33, 12, 0.6, true, 0xe88a62); b.drone(-20, 24, 34, 2.2, true, 0x3d6590);
    terrain(b, height, 0xa1948c, 72);
    firs(b, 500, height, 150, 360, (_x, _z, y) => y < 70 && y > -10);
    return [cloudSea(light, -16, 78, 0xffb898, 0x8a78a6)];
  },
  views: {
    above: { at: [-86, 53, 72], look: [2, 18, -4], fov: 54 },
    meadow: { at: [22, 1.8, 66], look: [0, 15.5, 22], fov: 90 },
    shelf: { at: [-3.4, SHELF + 1.7, 30.2], look: [0.9, SHELF + 5.6, 18], fov: 80 },
    mech: { at: [-13.6, TOP + 1.8, 9.6], look: [0, TOP + 7, 1], fov: 80, cast: [['bastion', [-7.6, TOP + 0.12, 7.4], 1.75], ['marine', [-8.6, TOP + 0.12, 3.2], 1.2, { move: 'run', vel: [3, 0, 3] }], ['kestrel', [10.8, TOP + 11.5, 0.4], 1.5, { air: true, thrust: true }]] },
    foot: { at: [39, MID + 1.7, 0.6], look: [10, TOP + 6, -1], fov: 78 },
  },
} satisfies Concept as Concept;
