/**
 * The test building: a square block round a courtyard, on three levels: ground floor, upper floor and a roof with a
 * glasshouse on it. Guards have halls in rings, stairs and doors. Spies also have crawl ways between the floors, pipes,
 * gutters, gaps in walls, beams, and lockers that open to both sides of a wall. Plain grey, tinted by room. Pure.
 */
import type { MapDef, Spot } from '../maps/kit.ts';
import { carve, fill, hollow, type Op, type Quad, type Span } from './carve.ts';

export interface Room {
  name: string;
  at: Span;
  tint: number;
}
/** Something to climb. `at` is where the climber's feet start, `pipe` which side the pipe is on, `stops` where one can get off. */
export interface Pipe {
  at: Spot;
  pipe: [number, number];
  top: number;
  stops: Spot[];
}
/** Goes through a wall and opens to both sides. */
export interface Locker {
  at: Spot;
  sides: [Spot, Spot];
}
export interface Beam {
  /** ends of its underside, along x or z */
  from: Spot;
  to: Spot;
  /** height of its upper side, to stand on where there is room */
  top: number;
}
/** A line from the roof to the grounds. Both ends are where the feet are. */
export interface Zip {
  from: Spot;
  to: Spot;
}
export interface Lamp {
  at: Spot;
  power: number;
  reach: number;
}
export interface Vault {
  at: Spot;
  room: string;
}
export interface Exit {
  at: Spot;
  name: string;
}
export interface HeistMap extends MapDef {
  rooms: Room[];
  pipes: Pipe[];
  lockers: Locker[];
  beams: Beam[];
  zips: Zip[];
  lamps: Lamp[];
  vaults: Vault[];
  exits: Exit[];
  /** where spies start in pairs, and where guards start and come back */
  starts: [Spot, Spot][];
  posts: Spot[];
  /** every opening made for spies */
  gaps: Span[];
  /** places round which walls are smooth: nobody climbs those */
  smooth: Span[];
  /** what there is to see of the building */
  quads: Quad[];
}

/** Floors: ground, upper and roof; how high rooms are; and the crawl ways in between. */
export const FLOORS = [0, 5, 10];
const CLEAR = 3.6;
const CRAWL = [3.85, 4.8];
/** Half the width of a crawl way and of every hole made for spies. */
const W = 0.55;

export const WALL = 0x8d939c;
const FLOOR = 0x7c828b;
const GRASS = 0x59645c;
const EDGE = 0x6a7078;
const METAL = 0x9a8f7a;
const CRATE = 0x867a68;
const PIPE = 0xc08a4a;
const TIMBER = 0xa8794a;
const SOLAR = 0x2f5f8f;
const GREEN = 0x5f8a4a;
const DUCT = 0x5f6b78;
const MACHINE = 0x7f8a94;
const CONTAINER = 0x9a5f45;

