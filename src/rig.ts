/** Jointed bodies: armour shapes made in code, merged into one skinned mesh per character. */
import * as THREE from 'three';
import { lookOf, MARKS, SURFACE, surface, type Look, type Mark } from './armour.ts';
import { MOVES } from './moves.ts';
import type { Reloading } from './reloads.ts';

export type V3 = [number, number, number];

/** Everything a body can be blended towards: the shared moves, and what animate.ts works out by itself. */
export const POSES = [...MOVES, 'slide', 'fly', 'carry', 'fort', 'over', 'salvo', 'siege', 'throw', 'slug', 'lob', 'field', 'suitUp'] as const;
export type Pose = (typeof POSES)[number];

/** Joints every character has. Suits add armour pieces, and some add wings, tails or a ring. */
export interface Dims {
  hip: V3;
  /** thigh, shin, and height of the ankle */
  leg: V3;
  chest: number;
  neck: number;
  shoulder: V3;
  arm: [number, number];
  /** where the hands go when aiming level: right, left */
  hands: [V3, V3];
}

/** How a character moves, on top of its proportions. */
export interface Style {
  /** longer strides look heavier */
  stride: number;
  /** how far the feet come up */
  lift: number;
  /** half the gap between the feet */
  stance: number;
  /** knees bent at rest, in metres */
  crouch: number;
  /** how much lower it goes while moving */
  prowl: number;
  /** forward hunch, in radians */
  hunch: number;
  bob: number;
  /** how far the hips swing over the foot that is down, in metres */
  rock: number;
  /** how far each footfall shakes the body, in metres */
  thud: number;
  /** how far it leans into starts, stops and turns */
  lean: number;
  /** how much the shoulders turn against the hips */
  swagger: number;
  /** seconds a landing takes to reach its lowest point */
  heft: number;
  /** slow rise and fall, as if weightless, in metres */
  drift: number;
  /** how far it lies down in fast flight, in radians */
  prone: number;
  /** its size next to a person, for what the hands do */
  reach: number;
}

/** One part of a suit that comes and goes by itself. */
export interface Piece {
  name: string;
  bone: THREE.Bone;
  index: number;
  rest: THREE.Vector3;
  /** when it locks on, from 0 to 1 through suiting up */
  lock: number;
  /** it comes off when armour falls to this share */
  breakAt: number;
  /** where it flies in from, seen from the body */
  from: THREE.Vector3;
  /** closed over the pilot; false before it locks and after it broke off */
  on: boolean;
  /** 1 as it locks on, then fades */
  flash: number;
  /** joints that move with it, such as the flaps on a wing */
  parts: string[];
}

export type JetKind = 'hand' | 'foot' | 'back';

/** One foot, in the world. */
export interface Foot {
  p: THREE.Vector3;
  yaw: number;
  /** planted, and not moving until its next step */
  down: boolean;
  /** where the step under way started, and how far it has come */
  from: THREE.Vector3;
  fromYaw: number;
  k: number;
  k0: number;
  /** height of the ground it is heading for */
  floor: number;
  tip: number;
}

/** What animate.ts keeps between frames. */
export interface Rig {
  bones: Record<string, THREE.Bone>;
  rest: Record<string, THREE.Vector3>;
  dims: Dims;
  style: Style;
  skeleton: THREE.Skeleton;
  hull: THREE.BufferGeometry;
  pieces: Piece[];
  /** light of the seams and heat of the plates, by bone */
  plates: Float32Array;
  jets: { bone: THREE.Bone; kind: JetKind; size: number; index: number }[];
  /** the same for everyone in this suit: what `shed` needs to turn a piece into scrap */
  body: Body;
  baked: Baked;
  /** moves wings, rings and other extras */
  extra?: (r: Rig, dt: number, load: Reloading) => void;
  /** where the magazine sits */
  cell?: THREE.Vector3;
  /** which gun is in hand, and how long since that changed */
  held: number;
  swapT: number;
  last?: THREE.Vector3;
  at: number;
  /** smoothed speed as the character sees it: right, up, forwards; `slow` trails behind it, so the gap is acceleration */
  vel: THREE.Vector3;
  slow: THREE.Vector3;
  phase: number;
  feet: [Foot, Foot];
  airT: number;
  air: number;
  fallen: number;
  landT: number;
  landed: number;
  recoil: number;
  /** seconds since the last shot */
  calm: number;
  /** eased share of each pose, by name */
  w: Record<string, number>;
  /** springs, as position and speed */
  dip: [number, number];
  hitX: [number, number];
  hitZ: [number, number];
  turnLag: [number, number];
  turn: number;
  yaw: number;
  /** height lost to steps underfoot, catching up */
  step: number;
  /** one-off actions such as a throw: how long ago each began */
  acts: Partial<Record<Pose, number>>;
  suitT: number;
  /** the person inside, while they can be seen */
  pilot?: THREE.Group;
  /** nothing has been drawn yet, so missing plates went missing earlier */
  fresh: boolean;
  /** how hard each kind of thruster works */
  jet: Record<JetKind, number>;
  /** how much of the body has dissolved, 0 to 1 */
  gone: { value: number };
  /** odds and ends the extras remember */
  aux: Record<string, number>;
}

