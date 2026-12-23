/** Houses and everything a small mountain town has standing about. All face +z. */
import * as THREE from 'three';
import { Build, V, type Kind, type P } from './kit.ts';

const TAU = Math.PI * 2;
export const GREEN = [0x6f9a3c, 0x5b8636, 0x86ad4a, 0x4b7836];
export const DEEP = [0x3f6d3c, 0x4c7c44, 0x356038];
export const SAGE = [0x8ba86a, 0x7c9a62, 0x9cb67c];
export const BLOOM = [0xe8573a, 0xf2b33d, 0xe8708f, 0xf6ead0];
export const CROPS = [[0x7fae3f, 0x93bf4c], [0xb5483f, 0x8d3a48], [0x4f8d56, 0x5c9c60], [0xc9b23e, 0xa9b04a]];

/** Points of an arch from one foot to the other. */
export const archLine = (w: number, spring: number, n = 14, rise = w / 2): [number, number][] => [[-w / 2, 0], ...Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = Math.PI - (i / n) * Math.PI; return [Math.cos(a) * (w / 2), spring + Math.sin(a) * rise]; }), [w / 2, 0]];

export function window_(b: Build, x: number, y: number, z: number, w: number, h: number, shut: number, light: number, box = true) {
  b.box('wood', 0x8a6240, x, y - 0.1, z, w + 0.24, h + 0.2, 0.12);
  b.box('pane', light, x, y, z + 0.03, w, h, 0.09);
  b.box('wood', 0xa87a4c, x, y, z + 0.07, 0.07, h, 0.06);
  b.box('wood', 0xa87a4c, x, y + h * 0.58, z + 0.07, w, 0.06, 0.06);
  if (shut) for (const s of [-1, 1]) {
    b.box('wood', shut, x + s * (w / 2 + 0.32), y - 0.04, z + 0.06, 0.5, h + 0.08, 0.07);
    b.box('wood', shut, x + s * (w / 2 + 0.32), y + h * 0.45, z + 0.11, 0.5, 0.1, 0.04);
  }
  if (box) {
    b.box('wood', 0x9c6f43, x, y - 0.42, z + 0.22, w + 0.2, 0.26, 0.32);
    for (let i = 0; i < 16; i++) b.leaf(V(x + b.r(-w / 2, w / 2), y - 0.1 + b.r(-0.2, 0.1), z + 0.3 + b.r(-0.05, 0.12)), V(0, 0.6, 1).normalize(), b.r(0.16, 0.25), i % 3 ? GREEN : BLOOM);
  }
}

export function door(b: Build, x: number, z: number, paint: number, w = 1.3, h = 2.3) {
  const n = 10, line = archLine(w, h - w / 2, n).map(([a, y]) => V(x + a, y, z + 0.06));
  b.sweep('wood', 0x8a6240, line, 0.24, 0.16, { side: [0, 0, 1] });
  const pts = archLine(w - 0.1, h - w / 2, n);
  b.grid('wood', paint, 1, pts.length - 1, (u, v) => { const [a, y] = pts[Math.round(v * (pts.length - 1))]; return V(x + (u - 0.0) * a * 1, y, z + 0.05); }, (u, v) => [v * 3, u * w]);
  b.lathe('copper', 0xc98a4a, x + w * 0.28, z + 0.12, [[0, 1.1], [0.05, 1.1], [0.05, 1.02], [0, 1.02]], 10);
  b.box('stone', 0xb9b09c, x, 0, z + 0.45, w + 0.7, 0.16, 0.9);
  lamp(b, x + w / 2 + 0.45, 2.05, z + 0.2);
}
export function lamp(b: Build, x: number, y: number, z: number, r = 0.13) {
  b.rod('metal', 0x3b4046, [x, y + 0.34, z - 0.2], [x, y + 0.3, z], 0.025, 6);
  b.lathe('copper', 0xb87a45, x, z, [[0, y + 0.32], [r * 1.5, y + 0.16]], 12);
  b.lathe('glow', 0xffc878, x, z, [[0, y + 0.17], [r, y + 0.12], [r * 1.05, y], [r * 0.6, y - 0.1], [0, y - 0.12]], 12);
}
/** A lamp on a bent post beside a path. */
export function post(b: Build, x: number, y: number, z: number, turn = 0) {
  b.put(x, y, z, turn, () => {
    b.tube('wood', 0x9a6d42, [V(0, 0), V(0, 1.8), V(0.05, 2.7), V(0.35, 3.2), V(0.8, 3.25)], 0.075, 8, (t) => 1.3 - t * 0.6);
    b.lathe('copper', 0xb87a45, 0.8, 0, [[0, 3.24], [0.34, 3.02]], 16);
    b.lathe('glow', 0xffd08a, 0.8, 0, [[0.2, 3.04], [0.17, 2.9], [0, 2.86]], 14);
  });
}

export interface HouseOptions { wall?: number; roof?: number; kind?: Kind; shut?: number; door?: number; levels?: number; top?: 'solar' | 'meadow' | 'plain'; light?: number; balcony?: boolean; high?: number; base?: number; front?: boolean }