const rooms: Room[] = [
  // ground floor
  { name: 'Cold store', at: [-16.5, -1, 0, CLEAR, -16.5, -9], tint: 0x7fa6b8 },
  { name: 'Workshop', at: [-0.5, 16.5, 0, CLEAR, -16.5, -9], tint: 0xb59a78 },
  { name: 'East stairs', at: [9, 16.5, 0, CLEAR, -8.5, -0.5], tint: 0x9d9d9d },
  { name: 'Pump room', at: [9, 16.5, 0, CLEAR, 0, 8.5], tint: 0x8aa08a },
  { name: 'Canteen', at: [6.3, 16.5, 0, CLEAR, 9, 16.5], tint: 0xb8a07f },
  { name: 'Lobby', at: [-6, 6, 0, 8.6, 9, 16.5], tint: 0xa9a294 },
  { name: 'Changing room', at: [-16.5, -6.3, 0, CLEAR, 9, 16.5], tint: 0x9a8aa8 },
  { name: 'West stairs', at: [-16.5, -9, 0, CLEAR, 0.5, 8.5], tint: 0x9d9d9d },
  { name: 'Garage', at: [-16.5, -9, 0, CLEAR, -8.5, 0], tint: 0x8f8f86 },
  { name: 'Courtyard', at: [-5, 5, 0, 14, -5, 5], tint: 0x6f7f70 },
  { name: 'Ground hall', at: [-8.5, 8.5, 0, CLEAR, -8.5, 8.5], tint: 0x9aa0a8 },
  // upper floor
  { name: 'Lab', at: [-16.5, -1, 5, 5 + CLEAR, -16.5, -9], tint: 0x86b0a4 },
  { name: 'Drying room', at: [-0.5, 16.5, 5, 5 + CLEAR, -16.5, -9], tint: 0xb39a86 },
  { name: 'East stairs', at: [9, 16.5, 5, 5 + CLEAR, -8.5, -0.5], tint: 0x9d9d9d },
  { name: 'Guard post', at: [9, 16.5, 5, 5 + CLEAR, 0, 8.5], tint: 0xa88f86 },
  { name: 'Archive', at: [6.3, 16.5, 5, 5 + CLEAR, 9, 16.5], tint: 0xc0a86a },
  { name: 'Office', at: [-16.5, -6.3, 5, 5 + CLEAR, 9, 16.5], tint: 0x8d93ad },
  { name: 'West stairs', at: [-16.5, -9, 5, 5 + CLEAR, 0.5, 8.5], tint: 0x9d9d9d },
  { name: 'Records', at: [-16.5, -9, 5, 5 + CLEAR, -8.5, 0], tint: 0xa3937c },
  { name: 'Gallery', at: [-8.5, 8.5, 5, 5 + CLEAR, -8.5, 8.5], tint: 0x9aa0a8 },
  // roof
  { name: 'Glasshouse', at: [-8.6, 8.6, 10, 13.6, -16.1, -8.4], tint: 0x9ec48e },
];

const ops: Op[] = [
  fill(GRASS, -26, 26, -1, 0, -26, 26),
  hollow(-26, 26, 0, 16, -26, 26),
  // The wall round the grounds
  fill(EDGE, -26, -25, 0, 5, -26, 26), fill(EDGE, 25, 26, 0, 5, -26, 26), fill(EDGE, -26, 26, 0, 5, -26, -25), fill(EDGE, -26, 26, 0, 5, 25, 26),
  fill(WALL, -17, 17, 0, 10, -17, 17),
  // Paint on the floors, so that storeys look apart
  fill(FLOOR, -17, 17, 4.8, 5, -17, 17), fill(FLOOR, -17, 17, 9.8, 10, -17, 17), fill(FLOOR, -17, 17, -1, 0, -17, 17),
  fill(DUCT, -13, 13, 3.8, 4.85, -13, 13), fill(DUCT, -13, 13, 8.8, 9.85, -13, 13),
];
const cut = (...at: Span) => void ops.push(hollow(...at));
const put = (color: number, ...at: Span) => void ops.push(fill(color, ...at));

// The halls are rings: cut them whole, put back what is inside, then open the courtyard
for (const y of [0, 5]) {
  cut(-8.5, 8.5, y, y + CLEAR, -8.5, 8.5);
  put(WALL, -5.5, 5.5, y, y + CLEAR, -5.5, 5.5);
}
cut(-5, 5, 0, 16, -5, 5);
for (const r of rooms) if (!/hall$|Gallery|Courtyard|Glasshouse/.test(r.name)) cut(...r.at);

/** A door for everybody, through a wall that runs along x or along z. */
const door = (y: number, x: number, z: number, along: 'x' | 'z', wide = 2) =>
  along === 'x' ? cut(x - wide / 2, x + wide / 2, y, y + 2.9, z - 0.25, z + 0.25) : cut(x - 0.25, x + 0.25, y, y + 2.9, z - wide / 2, z + wide / 2);
