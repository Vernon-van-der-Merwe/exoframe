import { BLOOM, bed, bench, cabin, catcher, cells, CROPS, DEEP, drawers, GREEN, lines, lift, mended, notice, post, roofOver, rope, rover, SAGE, stake, stall, tank, tender, unit, aerial, vaultLeaf, washing, window_, wires } from '../parts/town.ts';
import { type Build, V, type Kind, type P } from '../parts/build.ts';
import { ridges, rough, smooth } from '../parts/height.ts';
import { flight, rounds } from '../parts/motion.ts';
import { skin, type Skin } from '../parts/skin.ts';
import { both, bothPads, kit, turned, type Gap, type MapDef, type Pad, type Spot } from './kit.ts';

/**
 * A town along a mountain ridge, round a bank of seeds. The ridge steps up from both ends to a summit, where the core lies
 * under a flower that follows the sun. A hall through the rock right below holds the seeds. Meadows on both flanks, joined by
 * tunnels under the ridge. One half is built, then turned half a turn.
 */

const HALF = 72;
/** Heights: summit, upper and lower street, shelf in front of the hall, garden terrace. */
const [TOP, MID, LOW, SHELF, STEP] = [24, 18, 12, 14, 7];

// What boxes are made of. The numbers only tell them apart
const [ROCK, PATH, STONE, CAST, PLASTER, WOOD, DECK, HEDGE, SOLAR, DRAWER, METAL, EARTH, SOIL, TILE, NONE] = Array.from({ length: 15 }, (_, i) => 0x100 + i);
const rock = 0xcdbfa8;
const SKINS: Record<number, Skin> = {
  [ROCK]: { rock },
  [PATH]: { rock, top: 'stone', topHex: 0xd8cdb8 },
  [STONE]: { kind: 'stone', hex: 0xd2c6ae },
  [CAST]: { kind: 'cast', hex: 0xbdb4a2 },
  [PLASTER]: { kind: 'plaster', hex: 0xf4ecdc },
  [WOOD]: { kind: 'wood', hex: 0xb07f4c },
  [DECK]: { kind: 'deck', hex: 0xb98a5a },
  [HEDGE]: { hedge: DEEP },
  [SOLAR]: { kind: 'wood', hex: 0xc08c55, top: 'solar', topHex: 0x24508c },
  [DRAWER]: { kind: 'drawers', hex: 0xe88a62, top: 'wood', topHex: 0xa87a4c },
  [METAL]: { kind: 'metal', hex: 0xd9a04a },
  [EARTH]: { kind: 'earth', hex: 0xe0b48a },
  [SOIL]: { kind: 'wood', hex: 0x9c6f43, top: 'soil', topHex: 0x5a3f2a },
  [TILE]: { kind: 'ceramic', hex: 0xf0eadc },
  [NONE]: 'none',
};

const p = kit();
/** Drawn on both sides, besides the boxes themselves. */
const extra: ((b: Build) => void)[] = [];

// ---- The summit, with the hall of seeds right through it and stairs from there up to the core

p.block(-18, 18, 0, 18, 0, SHELF, PATH);
p.block(-5, 5, 0, 18, 20.4, TOP, PATH);
p.block(-18, -5, 0, 18, SHELF, TOP, PATH);
p.block(5, 18, 0, 4, SHELF, TOP, PATH);
p.block(5, 18, 9.8, 18, SHELF, TOP, PATH);
// The mouth of the hall is narrower than the hall
for (const s of [-1, 1]) p.block(s < 0 ? -5 : 3, s < 0 ? -3 : 5, 16, 18, SHELF, 20.4, TILE);
// Stairs, first along the hill and then back, coming up through a slot in the summit
p.steps(6, 5.3, '+x', 2.6, SHELF, 19, CAST);
p.block(5, 5.6, 4, 6.6, SHELF + 2.8, TOP, PATH);
p.block(5.6, 15, 4, 6.6, 21.8, TOP, PATH);
p.block(5, 15, 6.6, 7.2, SHELF, TOP, PATH);
p.block(15, 17.4, 4, 9.8, SHELF, 19, CAST);
p.block(15, 17.4, 4, 9.8, 22, TOP, PATH);
p.block(17.4, 18, 4, 9.8, SHELF, TOP, ROCK);
p.block(5, 15, 7.2, 9.8, SHELF, 19, CAST);
p.steps(15, 8.5, '-x', 2.6, 19, TOP, CAST);
p.block(5, 6, 7.2, 9.8, 19, TOP, PATH);
p.block(12, 15, 7.2, 9.8, 23.2, TOP, PATH);
// Cabinets full of drawers to hide behind
p.block(-1.3, 1.3, 0, 1.3, SHELF, 20.4, DRAWER);
p.block(-3.4, -2.2, 7, 11, SHELF, SHELF + 2.6, DRAWER);
p.block(1.6, 2.8, 11.2, 14, SHELF, SHELF + 2.6, DRAWER);

// ---- The flower: eight posts, a cup, and petals that are roofs over the summit and a place to land on