/** A family house: lime-washed walls, timber frame, and a roof bent like a leaf that reaches out over the front. */
export function house(b: Build, x: number, y: number, z: number, turn: number, w: number, d: number, o: HouseOptions = {}) {
  const { wall = 0xf0e6d2, roof = 0x9a5c3e, kind = 'shingle', shut = 0x3f7f86, levels = 2, top = 'plain', light = 0xffcf8a, balcony = levels > 1, high = 2.9, base = 0xa59c8a } = o;
  b.put(x, y, z, turn, () => {
    const h = levels * high, X = w / 2, Z = d / 2;
    b.box('stone', base, 0, 0, 0, w + 0.3, 0.55, d + 0.3);
    b.box('plaster', wall, 0, 0.5, 0, w, h - 0.5, d);
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.box('wood', 0x9c6f43, s * X, 0.5, t * Z, 0.3, h - 0.5, 0.3);
    for (let l = 1; l <= levels; l++) for (const t of [-1, 1]) b.box('wood', 0x9c6f43, 0, l * high - 0.2, t * (Z + 0.02), w, 0.24, 0.16);
    // The roof: a bent sheet over curved rafters, higher at the back
    const rise = d * 0.34, over = 1.0;
    const curve = (v: number) => { const q = v * 2 - 1, zz = q * (Z + over); return V(0, h + 0.1 + rise * (1 - Math.abs(q) ** 2.3) * (1 - 0.18 * q) - Math.max(0, Math.abs(q) - 0.8) * 0.6, zz); };
    const sheet = (k: Kind, c: number, up: number, a0: number, a1: number, v0: number, v1: number, nv = 18) => b.grid(k, c, 1, nv, (u, v) => { const p = curve(v0 + (v1 - v0) * v); return V((X + 0.75) * (a0 + (a1 - a0) * u), p.y + up, -p.z); }, (u, v) => [(a1 - a0) * u * (X + 0.75), v * (v1 - v0) * (d + rise + over * 2)]);
    if (top === 'meadow') {
      sheet('bush', 0x7d9f42, 0.42, -0.97, 0.97, 0.03, 0.97);
      b.tufts(Math.round(w * d * 3.2), () => { const p = curve(b.r(0.05, 0.95)); return [b.r(-X - 0.5, X + 0.5), p.y + 0.4, -p.z]; }, [0x8db04c, 0x6f9a3c, 0xa8b85a, 0xc9b04e], 0.42);
      for (let i = 0; i < w * 3; i++) { const p = curve(b.r(0.1, 0.9)); b.leaf(V(b.r(-X, X), p.y + 0.62, -p.z), V(0, 1), 0.17, BLOOM); }
    } else sheet(kind, roof, 0.24, -1, 1, 0, 1);
    sheet('wood', 0xb98650, 0, -1, 1, 0, 1);
    const n = Math.max(2, Math.round(w / 1.6));
    for (let i = 0; i <= n; i++) { const X2 = -X - 0.6 + ((w + 1.2) * i) / n; b.sweep('wood', i % n ? 0xa87a4c : 0x8a5f3a, Array.from({ length: 17 }, (_, k) => { const p = curve(k / 16); return V(X2, p.y - (i % n ? 0.16 : 0.02), p.z); }), i % n ? 0.14 : 0.2, i % n ? 0.2 : 0.5, { side: [1, 0, 0] }); }
    for (const s of [-1, 1]) b.grid('plaster', wall, 14, 1, (u, v) => { const p = curve((Z * 2 * u + over) / (2 * (Z + over))); return V(s * (X - 0.02), h - 0.2 + (p.y - h + 0.2) * v, p.z); }, (u, v) => [u * d, v * 2]);
    if (top === 'solar') {
      const a = Math.floor((w - 0.6) / 2.6) * 2.6, v0 = 0.55, len = (d + rise) * 0.42;
      b.grid('solar', 0x1c3f78, 1, 10, (u, v) => { const p = curve(1 - (v0 + 0.36 * v)); return V((u - 0.5) * a, p.y + 0.34, -p.z); }, (u, v) => [u * a, v * Math.round(len / 2.08) * 2.08]);
    }
    if (o.front === false) return;
    // Front: a door, windows, and a balcony with somebody's washing
    const spots = Math.max(2, Math.floor(w / 2.7)), gap = w / spots, dx = Math.floor(spots / 2);
    for (let l = 0; l < levels; l++) for (let i = 0; i < spots; i++) {
      const X2 = -X + gap * (i + 0.5), Y = l * high + 1.15;
      if (l === 0 && i === dx) { door(b, X2, Z, o.door ?? shut); continue; }
      window_(b, X2, Y, Z + 0.02, 1.05, 1.25, shut, b.rnd() < 0.75 ? light : 0x9fb8bd, l === 0 || !balcony);
    }
    for (const s of [-1, 1]) for (let l = 0; l < levels; l++) b.put(0, 0, 0, (s * Math.PI) / 2, () => window_(b, 0, l * high + 1.15, X + 0.02, 1.05, 1.25, shut, b.rnd() < 0.6 ? light : 0x9fb8bd, b.rnd() < 0.5));
    b.put(0, 0, 0, Math.PI, () => { for (let l = 0; l < levels; l++) for (let i = 0; i < spots; i++) if (b.rnd() < 0.8) window_(b, -X + gap * (i + 0.5), l * high + 1.2, Z + 0.02, 1.05, 1.2, shut, b.rnd() < 0.6 ? light : 0x9fb8bd, b.rnd() < 0.4); });
    if (balcony) {
      const Y = high;
      b.box('deck', 0xb08a60, 0, Y - 0.05, Z + 0.75, w - 0.2, 0.14, 1.5);
      for (let i = 0; i <= 4; i++) b.sweep('wood', 0x8a5f3a, [V(-X + 0.3 + ((w - 0.6) * i) / 4, Y - 0.9, Z), V(-X + 0.3 + ((w - 0.6) * i) / 4, Y - 0.35, Z + 0.4), V(-X + 0.3 + ((w - 0.6) * i) / 4, Y - 0.08, Z + 1.3)], 0.14, 0.14, { side: [1, 0, 0] });
      for (const yy of [0.5, 0.98]) b.box('wood', 0xa87a4c, 0, Y + yy, Z + 1.42, w - 0.2, 0.09, 0.09);
      for (let i = 0; i <= w * 2; i++) b.box('wood', 0xb98650, -X + 0.12 + (i * (w - 0.24)) / Math.floor(w * 2), Y, Z + 1.42, 0.06, 1, 0.06);
      b.trail([-X + 0.2, Y + 0.55, Z + 1.5], [b.r(-0.1, 0.5) * w, Y + 0.55, Z + 1.5], [0, 0, 1], 0.9, GREEN, 0.8, BLOOM);
    }
  });
}