// ---- shapes

interface BlockOpts {
  /** size of the top compared with the bottom, across and front to back */
  top?: [number, number];
  /** how far the top is moved across and back */
  shift?: [number, number];
  bevel?: number;
  /** stencils on its faces: which, how big in metres, and how far from the middle */
  marks?: Partial<Record<'front' | 'back' | 'left' | 'right' | 'top', [mark: Mark, size: number, across?: number, up?: number]>>;
}

const SIDES = { 1: 'back', 3: 'left', 5: 'front', 7: 'right' } as const;

/** A box with cut edges that can taper and slant: most armour is made of these. */
export function block(w: number, h: number, d: number, { top = [1, 1], shift = [0, 0], bevel, marks = {} }: BlockOpts = {}) {
  const b = Math.min(bevel ?? 0.03, w * 0.45, h * 0.45, d * 0.45);
  const ring = (y: number, inset: number) => {
    const k = y / h + 0.5;
    const x = (w / 2) * (1 + (top[0] - 1) * k) - inset;
    const z = (d / 2) * (1 + (top[1] - 1) * k) - inset;
    const c = Math.min(b, x * 0.6, z * 0.6);
    const [ox, oz] = [shift[0] * k, shift[1] * k];
    return [[x, z - c], [x - c, z], [c - x, z], [-x, z - c], [-x, c - z], [c - x, -z], [x - c, -z], [x, c - z]].map(
      ([px, pz]): V3 => [px + ox, y, pz + oz],
    );
  };
  const rings = [ring(-h / 2, b), ring(-h / 2 + b, 0), ring(h / 2 - b, 0), ring(h / 2, b)];
  const out: number[] = [];
  const face: number[] = [];
  const mark: number[] = [];
  /** Corners, each with its place on the face and half the face's size there. */
  const tri = (side: keyof typeof marks | '', ...p: [V3, number, number, number, number][]) => {
    const m = side && marks[side];
    for (const [v, x, y, hw, hh] of p) {
      out.push(...v);
      face.push(x, y, hw, hh);
      if (m) mark.push((x - (m[2] ?? 0)) / m[1] + 0.5, (y - (m[3] ?? 0)) / m[1] + 0.5, MARKS.indexOf(m[0]) + 1);
      else mark.push(0, 0, 0);
    }
  };
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const side = r === 1 ? (SIDES as Record<number, keyof typeof marks | undefined>)[i] : undefined;
      // Seen from outside, the first corner is on the right
      const at = (k: number, other: number): [V3, number, number, number, number] => {
        const v = rings[r + k][other ? j : i];
        if (!side) return [v, 0, 0, 0, 0];
        const [a, b2] = [rings[r + k][i], rings[r + k][j]];
        const wide = Math.hypot(a[0] - b2[0], a[2] - b2[2]) / 2;
        const tall = Math.hypot(h - b * 2, side === 'front' || side === 'back' ? Math.abs(rings[1][i][2] - rings[2][i][2]) : Math.abs(rings[1][i][0] - rings[2][i][0])) / 2;
        return [v, other ? -wide : wide, k ? tall : -tall, wide, tall];
      };
      tri(side ?? '', at(0, 0), at(1, 1), at(0, 1));
      tri(side ?? '', at(0, 0), at(1, 0), at(1, 1));
    }
  }
  const lid = (r: 0 | 3, i: number): [V3, number, number, number, number] => {
    const p = rings[r];
    const [cx, cz] = [(p[0][0] + p[4][0]) / 2, (p[0][2] + p[4][2]) / 2];
    return [p[i], p[i][0] - cx, cz - p[i][2], Math.abs(p[0][0] - cx), Math.abs(p[1][2] - cz)];
  };
  for (let i = 1; i < 7; i++) {
    tri('', lid(0, 0), lid(0, i), lid(0, i + 1));
    tri('top', lid(3, 0), lid(3, i + 1), lid(3, i));
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
    .setAttribute('face', new THREE.Float32BufferAttribute(face, 4))
    .setAttribute('mark', new THREE.Float32BufferAttribute(mark, 3));
}