const POST = 12.4;
const LEGS: [number, number][] = [[POST, 5.2], [5.2, POST], [-5.2, POST], [-POST, 5.2]];
for (const [x, z] of LEGS) {
  p.add(x, z, 1.2, 1.2, TOP, 9, WOOD);
  // Where the posts bend inward
  for (const [k, y] of [[0.86, 32.4], [0.7, 34.2], [0.54, 35.6]]) p.add(x * k, z * k, 1.3, 1.3, y, 1.6, NONE);
}
p.block(-1.3, 1.3, 0, 1.3, TOP, TOP + 1.2, TILE);
p.block(-2.1, 2.1, 0, 2.1, 30, 36.4, NONE);
p.block(-4, 4, 0, 4, 36.4, 38, NONE);
const PETALS = [
  { n: 10, long: 16.5, rise: 3.4, wide: 7.2, turn: 0, up: 0, kind: 'solar' as Kind, hex: 0x24508c },
  { n: 10, long: 10, rise: 6.6, wide: 4.6, turn: Math.PI / 10, up: 0.5, kind: 'ceramic' as Kind, hex: 0xf6ece0 },
  { n: 6, long: 5.4, rise: 6.4, wide: 3.2, turn: 0, up: 0.9, kind: 'plaster' as Kind, hex: 0xe88a62 },
];
const CUP = 37.4;
/** How wide a petal is at v, from its foot (0) to its tip (1), and how high it is there. */
const wideAt = (o: (typeof PETALS)[number], v: number) => Math.sin(0.42 + v ** 0.85 * 2.66) * o.wide;
const highAt = (o: (typeof PETALS)[number], v: number) => CUP + o.up + Math.sin(v * 1.62) * o.rise - v * v * o.rise * 0.25;
{
  // What the big petals cover, in squares of two metres
  const big = PETALS[0], cell = 2;
  for (let z = 0; z < 21; z += cell) {
    let run: { x0: number; x1: number; y: number } | undefined;
    const end = () => { if (run) p.block(run.x0, run.x1, z, z + cell, run.y - 0.35, run.y + 0.15, NONE); run = undefined; };
    for (let x = -22; x < 22; x += cell) {
      const [mx, mz] = [x + cell / 2, z + cell / 2], r = Math.hypot(mx, mz);
      let v = (r - 3.7) / big.long;
      v = v + 0.1 * v * v;
      const step = (Math.PI * 2) / big.n, a = Math.atan2(mz, mx), off = a - Math.round(a / step) * step;
      const y = r > 4.5 && v < 0.97 && Math.abs(Math.sin(off) * r) < wideAt(big, v) / 2 + 0.2 ? Math.round(highAt(big, v) * 5) / 5 : 0;
      if (run && run.y !== y) end();
      if (y) run ? (run.x1 = x + cell) : (run = { x0: x, x1: x + cell, y });
    }
    end();
  }
}
function flower(b: Build) {
  const TAU = Math.PI * 2;
  for (const o of PETALS) for (let i = 0; i < o.n; i++) {
    const a = (i / o.n) * TAU + o.turn, solar = o.kind === 'solar';
    const leaf = (up: number) => (u: number, v: number) => { const s = u - 0.5, w = wideAt(o, v) * s, r = 3.7 + v * o.long * (1 - 0.1 * v), y = highAt(o, v) + Math.abs(s) ** 1.6 * 1.6 * Math.sin(v * 3) + up; return V(Math.cos(a) * r - Math.sin(a) * w, y, Math.sin(a) * r + Math.cos(a) * w); };
    const nv = solar ? 10 : 7;
    b.grid(o.kind, o.hex, 4, nv, leaf(0.1), (u, v) => [u * o.wide * 0.72, v * o.long * 0.95]);
    // Its underside, which people on the summit look up at
    b.grid(solar ? 'wood' : o.kind, solar ? 0xc08c55 : o.hex, 4, nv, (u, v) => leaf(-0.1)(1 - u, v), (u, v) => [v * o.long, u * o.wide]);
    b.sweep('ceramic', 0xf6eedc, [...Array.from({ length: nv + 1 }, (_, k) => leaf(0)(0, k / nv)), ...Array.from({ length: nv + 1 }, (_, k) => leaf(0)(1, 1 - k / nv))], 0.16, 0.24);
    if (solar) for (const u of [0.25, 0.75]) b.sweep('wood', 0x9a6a3c, Array.from({ length: 8 }, (_, k) => leaf(-0.24)(0.5 + (u - 0.5) * (0.35 + 0.65 * (k / 7)), k / 7)), 0.16, 0.26, { side: [-Math.sin(a), 0, Math.cos(a)] });
  }
  b.lathe('ceramic', 0xf0eadc, 0, 0, [[0, 36.2], [2.4, 36.4], [4, 37], [4.7, 37.9], [4.2, 38], [3.4, 37.4]], 24);
  for (let i = 0; i < 9; i++) b.put(0, 30.2, 0, (i / 9) * TAU, () => drawers(b, 0, 0, 1.9, 0, 1.36, 5.8, 0xe88a62));
  b.arc('copper', 0xc07c48, 0, 0, 0, 2.4, 29.9, 30.3);
  b.lathe('glow', 0xffd9a0, 0, 0, [[0, 29.5], [1.3, 29.7], [1.7, 29.9]], 20);
}
extra.push((b) => {
  for (const [x, z] of LEGS) {
    b.sweep('wood', 0xc4915a, [[1, 32.6], [0.97, 33.4], [0.86, 34.2], [0.66, 35.6], [0.42, 36.8], [0.3, 37.4]].map(([k, y]) => V(x * k, y, z * k)), 1, 1.1);
    b.box('ceramic', 0xf0eadc, x, TOP, z, 1.24, 0.5, 1.24, 0, 0, 'fblrt');
    b.box('copper', 0xc07c48, x, 32.3, z, 1.3, 0.3, 1.3, 0, 0, 'fblrtu');
  }
  // Two arms tend the drawers: they take one out, hold it over the table where seeds are counted, and put it back
  b.arm(-4.6, TOP, 3.4, 2.2, 0xf2ede0, 0x3d6590, 1.5, { stay: 1.1, go: 2.2, work: [[0, 2.5, 7.2, 1.5, 0], [0, 3.1, 7.4, 1.5, 0], [0, 2.4, 7.4, 1.5, 1], [1.95, 2.3, 4, 2.9, 1], [1.95, 2.3, 1.75, 3.1, 1], [1.95, 2.3, 2.6, 3, 0], [1.95, 2.3, 1.75, 3.1, 0], [1.95, 2.3, 4, 2.9, 1], [0.25, 2.4, 7.9, 1.5, 1], [0.25, 3.1, 7.9, 1.5, 1], [0.25, 2.4, 7.9, 1.5, 0]] });
  b.box('metal', 0xf2ede0, -6.5, TOP, 1.9, 1.3, 1, 1.3, 0, 0, 'fblr');
  b.box('deck', 0xd9a566, -6.5, TOP + 1, 1.9, 1.4, 0.08, 1.4);
  b.box('screen', 0x7de3c8, -7.16, TOP + 0.35, 1.9, 0.02, 0.45, 0.8, 0, 0, 'l');
});
p.block(-5.3, -3.9, 2.8, 4, TOP, TOP + 1.1, NONE);
p.add(-6.5, 1.9, 1.3, 1.3, TOP, 1.08, NONE);

