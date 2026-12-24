/**
 * Shapes and plants for arenas that are built by hand instead of drawn from plain boxes. It only gathers triangles, so it
 * runs without a page; `surface.ts` turns them into two or three meshes with one material. Nothing here is solid.
 */
import * as THREE from 'three';
import { bend, type Motion, rounds } from './motion.ts';

export type P = [number, number, number];
/** What things are made of, in the order of the painted sheets in `surface.ts`. */
export const KINDS = [
  'plaster', 'wood', 'deck', 'earth', 'ceramic', 'tile', 'copper', 'solar', 'cloth', 'stone', 'metal', 'soil', 'bush', 'layers', 'rock',
  'shingle', 'turf', 'pane', 'screen', 'drawers', 'glow', 'slab', 'water', 'cast', 'grille', 'algae',
] as const;
export type Kind = (typeof KINDS)[number];
/** Things one sees through. They are drawn last and take no pattern. */
export type Clear = 'glass' | 'fall';
/** Painted sprigs, in the order of the sheet in `surface.ts`. */
export const SPRIGS = ['spray', 'fine', 'frond', 'tuft', 'bloom', 'vine', 'rosette', 'reed'] as const;
export type Sprig = (typeof SPRIGS)[number];

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const UP = V(0, 1, 0);

/** Same numbers on every run and every screen, so everyone sees the same town. */
function luck(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Triangles of one mesh. `m` are metres along and across a surface; `paint` its colour and what it is made of. */
export interface Bucket { pos: number[]; nor: number[]; m: number[]; paint: number[]; idx: number[]; piece?: number[] }
const bucket = (): Bucket => ({ pos: [], nor: [], m: [], paint: [], idx: [] });
export type Part = 'solid' | 'small' | 'clear' | 'sprigs' | 'moving';
/** Something that moves, on its own or on another one (`on`, or -1). `turned` ones belong to the other half of the arena. */
export interface Piece { base: THREE.Matrix4; on: number; turned: boolean; move: Motion }
const HALF_TURN = new THREE.Matrix4().makeRotationY(Math.PI);

export interface SweepOptions { side?: P; closed?: boolean; taper?: (t: number) => number; up?: P }

/** Enough corners for a round thing of this radius to look round from where people stand. */
const round = (r: number) => (r < 0.05 ? 4 : r < 0.12 ? 5 : r < 0.25 ? 6 : r < 0.5 ? 9 : r < 1 ? 12 : r < 2 ? 16 : r < 4 ? 24 : r < 8 ? 34 : 48);

/** Patterns that fill the whole of a face once instead of repeating. */
const WHOLE = new Set<string>(['pane', 'screen']);
const GRAIN = new Set<string>(['wood', 'deck']);

const color = new THREE.Color();
const tone = (hex: number, light = 1): P => {
  color.set(hex);
  // Kept as a square root, which leaves more steps for the dark ones
  return [Math.sqrt(Math.min(1, color.r * light)), Math.sqrt(Math.min(1, color.g * light)), Math.sqrt(Math.min(1, color.b * light))];
};
/** A colour made lighter or darker. */
export const tinted = (hex: number, light: number) => {
  color.set(hex).multiplyScalar(light);
  return color.setRGB(Math.min(1, color.r), Math.min(1, color.g), Math.min(1, color.b)).getHex();
};

export class Build {
  rnd = luck(5);
  /** also build everything turned half a turn */
  twin = false;
  /** colours that the turned copy swaps, so people know which side they are on */
  paint: Record<number, number> = {};
  /** Everything gathered so far, by part and by quarter of the arena. */
  parts: Record<Part, Bucket[]> = { solid: [], small: [], clear: [], sprigs: [], moving: [] };
  /** Everything that moves. Its triangles are in the one bucket of `moving`, each with the number of its piece. */
  pieces: Piece[] = [];
  private piece?: [number, number];
  /** leave out what is only there to be looked at up close. What someone could hide behind never goes in `small` */
  sparse = false;
  private tiny = false;
  private slim = false;
  private at = new THREE.Matrix4();

  /** Everything built inside `f` is moved to x, y, z and turned by `turn` around the upright. */
  put(x: number, y: number, z: number, turn: number, f: () => void, scale = 1, tilt = 0) {
    const was = this.at.clone();
    this.at.multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ')), V(scale, scale, scale)));
    f();
    this.at = was;
  }
  both(f: () => void) {
    const was = this.twin;
    this.twin = true;
    f();
    this.twin = was;
  }
  /** Little things: they throw no shadow and are left out on slow machines. The dice roll all the same, so the rest stays put. */
  small(f: () => void) {
    const was = this.tiny;
    this.tiny = true;
    f();
    this.tiny = was;
  }
  /** Flat things on walls: drawn everywhere, but without a shadow of their own, which nobody would see and which costs as much again. */
  flat(f: () => void) {
    const was = this.slim;
    this.slim = true;
    f();
    this.slim = was;
  }
  /** Everything built inside `f` moves as one, from where it is put. Nothing that moves is solid, so keep it away from where people hide. */
  moving(move: Motion, f: () => void) {
    const was = this.at, on = this.piece;
    const add = (on = -1, turned = false) => this.pieces.push({ base: was.clone(), on, turned, move }) - 1;
    this.piece = [add(on?.[0]), this.twin ? add(on?.[1], true) : -1];
    this.at = new THREE.Matrix4();
    f();
    [this.at, this.piece] = [was, on];
  }
  /** Where every piece is at a time. */
  pose(t: number, out: THREE.Matrix4[]) {
    const o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    this.pieces.forEach(({ base, on, turned, move }, i) => {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      move(t, o);
      o.updateMatrix();
      if (on >= 0) out[i].copy(out[on]);
      else if (turned) out[i].copy(HALF_TURN);
      else out[i].identity();
      out[i].multiply(base).multiply(o.matrix);
    });
    return out;
  }
  point(p: P) { return V(...p); }
  pick<T>(list: readonly T[]) { return list[Math.floor(this.rnd() * list.length)]; }
  r(a: number, b: number) { return a + this.rnd() * (b - a); }

  private into(part: Part, x: number, z: number) {
    // Quarters, so what is behind the camera is not drawn
    const k = (x < 0 ? 0 : 1) + (z < 0 ? 0 : 2);
    return (this.parts[part][k] ??= bucket());
  }
  private layer(kind: Kind | Clear) { return kind === 'glass' ? 0 : kind === 'fall' ? 1 : KINDS.indexOf(kind); }

  /** A bent sheet: `f` gives the point at u, v (0 to 1), `m` the metres along and across it. */
  grid(kind: Kind | Clear, hex: number, nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3, m: (u: number, v: number) => [number, number], wrap = false, tint?: (u: number, v: number) => number) {
    if (this.tiny && this.sparse) return;
    const p: THREE.Vector3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(f(i / nu, j / nv).applyMatrix4(this.at));
    const w = nu + 1;
    const du = V(), dv = V(), n = V();
    const part: Part = this.piece ? 'moving' : kind === 'glass' || kind === 'fall' ? 'clear' : this.tiny || this.slim ? 'small' : 'solid';
    const layer = this.layer(kind);
    for (const side of this.twin ? [1, -1] : [1]) {
      const c = side < 0 ? this.paint[hex] ?? hex : hex, turn = this.piece ? 1 : side;
      const b = this.piece ? (this.parts.moving[0] ??= { ...bucket(), piece: [] }) : this.into(part, p[0].x * turn, p[0].z * turn);
      const k = b.pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const q = p[j * w + i];
        const i0 = wrap && i === 0 ? nu - 1 : Math.max(0, i - 1), i1 = wrap && i === nu ? 1 : Math.min(nu, i + 1);
        du.subVectors(p[j * w + i1], p[j * w + i0]);
        if (du.lengthSq() < 1e-8) { const o = j === 0 ? 1 : j - 1; du.subVectors(p[o * w + i1], p[o * w + i0]); }
        dv.subVectors(p[Math.min(nv, j + 1) * w + i], p[Math.max(0, j - 1) * w + i]);
        n.crossVectors(du, dv).normalize();
        b.pos.push(q.x * turn, q.y, q.z * turn);
        b.nor.push(n.x * turn, n.y, n.z * turn);
        if (this.piece) b.piece!.push(this.piece[side < 0 ? 1 : 0]);
        b.m.push(...m(i / nu, j / nv));
        b.paint.push(...tone(c, tint?.(i / nu, j / nv) ?? 1), layer);
        if (i < nu && j < nv) { const a = k + j * w + i; b.idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
      }
    }
  }

  /** A flat piece with four corners, anticlockwise as seen from its front. */
  quad(kind: Kind | Clear, hex: number, a: P, b: P, c: P, d: P, m: [number, number, number, number]) {
    const at = [a, b, c, d];
    this.grid(kind, hex, 1, 1, (u, v) => V(...at[v ? (u ? 2 : 3) : u ? 1 : 0]), (u, v) => [m[0] + (m[2] - m[0]) * u, m[1] + (m[3] - m[1]) * v]);
  }

  /** x, z are its middle, y its foot. The underside is only there where people can look up at it; `faces` picks sides: front, back, right, left, top, underside. */
  box(kind: Kind, hex: number, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, tilt = 0, faces?: string) {
    this.put(x, y, z, turn, () => {
      const X = w / 2, Z = d / 2, whole = WHOLE.has(kind);
      const face = (name: string, o: P, u: P, v: P, a: number, b: number) => {
        if (faces ? !faces.includes(name) : a * b < 0.006 || (name === 'u' && (w * d < 0.4 || (!this.piece && this.at.elements[13] < 1.2)))) return;
        // Grain runs along the longest side
        const flip = b > a && GRAIN.has(kind);
        const s = V(...o), e = V(...u), t = V(...v);
        this.grid(kind, hex, 1, 1, (p, q) => s.clone().addScaledVector(e, p).addScaledVector(t, q), (p, q) => (whole ? [p, q] : flip ? [q * b + x, p * a + z * 0.37] : [p * a + x, q * b + z * 0.37]));
      };
      face('f', [-X, 0, Z], [w, 0, 0], [0, h, 0], w, h);
      face('b', [X, 0, -Z], [-w, 0, 0], [0, h, 0], w, h);
      face('r', [X, 0, Z], [0, 0, -d], [0, h, 0], d, h);
      face('l', [-X, 0, -Z], [0, 0, d], [0, h, 0], d, h);
      face('t', [-X, h, Z], [w, 0, 0], [0, 0, -d], w, d);
      face('u', [-X, 0, -Z], [w, 0, 0], [0, 0, d], w, d);
    }, 1, tilt);
  }

  /** A beam with a square section along a line of points. `side` fixes which way its width lies. */
  sweep(kind: Kind, hex: number, pts: THREE.Vector3[], w: number, h: number, o: SweepOptions = {}) {
    const n = pts.length - 1;
    const long = [0];
    for (let i = 1; i <= n; i++) long.push(long[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const frame = pts.map((p, i) => {
      const t = V().subVectors(pts[o.closed && i === n ? 1 : Math.min(n, i + 1)], pts[o.closed && i === 0 ? n - 1 : Math.max(0, i - 1)]).normalize();
      const s = o.side ? V(...o.side) : V().crossVectors(t, V(...(o.up ?? [0, 1, 0]))).normalize();
      return { p, s, u: V().crossVectors(s, t).normalize() };
    });
    const at = (i: number, a: number, b: number) => {
      const { p, s, u } = frame[i], k = o.taper?.(long[i] / long[n]) ?? 1;
      return p.clone().addScaledVector(s, (a * w * k) / 2).addScaledVector(u, (b * h * k) / 2);
    };
    for (const [a, b, c, d, wide] of [[-1, 1, 1, 1, w], [1, 1, 1, -1, h], [1, -1, -1, -1, w], [-1, -1, -1, 1, h]])
      this.grid(kind, hex, n, 1, (u, v) => at(Math.round(u * n), c + (a - c) * v, d + (b - d) * v), (u, v) => [long[Math.round(u * n)], v * wide], o.closed);
    if (!o.closed && w * h > 0.02) for (const i of [0, n]) this.grid(kind, hex, 1, 1, (u, v) => at(i, (u * 2 - 1) * (i ? -1 : 1), v * 2 - 1), (u, v) => [u * w, v * h]);
  }

  /** A round bar or pipe. */
  tube(kind: Kind, hex: number, pts: THREE.Vector3[], r: number, seg = 48, taper?: (t: number) => number) {
    const n = pts.length - 1;
    const long = [0];
    for (let i = 1; i <= n; i++) long.push(long[i - 1] + pts[i].distanceTo(pts[i - 1]));
    let s = V(1, 0, 0);
    const frame = pts.map((p, i) => {
      const t = V().subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (Math.abs(s.dot(t)) > 0.95) s = Math.abs(t.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
      s = s.clone().addScaledVector(t, -s.dot(t)).normalize();
      return { p, s, u: V().crossVectors(t, s) };
    });
    this.grid(kind, hex, Math.min(seg, round(r)), n, (u, v) => {
      const i = Math.round(v * n), a = u * TAU, k = r * (taper?.(long[i] / long[n]) ?? 1);
      return frame[i].p.clone().addScaledVector(frame[i].s, Math.cos(a) * k).addScaledVector(frame[i].u, Math.sin(a) * k);
    }, (u, v) => [long[Math.round(v * n)], u * TAU * r], true);
  }
  rod(kind: Kind, hex: number, a: P, b: P, r: number, seg = 48) { this.tube(kind, hex, [V(...a), V(...b)], r, seg); }
  beam(kind: Kind, hex: number, a: P, b: P, w: number, h: number) {
    const up: P = Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) < 0.01 ? [1, 0, 0] : [0, 1, 0];
    this.sweep(kind, hex, [V(...a), V(...b)], w, h, { up });
  }

  /** Turns an outline of [radius, height] round the upright through x, z. Sharp corners stay sharp. */
  lathe(kind: Kind, hex: number, x: number, z: number, line: [number, number][], seg = 64, from = 0, to = TAU) {
    const full = Math.abs(to - from - TAU) < 1e-6;
    const groups: [number, number][][] = [[line[0]]];
    for (let i = 1; i < line.length; i++) {
      groups[groups.length - 1].push(line[i]);
      if (i === line.length - 1) break;
      const a = Math.atan2(line[i][1] - line[i - 1][1], line[i][0] - line[i - 1][0]), b = Math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0]);
      if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > 0.6) groups.push([line[i]]);
    }
    const around = Math.min(seg, round(Math.max(...line.map((q) => q[0]))));
    for (const g of groups) {
      const long = [0];
      for (let i = 1; i < g.length; i++) long.push(long[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
      const mean = Math.max(...g.map((q) => q[0]));
      this.grid(kind, hex, Math.max(3, Math.ceil((around * (to - from)) / TAU)), g.length - 1, (u, v) => {
        const [r, y] = g[Math.round(v * (g.length - 1))], a = to + (from - to) * u;
        return V(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      }, (u, v) => [u * (to - from) * mean, long[Math.round(v * (g.length - 1))]], full);
    }
  }

  /** A curved block between two radii and two heights, over part of a circle. */
  arc(kind: Kind, hex: number, x: number, z: number, r0: number, r1: number, y0: number, y1: number, from = 0, to = TAU, top?: Kind, topColor = hex) {
    this.lathe(kind, hex, x, z, [[r1, y0], [r1, y1]], 96, from, to);
    if (r0 > 0) this.lathe(kind, hex, x, z, [[r0, y1], [r0, y0]], 96, from, to);
    const flat = (k: Kind, c: number, y: number, up: number) => this.grid(k, c, Math.max(3, Math.ceil((round(r1) * (to - from)) / TAU)), 1, (u, v) => {
      const a = from + (to - from) * u, r = up > 0 ? r1 + (r0 - r1) * v : r0 + (r1 - r0) * v;
      return V(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    }, (u, v) => { const a = from + (to - from) * u, r = up > 0 ? r1 + (r0 - r1) * v : r0 + (r1 - r0) * v; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
    flat(top ?? kind, topColor, y1, -1);
    if (y0 > 1.2) flat(kind, hex, y0, 1);
    if (to - from < TAU - 1e-6) for (const a of [from, to]) this.grid(kind, hex, 1, 1, (u, v) => V(x + Math.cos(a) * (r0 + (r1 - r0) * u), y0 + (y1 - y0) * v, z + Math.sin(a) * (r0 + (r1 - r0) * u)), (u, v) => [u * (r1 - r0), v * (y1 - y0)]);
  }

  // ---- plants

  /**
   * One painted sprig on a flat card. `at` is its middle, or its foot when it `stands`. `out` is the way it faces, and the way
   * the light is told it faces, so a whole crown is lit as one round thing.
   */
  sprig(kind: Sprig, at: THREE.Vector3, out: THREE.Vector3, w: number, h: number, hex: number, light = 1, spin = 0, stands = false) {
    if ((this.tiny && this.sparse) || this.piece) return;
    const n = out.clone().normalize();
    const side = Math.abs(n.y) > 0.98 ? V(1, 0, 0) : V().crossVectors(UP, n).normalize();
    const up = V().crossVectors(n, side);
    if (stands) up.copy(UP);
    const c = Math.cos(spin), s = Math.sin(spin);
    const e = side.clone().multiplyScalar(c).addScaledVector(up, s).multiplyScalar(w / 2);
    const t = up.clone().multiplyScalar(c).addScaledVector(side, -s).multiplyScalar(h / 2);
    const mid = at.clone();
    if (stands) mid.add(t);
    const corner = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => mid.clone().addScaledVector(e, a).addScaledVector(t, b).applyMatrix4(this.at));
    n.transformDirection(this.at);
    if (stands) n.set(n.x * 0.3, 1, n.z * 0.3).normalize();
    const layer = SPRIGS.indexOf(kind);
    for (const turn of this.twin ? [1, -1] : [1]) {
      const b = this.into('sprigs', corner[0].x * turn, corner[0].z * turn), k = b.pos.length / 3;
      const paint = tone(turn < 0 ? this.paint[hex] ?? hex : hex, light);
      corner.forEach((p, i) => {
        b.pos.push(p.x * turn, p.y, p.z * turn);
        b.nor.push(n.x * turn, n.y, n.z * turn);
        b.m.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0);
        b.paint.push(...paint, layer);
      });
      b.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  /** A single small sprig, for a sill or a pot. */
  leaf(p: THREE.Vector3, out: THREE.Vector3, size: number, colors: readonly number[], light = 1) {
    this.sprig(this.rnd() < 0.5 ? 'spray' : 'fine', p, out.clone().add(V(this.r(-0.4, 0.4), this.r(-0.2, 0.4), this.r(-0.4, 0.4))), size * 2.6, size * 2.6, this.pick(colors), light * this.r(0.85, 1.12), this.r(-0.7, 0.7));
  }

  /** A ball of leaves: a solid lump, so nobody sees through it, with sprigs all over that break up its edge. */
  crown(x: number, y: number, z: number, rx: number, ry: number, colors: readonly number[], leaf = 0.42, _thick = 5, bottom = -0.82) {
    const seed = this.rnd() * 9, big = rx > 0.7;
    const lump = (d: THREE.Vector3) => 1 + 0.13 * Math.sin(d.x * 5 + seed) * Math.cos(d.z * 6 - seed) + 0.09 * Math.sin(d.y * 7 + seed * 3);
    const [nu, nv] = big ? [9, 5] : [6, 4];
    this.grid('bush', this.pick(colors), nu, nv, (u, v) => {
      const a = -u * TAU, h = -Math.cos(v * Math.PI), s = Math.sin(v * Math.PI), d = V(Math.cos(a) * s, Math.max(h, bottom), Math.sin(a) * s), k = lump(d) * 0.93;
      return V(x + d.x * rx * k, y + d.y * ry * k, z + d.z * rx * k);
    }, (u, v) => [u * TAU * rx, v * Math.PI * ry], true, (_, v) => 0.6 + 0.5 * v);
    const card = Math.min(rx * 1.15, 0.5 + leaf * 1.5);
    const n = Math.round(Math.min(46, (4 * Math.PI * rx * ((rx + ry) / 2) * 1.5) / (card * card)));
    for (let i = 0; i < n; i++) {
      const h = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + seed, s = Math.sqrt(1 - h * h), d = V(Math.cos(a) * s, h, Math.sin(a) * s);
      if (h < bottom) continue;
      const k = lump(d) * this.r(0.93, 1.04), out = V(d.x / rx, d.y / ry, d.z / rx).normalize();
      const lean = out.clone().add(V(this.r(-0.5, 0.5), this.r(-0.2, 0.6), this.r(-0.5, 0.5)));
      this.sprig(i % 3 ? 'spray' : 'fine', V(x + d.x * rx * k, y + d.y * ry * k, z + d.z * rx * k), lean, card * this.r(0.8, 1.2), card * this.r(0.8, 1.2), this.pick(colors), 0.72 + 0.4 * (h * 0.5 + 0.5), this.rnd() * TAU);
    }
  }

  tree(x: number, y: number, z: number, tall: number, colors: readonly number[], o: { wide?: number; fruit?: number; bark?: number; blobs?: number; thick?: number } = {}) {
    const { wide = tall * 0.34, bark = 0x7a5a40, blobs = 4 } = o;
    const lean = V(this.r(-0.05, 0.05) * tall, tall * 0.55, this.r(-0.05, 0.05) * tall);
    const bend = (t: number) => V(x + lean.x * t * t, y + lean.y * t, z + lean.z * t * t);
    this.tube('wood', bark, [0, 0.12, 0.6, 1].map(bend), tall * 0.035, 7, (t) => 1.6 - t * 0.9);
    const top = bend(1);
    for (let i = 0; i < blobs; i++) {
      const a = (i / Math.max(1, blobs - 1)) * TAU + this.rnd(), d = i === 0 ? 0 : wide * 0.62, up = i === 0 ? tall * 0.24 : this.r(-0.02, 0.15) * tall;
      const c = V(top.x + Math.cos(a) * d, top.y + up, top.z + Math.sin(a) * d), r = wide * (i === 0 ? 0.74 : this.r(0.52, 0.64));
      if (i) this.tube('wood', bark, [bend(0.75), c], tall * 0.016, 4);
      this.crown(c.x, c.y, c.z, r, r * 0.82, colors, Math.min(0.6, 0.24 + r * 0.13));
      if (o.fruit) for (let k = 0; k < 3; k++) {
        const b = this.rnd() * TAU, h = this.r(-0.5, 0.4), s = Math.sqrt(1 - h * h) * r * 1.03;
        this.small(() => this.ball(o.fruit!, c.x + Math.cos(b) * s, c.y + h * r * 0.84, c.z + Math.sin(b) * s, 0.14));
      }
    }
  }
  /** A fruit, or anything else small and round. */
  ball(hex: number, x: number, y: number, z: number, r: number) {
    // Few sides, lit as if it were round. Those one can stand right in front of get a flat top and bottom as well
    const n = r > 0.15 ? 3 : 2, ring = n > 2 ? [0.05, 1, 0.86, 0.05] : [0.05, 1, 0.05], up = n > 2 ? [-0.9, -0.3, 0.6, 0.95] : [-0.95, 0, 0.95];
    this.grid('plaster', hex, n + 3, n, (u, v) => { const a = -u * TAU, k = Math.round(v * n), s = ring[k] * r; return V(x + Math.cos(a) * s, y + up[k] * r, z + Math.sin(a) * s); }, (u, v) => [u, v], true);
  }

  /** Tall and narrow, like a flame. */
  spire(x: number, y: number, z: number, tall: number, colors: readonly number[]) {
    this.rod('wood', 0x6b5138, [x, y, z], [x, y + tall * 0.2, z], tall * 0.02);
    for (let i = 0; i < 3; i++) { const t = i / 2; this.crown(x, y + tall * (0.27 + 0.56 * t), z, tall * 0.14 * (1 - 0.6 * t * t) + 0.12, tall * 0.24 * (1 - 0.25 * t), colors, 0.36); }
  }

  palm(x: number, y: number, z: number, tall: number, colors: readonly number[]) {
    const a0 = this.rnd() * TAU, lean = this.r(0.03, 0.12) * tall;
    const at = (t: number) => V(x + Math.cos(a0) * lean * t * t, y + tall * t, z + Math.sin(a0) * lean * t * t);
    this.tube('wood', 0x8d6f4e, [0, 0.1, 0.5, 1].map(at), 0.27, 7, (t) => 1.25 - t * 0.55);
    const top = at(1);
    this.crown(top.x, top.y, top.z, 0.55, 0.5, colors, 0.3);
    for (let i = 0; i < 13; i++) {
      const a = i * 2.39996, up = this.r(-0.35, 0.8), long = this.r(2.6, 3.5) * (tall / 9 + 0.35), out = V(Math.sin(a), up, Math.cos(a)).normalize();
      // Two cards end to end, so a frond hangs over
      const mid = top.clone().addScaledVector(out, long * 0.5), face = V(-Math.sin(a) * up, 1, -Math.cos(a) * up);
      this.sprig('frond', mid, face, long * 0.42, long, this.pick(colors), this.r(0.85, 1.12), -a + Math.PI);
    }
  }

  /** A clipped hedge: a solid block, the same size on every machine, so whoever is behind it is hidden for all. */
  hedge(x: number, y: number, z: number, w: number, h: number, d: number, colors: readonly number[], turn = 0) {
    this.put(x, y, z, turn, () => {
      this.box('bush', colors[0], 0, 0, 0, w - 0.06, h - 0.03, d - 0.06);
      const X = w / 2, Z = d / 2, step = 0.55;
      const side = (o: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3) => {
        const nu = Math.max(1, Math.round(u.length() / step)), nv = Math.max(1, Math.round(v.length() / step));
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
          if ((i + j) % 2) continue;
          const t = (j + this.rnd()) / nv;
          this.sprig(this.rnd() < 0.6 ? 'fine' : 'spray', o.clone().addScaledVector(u, (i + this.rnd()) / nu).addScaledVector(v, t).addScaledVector(n, 0.02), n.clone().add(V(this.r(-0.25, 0.25), 0.1, this.r(-0.25, 0.25))), 0.6, 0.6, this.pick(colors), n.y > 0.5 ? 1.15 : 0.8 + 0.3 * t, this.rnd() * TAU);
        }
      };
      this.small(() => {
        side(V(-X, 0.2, Z), V(w), V(0, h - 0.3), V(0, 0, 1)); side(V(-X, 0.2, -Z), V(w), V(0, h - 0.3), V(0, 0, -1));
        side(V(X, 0.2, -Z), V(0, 0, d), V(0, h - 0.3), V(1)); side(V(-X, 0.2, -Z), V(0, 0, d), V(0, h - 0.3), V(-1));
      });
    });
  }

  /** Leaves hanging over an edge from a to b, on the side `out`. */
  trail(a: P, b: P, out: P, long: number, colors: readonly number[], full = 0.75, blooms: readonly number[] = []) {
    const A = V(...a), B = V(...b), O = V(...out), w = A.distanceTo(B), wide = Math.min(1.1, 0.5 + long * 0.25);
    const phase = this.rnd() * 9;
    for (let s = wide * 0.4; s < w; s += wide * 0.62) {
      const wave = 0.5 + 0.5 * Math.sin(s * 0.9 + phase) * Math.sin(s * 0.37 + phase * 2), here = Math.max(0.4, long * (0.25 + 0.85 * wave) * this.r(0.7, 1.1));
      if (this.rnd() > full) continue;
      const p = A.clone().lerp(B, s / w).addScaledVector(O, 0.07 + this.rnd() * 0.06);
      const face = O.clone().add(V(this.r(-0.2, 0.2), 0.05, this.r(-0.2, 0.2)));
      this.sprig('vine', p.clone().add(V(0, 0.12 - here / 2)), face, wide, here, this.pick(colors), this.r(0.85, 1.1));
      this.sprig('spray', p.clone().addScaledVector(O, 0.05), face.clone().add(V(0, 0.8)), wide * 0.8, wide * 0.7, this.pick(colors), this.r(0.95, 1.2), this.rnd() * TAU);
      if (blooms.length && this.rnd() < 0.4) this.sprig('bloom', p.clone().addScaledVector(O, 0.08).add(V(0, -here * this.r(0.1, 0.4))), face, 0.6, 0.6, this.pick(blooms), 1, this.rnd());
    }
  }

  /** Low rows of vegetables, in a bed of w by d. Never higher than a shin. */
  rows(x: number, y: number, z: number, w: number, d: number, sets: readonly (readonly number[])[], gap = 0.8, turn = 0, size = 0.42) {
    this.put(x, y, z, turn, () => {
      let row = 0;
      for (let a = -d / 2 + gap / 2; a < d / 2; a += gap, row++) {
        const colors = sets[Math.floor(row / 2) % sets.length], tall = size * (row % 4 < 2 ? 1 : 0.8);
        // A row seen from the side, and heads of leaves seen from above
        for (const s of [1, -1]) for (let b = -w / 2; b < w / 2 - 0.3; b += 1.2) this.sprig('rosette', V(b + 0.6, 0, a + s * 0.06), V(0, 0.25, s), 1.3, tall, this.pick(colors), this.r(0.85, 1.1), 0, true);
        for (let b = -w / 2 + 0.35; b < w / 2; b += size * 1.7) this.sprig('rosette', V(b, tall * 0.55, a), V(this.r(-0.3, 0.3), 1, this.r(-0.3, 0.3)), size * 1.5, size * 1.5, this.pick(colors), this.r(0.95, 1.2), this.rnd() * TAU);
      }
    });
  }
  /** Grass or reeds scattered over a patch. `spread` says where. */
  tufts(n: number, spread: () => P, colors: readonly number[], size = 0.35, tall = 1, kind: Sprig = 'tuft') {
    for (let i = 0; i < n; i++) {
      const s = size * this.r(1.6, 2.4), a = this.rnd() * Math.PI, at = V(...spread());
      this.sprig(kind, at, V(Math.sin(a), 0, Math.cos(a)), s, size * tall * this.r(0.8, 1.25), this.pick(colors), this.r(0.85, 1.15), 0, true);
    }
  }

  // ---- machines and things people left there

  /** A gardening machine: an arm on a carriage. It stands at 0,0,0 and works towards +z. */
  arm(x: number, y: number, z: number, turn: number, body = 0xf2ede0, accent = 0xe2703a, reach = 1, o: { work?: readonly (readonly [turn: number, far: number, high: number, hand: number, holds: number])[]; stay?: number; go?: number; late?: number } = {}) {
    const work = o.work ?? [[-0.6, 2.4, 1.5, 2.7, 0], [-0.6, 2.2, 2.3, 2.5, 0], [0.5, 2.6, 1.5, 2.7, 0], [0.5, 2.3, 2.4, 2.4, 0], [1.2, 2.2, 1.6, 2.8, 0], [0.2, 1.9, 2.9, 2.2, 0]].map(([t, f, h, d, k]) => [t, f * reach, h * reach, d, k]);
    const at = rounds(work, o.stay ?? 0.9, o.go ?? 1.8, o.late ?? 0);
    const l1 = Math.hypot(3 * reach - 1.3, 0.55), l2 = Math.hypot(0.7 * reach, 1.7 * reach + 0.55), l3 = 1.5 * reach;
    const angles = (t: number) => { const [, f, h, d] = at(t); return bend(1.3, l1, l2, l3 + 0.5, f, h, d); };
    this.put(x, y, z, turn, () => {
      this.box('metal', 0x3b4046, 0, 0, 0, 1.5, 0.35, 1.1);
      this.box('metal', body, 0, 0.35, 0, 1.15, 0.5, 0.9);
      this.box('screen', 0x7de3c8, 0, 0.45, 0.46, 0.6, 0.28, 0.02, 0, 0, 'f');
      const joint = (r: number) => this.tube('metal', 0x3b4046, [V(-r, 0, 0), V(r, 0, 0)], r * 0.95);
      const part = (hex: number, long: number, w: number, h: number) => this.sweep('metal', hex, [V(), V(0, long, 0)], w, h, { side: [1, 0, 0] });
      this.moving((t, q) => { q.rotation.y = at(t)[0]; }, () => {
        this.lathe('metal', accent, 0, 0, [[0.42, 0.85], [0.42, 1.1], [0, 1.1]]);
        this.moving((t, q) => { q.position.y = 1.3; q.rotation.x = angles(t)[0]; }, () => {
          part(body, l1, 0.4, 0.46);
          joint(0.34);
          // A strip of newer paint and a cable outside: it has been mended before
          this.box('metal', 0xd9a03c, 0, l1 * 0.55, 0, 0.42, 0.3 * reach, 0.48, 0, 0, 'fblr');
          this.small(() => this.tube('metal', 0x24282d, [V(0.25, 0.1, -0.1), V(0.4, l1 * 0.4, -0.3), V(0.3, l1 * 0.8, -0.24), V(0.2, l1, -0.1)], 0.045));
          this.moving((t, q) => { const [a, b] = angles(t); q.position.y = l1; q.rotation.x = b - a; }, () => {
            part(accent, l2, 0.3, 0.36);
            joint(0.32);
            this.moving((t, q) => { const [, b, c] = angles(t); q.position.y = l2; q.rotation.x = c - b; }, () => {
              part(body, l3, 0.22, 0.24);
              joint(0.24);
              for (const k of [0, 1, 2]) { const q = k * 2.094, c = Math.cos(q), s = Math.sin(q); this.sweep('metal', 0x5a6168, [V(0, l3, 0), V(c * 0.3, l3 + 0.25, s * 0.3), V(c * 0.14, l3 + 0.6, s * 0.14)], 0.07, 0.07); }
              if (work.some((w) => w[4])) this.moving((t, q) => { q.position.y = l3 + 0.45; q.scale.setScalar(at(t)[4] > 0.5 ? 1 : 0.001); }, () => this.box('plaster', 0xe8dcc2, 0, 0, 0, 0.6, 0.55, 0.5, 0, 0, 'fblrtu'));
            });
          });
        });
      });
    });
  }
  /** A carrier with four rotors. */
  drone(x: number, y: number, z: number, turn: number, load = true, accent = 0xe2703a) {
    this.put(x, y, z, turn, () => {
      this.lathe('metal', 0xf2ede0, 0, 0, [[0, -0.18], [0.35, -0.14], [0.5, 0], [0.35, 0.16], [0, 0.2]]);
      for (let k = 0; k < 4; k++) {
        const a = k * (TAU / 4) + 0.78, p = V(Math.cos(a) * 1.05, 0.12, Math.sin(a) * 1.05);
        this.rod('metal', 0x3b4046, [0, 0, 0], [p.x, p.y, p.z], 0.05);
        this.lathe('metal', k < 2 ? accent : 0xf2ede0, p.x, p.z, [[0.56, 0.06], [0.56, 0.2], [0.5, 0.2]], 10);
        this.put(p.x, 0.13, p.z, a, () => this.moving((t, q) => { q.rotation.y = t * (k % 2 ? 19 : -19); }, () => { for (const s of [0, Math.PI / 2]) this.box('metal', 0x2d3238, 0, 0, 0, 0.96, 0.02, 0.1, s, 0, 'tu'); }));
      }
      this.box('glow', 0x9dffd0, 0, -0.06, 0.48, 0.2, 0.07, 0.05, 0, 0, 'f');
      for (const s of [-1, 1]) this.rod('metal', 0x3b4046, [s * 0.3, -0.1, 0], [s * 0.36, -0.85, 0], 0.02);
      if (load) {
        this.crate(0, -1.4, 0, 0.3, 0.8);
      }
    });
  }

  /** An open crate of whatever was picked today. */
  crate(x: number, y: number, z: number, turn = 0, size = 1.2, fruit: readonly number[] = [0xe8842e, 0xf0a03c, 0xd9522c]) {
    this.put(x, y, z, turn, () => {
      const h = size * 0.5, c = this.pick(fruit);
      this.box('deck', 0xc9955a, 0, 0, 0, size, h, size, 0, 0, 'fbrl');
      this.quad('soil', tinted(c, 0.8), [-size * 0.48, h * 0.8, size * 0.48], [size * 0.48, h * 0.8, size * 0.48], [size * 0.48, h * 0.8, -size * 0.48], [-size * 0.48, h * 0.8, -size * 0.48], [0, 0, size, size]);
      this.small(() => { for (const [a, b] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) this.ball(tinted(c, this.r(0.8, 1.15)), (a + this.r(-0.12, 0.12)) * size * 0.25, h * (a ? 0.82 : 0.98), (b + this.r(-0.12, 0.12)) * size * 0.25, size * 0.21); });
    });
  }

  /** Rakes, spades and a hose, each in its place. */
  rack(x: number, y: number, z: number, turn = 0) {
    this.put(x, y, z, turn, () => {
      for (const s of [-1.5, 1.5]) this.box('wood', 0x9c6f43, s, 0, 0, 0.14, 2.2, 0.14);
      for (const h of [0.8, 1.8]) this.box('wood', 0xb98650, 0, h, 0, 3.1, 0.14, 0.1);
      this.small(() => {
        [0xe2703a, 0x3f7f86, 0xe0b040, 0xe2703a, 0x3f7f86, 0x55606a].forEach((c, i) => {
          const X = -1.15 + i * 0.46;
          this.rod('wood', 0xd8ab6c, [X, 0.25, 0.14], [X, 2.15, 0.1], 0.028);
          this.box('metal', c, X, 0.08, 0.16, i % 2 ? 0.3 : 0.36, i % 2 ? 0.36 : 0.12, 0.05);
        });
        this.lathe('plaster', 0x4c8f5a, 1.95, 0, [[0.4, 0.02], [0.42, 0.2], [0.4, 0.42], [0.28, 0.42]], 10);
      });
    });
  }

  /** Poles and boards round something being mended, with new wood waiting beside it. */
  scaffold(x: number, y: number, z: number, w: number, h: number, turn = 0) {
    this.put(x, y, z, turn, () => {
      for (let a = -w / 2; a <= w / 2 + 0.01; a += w / Math.max(1, Math.round(w / 2.4))) for (const d of [-0.55, 0.55]) this.rod('metal', 0xe0a63c, [a, 0, d], [a, h + 1, d], 0.05);
      for (let v = 2; v <= h + 0.1; v += 2) {
        this.box('deck', 0xd9a566, 0, v, 0, w + 0.4, 0.08, 1.2);
        for (const d of [-0.55, 0.55]) this.rod('metal', 0xe0a63c, [-w / 2, v + 0.9, d], [w / 2, v + 0.9, d], 0.035);
      }
      this.rod('metal', 0xe0a63c, [-w / 2, 0, 0.55], [w / 2, h, 0.55], 0.035);
      this.small(() => this.box('deck', 0xe8b878, w / 2 + 1.6, 0, 0, 0.8, 0.34, 3.4));
    });
  }

  /** A launch pad as it might look here: a plate with a painted ring. */
  pad(x: number, y: number, z: number, ring = 0xf6c445, plate = 0x35505a) {
    this.lathe('metal', plate, x, z, [[1.55, y], [1.35, y + 0.1], [0, y + 0.1]]);
    this.lathe('glow', ring, x, z, [[1.2, y + 0.115], [1.02, y + 0.115]]);
    this.lathe('plaster', ring, x, z, [[0.42, y + 0.115], [0, y + 0.115]]);
  }

  /** How much was built, for judging what it costs to draw. */
  size() {
    return (Object.keys(this.parts) as Part[]).map((p) => `${p} ${Math.round(this.parts[p].reduce((n, b) => n + (b?.idx.length ?? 0) / 3, 0) / 100) / 10}k`).join(', ') + ' triangles';
  }
}