/** A round clay house under a dome, with a scoop on top that catches the wind. */
export function clayHouse(b: Build, x: number, y: number, z: number, turn: number, r: number, o: HouseOptions = {}) {
  const { wall = 0xe0a878, roof = 0xf0e2c8, shut = 0x2f8f8a, light = 0xffcf8a, levels = 1 } = o;
  b.put(x, y, z, turn, () => {
    const h = 2.7 * levels + 0.3, up = r * 0.78;
    b.arc('stone', 0xb29a7c, 0, 0, 0, r + 0.18, 0, 0.5);
    b.lathe('earth', wall, 0, 0, [[r + 0.08, 0.5], [r, h], [r + 0.28, h + 0.05], [r + 0.28, h + 0.3], [r - 0.1, h + 0.34]], 56);
    const dome: [number, number][] = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * (Math.PI / 2 - 0.13); return [Math.cos(a) * (r - 0.1), h + 0.3 + Math.sin(a) * up]; });
    b.lathe(o.kind ?? 'tile', roof, 0, 0, dome, 56);
    const Y = h + 0.3 + up;
    b.lathe('copper', 0xc07c48, 0, 0, [[0.62, Y - 0.25], [0.5, Y + 0.7], [0.78, Y + 0.95]], 24);
    b.put(0, Y + 1, 0, 0.7, () => b.grid('copper', 0xc98a50, 12, 8, (u, v) => { const a = u * Math.PI - Math.PI / 2, q = v * 1.45; return V(Math.cos(q) * Math.sin(a) * 0.85, Math.sin(q) * 0.95, Math.cos(q) * Math.cos(a) * 0.85); }, (u, v) => [u * 3, v * 1.5]));
    const at = (a: number, f: () => void) => b.put(0, 0, 0, a, f);
    at(0, () => { b.box('earth', wall, 0, 0, r - 0.35, 2.1, 2.75, 0.9); b.arc('tile', shut, 0, 0, 0, 0, 0, 0.01); door(b, 0, r + 0.12, o.door ?? shut); });
    for (let l = 0; l < levels; l++) for (const a of [0.85, -0.85, 1.7, -1.7, ...(l ? [0] : []), 2.6]) at(a, () => {
      b.box('plaster', roof, 0, l * 2.7 + 1.0, r - 0.12, 1.5, 1.6, 0.3);
      window_(b, 0, l * 2.7 + 1.2, r + 0.05, 0.9, 1.15, 0, b.rnd() < 0.7 ? light : 0x9fb8bd, true);
    });
  });
}