// Low walls round the summit, open where a way comes up
const wallLow = (x0: number, x1: number, z0: number, z1: number, y: number, h = 1.1) => p.block(x0, x1, z0, z1, y, y + h, STONE);
wallLow(-16.8, -5, 17, 17.6, TOP);
wallLow(4, 17.6, 17, 17.6, TOP);
wallLow(17, 17.6, 4.4, 12, TOP);
wallLow(5.4, 12.4, 9.8, 10.3, TOP);
// Boxes of soil and a cooler for cover on top
p.block(8, 11, 13.6, 15, TOP, TOP + 1.3, SOIL);
p.block(-10.4, -8, 9, 11, TOP, TOP + 2.2, NONE);
extra.push((b) => { cells(b, -9.2, TOP, 9.9, 0.0, 3); unit(b, -9.2, TOP, 10.6, Math.PI, 2.3, 2.2, 0.8, 0xe8e2d2); b.rows(9.5, TOP + 1.25, 14.3, 2.6, 1.1, CROPS, 0.55); });

// ---- The ridge: an upper street, a lower street, and stairs wide enough for mechs from one end to the summit

p.block(18, 42, -14, 14, 0, MID, PATH);
p.steps(29, 0, '-x', 6, MID, TOP, STONE);
// The lower street, on top of a tunnel for mechs and a workshop beside it
p.block(42, HALF, -14, 11, 6.6, LOW, PATH);
p.block(42, 45, -14, 11, 0, 6.6, ROCK);
p.block(45, 55.4, -14, -9, 0, 6.6, ROCK);
p.block(45, 55.4, 7, 11, 0, 6.6, ROCK);
p.block(45, 56, -9, 7, 4, 6.6, ROCK);
p.wall('z', 55.7, -14, 11, 0, 6.6, [[-6, 3, 2.8], [4, 3, 2.8]], ROCK, 0, 0.6);
p.block(62, HALF, -14, 11, 0, 6.6, ROCK);
p.block(49, 51, -2.6, 0.6, 0, 4, DRAWER);
p.steps(53, 0, '-x', 6, LOW, MID, STONE);
// From the meadow up to the street, for whoever is too heavy to climb
p.steps(69, 34, '-z', 6, 0, LOW, PATH);

// ---- The shelf in front of the hall, with cellars under it

p.block(-34, 13, 18, 31, 4.4, SHELF, ROCK);
p.block(-34, -18, 14, 18, 4.4, SHELF, PATH);
p.block(-34, 13, 14, 19, 0, 4.4, ROCK);
p.block(-34, -30, 19, 31, 0, 4.4, ROCK);
p.block(-16, -6, 19, 23.5, 0, 4.4, ROCK);
p.block(-16, -6, 26.5, 31, 0, 4.4, ROCK);
p.block(8, 17, 19, 23.5, 0, 4.4, ROCK);
p.block(8, 17, 26.5, 31, 0, 4.4, ROCK);
const front = (a: number, c: number, gaps: Gap[]) => p.wall('x', 30.6, a, c, 0, 4.4, gaps, ROCK, 0, 0.8);
front(-30, -16, [[-27, 3, 2.8], [-18.4, 3, 2.8]]);
front(-6, 8, [[-3.4, 3, 2.8], [5.4, 3, 2.8]]);
p.block(-24.4, -21.4, 23, 27, 0, 4.4, DRAWER);
p.block(-0.4, 2.6, 22.4, 26.4, 0, 4.4, DRAWER);
p.steps(26, 16.5, '-x', 4, STEP, SHELF, STONE);
// From the shelf up to the other end of the ridge
p.steps(-24, 16, '-x', 4, SHELF, MID, STONE);
p.block(-34, -31, 14, 18, SHELF, MID, PATH);

// ---- The garden terrace, on another cellar

p.block(13, 42, 14, 18.5, 4.4, STEP, PATH);
p.block(13, 42, 18.5, 31, 4.4, STEP, ROCK);
p.block(13, 42, 14, 19, 0, 4.4, ROCK);
p.block(38, 42, 19, 31, 0, 4.4, ROCK);
front(17, 38, [[21, 3, 2.8], [35, 3, 2.8]]);
p.block(25, 28, 22.5, 26.5, 0, 4.4, DRAWER);
p.steps(29, 44, '-z', 4, 0, STEP, STONE);

// ---- A second terrace at the far end, solid

p.block(-54, -34, 14, 36, 0, STEP, ROCK);
p.steps(-50, 49, '-z', 4, 0, STEP, STONE);
p.steps(-47, 16.5, '+x', 4, STEP, SHELF, STONE);

// ---- Stacks of rock standing free, and hanging bridges to them

p.block(-46, -32, 46, 60, 0, 17, ROCK);
p.block(-43.4, -36, 49.6, 57, 17, 19.4, ROCK);
p.block(4, 14, 47, 57, 0, 10, ROCK);
const bridge = (x: number, y0: number, z1: number, y1: number) => {
  const n = z1 - 31;
  for (let i = 0; i < n; i++) p.block(x - 1.1, x + 1.1, 31 + i, 32 + i, y0 + ((y1 - y0) * (i + 1)) / (n + 1) - 0.3, y0 + ((y1 - y0) * (i + 1)) / (n + 1), DECK);
  extra.push((b) => {
    const line = (t: number, up: number, s: number): P => [x + s * 1.1, y0 + (y1 - y0) * t + up, 31 + n * t];
    for (const s of [-1, 1]) {
      b.tube('metal', 0x5a4632, Array.from({ length: 11 }, (_, i) => V(...line(i / 10, 1.05 + 0.8 * Math.abs(i / 5 - 1) ** 2, s))), 0.055, 5);
      b.small(() => { for (let i = 1; i < 10; i++) b.rod('metal', 0x5a4632, line(i / 10, 0, s), line(i / 10, 1.05 + 0.8 * Math.abs(i / 5 - 1) ** 2, s), 0.03, 4); });
      for (const t of [0, 1]) { const q = line(t, 0, s); b.box('wood', 0x9a6a3c, q[0], q[1] - 0.3, q[2], 0.26, 2.3, 0.26); }
    }
  });
};
bridge(-33, SHELF, 46, 17);
bridge(9, SHELF, 47, 10);

// ---- Houses

const WALLS = [0xf4ecdc, 0xf0dcc4, 0xe9e2d6], SHUT = [0x3d6590, 0xd9694a, 0x3f8f8a, 0xe0a63c], ROOFS = [0x4f6f8c, 0xc27a56, 0x5f7f78];
let count = 0;
/**
 * A house on y, its ridge along x. An open one has a room to go into, with a door in front, one at the back and windows; above that it
 * is solid. The roof is a few flat steps to stand on, under the bent roof one sees.
 */
