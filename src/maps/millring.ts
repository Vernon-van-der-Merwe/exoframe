import { millringBuilt } from './millring-look.ts';
import type { Kind } from '../parts/build.ts';
import { both, bothPads, kit, turned, type MapDef, type Pad, type Spot, type Start } from './kit.ts';

/**
 * A small town in rings inside an old crater, round the glasshouse that keeps its seeds. The street runs round at the
 * bottom, two terraces of homes above it, and the core lies on an island in the mill water. Everything goes round: behind
 * whoever is chased there is always another way. One half is built, then turned half a turn.
 */

const EARTH = 0xc98d5c;
const CURB = 0xd9a070;
const ISLAND = 0xd79a68;
const STONE = 0xd9c7a2;
const CLAY = 0xe6b184;
const ROCK = 0xb08a68;
const WOOD = 0x9c6f43;
const SOIL = 0x966a40;
const LEAVES = 0x4b7836;
const CABINET = 0xa87a4c;
const TANK = 0xe4dccb;
const BARK = 0x7a5a40;
const TOWER = 0xe2b88a;
export const TILE = 0x2f8f8a;
const FRAME = 0xb07d48;
const GLASS = 0xd8f4ee;
const WHEELS = 0xb98650;
const MACHINE = 0x59626a;
const WALLS = [CLAY, 0xf0dcb8, 0xd99a6c, 0xeccba0];
const ROOFS = [0xf2e6cc, TILE, 0xe9b04a];
/** What a solid piece of each colour is made of: its sides, its top and its underside. `own` ones are drawn as a whole of their own. */
export const SKINS: Record<number, { side: Kind | 'own'; top?: Kind; topHex?: number; under?: Kind; underHex?: number }> = {
  [EARTH]: { side: 'earth', top: 'turf', topHex: 0x86a045, under: 'plaster', underHex: 0xf0e2c8 },
  [CURB]: { side: 'earth', top: 'stone', topHex: 0xd9c7a2 },
  [ISLAND]: { side: 'earth', top: 'slab', topHex: 0xbf9f70 },
  [STONE]: { side: 'stone', top: 'slab' },
  [ROCK]: { side: 'layers', top: 'turf', topHex: 0x6d8440 },
  [WOOD]: { side: 'wood', top: 'deck' },
  [SOIL]: { side: 'wood', top: 'soil', topHex: 0x5a3f2a },
  [LEAVES]: { side: 'bush', top: 'wood', topHex: 0xa87a4c },
  [CABINET]: { side: 'wood' },
  [TANK]: { side: 'ceramic' },
  [BARK]: { side: 'wood' },
  [TOWER]: { side: 'earth' },
  [FRAME]: { side: 'wood', under: 'deck' },
  [GLASS]: { side: 'own' },
  [WHEELS]: { side: 'own' },
  [MACHINE]: { side: 'own' },
  ...Object.fromEntries(WALLS.map((c) => [c, { side: 'earth' as const }])),
  ...Object.fromEntries(ROOFS.map((c) => [c, { side: 'tile' as const, under: 'wood' as const, underHex: 0xb98650 }])),
};

export const PI = Math.PI;
/** Where the terraces begin and the rock ends them, and how high they lie. */
export const R = { island: 19, lip: 26.4, street: 27.2, low: 40, high: 53, rim: 66 };
export const Y = { island: 2, low: 5, high: 11, water: 16.4, rim: 24 };
export const at = (a: number, r: number, y = 0): Spot => [Math.cos(a) * r, y, Math.sin(a) * r];

const whole = kit();
const p = kit();
const half = 72;
const ring = (r0: number, r1: number, y0: number, y1: number, a0: number, a1: number, color = EARTH) => p.arc(0, 0, r0, r1, y0, y1, a0, a1, color);

// ---- The island: a colonnade under a glass roof in tiers, open at the top
whole.arc(0, 0, 0, R.island, 0, Y.island, 0, PI * 2, ISLAND);
/**
 * Every tier of the roof: how far out it reaches and where its deck lies. It is open in the middle, or mechs could neither
 * see nor reach the fight for the core: under a closed roof they lost it to people on foot.
 */