/** A plain box for small details: cheaper than a block, and not part of the outline. */
export function chip(w: number, h: number, d: number) {
  const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  for (const n of ['uv', 'normal']) geo.deleteAttribute(n);
  geo.userData.fine = true;
  return geo;
}

/** Lines round both ends of an upright round part, and on its lids. */
function banded(geo: THREE.BufferGeometry, h: number, r: number) {
  const { position: p, normal: n } = geo.attributes;
  const face = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const lid = Math.abs(n.getY(i)) > 0.98;
    face.set(lid ? [0, Math.hypot(p.getX(i), p.getZ(i)), 9, r] : [0, p.getY(i), 9, h / 2], i * 4);
  }
  geo.deleteAttribute('uv');
  return geo.setAttribute('face', new THREE.BufferAttribute(face, 4));
}
/** Enough sides to look round at its size. */
const round = (r: number, sides: number) => Math.max(sides, r > 0.075 ? 18 : r > 0.035 ? 14 : r > 0.018 ? 9 : 6);

/** Upright round part; `r2` is the top. */
export const tube = (r1: number, r2: number, h: number, sides = 8) => banded(new THREE.CylinderGeometry(r2, r1, h, round(Math.max(r1, r2), sides)), h, Math.min(r1, r2));
/** Round part pointing forwards; `front` and `back` are its radii. */
export const barrel = (front: number, back: number, len: number, sides = 8) => tube(back, front, len, sides).rotateX(-Math.PI / 2);
/** Smooth however few triangles it has. Large ones get a seam above and below the middle. */
export function ball(r: number, detail = 1) {
  const geo = new THREE.IcosahedronGeometry(r, Math.max(detail, r > 0.07 ? 3 : 2));
  geo.deleteAttribute('uv');
  if (r < 0.1) return geo;
  const p = geo.attributes.position;
  const face = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) face.set([0, p.getY(i), 9, r * 0.62], i * 4);
  return geo.setAttribute('face', new THREE.BufferAttribute(face, 4));
}
export const hoop = (r: number, thick: number, sides = 32, arc = Math.PI * 2) => new THREE.TorusGeometry(r, thick, thick > 0.02 ? 9 : 6, sides, arc);

/** A flat plate cut to an outline, for wings, fins and blades. Points are across and up; it is `thick` front to back. */
export function plate(points: [number, number][], thick: number) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(...p)));
  const bevel = thick * 0.35;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  }).translate(0, 0, bevel - thick / 2);
  // Its cut edges catch the light, like those of a block
  const n = geo.attributes.normal;
  const face = new Float32Array(n.count * 4).fill(9);
  for (let i = 0; i < n.count; i++) face.set(Math.abs(n.getZ(i)) < 0.9 && Math.abs(n.getZ(i)) > 0.1 ? [0, 0, 0, 0] : [0, 0, 9, 9], i * 4);
  geo.deleteAttribute('uv');
  return geo.setAttribute('face', new THREE.BufferAttribute(face, 4));
}

// ---- building

interface Part {
  joint: string;
  geo: THREE.BufferGeometry;
  color: number;
  glow: boolean;
}

const sideName = (s: number) => (s > 0 ? 'R' : 'L');

/** The most bones a character may have; the shaders below size their lists by it. */
const BONES = 88;

interface Joint {
  name: string;
  parent: string;
  at: V3;
  tilt?: number;
  /** armour, which can come off as scrap */
  loose?: boolean;
}

/**
 * Collects parts, placed as the person stands at rest: feet on the ground, limbs straight, facing -Z. Every suit is
 * drawn in the coordinates of the person wearing it, then made `size` times bigger and raised by the soles' `lift`.
 */
