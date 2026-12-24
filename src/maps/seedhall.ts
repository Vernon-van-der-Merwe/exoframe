import { BLOOM, bench, cabin, cells, CROPS, DEEP, GREEN, lines, post, roofOver, rope, rover, SAGE, stall, tank, vaultLeaf, washing, wheel, window_ } from '../parts/town.ts';
import { type Build, V, type Kind, type P } from '../parts/build.ts';
import { ridges, rough, smooth } from '../parts/height.ts';
import { flight, rounds } from '../parts/motion.ts';
import { skin, type Skin } from '../parts/skin.ts';
import { both, bothPads, kit, turned, type MapDef, type Pad, type Spot, type Start } from './kit.ts';

/**
 * Two green slopes that face each other across a stream, for people on foot only. Between them stands a timber hall shaped like a
 * seed pod, with the core on a stone floor in it. Each slope is a cliff in two steps: tunnels and a vault inside the first, homes on
 * top of it, gardens on the second. One half is built, z above 0, then turned half a turn.
 */

const HALF = 44;
/** Heights of the two terraces, and of what is left open under the first. */
const [T1, T2, IN] = [5, 10, 4.4];
const FLOOR = 0.9;

// What boxes are made of. The numbers only tell them apart
const [ROCK, PATH, STONE, CAST, PLASTER, WOOD, DECK, HEDGE, SOLAR, DRAWER, METAL, EARTH, SOIL, TILE, NONE] = Array.from({ length: 15 }, (_, i) => 0x200 + i);
const rock = 0x8f8b84;
const SKINS: Record<number, Skin> = {
  [ROCK]: { rock },
  [PATH]: { rock, top: 'stone', topHex: 0xcfc5ae },
  [STONE]: { kind: 'stone', hex: 0xd8cfba },
  [CAST]: { kind: 'cast', hex: 0xd0c8b6 },
  [PLASTER]: { kind: 'plaster', hex: 0xf2e8d5 },
  [WOOD]: { kind: 'wood', hex: 0xb07d48 },
  [DECK]: { kind: 'deck', hex: 0xb08a60 },
  [HEDGE]: { hedge: DEEP },
  [SOLAR]: { kind: 'wood', hex: 0xc08c55, top: 'solar', topHex: 0x1d4684 },
  [DRAWER]: { kind: 'drawers', hex: 0xe2703a, top: 'wood', topHex: 0xa87a4c },
  [METAL]: { kind: 'metal', hex: 0x4b545c },
  [EARTH]: { kind: 'earth', hex: 0xdcb98c },
  [SOIL]: { kind: 'wood', hex: 0x9c6f43, top: 'soil', topHex: 0x5a3f2a },
  [TILE]: { kind: 'stone', hex: 0xd8cfba, top: 'tile', topHex: 0x2f8a86 },
  [NONE]: 'none',
};

const p = kit();
/** Drawn on both sides, besides the boxes themselves. */
const extra: ((b: Build) => void)[] = [];

// ---- The hall: ribs in the shape of a seed pod, and a shell of scales that shields the core from the upper terraces

const POD = { long: 17, wide: 9.4, tall: 12 };
const BAYS = 8, BAY = (POD.long * 2) / BAYS;
/** Where the shell starts and stops, as angles round the pod. Between it and the ridge it is open. */
const [LOW, HIGH] = [0.44, 1.28];
/** A point of the pod's outline: `t` along it from the middle (0) to the end (1), `a` round it from the foot to the ridge. */
const pod = (t: number, a: number, grow = 0): [z: number, y: number] => {
  const k = Math.sqrt(Math.max(0, 1 - t ** 2.2));
  return [Math.cos(a) * (POD.wide + grow) * (0.24 + 0.76 * k), Math.sin(a) ** 0.82 * (POD.tall + grow) * (0.42 + 0.58 * k)];
};
const middle = (bay: number) => -POD.long + BAY * (bay + 0.5);
/** Boxes along a curve, each round one piece of it. */
function curve(x: number, wide: number, t: number, from: number, to: number, n: number, thick: number, grow = 0) {
  for (let i = 0; i < n; i++) {
    const [z0, y0] = pod(t, from + ((to - from) * i) / n, grow), [z1, y1] = pod(t, from + ((to - from) * (i + 1)) / n, grow);
    const more = (span: number) => Math.max(0, thick - span) / 2;
    p.block(x - wide / 2, x + wide / 2, Math.min(z0, z1) - more(Math.abs(z0 - z1)), Math.max(z0, z1) + more(Math.abs(z0 - z1)), Math.min(y0, y1) - more(Math.abs(y0 - y1)), Math.max(y0, y1) + more(Math.abs(y0 - y1)), NONE);
  }
}
for (let i = 0; i < BAYS; i++) curve(middle(i), BAY - 0.5, Math.abs(middle(i)) / POD.long, LOW, HIGH, 14, 0.4);
for (let i = 0; i <= BAYS; i++) {
  const x = -POD.long + BAY * i, t = Math.abs(x) / POD.long, [z] = pod(t, 0);
  p.block(x - 0.7, x + 0.7, z - 0.75, z + 0.75, 0, 1, CAST);
  curve(x, 0.62, t, 0.1, LOW, 5, 0.7);
  curve(x, 0.6, t, LOW, Math.PI / 2, 10, 0.7);
}
// The ridge beam, one can run along it. Over the core it is left out for the light
for (let i = 0; i < BAYS; i++) if (Math.abs(middle(i)) > BAY) { const y = pod(Math.abs(middle(i)) / POD.long, Math.PI / 2)[1]; p.block(middle(i) - BAY / 2, middle(i) + BAY / 2, 0, 0.8, y - 0.3, y + 0.5, WOOD); }

function hall(b: Build) {
  const line = (x: number, t: number, from: number, to: number, n: number, grow = 0) => Array.from({ length: n + 1 }, (_, i) => { const [z, y] = pod(t, from + ((to - from) * i) / n, grow); return V(x, y, z); });
  for (let i = 0; i <= BAYS; i++) {
    const x = -POD.long + BAY * i, t = Math.abs(x) / POD.long;
    b.sweep('wood', i % 2 ? 0xc4915a : 0xb07d48, line(x, t, 0.06, Math.PI / 2, 18), 0.62, 0.72, { side: [1, 0, 0] });
    b.box('copper', 0xc07c48, x, 1, pod(t, 0)[0], 0.86, 0.2, 1);
  }
  for (let i = 0; i < BAYS; i++) {
    const t = Math.abs(middle(i)) / POD.long, x0 = middle(i) - BAY / 2 + 0.25, w = BAY - 0.5, long = (HIGH - LOW) * 10.5;
    const sheet = (kind: Kind, hex: number, from: number, to: number, grow: number, n: number, under = false) =>
      b.grid(kind, hex, 1, n, (u, v) => { const [z, y] = pod(t, from + (to - from) * v, grow); return V(x0 + w * (under ? 1 - u : u), y, z); }, (u, v) => [u * w, (v * long * (to - from)) / (HIGH - LOW)]);
    sheet('solar', 0x1d4684, LOW + 0.05, HIGH - 0.05, 0.2, 14);
    for (const [c, d] of [[LOW, LOW + 0.05], [HIGH - 0.05, HIGH]]) sheet('ceramic', 0xf0eadc, c, d, 0.22, 1);
    sheet('wood', 0xd0a06a, LOW, HIGH, -0.2, 14, true);
    // The edges of each scale
    for (const s of [-1, 1]) b.grid('wood', 0xc08c55, 14, 1, (u, v) => { const [z, y] = pod(t, LOW + (HIGH - LOW) * (s > 0 ? 1 - u : u), -0.2 + 0.4 * v); return V(middle(i) + (s * w) / 2, y, z); }, (u, v) => [u * long, v * 0.4]);
    for (const a of [LOW, HIGH]) b.grid('ceramic', 0xf0eadc, 1, 1, (u, v) => { const [z, y] = pod(t, a, 0.2 - 0.4 * v); return V(x0 + w * (a === LOW ? 1 - u : u), y, z); }, (u, v) => [u * w, v * 0.4]);
  }
  for (let i = 0; i < 4; i++) { const at = (x: number): P => { const [z, y] = pod(Math.abs(x) / POD.long, LOW, 0.5); return [x, y, z]; }; b.trail(at(-13 + i * 7), at(-9 + i * 7), [0, 0, 1], 1.3, GREEN, 0.8, BLOOM); }
}