export const ROOF: [r: number, y: number][] = [[16.2, 8], [13.4, 10.6]];
export const EYE = 10;
ROOF.forEach(([r, y], i) => {
  const next = ROOF[i + 1];
  whole.arc(0, 0, next ? next[0] - 0.4 : EYE, r, y - 0.4, y, 0, PI * 2, GLASS);
  if (next) whole.arc(0, 0, next[0] - 0.4, next[0], y, next[1] - 0.4, 0, PI * 2, GLASS);
});
export const POSTS = 10;
/** Slim ribs that carry the dome's shape on over the opening, to a ring at the top. */
const RIBS = 8;
const crest = (r: number) => 10.4 + 5 * Math.sqrt(1 - (r / 10.6) ** 2);
for (let i = 0; i < RIBS; i++) for (let k = 0; k < 8; k++) {
  const a = ((i + 0.5) / RIBS) * PI * 2;
  const [r0, r1] = [3 + (k * 7.4) / 8, 3 + ((k + 1) * 7.4) / 8];
  whole.arc(0, 0, r0, r1, crest(r1) - 0.3, crest(r0) + 0.05, a - 0.14 / r1, a + 0.14 / r1, FRAME);
}
whole.arc(0, 0, 2.6, 3.1, 14.9, 15.4, 0, PI * 2, FRAME);
for (let i = 0; i < POSTS; i++) {
  const a = ((i + 0.5) / POSTS) * PI * 2;
  whole.arc(0, 0, 15.1, 16.2, Y.island, 7.6, a - 0.035, a + 0.035, FRAME);
}
/** Cabinets of drawers round the core, taller than a person but low and few enough for a mech to shoot past, and garden beds between them and the posts. */
export const CABINETS = [0.8, 2.4];
export const CABINET_WIDE = 0.26;
export const CABINET_TOP = 3.85;
for (const a of CABINETS) ring(6.4, 7.2, Y.island, CABINET_TOP, a - CABINET_WIDE, a + CABINET_WIDE, CABINET);
export const BEDS = [0.35, 1.95];
for (const a of BEDS) ring(9.6, 12.4, Y.island, 2.5, a - 0.32, a + 0.32, SOIL);

// ---- The moat, its lip and the bridge
ring(R.lip, R.street, 0, 0.5, 0, PI / 2 - 0.1, CURB);
ring(R.lip, R.street, 0, 0.5, PI / 2 + 0.1, PI, CURB);
export const BRIDGE = 2.5;
for (let i = 0; i < 4; i++) p.block(-BRIDGE, BRIDGE, 29.2 - i, 30.2 - i, 0, (i + 1) / 2, WOOD);
p.block(-BRIDGE, BRIDGE, 17.4, 26.2, 2.1, 2.5, WOOD);
for (const s of [-1, 1]) p.block(s * BRIDGE - 0.15, s * BRIDGE + 0.15, 18.6, 26.2, 2.5, 3.4, WOOD);