/** An opening for spies, which gets a frame on their screens. */
const gaps: Span[] = [];
const hole = (...at: Span) => (cut(...at), void gaps.push(at));
const gap = (y: number, x: number, z: number, along: 'x' | 'z') =>
  along === 'x' ? hole(x - W, x + W, y, y + 0.95, z - 0.25, z + 0.25) : hole(x - 0.25, x + 0.25, y, y + 0.95, z - W, z + W);

// Doors of the ground floor
door(0, -6, -8.75, 'x'); door(0, 4, -8.75, 'x'); door(0, -13, -8.75, 'x'); door(0, 14, -8.75, 'x');
door(0, 8.75, -1.5, 'z'); door(0, 14, -0.25, 'x'); door(0, 8.75, 6, 'z'); door(0, 14, 8.75, 'x');
door(0, 7.3, 8.75, 'x', 2.2); door(0, 6.25, 14, 'z'); door(0, 0, 8.75, 'x', 3.4); door(0, -6.25, 14, 'z'); door(0, -14, 8.75, 'x');
door(0, -8.75, 1.5, 'z'); door(0, -8.75, -4, 'z'); door(0, -15, 0.25, 'x');
door(0, 0, -5.25, 'x'); door(0, 0, 5.25, 'x');
cut(-1.6, 1.6, 0, 2.9, 16.5, 17); cut(-17, -16.5, 0, 2.9, -5.6, -2.4);
// Doors of the upper floor
door(5, -6, -8.75, 'x'); door(5, 4, -8.75, 'x'); door(5, -13, -8.75, 'x'); door(5, 14, -8.75, 'x'); door(5, -0.75, -11, 'z');
door(5, 8.75, -7, 'z'); door(5, 8.75, 5, 'z'); door(5, 14, 8.75, 'x'); door(5, 14, -0.25, 'x');
door(5, 7.3, 8.75, 'x', 2.2); door(5, -7.3, 8.75, 'x', 2.2); door(5, -14, 8.75, 'x'); door(5, -8.75, 7, 'z'); door(5, -8.75, -4, 'z');
// Open sides of the gallery: over the courtyard, and over the lobby
for (const s of [1, -1]) {
  cut(-4, 4, 6, 8.4, s > 0 ? 5 : -5.5, s > 0 ? 5.5 : -5);
  cut(s > 0 ? 5 : -5.5, s > 0 ? 5.5 : -5, 6, 8.4, -4, 4);
}
cut(-5, 5, 6, 8.4, 8.5, 9);

// Stairs, in pairs that mirror each other. The first flight goes to the upper floor, the second to the roof
for (const s of [1, -1]) {
  const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Span => (s > 0 ? [x0, x1, y0, y1, z0, z1] : [-x1, -x0, y0, y1, -z1, -z0]);
  for (const [y, x0, x1] of [[0, 9, 11.8], [5, 13.7, 16.5]]) {
    cut(...span(x0, x1, y + CLEAR, y + 5, -6.2, -0.5));
    for (let i = 0; i < 9; i++) put(FLOOR, ...span(x0, x1, y, y + (i + 1) * 0.5, -2.6 - i * 0.45, -2.15 - i * 0.45));
  }
  // A low wall round the hole in the roof, open where the stairs arrive
  put(WALL, ...span(13.4, 13.7, 10, 10.9, -6.2, -0.5));
  put(WALL, ...span(13.4, 16.7, 10, 10.9, -0.5, -0.2));
}

