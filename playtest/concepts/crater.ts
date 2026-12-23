/** Idea 2: a round town in an old crater, with the seed dome on an island and meltwater running in on arches. */
import * as THREE from 'three';
import { Build, V } from './kit.ts';
import { firs, ridges, rough, terrain } from './land.ts';
import { arcade, bed, BLOOM, bench, catcher, clayHouse, DEEP, drawers, GREEN, layers, post, rover, SAGE, sail, stake, stall, washing, wheel, window_, door, lines, vaultDoor } from './town.ts';
import type { Concept } from './stage.ts';

const HALF = 72, TAU = Math.PI * 2;
const [R1, R2, R3] = [40, 53, 65.5], [Y1, Y2, Y3] = [5, 11, 23];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const height = (x: number, z: number) => {
  const r = Math.hypot(x, z), a = Math.atan2(z, x), out = Math.max(0, r - 72);
  // The crater's own lip, then its outer slope, then other mountains. Towards the city the land falls away
  const lip = Y3 + 3 * Math.sin(a * 5) + rough(x, z, 60) * 10, down = smooth(-0.2, 0.9, Math.cos(a - Math.PI * 1.25));
  return lip * (1 - smooth(8, 70, out)) - 40 * smooth(20, 150, out) - 50 * down * smooth(60, 260, out) + (1 - down * 0.85) * smooth(110, 330, out) * (30 + 210 * ridges(x, z, 480)) + rough(x, z, 45) * 6 * smooth(2, 30, out);
};
const at = (a: number, r: number, y = 0) => V(Math.cos(a) * r, y, Math.sin(a) * r);
const inward = (a: number) => Math.atan2(-Math.cos(a), -Math.sin(a));

/** Half the width of the dome at a height above the island. */
const DOME = { r: 15.5, y: 2, tall: 17 };
const shell = (a: number, v: number, grow = 0) => { const q = v * 1.36; return V(Math.cos(a) * Math.cos(q) ** 0.8 * (DOME.r + grow), DOME.y + Math.sin(q) * (DOME.tall + grow), Math.sin(a) * Math.cos(q) ** 0.8 * (DOME.r + grow)); };