export class Body {
  parts: Part[] = [];
  jets: { kind: JetKind; size: number; color: number }[] = [];
  joints: Joint[] = [];
  pieces: { name: string; lock: number; breakAt: number; from: V3 }[] = [];
  extra?: Rig['extra'];
  dims: Dims;
  style: Style;
  private size: number;
  private lift: number;

  constructor(dims: Dims, style: Omit<Style, 'reach'>, size = 1, lift = 0) {
    this.size = size;
    this.lift = lift;
    this.style = { ...style, reach: size };
    const { hip, leg, chest, neck, shoulder, arm } = dims;
    this.joint('hips', '', [0, hip[1], hip[2]]);
    this.joint('chest', 'hips', [0, chest, 0]);
    this.joint('head', 'chest', [0, neck, 0]);
    this.joint('aim', 'chest', [0, shoulder[1], shoulder[2]]);
    for (const s of [1, -1]) {
      const n = sideName(s);
      this.joint('arm' + n, 'aim', [s * shoulder[0], shoulder[1], shoulder[2]]);
      this.joint('fore' + n, 'arm' + n, [s * shoulder[0], shoulder[1] - arm[0], shoulder[2]]);
      this.joint('leg' + n, 'hips', [s * hip[0], hip[1], hip[2]]);
      this.joint('shin' + n, 'leg' + n, [s * hip[0], hip[1] - leg[0], hip[2]]);
      this.joint('foot' + n, 'shin' + n, [s * hip[0], hip[1] - leg[0] - leg[1], hip[2]]);
    }
    const put = (v: V3): V3 => this.put(v);
    const y = (n: number) => put([0, n, 0])[1];
    this.dims = {
      hip: put(hip), leg: [leg[0] * size, leg[1] * size, y(leg[2])], chest: y(chest), neck: y(neck),
      shoulder: put(shoulder), arm: [arm[0] * size, arm[1] * size], hands: [put(dims.hands[0]), put(dims.hands[1])],
    };
  }

  private put([x, y, z]: V3): V3 {
    return [x * this.size, y * this.size + this.lift, z * this.size];
  }

  joint(name: string, parent: string, at: V3, more: Partial<Joint> = {}) {
    this.joints.push({ name, parent, at: this.put(at), ...more });
  }

  /**
   * An armour piece on its own joint. `lock` is when it closes during suiting up, `breakAt` the share of armour at
   * which it comes off, and `from` which way it flies in. Names ending in * make one for each side, the left a little later.
   */
  piece(name: string, joint: string, at: V3, lock: number, breakAt = 0, from: V3 = [0.6, 0.5, 0.9]) {
    if (!name.endsWith('*')) {
      this.joint(name, joint, at, { loose: true });
      this.pieces.push({ name, lock, breakAt, from });
      return;
    }
    for (const s of [1, -1]) {
      const [n, side] = [name.replace('*', sideName(s)), joint.replace('*', sideName(s))];
      this.piece(n, side, [s * at[0], at[1], at[2]], lock + (s < 0 ? 0.045 : 0), breakAt && breakAt - (s < 0 ? 0.24 : 0), [s * from[0], from[1], from[2]]);
    }
  }

  add(joint: string, geo: THREE.BufferGeometry, color: number, at: V3, rot: V3 = [0, 0, 0], glow = false) {
    if (rot.some(Boolean)) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    geo.scale(this.size, this.size, this.size).translate(...this.put(at));
    const { face } = geo.attributes;
    if (face) for (let i = 0; i < face.array.length; i++) face.array[i] *= this.size;
    this.parts.push({ joint, geo, color, glow });
  }

  /** The same part on both sides. Joints ending in * get R or L; `make` is given 1 for right and -1 for left. */
  pair(joint: string, make: (s: number) => THREE.BufferGeometry, color: number, at: V3, rot: V3 = [0, 0, 0], glow = false) {
    for (const s of [1, -1]) {
      this.add(joint.replace('*', sideName(s)), make(s), color, [s * at[0], at[1], at[2]], [rot[0], s * rot[1], s * rot[2]], glow);
    }
  }

  /** A thruster. Its flame points down at rest, tipped back by `tilt`, and grows with how hard that kind is working. */
  jet(kind: JetKind, joint: string, at: V3, size: number, color: number, tilt = 0) {
    for (const s of joint.endsWith('*') ? [1, -1] : [1]) {
      this.joint('jet' + this.jets.length, joint.replace('*', sideName(s)), [s * at[0], at[1], at[2]], { tilt });
      this.jets.push({ kind, size, color });
    }
  }