// ---- Terraces. Where rooms are cut into them, they are only a wall in front and a roof
const DOOR = 2.4;
export interface Gallery {
  /** which terrace: where its wall stands, its floor and its top */
  r: number;
  y: number;
  top: number;
  a0: number;
  a1: number;
  doors: number[];
  /** walls between the rooms, with a doorway each */
  walls: number[];
  /** where a stair begins that comes out on top, in a little house of its own */
  stair?: number;
}
const DEEP = 6.4;
const ROOM = 3.2;
export const GALLERIES: Gallery[] = [
  { r: R.low, y: 0, top: Y.low, a0: 0.42, a1: 1.3, doors: [0.5, 0.86, 1.22], walls: [0.66, 1.04], stair: 0.72 },
  { r: R.low, y: 0, top: Y.low, a0: 1.86, a1: 2.72, doors: [1.94, 2.28, 2.62], walls: [2.12, 2.46] },
  { r: R.high, y: Y.low, top: Y.high, a0: 0.3, a1: 1.0, doors: [0.37, 0.65, 0.93], walls: [0.51, 0.79] },
  { r: R.high, y: Y.low, top: Y.high, a0: 1.72, a1: 2.36, doors: [1.79, 2.29], walls: [1.92, 2.18], stair: 1.97 },
];
export const TREAD = { rise: 0.5, run: 0.85 };
/** Where the treads of a stair in a gallery lie, and the hole over it. */
export function flight(g: Gallery) {
  const mid = g.r + DEEP - 1.2;
  const n = Math.round((g.top - g.y) / TREAD.rise) - 1;
  const each = TREAD.run / mid;
  const from = g.stair!;
  return { n, each, from, to: from + n * each, r0: g.r + DEEP - DOOR, r1: g.r + DEEP, hole: from + Math.floor((ROOM - 1.9) / TREAD.rise) * each };
}
function gallery(g: Gallery) {
  const { r, y, top, a0, a1 } = g;
  const back = r + DEEP;
  // The wall in front, between the doors
  const w = DOOR / 2 / (r + 0.4);
  let from = a0;
  for (const d of g.doors) {
    ring(r, r + 0.8, y, top, from, d - w);
    ring(r, r + 0.8, y + 2.8, top, d - w, d + w);
    from = d + w;
  }
  ring(r, r + 0.8, y, top, from, a1);
  for (const a of g.walls) {
    const t = 0.2 / (r + 3);
    ring(r + 0.8, r + 1.6, y, y + ROOM, a - t, a + t, CLAY);
    ring(r + 1.6 + DOOR, back, y, y + ROOM, a - t, a + t, CLAY);
    ring(r + 1.6, r + 1.6 + DOOR, y + 2.8, y + ROOM, a - t, a + t, CLAY);
  }
  if (g.stair === undefined) return ring(r + 0.8, back, y + ROOM, top, a0, a1);
  const s = flight(g);
  for (let i = 0; i < s.n; i++) ring(s.r0, s.r1, y, y + (i + 1) * TREAD.rise, s.from + i * s.each, s.from + (i + 1) * s.each, STONE);
  ring(r + 0.8, s.r0, y + ROOM, top, a0, a1);
  ring(s.r0, back, y + ROOM, top, a0, s.hole);
  ring(s.r0, back, y + ROOM, top, s.to, a1);
  // The little house over it, open at the end where one comes out
  const t = 0.4 / s.r1;
  const end = s.to + 1.6 / s.r1;
  ring(s.r0 - 0.4, s.r0, top, top + 3, s.hole - t, end, CLAY);
  ring(s.r1, s.r1 + 0.4, top, top + 3, s.hole - t, end, CLAY);
  ring(s.r0, s.r1, top, top + 3, s.hole - t, s.hole, CLAY);
  ring(s.r0, s.r1, top + 2.6, top + 3, s.hole, end, CLAY);
}
function terrace(r: number, y0: number, y1: number, to: number) {
  let from = 0;
  for (const g of GALLERIES.filter((q) => q.r === r)) {
    ring(r, r + DEEP, y0, y1, from, g.a0);
    gallery(g);
    from = g.a1;
  }
  ring(r, r + DEEP, y0, y1, from, PI);
  ring(r + DEEP, to, y0, y1, 0, PI);
}
terrace(R.low, 0, Y.low, R.high);
ring(R.high, R.rim, 0, Y.low, 0, PI);
terrace(R.high, Y.low, Y.high, R.rim);
ring(R.rim, 104, 0, Y.rim, 0, PI, ROCK);

// ---- Steps up from ring to ring
export const STAIRS: { a: number; r: number; y: number; up: number; w: number; run: number }[] = [
  { a: PI / 2, r: R.low, y: 0, up: Y.low, w: 5, run: 0.6 },
  { a: 0.27, r: R.low, y: 0, up: Y.low, w: 3, run: 0.8 },
  { a: 2.87, r: R.low, y: 0, up: Y.low, w: 3, run: 0.8 },
  { a: 1.2, r: R.high, y: Y.low, up: Y.high - Y.low, w: 3, run: 0.6 },
  { a: 2.62, r: R.high, y: Y.low, up: Y.high - Y.low, w: 3, run: 0.6 },
];
for (const s of STAIRS) {
  const n = Math.round(s.up / 0.5) - 1;
  const w = s.w / 2 / s.r;
  for (let i = 0; i < n; i++) ring(s.r - (n - i) * s.run, s.r - (n - i - 1) * s.run, s.y, s.y + (i + 1) * 0.5, s.a - w, s.a + w, STONE);
}
// A low wall along the edge of each terrace, open where steps come up
for (const [r, y] of [[R.low, Y.low], [R.high, Y.high]]) {
  let from = 0.06;
  for (const s of STAIRS.filter((q) => q.r === r).sort((a, b) => a.a - b.a)) {
    ring(r, r + 0.4, y, y + 0.5, from, s.a - s.w / 2 / r, TILE);
    from = s.a + s.w / 2 / r;
  }
  ring(r, r + 0.4, y, y + 0.5, from, PI - 0.06, TILE);
}