// The stone floor over the stream, with the cabinet of seeds in its middle: one never sees all of the core at once
p.block(-6.4, 6.4, 0, 6.4, 0, FLOOR / 2, STONE);
p.block(-5.6, 5.6, 0, 5.6, FLOOR / 2, FLOOR, TILE);
p.block(-2, 2, 0, 1.2, FLOOR, 5.8, DRAWER);
p.block(-1.2, 1.2, 1.2, 2, FLOOR, 5.8, DRAWER);
p.block(-2.3, 2.3, 0, 2.3, 5.8, 6.2, WOOD);
for (const s of [-1, 1]) p.block(s * 4.4 - 0.7, s * 4.4 + 0.7, 3.7, 5.1, FLOOR, FLOOR + 1.15, SOIL);
extra.push((b) => { for (const s of [-1, 1]) b.rows(s * 4.4, FLOOR + 1.1, 4.4, 1.2, 1.2, CROPS, 0.4); });

// ---- The stream between two kerbs, and what stands beside it

for (const s of [-1, 1]) p.block(s < 0 ? -HALF : 6.4, s < 0 ? -6.4 : HALF, 2, 2.5, 0, 0.3, STONE);

// ---- The vault: straight up to the second terrace, with a gallery and stairs through it, and a glass roof on top

const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, top = false) => p.block(x0, x1, z0, z1, y0, y1, top ? PATH : ROCK);
solid(-13, -2.4, 19, 20.4, 0, IN); solid(2.4, 13, 19, 20.4, 0, IN);
for (const s of [-1, 1]) { const [a, c] = s < 0 ? [-13, -8] : [8, 13]; solid(a, c, 20.4, 24, 0, IN); solid(a, c, 27, HALF, 0, IN); }
solid(-8, 8, 31, HALF, 0, IN);
p.steps(-7, 29.75, '+x', 2.5, 0, T1, CAST);
solid(2, 8, 28.5, 31, 0, IN);
p.block(-13, 13, 19, 28.5, IN, T1, PATH); p.block(2, 13, 28.5, 31, IN, T1, PATH); p.block(-13, 13, 31, HALF, IN, T1, PATH); p.block(-13, -8, 28.5, 31, IN, T1, PATH);
// Drawers to hide behind
p.block(-5.4, -4.2, 22.4, 26, 0, 2.6, DRAWER);
p.block(3.6, 4.8, 23, 26.6, 0, 2.6, DRAWER);
// The gallery on the first terrace, with a balcony over the vault door
solid(-13, -3.2, 19, 22, T1, 9.4); solid(3.2, 13, 19, 22, T1, 9.4);
p.block(-3.2, 3.2, 19, 19.4, T1, T1 + 1, STONE);
solid(-13, -8, 26, HALF, T1, 9.4); solid(9.6, 13, 26, HALF, T1, 9.4); solid(-8, 9.6, 33.5, HALF, T1, 9.4);
p.steps(7, 32.25, '-x', 2.5, T1, T2, CAST);
solid(-8, -2, 31, 33.5, T1, 9.4);
p.block(-13, 13, 19, 31, 9.4, T2, PATH); p.block(-13, -2, 31, 33.5, 9.4, T2, PATH); p.block(4, 13, 31, 33.5, 9.4, T2, PATH); p.block(-13, 13, 33.5, HALF, 9.4, T2, ROCK);
// Low walls along the edges, open where people jump off
const low = (x0: number, x1: number, z0: number, z1: number, y: number, h = 1) => p.block(x0, x1, z0, z1, y, y + h, STONE);
low(-13, -6, 19, 19.5, T2); low(-2, 4, 19, 19.5, T2);
low(-2, 4.4, 30.6, 31, T2); low(-2, 4.4, 33.5, 33.9, T2);
// Beds under a glass roof
p.block(-9, 7, 21.6, 28, T2 + 3.4, T2 + 3.8, SOLAR);
for (const x of [-8.8, -3.6, 1.6, 6.8]) for (const z of [21.8, 27.8]) p.add(x, z, 0.4, 0.4, T2, 3.4, WOOD);
p.wall('x', 21.8, -9, 7, T2, T2 + 0.9, [[-6, 2.4, 0.9], [4, 2.4, 0.9]], CAST, 0, 0.4);
p.wall('x', 27.8, -9, 7, T2, T2 + 0.9, [[-1, 3, 0.9]], CAST, 0, 0.4);
p.block(-7.6, -2.6, 24, 25.8, T2, T2 + 0.5, SOIL); p.block(0.6, 5.6, 24, 25.8, T2, T2 + 0.5, SOIL);
p.block(-1.6, -0.4, 23.2, 26.4, T2, T2 + 2.2, DRAWER);
extra.push((b) => { for (const x of [-5.1, 3.1]) b.rows(x, T2 + 0.48, 24.9, 4.6, 1.5, CROPS, 0.55); });

// ---- The slope to the left of the vault: a tunnel and a cellar inside, homes on top

solid(-HALF, -36, 17, HALF, 0, IN); solid(-36, -13, 27, HALF, 0, IN);
solid(-33, -27, 17, 24, 0, IN); solid(-18, -13, 17, 24, 0, IN);
p.wall('x', 17.5, -27, -18, 0, IN, [[-20.6, 2.6, 2.8]], ROCK, 0, 1);
p.wall('x', 23.5, -27, -18, 0, IN, [[-24.8, 2.4, 2.8]], ROCK, 0, 1);
p.block(-23.4, -22.2, 19, 22, 0, 2.6, NONE);
p.block(-HALF, -13, 17, 31, IN, T1, PATH);
p.block(-HALF, -13, 31, HALF, IN, T2, ROCK);
// One long flight from the meadow to the top, with a landing between: the way down is for sliding
p.steps(-42.4, 8, '+z', 3.2, 0, T1, STONE);
p.steps(-42.4, 22, '+z', 3.2, T1, T2, STONE);
// A shorter one along the cliff, from behind the low house to the bridge
p.steps(-36, 15.8, '+x', 2.4, 0, T1, STONE);

// ---- The slope to the right of it