  /** Orders the parts by joint, so each joint's shapes sit together. Call once everything is added. */
  done() {
    const rank = new Map(this.joints.map((j, i) => [j.name, i]));
    for (const p of this.parts) if (!rank.has(p.joint)) throw new Error(`no joint ${p.joint}`);
    if (this.joints.length > BONES) throw new Error(`${this.joints.length} joints`);
    this.parts.sort((a, b) => rank.get(a.joint)! - rank.get(b.joint)!);
    return this;
  }

  /** Merges some of the parts into one skinned geometry. `grow` pushes the surface out, for outlines. */
  private merge(pick: (p: Part) => boolean, grow = 0, surfaced = false) {
    const parts = this.parts.filter(pick).map((p) => {
      const geo = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      // Round parts come with their own, which are smooth
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const bone = this.joints.findIndex((j) => j.name === p.joint);
      return { bone, geo, look: (p.geo.userData.look as Look | undefined) ?? lookOf(p.color), pos: geo.attributes.position.array, nor: geo.attributes.normal.array };
    });
    const total = parts.reduce((n, p) => n + p.pos.length, 0);
    const pos = new Float32Array(total);
    const nor = new Float32Array(total);
    const bones = new Uint16Array((total / 3) * 4);
    const weights = new Float32Array((total / 3) * 4);
    let at = 0;
    for (const p of parts) {
      pos.set(p.pos, at);
      nor.set(p.nor, at);
      if (grow) {
        // Corners move out along the average of the faces that meet there, so the shell has no gaps
        const corner = new Map<number, number[]>();
        const keys: number[] = [];
        for (let i = 0; i < p.pos.length; i += 3) {
          const k = (Math.round(p.pos[i] * 1000) + 5000) * 1e8 + (Math.round(p.pos[i + 1] * 1000) + 5000) * 1e4 + Math.round(p.pos[i + 2] * 1000) + 5000;
          keys.push(k);
          const sum = corner.get(k);
          if (sum) for (let c = 0; c < 3; c++) sum[c] += p.nor[i + c];
          else corner.set(k, [p.nor[i], p.nor[i + 1], p.nor[i + 2]]);
        }
        keys.forEach((k, i) => {
          const sum = corner.get(k)!;
          const len = Math.hypot(...sum) || 1;
          for (let c = 0; c < 3; c++) pos[at + i * 3 + c] += (sum[c] / len) * grow;
        });
      }
      for (let i = at / 3; i < (at + p.pos.length) / 3; i++) {
        bones[i * 4] = p.bone;
        weights[i * 4] = 1;
      }
      at += p.pos.length;
    }
    const out = new THREE.BufferGeometry();
    if (surfaced) {
      const face = new Float32Array((total / 3) * 4).fill(9);
      const looks = new Float32Array(total);
      const mark = new Float32Array(total);
      let i = 0;
      for (const p of parts) {
        const { face: f, mark: m } = p.geo.attributes;
        if (f) face.set(f.array, i * 4);
        else for (let k = 0; k < p.pos.length / 3; k++) face[(i + k) * 4] = face[(i + k) * 4 + 1] = 0;
        if (m) mark.set(m.array, i * 3);
        for (let k = 0; k < p.pos.length; k += 3) looks.set(p.look, i * 3 + k);
        i += p.pos.length / 3;
      }
      out.setAttribute('face', new THREE.BufferAttribute(face, SURFACE.face));
      out.setAttribute('look', new THREE.BufferAttribute(looks, SURFACE.look));
      out.setAttribute('mark', new THREE.BufferAttribute(mark, SURFACE.mark));
    }
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    // Shared by everyone in this suit, so nobody may throw it away
    out.userData.shared = true;
    return out;
  }

  /** The merged shapes, the same whoever is inside. */
  bake(): Baked {
    return { solid: this.merge((p) => !p.glow, 0, true), glow: this.merge((p) => p.glow), hull: this.merge((p) => !p.geo.userData.fine, 0.045), flames: this.flames(), scrap: new Map() };
  }