/** A round vault door, wide open on its hinge, with the lit passage behind. */
export function vaultDoor(b: Build, x: number, y: number, z: number, turn: number, r: number, accent = 0xe2703a, lit = 0xcdf5e6) {
  b.put(x, y, z, turn, () => {
    // A plate round the opening, square outside and round inside
    const plate = r + 2.6;
    b.grid('ceramic', 0xe4dccb, 96, 1, (u, v) => { const a = u * TAU, c = Math.cos(a), s = Math.sin(a), sq = plate / Math.max(Math.abs(c), Math.abs(s)), q = r + 0.3 + (sq - r - 0.3) * v; return V(c * q, Math.max(-0.6, r + s * q), 0); }, (u, v) => { const a = u * TAU, q = r + 0.3 + (plate / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) - r - 0.3) * v; return [Math.cos(a) * q, Math.sin(a) * q]; }, true);
    const ring = (kind: Kind, c: number, r0: number, r1: number, z0: number, z1: number) => {
      for (const [q0, q1, zz0, zz1] of [[r1, r1, z0, z1], [r1, r0, z1, z1], [r0, r0, z1, z0]]) b.grid(kind, c, 72, 1, (u, v) => { const a = u * TAU, q = q0 + (q1 - q0) * v; return V(Math.cos(a) * q, r + Math.sin(a) * q, zz0 + (zz1 - zz0) * v); }, (u, v) => [u * TAU * r, v * (Math.abs(q1 - q0) + Math.abs(zz1 - zz0))], true);
    };
    ring('ceramic', 0xece6d8, r, r + 1.5, -0.5, 0.9);
    ring('copper', 0xc07c48, r - 0.25, r + 0.35, -3, 1.05);
    ring('metal', 0x4b545c, r - 0.05, r + 0.1, -7, 0.4);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; b.put(Math.cos(a) * (r + 0.95), r + Math.sin(a) * (r + 0.95), 0.9, 0, () => b.tube('metal', 0x5d666e, [V(0, 0, 0), V(0, 0, 0.14)], 0.17, 6)); }
    // The passage: drawers on both sides and light at its end
    for (const zz of [-1.5, -3.5, -5.5]) ring('glow', lit, r - 0.35, r - 0.22, zz, zz + 0.12);
    b.box('screen', 0x86e6cc, 0, 0.2, -7.1, r * 2, r * 2, 0.1);
    b.box('ceramic', 0xe9e4d6, 0, 0, -3, r * 1.4, 0.5, 9);
    for (const s of [-1, 1]) drawers(b, s * (r - 0.75), 0.5, -3.6, (-s * Math.PI) / 2, 6, r * 1.25, accent);
    // The door leaf, swung aside
    b.put(r + 1.3, r, 1.1, -1.15, () => {
      const disc = (k: Kind, c: number, line: [number, number][]) => { for (let i = 1; i < line.length; i++) b.grid(k, c, 64, 1, (u, v) => { const a = u * TAU, q = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * v; return V(r + Math.cos(a) * q, Math.sin(a) * q, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * v); }, (u, v) => [u * TAU * r, v * Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])], true); };
      disc('ceramic', 0xf2ece0, [[r - 0.35, 0], [r - 0.35, 1.0], [r * 0.72, 1.15], [r * 0.7, 0.95], [0, 0.95]]);
      disc('metal', 0x5a646c, [[r - 0.35, 0], [r - 0.7, -0.35], [0, -0.35]]);
      disc('plaster', accent, [[r * 0.72, 1.17], [r * 0.6, 1.17]]);
      // A seed with two leaves, the sign of the place
      b.grid('copper', 0xd08a4c, 24, 1, (u, v) => { const a = u * TAU; return V(r + Math.cos(a) * v * r * 0.2 * (1 - 0.35 * Math.sin(a)), Math.sin(a) * v * r * 0.3 - r * 0.12, 1.0); }, (u, v) => [u, v], true);
      for (const s of [-1, 1]) b.grid('plaster', 0x5f9a4a, 10, 4, (u, v) => { const w = Math.max(0.05, Math.sin(u * Math.PI)) * (v - 0.5) * r * 0.24; return V(r + s * (u * r * 0.4 - w * 0.4), r * 0.18 + u * r * 0.26 + w, 1.0); }, (u, v) => [u, v]);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; b.put(0, 0, 0, 0, () => b.tube('metal', 0xaab2b8, [V(r + Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, -0.6), V(r + Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, 0.1)], 0.2, 10)); }
    });
    for (const s of [-1, 1]) b.rod('metal', 0x4b545c, [r + 1.3, r + s * r * 0.45, 0.3], [r + 1.3, r + s * r * 0.45 + 1, 0.3], 0.3, 12);
  });
}

/** A wall of labelled drawers, a few pulled out. Stands at x, y, z and faces +z when turn is 0. */
export function drawers(b: Build, x: number, y: number, z: number, turn: number, w: number, h: number, accent = 0xe2703a) {
  b.put(x, y, z, turn, () => {
    b.box('wood', 0xa87a4c, 0, 0, -0.25, w + 0.2, h + 0.15, 0.5);
    const cw = 0.62, ch = 0.46;
    for (let i = 0; i < Math.floor(w / cw); i++) for (let j = 0; j < Math.floor(h / ch); j++) {
      const out = b.rnd() < 0.05 ? b.r(0.25, 0.5) : 0.05, X = -w / 2 + cw * (i + 0.5), Y = 0.08 + ch * j;
      b.box('plaster', b.pick([0xf0e8d6, 0xe8dcc2, 0xdfe6da]), X, Y, out / 2, cw - 0.07, ch - 0.07, out);
      b.box('plaster', b.pick([accent, 0x5f9a4a, 0x3f7f86, 0xe0b040]), X, Y + 0.24, out + 0.01, 0.26, 0.07, 0.02);
      b.box('copper', 0xc98a4a, X, Y + 0.1, out + 0.03, 0.14, 0.05, 0.05);
    }
  });
}

/** Washing between two posts. */
export function washing(b: Build, from: P, to: P, sag = 0.35) {
  const A = V(...from), B = V(...to), w = A.distanceTo(B), at = (t: number) => A.clone().lerp(B, t).add(V(0, -sag * 4 * t * (1 - t)));
  b.tube('metal', 0xd8d2c4, Array.from({ length: 13 }, (_, i) => at(i / 12)), 0.018, 5);
  const dir = B.clone().sub(A).setY(0).normalize();
  for (let s = 0.5; s < w - 0.9; ) {
    const c = b.pick([0xf4efe4, 0xe2703a, 0x5b93a8, 0xf0c04c, 0xf4efe4, 0xd98aa0, 0x6d9a6a]), l = b.r(0.55, 1.2), h = b.r(0.6, 1.25), ph = b.rnd() * 6;
    b.grid('plaster', c, 6, 5, (u, v) => at((s + u * l) / w).addScaledVector(V(-dir.z, 0, dir.x), Math.sin(u * 5 + ph + v) * 0.09 * v + v * 0.1).add(V(0, -v * h)), (u, v) => [u * l, v * h]);
    s += l + b.r(0.12, 0.4);
  }
}

export function bench(b: Build, x: number, y: number, z: number, turn = 0) {
  b.put(x, y, z, turn, () => {
    for (const s of [-0.8, 0.8]) b.sweep('metal', 0x46525a, [V(s, 0, 0.35), V(s, 0.42, 0.3), V(s, 0.45, -0.2), V(s, 0.95, -0.36)], 0.08, 0.06, { side: [1, 0, 0] });
    for (let i = 0; i < 4; i++) b.box('wood', 0xc08c55, 0, 0.45, 0.27 - i * 0.15, 2.1, 0.06, 0.12);
    for (let i = 0; i < 3; i++) b.box('wood', 0xc08c55, 0, 0.6 + i * 0.15, -0.26 - i * 0.045, 2.1, 0.11, 0.05);
  });
}