// ---- Homes. Some are open, with two doors; the others are shut
export interface Home { a: number; r: number; y: number; size: number; open?: number }
export const HOMES: Home[] = [
  { a: 0.2, r: 47.7, y: Y.low, size: 3.2 },
  { a: 0.42, r: 47.9, y: Y.low, size: 3, open: 1 },
  { a: 0.62, r: 47.6, y: Y.low, size: 3.2 },
  { a: 1.05, r: 47.8, y: Y.low, size: 3.2 },
  { a: 1.38, r: 47.6, y: Y.low, size: 3, open: 1 },
  { a: 1.78, r: 47.8, y: Y.low, size: 3.2 },
  { a: 2.02, r: 47.6, y: Y.low, size: 3, open: 1 },
  { a: 2.3, r: 47.8, y: Y.low, size: 3.2 },
  { a: 2.92, r: 47.7, y: Y.low, size: 3.2 },
  { a: 0.17, r: 60.4, y: Y.high, size: 3.2 },
  { a: 0.36, r: 60.6, y: Y.high, size: 3, open: 1 },
  { a: 0.56, r: 60.4, y: Y.high, size: 3.2 },
  { a: 1.02, r: 60.6, y: Y.high, size: 3.2 },
  { a: 1.38, r: 60.4, y: Y.high, size: 3, open: 1 },
  { a: 1.76, r: 60.6, y: Y.high, size: 3.2 },
  { a: 2.3, r: 60.4, y: Y.high, size: 3.2 },
  { a: 2.78, r: 60.6, y: Y.high, size: 3, open: 1 },
  { a: 2.98, r: 60.4, y: Y.high, size: 3.2 },
];
/** Which way the two doors of an open home face. */
export const doors = (h: Home) => [h.a + PI + h.open! * 1.05, h.a + PI + h.open! * 3.2].sort((m, n) => m - n);
/** Rows of tiles on a round roof: how far out each lies, as a share of the house, and its top above the wall. */
export const TILES: [number, number][] = [[1.09, 0.45], [0.92, 0.9], [0.72, 1.35], [0.46, 1.8]];
export const WALL = 3.1;
for (const [i, h] of HOMES.entries()) {
  const [x, , z] = at(h.a, h.r);
  const disc = (r0: number, r1: number, y0: number, y1: number, a0 = 0, a1 = PI * 2, color = WALLS[i % WALLS.length]) => p.arc(x, z, r0, r1, h.y + y0, h.y + y1, a0, a1, color);
  if (!h.open) disc(0, h.size, 0, WALL);
  else {
    // Neither door looks at the middle of town, so nobody sees the core from inside
    const w = 1.05 / h.size;
    const [d0, d1] = doors(h);
    disc(h.size - 0.4, h.size, 0, WALL, d0 + w, d1 - w);
    disc(h.size - 0.4, h.size, 0, WALL, d1 + w, d0 - w + PI * 2);
    for (const d of [d0, d1]) disc(h.size - 0.4, h.size, 2.6, WALL, d - w, d + w);
    // A bench along the wall away from both doors
    const far = (d0 + d1) / 2 + PI;
    disc(h.size - 1.05, h.size - 0.4, 0, 0.85, far - 0.65, far + 0.65, WOOD);
  }
  let low = WALL;
  for (const [r, y] of TILES) disc(0, h.size * r, low, (low = WALL + y), 0, PI * 2, ROOFS[i % ROOFS.length]);
}

// ---- Wind towers: to run round, and to land on
export const TOWERS: [a: number, r: number, h: number][] = [[0.79, 61, 13], [1.57, 61.4, 11], [2.53, 61, 14]];
for (const [a, r, h] of TOWERS) {
  const [x, , z] = at(a, r);
  p.arc(x, z, 0, 1.7, Y.high, Y.high + h, 0, PI * 2, TOWER);
  p.arc(x, z, 0, 2.2, Y.high + h, Y.high + h + 0.5, 0, PI * 2, TILE);
}