solid(34, HALF, 15, HALF, 0, IN); solid(13, 34, 27, HALF, 0, IN);
solid(26, 31, 15, 24, 0, IN); solid(13, 17, 15, 24, 0, IN);
p.wall('x', 15.5, 17, 26, 0, IN, [[19.4, 2.6, 2.8]], ROCK, 0, 1);
p.wall('x', 23.5, 17, 26, 0, IN, [[24, 2.4, 2.8]], ROCK, 0, 1);
p.block(21.4, 22.6, 17.6, 21, 0, 2.6, NONE);
p.block(13, HALF, 15, 30, IN, T1, PATH);
p.block(13, HALF, 30, HALF, IN, T2, ROCK);
p.steps(HALF, 13.7, '-x', 2.6, 0, T1, STONE);
p.block(31, 35, 12.4, 15, IN, T1, STONE);
p.steps(16, 28.7, '+x', 2.6, T1, T2, STONE);
p.block(25, 28, 27.4, 30, T1, T2, ROCK);

// ---- Homes

const WALLS = [0xf2e8d5, 0xe8d3ae, 0xf0e6d6, 0xe9e2d2], SHUT = [0x3f7f86, 0xc9543a, 0x5d8a4a, 0xd99a35], ROOFS = [0x9a5c3e, 0x7d6a58, 0xa8663f];
let count = 0;
/** The underside of the bent roof `roofOver` draws, at `q` from the eaves behind (-1) to those in front (1). */
const bend = (q: number, d: number, h: number) => h + 0.1 + d * 0.34 * (1 - Math.abs(q) ** 2.3) * (1 - 0.18 * q) - Math.max(0, Math.abs(q) - 0.8) * 0.6;
/** The same roof as something to stand on: low steps that follow it, and what is under it. */
function roofSteps(cx: number, cz: number, y: number, w: number, d: number, h: number, back: boolean, up: number) {
  const N = 18, Z = d / 2 + 1, slab = Array.from({ length: N }, (_, i) => {
    const at = (k: number) => bend((back ? 1 : -1) * ((k / N) * 2 - 1), d, h), a = at(i), c = at(i + 1);
    const top = Math.max((a + c) / 2 + up, a, c);
    return { z: cz - Z + (Z * 2 * i) / N, top: y + top, foot: y + Math.min(a, c, top - 0.3) };
  });
  for (const s of slab) p.block(cx - w / 2 - 0.75, cx + w / 2 + 0.75, s.z, s.z + (Z * 2) / N, s.foot, s.top, NONE);
  for (let i = 0; i < N; i += 2) {
    const z0 = Math.max(slab[i].z, cz - d / 2), z1 = Math.min(slab[i].z + (Z * 4) / N, cz + d / 2);
    if (z1 - z0 > 0.3) p.block(cx - w / 2, cx + w / 2, z0, z1, y + h, Math.max(slab[i].foot, slab[i + 1].foot) + 0.02, NONE);
  }
}
/** A house round x, z: a room to go into with a door in front, one at the back and windows, solid above. */
function home(cx: number, cz: number, y: number, o: { levels?: number; top?: 'solar' | 'meadow' | 'plain'; back?: boolean; w?: number } = {}) {
  const { levels = 1, top = 'plain', back = false, w = 8.4 } = o, d = 6.4, i = count++, h = levels * 2.9 + 0.6, t = 0.4;
  const [x0, x1, z0, z1] = [cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2];
  p.room(x0, x1, z0, z1, y, y + 3.2, { s: [[cx + 2, 1.8, 2.8], [cx - 2, 1.6, 1.5, 1]], n: [[cx - 2, 1.8, 2.8], [cx + 2, 1.6, 1.5, 1]], e: [[cz, 1.6, 1.5, 1]], w: [[cz, 1.6, 1.5, 1]] }, PLASTER, 0, t);
  p.block(x0, x1, z0, z1, y + 3.2, y + h, PLASTER);
  p.block(cx - 0.6, cx + 0.6, cz - 1.2, cz + 1.2, y, y + 2.4, DRAWER);
  roofSteps(cx, cz, y, w, d, h, back, top === 'meadow' ? 0.42 : 0.24);
  extra.push((b) => b.put(cx, y, cz, back ? Math.PI : 0, () => {
    roofOver(b, w, d, h, { roof: ROOFS[i % 3], top, wall: WALLS[i % 4] });
    // The walls go on up to the roof under the eaves
    for (const s of [-1, 1]) b.box('plaster', WALLS[i % 4], 0, h, s * (d / 2 - 0.1), w, bend(-s * (d / 2 / (d / 2 + 1)), d, h) - h + 0.05, 0.2, 0, 0, 'fb');
    for (const s of [-1, 1]) for (const q of [-1, 1]) b.box('wood', 0x9c6f43, s * (w / 2 - 0.1), 0, q * (d / 2 - 0.1), 0.26, h, 0.26, 0, 0, `${s > 0 ? 'r' : 'l'}${q > 0 ? 'f' : 'b'}`);
    for (const q of [-1, 1]) b.box('wood', 0x9c6f43, 0, 3, q * (d / 2 + 0.01), w, 0.22, 0.06, 0, 0, `${q > 0 ? 'f' : 'b'}tu`);
    for (const turn of [0, Math.PI]) b.put(0, 0, 0, turn, () => {
      if (levels > 1) for (let k = 0; k < 3; k++) window_(b, -w / 2 + (w / 3) * (k + 0.5), 4.15, d / 2 + 0.01, 1.05, 1.2, SHUT[i % 4], k % 2 ? 0xffcf8a : 0x9fb8bd, turn === 0);
      for (const s of [-1, 1]) b.box('wood', 0x8a6240, 2 + s * 0.98, 0, d / 2 + 0.02, 0.16, 2.9, 0.1, 0, 0, 'flr');
      b.box('wood', 0x8a6240, 2, 2.8, d / 2 + 0.02, 2.1, 0.16, 0.12, 0, 0, 'fut');
    });
    b.put(0, 0, 0, Math.PI, () => {
      b.tube('copper', 0xc07c48, [V(w / 2 - 0.4, h, d / 2 + 0.1), V(w / 2 - 0.4, 0.2, d / 2 + 0.1)], 0.07);
      b.tube('metal', 0x2d3238, [V(-w / 2 + 0.4, h, d / 2 + 0.07), V(-w / 2 + 0.4, 1.7, d / 2 + 0.07)], 0.05);
      b.small(() => { b.box('metal', 0x59626a, -w / 2 + 0.4, 1.2, d / 2 + 0.08, 0.34, 0.5, 0.16, 0, 0, 'lrtu'); b.box('screen', 0x8df0a8, -w / 2 + 0.4, 1.2, d / 2 + 0.08, 0.34, 0.5, 0.17, 0, 0, 'f'); });
    });
  }));
}
home(-34, 24, T1, { top: 'solar', back: true });
home(-20, 24, T1, { levels: 2, top: 'meadow', back: true });
home(22, 22, T1, { levels: 2, back: true });
home(38, 23, T1, { top: 'solar', back: true });
home(-32, 38, T2, { top: 'meadow', back: true });
home(35, 37, T2, { levels: 2, top: 'solar', back: true });
home(-31, 9, 0, { back: true });