function home(x0: number, x1: number, z0: number, z1: number, y: number, o: { open?: boolean; levels?: number; top?: 'solar' | 'meadow' | 'plain'; back?: boolean } = {}) {
  const { open = false, levels = 2, top = 'plain', back = false } = o, i = count++;
  const [cx, cz, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0], h = levels * 2.9 + 0.6, rise = d * 0.34;
  // Over a cellar the walls are thicker, and leave room on the bots' one metre grid right beside them
  const t = y ? 0.7 : 0.4;
  if (open) {
    p.room(x0, x1, z0, z1, y, y + 3.2, { s: [[cx + w * 0.22, 1.8, 2.8], [cx - w * 0.24, 1.6, 1.5, 1]], n: [[cx - w * 0.22, 1.8, 2.8], [cx + w * 0.24, 1.6, 1.5, 1]], e: [[cz, 1.6, 1.5, 1]], w: [[cz, 1.6, 1.5, 1]] }, PLASTER, 0, t);
    p.block(x0, x1, z0, z1, y + 3.2, y + h, PLASTER);
    const deep = y && cz % 1 ? 0.9 : 0.4, wide = y && !(cx % 1) ? 1.4 : 0.9;
    p.block(cx - wide, cx + wide, cz - deep, cz + deep, y, y + 3.2, DRAWER);
  } else p.block(x0, x1, z0, z1, y, y + h, PLASTER);
  p.block(x0 - 0.7, x1 + 0.7, z0 - 0.9, z1 + 0.9, y + h, y + h + 0.35, NONE);
  for (const [q, up] of [[0.72, 0.62], [0.48, 0.9], [0.24, 1.08]]) p.block(x0 - 0.7, x1 + 0.7, cz - (d / 2 + 1) * q, cz + (d / 2 + 1) * q, y + h + 0.35, Math.round((y + h + 0.2 + rise * up) * 10) / 10, NONE);
  extra.push((b) => {
    const wall = WALLS[i % 3], shut = SHUT[i % 4];
    b.put(cx, y, cz, back ? Math.PI : 0, () => {
      roofOver(b, w, d, h, { roof: ROOFS[i % 3], top, wall });
      for (const s of [-1, 1]) for (const t of [-1, 1]) b.box('wood', 0x9c6f43, s * (w / 2 - 0.1), 0, t * (d / 2 - 0.1), 0.26, h, 0.26, 0, 0, `${s > 0 ? 'r' : 'l'}${t > 0 ? 'f' : 'b'}`);
      for (const t of [-1, 1]) b.box('wood', 0x9c6f43, 0, 3, t * (d / 2 + 0.01), w, 0.22, 0.06, 0, 0, `${t > 0 ? 'f' : 'b'}tu`);
      for (const turn of [0, Math.PI]) b.put(0, 0, 0, turn, () => {
        const n = Math.max(2, Math.floor(w / 2.7));
        for (let l = open ? 1 : 0; l < levels; l++) for (let k = 0; k < n; k++) if (turn === 0 || (k + l + i) % 2) window_(b, -w / 2 + (w / n) * (k + 0.5), l * 2.9 + 1.25, d / 2 + 0.01, 1.05, 1.2, shut, b.rnd() < 0.7 ? 0xffcf8a : 0x9fb8bd, turn === 0);
      });
      if (open) for (const turn of [0, Math.PI]) b.put(0, 0, 0, turn, () => { for (const s of [-1, 1]) b.box('wood', 0x8a6240, w * 0.22 + s * 0.98, 0, d / 2 + 0.02, 0.16, 2.9, 0.1, 0, 0, 'flr'); b.box('wood', 0x8a6240, w * 0.22, 2.8, d / 2 + 0.02, 2.1, 0.16, 0.12, 0, 0, 'fut'); });
      // What keeps it running: a cooler, a rain pipe and cables, in plain view
      b.put(0, 0, 0, Math.PI, () => {
        b.tube('copper', 0xc07c48, [V(w / 2 - 0.4, h, d / 2 + 0.1), V(w / 2 - 0.4, 0.2, d / 2 + 0.1)], 0.07);
        b.tube('metal', 0x2d3238, [V(-w / 2 + 0.4, h, d / 2 + 0.07), V(-w / 2 + 0.4, 1.7, d / 2 + 0.07)], 0.05);
        b.small(() => { b.box('metal', 0x59626a, -w / 2 + 0.4, 1.2, d / 2 + 0.08, 0.34, 0.5, 0.16, 0, 0, 'lrtu'); b.box('screen', 0x8df0a8, -w / 2 + 0.4, 1.2, d / 2 + 0.08, 0.34, 0.5, 0.17, 0, 0, 'f'); });
      });
    });
  });
}
home(27, 35, 6.6, 12.6, MID, { top: 'solar', back: true });
home(20, 26.4, -13, -7.4, MID, { levels: 1, top: 'meadow' });
home(54.8, 63.2, 3.8, 10.2, LOW, { open: true, top: 'solar', back: true });
home(61, 69, -13, -7, LOW);
home(-28.2, -20.8, 20.8, 27.2, SHELF, { top: 'solar' });
home(-16.2, -8.8, 19.8, 26.2, SHELF, { open: true, levels: 1, top: 'meadow' });
home(32.8, 40.2, 19.8, 27.2, STEP, { open: true });
home(-52.4, -45.4, 23, 29, STEP, { top: 'meadow' });
home(19, 27.6, 52, 58.4, 0, { open: true, top: 'solar' });
home(47, 55, 34, 40, 0, { open: true, levels: 1, top: 'meadow' });
home(-64.4, -56.6, 38, 44.4, 0, { open: true });
home(56.4, 64.4, 54.6, 61, 0, { open: true, levels: 1 });

// ---- Wind catchers: taller than the roofs, for whoever flies

/** Something round, as two boxes across each other. */
const round = (x: number, z: number, r: number, y: number, h: number) => { p.add(x, z, r * 1.84, r * 1.16, y, h, NONE); p.add(x, z, r * 1.16, r * 1.84, y, h, NONE); };
const tower = (x: number, y: number, z: number, tall: number, r: number) => {
  for (const [from, to, wide] of [[0, 0.3, 1.14], [0.3, 0.72, 0.93], [0.72, 0.98, 1.2]]) round(x, z, r * wide, y + tall * from, tall * (to - from));
  extra.push((b) => catcher(b, x, y, z, tall, r, 0xe6c49c));
};
tower(38.6, MID, -9.4, 14, 1.7);
tower(48, LOW, 7.4, 16, 1.7);
tower(-39.6, 19.4, 53.2, 12, 1.7);
tower(40.4, 0, 53, 19, 2);