/** A market stall under a bent cloth, with the morning's harvest on it. */
export function stall(b: Build, x: number, y: number, z: number, turn: number, color: number, w = 3.6) {
  b.put(x, y, z, turn, () => {
    const X = w / 2;
    for (const [px, pz, h] of [[-X, 1, 2.5], [X, 1, 2.5], [-X, -1, 3], [X, -1, 3]]) b.rod('wood', 0x9c6f43, [px, 0, pz], [px, h, pz], 0.06, 7);
    b.grid('cloth', color, 14, 6, (u, v) => V((u - 0.5) * (w + 0.7), 3.02 - v * 0.62 - Math.sin(v * Math.PI) * 0.16 + Math.cos((u - 0.5) * Math.PI * 2) * 0.05, -1.15 + v * 2.7), (u, v) => [u * (w + 0.7), v * 2.8]);
    b.grid('cloth', color, 28, 1, (u, v) => V((u - 0.5) * (w + 0.7), 2.4 - v * (0.24 + 0.09 * Math.abs(Math.sin(u * 22))), 1.56), (u, v) => [u * (w + 0.7), v * 0.3]);
    b.box('wood', 0xb98650, 0, 0, 0.55, w, 0.85, 0.9);
    b.box('wood', 0xd2a064, 0, 0.85, 0.6, w + 0.2, 0.08, 1.2);
    for (let i = 0; i < Math.floor(w / 0.85); i++) b.put(-X + 0.5 + i * 0.85, 0.93, 0.62, 0, () => b.crate(0, 0, 0, b.r(-0.1, 0.1), 0.72, b.pick([[0xe8842e], [0xd8402c], [0x7fae3f], [0xf0c040], [0x7d3f6a]])), 1, 0.12);
  });
}

/** A cable-car cabin hanging from its rope at 0,0,0. */
export function cabin(b: Build, x: number, y: number, z: number, turn: number, color = 0xe2703a, light = 0xffcf8a) {
  b.put(x, y, z, turn, () => {
    for (const s of [-0.7, 0.7]) b.tube('metal', 0x3b4046, [V(-0.14, 0, s), V(0.14, 0, s)], 0.22, 14);
    b.sweep('metal', 0x4b545c, [V(0, -0.1, -0.9), V(0, -0.1, 0.9)], 0.14, 0.18);
    b.sweep('metal', 0x4b545c, [V(0, -0.1, 0), V(0.35, -0.8, 0), V(0, -1.7, 0)], 0.14, 0.2, { side: [0, 0, 1] });
    const body = (k: Kind, c: number, y0: number, y1: number, g0: number, g1: number, e = 0) => b.grid(k, c, 40, 6, (u, v) => { const a = u * TAU, q = 0.5, g = g0 + (g1 - g0) * Math.sin(v * 1.57), cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** q, cz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** q; return V(cx * (1.15 * g + e), y0 + (y1 - y0) * v, cz * (1.75 * g + e)); }, (u, v) => [u * 9, v * (y1 - y0)], true);
    body('plaster', color, -3.0, -3.9, 1, 0.8);
    body('pane', light, -3.0, -2.1, 1, 0.96, -0.02);
    body('plaster', 0xf2ede0, -2.1, -1.65, 0.98, 0.35, 0.05);
    b.grid('metal', 0x3b4046, 24, 1, (u, v) => { const a = u * TAU; return V(Math.cos(a) * 1.1 * v, -3.9, Math.sin(a) * 1.6 * v); }, (u, v) => [u, v], true);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.3, cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5, cz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5; b.box('plaster', 0xf2ede0, cx * 1.14, -3.05, cz * 1.74, 0.1, 1.0, 0.1); }
  });
}
export const rope = (b: Build, from: P, to: P, sag: number, r = 0.05) => {
  const at = (t: number) => V(...from).lerp(V(...to), t).add(V(0, -sag * 4 * t * (1 - t)));
  b.tube('metal', 0x2d3238, Array.from({ length: 25 }, (_, i) => at(i / 24)), r, 6);
  return at;
};

/** A water wheel turning around x. */
export function wheel(b: Build, x: number, y: number, z: number, turn: number, r: number, w = 1.6) {
  b.put(x, y, z, turn, () => {
    for (const s of [-1, 1]) {
      const X = (s * w) / 2, ring = (q: number, t: number, c: number) => b.sweep('wood', c, Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * TAU; return V(X, Math.cos(a) * q, Math.sin(a) * q); }), 0.16, t, { side: [1, 0, 0], closed: true });
      ring(r, 0.42, 0xb98650);
      ring(r * 0.55, 0.22, 0xa87a4c);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.beam('wood', 0xa87a4c, [X, Math.cos(a) * 0.4, Math.sin(a) * 0.4], [X, Math.cos(a) * r, Math.sin(a) * r], 0.14, 0.2); }
    }
    b.tube('copper', 0xc07c48, [V(-w * 0.9, 0, 0), V(w * 0.9, 0, 0)], 0.42, 20);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, u = V(0, Math.cos(a), Math.sin(a)), t = V(0, -Math.sin(a), Math.cos(a)); b.sweep('wood', i % 7 ? 0xc08c55 : 0xe8b878, [u.clone().multiplyScalar(r - 0.75), u.clone().multiplyScalar(r - 0.1).addScaledVector(t, 0.35)], w, 0.08, { side: [1, 0, 0] }); }
  });
}