// ---- Two bridges from terrace to terrace, on posts that stand in the way below

for (const [x, z1] of [[24, 15], [-24, 17]]) {
  p.block(x - 1.5, x + 1.5, 0, z1, T1 - 0.4, T1, DECK);
  for (const s of [-1, 1]) for (const z of [4.4, 10.4]) p.add(x + s * 1.2, z, 0.5, 0.5, 0, T1 - 0.4, WOOD);
  // Planters halfway, for cover
  p.block(x - 1.34, x - 0.44, 6.4, 8.4, T1, T1 + 1.1, SOIL);
  for (const s of [-1, 1]) p.block(x + s * 1.49 - 0.15, x + s * 1.49 + 0.15, 0, z1, T1, T1 + 0.3, WOOD);
  extra.push((b) => { b.rows(x - 0.89, T1 + 1.05, 7.4, 0.8, 1.8, CROPS, 0.4); for (const s of [-1, 1]) b.trail([x + s * 1.65, T1 + 0.2, 1], [x + s * 1.65, T1 + 0.2, z1 - 3], [s, 0, 0], 1.1, GREEN, 0.5, BLOOM); });
}

// ---- The meadow: walls to run along, hedges, the market, beds

p.block(-20, -9.6, 13.4, 14.2, 0, 4.6, EARTH);
p.block(12.4, 13.2, 4.6, 11, 0, 4.6, EARTH);
p.block(29, 38, 8.6, 9.4, 0, 4.6, EARTH);
p.block(-39, -37.8, 10.4, 15, 0, 2.2, HEDGE);
p.block(-20.4, -14.8, 8.6, 9.8, 0, 2.2, HEDGE);
p.block(40.2, 41.4, 4.4, 9, 0, 2.2, HEDGE);
const market = (x: number, z: number, hex: number) => {
  p.block(x - 1.55, x + 1.55, z + 0.04, z + 1.16, 0, 0.93, NONE);
  p.block(x - 1.36, x + 1.06, z + 0.26, z + 0.98, 0.93, 1.32, NONE);
  // The cloth over it, in strips
  for (let i = 0; i < 5; i++) { const v = (i + 0.5) / 5, y = 3.04 - v * 0.62 - Math.sin(v * Math.PI) * 0.16; p.block(x - 1.85, x + 1.85, z - 1.15 + 0.54 * i, z - 0.61 + 0.54 * i, y - 0.3, y, NONE); }
  extra.push((b) => stall(b, x, 0, z, 0, hex, 3));
};
market(18, 5.4, 0xe2703a); market(32, 4.4, 0x3f8f8a); market(18.6, 10.4, 0xe0a63c);
const load = (x: number, y: number, z: number, hex = 0xe2703a) => {
  p.add(x, z, 1.44, 2.06, y, 0.54, NONE); p.add(x, z, 1.24, 2.2, y + 0.3, 0.4, NONE); p.add(x, z, 0.9, 1.8, y + 0.7, 0.47, NONE);
  extra.push((b) => { rover(b, x, y, z, 0, hex); b.box('metal', 0x2f353b, x, y + 0.04, z, 1.06, 0.27, 1.9, 0, 0, 'fblr'); });
};
load(-10.4, 0, 16.4); load(28.4, 0, 12.8, 0x3f8f8a); load(-31.4, T1, 18.8, 0xe0a63c); load(30.4, T1, 19); load(-37, 0, 5.4);
// An arm that looks after the beds on the top terrace
for (const [w, d, h] of [[1.5, 1.1, 0.35], [1.15, 0.9, 0.85], [0.84, 0.84, 1.3]]) p.add(-24.4, 38.4, w, d, T2, h, NONE);
extra.push((b) => b.arm(-24.4, T2, 38.4, 0.75, 0xf2ede0, 0xe2703a, 0.8));
const crop = (x: number, z: number, w: number, d: number, y = 0) => { p.add(x, z, w, d, y, 0.4, SOIL); extra.push((b) => b.rows(x, y + 0.38, z, w - 0.4, d - 0.4, CROPS, 0.55)); };
crop(-41.4, 4.8, 3.6, 2.6); crop(20, 35, 8, 3, T2); crop(20, 40, 8, 3, T2); crop(-22, 41, 6, 3, T2);
p.block(-26, -20, 33.4, 34.6, T2, T2 + 2.2, HEDGE); p.block(27.4, 28.6, 33, 39, T2, T2 + 2.2, HEDGE);
/** Something round, as boxes across each other: half as wide and half as deep, as parts of its radius. */
const ROUND = [[0.98, 0.32], [0.88, 0.54], [0.72, 0.72], [0.54, 0.88], [0.32, 0.98]];
const round = (x: number, z: number, r: number, y: number, h: number) => { for (const [a, c] of ROUND) p.add(x, z, a * r * 2, c * r * 2, y, h, NONE); };
const water = (x: number, y: number, z: number) => { round(x, z, 1.35, y, 4.2); round(x, z, 1.1, y + 4.1, 0.3); round(x, z, 0.8, y + 4.1, 0.58); extra.push((b) => { tank(b, x, y, z, 1.35, 3, 1.2); b.lathe('metal', 0x4b545c, x, z, [[1.35, y], [1.35, y + 1.25]], 14); }); };
water(-15.4, T2, 40); water(41, T2, 33); water(11, T2, 37);
const power = (x: number, y: number, z: number, turn = 0) => { for (const [w, d, h] of [[3, 0.9, 0.3], [2.7, 0.7, 1.45]]) p.add(x, z, turn ? d : w, turn ? w : d, y, h, NONE); extra.push((b) => cells(b, x, y, z, turn ? Math.PI / 2 : 0)); };
power(-8, T2, 36); power(15.4, T1, 20, 1); power(-39, T1, 30); power(6.8, 0, 18);

const TREES: [number, number, number, number, number][] = [[-26.6, 0, 14.6, 7, 0], [26.6, 0, 6.6, 7.4, 1], [10, 0, 14.4, 7, 0], [-14.4, T1, 19, 6, 1], [30, T1, 25, 6.2, 0], [-40, T2, 38, 6.6, 1], [3, T2, 39, 6.6, 0], [28.4, T2, 41.4, 6.4, 0]];
for (const [x, y, z, tall, kind] of TREES) {
  p.add(x, z, 0.5, 0.5, y, tall * 0.5, NONE);
  extra.push((b) => b.tree(x, y, z, tall, kind ? SAGE : GREEN, { fruit: kind ? undefined : 0xe8842e, thick: 3 }));
}

for (const [x, y, z] of [[-8.6, 0, 11.6], [-36, T2, 33], [34, T1, 16.4]]) {
  p.block(x - 1.05, x + 1.05, z - 0.35, z + 0.25, y, y + 0.51, NONE); p.block(x - 1.05, x + 1.05, z + 0.18, z + 0.48, y, y + 0.98, NONE);
  extra.push((b) => bench(b, x, y, z, Math.PI));
}
// The vault door stands open beside the way in
for (const [a, c] of ROUND) { p.block(7.3 - a * 1.75, 7.3 + a * 1.75, 18.7, 19, 2.2 - c * 1.75, 2.2 + c * 1.75, NONE); p.block(7.3 - a * 1.45, 7.3 + a * 1.45, 18.36, 18.7, 2.2 - c * 1.45, 2.2 + c * 1.45, NONE); }
extra.push((b) => vaultLeaf(b, 5.2, 2.2, 18.7, 0, 2.1, 0xe2703a));