// Roof: parapet, gutters, glasshouse
for (const s of [1, -1]) {
  const [a, b] = s > 0 ? [16.7, 17] : [-17, -16.7];
  put(WALL, a, b, 10, 10.9, -17, 17); put(WALL, -17, 17, 10, 10.9, a, b);
  const [c, d] = s > 0 ? [17, 18.4] : [-18.4, -17];
  put(METAL, c, d, 8.8, 9.1, -18.4, 18.4); put(METAL, -18.4, 18.4, 8.8, 9.1, c, d);
}
put(WALL, -9, 9, 10, 14, -16.5, -8);
cut(-8.6, 8.6, 10, 13.6, -16.1, -8.4);
cut(3, 5, 10, 12.9, -8.4, -8); cut(8.6, 9, 10, 12.9, -13, -11); hole(-9, -8.6, 10, 10.95, -12 - W, -12 + W);
// Long windows
cut(-7, 1, 11.2, 12.8, -8.4, -8); cut(-7, 7, 11.2, 12.8, -16.5, -16.1);
// Ledges under the windows of the upper floor
put(METAL, -10, -2, 4.6, 5, -18.4, -17); hole(-6.6, -5.4, 5.5, 6.7, -17, -16.5);
put(METAL, 6, 15, 4.6, 5, 17, 18.4); hole(12.4, 13.6, 5.5, 6.7, 16.5, 17);

// Gaps for spies
gap(0, -0.75, -14, 'z'); gap(0, 5.25, 2, 'z'); gap(0, -5.25, -2, 'z'); gap(0, 8, -16.75, 'x'); gap(0, 13, 16.75, 'x'); gap(0, 16.75, 3, 'z'); gap(0, -16.75, 5, 'z');
gap(0, -10, 16.75, 'x'); gap(5, -0.75, -15, 'z'); gap(5, -11, 0.25, 'x');

// ---- crawl ways between the floors
const crawl = (level: number, x0: number, x1: number, z0: number, z1: number) => cut(x0 - W, x1 + W, FLOORS[level] + CRAWL[0], FLOORS[level] + CRAWL[1], z0 - W, z1 + W);
crawl(0, -12, 12, -12, -12); crawl(0, -7, -7, -12, 12); crawl(0, 7, 7, -12, 12); crawl(0, -12, -6, 12, 12); crawl(0, 6, 12, 12, 12);
crawl(1, -12, 7, -12, -12); crawl(1, 7, 7, -12, 12); crawl(1, 7, 12, 12, 12);
/** A hole in the ceiling of a floor, to drop through. Beside the crawl way, whose middle is `dx`, `dz` further on. */
const drops: [...Spot, number, number][] = [[-6, 0, 0, -1, 0], [6, 0, 1, 1, 0], [3, 0, -13, 0, 1], [6, 5, -2, 1, 0], [3, 5, -13, 0, 1], [9, 5, 13, 0, -1]];
for (const [x, y, z, dx, dz] of drops) {
  cut(x - W, x + W, y + CLEAR, y + CRAWL[1], z - W, z + W);
  gaps.push([x - W, x + W, y + CLEAR, y + CRAWL[0], z - W, z + W]);
  cut(Math.min(x, x + dx) - W, Math.max(x, x + dx) + W, y + CRAWL[0], y + CRAWL[1], Math.min(z, z + dz) - W, Math.max(z, z + dz) + W);
}
// Up into the glasshouse
hole(-W, W, 9.8, 10, -12 - W, -12 + W);