function dome(b: Build) {
  b.arc('earth', 0xd79a68, 0, 0, 0, 19, -0.2, 2, 0, TAU, 'stone', 0xbf9f70);
  b.arc('tile', 0x2f8f8a, 0, 0, 18.2, 19.25, 1.7, 2.12);
  b.arc('tile', 0x2f8f8a, 0, 0, 5.4, 6.2, 1.9, 2.03);
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, rad: [number, number, number] = [-Math.sin(a), 0, Math.cos(a)];
    b.sweep('wood', i % 5 ? 0xc4915a : 0x9a6a3c, Array.from({ length: 25 }, (_, k) => shell(a, k / 24)), i % 5 ? 0.34 : 0.62, i % 5 ? 0.6 : 0.95, { side: rad, taper: (t) => 1.2 - t * 0.6 });
    const f = shell(a, 0); b.put(f.x, 2, f.z, -a, () => { b.box('ceramic', 0xf0e6d2, 0, 0, 0, 1.5, 0.9, 1.1); });
  }
  for (const [v, w] of [[0.3, 0.36], [0.48, 0.24], [0.66, 0.24], [0.84, 0.24], [1, 0.6]]) { const pts = Array.from({ length: 81 }, (_, k) => shell((k / 80) * TAU, v)); b.sweep('wood', 0xb07d48, pts, w, w * 1.1, { closed: true }); }
  // Glass, with a few panes in the colours of the town and the ones on the sunny side making power
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    const a0 = (i + 0.06) / n, a1 = (i + 0.94) / n, v0 = [0.31, 0.49, 0.67, 0.85][j], v1 = [0.47, 0.65, 0.83, 0.99][j], k = (i * 7 + j * 3) % 10;
    if (k === 4 && j) continue; // stands open for air
    const sun = k === 1 || k === 6 || k === 8;
    b.grid(sun ? 'solar' : 'glass', sun ? 0x24508c : k === 3 ? 0xffc27a : k === 7 ? 0x7fd8c8 : 0xe4f6ee, 4, 4, (u, v) => shell((a0 + (a1 - a0) * u) * TAU, v0 + (v1 - v0) * v, 0.12), (u, v) => [u * 4.2, v * 3.1]);
  }
  // Petals round the opening at the top. They turn with the sun and close when it snows
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * TAU, leaf = (up: number) => (u: number, v: number) => { const w = Math.sin(0.35 + v * 2.55) * 2.5 * (u - 0.5), r = 4.2 + v * 6.4, y = 19 + Math.sin(v * 1.9) * 4.4 - Math.abs(u - 0.5) * -1.2 + up; return V(Math.cos(a) * r - Math.sin(a) * w, y, Math.sin(a) * r + Math.cos(a) * w); };
    b.grid('solar', 0x24508c, 6, 14, leaf(0.12), (u, v) => [u * 2.6, v * 7.2]);
    b.grid('ceramic', 0xf6eedc, 6, 14, leaf(0), (u, v) => [u * 2.6, v * 7]);
    b.sweep('copper', 0xc98a50, Array.from({ length: 15 }, (_, k) => leaf(-0.12)(0.5, k / 14)), 0.26, 0.3, { side: [-Math.sin(a), 0, Math.cos(a)] });
  }
  // Inside: the column of drawers winds up to the light, and arms on a ring tend it
  b.arc('copper', 0xc07c48, 0, 0, 0, 2.6, 2, 2.4);
  for (let l = 0; l < 3; l++) for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + l * 0.35; b.put(0, 2.4 + l * 3.3, 0, a, () => drawers(b, 0, 0, 1.85 - l * 0.15, 0, 1.34, 2.8, 0x2f8f8a)); }
  for (let l = 0; l < 4; l++) b.arc('wood', 0xb98650, 0, 0, 0, 2.6 - l * 0.12, 2.3 + l * 3.3, 2.55 + l * 3.3);
  b.arc('algae', 0x77d48c, 0, 0, 0, 1.3, 12.4, 18.6);
  for (let i = 0; i < 6; i++) { const p = at((i / 6) * TAU, 1.45); b.beam('copper', 0xc07c48, [p.x, 12.4, p.z], [p.x, 18.9, p.z], 0.18, 0.18); }
  b.arm(...(at(0.7, 4.3, 2).toArray() as [number, number, number]), inward(0.7), 0xf4ecdc, 0x2f8f8a, 1.2);
  b.arm(...(at(0.7 + Math.PI, 4.3, 2).toArray() as [number, number, number]), inward(0.7 + Math.PI), 0xf4ecdc, 0x2f8f8a, 1.2);
  for (let i = 0; i < 4; i++) { const a = TAU * (i / 4 + 0.125); b.arc('wood', 0x9c6f43, 0, 0, 9.2, 12.4, 2, 2.5, a - 0.36, a + 0.36, 'soil', 0x5a3f2a); for (let k = 0; k < 9; k++) { const p = at(a - 0.3 + k * 0.075, 10.8 + (k % 2) * 0.7, 2.5); if (k % 4 === 1) b.tree(p.x, p.y, p.z, 4.6, i % 2 ? GREEN : SAGE, { blobs: 4, fruit: 0xe8842e }); else b.crown(p.x, p.y + 0.35, p.z, 0.6, 0.55, k % 2 ? GREEN : SAGE, 0.26, 12); } }
}