  /** Every flame in one shape: a coloured cone around a white-hot one, each on its thruster's joint. */
  private flames() {
    const parts = this.jets.flatMap((f, i) => {
      const bone = this.joints.findIndex((j) => j.name === 'jet' + i);
      const { at, tilt = 0 } = this.joints[bone];
      return [1, 0.5].map((k) => {
        const geo = new THREE.ConeGeometry(0.11 * k, k * 0.95, 7, 1, true).toNonIndexed().rotateX(Math.PI).translate(0, -k * 0.475, 0).rotateX(tilt).translate(...at);
        return { bone, geo, color: k === 1 ? new THREE.Color(f.color) : new THREE.Color(f.color).lerp(new THREE.Color(1, 1, 1), 0.65) };
      });
    });
    const out = new THREE.BufferGeometry();
    const all = <T>(n: number, fill: (p: (typeof parts)[0], i: number) => T[]) => parts.flatMap((p) => Array.from({ length: p.geo.attributes.position.count }, (_, i) => fill(p, i)).flat()).slice(0, n || undefined);
    out.setAttribute('position', new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.geo.attributes.position.array]), 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(all(0, (p) => p.color.toArray()) as number[], 3));
    out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(all(0, (p) => [p.bone, 0, 0, 0]) as number[], 4));
    out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(all(0, () => [1, 0, 0, 0]) as number[], 4));
    out.userData.shared = true;
    return out;
  }

  /** The same shapes in this body's colours. */
  paint(plain: Baked): Baked {
    const c = new THREE.Color();
    const tinted = (geo: THREE.BufferGeometry, glow: boolean) => {
      const col = new Float32Array(geo.attributes.position.array.length);
      let at = 0;
      for (const p of this.parts) {
        if (p.glow !== glow) continue;
        c.set(p.color);
        for (const end = at + (p.geo.index ?? p.geo.attributes.position).count * 3; at < end; at += 3) c.toArray(col, at);
      }
      const out = new THREE.BufferGeometry();
      for (const n in geo.attributes) out.setAttribute(n, geo.attributes[n]);
      out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      out.userData.shared = true;
      return out;
    };
    return { solid: tinted(plain.solid, false), glow: tinted(plain.glow, true), hull: plain.hull, flames: plain.flames, scrap: new Map() };
  }
}

export interface Baked {
  solid: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  hull: THREE.BufferGeometry;
  flames: THREE.BufferGeometry;
  /** single pieces, cut out the first time one comes off */
  scrap: Map<string, THREE.BufferGeometry>;
}

/** One armour piece on its own, with its middle at the joint. Uses the same points as the whole character. */
export function scrapOf(body: Body, baked: Baked, joint: string) {
  let geo = baked.scrap.get(joint);
  if (!geo) {
    const { solid } = baked;
    const bone = body.joints.findIndex((j) => j.name === joint);
    const at = body.joints[bone].at;
    const index = solid.attributes.skinIndex;
    let from = 0;
    while (from < index.count && index.getX(from) !== bone) from++;
    let to = from;
    while (to < index.count && index.getX(to) === bone) to++;
    geo = new THREE.BufferGeometry();
    for (const n of ['position', 'normal', 'color', ...Object.keys(SURFACE)]) {
      const { array, itemSize: k } = solid.attributes[n];
      geo.setAttribute(n, new THREE.BufferAttribute((array as Float32Array).slice(from * k, to * k), k));
    }
    geo.translate(-at[0], -at[1], -at[2]);
    geo.computeBoundingSphere();
    geo.userData.shared = true;
    baked.scrap.set(joint, geo);
  }
  return geo;
}

/** Drops one small cell of a body after another as `gone` rises. */
const CRUMBLE = '\n vec3 c3 = floor(vRest * 22.); float cell = fract(sin(dot(c3, vec3(12.99, 78.23, 37.72))) * 4375.85); if (cell < gone) discard;\n';