/** Rock that grows in upright columns, as some mountains do. Its face is flat at z = 0, give or take a hand, and it lies behind that. */
export function columns(b: Build, x: number, y: number, z: number, turn: number, w: number, h: number, deep: number, color = 0x8b867e, step = 0.7, size = 1.35, stubs = true) {
  b.put(x, y, z, turn, () => {
    const rows = Math.max(1, Math.round(deep / (size * 0.87)));
    const one = (X: number, Z: number, q: number, top: number, spin: number, front: boolean) => {
      const c = new THREE.Color(color).multiplyScalar(0.78 + b.rnd() * 0.42).getHex(), id = Math.floor(b.rnd() * 900) * 40;
      const n = b.rnd() < 0.25 ? 5 : 6, pts = Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * TAU + spin; return [X + Math.cos(a) * q, Z + Math.sin(a) * q] as [number, number]; });
      for (let k = 0; k < n; k++) { if (!front && Math.sin(((k + 0.5) / n) * TAU + spin) < 0.1) continue; b.grid('rock', c, 1, 1, (u, v) => V(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * (1 - u), v * top, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * (1 - u)), (u, v) => [u * q + id, v * top]); }
      b.grid('rock', c, n, 1, (u, v) => { const a = u * TAU + spin; return V(X + Math.cos(a) * q * v, top + 0.08 * (1 - v), Z + Math.sin(a) * q * v); }, (u, v) => [u + id, v]);
    };
    for (let r = 0; r < rows; r++) for (let X = -w / 2 + (r % 2) * size * 0.45; X <= w / 2 + 0.05; ) {
      const own = size * b.r(0.78, 1.2), low = r === 0 ? (b.rnd() < 0.35 ? b.r(0.4, 1.7) * step : 0) : stubs ? 0.45 : b.r(0, 0.5) * step;
      one(X, -size * (0.5 + r * 0.87) + (r ? 0 : b.r(-0.16, 0.1)), own * 0.62, h - low - b.r(0, 0.1), b.rnd(), r === 0);
      X += own;
    }
    // Broken ends at the foot, in twos and threes, to step up on
    if (stubs && h > 4) for (let X = -w / 2 + b.r(1, 4); X < w / 2 - 1.5; X += b.r(4, 11)) for (let k = 0; k < b.r(2, 4); k++) one(X + k * size * 0.85, size * b.r(0.25, 0.5), size * b.r(0.42, 0.58), b.r(0.45, 1.5), b.rnd(), true);
  });
}

/** Steps up along -z from 0,0,0. */
export function stairs(b: Build, x: number, y: number, z: number, turn: number, w: number, up: number, color = 0xb9b09c, rail = true) {
  b.put(x, y, z, turn, () => {
    const n = Math.round(up / 0.5), run = 0.8;
    for (let i = 0; i < n; i++) b.box('stone', color, 0, 0, -run * (i + 0.5), w, 0.5 * (i + 1), run);
    if (rail) for (const s of [-1, 1]) {
      const X = s * (w / 2 - 0.12);
      b.beam('wood', 0xa87a4c, [X, 1.3, 0], [X, up + 1.0, -run * n], 0.1, 0.12);
      for (let i = 0; i <= n; i += 3) b.box('wood', 0x9c6f43, X, 0.5 * i, -run * (i + 0.5), 0.12, 1.4, 0.12);
    }
  });
}

/** A handrail with posts along a line, for terrace edges. */
export function rail(b: Build, from: P, to: P, green = 0.6) {
  const A = V(...from), B = V(...to), w = A.distanceTo(B), n = Math.max(1, Math.round(w / 2));
  for (let i = 0; i <= n; i++) { const p = A.clone().lerp(B, i / n); b.box('wood', 0x9c6f43, p.x, p.y, p.z, 0.14, 1.05, 0.14); }
  for (const h of [0.5, 1.0]) b.beam('wood', 0xb98650, [A.x, A.y + h, A.z], [B.x, B.y + h, B.z], 0.09, 0.11);
  if (green && b.rnd() < green) { const t = b.r(0, 0.5), out = B.clone().sub(A).normalize(), s = A.clone().lerp(B, t), e = A.clone().lerp(B, Math.min(1, t + 0.45)); b.trail([s.x, s.y + 0.1, s.z], [e.x, e.y + 0.1, e.z], [-out.z, 0, out.x], 1.6, GREEN, 0.8, BLOOM); }
}

/** A long glasshouse on bent timber ribs, along x. */
export function glasshouse(b: Build, x: number, y: number, z: number, turn: number, long: number, r: number, crops = CROPS, tall = r * 1.05) {
  b.put(x, y, z, turn, () => {
    const n = Math.round(long / 2.4), line = (q = r, h = tall) => Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI; return V(0, 0.6 + Math.sin(a) ** 0.85 * h, Math.cos(a) * q); });
    for (const s of [-1, 1]) b.box('ceramic', 0xece6d8, 0, 0, s * r, long + 0.4, 0.6, 0.4);
    for (let i = 0; i <= n; i++) b.sweep('wood', i % n ? 0xc08c55 : 0xa87a4c, line().map((p) => p.clone().setX(-long / 2 + (long * i) / n)), i % n ? 0.16 : 0.3, i % n ? 0.26 : 0.4, { side: [1, 0, 0] });
    for (const k of [4, 8, 12, 16, 20]) { const p = line()[k]; b.beam('wood', 0xb98650, [-long / 2, p.y, p.z], [long / 2, p.y, p.z], 0.1, 0.12); }
    const l2 = line(r - 0.06, tall - 0.06);
    b.grid('glass', 0xd8f4ee, 1, 24, (u, v) => l2[Math.round(v * 24)].clone().setX((u - 0.5) * long), (u, v) => [u * long, v * r * 3]);
    for (const s of [-0.5, 0.5]) { b.box('wood', 0x9c6f43, 0, 0, s * r, long - 1.5, 0.5, r * 0.62); b.box('soil', 0x5a3f2a, 0, 0.45, s * r, long - 1.7, 0.08, r * 0.56); b.rows(0, 0.52, s * r, long - 2, r * 0.56, crops, 0.62); }
    for (const [i, s] of [[0, -1], [n, 1]]) { void i; const X = (s * long) / 2; for (const zz of [-0.5, 0.5]) b.beam('wood', 0xa87a4c, [X, 0, zz * r * 0.7], [X, 0.6 + tall * 0.86, zz * r * 0.7], 0.14, 0.14); }
  });
}

