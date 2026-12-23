import type * as THREE from 'three';
import { type Build, tinted, V, type Kind, type P } from '../parts/build.ts';
import { ridges, rough, smooth } from '../parts/height.ts';
import { archLine, BLOOM, CROPS, DEEP, GREEN, lamp, rover, SAGE, stake, wheel, window_ } from '../parts/town.ts';
import { within, newRound, type Round } from '../round.ts';
import type { Box, Built } from './kit.ts';
import * as M from './millring.ts';

/**
 * How the crater town looks. Every solid piece is drawn from the very numbers that stop people, so nothing is thicker or
 * thinner than it looks; faces that lie against something else are left out. What is added on top is flat, small or thin.
 */

const { PI } = Math, TAU = PI * 2;
/** Corners in a full circle. Rings round the middle share theirs, so no light shows between them. */
const around = (x: number, z: number, r: number) => (x === 0 && z === 0 && r > 6 ? (r > 25 ? 120 : 60) : Math.max(8, 4 * Math.ceil(PI / Math.sqrt(0.06 / Math.max(r, 0.1)) / 4)));
/** Turns +z of a thing so that it looks along a direction seen from above. */
const facing = (a: number) => PI / 2 - a;
const inward = (a: number) => facing(a + PI);

type Skin = (typeof M.SKINS)[number];
/** Tiles of the other half, so people know which side they are on. */
const OTHER = 0xc9603e;

/** What lies on top of the terraces, from the edge inwards: a paved walk, gardens, and a lane along the next wall. A function, because the layout loads after this file. */
const bandsAt = (): [y: number, cuts: [to: number, kind: Kind, hex: number][]][] => [
  [M.Y.low, [[44.4, 'slab', 0xc2a985], [51, 'turf', 0x8da650], [99, 'slab', 0xb89a78]]],
  [M.Y.high, [[56.6, 'slab', 0xc2a985], [99, 'turf', 0x86a045]]],
];