const pipes: Pipe[] = [
  // inside, through the floors
  { at: [-12, 0, -12], pipe: [0, 1], top: 8.85, stops: [[-11, 3.85, -12], [-12, 5, -11], [-11, 8.85, -12]] },
  { at: [12, 0, 12], pipe: [0, 1], top: 10, stops: [[11, 3.85, 12], [12, 5, 11], [11, 8.85, 12], [12, 10, 11]] },
  { at: [-12, 0, 12], pipe: [0, 1], top: 10, stops: [[-11, 3.85, 12], [-12, 5, 11], [-12, 10, 11]] },
  // on the outside
  { at: [-4, 0, -18], pipe: [0, 1], top: 9.1, stops: [[-5, 5, -18], [-5, 9.1, -18]] },
  { at: [10, 0, 18], pipe: [0, -1], top: 9.1, stops: [[11, 5, 18], [11, 9.1, 18]] },
  { at: [18, 0, -6], pipe: [-1, 0], top: 9.1, stops: [[18, 9.1, -5]] },
  { at: [-18, 0, 7], pipe: [1, 0], top: 9.1, stops: [[-18, 9.1, 6]] },
  // in the courtyard, to the gallery and the roof
  { at: [-4, 0, 3], pipe: [-1, 0], top: 10, stops: [[-6, 5, 3], [-6, 10, 3]] },
  { at: [4, 0, -3], pipe: [1, 0], top: 10, stops: [[6, 5, -3], [6, 10, -3]] },
  // lamp posts in the grounds
  { at: [21, 0, 8.2], pipe: [-1, 0], top: 4, stops: [] },
  { at: [-21, 0, -6.6], pipe: [1, 0], top: 4, stops: [] },
];
for (const { at: [x, y, z], pipe: [px, pz], top } of pipes) {
  // Room for the climber through every floor and ledge
  if (Math.abs(x) > 5 || Math.abs(z) > 5) {
    for (const f of [0, 5]) if (top > f + CLEAR) cut(x - W, x + W, f + CLEAR, Math.min(top, f + 5), z - W, z + W);
    if (Math.abs(x) > 17 || Math.abs(z) > 17) cut(x - W, x + W, 0, top, z - W, z + W);
  }
  const [cx, cz] = [x + px * 0.46, z + pz * 0.46];
  put(PIPE, cx - 0.07, cx + 0.07, y, top, cz - 0.07, cz + 0.07);
}

// Beams: two to walk on, the rest to hang from
const beams: Beam[] = [];
const beam = (x0: number, x1: number, z0: number, z1: number, y: number, top: number, wide = 0.25) => {
  beams.push({ from: [x0, y, z0], to: [x1, y, z1], top });
  put(TIMBER, x0 === x1 ? x0 - wide : x0, x0 === x1 ? x0 + wide : x1, y, top, z0 === z1 ? z0 - wide : z0, z0 === z1 ? z0 + wide : z1);
};
/** Thin, for swinging from. */
const bar = (x0: number, x1: number, z0: number, z1: number, y: number) => beam(x0, x1, z0, z1, y, y + 0.16, 0.08);
beam(-6, 6, 12, 12, 3.5, 3.85); beam(0, 0, -5, 5, 5.6, 6);
beam(-0.5, 16.5, -11, -11, 3, 3.3, 0.2); beam(-5, -5, -16.5, -9, 3, 3.3, 0.2); beam(-8.5, 8.5, -7, -7, 3, 3.3, 0.2);
beam(6.5, 16.5, 14, 14, 8, 8.3, 0.2); beam(-8.5, 8.5, 7, 7, 8, 8.3, 0.2);
// Up through the courtyard without a pipe: bar, beam, bar, and over it at the height of the roof
bar(2.4, 2.4, -5, 5, 3.1); bar(-5, 5, 2.2, 2.2, 8.5); beam(-5, 5, -2, -2, 9.65, 10);
// Across the lobby above everybody's heads: a tightrope between office and archive, and a bar to swing to it from the gallery
beam(-6, 6, 15.4, 15.4, 5, 5.3, 0.2); bar(-6, 6, 11.2, 11.2, 7.3);
hole(-6.35, -5.95, 5.3, 6.25, 15.4 - W, 15.4 + W); hole(5.95, 6.35, 5.3, 6.25, 15.4 - W, 15.4 + W);