// ---- The meadow: a long glass roof over vegetable beds, walls of old boards to run along, hedges and sheds

p.block(-26, 0, 51, 61, 3.6, 4, SOLAR);
for (let x = -26; x <= 0; x += 26 / 4) for (const z of [51.2, 60.8]) p.add(x === -26 ? -25.8 : x === 0 ? -0.2 : x, z, 0.4, 0.4, 0, 3.6, WOOD);
p.wall('x', 51.2, -26, 0, 0, 0.9, [[-19.5, 3, 0.9], [-6.5, 3, 0.9]], CAST, 0, 0.4);
p.wall('x', 60.8, -26, 0, 0, 0.9, [[-13, 3, 0.9]], CAST, 0, 0.4);
for (const z of [51.2, 60.8]) p.block(-26, 0, z - 0.2, z + 0.2, 2.8, 3.6, WOOD);
for (const x of [-25.8, -0.2]) { p.block(x - 0.2, x + 0.2, 51.4, 60.6, 2.8, 3.6, WOOD); p.block(x - 0.2, x + 0.2, 58, 60.6, 0, 2.8, CAST); }
p.block(-23, -14.6, 55, 57.4, 0, 0.5, SOIL);
p.block(-11.4, -3, 55, 57.4, 0, 0.5, SOIL);
p.block(-13.6, -12.4, 54, 58.4, 0, 2.6, DRAWER);
extra.push((b) => { for (const x of [-18.8, -7.2]) b.rows(x, 0.48, 56.2, 8, 2.1, CROPS, 0.62); b.arm(-3, 0, 59, Math.PI, 0xf2ede0, 0x3d6590, 0.62, { stay: 0.7, go: 1.4, work: [[0.3, 2.5, 1.7, 2.6, 0], [0.3, 2.5, 1.1, 2.7, 0], [0.3, 2.4, 1.7, 2.6, 0], [0.75, 2.6, 1.7, 2.6, 0], [0.75, 2.7, 1.1, 2.7, 0], [0.75, 2.5, 1.8, 2.5, 0], [1.1, 2.8, 1.7, 2.5, 0], [1.1, 2.9, 1.15, 2.6, 0], [0.9, 2.2, 2.1, 2.3, 0]] }); });
p.block(-3.8, -2.2, 58.4, 59.6, 0, 1.2, NONE);
// Two long walls each, close enough to kick from one to the other
const board = (x0: number, x1: number, z0: number, z1: number) => p.block(x0, x1, z0, z1, 0, 6.5, EARTH);
board(-14, 0, 41.6, 42.4);
board(-11, 3, 37.2, 38);
board(33.6, 34.4, 40, 54);
board(-54, -53.2, 52, 66);
board(-50, -49.2, 55, 69);
p.block(38, 39.2, 34, 41, 0, 2.4, HEDGE);
p.block(-30, -22, 40.4, 41.6, 0, 2.4, HEDGE);
p.block(16, 24, 64, 65.2, 0, 2.4, HEDGE);
p.block(42, 43.2, 60, 68, 0, 2.4, HEDGE);
p.block(-70, -62, 56, 57.2, 0, 2.4, HEDGE);
p.block(-66, -57, 24, 25.2, 0, 2.4, HEDGE);
p.block(50, 58, 45.6, 46.8, 0, 2.4, HEDGE);
p.block(58, 59.2, 20, 28, 0, 2.4, HEDGE);
p.block(-22, -14, 66, 67.2, 0, 2.4, HEDGE);
let beds = 0;
const garden = (x: number, z: number, w: number, d: number, y = 0) => { const i = beds++; p.add(x, z, w, d, y, 0.36, NONE); extra.push((b) => { bed(b, x, y, z, w, d); if (i % 2) tender(b, x, y, z, w, d, 0, 0xe88a62, i * 3.1); stake(b, x + w / 2 + 0.4, y, z + d / 2, 0.3); }); };
garden(24, 47.6, 6, 2.6); garden(-28, 65, 7, 2.6); garden(9, 62, 8, 3); garden(9, 67, 8, 3); garden(-42, 41, 7, 2.6); garden(50, 52, 7, 2.6); garden(65, 45, 6, 2.6);
garden(20, 25.6, 8, 3, STEP); garden(-41, 26, 6, 3, STEP); garden(-41, 31, 6, 3, STEP); garden(-24, 29.2, 7, 2, SHELF);
// Machines: tanks, power cells, coolers, and carriers with their load
const crates = (x: number, y: number, z: number) => { p.add(x, z, 1.4, 2.4, y, 1.25, NONE); extra.push((b) => rover(b, x, y, z, 0, 0xe88a62)); };
crates(10, SHELF, 23); crates(16, 0, 44); crates(46, LOW, -8); crates(-10, 0, 46.6); crates(60, 0, 34); crates(33, MID, -8);
const store = (x: number, y: number, z: number, turn = 0): P => { p.add(x, z, 1.4, 1.4, y, 1.16, NONE); extra.push((b) => lift(b, x, y, z, turn)); return [x, y + 0.72, z]; };
/** Carriers between the lifts, each on its own round. They fly over the roofs and come down only to load. */
export const ROUNDS = [
  flight([store(17.9, 0, 44), store(11.6, SHELF, 22)], 22, { sag: 1.4 }),
  flight([store(34.6, MID, -5.8, Math.PI / 2), store(49.4, LOW, -5.4)], 25, { sag: 1.4, late: 9 }),
  // One only looks: at every bed, and whether it is dry
  flight([[24, 4.2, 47.6], [9, 4.2, 62], [9, 4.2, 67], [-28, 4.2, 65], [-20, 7, 56]], 18.5, { speed: 4 }),
];
const market = (x: number, y: number, z: number, hex: number) => { p.block(x - 1.5, x + 1.5, z + 0.1, z + 1.1, y, y + 0.95, NONE); extra.push((b) => stall(b, x, y, z, 0, hex, 3)); };
market(38, MID, -4.6, 0xe88a62); market(66, LOW, -5.4, 0x3d6590);
const water = (x: number, y: number, z: number) => { round(x, z, 1.35, y, 4.6); extra.push((b) => { tank(b, x, y, z, 1.35, 3, 1.2); b.lathe('metal', 0x4b545c, x, z, [[1.35, y], [1.35, y + 1.25]], 14); }); };
water(-30, 0, 34.4); water(44.6, 0, 27); water(-67, 0, 66); water(-37, STEP, 34); water(68, 0, 60);
const power = (x: number, y: number, z: number, turn = 0) => { p.add(x, z, turn ? 1 : 3, turn ? 3 : 1, y, 1.6, NONE); extra.push((b) => cells(b, x, y, z, turn ? Math.PI / 2 : 0)); };
power(15.4, 0, 33); power(47.6, 0, 14.4); power(20, MID, 12.6); power(70.4, LOW, -4, 1); power(-60, 0, 33);
p.block(36, 38, 34, 35.4, 0, 1.3, METAL);