function solids(b: Build, boxes: Box[], firstTurned: number) {
  const list = boxes.map((q) => ({ ...q, r: q.round ? newRound(q.round) : null }));
  type Item = (typeof list)[number];
  const holds = (q: Item, x: number, y: number, z: number) =>
    y > q.min[1] && y < q.max[1] && x > q.min[0] && x < q.max[0] && z > q.min[2] && z < q.max[2] && (!q.r || within(q.r, x, z));
  list.forEach((q, index) => {
    const skin = M.SKINS[q.color], [x0, y0, z0] = q.min, [x1, y1, z1] = q.max;
    if (!skin) throw new Error(`no skin for ${q.color.toString(16)}`);
    if (skin.side === 'own') return;
    const hex = index >= firstTurned && q.color === M.TILE ? OTHER : q.color;
    const near = list.filter((o) => o !== q && o.min[0] < x1 + 0.1 && o.max[0] > x0 - 0.1 && o.min[1] < y1 + 0.1 && o.max[1] > y0 - 0.1 && o.min[2] < z1 + 0.1 && o.max[2] > z0 - 0.1 && M.SKINS[o.color].side !== 'own');
    const gone = (x: number, y: number, z: number) => y < 0 || near.some((o) => holds(o, x, y, z));
    const e = 0.02, T = [0.04, 0.35, 0.65, 0.96];
    if (!q.r) {
      const faces: [string, (u: number, v: number) => P][] = [
        ['f', (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z1 + e]], ['b', (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z0 - e]],
        ['r', (u, v) => [x1 + e, y0 + (y1 - y0) * v, z0 + (z1 - z0) * u]], ['l', (u, v) => [x0 - e, y0 + (y1 - y0) * v, z0 + (z1 - z0) * u]],
        ['t', (u, v) => [x0 + (x1 - x0) * u, y1 + e, z0 + (z1 - z0) * v]], ['u', (u, v) => [x0 + (x1 - x0) * u, y0 - e, z0 + (z1 - z0) * v]],
      ];
      const seen = faces.filter(([, f]) => !T.every((u) => T.every((v) => gone(...f(u, v))))).map(([n]) => n).join('');
      const [w, h, d, x, z] = [x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
      if (/[fbrl]/.test(seen)) b.box(skin.side, hex, x, y0, z, w, h, d, 0, 0, seen.replace(/[tu]/g, '') || '-');
      if (seen.includes('t')) b.box(skin.top ?? skin.side, skin.topHex ?? hex, x, y0, z, w, h, d, 0, 0, 't');
      if (seen.includes('u')) b.box(skin.under ?? skin.side, skin.underHex ?? hex, x, y0, z, w, h, d, 0, 0, 'u');
      return;
    }
    // Where a neighbour on the same circle begins or ends, a stretch can turn from hidden to seen
    const ends = near.flatMap((o) => (o.r && !o.r.full && o.r.x === q.r!.x && o.r.z === q.r!.z ? [o.r.a0, o.r.a1] : []));
    curved(b, q.r, y0, y1, hex, { ...skin, side: skin.side }, gone, ends);
  });
}

/** A round piece: its faces cut into short stretches, of which only those are drawn that someone can see. */
function curved(b: Build, r: Round, y0: number, y1: number, hex: number, skin: Skin & { side: Kind }, gone: (x: number, y: number, z: number) => boolean, ends: number[]) {
  const n = around(r.x, r.z, r.r1), step = TAU / n, marks = [r.a0, r.a1];
  for (let k = Math.floor(r.a0 / step) + 1; k * step < r.a1; k++) marks.push(k * step);
  for (const e of ends) for (const a of [e - TAU, e, e + TAU]) if (a > r.a0 && a < r.a1) marks.push(a);
  const cuts = marks.sort((a, c) => a - c).filter((a, i, l) => !i || a - l[i - 1] > 1e-5);
  const at = (a: number, q: number, y: number) => V(r.x + Math.cos(a) * q, y, r.z + Math.sin(a) * q);
  /** Stretches in a row that can be seen, never past a quarter of the arena, so what is behind the camera is not drawn. */
  const runs = (hidden: (a: number) => boolean, draw: (list: number[]) => void) => {
    let run: number[] = [];
    const end = () => { if (run.length) draw(run); run = []; };
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (hidden((cuts[i] + cuts[i + 1]) / 2)) { end(); continue; }
      if (r.x === 0 && r.z === 0 && Math.abs(cuts[i] / (PI / 2) - Math.round(cuts[i] / (PI / 2))) < 1e-6) end();
      if (!run.length) run.push(cuts[i]);
      run.push(cuts[i + 1]);
    }
    end();
  };
  const tall = y1 - y0;
  /** Places across a face, no more than a pace apart, so that a strip between two neighbours is not missed. */
  const across = (long: number) => { const k = Math.max(4, Math.ceil(long / 0.4)); return Array.from({ length: k }, (_, i) => 0.02 + (0.96 * i) / (k - 1)); };
  const up = across(tall), wide = across(r.r1 - r.r0);
  const wall = (q: number, out: number) => runs((a) => up.every((v) => { const p = at(a, q + out * 0.02, 0); return gone(p.x, y0 + tall * v, p.z); }), (list) => {
    const N = list.length - 1, a = (u: number) => list[out > 0 ? N - Math.round(u * N) : Math.round(u * N)];
    b.grid(skin.side, hex, N, 1, (u, v) => at(a(u), q, y0 + tall * v), (u, v) => [-out * a(u) * q, y0 + tall * v]);
  });
  if (r.r1 < 100) wall(r.r1, 1);
  if (r.r0 > 0) wall(r.r0, -1);
  const flat = (q0: number, q1: number, y: number, up: boolean, kind: Kind, c: number) => runs((a) => across(q1 - q0).every((v) => { const p = at(a, q0 + (q1 - q0) * v, 0); return gone(p.x, y + (up ? 0.02 : -0.02), p.z); }), (list) => {
    const N = list.length - 1, spot = (u: number, v: number) => at(list[Math.round(u * N)], up ? q0 + (q1 - q0) * v : q1 + (q0 - q1) * v, y);
    b.grid(kind, c, N, 1, spot, (u, v) => { const p = spot(u, v); return [p.x, p.z]; });
  });
  const bands = skin.top === 'turf' ? bandsAt().find(([y]) => Math.abs(y - y1) < 0.01) : undefined;
  if (bands) { let from = r.r0; for (const [to, kind, c] of bands[1]) if (to > from) { flat(from, Math.min(to, r.r1), y1, true, kind, c); if ((from = to) >= r.r1) break; } }
  else flat(r.r0, r.r1, y1, true, skin.top ?? skin.side, skin.topHex ?? hex);
  if (y0 > 0.1) flat(r.r0, r.r1, y0, false, skin.under ?? skin.side, skin.underHex ?? hex);
  if (!r.full) for (const [a, s] of [[r.a0, -1], [r.a1, 1]]) {
    if (wide.every((u) => up.every((v) => { const p = at(a + (s * 0.02) / r.r1, r.r0 + (r.r1 - r.r0) * u, 0); return gone(p.x, y0 + tall * v, p.z); }))) continue;
    const q = (u: number) => (s > 0 ? r.r0 + (r.r1 - r.r0) * u : r.r1 + (r.r0 - r.r1) * u);
    b.grid(skin.side, hex, 1, 1, (u, v) => at(a, q(u), y0 + tall * v), (u, v) => [q(u), y0 + tall * v]);
  }
}