// ---- Meltwater: an arched channel from the rock to the wheel. Mechs walk under it on the street and the lower terrace; on
// the upper one it hangs so low that only people pass, and mechs go over
export const CHANNEL = 1.5;
const chan = (x0: number, x1: number, y0: number, y1: number, color = CURB) => p.block(x0, x1, -CHANNEL, CHANNEL, y0, y1, color);
/** The arches under it: from where to where, where the opening begins and ends, and how far the stones step in at the top. */
export const ARCHES: [x0: number, x1: number, y0: number, y1: number, corbel: number][] = [[28.4, 39, 0, 11, 1.1], [42.4, 51.6, Y.low, 11.8, 0.9]];
const BED = 13.8;
chan(26.4, R.rim + 0.5, BED, Y.water);
chan(26.4, 28.4, 0, BED);
chan(39, 42.4, 0, BED);
chan(51.6, 53.4, Y.low, BED);
for (const x of [57.6, 62]) chan(x - 0.4, x + 0.4, Y.high, BED);
for (const [x0, x1, , y1, c] of ARCHES) {
  chan(x0, x1, y1, BED);
  for (let i = 1; i <= 2; i++) {
    const [low, high] = [y1 - (3 - i) * c * 0.8, y1 - (2 - i) * c * 0.8];
    chan(x0, x0 + c * i * 0.7, low, high);
    chan(x1 - c * i * 0.7, x1, low, high);
  }
}
for (const z of [-1, 1]) p.block(26.4, R.rim + 0.5, z * CHANNEL - 0.15, z * CHANNEL + 0.15, Y.water, Y.water + 0.5, TILE);

// ---- The mill wheel, as solid as its paddles make it
export const WHEEL = { x: 24.6, y: 5.6, z: 3.5, r: 5.2, w: 1.6 };
for (let i = 0; i < 12; i++) {
  const { x, y, z, r, w } = WHEEL;
  const [y0, y1] = [y - r + (i * r) / 6, y - r + ((i + 1) * r) / 6];
  const wide = Math.sqrt(Math.max(0, r * r - Math.min(Math.abs(y0 - y), Math.abs(y1 - y)) ** 2)) * 0.97;
  p.block(x - wide, x + wide, z - w / 2, z + w / 2, y0, y1, WHEELS);
}

// ---- On the street: roofs of solar panels that shelter it from the terraces, market counters, growing racks and crates
export const CANOPIES: [a0: number, a1: number][] = [[0.6, 0.94], [2.12, 2.46]];
export const CANOPY = { r0: 29.6, r1: 36.4, y: 6 };
for (const [a0, a1] of CANOPIES) {
  ring(CANOPY.r0, CANOPY.r1, CANOPY.y - 0.4, CANOPY.y, a0, a1, FRAME);
  for (const a of [a0 + 0.02, a1 - 0.02]) for (const r of [CANOPY.r0 + 0.4, CANOPY.r1 - 0.4]) ring(r - 0.25, r + 0.25, 0, CANOPY.y - 0.4, a - 0.25 / r, a + 0.25 / r, FRAME);
}
export const COUNTERS = [1.16, 1.33, 1.85];
for (const a of COUNTERS) ring(33, 34.2, 0, 1.15, a - 0.055, a + 0.055, WOOD);
/** Growing racks, three shelves high: nobody sees over or through them. */
export const RACKS: [a: number, r: number][] = [[0.45, 32.5], [0.77, 31.2], [0.77, 34.8], [2.29, 33], [2.62, 31.4]];
for (const [a, r] of RACKS) ring(r - 0.6, r + 0.6, 0, 2.6, a - 0.09, a + 0.09, LEAVES);
export const PLANTERS: [a: number, r: number, w: number][] = [[1.02, 29.4, 0.09], [2.02, 29.4, 0.09], [2.95, 34, 0.08]];
for (const [a, r, w] of PLANTERS) ring(r - 0.8, r + 0.8, 0, 0.9, a - w, a + w, SOIL);
/** Tanks and crates for cover on the terraces. */
export const TANKS: [a: number, r: number, y: number][] = [[0.75, 51.4, Y.low], [1.62, 46, Y.low], [2.62, 45.4, Y.low], [0.72, 56.4, Y.high], [1.92, 56.2, Y.high], [1.18, 60.5, Y.high]];
for (const [a, r, y] of TANKS) {
  const [x, , z] = at(a, r);
  p.arc(x, z, 0, 1.1, y, y + 2.4, 0, PI * 2, TANK);
}
/** Machines that tend the beds under the dome. Their carriage stops people, the thin arm above it does not. */
export const ARMS: [a: number, turn: number][] = [[BEDS[0], 0.5], [BEDS[1], -0.6]];
for (const [a] of ARMS) {
  const [x, , z] = at(a, 11);
  p.arc(x, z, 0, 0.75, 2.5, 3.6, 0, PI * 2, MACHINE);
}
/** Carriers that wait between two rounds, along the ring. */
export const ROVERS: [a: number, r: number, y: number][] = [[2.11, 38.7, 0], [1.9, 50.5, Y.low], [1.24, 58, Y.high]];
for (const [a, r, y] of ROVERS) ring(r - 0.64, r + 0.64, y, y + 1.15, a - 1.1 / r, a + 1.1 / r, MACHINE);
/** Trees: only the trunk stops anyone, and the leaves begin above a mech's head. */
export const TREES: [a: number, r: number, y: number, tall: number][] = [[1.76, 30.2, 0, 7], [0.84, 47, Y.low, 5.6], [2.76, 48, Y.low, 6], [0.9, 62.4, Y.high, 6.4], [2.04, 62, Y.high, 5.8], [2.64, 63, Y.high, 6.6]];
for (const [a, r, y, tall] of TREES) {
  const [x, , z] = at(a, r);
  p.arc(x, z, 0, 0.32, y, y + tall, 0, PI * 2, BARK);
}