// ---- Paths, plants, signs of work. Nothing here is solid but the trunks

const TREES: [number, number, number, number, number][] = [
  [-20, 0, 36, 8.4, 0], [30, 0, 62, 8, 1], [45, 0, 46.4, 8.6, 0], [-56, 0, 49, 8, 1], [2, 0, 66, 8, 0], [-36, 0, 65, 8.4, 1], [63, 0, 40, 8, 1], [52, 0, 66, 7.6, 0], [-69, 0, 30, 8, 0],
  [-10.6, TOP, 14.6, 6.4, 1], [14.6, TOP, 14.4, 6.2, 0], [-31, SHELF, 28.4, 6.4, 0], [3.4, SHELF, 27.6, 6, 1], [40, MID, 11, 6.4, 1], [45, LOW, -12, 6.6, 1], [-36.4, STEP, 21, 6.4, 0], [16, STEP, 28.6, 6.4, 1], [-34.4, 17, 58, 6.6, 0], [12, 10, 55.4, 6, 1],
];
for (const [x, y, z, tall, kind] of TREES) {
  p.add(x, z, 0.5, 0.5, y, tall * 0.5, NONE);
  extra.push((b) => b.tree(x, y, z, tall, kind ? SAGE : GREEN, { fruit: kind ? undefined : 0xe8842e, thick: 3 }));
}
extra.push((b) => {
  // Green that hangs over the edges, above head height
  for (const [x0, x1, y, z] of [[-31, -18, SHELF, 31], [-4, 7, SHELF, 31], [19, 25, MID, 14], [20, 26, STEP, 31], [33, 41, STEP, 31], [-14, -6, TOP, 18], [44, 52, LOW, 11]]) b.trail([x0, y, z + 0.05], [x1, y, z + 0.05], [0, 0, 1], 1.5, GREEN, 0.8, BLOOM);
  lines(b, [6.4, SHELF + 8, 18.1], [15, SHELF + 8, 18.1], [0, 0, 1]); lines(b, [-17, SHELF + 8, 18.1], [-6.4, SHELF + 8, 18.1], [0, 0, 1]);
  lines(b, [-34, 11, 31.1], [13, 11, 31.1], [0, 0, 1]); lines(b, [13, 5.8, 31.1], [42, 5.8, 31.1], [0, 0, 1], [0x3f8f8a, 0x2d3238]); lines(b, [18.2, 15, 14.1], [42, 15, 14.1], [0, 0, 1]);
  // The door of the hall stands open against the rock, and a ring round its mouth
  const ring = (kind: Kind, hex: number, r: number, wide: number, z: number, deep: number) => b.sweep(kind, hex, Array.from({ length: 29 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return V(Math.cos(a) * r, 17 + Math.sin(a) * r, z); }), wide, deep, { closed: true, up: [0, 0, 1] });
  ring('ceramic', 0xece6d8, 5, 1.1, 18.05, 0.5); ring('copper', 0xc07c48, 4.4, 0.3, 18.1, 0.6);
  vaultLeaf(b, 6.4, SHELF + 3.2, 18.4, 0, 3, 0xe88a62);
  // Drawers all along the hall, with lamps between them
  for (const s of [-1, 1]) for (const [z, w] of (s < 0 ? [[3, 5], [9, 5], [13.6, 3]] : [[12.6, 4.6]]) as [number, number][]) b.put(s * 5, SHELF, z, (-s * Math.PI) / 2, () => b.quad('drawers', 0xe88a62, [-w / 2, 0.3, 0.04], [w / 2, 0.3, 0.04], [w / 2, 5.4, 0.04], [-w / 2, 5.4, 0.04], [0, 0, w, 5.1]));
  for (const z of [6, 12]) b.box('glow', 0xffe0b0, 0, 20.3, z, 6, 0.1, 0.24, 0, 0, 'fblru');
  for (const z of [-10, 0, 8]) b.box('glow', 0xffe0b0, 59, 6.5, z, 0.3, 0.1, 3, 0, 0, 'fblru');
  for (const [x, z] of [[-27, 25], [-18.6, 25], [-3.6, 25], [5.4, 25], [21, 25], [33, 25], [-11, 25], [12.4, 25]]) b.box('glow', 0xffe0b0, x, 4.3, z, 1.6, 0.1, 0.24, 0, 0, 'fblru');
  for (const z of [-6, 4]) b.box('glow', 0xffe0b0, 50, 3.9, z, 1.6, 0.1, 0.24, 0, 0, 'fblru');
  for (const [x, y, z, t] of [[31.6, MID, 4, 1.6], [44.6, LOW, 4.4, 1], [60, LOW, -4.6, 3], [-22, SHELF, 19.8, 0], [-6.4, SHELF, 28.4, 0], [30, STEP, 29, 0], [-38, STEP, 29, 0], [2, 0, 44.6, 1], [31, 0, 48, 2], [-31, 0, 44, 0], [44, 0, 32, 0], [-56, 0, 30, 0]]) post(b, x, y, z, t);
  // The same town as ever, kept going: screens that say what is stored and what is ripe, cables from roof to roof, and plates over what broke
  for (const [x, y, z, w, hex] of [[12.7, 16.4, 18, 3.2, 0x7de3c8], [0.9, 6.4, 31, 4, 0xffc46a], [30, 9.8, 14, 3.4, 0x8df0a8], [64, 4, 11, 3.4, 0x7de3c8]]) notice(b, x, y, z + 0.02, 0, w, w * 0.54, hex);
  for (const [x, y, z] of [[-20.4, 5.2, 31], [24, 4.9, 31], [58.4, 2.2, 11], [-37, 2.2, 60], [8, 1.6, 57], [-9, 1.4, 42.4], [-3, 2.6, 38], [-31.6, 1.2, 31], [-14.6, 16.4, 18]]) mended(b, x, y, z + 0.02, 0, 1.5 + (Math.abs(x) % 3) * 0.3, 1.1 + (y % 1) * 0.6);
  wires(b, [[31, 26.4, 9.6], [39.8, 24.4, 6.4], [48, 24, 7.4], [59, 20.6, 7]], 3);
  wires(b, [[-20.8, 20, 24], [-16.2, 17.4, 23]], 3, 0.4);
  wires(b, [[36.5, 13.6, 27.4], [51, 4.2, 34]]); wires(b, [[23.4, 7.4, 52], [38.6, 9, 52]]); wires(b, [[-58, 6.4, 44.4], [-46, 12, 50]], 3); wires(b, [[51, 4, 40], [60.4, 4.2, 54.6]], 2, 0.5);
  washing(b, [-20.6, SHELF + 3.8, 24], [-16.6, SHELF + 3, 24]);
  bench(b, -6, TOP, 15.8, Math.PI); bench(b, -2, SHELF, 29.6, Math.PI); bench(b, 58, LOW, -6.4);
  aerial(b, 39.8, MID, 6.4, 7); aerial(b, -52.6, STEP, 34.4, 6); aerial(b, -45, 17, 47, 6, 1);
  b.scaffold(-39, 0, 61.2, 9, 8);
  b.rack(-29.6, SHELF, 19.4, 0); b.rack(30.4, 0, 51, 0.4);
  ROUNDS.forEach(({ move, load }, i) => {
    b.moving(move, () => b.drone(0, 0, 0, 0, false, 0xe88a62));
    if (i < 2) b.moving(load, () => b.crate(0, 0, 0, 0, 0.8));
  });
  b.small(() => {
    const on = (n: number, x0: number, x1: number, z0: number, z1: number, y: number) => b.tufts(n, () => [b.r(x0, x1), y, b.r(z0, z1)], [0x7f9c4a, 0x94ad55, 0x6d8c40, 0xb9a65a], 0.3);
    on(420, -71, 71, 32, 71, 0); on(60, -33, 12, 27, 30.5, SHELF); on(40, 14, 41, 19, 30, STEP); on(40, -53, -35, 20, 35, STEP); on(30, -45, -33, 47, 59, 17);
  });
});