/** A thin strip on a wall round the middle of the arena. `out` is 1 on the outside of a curve and -1 on its inside. */
function strip(b: Build, kind: Kind, hex: number, r: number, y0: number, y1: number, a0: number, a1: number, out: number) {
  const n = Math.max(1, Math.round((a1 - a0) / (TAU / 120))), a = (u: number) => (out > 0 ? a1 + (a0 - a1) * u : a0 + (a1 - a0) * u);
  b.grid(kind, hex, n, 1, (u, v) => V(Math.cos(a(u)) * r, y0 + (y1 - y0) * v, Math.sin(a(u)) * r), (u, v) => [-out * a(u) * r, (y1 - y0) * v]);
}
/** A pipe along a wall. */
const pipe = (b: Build, kind: Kind, hex: number, r: number, y: number, a0: number, a1: number, thick: number) =>
  b.tube(kind, hex, Array.from({ length: Math.max(1, Math.round((a1 - a0) / 0.0524)) + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / Math.max(1, Math.round((a1 - a0) / 0.0524)); return V(Math.cos(a) * r, y, Math.sin(a) * r); }), thick, 5);

/** A shut door, painted on boards, flat against its wall. */
function shutDoor(b: Build, z: number, paint: number, w = 1.3, h = 2.3) {
  const pts = archLine(w, h - w / 2, 6);
  b.grid('wood', paint, 1, pts.length - 1, (u, v) => { const [a, y] = pts[Math.round(v * (pts.length - 1))]; return V((1 - u) * a, y, z + 0.04); }, (u, v) => [v * 3, u * w]);
  b.sweep('wood', 0x8a6240, pts.map(([a, y]) => V(a, y, z + 0.03)), 0.2, 0.14, { side: [0, 0, 1] });
  b.small(() => { b.box('copper', 0xc98a4a, w * 0.28, 1.02, z + 0.08, 0.09, 0.09, 0.08); lamp(b, w / 2 + 0.45, 2.05, z + 0.15); });
}
/** Timber round an opening one walks through. */
function portal(b: Build, w: number, h: number, thick: number) {
  for (const s of [-1, 1]) b.box('wood', 0x8a6240, s * (w / 2 + 0.06), 0, 0, 0.2, h, thick + 0.12, 0, 0, 'fblr');
  b.box('wood', 0x8a6240, 0, h, 0, w + 0.5, 0.24, thick + 0.12, 0, 0, 'fblrtu');
}