// Outside, steps for those who jump: planter, sun roof, balcony with a window, awning, gutter. The same on both sides
for (const s of [1, -1]) {
  const at = (color: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => put(color, s > 0 ? x0 : -x1, s > 0 ? x1 : -x0, y0, y1, s > 0 ? z0 : -z1, s > 0 ? z1 : -z0);
  at(GREEN, 20, 21.6, 0, 1.6, -10.4, -8.8);
  at(SOLAR, 19.2, 21, 3, 3.25, -14, -11.4); at(TIMBER, 20.6, 20.8, 0, 3, -13.8, -13.6); at(TIMBER, 20.6, 20.8, 0, 3, -11.8, -11.6);
  at(TIMBER, 17, 18.4, 4.6, 5, -15, -10);
  hole(...((s > 0 ? [16.5, 17, 5.5, 6.7, -13.1, -11.9] : [-17, -16.5, 5.5, 6.7, 11.9, 13.1]) as Span));
  cut(...((s > 0 ? [17, 18.4, 8.8, 9.1, -17.6, -15.8] : [-18.4, -17, 8.8, 9.1, 15.8, 17.6]) as Span));
  at(SOLAR, 17, 18.2, 7, 7.2, -17.6, -15.8);
  // The mast of a line
  at(TIMBER, 19, 19.14, 0, 13.4, -15.5, -15.36);
}
const zips: Zip[] = [{ from: [19, 11, -15], to: [21.8, 0, 3.4] }, { from: [-19, 11, 15], to: [-21.8, 0, -1.6] }];

const lockers: Locker[] = [
  { at: [-3, 0, -8.75], sides: [[-3, 0, -10], [-3, 0, -7]] },
  { at: [-6.25, 0, 10], sides: [[-8, 0, 10], [-5, 0, 10]] },
  { at: [8.75, 0, 3], sides: [[10, 0, 3], [7, 0, 3]] },
  { at: [-3, 5, -8.75], sides: [[-3, 5, -10], [-3, 5, -7]] },
  { at: [11, 5, 8.75], sides: [[11, 5, 10], [11, 5, 7]] },
  { at: [-8.75, 5, -6], sides: [[-10, 5, -6], [-7, 5, -6]] },
];
for (const { at: [x, y, z] } of lockers) put(0x6d7f8f, x - 0.5, x + 0.5, y, y + 2.1, z - 0.5, z + 0.5);

const vaults: Vault[] = [
  { at: [-9, 0, -14], room: 'Cold store' },
  { at: [12, 5, 15], room: 'Archive' },
  { at: [-4, 10, -14], room: 'Glasshouse' },
];
for (const { at: [x, y, z] } of vaults) put(0xd6c27a, x - 0.6, x + 0.6, y, y + 1.5, z - 0.6, z + 0.6);

// Cover: high enough to crouch behind, low enough for a guard to look over
const crate = (y: number, x0: number, x1: number, z0: number, z1: number, h = 1.2, color = CRATE) => put(color, x0, x1, y, y + h, z0, z1);
crate(0, -13.4, -10.6, -16.5, -15.6, 1.4); crate(0, -6.4, -6, -16.5, -13.6, 2.1); crate(0, -11, -7.6, -11, -10.4);
crate(0, 2, 5, -13.4, -12.6); crate(0, 8.4, 9.4, -15.4, -12.6); crate(0, 11, 13, -12.4, -11.6, 0.9);
crate(0, 12.6, 15.4, 3.4, 4.6, 1.4); crate(0, 14.5, 16.5, 7.4, 8.5);
crate(0, 9, 11, 13.6, 14.4, 0.9); crate(0, 13.4, 15.4, 13.6, 14.4, 0.9);
crate(0, -3.8, -2.6, 13.4, 15, 1.1); crate(0, 2.6, 3.8, 13.4, 15, 1.1);
crate(0, -15.6, -13.4, 11.4, 12.2, 1.5); crate(0, -10.4, -8.6, 13.2, 14, 1.5);
crate(0, -12.6, -10.4, -5.6, -2.6, 1.3); crate(0, -16.5, -15.5, -8.5, -6.6);
crate(0, -2, 2, -1.4, 1.4, 0.7); crate(0, -4, -2.2, -5, -3.9); crate(0, 2.8, 4.2, 3.9, 5);
crate(5, -14.4, -10.6, -14.5, -13.6, 1); crate(5, -9, -7.6, -12.6, -11, 1);
crate(5, 1.4, 2.2, -16.5, -12.7, 1.7); crate(5, 5.8, 6.6, -14.4, -10.4, 1.7); crate(5, 10, 10.8, -16.5, -12.4, 1.7);
crate(5, 9, 9.6, 9, 10.4, 2); crate(5, 14.6, 16.5, 11.4, 12.2, 1.3); crate(5, 7.4, 8.6, 14.4, 16.5, 1.3);
crate(5, -10.4, -8.6, 13.4, 14.6, 1); crate(5, -15.4, -13.6, 11.4, 14, 1);
crate(5, -12.6, -11.4, -6.6, -2, 1.7);
crate(10, -7.2, -6.6, -14.6, -10.2, 1.2); crate(10, -1.4, 1.8, -15.4, -14.6, 1.2); crate(10, 4.6, 7.4, -14.6, -13.8, 1.2);
crate(10, -13, -11.2, -8, -6, 1.4); crate(10, -1, 1.6, 10.4, 12, 1.4); crate(10, 7, 9, -4.6, -3, 1.2, GREEN); crate(10, -15.4, -14, 13, 15, 1.2, GREEN);
// Rows of solar panels, just right to run over
crate(10, 9.4, 13.4, 6.4, 7.4, 1, SOLAR); crate(10, 9.4, 13.4, 9.4, 10.4, 1, SOLAR); crate(10, -13.4, -9.4, 3.4, 4.4, 1, SOLAR); crate(10, -13.4, -9.4, 0.4, 1.4, 1, SOLAR); crate(10, -13.4, -9.4, -2.6, -1.6, 1, SOLAR);
// Things to climb: machines, and outside a container and a fence of boards on both sides
crate(0, 10.4, 11.6, 6.6, 8.1, 2.4, MACHINE); crate(0, -12, -10.8, -2, -0.6, 2.4, MACHINE); crate(5, 14.9, 16.5, 2.4, 3.6, 2.3, MACHINE);
for (const s of [1, -1]) {
  const at = (color: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => put(color, s > 0 ? x0 : -x1, s > 0 ? x1 : -x0, y0, y1, s > 0 ? z0 : -z1, s > 0 ? z1 : -z0);
  at(CONTAINER, 13.5, 17, 0, 2.6, 20.6, 22.6);
  at(TIMBER, 18.6, 22, 0, 2.2, -2.06, -1.94);
}
// Hedges and boxes in the grounds
crate(0, -13, -7, -22.6, -21.6, 1.2, GREEN); crate(0, 3, 8, -21.6, -20.6, 1.2, GREEN); crate(0, -22.6, -21.6, 3, 10, 1.2, GREEN); crate(0, 20.6, 21.6, -13, -6, 1.2, GREEN); crate(0, 20.8, 21.8, 10.4, 15, 1.2, GREEN); crate(0, 5, 9, 21, 22, 1.2, GREEN); crate(0, -13, -8, 20.6, 21.6, 1.2, GREEN); crate(0, -22, -20.6, -12, -9, 1.2, GREEN);

/** Inside the rooms with a vault, all round the glasshouse, and the wall round the grounds. */
const smooth: Span[] = [
  ...rooms.filter((r) => /Cold store|Archive|Glasshouse/.test(r.name)).map((r) => r.at),
  [-9.9, 9.9, 10, 14.5, -17, -7.1],
];
const { boxes, quads } = carve(ops);
/**
 * Whether the wall in front of somebody at x, y, z, which faces nx, nz, is too smooth to climb. Those walls look different,
 * see build.ts.
 */
export function smoothAt(x: number, y: number, z: number, nx: number, nz: number) {
  if (Math.abs(x - nx) > 25 || Math.abs(z - nz) > 25) return true;
  return smooth.some(([x0, x1, y0, y1, z0, z1]) => x > x0 && x < x1 && y > y0 && y < y1 && z > z0 && z < z1);
}

export const heist: HeistMap = {
  id: 'heist',
  name: 'Seed bank',
  half: 25,
  ceiling: 16,
  boxes: boxes.filter((b) => b.max[1] > 0).map((b) => ({ ...b, color: WALL, glow: 0x35b8ff })),
  spawns: [[-21, -21], [21, -21], [21, 21], [-21, 21], [0, -22], [0, 22], [-23, 0], [23, 0]],
  pads: [],
  places: [[0, 0, 7]],
  perches: [],
  core: { x: 0, z: 0, half: 0.01, floor: -30, top: -29, spots: [[0, 0, 2]] },
  drones: [],
  look: { sky: 0x070a14, floor: GRASS, grid: [0, 0], core: 0x9ec48e },
  rooms,
  pipes,
  lockers,
  beams,
  zips,
  vaults,
  gaps,
  smooth,
  quads,
  lamps: [
    { at: [-9, 3.4, -13], power: 1.1, reach: 7 }, { at: [0, 3.4, -7.8], power: 0.9, reach: 7 }, { at: [0, 3.4, 7], power: 1, reach: 7.5 }, { at: [7, 3.4, -5], power: 0.8, reach: 6 },
    { at: [0, 6.6, 14], power: 1.9, reach: 9.5 }, { at: [12, 3.4, 15], power: 0.8, reach: 6 }, { at: [12, 3.4, -14.5], power: 1, reach: 7 }, { at: [-14.6, 3.4, -4], power: 1, reach: 7 }, { at: [14.6, 3.4, -4], power: 0.7, reach: 6 },
    { at: [-6, 8.4, -14], power: 1, reach: 7 }, { at: [7, 8.4, 1], power: 0.9, reach: 7 }, { at: [0, 8.4, 7.9], power: 0.8, reach: 6.5 }, { at: [11, 8.4, 13], power: 1.1, reach: 7 }, { at: [13, 8.4, 4], power: 0.9, reach: 7 },
    { at: [-13, 8.4, -5.4], power: 0.9, reach: 6 }, { at: [15, 8.4, -7.6], power: 0.8, reach: 6 }, { at: [-15, 8.4, 7.6], power: 0.8, reach: 6 }, { at: [-7, 8.4, -7], power: 0.7, reach: 5.5 },
    { at: [-4, 13.4, -12.6], power: 1.1, reach: 7 }, { at: [9.4, 12.6, -10], power: 0.8, reach: 6 },
    { at: [0, 3.3, 17.3], power: 1.1, reach: 7.5 }, { at: [-17.3, 3.3, -4], power: 1, reach: 7 }, { at: [17.3, 3.6, 10], power: 0.8, reach: 6.5 }, { at: [8, 3.4, -17.3], power: 0.7, reach: 5.5 },
    { at: [20.54, 4.3, 8.2], power: 0.8, reach: 6.5 }, { at: [-20.54, 4.3, -6.6], power: 0.8, reach: 6.5 },
  ],
  exits: [
    { at: [0, 0, 23], name: 'South gate' },
    { at: [-23, 0, -4], name: 'West road' },
    { at: [12, 0, -23], name: 'North path' },
    { at: [23, 0, 6], name: 'East drain' },
  ],
  starts: [
    [[-22, 0, -20], [-20, 0, -22]],
    [[22, 0, -20], [20, 0, -22]],
    [[22, 0, 20], [20, 0, 22]],
    [[-22, 0, 20], [-20, 0, 22]],
  ],
  posts: [[13, 5, 2], [-7, 0, -4], [3, 0, 7], [-7, 5, 1], [4, 10, 8], [14, 0, -12]],
};

/** Which room this is, or what to call the place. */
export function roomAt(x: number, y: number, z: number): string {
  const r = rooms.find(({ at: [x0, x1, y0, y1, z0, z1] }) => x >= x0 - 0.3 && x <= x1 + 0.3 && y >= y0 - 0.3 && y < y1 + 0.2 && z >= z0 - 0.3 && z <= z1 + 0.3);
  if (r) return r.name;
  if (Math.max(Math.abs(x), Math.abs(z)) > 17) return y > 8 ? 'Gutter' : 'Grounds';
  return y > 9.9 ? 'Roof' : 'Crawl way';
}
export const floorOf = (y: number) => (y < 3.7 ? 0 : y < 8.7 ? 1 : 2);