/** Lets every bone light its seams (x) and heat its plates (y) without a material of its own. */
function plated<T extends THREE.Material>(mat: T, plates: { value: Float32Array }, gone: { value: number }, glow: boolean) {
  mat.onBeforeCompile = (s) => {
    if (!glow) surface(s);
    s.uniforms.plates = plates;
    s.uniforms.gone = gone;
    s.vertexShader = `uniform vec2 plates[${BONES}]; varying vec2 vPlate;${glow ? ' varying vec3 vRest;' : ''}\n` + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPlate = plates[int(skinIndex.x)]; vRest = position;');
    s.fragmentShader =
      `varying vec2 vPlate; uniform float gone;${glow ? ' varying vec3 vRest;' : ''}\n` +
      // Breaks up in small cells, brightest just before each one goes
      (glow
        ? s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vPlate.x;' + CRUMBLE)
        : s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += (diffuseColor.rgb * 1.6 + vec3(.5, .3, .12)) * vPlate.y;' + CRUMBLE + ' totalEmissiveRadiance += vec3(1.2, .55, .2) * gone * step(cell, gone + .16);'));
  };
  mat.customProgramCacheKey = () => (glow ? 'plates-glow' : 'plates');
  return mat;
}

/** Every skinned part of a character moves with one skeleton. */
export function skin(geo: THREE.BufferGeometry, mat: THREE.Material, skeleton: THREE.Skeleton) {
  const m = new THREE.SkinnedMesh(geo, mat);
  m.bind(skeleton, new THREE.Matrix4());
  // Roomy enough for any pose, so it never has to be worked out from the vertices
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0), 3.4);
  return m;
}

const newFoot = (): Foot => ({ p: new THREE.Vector3(), yaw: 0, down: false, from: new THREE.Vector3(), fromYaw: 0, k: 1, k0: 0, floor: 0, tip: 0 });

/** Puts a body together: bones, meshes and flames. The rig is left in `userData.rig` for animate.ts. */
export function assemble(body: Body, baked: Baked): THREE.Group {
  const avatar = new THREE.Group();
  const bones: Rig['bones'] = {};
  const rest: Rig['rest'] = {};
  const at = new Map(body.joints.map((j) => [j.name, j.at]));
  for (const j of body.joints) {
    const b = new THREE.Bone();
    b.name = j.name;
    b.position.set(...j.at);
    b.rotation.x = j.tilt ?? 0;
    if (j.parent) b.position.sub(new THREE.Vector3(...at.get(j.parent)!));
    (bones[j.parent] ?? avatar).add(b);
    bones[j.name] = b;
    rest[j.name] = b.position.clone();
  }
  avatar.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(Object.values(bones));
  const plates = { value: new Float32Array(BONES * 2).map((_, i) => (i % 2 ? 0 : 1)) };
  const gone = { value: 0 };
  const solid = skin(baked.solid, plated(new THREE.MeshStandardMaterial({ vertexColors: true }), plates, gone, false), skeleton);
  solid.castShadow = true;
  const glow = skin(baked.glow, plated(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), plates, gone, true), skeleton);
  avatar.add(solid, glow);
  if (body.jets.length) {
    const flames = skin(
      baked.flames,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      skeleton,
    );
    flames.visible = false;
    avatar.userData.flames = flames;
    avatar.add(flames);
  }
  const cell = at.get('mag');
  const index = (n: string) => body.joints.findIndex((j) => j.name === n);
  const pieces: Piece[] = body.pieces.map((p) => ({
    name: p.name, bone: bones[p.name], index: index(p.name), rest: rest[p.name], lock: p.lock, breakAt: p.breakAt, from: new THREE.Vector3(...p.from).normalize(), on: true, flash: 0,
    parts: [p.name, ...body.joints.filter((j) => j.loose && j.name !== p.name && j.parent === p.name && !body.pieces.some((x) => x.name === j.name)).map((j) => j.name)],
  }));
  avatar.userData.rig = {
    bones, rest, skeleton, dims: body.dims, style: body.style, hull: baked.hull, extra: body.extra, pieces, body, baked,
    plates: plates.value, gone, cell: cell && new THREE.Vector3(...cell),
    jets: body.jets.map((f, i) => ({ bone: bones['jet' + i], kind: f.kind, size: f.size, index: i })),
    at: -9, vel: new THREE.Vector3(), slow: new THREE.Vector3(), phase: 0, feet: [newFoot(), newFoot()], airT: 0, air: 0, fallen: 0, landT: 9, landed: 0, recoil: 0, calm: 9,
    w: Object.fromEntries(POSES.map((p) => [p, 0])), dip: [0, 0], hitX: [0, 0], hitZ: [0, 0], turnLag: [0, 0], turn: 0, yaw: 0, step: 0, acts: {}, suitT: 1, held: 0, swapT: 9, fresh: true, jet: { hand: 0, foot: 0, back: 0 }, aux: {},
  } satisfies Rig;
  return avatar;
}