function dome(b: Build) {
  const n = M.POSTS * 2, on = (a: number, r: number, y: number) => V(Math.cos(a) * r, y, Math.sin(a) * r);
  const inner = (i: number) => (M.ROOF[i + 1] ? M.ROOF[i + 1][0] - 0.2 : M.EYE);
  M.ROOF.forEach(([r, y], i) => {
    const r0 = inner(i), up = M.ROOF[i + 1]?.[1];
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * TAU, a1 = ((k + 1) / n) * TAU, sun = (k * 7 + i * 3) % 5 < 2, m = 3;
      const top = (q0: number, q1: number, h: number, kind: Kind | 'glass', c: number) => b.grid(kind, c, m, 1, (u, v) => on(a0 + (a1 - a0) * u, q0 + (q1 - q0) * v, h), (u, v) => [u * (a1 - a0) * r, v * (q1 - q0)]);
      // Panes one can stand on, every third one or so making power
      top(r0, r - 0.05, y, sun ? 'solar' : 'glass', sun ? 0x24508c : 0xd8f4ee);
      if (sun) top(r - 0.05, r0, y - 0.39, 'wood', 0xa87a4c);
      // Double glazing with laths across it: one sees through, and sees that there is no way through
      else top(r - 0.05, r0, y - 0.39, 'glass', 0xa8dcd2);
      const lath = (p: THREE.Vector3, q: THREE.Vector3) => b.beam('wood', 0xc4915a, p.toArray() as P, q.toArray() as P, 0.07, 0.09);
      if (!sun) { lath(on(a0, r0, y - 0.08), on(a1, r - 0.1, y - 0.08)); lath(on(a1, r0, y - 0.08), on(a0, r - 0.1, y - 0.08)); }
      if (up) {
        for (const q of [0.2, -0.18]) b.grid('glass', k % 5 === 2 ? 0xffc27a : 0xa8dcd2, m, 1, (u, v) => on(a1 + (a0 - a1) * u, r0 + q, y + (up - 0.4 - y) * v), (u, v) => [u, v]);
        lath(on(a0, r0 + 0.1, y), on(a1, r0 + 0.1, up - 0.4)); lath(on(a1, r0 + 0.1, y), on(a0, r0 + 0.1, up - 0.4));
      }
      // Ribs under and between them
      const beams = k % 2 ? 0.16 : 0.3, side: P = [-Math.sin(a0), 0, Math.cos(a0)];
      b.sweep('wood', k % 2 ? 0xc4915a : 0x9a6a3c, [on(a0, r, y - 0.2), on(a0, r0, y - 0.2)], beams, 0.44, { side });
      if (up) b.beam('wood', 0xb07d48, [...on(a0, r0 + 0.05, y).toArray()] as P, [...on(a0, r0 + 0.05, up - 0.4).toArray()] as P, beams, 0.3);
    }
    const hoop = (q: number, h: number, w: number, t: number, c: number, kind: Kind = 'wood') => b.sweep(kind, c, Array.from({ length: 61 }, (_, k) => on((k / 60) * TAU, q, h)), w, t, { closed: true });
    hoop(r - 0.1, y - 0.2, 0.22, 0.44, 0xb07d48);
    if (!up) hoop(M.EYE + 0.15, y - 0.12, 0.34, 0.6, 0xc07c48, 'copper');
  });
  // Drawers with seeds on the backs of the cabinets, and machines that see to them
  for (const s of [0, PI]) for (const a of M.CABINETS) {
    strip(b, 'drawers', s ? OTHER : M.TILE, 7.23, 2.1, M.CABINET_TOP - 0.08, s + a - M.CABINET_WIDE + 0.02, s + a + M.CABINET_WIDE - 0.02, 1);
    strip(b, 'drawers', s ? OTHER : M.TILE, 6.37, 2.1, M.CABINET_TOP - 0.08, s + a - M.CABINET_WIDE + 0.02, s + a + M.CABINET_WIDE - 0.02, -1);
  }
}