/** A spot in the middle of every room in the terraces, this far in from the wall in front. */
const rooms = (deep: number, stairs: boolean) =>
  GALLERIES.flatMap((g) => {
    const edges = [g.a0, ...g.walls, g.a1];
    return g.walls.concat(0).flatMap((_, i) => {
      const [from, to] = [edges[i], edges[i + 1]];
      return !stairs && g.stair && g.stair > from && g.stair < to ? [] : [at((from + to) / 2, g.r + deep, g.y)];
    });
  });
const inside = HOMES.filter((h) => h.open).map((h) => at(h.a, h.r, h.y));

const spawnHalf: Start[] = [...rooms(5.6, false), ...inside].map(([x, y, z]) => [x, z, y]);

const pads: Pad[] = [
  // Street to the upper terrace, and to the lower one
  { at: at(1.04, 32.4), to: at(0.98, 55.4, Y.high), apex: 16 },
  { at: at(2.78, 31), to: at(2.75, 42.4, Y.low), apex: 9 },
  // Lower terrace onto the island
  { at: at(1.98, 42.4, Y.low), to: at(1.86, 17.6, Y.island), apex: 12 },
  // Upper terrace onto the channel, and from the end of that onto the glass roof
  { at: at(0.12, 55.2, Y.high), to: [47, Y.water, 0], apex: 21 },
  { at: [31, Y.water, 0], to: [14.8, 8, 0], apex: 19 },
];

/** From this one on, the boxes belong to the half that is turned round. */
export const TURNED = whole.boxes.length + p.boxes.length;

export const millring: MapDef = {
  id: 'millring',
  name: 'Millring',
  half,
  ceiling: 48,
  boxes: [...whole.boxes, ...p.boxes, ...turned(p.boxes)],
  pads: bothPads(pads),
  spawns: spawnHalf.flatMap(([x, z, y]): Start[] => [[x, z, y], [-x, -z, y]]),
  places: both([
    ...rooms(2.6, true),
    ...inside,
    at(0.3, 31), at(1.25, 36), at(1.44, 31.4), at(2.29, 36), at(2.8, 36),
    at(0.2, 23), at(1.2, 23), at(2.5, 23),
    at(0.55, 42.4, Y.low), at(1.45, 43, Y.low), at(2.2, 42.4, Y.low), at(2.75, 42.4, Y.low), at(1.6, 51.8, Y.low),
    at(1.0, 55.4, Y.high), at(2.4, 55.2, Y.high),
    at(1.1, 17.2, Y.island), at(0.25, 12, Y.island), at(2.75, 13, Y.island),
  ]),
  // None on the glass roof: whoever waits there sees nothing of the fight under it
  perches: both([at(TOWERS[1][0], TOWERS[1][1], Y.high + TOWERS[1][2] + 0.5), [28.5, Y.water, 0], [34, Y.water, 0], at(0.77, 33, CANOPY.y), at(2.29, 33, CANOPY.y)]),
  core: { x: 0, z: 0, half: 4.2, floor: Y.island, top: Y.island + 3.4, spots: [[0, 2, 0], [3, 2, -3], [-3, 2, 3], [3, 2, 1], [-3, 2, -1]] },
  drones: both([at(0.6, 24, 6), at(1.4, 35, 9), at(2.4, 48, 14), at(2.2, 12, 18)]),
  look: {
    sky: 0x2f6fb4, floor: 0xc7a878, grid: [0xc2a985, 0x86a045], core: 0xffb347,
    light: { sun: 0xffc27e, sunPower: 5.6, sunAt: [-52, 34, 24], up: 0xc6d8f0, down: 0xb08a62, around: 1.25, fill: 0xb0c0e8, fillPower: 0.55, shine: 0.55, exposure: 0.95 },
  },
  built: millringBuilt,
};