// ---- Inside the slopes. On the walls everything is flat, so that the way through stays as wide as it was

/** On a wall: x runs to the right along it, z out of it. */
const onWall = (b: Build, x: number, y: number, z: number, turn: number, f: () => void) => b.put(x, y, z, turn, f);
const [FRONT, BACK, EAST, WEST] = [0, Math.PI, Math.PI / 2, -Math.PI / 2];
/** Seeds in drawers behind a timber edge, with a board that says what is in them. */
function store(b: Build, w: number, h: number, hex: number) {
  b.quad('drawers', hex, [-w / 2, 0.3, 0.03], [w / 2, 0.3, 0.03], [w / 2, h, 0.03], [-w / 2, h, 0.03], [0, 0, Math.round(w / 0.62) * 0.62, Math.round((h - 0.3) / 0.5) * 0.496]);
  for (const s of [-1, 1]) b.box('wood', 0xb07d48, s * (w / 2 + 0.06), 0, 0.03, 0.14, h + 0.1, 0.08, 0, 0, 'flr');
  for (const [y, t] of [[0, 0.3], [h, 0.14]]) b.box('wood', 0xa87a4c, 0, y, 0.03, w + 0.26, t, 0.08, 0, 0, 'ftu');
  b.box('screen', 0x8df0a8, 0, h + 0.24, 0.03, 0.9, 0.3, 0.05, 0, 0, 'flrtu');
}
/** Seedlings on shelves under a lamp, the first green of the year. */
function nursery(b: Build, w: number, h: number) {
  b.quad('ceramic', 0xe9e2d2, [-w / 2, 0.3, 0.02], [w / 2, 0.3, 0.02], [w / 2, h, 0.02], [-w / 2, h, 0.02], [0, 0, w, h - 0.3]);
  b.box('metal', 0xe8e2d2, 0, h, 0.08, w + 0.1, 0.12, 0.16, 0, 0, 'flrtu');
  b.box('glow', 0xffd9a0, 0, h - 0.05, 0.1, w - 0.2, 0.05, 0.08, 0, 0, 'fu');
  [0.5, 1.2, 1.9].forEach((y, i) => {
    b.box('wood', 0x9c6f43, 0, y, 0.09, w, 0.14, 0.18, 0, 0, 'flrtu');
    const set = CROPS[(i + Math.round(w * 10)) % CROPS.length];
    for (let x = -w / 2 + 0.25; x < w / 2 - 0.1; x += 0.42) b.sprig(i % 2 ? 'spray' : 'rosette', V(x + b.r(-0.05, 0.05), y + 0.12, 0.12), V(b.r(-0.2, 0.2), 0.2, 1), 0.52, b.r(0.3, 0.48), b.pick(set), b.r(0.95, 1.15), 0, true);
  });
}
/** Where the water is led from: dials, screens and two valves. */
function valves(b: Build, w: number, h: number) {
  b.box('metal', 0x3f5f66, 0, 0.9, 0.03, w, h - 0.9, 0.08, 0, 0, 'flrtu');
  for (const s of [-1, 1]) {
    b.tube('copper', 0xc07c48, [V(s * w * 0.3, 0, 0.12), V(s * w * 0.3, 3.4, 0.12)], 0.08);
    b.sweep('metal', 0xd9542f, Array.from({ length: 13 }, (_, i) => V(s * w * 0.3 + Math.cos((i / 12) * Math.PI * 2) * 0.24, 1.35 + Math.sin((i / 12) * Math.PI * 2) * 0.24, 0.22)), 0.05, 0.05, { closed: true, side: [0, 0, 1] });
    b.box('metal', 0xd9542f, s * w * 0.3, 1.32, 0.2, 0.46, 0.05, 0.05);
  }
  b.box('screen', 0x8df0a8, 0, 1.55, 0.08, w * 0.34, 0.5, 0.03, 0, 0, 'f');
  b.box('screen', 0xffb347, 0, 1.1, 0.08, w * 0.34, 0.28, 0.03, 0, 0, 'f');
}
/** The sign of the place: a seed with two leaves. */
function sign(b: Build, x: number, y: number, r: number) {
  const round = (kind: Kind, hex: number, q: number, z: number) => b.grid(kind, hex, 28, 1, (u, v) => V(x + Math.cos(u * Math.PI * 2) * q * (1 - v), y + Math.sin(u * Math.PI * 2) * q * (1 - v), z), (u, v) => [u * q * 6, v * q], true);
  round('plaster', 0x3f8f8a, r, 0.02); round('ceramic', 0xf2ece0, r * 0.86, 0.03);
  b.grid('copper', 0xd08a4c, 14, 1, (u, v) => { const a = u * Math.PI * 2; return V(x + Math.cos(a) * (1 - v) * r * 0.24 * (1 - 0.35 * Math.sin(a)), y - r * 0.2 + Math.sin(a) * (1 - v) * r * 0.36, 0.045); }, (u, v) => [u, v], true);
  for (const s of [-1, 1]) b.grid('plaster', 0x5f9a4a, 6, 2, (u, v) => { const w = Math.max(0.05, Math.sin(u * Math.PI)) * (s * (v - 0.5)) * r * 0.3; return V(x + s * u * r * 0.5 - w * 0.4 * s, y + r * 0.14 + u * r * 0.34 + w, 0.045); }, (u, v) => [u, v]);
}
/** Timber across a tunnel that runs along x: posts on both walls and a beam under the rock. */
function prop(b: Build, x: number, z0: number, z1: number, y = 0, h = IN) {
  for (const [z, s] of [[z0, 1], [z1, -1]]) b.box('wood', 0x9c6f43, x, y, z + s * 0.03, 0.34, h, 0.08, 0, 0, s > 0 ? 'flr' : 'blr');
  b.box('wood', 0xa87a4c, x, y + h - 0.3, (z0 + z1) / 2, 0.34, 0.3, z1 - z0, 0, 0, 'lru');
}
/** The same for one that runs along z. */
function propZ(b: Build, z: number, x0: number, x1: number) {
  for (const [x, s] of [[x0, 1], [x1, -1]]) b.box('wood', 0x9c6f43, x + s * 0.03, 0, z, 0.08, IN, 0.34, 0, 0, s > 0 ? 'rfb' : 'lfb');
  b.box('wood', 0xa87a4c, (x0 + x1) / 2, IN - 0.3, z, x1 - x0, 0.3, 0.34, 0, 0, 'fbu');
}
/** A machine in a case as big as the block that stops one: 1.2 m by `long`, 2.6 m high, along z. */
function machine(b: Build, x: number, z: number, long: number, hex: number, pump: boolean) {
  b.put(x, 0, z, 0, () => {
    b.box('metal', 0x3b4046, 0, 0, 0, 1.2, 0.3, long, 0, 0, 'fblr');
    b.box('metal', hex, 0, 0.3, 0, 1.18, 1.9, long - 0.04, 0, 0, 'fblr');
    b.box('metal', 0xf2ede0, 0, 2.2, 0, 1.2, 0.4, long, 0, 0, 'fblrt');
    // A plate of another colour where it was mended
    for (const s of [-1, 1]) b.put(0, 0, 0, s * EAST, () => {
      b.box('metal', 0xd9a03c, long * 0.3, 0.42, 0.59, long * 0.26, 0.5, 0.03, 0, 0, 'flrt');
      b.box('grille', 0x59626a, long * 0.3, 1.1, 0.59, long * 0.3, 0.9, 0.03, 0, 0, 'f');
      b.box('screen', 0x8df0a8, long * 0.3, 2.27, 0.6, 0.6, 0.26, 0.02, 0, 0, 'f');
      const ring = (q: number, c: number, w: number) => b.sweep('metal', c, Array.from({ length: 21 }, (_, i) => V(Math.cos((i / 20) * Math.PI * 2) * q, Math.sin((i / 20) * Math.PI * 2) * q, 0)), 0.06, w, { closed: true, side: [0, 0, 1] });
      b.put(-long * 0.16, 1.24, 0.63, 0, () => {
        // Both sides are ends of one axle, so seen from outside one turns the other way
        const spin = (speed: number, f: () => void) => b.moving((t, q) => { q.rotation.z = s * t * speed; }, f);
        if (pump) spin(2.2, () => {
          ring(0.78, 0x3b4046, 0.14);
          for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.beam('metal', i ? 0x59626a : 0xd9a03c, [0, 0, 0], [Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0], 0.05, 0.09); }
        });
        else {
          // A window on the drum that dries the seeds
          b.grid('screen', 0xc9792a, 20, 1, (u, v) => V(Math.cos(u * Math.PI * 2) * 0.64 * (1 - v), Math.sin(u * Math.PI * 2) * 0.64 * (1 - v), -0.03), (u, v) => [u, v], true);
          ring(0.68, 0xf2ede0, 0.14);
          spin(1.1, () => { for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.beam('wood', 0x9c6f43, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0], [Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0], 0.03, 0.12); } });
        }
      });
    });
    for (const s of [-1, 1]) b.tube('copper', 0xc07c48, [V(s * 0.3, 2.6, -long * 0.36), V(s * 0.3, IN, -long * 0.36)], 0.13);
    b.tube('metal', 0xb9beb8, [V(0, 2.6, long * 0.3), V(0, IN, long * 0.3)], 0.2);
  });
}
extra.push((b) => {
  machine(b, -22.8, 20.5, 3, 0x3f8f8a, true);
  machine(b, 22, 19.3, 3.4, 0xd9694a, false);
  // The two tunnels to the vault. A band of colour says which one it is: the left one is orange, the right one yellow
  for (const x of [-31.6, -27.6, -22, -17.4, -13]) prop(b, x, 24, 27);
  for (const x of [13, 17.4, 21.6, 26.4, 30.4]) prop(b, x, 24, 27);
  for (const [a, c, hex] of [[-36, -8, 0xe2703a], [8, 34, 0xe0a63c]]) b.box('plaster', hex, (a + c) / 2, 2.98, 26.99, c - a, 0.22, 0.03, 0, 0, 'b');
  const back = (x: number, f: () => void) => onWall(b, x, 0, 27, BACK, f);
  back(-33.8, () => valves(b, 2.2, 2.5));
  back(-29.6, () => nursery(b, 3.2, 2.6)); back(-24.8, () => store(b, 4.3, 2.6, 0xe2703a)); back(-19.7, () => nursery(b, 3.4, 2.6)); back(-15.2, () => store(b, 3.1, 2.6, 0xe2703a)); back(-10.4, () => valves(b, 2.4, 2.5));
  back(10.4, () => valves(b, 2.4, 2.5)); back(15.2, () => nursery(b, 3.2, 2.6)); back(19.5, () => store(b, 3.1, 2.6, 0xe0a63c)); back(24, () => nursery(b, 3.6, 2.6)); back(28.4, () => store(b, 3.1, 2.6, 0xe0a63c)); back(32.4, () => valves(b, 2, 2.5));
  // Pipes and cables on the other side, high enough to be out of the way
  for (const [a, c] of [[-33, -26.2], [-23.4, -8], [8, 22.6], [25.4, 31]]) lines(b, [a, 3.6, 24], [c, 3.6, 24], [0, 0, 1]);
  // The ways in from the meadow
  for (const z of [17.4, 21.4]) propZ(b, z, -36, -33);
  for (const z of [15.4, 19.4, 23.4]) propZ(b, z, 31, 34);
  onWall(b, -33, 0, 19.4, WEST, () => store(b, 3.1, 2.6, 0xe2703a)); onWall(b, -36, 0, 24, EAST, () => nursery(b, 3.6, 2.6));
  onWall(b, 34, 0, 21.4, WEST, () => nursery(b, 3.2, 2.6)); onWall(b, 31, 0, 17.4, EAST, () => store(b, 3.1, 2.6, 0xe0a63c));
  // The cellars
  onWall(b, -27, 0, 20.4, EAST, () => store(b, 3.7, 3, 0x3f8f8a)); onWall(b, -18, 0, 20.4, WEST, () => valves(b, 3, 2.6));
  onWall(b, 26, 0, 19.4, WEST, () => store(b, 4.3, 3, 0x3f8f8a)); onWall(b, 17, 0, 19.8, EAST, () => nursery(b, 3.4, 2.6));
  // The vault: more drawers, and the sign where the stairs go up
  for (const s of [-1, 1]) onWall(b, s * 8, 0, 22.2, s > 0 ? WEST : EAST, () => store(b, 2.5, 3.2, 0xe2703a));
  for (const s of [-1, 1]) onWall(b, s * 5.2, 0, 20.4, FRONT, () => nursery(b, 3.8, 2.6));
  onWall(b, 0, 0, 28.5, BACK, () => { sign(b, -5, 2.2, 1.5); b.box('screen', 0x8df0a8, -5, 0.24, 0.03, 1.8, 0.3, 0.04, 0, 0, 'f'); });
  // The gallery above it, where seeds are looked at before they are stored
  for (const s of [-1, 1]) { onWall(b, s * 5.6, T1, 22, FRONT, () => nursery(b, 3.6, 2.6)); onWall(b, s * 10.8, T1, 22, FRONT, () => store(b, 3.1, 2.8, 0x3f8f8a)); }
  onWall(b, -8, T1, 28.6, EAST, () => valves(b, 3, 2.6)); onWall(b, 9.6, T1, 28.4, WEST, () => store(b, 3.1, 2.8, 0x3f8f8a)); onWall(b, -10.6, T1, 26, BACK, () => nursery(b, 3.6, 2.6));
  for (const x of [-12.4, -3.6, 3.6, 12.4]) b.box('wood', 0xa87a4c, x, 9.1, 24, 0.34, 0.3, 4, 0, 0, 'lruf');
});