function town(b: Build) {
  const half = (f: (turned: number) => void) => { for (const s of [0, 1]) b.put(0, 0, 0, s * PI, () => f(s)); };
  const tile = (s: number) => (s ? OTHER : M.TILE);
  half((s) => {
    const spot = (a: number, r: number, y: number, turn: number, f: () => void) => b.put(Math.cos(a) * r, y, Math.sin(a) * r, turn, f);
    // Fronts of the terraces: a course of stone under the edge, doorways, windows where there are rooms, and pipes one can follow
    for (const g of M.GALLERIES) {
      for (const d of g.doors) spot(d, g.r + 0.4, g.y, inward(d), () => { portal(b, 2.4, 2.8, 0.8); b.small(() => lamp(b, 1.6, 2.3, 0.55)); });
      const edges = [g.a0, ...g.doors, g.a1];
      for (let i = 0; i + 1 < edges.length; i++) {
        const a = (edges[i] + edges[i + 1]) / 2;
        if ((edges[i + 1] - edges[i]) * g.r > 6 && i > 0 && i + 2 < edges.length) spot(a, g.r, g.y, inward(a), () => { for (const k of [-1.1, 1.1]) window_(b, k, 1.2, 0.02, 1.2, 1.2, 0, 0xffcf8a, false); });
      }
      pipe(b, 'copper', 0xc07c48, g.r - 0.07, g.y + 3.6, g.a0, g.a1, 0.08);
      pipe(b, 'metal', tile(s), g.r - 0.06, g.y + 3.82, g.a0, g.a1, 0.055);
      pipe(b, 'metal', 0x2d3238, g.r - 0.05, g.y + 3.98, g.a0, g.a1, 0.035);
      // Inside: shelves of drawers along the back, and lamps
      const rooms = [g.a0, ...g.walls, g.a1];
      for (let i = 0; i + 1 < rooms.length; i++) {
        const [from, to] = [rooms[i], rooms[i + 1]], mid = (from + to) / 2;
        if (!(g.stair && g.stair > from && g.stair < to)) strip(b, 'drawers', i % 2 ? 0xe0a63c : tile(s), g.r + 6.36, g.y + 0.25, g.y + 2.7, from + 0.02, to - 0.02, -1);
        spot(mid, g.r + 3, g.y, 0, () => { b.lathe('copper', 0xb87a45, 0, 0, [[0.3, 3.0], [0.05, 3.18]]); b.lathe('glow', 0xffc878, 0, 0, [[0, 2.9], [0.2, 2.94], [0.24, 3.01]]); });
      }
    }
    for (const [r, y] of [[M.R.low, M.Y.low], [M.R.high, M.Y.high]]) {
      strip(b, 'stone', 0xe0cfa8, r - 0.03, y - 0.45, y, 0, PI, -1);
      b.small(() => {
        for (let a = 0.12; a < PI - 0.12; a += b.r(0.1, 0.2)) {
          const to = a + b.r(0.06, 0.12), steps = M.STAIRS.some((q) => q.r === r && Math.abs(q.a - (a + to) / 2) < 0.09 + q.w / 2 / r);
          const p = M.at(a, r, y + 0.45), q = M.at(to, r, y + 0.45);
          if (!steps) b.trail(p, q, [-Math.cos(a), 0, -Math.sin(a)], b.r(1, 2), GREEN, 0.75, BLOOM);
          a = to;
        }
      });
    }
    // Homes
    M.HOMES.forEach((h, i) => {
      const shut = [0x2f8f8a, 0xc9543a, 0x3d6590][i % 3], [x, , z] = M.at(h.a, h.r);
      b.put(x, h.y, z, 0, () => {
        const wall = (a: number, f: () => void) => b.put(0, 0, 0, facing(a), f);
        const top = M.WALL + M.TILES[M.TILES.length - 1][1];
        b.small(() => b.lathe('copper', 0xc07c48, 0, 0, [[0.34, top], [0.2, top + 0.35], [0.05, top + 0.8]]));
        if (!h.open) b.lathe('stone', 0xd9c7a2, 0, 0, [[h.size + 0.03, 0], [h.size + 0.03, 0.4], [h.size, 0.42]]);
        if (h.open) {
          b.arc('deck', 0xb08a60, 0, 0, 0, h.size - 0.4, 0, 0.02);
          // Frames of the doorways, bent like the wall
          const w = 1.05 / h.size, t = 0.18 / h.size, frame = (y0: number, y1: number, a0: number, a1: number) => b.arc('wood', 0x8a6240, 0, 0, h.size - 0.45, h.size + 0.05, y0, y1, a0, a1);
          for (const d of M.doors(h)) { frame(0, 2.6, d - w - t, d - w + 0.02); frame(0, 2.6, d + w - 0.02, d + w + t); frame(2.58, 2.82, d - w - t, d + w + t); }
          const [d0, d1] = M.doors(h);
          for (const a of [(d0 + d1) / 2 - 0.45, (d0 + d1) / 2 + 0.45, (d0 + d1) / 2 + PI]) wall(a, () => window_(b, 0, 1.15, h.size, 0.95, 1.15, shut, 0xffcf8a, false));
          b.lathe('glow', 0xffc878, 0, 0, [[0, 2.72], [0.2, 2.76], [0.24, 2.9]]);
          // Lived in: a rug, drawers and a screen over the bench, and pots on it
          b.arc('cloth', shut, 0, 0, 0, 1.3, 0.02, 0.03);
          b.arc('cloth', 0xf0dcb8, 0, 0, 0.75, 0.95, 0.03, 0.035);
          const far = (d0 + d1) / 2 + PI, r = h.size - 0.45;
          strip(b, 'drawers', shut, r, 1.05, 2.5, far - 0.62, far + 0.2, -1);
          wall(far + 0.45, () => { b.box('metal', 0x59626a, 0, 1.35, r - 0.02, 0.9, 0.62, 0.08); b.box('screen', 0x7de3c8, 0, 1.4, r - 0.07, 0.8, 0.52, 0.02, 0, 0, 'b'); });
          b.small(() => { for (const k of [-0.5, -0.15, 0.25]) wall(far + k, () => { b.lathe('plaster', 0xc9714a, 0, h.size - 0.72, [[0.1, 0.85], [0.15, 1.05]], 6); b.leaf(V(0, 1.18, h.size - 0.72), V(0, 0.6, -1), 0.14, GREEN); }); });
        } else {
          const front = h.a + PI + (i % 2 ? 0.35 : -0.35);
          wall(front, () => shutDoor(b, h.size, shut));
          for (const [k, da] of [0.8, -0.8, 1.75, -1.75, PI].entries()) wall(front + da, () => window_(b, 0, 1.15, h.size, 0.95, 1.15, k % 2 ? shut : 0, (i + k) % 3 ? 0xffcf8a : 0x9fb8bd, false));
        }
        // A pipe down and a cooler on the back
        wall(h.a + 0.55, () => b.tube('copper', 0xc07c48, [V(0, M.WALL, h.size + 0.05), V(0, 0.1, h.size + 0.05)], 0.07, 5));
      });
    });
    // Heads of the wind towers: dark slots under the cap
    for (const [a, r, h] of M.TOWERS) spot(a, r, M.Y.high, 0, () => {
      for (let k = 0; k < 8; k++) b.put(0, 0, 0, (k / 8) * TAU, () => { b.box('grille', 0x6f5a48, 0, h - 2.6, 1.62, 0.62, 2.1, 0.16, 0, 0, 'f'); });
      for (const y of [h * 0.35, h - 3]) b.lathe('wood', 0x9c6f43, 0, 0, [[1.73, y], [1.73, y + 0.22]]);
    });
    // Water along the channel, over its end and round the island
    b.grid('water', 0x38b0b0, 1, 1, (u, v) => V(26.4 + (M.R.rim - 26) * u, M.Y.water + 0.16, (0.5 - v) * 2.7), (u, v) => [u * 40, 0.6 + v * 2.7]);
    for (const q of [0, 0.35]) b.grid('fall', 0x7fd6d8, 5, 10, (u, v) => V(26.4 - Math.sqrt(v) * (1.7 - q), M.Y.water + 0.2 - v * v * 16.1 - q * 0.2, -1.3 + q + (2.6 - 2 * q) * u), (u, v) => [u * 2.6, v * 16]);
    b.grid('rock', 0x6b4a34, 1, 1, (u, v) => V(M.R.rim - 0.03, M.Y.water + 0.05 + v * 1.7, (0.5 - u) * 2.5), (u, v) => [u, v]);
    const w = M.WHEEL;
    wheel(b, w.x, w.y, w.z, PI / 2, w.r, w.w);
    for (const k of [-1, 1]) b.grid('deck', 0x9a6a3c, 24, 1, (u, v) => { const a = u * TAU * k; return V(w.x + Math.cos(a) * v * (w.r - 0.75), w.y + Math.sin(a) * v * (w.r - 0.75), w.z + k * (w.w / 2 - 0.12)); }, (u, v) => [Math.cos(u * TAU) * v * w.r, Math.sin(u * TAU) * v * w.r]);
    // The street
    for (const [a0, a1] of M.CANOPIES) for (let k = 0; k < 4; k++) {
      const e0 = a0 + ((a1 - a0) * (k + 0.06)) / 4, e1 = a0 + ((a1 - a0) * (k + 0.94)) / 4, { r0, r1, y } = M.CANOPY;
      b.grid('solar', 0x1c3f78, 2, 1, (u, v) => { const a = e0 + (e1 - e0) * u, r = r0 + 0.3 + (r1 - r0 - 0.6) * v; return V(Math.cos(a) * r, y + 0.03, Math.sin(a) * r); }, (u, v) => [u * 2.6, v * 6.5]);
    }
    for (const a of M.COUNTERS) spot(a, 33.6, 1.15, inward(a), () => { for (const k of [-1.1, 0, 1.1]) b.small(() => b.crate(k, 0, 0, 0, 0.8, b.pick([[0xe8842e], [0xd8402c], [0x7fae3f], [0xf0c040]]))); });
    for (const [a, r] of M.RACKS) for (const k of [-1, 1]) spot(a, r, 0, k > 0 ? facing(a) : inward(a), () => {
      const long = 0.18 * r * 0.94;
      for (const y of [0.15, 0.95, 1.75]) { b.box('wood', 0xb98650, 0, y, 0.6, long, 0.08, 0.08, 0, 0, 'ft'); b.small(() => { for (let x = -long / 2 + 0.4; x < long / 2 - 0.2; x += 0.72) b.sprig('rosette', V(x, y + 0.4, 0.62), V(b.r(-0.2, 0.2), 0.35, 1), 0.9, 0.7, b.pick(b.pick(CROPS)), b.r(0.9, 1.2)); }); }
    });
    for (const [a, r, w2] of M.PLANTERS) spot(a, r, 0.86, inward(a), () => b.small(() => b.rows(0, 0, 0, w2 * 2 * r - 0.5, 1.3, CROPS, 0.55)));
    for (const [a, r, y] of M.TANKS) spot(a, r, y, inward(a), () => {
      for (const h of [0.3, 1.2, 2.0]) b.lathe('copper', 0xc07c48, 0, 0, [[1.13, h], [1.13, h + 0.12]]);
      b.box('screen', 0x8df0a8, 0, 1.45, 1.08, 0.5, 0.34, 0.06, 0, 0, 'f');
    });
    for (const a of M.BEDS) spot(a, 11, M.Y.island + 0.48, inward(a), () => {
      b.small(() => b.rows(0, 0, 0, 5.6, 2.2, CROPS, 0.6));
      stake(b, 2.6, 0, 1.2);
    });
    for (const [a, turn] of M.ARMS) spot(a, 11, 2.5, inward(a) + turn, () => b.arm(0, 0, 0, 0, 0xf4ecdc, tile(s), 1.05));
    for (const [i, [a, r, y]] of M.ROVERS.entries()) spot(a, r, y, facing(a) + PI / 2, () => rover(b, 0, 0, 0, 0, [tile(s), 0xe0a63c][i % 2], i === 1 ? 'pots' : 'crate'));
    for (const [a, r, y, tall] of M.TREES) {
      const [x, , z] = M.at(a, r), colors = [GREEN, SAGE, DEEP][Math.floor(a * 7) % 3];
      const top = y + tall;
      b.crown(x, top, z, tall * 0.42, tall * 0.34, colors, 0.55);
      for (let k = 0; k < 3; k++) { const q = k * 2.1 + a * 5; b.crown(x + Math.cos(q) * tall * 0.3, top - tall * 0.06, z + Math.sin(q) * tall * 0.3, tall * 0.28, tall * 0.22, colors, 0.5); }
    }
    b.small(() => {
      const free = (a: number, r: number) => !M.HOMES.some((h) => Math.hypot(...[0, 2].map((k) => M.at(a, r)[k] - M.at(h.a, h.r)[k]) as [number, number]) < h.size + 0.3);
      for (const [n, r0, r1, y] of [[150, 45, 50.6, M.Y.low], [240, 57, 65.6, M.Y.high]]) b.tufts(n, () => { for (;;) { const a = b.r(0.06, PI - 0.06), r = b.r(r0, r1); if (free(a, r)) return M.at(a, r, y); } }, [0x8db04c, 0x6f9a3c, 0xa8b85a, 0xc9b04e], 0.4);
    });
  });
  // Water round the island, ankle deep
  b.grid('water', 0x2fa3a6, 60, 1, (u, v) => { const r = 26.4 - 7.4 * v; return V(Math.cos(u * TAU) * r, 0.16, Math.sin(u * TAU) * r); }, (u, v) => [u * 140, 0.3 + Math.min(v, 1 - v) * 7], true);
  // Beds of rock in the crater's wall, none of them further out than a hand
  for (let y = M.Y.high; y < M.Y.rim - 0.3; ) {
    const h = Math.min(M.Y.rim - y, b.r(1.2, 2.8));
    for (let a = 0; a < TAU - 0.01; ) {
      const to = Math.min(TAU, a + Math.round(b.r(2, 7)) * (TAU / 120));
      strip(b, 'layers', tinted(0xd2ae8c, b.r(0.78, 1.12)), M.R.rim - b.r(0.02, 0.09), y, Math.min(M.Y.rim, y + h), a, to, -1);
      a = to;
    }
    y += h;
  }
}