/** A row of arches: a viaduct or an aqueduct along x, its middle at 0. `top` is what lies on it. */
export function arcade(b: Build, x: number, y: number, z: number, turn: number, bays: number, bay: number, h: number, thick: number, o: { kind?: Kind; color?: number; pier?: number; fill?: 'gate' | 'none'; spring?: number } = {}) {
  const { kind = 'stone', color = 0xc4baa4, pier = bay * 0.26, fill = 'none' } = o;
  b.put(x, y, z, turn, () => {
    const w = bay - pier, spring = o.spring ?? Math.max(0.5, h - w / 2 - 1.4), line = archLine(w, spring, 18), L = bays * bay;
    for (let i = 0; i < bays; i++) {
      const X = -L / 2 + bay * (i + 0.5);
      for (const s of [-1, 1]) {
        b.grid(kind, color, line.length - 1, 1, (u, v) => { const [a, yy] = line[Math.round(u * (line.length - 1))]; return V(X + a * s, yy + (h - yy) * v, (s * thick) / 2); }, (u, v) => { const [a, yy] = line[Math.round(u * (line.length - 1))]; return [X + a, yy + (h - yy) * v]; });
        b.box(kind, color, X + (s * (bay + w)) / 4, 0, 0, pier / 2, h, thick);
      }
      b.grid(kind, color, 1, line.length - 1, (u, v) => { const [a, yy] = line[Math.round(v * (line.length - 1))]; return V(X + a, yy, (u - 0.5) * thick); }, (u, v) => [v * w * 2, u * thick]);
      b.sweep(kind, 0xe0d6bf, line.map(([a, yy]) => V(X + a * 1.04, yy * 1.02, thick / 2)), 0.5, 0.2, { side: [0, 0, 1] });
      if (fill === 'gate') {
        for (let k = -4; k <= 4; k++) { const a = (k / 4.6) * (w / 2), top = spring + Math.sqrt(Math.max(0, (w / 2) ** 2 - a * a)); b.box('wood', k % 2 ? 0x9c6f43 : 0xb98650, X + a, 0, 0, w / 11, top, 0.16); }
        for (const yy of [0.7, spring]) b.box('wood', 0x8a5f3a, X, yy, 0, w, 0.24, 0.24);
      }
    }
    b.box(kind, 0xe0d6bf, 0, h, 0, L + 0.3, 0.35, thick + 0.5);
  });
}

/** A garden bed with a wooden edge. */
export function bed(b: Build, x: number, y: number, z: number, w: number, d: number, turn = 0, crops = CROPS, edge = 0x9c6f43) {
  b.put(x, y, z, turn, () => {
    for (const s of [-1, 1]) { b.box('wood', edge, 0, 0, (s * d) / 2, w, 0.42, 0.12); b.box('wood', edge, (s * w) / 2, 0, 0, 0.12, 0.42, d); }
    b.box('soil', 0x5a3f2a, 0, 0, 0, w - 0.1, 0.32, d - 0.1);
    b.rows(0, 0.32, 0, w - 0.4, d - 0.3, crops, 0.7);
  });
}