/** Carriers that only look: whether the beds on top are dry, and what the market still needs. They stay well above anyone's head. */
export const LOOKERS = [
  flight([[20, T2 + 4.4, 35], [21, T2 + 4.4, 40], [-21, T2 + 4.6, 41]], 18, { speed: 4 }),
  flight([[18.4, 5.6, 7.4], [32, 5.6, 6], [39, 5.6, 6.6]], 11, { speed: 3.5, late: 8 }),
];

// ---- Paths, plants and signs of work. Nothing here is solid

extra.push((b) => {
  for (const [x0, x1, y, z] of [[-38, -28, T1, 17], [14, 22, T1, 15], [36, 42, T1, 15], [-12, -5, T2, 19], [5, 12, T2, 19], [-38, -30, T2, 31], [30, 42, T2, 30]]) b.trail([x0, y, z - 0.05], [x1, y, z - 0.05], [0, 0, -1], 1.4, GREEN, 0.8, BLOOM);
  lines(b, [-13, 3.5, 16.95], [-18, 3.5, 16.95], [0, 0, -1]); lines(b, [-13, 8.6, 18.95], [-3.6, 8.6, 18.95], [0, 0, -1]); lines(b, [3.6, 8.6, 18.95], [13, 8.6, 18.95], [0, 0, -1]);
  for (const x of [-30, -24, -16, 16, 24]) b.box('glow', 0xffe0b0, x, IN - 0.1, 25.5, 1.6, 0.1, 0.24, 0, 0, 'fblru');
  for (const [x, z] of [[-22.8, 20.5], [22, 19.4], [0, 22.4], [0, 26.6]]) b.box('glow', 0xffe0b0, x, IN - 0.1, z, 2.4, 0.1, 0.24, 0, 0, 'fblru');
  for (const x of [-9, 0, 9]) b.box('glow', 0xffe0b0, x, 9.3, 24, 1.6, 0.1, 0.24, 0, 0, 'fblru');
  for (const [x, y, z, t] of [[-12.4, 0, 11, 1], [16, 0, 13, 2], [-40, 0, 9, 0], [36, 0, 11, 0], [-29, T1, 20, 0], [29, T1, 17, 0], [-14, T2, 32.4, 0], [14.4, T2, 32, 0]]) post(b, x, y, z, t);
  washing(b, [-29.8, T1 + 3, 24], [-24.2, T1 + 3.6, 24]);
  b.rack(-26, 0, 18.7, 0);
  for (const { move } of LOOKERS) b.moving(move, () => b.drone(0, 0, 0, 0, false));
  b.small(() => {
    const on = (n: number, x0: number, x1: number, z0: number, z1: number, y: number) => b.tufts(n, () => [b.r(x0, x1), y, b.r(z0, z1)], [0x7f9c4a, 0x94ad55, 0x6d8c40, 0xb9a65a], 0.3);
    on(70, -43, -28, 3.4, 16, 0); on(40, -19.6, -13.4, 3.4, 13, 0); on(60, 28.4, 43, 3.4, 12, 0); on(30, 13.6, 21, 3.4, 14, 0); on(70, -39, -14, 34, 43, T2); on(60, 14, 43, 32, 43, T2); on(40, -12, 12, 34, 43, T2);
  });
});