/** The land outside lies on the crater's flat rim, then falls away towards the city and climbs to other mountains elsewhere. */
function height(x: number, z: number) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x), far = Math.max(0, r - 74), down = smooth(-0.2, 0.9, Math.cos(a - PI * 1.25));
  const lip = M.Y.rim + 0.15 + smooth(0, 9, Math.max(Math.abs(x), Math.abs(z)) - 72) * (2.5 + 2 * Math.sin(a * 5) + rough(x, z, 26) * 5);
  return lip * (1 - smooth(34, 90, far)) - 40 * smooth(34, 150, far) - 50 * down * smooth(60, 260, far) + (1 - down * 0.85) * smooth(110, 330, far) * (30 + 210 * ridges(x, z, 480));
}

export const millringBuilt: Built = {
  mood: { lamp: 0.55, moss: 0.35, inside: [0xffd2a0, 0.55] },
  outside: {
    sky: { top: 0x2f6fb4, mid: 0x8fc2e0, low: 0xf0dfc0, warm: 0xffb060, cloud: 0xfff2dc, shade: 0xc7a9a4, cover: 0.55 },
    fog: [0xe0c4a0, 100, 620],
    height, rock: 0xa08872, snow: 95,
    firs: { many: 700, from: 106, to: 330, low: -60, high: 80 },
    city: { yaw: PI * 0.25, far: 370, foot: -84, body: 0x23264a, haze: 0.22, lit: 0.5, wide: 0.6 },
  },
  ground: {
    gravel: 0xc7a878, slab: 0xc2a985, grass: 0x86a045,
    draw(g) {
      g.strokeStyle = '#00f';
      for (const [r, w] of [[28.6, 2.8], [38.8, 2.4]]) { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
      for (const s of [0, PI]) {
        g.save();
        g.rotate(s);
        g.fillStyle = '#00f';
        g.beginPath(); g.arc(0, 0, 40.5, 1.3, 1.84); g.arc(0, 0, 27, 1.84, 1.3, true); g.fill();
        for (const h of M.GALLERIES) if (!h.y) { g.beginPath(); g.arc(0, 0, h.r + 6.5, h.a0, h.a1); g.arc(0, 0, h.r - 1, h.a1, h.a0, true); g.fill(); }
        g.strokeStyle = '#f00'; g.lineWidth = 2.2;
        for (const [a, c, r] of [[0.33, 0.56, 35.6], [2.16, 2.42, 35.4], [2.5, 2.75, 33.6]]) { g.beginPath(); g.arc(0, 0, r, a, c); g.stroke(); }
        g.restore();
      }
    },
  },
  draw(b) {
    solids(b, M.millring.boxes, M.TURNED);
    dome(b);
    town(b);
  },
};