function ring(b: Build) {
  // Half of the town; the other half is the same turned round
  const wall = (r0: number, r1: number, y0: number, y1: number, color: number) => { b.arc('earth', color, 0, 0, r0, r1, y0, y1, 0, Math.PI, 'turf', 0x86a045); b.arc('stone', 0xd9c7a2, 0, 0, r0 - 0.12, r0 + 3.4, y1 - 0.3, y1 + 0.08, 0, Math.PI); b.arc('tile', 0x2f8f8a, 0, 0, r0 - 0.16, r0 + 0.24, y1 - 0.42, y1 + 0.5, 0, Math.PI); };
  wall(R1, R2 + 1, -0.2, Y1, 0xc98d5c);
  wall(R2, R3 + 1, Y1 - 0.2, Y2, 0xb9794c);
  // The rim: rock in layers, uneven at the top
  for (let i = 0; i < 26; i++) {
    const a = ((i + 0.5) / 26) * Math.PI, half = Math.PI / 52, r = R3 + 0.6;
    let y = Y2;
    const top = Y3 + 3 * Math.sin(a * 5) + b.r(-1.5, 1.5);
    while (y < top) { const h = b.r(1.2, 2.8), k = b.r(0, 0.5); b.arc('layers', new THREE.Color(0xd2ae8c).multiplyScalar(b.r(0.82, 1.12)).getHex(), 0, 0, r + k + (y - Y2) * 0.12, r + 11, y, Math.min(top, y + h) - 0.05, a - half, a + half + 0.002); y += h; }
    if (i % 3 === 0) b.trail([...at(a - half, r + 0.2, Y2 + b.r(5, 9)).toArray()] as never, [...at(a + half, r + 0.2, Y2 + b.r(5, 9)).toArray()] as never, [-Math.cos(a), 0, -Math.sin(a)], 3.5, GREEN, 0.7);
  }
  // Rooms in the walls: workshops below, cellars above
  for (const [r, y, list] of [[R1, 0, [0.42, 0.62, 0.86, 1.95, 2.2, 2.52, 2.74]], [R2, Y1, [0.3, 1.0, 1.35, 2.35, 2.86]]] as [number, number, number[]][]) list.forEach((a, i) => b.put(Math.cos(a) * r, y, Math.sin(a) * r, inward(a), () => {
    b.box('plaster', 0xf0e2c8, 0, 0, -0.35, 5.4, 3.9, 0.9);
    door(b, i % 2 ? -1.2 : 1.2, 0.1, [0x2f8f8a, 0xc9543a, 0xe0a63c][i % 3], 1.6, 2.7);
    window_(b, i % 2 ? 1.1 : -1.1, 1.2, 0.1, 1.5, 1.3, 0, 0xffcf8a);
    b.grid('tile', 0x2f8f8a, 8, 3, (u, v) => V((u - 0.5) * 5.8, 3.9 - v * 0.5, 0.05 + v * 1.3), (u, v) => [u * 5.8, v * 1.4]);
  }));
  // Homes
  const W = [0xe6b184, 0xf0dcb8, 0xd99a6c, 0xeccba0], K = [0xf2e6cc, 0x2f8f8a, 0xe9b04a, 0xf2e6cc, 0xc9603e], S = [0x2f8f8a, 0xc9543a, 0x3d6590];
  const home = (a: number, r: number, y: number, size: number, i: number, levels = 1) => { const p = at(a, r, y); clayHouse(b, p.x, p.y, p.z, inward(a), size, { wall: W[i % 4], roof: K[i % 5], shut: S[i % 3], levels }); };
  [0.24, 0.5, 0.74, 0.98, 1.24, 1.9, 2.14, 2.42, 2.66, 2.92].forEach((a, i) => home(a, 48.6, Y1, [3.6, 3.1, 4, 3.3, 3.5][i % 5], i, i % 3 === 0 ? 2 : 1));
  [0.16, 0.38, 0.6, 1.12, 1.33, 1.82, 2.04, 2.5, 2.72, 2.97].forEach((a, i) => home(a, 60.8, Y2, [3.2, 3.8, 3.1, 3.6][i % 4], i + 2, i % 3 === 1 ? 2 : 1));
  for (const [a, h] of [[0.87, 13], [2.27, 15], [1.57, 11]]) { const p = at(a, 61.5, Y2); catcher(b, p.x, p.y, p.z, h, 1.7, 0xe2b88a); }
  { const p = at(0.62, 46, Y1), q = at(0.56, 45, Y1); washing(b, [p.x, Y1 + 2.6, p.z], [q.x + 3.4, Y1 + 2.6, q.z + 0.4]); const c = at(2.28, 45.6, Y1), d = at(2.33, 45.8, Y1); washing(b, [c.x + 2.5, Y1 + 2.6, c.z], [d.x - 1.4, Y1 + 2.6, d.z]); }
  // Water: from the rim along the arches, over a wheel, into the ring round the island
  b.put(0, 0, 0, 0, () => {
    arcade(b, 47, 0, 0, 0, 4, 9.5, 13, 3, { kind: 'earth', color: 0xd9a070, spring: 6.2 });
    for (const s of [-1, 1]) b.box('tile', 0x2f8f8a, 47, 13.3, s * 1.45, 38.6, 0.9, 0.45);
    b.grid('water', 0x38b0b0, 1, 1, (u, v) => V(27.6 + 38.6 * u, 13.95, (0.5 - v) * 2.5), (u, v) => [u * 38, 1 + v]);
    const fall = (z0: number, z1: number, f: (v: number) => [number, number]) => b.grid('fall', 0x7fd6d8, 6, 16, (u, v) => { const [x, y] = f(v); return V(x, y, z0 + (z1 - z0) * u); }, (u, v) => [u * (z1 - z0), v * 13]);
    fall(-1.2, 1.2, (v) => [27.7 - Math.sqrt(v) * 1.8, 14 - v * v * 13.4]);
    fall(-1.0, 1.0, (v) => [27.5 - Math.sqrt(v) * 1.4, 13.9 - v * v * 13.2]);
    for (let i = 0; i < 18; i++) b.crown(25.4 + b.r(-1, 1), 0.1, b.r(-1.8, 1.8), b.r(0.2, 0.5), 0.22, [0xf4fbfa], 0.1, 0.1);
    b.put(0, 0, 0, 0, () => wheel(b, 25.4, 5.7, 3.6, Math.PI / 2, 5.4, 1.7));
    for (const s of [0, 1]) b.beam('wood', 0x9a6a3c, [25.4 - 3 + s * 6, 0, 4.9], [25.4, 5.9, 4.9], 0.4, 0.4);
  });
  // The square with stalls under sails
  const P = (a: number, r: number, y = 0): [number, number, number] => at(a, r, y).toArray() as [number, number, number];
  stall(b, ...P(1.42, 33.4), inward(1.42), 0xc9543a, 3.8); stall(b, ...P(1.29, 33.6), inward(1.29), 0x2f8f8a, 3.8); stall(b, ...P(1.16, 33.2), inward(1.16), 0xe0a63c, 3.8);
  sail(b, [P(1.72, 28.6, 5.6), P(1.95, 28.6, 7.4), P(1.95, 38, 5.4), P(1.72, 38, 7.8)], 0xe0a63c); sail(b, [P(1.97, 28.6, 7.4), P(2.22, 28.6, 5.4), P(2.22, 38, 7.8), P(1.97, 38, 5.4)], 0x2f8f8a);
  for (const [a, h1] of [[1.72, 5.6], [1.96, 7.4], [2.22, 5.4]]) b.rod('wood', 0x9c6f43, P(a, 28.5), P(a, 28.5, h1 + 0.4), 0.13, 8);
  bench(b, ...P(1.84, 31.5), inward(1.84)); bench(b, ...P(2.1, 31.5), inward(2.1)); b.crate(...P(2.0, 34.4), 0.4); b.crate(...P(1.05, 34), 0.9); b.crate(...P(1.03, 35.4), 0.2);
  for (const [a0, r, w] of [[0.36, 34, 9], [0.62, 34, 9], [2.62, 34, 9], [2.86, 34, 8]]) { const p = P(a0, r); bed(b, ...p, w, 4.2, inward(a0)); stake(b, ...P(a0 + 0.17, r - 2.6), inward(a0)); }
  b.arm(...P(0.49, 34.2), 2.2, 0xf4ecdc, 0xe0a63c, 1.1); b.rack(...P(2.42, 38.8), inward(2.42));
  rover(b, ...P(1.5, 29.2), 1.3, 0xc9543a); rover(b, ...P(0.6, 29.8), 2.6, 0x2f8f8a, 'pots');
  for (const [a, r, h] of [[0.75, 36.4, 7.5], [1.05, 29.6, 7], [2.32, 37.4, 4.6], [1.08, 37.4, 6.5]]) b.tree(...P(a, r), h, a > 1.5 ? SAGE : GREEN, { fruit: a < 1 ? 0xe8842e : undefined });
  for (const a of [0.2, 0.3, 1.36, 1.78, 2.8, 2.94]) b.spire(...P(a, 36.8), b.r(7, 9.5), DEEP);
  for (const [a, r, y] of [[0.12, 45.4, Y1], [0.86, 44.6, Y1], [1.44, 47, Y1], [1.72, 47, Y1], [2.54, 45, Y1], [0.75, 57.4, Y2], [1.57, 58, Y2], [2.35, 58, Y2]]) b.tree(...P(a, r, y), b.r(5, 6.5), b.pick([SAGE, GREEN]), { thick: 3.4, fruit: b.rnd() < 0.5 ? 0xe05a3a : undefined });
  for (const a of [0.55, 0.95, 1.3, 1.9, 2.3, 2.65]) post(b, ...P(a, 28.4), -a + Math.PI);
  for (const [a0, a1, r, y] of [[0.5, 0.6, R1, Y1], [1.0, 1.14, R1, Y1], [2.05, 2.14, R1, Y1], [2.6, 2.7, R1, Y1], [0.5, 0.64, R2, Y2], [1.6, 1.8, R2, Y2], [2.5, 2.7, R2, Y2]]) for (let k = 0; k < 4; k++) { const q0 = a0 + ((a1 - a0) * k) / 4, q1 = a0 + ((a1 - a0) * (k + 1)) / 4; b.trail(P(q0, r - 0.2, y + 0.4), P(q1, r - 0.2, y + 0.4), [-Math.cos(q0), 0, -Math.sin(q0)], 2.4, GREEN, 0.8, BLOOM); }
  // Steps: straight up from the square, and to the second ring
  const climb = (a: number, r: number, y0: number, up: number, w: number) => b.put(Math.cos(a) * r, y0, Math.sin(a) * r, inward(a), () => { const n = Math.round(up / 0.5); for (let i = 0; i < n; i++) { b.box('stone', 0xd9c7a2, 0, 0, 0.8 * (n - i - 0.5), w, 0.5 * (i + 1), 0.8); } for (const s of [-1, 1]) b.sweep('earth', 0xd9a070, [V(s * (w / 2 + 0.25), 0.7, 0.8 * n), V(s * (w / 2 + 0.25), up + 0.7, 0)], 0.5, 1.5, { side: [1, 0, 0] }); });
  climb(Math.PI / 2, R1, 0, Y1, 5); climb(0.3, R1, 0, Y1, 3); climb(2.84, R1, 0, Y1, 3);
  climb(1.18 - 0.02, R2, Y1, Y2 - Y1, 3); climb(2.55, R2, Y1, Y2 - Y1, 3);
  b.pad(...P(0.98, 36.6), 0xf6c445, 0x2f6f6c); b.pad(...P(2.5, 29.8), 0xf6c445, 0x2f6f6c); b.pad(...P(2.0, 43.6, Y1 + 0.08), 0xf6c445, 0x2f6f6c);
  b.hedge(...P(1.75, 27.8), 5, 1.5, 1.1, DEEP, inward(1.75)); b.hedge(...P(1.06, 28), 5, 1.5, 1.1, DEEP, inward(1.06));
  // The bridge to the island
  b.put(0, 0, 0, 0, () => { const arc = (z: number) => 0.2 + 1.85 * smooth(27.5, 19, z) + 0.5 * Math.sin(((27.5 - z) / 8.5) * Math.PI); b.grid('deck', 0xb08a60, 1, 14, (u, v) => { const z = 27.5 - 9 * v; return V((u - 0.5) * 5, arc(z), z); }, (u, v) => [u * 5, v * 9]); for (const s of [-1, 1]) { const line = Array.from({ length: 15 }, (_, i) => V(s * 2.5, arc(27.5 - (9 * i) / 14), 27.5 - (9 * i) / 14)); b.sweep('wood', 0x9a6a3c, line.map((p) => p.clone().add(V(0, -0.2))), 0.24, 0.5, { side: [1, 0, 0] }); b.sweep('wood', 0xb98650, line.map((p) => p.clone().add(V(0, 0.95))), 0.12, 0.12, { side: [1, 0, 0] }); for (let i = 0; i < 15; i += 2) b.box('wood', 0x9c6f43, s * 2.5, line[i].y, line[i].z, 0.1, 0.95, 0.1); } });
  { const p = P(2.72, 57), q = 2.72; b.put(p[0], Y2, p[2], inward(q), () => b.scaffold(0, 0, -1.6, 4.8, 6)); }
}
void bench; void layers; void lines; void vaultDoor;