// ---- The edge: gates across both ends of the valley, rock behind the slopes

const whole = kit();
for (const s of [1, -1]) {
  const E = HALF + 1.4, side = (a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);
  whole.block(-E, E, ...side(HALF, E), 0, 17, ROCK);
  whole.block(...side(HALF, E), -17, 17, 0, 9.5, STONE);
  whole.block(...side(HALF - 0.3, HALF), -17, 17, 8.9, 9.5, CAST);
  for (const [a, c] of [[17, HALF], [-HALF, -17]]) whole.block(...side(HALF, E), a, c, 0, 14, ROCK);
}

/**
 * What the wall at one end shows: the waterworks of the valley. Arches with stores and gates in them, all but flat, so that one
 * can run along the wall; bars where the stream goes through; and behind it the wheel the stream turns.
 */
function works(b: Build) {
  b.put(HALF, 0, 0, -Math.PI / 2, () => {
    /** What fills an arch, `out` from the wall, from y0 up to a round top. */
    const fill = (kind: Kind, hex: number, X: number, w: number, y0: number, spring: number, out: number) =>
      b.grid(kind, hex, 14, 1, (u, v) => { const a = (u - 0.5) * w, top = spring + Math.sqrt(Math.max(0, w * w / 4 - a * a)); return V(X + a, y0 + (top - y0) * v, out); }, (u, v) => { const a = (u - 0.5) * w; return [a, y0 + (spring + Math.sqrt(Math.max(0, w * w / 4 - a * a)) - y0) * v]; });
    const ring = (X: number, w: number, spring: number, hex: number) => {
      const r = w / 2 + 0.18, line = [V(X - r, 0, 0.02), ...Array.from({ length: 15 }, (_, i) => { const a = Math.PI * (1 - i / 14); return V(X + Math.cos(a) * r, spring + Math.sin(a) * r, 0.02); }), V(X + r, 0, 0.02)];
      b.sweep('cast', hex, line, 0.08, 0.36, { side: [0, 0, 1] });
    };
    // The water gate: dark behind its bars, with the winch that lifts them above it
    fill('metal', 0x1c2a30, 0, 3.6, 0, 2, 0.02);
    for (let i = -3; i <= 3; i++) b.box('metal', 0x59626a, i * 0.48, 0, 0.05, 0.1, 2 + Math.sqrt(3.24 - (i * 0.48) ** 2), 0.05, 0, 0, 'flr');
    for (const y of [0.9, 2]) b.box('copper', 0xc07c48, 0, y, 0.06, 3.6, 0.16, 0.06, 0, 0, 'ftu');
    ring(0, 3.6, 2, 0xe6dfcf);
    b.box('wood', 0x9c6f43, 0, 4.6, 0.04, 3.2, 0.5, 0.08, 0, 0, 'flrtu');
    b.box('screen', 0x8df0a8, 0, 4.72, 0.09, 0.7, 0.26, 0.02, 0, 0, 'f');
    for (const s of [-1, 1]) b.tube('copper', 0xc07c48, [V(s * 2.6, 0, 0.07), V(s * 2.6, 7.2, 0.07), V(s * 16.6, 7.2, 0.07)], 0.08);
    for (const s of [-1, 1]) [4.9, 9.5, 14.1].forEach((X, i) => {
      if (i === 1) {
        // A pair of timber gates to the fields outside
        fill('wood', 0xa87a4c, s * X, 3.4, 0, 3.2, 0.03);
        b.box('wood', 0x6f4d30, s * X, 0, 0.05, 0.1, 4.85, 0.04, 0, 0, 'f');
        for (const y of [0.8, 3]) b.box('metal', 0x4b545c, s * X, y, 0.05, 3.3, 0.18, 0.05, 0, 0, 'f');
      } else {
        // Seeds of every year, behind the arch
        fill('drawers', i ? 0x3f8f8a : 0xe2703a, s * X, 3.4, 0.5, 3.2, 0.03);
        b.box('cast', 0xd0c8b6, s * X, 0, 0.03, 3.4, 0.5, 0.06, 0, 0, 'ft');
      }
      ring(s * X, 3.4, 3.2, 0xe6dfcf);
      b.box('glow', 0xffe0b0, s * X, 5.6, 0.05, 0.9, 0.14, 0.06, 0, 0, 'ftu');
    });
    b.box('tile', 0x2f8a86, 0, 7.7, 0.02, 34, 0.9, 0.04, 0, 0, 'f');
    for (const [a, c] of [[-16.5, -9.5], [-6, -2.5], [4, 8.5], [11, 16.5]]) b.trail([a, 9.4, 0.32], [c, 9.4, 0.32], [0, 0, 1], 1.7, GREEN, 0.8, BLOOM);
    // On the wall and behind it, out of reach: panels, a tank, and the wheel on its two piers
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) b.put(s * (6.6 + i * 2.8), 9.5, -0.75, 0, () => { b.box('solar', 0x1d4684, 0, 0.35, 0, 2.6, 0.08, 1.5, 0, 0.5); for (const q of [-1, 1]) b.box('wood', 0x9c6f43, q * 1.1, 0, -0.4, 0.12, 0.8, 0.12, 0, 0, 'fblr'); });
      b.box('cast', 0xd0c8b6, s * 2.1, 0, -6.6, 1, 11, 1.8, 0, 0, 'fblrt');
    }
    b.put(0, 10.4, -6.6, 0, () => b.moving((t, q) => { q.rotation.x = t * 0.3; }, () => wheel(b, 0, 0, 0, 0, 4.6, 2.4)));
  });
}