// ---- The edge. A low wall and nets on poles stop everyone, as the walls do in the other arenas

const whole = kit();
for (const s of [1, -1]) {
  whole.block(-HALF - 1.4, HALF + 1.4, s > 0 ? HALF : -HALF - 1.4, s > 0 ? HALF + 1.4 : -HALF, 0, 1.3, STONE);
  const x0 = s > 0 ? HALF : -HALF - 1.4, x1 = s > 0 ? HALF + 1.4 : -HALF, z = (a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);
  whole.block(x0, x1, ...z(-HALF, -14), 0, 1.3, STONE);
  whole.block(x0, x1, ...z(-14, 11), 0, LOW + 1.3, ROCK);
  whole.block(x0, x1, ...z(11, HALF), 0, 1.3, STONE);
}
/** Poles and nets, seen from everywhere, so that nobody takes the edge for a way out. */
function nets(b: Build) {
  const net = (a: P, c: P, i: number) => {
    const A = V(...a), C = V(...c), w = A.distanceTo(C), out = V(C.z - A.z, 0, A.x - C.x).normalize();
    b.rod('wood', 0x9c6f43, a, [a[0], a[1] + 4.4, a[2]], 0.12, 6);
    if (i % 3 === 1) b.grid('cloth', i % 2 ? 0xe88a62 : 0x3d6590, 5, 3, (u, v) => A.clone().lerp(C, 0.04 + u * 0.92).add(V(0, 0.3 + v * 3.6)).addScaledVector(out, 0.5 * Math.sin(u * 3.14) * Math.sin(v * 3.1)), (u, v) => [u * w, v * 3.6]);
    else {
      b.flat(() => { for (const h of [0.6, 1.7, 2.8, 3.9]) b.rod('metal', 0xe8e0cc, [a[0], a[1] + h, a[2]], [c[0], c[1] + h, c[2]], 0.035, 4); });
      b.small(() => { for (let k = 1; k < 6; k++) { const q = A.clone().lerp(C, k / 6); b.rod('metal', 0xe8e0cc, [q.x, q.y + 0.6, q.z], [q.x, q.y + 3.9, q.z], 0.025, 4); } });
    }
  };
  const E = HALF + 0.7;
  for (let i = 0; i < 18; i++) net([-E + (i * 2 * E) / 18, 1.3, E], [-E + ((i + 1) * 2 * E) / 18, 1.3, E], i);
  const side = (z0: number, z1: number, y: number, n: number) => { for (let i = 0; i < n; i++) net([E, y, z1 + ((z0 - z1) * i) / n], [E, y, z1 + ((z0 - z1) * (i + 1)) / n], i); };
  side(11, E, 1.3, 7); side(-14, 11, LOW + 1.3, 3); side(-E, -14, 1.3, 7);
}

const height = (x: number, z: number) => {
  const out = Math.max(Math.abs(x), Math.abs(z)) - HALF, r = Math.hypot(x, z), a = Math.atan2(z, x), city = smooth(0.1, 0.95, Math.cos(a + 0.3));
  return -0.3 - 70 * smooth(3, 60, out) + rough(x, z, 40) * 16 * smooth(6, 40, out) + (1 - city) * smooth(150, 380, r) * (40 + 200 * ridges(x, z, 430)) - city * 30;
};

const pads: Pad[] = [
  // Meadow to the shelf, and to the lower street
  { at: [-2, 0, 35.4], to: [-1, SHELF, 26.6], apex: 19 },
  { at: [51, 0, 17], to: [51, LOW, 6], apex: 17 },
  // Shelf to the summit
  { at: [-18.8, SHELF, 29.4], to: [-14.6, TOP, 11.4], apex: 31 },
  // Off the stacks: back to the ridge
  { at: [6.4, 10, 54], to: [23, MID, 10], apex: 27 },
  { at: [-34, 17, 52], to: [-30, MID, 8], apex: 28 },
  // Garden terrace to the upper street
  { at: [26.6, STEP, 23], to: [23.4, MID, 8], apex: 24 },
];