export default {
  half: HALF,
  mood: { lamp: 0.55, snow: 95, moss: 0.35 },
  light: {
    sun: [0xffc27e, 5.6, [-52, 34, 24]], hemi: [0xc6d8f0, 0xb08a62, 1.25], fill: [0xb0c0e8, 0.55], fog: [0xe0c4a0, 100, 620], env: 0.55, exposure: 0.95,
    sky: { top: 0x2f6fb4, mid: 0x8fc2e0, low: 0xf0dfc0, warm: 0xffb060, cloud: 0xfff2dc, shade: 0xc7a9a4, cover: 0.55 },
    city: { yaw: Math.PI * 0.25, far: 370, foot: -84, body: 0x23264a, haze: 0.22, lit: 0.5, wide: 0.6 },
  },
  ground: {
    size: 150, gravel: 0xc7a878, slab: 0xc2a985, grass: [0x64802f, 0x98a548],
    draw(g) {
      g.strokeStyle = '#00f'; g.lineWidth = 3.4; g.beginPath(); g.arc(0, 0, 28.6, 0, 7); g.stroke();
      g.lineWidth = 2.2; g.beginPath(); g.arc(0, 0, 38.6, 0, 7); g.stroke();
      for (const s of [0, Math.PI]) {
        g.save(); g.rotate(s);
        g.fillStyle = '#00f'; g.beginPath(); g.arc(0, 0, 40.5, 1.08, 2.28); g.arc(0, 0, 26.5, 2.28, 1.08, true); g.fill();
        g.strokeStyle = '#f00'; g.lineWidth = 6.4;
        for (const [a, c] of [[0.2, 0.98], [2.4, 2.98]]) { g.beginPath(); g.arc(0, 0, 33.6, a, c); g.stroke(); }
        g.fillRect(-3, 20, 6, 20);
        g.restore();
      }
    },
  },
  build(b) {
    dome(b);
    b.arc('earth', 0xd9a070, 0, 0, 26.4, 27.2, -0.1, 0.5, 0, TAU, 'tile', 0x2f8f8a);
    b.grid('water', 0x2fa3a6, 96, 1, (u, v) => { const r = 26.5 - 8 * v; return V(Math.cos(u * TAU) * r, 0.1, Math.sin(u * TAU) * r); }, (u, v) => [u * 140, 0.3 + v * 0.0 + Math.min(v, 1 - v) * 8], true);
    b.both(() => ring(b));
    b.drone(9, 13, 27, 0.6); b.drone(-26, 10, 20, 2.2, true, 0x2f8f8a);
    terrain(b, height, 0xa08872, 73);
    firs(b, 900, height, 88, 330, (x, z, y) => y < 80 && Math.hypot(x, z) > 104);
  },
  views: {
    above: { at: [66, 57, 77], look: [-5, 6, -5], fov: 58 },
    foot: { at: [-1.2, 1.9, 31.6], look: [2.2, 7.4, 8], fov: 84 },
    mech: { at: [-28.6, 1.8, 22.6], look: [-10, 5.4, 9.5], fov: 76, cast: [['bastion', [-19, 0, 21.4], 1.75], ['marine', [-23.8, 0, 14.4], 0.9, { move: 'run', vel: [-3, 0, 2.4] }]] },
    street: { at: [...at(0.88, 30.6, 1.7).toArray()] as [number, number, number], look: [26, 6, 4], fov: 78 },
    lane: { at: [...at(2.62, 42.2, Y1 + 1.75).toArray()] as [number, number, number], look: [2, 6, 24], fov: 76 },
  },
} satisfies Concept as Concept;