/** A small carrier that does the rounds by itself: flat, on six wheels, with whatever is being moved on top. */
export function rover(b: Build, x: number, y: number, z: number, turn: number, color = 0xe2703a, load: 'crate' | 'pots' | 'none' = 'crate') {
  b.put(x, y, z, turn, () => {
    for (const s of [-1, 1]) for (const k of [-0.75, 0, 0.75]) b.tube('metal', 0x2f353b, [V(s * 0.52, 0.27, k), V(s * 0.74, 0.27, k)], 0.27, 16);
    b.box('plaster', 0xf2ede0, 0, 0.3, 0, 1.1, 0.36, 2.1);
    b.box('plaster', color, 0, 0.6, 0, 1.24, 0.1, 2.2);
    b.box('screen', 0x7de3c8, 0, 0.36, 1.06, 0.66, 0.2, 0.03);
    b.tube('metal', 0x3b4046, [V(-0.45, 0.7, -0.9), V(-0.45, 1.75, -0.9)], 0.03, 6);
    b.lathe('glow', 0xffb347, -0.45, -0.9, [[0, 1.86], [0.07, 1.8], [0, 1.74]], 10);
    if (load === 'crate') { b.crate(0, 0.7, 0.45, 0, 0.9); b.crate(0, 0.7, -0.45, 0, 0.9); }
    if (load === 'pots') for (const s of [-0.28, 0.28]) for (const k of [-0.6, 0, 0.6]) { b.lathe('plaster', 0xc9714a, s, k, [[0.15, 0.7], [0.21, 1.0], [0.18, 1.0]], 14); b.crown(s, 1.22, k, 0.24, 0.24, GREEN, 0.17, 26); }
  });
}
/** A stake beside a bed that says how wet the soil is and what grows here. */
export function stake(b: Build, x: number, y: number, z: number, turn = 0) {
  b.put(x, y, z, turn, () => {
    b.box('wood', 0x9c6f43, 0, 0, 0, 0.09, 1.15, 0.09);
    b.put(0, 1.1, 0, 0, () => { b.box('plaster', 0xf2ede0, 0, 0, 0, 0.62, 0.42, 0.07); b.box('screen', 0x8df0a8, 0, 0.05, 0.03, 0.52, 0.32, 0.03); }, 1, -0.35);
  });
}
/** Pipes and cables along a wall, held by clips: where they go is meant to be seen. */
export function lines(b: Build, from: P, to: P, out: P, colors = [0xc07c48, 0x3f8f8a, 0x2d3238]) {
  const A = V(...from), B = V(...to), O = V(...out);
  colors.forEach((c, i) => { const d = V(0, -i * 0.2).addScaledVector(O, 0.14); b.tube(i ? 'metal' : 'copper', c, [A.clone().add(d), B.clone().add(d)], i ? 0.05 : 0.08, 8); });
  const n = Math.max(1, Math.round(A.distanceTo(B) / 2.4));
  for (let i = 0; i <= n; i++) { const p = A.clone().lerp(B, i / n); b.box('metal', 0x5d666e, p.x + O.x * 0.12, p.y - 0.52, p.z + O.z * 0.12, Math.abs(O.x) > 0.5 ? 0.2 : 0.1, 0.68, Math.abs(O.x) > 0.5 ? 0.1 : 0.2); }
}
/** A roof of cloth between posts, bent like a saddle. */
export function sail(b: Build, corners: [P, P, P, P], color: number, sag = 0.8) {
  const [a, c, d, e] = corners.map((q) => V(...q));
  b.grid('cloth', color, 16, 16, (u, v) => a.clone().lerp(c, u).lerp(e.clone().lerp(d, u), v).add(V(0, -sag * 4 * (u * (1 - u) + v * (1 - v)) * 0.5)), (u, v) => [u * a.distanceTo(c), v * a.distanceTo(e)]);
}
/** Rock in flat beds: blocks on blocks, each up to a hand and a half further back than the edge it is allowed to reach. */
export function layers(b: Build, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, color = 0xcbbfa6, top: Kind | null = 'turf', topColor = 0x7f9c4a) {
  const shade = () => new THREE.Color(color).multiplyScalar(b.r(0.8, 1.14)).getHex();
  b.box('layers', shade(), (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0 - 0.7, y1 - y0 - 0.06, z1 - z0 - 0.7);
  for (let y = y0; y < y1 - 0.01; ) {
    const h = Math.min(y1 - y, b.r(1.1, 3.4)), H = y + h > y1 - 0.6 ? y1 - y : h;
    const run = (a: number, e: number, put: (mid: number, w: number, back: number) => void) => { for (let q = a; q < e - 0.01; ) { let w = b.r(1.8, 6); if (q + w > e - 1.2) w = e - q; put(q + w / 2, w - 0.05, y + H >= y1 - 0.01 ? b.r(0, 0.08) : b.r(0, 0.34)); q += w; } };
    run(x0, x1, (m, w, k) => { b.box('layers', shade(), m, y, z1 - k - 0.3, w, H - 0.05, 0.6); });
    run(x0, x1, (m, w, k) => { b.box('layers', shade(), m, y, z0 + k + 0.3, w, H - 0.05, 0.6); });
    run(z0 + 0.3, z1 - 0.3, (m, w, k) => { b.box('layers', shade(), x1 - k - 0.3, y, m, 0.6, H - 0.05, w); });
    run(z0 + 0.3, z1 - 0.3, (m, w, k) => { b.box('layers', shade(), x0 + k + 0.3, y, m, 0.6, H - 0.05, w); });
    y += H;
  }
  if (top) b.box(top, topColor, (x0 + x1) / 2, y1 - 0.2, (z0 + z1) / 2, x1 - x0 - 0.9, 0.24, z1 - z0 - 0.9);
}
/** A tall clay tower with slots at its head that catches the wind and sends it down to cool the rooms. */
export function catcher(b: Build, x: number, y: number, z: number, tall: number, r = 1.8, color = 0xe2b88a, turn = 0.4) {
  b.put(x, y, z, turn, () => {
    b.lathe('earth', color, 0, 0, [[r * 1.25, 0], [r * 1.05, tall * 0.3], [r * 0.86, tall * 0.62], [r * 0.95, tall * 0.7], [r * 1.12, tall * 0.74]], 40);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; b.sweep('wood', 0x9c6f43, [V(Math.cos(a) * r * 1.05, tall * 0.74, Math.sin(a) * r * 1.05), V(Math.cos(a) * r * 1.22, tall * 0.84, Math.sin(a) * r * 1.22), V(Math.cos(a) * r * 0.9, tall * 0.95, Math.sin(a) * r * 0.9)], 0.16, 0.3); }
    b.lathe('metal', 0x39424a, 0, 0, [[r * 0.75, tall * 0.74], [r * 0.75, tall * 0.94]], 24);
    b.lathe('copper', 0xc07c48, 0, 0, [[r * 1.45, tall * 0.9], [r * 1.1, tall * 0.965], [r * 0.4, tall * 1.03], [0, tall * 1.12]], 40);
    for (const h of [0.2, 0.38, 0.55]) for (const a of [0, 2.1, 4.2]) b.put(0, 0, 0, a + h * 3, () => b.rod('wood', 0x8a5f3a, [0, tall * h, r * 0.7], [0, tall * h, r * 1.45], 0.07, 7));
  });
}