const PAINT = {};
const boxes = [...whole.boxes, ...p.boxes, ...turned(p.boxes, PAINT)];

export const highbloom: MapDef = {
  id: 'highbloom',
  name: 'Highbloom',
  half: HALF,
  ceiling: 64,
  boxes,
  pads: bothPads(pads),
  spawns: ([[-28, 25.6], [-11, 25], [6.4, 24.4], [34, 21], [48, 3.6], [20.4, 53.7], [48.4, 35.6], [-63, 39.6], [57.8, 56.2], [-20, 53], [-48, 63], [-60, 18], [43.8, 22]] as [number, number][]).flatMap(([x, z]): [number, number][] => [[x, z], [-x, -z]]),
  places: [
    [0, TOP, 3],
    ...both([
      [-14, TOP, 3], [9, TOP, 12], [0, SHELF, 9], [0, SHELF, 24], [-19, SHELF, 24], [31, MID, 0], [38, MID, 0], [47, LOW, -5], [58, LOW, 0], [59, 0, -2], [48, 0, 4], [48, 0, -6],
      [-27, 0, 25], [-19, 0, 25], [-4, 0, 25], [5, 0, 25], [21, 0, 25], [34, 0, 25], [28, STEP, 24], [-40, STEP, 23], [-39, 17, 48], [9, 10, 50],
      [23, 0, 56.6], [51, 0, 38.4], [-60, 0, 42.6], [62, 0, 59], [-8, 0, 53.2], [-18, 0, 59], [-14, SHELF, 22], [56, LOW, 5], [34, STEP, 22],
      [30, 0, 46], [44, 0, 37], [-40, 0, 38.4], [-2, 0, 46], [60, 0, 48], [-60, 0, 62], [64, 0, 20], [-58, 0, 20], [4, 0, 34], [28, 0, 67], [-32, 0, 68],
    ]),
  ],
  perches: both([[-37, 19.4, 50.6], [15, 40.15, 1], [40.4, 18.62, 53], [48, 27.68, 7.4], [38.6, 31.72, -9.4], [31, 26.8, 9.6], [-13, 4, 56], [-49, 15.8, 26]]),
  core: { x: 0, z: 0, half: 6, floor: TOP, top: 28.5, spots: [[4, TOP, 0], [-4, TOP, 0], [0, TOP, 4], [0, TOP, -4]] },
  drones: [...both([[8, 28, 9], [-20, 22, 34], [36, 24, 16], [58, 17, 0]] satisfies Spot[])],
  look: {
    sky: 0x7a7fb8, floor: 0x6d7a48, grid: [0x6d7a48, 0x6d7a48], core: 0xffc060,
    light: { sun: 0xffa868, sunPower: 6, sunAt: [40, 24, 44], up: 0xc0cbf0, down: 0xa88478, around: 1.6, fill: 0x9fb0ea, fillPower: 0.9, shine: 0.7, exposure: 1.12 },
  },
  built: {
    mood: { lamp: 0.95, moss: 0.4 },
    outside: {
      sky: { top: 0x1f3a72, mid: 0x7a7fb8, low: 0xf6a878, warm: 0xff7a34, cloud: 0xffc49a, shade: 0x7d6a98, cover: 0.6 },
      fog: [0xb98f9c, 95, 640], rock: 0xa1948c, snow: 88, height, firs: { many: 420, from: 150, to: 360, low: -10, high: 70 },
      city: { yaw: -Math.PI / 2 + 0.34, far: 330, foot: -70, mist: -18, body: 0x141a3c, haze: 0.1, lit: 0.8, wide: 0.7 },
      clouds: { y: -16, color: 0xffb898, shade: 0x8a78a6 },
    },
    ground: {
      gravel: 0xb9a587, slab: 0xb8ab98, grass: 0x6d9040,
      draw(g) {
        g.fillStyle = '#f00'; g.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
        g.strokeStyle = '#000'; g.lineWidth = 4;
        for (const s of [0, Math.PI]) {
          g.save(); g.rotate(s);
          // The path from tunnel to tunnel, and one to the glass roof
          g.beginPath(); g.moveTo(59, 0); g.lineTo(59, 16); g.bezierCurveTo(54, 34, 40, 30, 29, 46); g.bezierCurveTo(16, 50, 0, 47, -20, 48); g.bezierCurveTo(-46, 40, -56, 34, -59, 12); g.stroke();
          g.beginPath(); g.moveTo(30, 46); g.lineTo(34, 62); g.lineTo(52, 63); g.stroke();
          g.fillStyle = '#00f'; g.fillRect(-35, 19, 74, 14.5); g.fillRect(44, -14, 18, 26); g.fillRect(-10, 32, 16, 5); g.fillRect(-26, 51, 26, 10); g.fillRect(65, 33, 7, 6);
          for (const [x0, z0, w, d] of [[19, 52, 8.6, 6.4], [47, 34, 8, 6], [-64.4, 38, 7.8, 6.4], [56.4, 54.6, 8, 6.4]]) g.fillRect(x0, z0, w, d);
          g.restore();
        }
      },
    },
    draw(b) {
      b.paint = { 0xe88a62: 0x3f9a94, 0xd9694a: 0x3f8f8a };
      // The boxes cast the shadows of walls and rock, so their skin does not have to
      b.flat(() => skin(b, boxes, SKINS));
      flower(b);
      b.both(() => { for (const f of extra) f(b); nets(b); });
      b.both(() => {
        const line = rope(b, [-39.6, 32, 53.2], [48, 28, 7.4], 1.6, 0.06);
        // Two cabins go to and fro, half the way apart
        const ride = rounds([[0.05], [0.44]], 7, 26);
        for (const [from, c] of [[0, 0xe88a62], [0.5, 0x3d6590]] as const) b.moving((t, o) => { o.position.copy(line(ride(t)[0] + from)); o.rotation.set(0.03 * Math.sin(t * 0.9 + from * 5), Math.atan2(87.6, -45.8), 0); }, () => cabin(b, 0, 0, 0, 0, c));
      });
    },
  },
};