const height = (x: number, z: number) => {
  const a = Math.abs(z), out = Math.max(0, Math.abs(x) - HALF), up = Math.max(0, a - HALF);
  const base = x < 0 ? -out * 0.4 : out * 0.2;
  const peaks = ridges(x, z, 520) * smooth(50, 260, a) * 175 * (1 - 0.35 * smooth(0, 300, out) * (x < 0 ? 1 : 0)) + (x > 0 ? smooth(140, 420, out) * (60 + 190 * ridges(x, z, 460)) : 0);
  return -0.4 + base + smooth(14 + (x < 0 ? out * 0.5 : 0), HALF + (x < 0 ? out * 0.6 : 0), a) * 16 + up * 0.45 + peaks + rough(x, z, 90) * 9 * smooth(0, 30, Math.max(out, up));
};

const pads: Pad[] = [
  // From in front of the vault to the glass roof over it
  { at: [9.6, 0, 14.6], to: [10.6, T2, 21.6], apex: 16 },
  // Along the cable: from the top of one slope over the hall to the lane of the other
  { at: [-16.4, T2, 34], to: [-15.6, T1, -17], apex: 20 },
];

const boxes = [...whole.boxes, ...p.boxes, ...turned(p.boxes)];

export const seedhall: MapDef = {
  id: 'seedhall',
  name: 'Seedhall',
  onFoot: true,
  half: HALF,
  ceiling: 40,
  boxes,
  pads: bothPads(pads),
  spawns: ([[-36, 22, T1], [-34.5, 38, T2], [34, 35, T2], [35, 22, T1], [-33.5, 7], [-20, 20], [18, 19], [7, 21.5]] as Start[]).flatMap(([x, z, y = 0]): Start[] => [[x, z, y], [-x, -z, y]]),
  places: both([
    [0, 0, 24], [-6, 0, 24], [-24, 0, 25], [24, 0, 25], [-34, 0, 20], [32, 0, 20], [-20, 0, 20], [19, 0, 19], [0, T1, 24], [5, T1, 29],
    [-34, T1, 19], [-20, T1, 19], [-26, T1, 29], [22, T1, 17], [36, T1, 17], [30, T1, 22], [-32, T1, 25], [-22, T1, 25], [20, T1, 22], [40, T1, 23],
    [-10, T2, 30], [8, T2, 24], [-4, T2, 23], [-30, T2, 33], [-20, T2, 38], [33, T2, 32], [18, T2, 32], [32, T2, 37], [0, T2, 36],
    [-24, T1, 4], [24, T1, 4], [-14, 0, 11], [16, 0, 8], [36, 0, 6], [-38, 0, 9], [-28, 0, 4], [0, 0, 14], [30, 0, 14], [-22, 0, 7], [10, 0, 4],
  ]),
  perches: [],
  core: { x: 0, z: 0, half: 5.6, floor: FLOOR, top: 5, spots: [[4, FLOOR, 0], [-4, FLOOR, 0], [0, FLOOR, 4], [0, FLOOR, -4]] },
  drones: both([[8, 6, 14], [-20, 8, 11], [30, 9, 12]] satisfies Spot[]),
  look: {
    sky: 0x6cb2e6, floor: 0x7a9a45, grid: [0x7a9a45, 0x7a9a45], core: 0xffc060,
    light: { sun: 0xfff0d0, sunPower: 5.2, sunAt: [-34, 46, 30], up: 0xcfe4ff, down: 0x9c8c68, around: 1.35, fill: 0xa9c4e6, fillPower: 0.5, shine: 0.55, exposure: 0.95 },
  },
  built: {
    mood: { lamp: 0.3, moss: 0.55 },
    outside: {
      sky: { top: 0x1f63c0, mid: 0x6cb2e6, low: 0xbfe0ee, warm: 0xffd8a0, cloud: 0xffffff, shade: 0xa9c0d8, cover: 0.5 },
      fog: [0xb4d2e4, 90, 620], rock: 0x8a8d96, snow: 105, height, firs: { many: 900, from: 60, to: 330, low: 14, high: 92 },
      city: { yaw: Math.PI / 2, far: 380, foot: -96, body: 0x1d2748, haze: 0.24, lit: 0.45, wide: 0.62 },
    },
    ground: {
      gravel: 0xbfae8a, slab: 0xb9af9a, grass: 0x6d9238,
      draw(g) {
        for (const s of [0, Math.PI]) {
          g.save(); g.rotate(s);
          g.fillStyle = '#f00';
          for (const [x, z, w, d] of [[-44, 3, 24, 14], [28, 3, 16, 12], [12, 3, 9, 12], [-20, 8, 7, 9]]) g.fillRect(x, z, w, d);
          g.fillStyle = '#00f';
          g.fillRect(-13, 17, 26, 14); g.fillRect(-36, 17, 23, 10); g.fillRect(13, 15, 21, 12); g.fillRect(-3.4, 6, 6.8, 12); g.fillRect(-35.2, 5.8, 8.4, 6.4);
          g.restore();
        }
        g.fillStyle = '#00f'; g.beginPath(); g.ellipse(0, 0, 19, 10.6, 0, 0, 7); g.fill();
      },
    },
    draw(b) {
      b.paint = { 0xe2703a: 0x3f8f8a, 0xc9543a: 0x3d6590 };
      b.flat(() => skin(b, boxes, SKINS));
      b.both(() => {
        hall(b);
        for (const f of extra) f(b);
        works(b);
        for (const s of [-1, 1]) b.grid('water', 0x2f9aa0, 1, 1, (u, v) => V(s * (6.4 + (HALF - 6.4) * (s > 0 ? u : 1 - u)), 0.05, 2 * (1 - v)), (u, v) => [u * (HALF - 6.4), v * 2]);
        // Two cabins on one cable, one from each slope. Each goes down nearly to the middle and back
        const line = rope(b, [-16.4, T2 + 9, 38], [16.4, T2 + 9, -38], 1.1, 0.06), ride = rounds([[0.07], [0.42]], 6, 22);
        b.moving((t, o) => { o.position.copy(line(ride(t)[0])); o.rotation.set(0.03 * Math.sin(t * 0.9), -0.4, 0); }, () => cabin(b, 0, 0, 0, 0, 0xe2703a));
      });
    },
  },
};
