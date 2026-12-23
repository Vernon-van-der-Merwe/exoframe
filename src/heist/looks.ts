/**
 * The two models: a ninja in hand-made cloth with leaves and solar cells, and a robot with nobody inside. Everything is
 * placed as they stand at rest, facing -Z with their feet at the origin, in metres. How they move is in poses.ts.
 */
import * as THREE from 'three';
import { DARK, look, STEEL, type Look } from '../armour.ts';
import { assemble, ball, barrel, block, Body, chip, hoop, tube, type Baked, type Dims, type Rig, type Style, type V3 } from '../rig.ts';

type Geo = THREE.BufferGeometry;
/** Which joints pull at a point besides the one it belongs to, and how much. */
type Bend = (x: number, y: number, z: number) => [joint: string, share: number][];

const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** 0 at `from`, 1 at `to`, smooth between, whichever is higher. */
const ease = (n: number, from: number, to: number) => {
  const k = clamp((n - from) / (to - from));
  return k * k * (3 - 2 * k);
};
const side = (s: number) => (s > 0 ? 'R' : 'L');

// ---- shapes

/** Cloth and skin give way at a joint instead of sliding over each other. */
function bends<T extends Geo>(geo: T, bend: Bend): T {
  geo.userData.bend = bend;
  return geo;
}

interface LoftOpts {
  sides?: number;
  /** half the opening at the front of each ring, in radians */
  open?: number[];
  /** how deep the points along the lower hem are, and how many */
  hem?: [depth: number, points: number];
  /** below 1 the rings are squarer */
  round?: number;
}
/** A soft shape through oval rings from the top down: [height, half width, half depth, across, back]. */
export function loft(rings: [y: number, rx: number, rz: number, cx?: number, cz?: number][], { sides = 14, open, hem, round = 1 }: LoftOpts = {}) {
  const p: number[] = [];
  const index: number[] = [];
  const cols = open ? sides + 1 : sides;
  const bow = (n: number) => Math.sign(n) * Math.abs(n) ** round;
  rings.forEach(([y, rx, rz, cx = 0, cz = 0], r) => {
    const gap = open?.[r] ?? 0;
    for (let i = 0; i < cols; i++) {
      // Starts and ends at the front, which is -z
      const a = gap + (i / sides) * (Math.PI * 2 - gap * 2);
      const cut = hem && r === rings.length - 1 ? hem[0] * Math.abs((((i / sides) * hem[1]) % 1) * 2 - 1) : 0;
      p.push(cx - bow(Math.sin(a)) * rx, y + cut, cz - bow(Math.cos(a)) * rz);
    }
  });
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < sides; i++) {
      const [a, b] = [r * cols + i, r * cols + ((i + 1) % cols)];
      index.push(a, a + cols, b, b, a + cols, b + cols);
    }
  if (!open)
    for (const [r, flip] of [[0, false], [rings.length - 1, true]] as const) {
      const mid = p.length / 3;
      const [y, , , cx = 0, cz = 0] = rings[r];
      p.push(cx, y, cz);
      for (let i = 0; i < sides; i++) index.push(mid, ...(flip ? [r * cols + ((i + 1) % sides), r * cols + i] : [r * cols + i, r * cols + ((i + 1) % sides)]));
    }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A round cord, cable or hose through some points. */
export function cord(points: V3[], r: number, steps = points.length * 3, sides = 6) {
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides);
  geo.deleteAttribute('uv');
  return geo;
}

/** A leaf that hangs down from its stem with its face to the back, folded along the middle. */
function leaf(long: number, wide: number, bow = 0.03, fold = 0.18) {
  const rows = [[0, 0.16], [0.16, 0.7], [0.42, 1], [0.7, 0.72], [1, 0.02]].map(([t, w]) => {
    const [y, z, x] = [-t * long, bow * (t * 2 - t * t * 2.6), (w * wide) / 2];
    return [[-x, y, z - x * fold], [0, y, z + 0.004], [x, y, z - x * fold]] as V3[];
  });
  const out: number[] = [];
  const quad = (a: V3, b: V3, c: V3, d: V3, back: number) => {
    const put = (...t: V3[]) => (back ? t.reverse() : t).forEach(([x, y, z]) => out.push(x, y, z - back));
    put(a, c, b);
    put(b, c, d);
  };
  for (const back of [0, 0.006])
    for (let r = 0; r + 1 < rows.length; r++) for (const i of [0, 1]) quad(rows[r][i], rows[r][i + 1], rows[r + 1][i], rows[r + 1][i + 1], back);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}

// ---- putting them together

interface Made {
  body: Body;
  baked: Baked;
}
const shapes = new Map<string, Baked>();
const made = new Map<string, Made>();

/** Shares points between joints where a part asked for it. Parts sit in the shape one after another. */
function soften(body: Body, geo: Geo) {
  const { position: p, skinIndex, skinWeight } = geo.attributes;
  const number = new Map(body.joints.map((j, i) => [j.name, i]));
  let at = 0;
  for (const part of body.parts) {
    if (part.glow) continue;
    const n = (part.geo.index ?? part.geo.attributes.position).count;
    const bend = part.geo.userData.bend as Bend | undefined;
    if (bend)
      for (let i = at; i < at + n; i++) {
        let left = 1;
        bend(p.getX(i), p.getY(i), p.getZ(i)).slice(0, 3).forEach(([joint, share], k) => {
          const w = Math.min(left, share);
          left -= w;
          skinIndex.setComponent(i, k + 1, number.get(joint)!);
          skinWeight.setComponent(i, k + 1, w);
        });
        skinWeight.setX(i, left);
      }
    at += n;
  }
}

function build(name: string, tint: number, make: (tint: number) => Body): THREE.Group {
  const key = `${name} ${tint}`;
  let m = made.get(key);
  if (!m) {
    const body = make(tint).done();
    let plain = shapes.get(name);
    if (!plain) {
      plain = body.bake();
      soften(body, plain.solid);
      shapes.set(name, plain);
    }
    made.set(key, (m = { body, baked: body.paint(plain) }));
  }
  const avatar = assemble(m.body, m.baked);
  avatar.userData.tint = tint;
  // Nothing on a spy glows, so there is nothing to draw for that
  for (const c of [...avatar.children]) {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh || mesh.geometry.attributes.position.count) continue;
    avatar.remove(mesh);
    (mesh.material as THREE.Material).dispose();
  }
  return avatar;
}

/** How they move is worked out in poses.ts: of the shared numbers only those for the feet count here. */
const style = (more: Partial<Style>): Style => ({ stride: 1, lift: 0.2, stance: 0.12, crouch: 0, prowl: 0, hunch: 0, bob: 0, rock: 0, thud: 0, lean: 0, swagger: 0, heft: 0.1, drift: 0, prone: 0, reach: 1, ...more });

// ---- the spy

export const SPY_DIMS: Dims = { hip: [0.095, 0.93, 0], leg: [0.42, 0.42, 0.09], chest: 1.05, neck: 1.52, shoulder: [0.158, 1.43, 0], arm: [0.28, 0.27], hands: [[0.2, 0.9, 0], [0.2, 0.9, 0]] };
/** Where the ends of the scarf are tied, on the chest joint. */
export const KNOT: V3[] = [[-0.075, 0.465, 0.13], [-0.045, 0.45, 0.14]];

const NIGHT = 0x222d30;
const MOSS = 0x333f2c;
const LINEN = 0x6b5e47;
const BARK = 0x4a3a2c;
const COPPER = 0xb06a35;
const CELL = 0x18234c;
const LEAF = 0x466b30;
const SKIN = 0x9a6b4c;
const WOVEN: Look = [0.95, 0, 0];
/** Dull enough not to catch a light */
const BEATEN: Look = [0.5, 0.45, 0];
const GLASS: Look = [0.25, 0.3, 0];

/** A player's colour as plant dye takes it. */
const dyed = (tint: number, k = 0.46) => new THREE.Color(tint).lerp(new THREE.Color(0x3b3a2c), 1 - k).multiplyScalar(0.25).getHex();

function spy(tint: number): Body {
  const b = new Body(SPY_DIMS, style({ stride: 0.95, lift: 0.17, stance: 0.09 }));
  const dye = dyed(tint);
  const [hx, sx] = [SPY_DIMS.hip[0], SPY_DIMS.shoulder[0]];
  const cloth = <T extends Geo>(g: T) => look(g, WOVEN);
  const copper = <T extends Geo>(g: T) => look(g, BEATEN);
  const glass = <T extends Geo>(g: T) => look(g, GLASS);
  b.joint('handR', 'foreR', [sx, 0.88, 0]);
  b.joint('handL', 'foreL', [-sx, 0.88, 0]);

  // Legs: wide trousers tied below the knee, bound shins, soft shoes with a split toe
  // What the skirt covers has its colour, so nothing shows where the two meet
  b.pair('leg*', () => cloth(bends(loft([[1.02, 0.062, 0.07], [0.94, 0.093, 0.099], [0.86, 0.103, 0.112], [0.815, 0.102, 0.112]]), (_x, y) => [['hips', ease(y, 0.88, 1.03) * 0.85]])), MOSS, [hx, 0, 0]);
  b.pair('leg*', (s) => cloth(bends(loft([[0.9, 0.09, 0.1], [0.82, 0.1025, 0.1125], [0.7, 0.11, 0.12, 0.004], [0.6, 0.108, 0.118, 0.006], [0.51, 0.1, 0.108, 0.006, -0.006], [0.44, 0.098, 0.104, 0.004, 0.012], [0.385, 0.08, 0.086, 0, 0.014], [0.355, 0.05, 0.054, 0, 0.008]]),
    (_x, y) => [['hips', ease(y, 0.88, 1.03) * 0.85], ['shin' + side(s), ease(y, 0.58, 0.44)]])), NIGHT, [hx, 0, 0]);
  b.pair('shin*', () => cloth(tube(0.053, 0.056, 0.03, 12)), BARK, [hx, 0.362, 0.008], [0.06, 0, 0.05]);
  b.pair('shin*', () => cloth(loft([[0.37, 0.05, 0.054, 0, 0.008], [0.29, 0.051, 0.057, 0, 0.012], [0.19, 0.041, 0.045, 0, 0.006], [0.09, 0.036, 0.04]])), BARK, [hx, 0, 0]);
  for (const [i, y] of [0.325, 0.28, 0.236, 0.194, 0.153, 0.115].entries()) {
    const r = [0.0535, 0.0565, 0.054, 0.0495, 0.045, 0.0425][i];
    b.pair('shin*', () => cloth(tube(r - 0.002, r + 0.002, 0.037, 12)).scale(1, 1, 1.08), i % 3 === 1 ? 0x584c39 : LINEN, [hx, y, 0.01 - i * 0.001], [i % 2 ? 0.16 : -0.1, 0, i % 2 ? -0.12 : 0.16]);
  }
  b.pair('foot*', () => cloth(loft([[0.115, 0.036, 0.042, 0, 0.004], [0.08, 0.04, 0.062, 0, -0.012], [0.045, 0.043, 0.088, 0, -0.03], [0.016, 0.042, 0.092, 0, -0.03]], { round: 0.85 })), NIGHT, [hx, 0, 0]);
  b.pair('foot*', () => cloth(block(0.034, 0.042, 0.095, { top: [0.8, 0.75], shift: [0, 0.012], bevel: 0.013 })), NIGHT, [hx - 0.026, 0.034, -0.142], [0, 0.1, 0]);
  b.pair('foot*', () => cloth(block(0.044, 0.04, 0.078, { top: [0.8, 0.75], shift: [0, 0.012], bevel: 0.013 })), NIGHT, [hx + 0.019, 0.033, -0.13], [0, -0.14, 0]);
  b.pair('foot*', () => cloth(block(0.078, 0.014, 0.165, { bevel: 0.005 })), BARK, [hx, 0.008, -0.028]);
  b.pair('foot*', () => cloth(tube(0.047, 0.046, 0.018, 10)).scale(1, 1, 1.15), LINEN, [hx, 0.088, -0.004], [0.3, 0, 0]);

  // Body: a jacket crossed over the chest, a sash, and a short skirt cut into points
  b.add('hips', cloth(loft([[1.06, 0.11, 0.084], [0.99, 0.128, 0.1], [0.91, 0.126, 0.104], [0.85, 0.06, 0.07]])), NIGHT, [0, 0, 0]);
  b.add('chest', cloth(bends(loft([[1.525, 0.052, 0.055], [1.485, 0.09, 0.066], [1.445, 0.13, 0.08], [1.38, 0.14, 0.094, 0, -0.004], [1.28, 0.13, 0.098, 0, -0.005], [1.18, 0.113, 0.087], [1.1, 0.105, 0.08], [1.02, 0.112, 0.086]], { sides: 18 }), (_x, y) => [['hips', ease(y, 1.16, 1.04)]])), MOSS, [0, 0, 0]);
  for (const s of [1, -1]) b.add('chest', cloth(block(0.046, 0.3, 0.018, { bevel: 0.007 })), s > 0 ? dye : BARK, [s * 0.05, 1.37, s > 0 ? -0.108 : -0.1], [0.1, 0, s * 0.42]);
  b.add('hips', cloth(bends(loft([[1.055, 0.114, 0.09], [0.99, 0.15, 0.13], [0.91, 0.19, 0.168], [0.79, 0.205, 0.186]], { sides: 24, hem: [0.07, 6] }), (x, y) => {
    const k = ease(y, 1.02, 0.84) * 0.92;
    const r = ease(x, -0.06, 0.06);
    return [['legR', k * r], ['legL', k * (1 - r)]];
  })), MOSS, [0, 0, 0]);
  b.add('hips', cloth(loft([[1.1, 0.118, 0.092], [1.075, 0.13, 0.102], [1.03, 0.132, 0.104], [1.005, 0.122, 0.096]], { sides: 18 })), dye, [0, 0, 0]);
  b.add('hips', cloth(cord([[-0.13, 1.06, -0.03], [-0.03, 1.045, -0.112], [0.08, 1.05, -0.1], [0.137, 1.045, 0.01], [0.06, 1.05, 0.105], [-0.07, 1.045, 0.1], [-0.13, 1.055, 0.03]], 0.007)), LINEN, [0, 0, 0]);
  // The knot of the sash at the left, two pouches and a gourd at the back
  b.add('hips', cloth(ball(0.033, 1).scale(1, 0.8, 0.9)), dye, [-0.125, 1.045, -0.045]);
  b.add('hips', cloth(block(0.045, 0.17, 0.016, { top: [0.6, 1], bevel: 0.006 })), dye, [-0.145, 0.96, -0.055], [0.05, 0.6, -0.12]);
  b.add('hips', cloth(block(0.07, 0.075, 0.045, { top: [0.9, 0.8], bevel: 0.014 })), BARK, [0.095, 1.015, 0.105], [0, 0.5, 0]);
  b.add('hips', copper(tube(0.009, 0.009, 0.01, 8)), COPPER, [0.112, 1.03, 0.128], [Math.PI / 2, 0, 0.5]);
  b.add('hips', cloth(loft([[0.055, 0.012, 0.012], [0.03, 0.024, 0.024], [0.008, 0.017, 0.017], [-0.025, 0.036, 0.036], [-0.055, 0.02, 0.02]], { sides: 10 })), 0x6b4f2e, [-0.075, 0.985, 0.118], [0.15, 0, 0.2]);

  // On the back: a fan of leaves, three of them solar cells set in copper, under a collar of living ones
  const fan = (geo: Geo, color: number, turn: number, tilt: number, [x, y, z]: V3) => b.add('chest', geo.applyMatrix4(new THREE.Matrix4().makeRotationX(-tilt)), color, [x, y, z], [0, turn * 0.42, turn]);
  for (const s of [1, -1]) {
    fan(cloth(leaf(0.29, 0.13)), MOSS, s * 1.02, 0.2, [s * 0.05, 1.45, 0.082]);
    fan(copper(leaf(0.34, 0.128)), COPPER, s * 0.52, 0.24, [s * 0.034, 1.458, 0.094]);
    fan(glass(leaf(0.318, 0.108)), CELL, s * 0.52, 0.24, [s * 0.034, 1.455, 0.099]);
  }
  fan(copper(leaf(0.38, 0.136)), COPPER, 0, 0.27, [0, 1.462, 0.104]);
  fan(glass(leaf(0.356, 0.116)), CELL, 0, 0.27, [0, 1.458, 0.109]);
  for (const [t, len] of [[0, 0.33], [0.52, 0.3], [-0.52, 0.3]]) {
    // Ribs, as thin as the copper they are made of
    fan(copper(chip(0.007, len * 0.88, 0.006)).translate(0, -len * 0.47, 0.026), COPPER, t, 0.27 - Math.abs(t) * 0.06, [Math.sin(t) * 0.066, 1.458, 0.108 - Math.abs(t) * 0.018]);
    for (const k of [0.3, 0.5, 0.7]) fan(copper(chip(0.075 * (1.15 - k * 0.6), 0.004, 0.005)).translate(0, -len * k, 0.021), COPPER, t, 0.27 - Math.abs(t) * 0.06, [Math.sin(t) * 0.066, 1.458, 0.108 - Math.abs(t) * 0.018]);
  }
  for (const [t, len, color] of [[-0.9, 0.12, LEAF], [-0.45, 0.13, 0x3a5a29], [0, 0.12, LEAF], [0.4, 0.13, 0x567c39], [0.85, 0.12, 0x3a5a29]] as const) fan(cloth(leaf(len, 0.07, 0.03)), color, t, 0.5, [t * 0.075, 1.475, 0.1]);
  // Leaves over the shoulders, sewn on in two rows
  for (const s of [1, -1]) {
    for (const [turn, y, x, len] of [[0.35, 1.44, 0.02, 0.15], [-0.35, 1.44, 0.02, 0.15], [0, 1.47, 0, 0.13]]) b.add('arm' + side(s), cloth(leaf(len * 0.85, 0.085, 0.02)).rotateX(-0.1).rotateY((s * Math.PI) / 2), turn ? 0x2c3828 : MOSS, [s * (sx + 0.03 + x * 0.6), y, 0], [turn * -0.9, 0, s * 0.12]);
  }
  // A woven strap across the chest with something green growing out of it
  b.add('chest', cloth(block(0.036, 0.37, 0.014, { bevel: 0.005 })), LINEN, [-0.012, 1.29, -0.112], [0.02, 0, -0.62]);
  for (const [x, y, t, l] of [[-0.098, 1.42, 0.9, 0.07], [-0.082, 1.41, 0.1, 0.06], [-0.112, 1.43, 1.9, 0.065], [-0.07, 1.4, -0.7, 0.05]]) b.add('chest', cloth(leaf(l, 0.04, 0.015)).rotateY(Math.PI), t > 1 ? 0x567c39 : LEAF, [x, y, -0.122], [0.35, 0, t + Math.PI]);
  b.add('chest', copper(hoop(0.018, 0.005, 12)), COPPER, [0.058, 1.235, -0.112]);

  // Arms: a short wide sleeve, bound forearms, a copper guard with a strip of cells on the left one
  b.pair('arm*', (s) => cloth(bends(loft([[1.47, 0.026, 0.032, -0.02], [1.44, 0.046, 0.053, -0.008], [1.38, 0.05, 0.056], [1.28, 0.044, 0.049], [1.19, 0.044, 0.049], [1.13, 0.048, 0.053], [1.08, 0.054, 0.059]], { sides: 12 }), (_x, y) => [['chest', ease(y, 1.41, 1.49) * 0.75], ['fore' + side(s), ease(y, 1.2, 1.1)]])), NIGHT, [sx, 0, 0]);
  b.pair('fore*', () => cloth(loft([[1.15, 0.036, 0.038], [1.08, 0.037, 0.039], [0.98, 0.032, 0.034], [0.885, 0.025, 0.028]], { sides: 10 })), BARK, [sx, 0, 0]);
  for (const [i, y] of [1.055, 1.018, 0.981, 0.944, 0.91].entries()) {
    const r = 0.0405 - i * 0.0022;
    b.pair('fore*', () => cloth(tube(r - 0.001, r + 0.001, 0.031, 10)), i === 1 ? 0x584c39 : LINEN, [sx, y, 0], [i % 2 ? 0.15 : -0.12, 0, i % 2 ? -0.14 : 0.14]);
  }
  b.add('foreL', copper(block(0.014, 0.13, 0.058, { top: [1, 1.15], bevel: 0.005 })), COPPER, [-sx - 0.042, 0.99, 0]);
  for (const y of [0.95, 0.99, 1.03]) b.add('foreL', glass(block(0.006, 0.032, 0.044, { bevel: 0.002 })), CELL, [-sx - 0.051, y, 0]);
  b.pair('hand*', () => cloth(loft([[0.89, 0.024, 0.029], [0.862, 0.021, 0.037, -0.002], [0.82, 0.018, 0.04, -0.004], [0.802, 0.014, 0.036, -0.006]], { sides: 10, round: 0.8 })), LINEN, [sx, 0, 0]);
  for (const [z, l] of [[-0.028, 0.058], [-0.01, 0.066], [0.009, 0.062], [0.026, 0.05]]) {
    b.pair('hand*', () => cloth(block(0.017, l * 0.62, 0.0165, { bevel: 0.006 })), SKIN, [sx - 0.008, 0.806 - l * 0.28, z], [0, 0, -0.14]);
    b.pair('hand*', () => cloth(block(0.0155, l * 0.55, 0.015, { bevel: 0.006 })), SKIN, [sx - 0.017, 0.806 - l * 0.78, z], [0, 0, -0.45]);
  }
  b.pair('hand*', () => cloth(block(0.018, 0.052, 0.019, { bevel: 0.007 })), SKIN, [sx - 0.012, 0.828, -0.047], [0.55, 0, -0.2]);

  // Head: a wrapped face with only the eyes free, and a deep hood that ends in a point at the back
  b.add('head', cloth(loft([[1.77, 0.05, 0.06], [1.735, 0.08, 0.094, 0, -0.006], [1.69, 0.083, 0.1, 0, -0.01]])), 0x1c2322, [0, 0, 0]);
  b.add('head', cloth(loft([[1.71, 0.076, 0.09, 0, -0.006], [1.66, 0.079, 0.093, 0, -0.008], [1.58, 0.066, 0.08, 0, -0.012], [1.51, 0.048, 0.052]])), 0x1c2322, [0, 0, 0]);
  // Skin only at the front: seen through in the dark, the back of the hood would show it
  const bare = Math.PI * 0.62;
  b.add('head', cloth(loft([[1.712, 0.078, 0.092, 0, 0.007], [1.675, 0.0805, 0.0945, 0, 0.009], [1.635, 0.0785, 0.0925, 0, 0.01]], { sides: 8, open: [bare, bare, bare] }).rotateY(Math.PI)), SKIN, [0, 0, 0]);
  b.add('head', cloth(loft([[1.652, 0.083, 0.099, 0, -0.009], [1.63, 0.087, 0.112, 0, -0.014], [1.6, 0.083, 0.11, 0, -0.016], [1.555, 0.07, 0.094, 0, -0.012], [1.505, 0.058, 0.064]])), 0x232c2b, [0, 0, 0]);
  for (const [y, t] of [[1.622, 0.1], [1.588, -0.12]]) b.add('head', cloth(hoop(0.086, 0.007, 22)).scale(1, 1.27, 1).rotateX(Math.PI / 2), 0x2f3a37, [0, y, -0.014], [t, 0, t * 0.5]);
  b.add('head', cloth(block(0.156, 0.022, 0.03, { bevel: 0.009 })), 0x1c2322, [0, 1.7, -0.1], [-0.1, 0, 0]);
  b.pair('head', () => cloth(block(0.03, 0.012, 0.008, { bevel: 0.003 })), 0xd9d3bd, [0.034, 1.672, -0.1], [0, -0.2, 0.12]);
  b.pair('head', () => cloth(block(0.012, 0.013, 0.008, { bevel: 0.003 })), 0x1d1a16, [0.033, 1.672, -0.1025], [0, -0.2, 0]);
  const hood: Parameters<typeof loft>[0] = [[1.83, 0.008, 0.012, 0, 0.012], [1.818, 0.042, 0.056, 0, 0.016], [1.79, 0.072, 0.093, 0, 0.014], [1.762, 0.087, 0.113, 0, 0.008], [1.73, 0.096, 0.128, 0, 0.0], [1.68, 0.106, 0.132, 0, -0.002], [1.63, 0.104, 0.126, 0, 0.006], [1.585, 0.1, 0.12, 0, 0.012], [1.535, 0.118, 0.12, 0, 0.012], [1.49, 0.158, 0.128, 0, 0.008], [1.44, 0.182, 0.136, 0, 0.004]];
  const open = [0, 0, 0.22, 0.45, 0.6, 0.74, 0.7, 0.5, 0, 0, 0];
  const cowl = loft(hood, { sides: 20, open });
  const spot = cowl.attributes.position;
  for (let i = 0; i < spot.count; i++) {
    // The back of it is drawn out into a soft point that hangs a little
    const [x, y, z] = [spot.getX(i), spot.getY(i), spot.getZ(i)];
    const pull = Math.exp(-(((y - 1.765) / 0.042) ** 2) - (x / 0.045) ** 2) * ease(z, 0.03, 0.11);
    spot.setXYZ(i, x * (1 - pull * 0.3), y - pull * 0.022, z + pull * 0.105);
  }
  cowl.computeVertexNormals();
  b.add('head', cloth(bends(cowl, (_x, y) => [['chest', ease(y, 1.6, 1.52)]])), MOSS, [0, 0, 0]);
  const rim = (s: number): V3[] => hood.slice(1, 8).map(([y, rx, rz, , cz = 0], i) => [s * Math.sin(open[i + 1]) * rx, y, cz - Math.cos(open[i + 1]) * rz]);
  b.add('head', cloth(bends(cord([...rim(1).slice(1).reverse(), ...rim(-1).slice(1)], 0.0085, 34, 6), (_x, y) => [['chest', ease(y, 1.59, 1.49)]])), 0x33422f, [0, 0, 0]);
  // The scarf round the neck; its ends are loose, see Ribbon
  b.add('chest', cloth(hoop(0.092, 0.03, 20)).scale(1.08, 0.98, 1).rotateX(Math.PI / 2), dye, [0, 1.53, 0.006], [0.2, 0, 0.1]);
  b.add('chest', cloth(hoop(0.082, 0.026, 20)).scale(1.05, 1, 1).rotateX(Math.PI / 2), dye, [0, 1.56, 0], [-0.1, 0, -0.1]);
  b.add('chest', cloth(ball(0.03, 1).scale(1.2, 0.9, 0.8)), dye, [-0.075, 1.515, 0.1]);
  return b;
}
export const buildSpy = (tint: number) => build('spy', tint, spy);

/** A loose end of cloth that trails behind whoever wears it. */
export class Ribbon {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private at: THREE.Vector3[];
  private was: THREE.Vector3[];
  private gap: number;
  private wide: number;
  private seed: number;
  private fresh = true;

  constructor(tint: number, long: number, wide: number, seed: number, points = 9) {
    this.gap = long / (points - 1);
    this.wide = wide;
    this.seed = seed;
    this.at = Array.from({ length: points }, () => new THREE.Vector3());
    this.was = this.at.map((p) => p.clone());
    const geo = new THREE.BufferGeometry();
    const n = points * 2;
    for (const name of ['position', 'normal']) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const dye = new THREE.Color(dyed(tint));
    const band = new THREE.Color(dyed(tint, 0.3)).multiplyScalar(0.7);
    const color: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < points; i++) {
      const c = i === points - 2 || i === points - 4 ? band : dye;
      color.push(...c.toArray(), ...c.toArray());
      if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /**
   * Everything in the world. `knot` is where it is tied, `right` and `back` the wearer's own, `body` the middle of their
   * chest and hips, which it lies on, `floor` how high the ground is and `home` what the mesh is drawn from.
   */
  step(knot: THREE.Vector3, right: THREE.Vector3, back: THREE.Vector3, body: [THREE.Vector3, THREE.Vector3], floor: number, home: THREE.Vector3, now: number, dt: number) {
    const { at, was, gap } = this;
    if (this.fresh || at[0].distanceToSquared(knot) > 4) {
      at.forEach((p, i) => was[i].copy(p.copy(knot).addScaledVector(back, i * gap * 0.5)).setY((p.y = Math.max(floor + 0.03, knot.y - i * gap * 0.86))));
      this.fresh = false;
    }
    const start = from.copy(at[0]);
    const steps = Math.max(1, Math.min(4, Math.round(dt * 90)));
    const h = Math.min(dt, 0.05) / steps;
    const keep = Math.exp(-2.6 * h);
    const speed = start.distanceTo(knot) / Math.max(dt, 1e-3);
    for (let n = 1; n <= steps; n++) {
      at[0].lerpVectors(start, knot, n / steps);
      for (let i = 1; i < at.length; i++) {
        const p = at[i];
        v.subVectors(p, was[i]).multiplyScalar(keep);
        was[i].copy(p);
        p.add(v);
        // It flutters the faster it goes, and never hangs quite still
        const flap = Math.sin(now * (5 + speed * 1.4) + this.seed - i * 0.9) * (0.25 + speed * 0.9) * h * h * (2 + i * 0.6);
        p.addScaledVector(right, flap);
        p.y += Math.cos(now * (4 + speed) + this.seed * 2 - i) * 0.5 * speed * h * h - 8.5 * h * h;
      }
      for (let k = 0; k < 4; k++) {
        for (let i = 1; i < at.length; i++) {
          v.subVectors(at[i], at[i - 1]);
          const d = v.length() || 1e-4;
          const off = (d - gap) / d;
          if (i === 1) at[i].addScaledVector(v, -off);
          else at[i].addScaledVector(v, -off * 0.5), at[i - 1].addScaledVector(v, off * 0.5);
        }
      }
      for (let i = 1; i < at.length; i++) {
        const p = at[i];
        // Round the body, which is a thick line from the chest to the hips
        seg.subVectors(body[1], body[0]);
        const t = clamp(v.subVectors(p, body[0]).dot(seg) / Math.max(1e-4, seg.lengthSq()));
        v.copy(body[0]).addScaledVector(seg, t).sub(p).negate();
        const d = v.length();
        const r = i < 2 ? 0.13 : 0.17;
        if (d < r) {
          p.addScaledVector(d > 0.01 ? v.divideScalar(d) : v.copy(back), r - d);
          // Cloth lies still on cloth
          was[i].lerp(p, 0.35);
        }
        if (p.y < floor + 0.025) p.y = floor + 0.025;
      }
    }
    const { position, normal } = this.mesh.geometry.attributes;
    at.forEach((p, i) => {
      const a = at[Math.max(0, i - 1)];
      const b = at[Math.min(at.length - 1, i + 1)];
      seg.subVectors(b, a).normalize();
      // Turns a little along its length, so it is never seen edge on all the way
      v.copy(right).addScaledVector(back, Math.sin(this.seed + i * 0.5 + now * 0.6) * 0.45);
      v.addScaledVector(seg, -v.dot(seg)).normalize();
      from.crossVectors(seg, v);
      const w = (this.wide / 2) * (0.62 + 0.5 * Math.min(1, i / 3)) * (i === at.length - 1 ? 0.75 : 1);
      for (const s of [0, 1]) {
        const k = i * 2 + s;
        const x = s ? w : -w;
        position.setXYZ(k, p.x - home.x + v.x * x, p.y - home.y + v.y * x, p.z - home.z + v.z * x);
        normal.setXYZ(k, from.x, from.y, from.z);
      }
    });
    position.needsUpdate = normal.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
const v = new THREE.Vector3();
const seg = new THREE.Vector3();
const from = new THREE.Vector3();

// ---- the guard

export const GUARD_DIMS: Dims = { hip: [0.2, 1.1, 0.02], leg: [0.48, 0.48, 0.14], chest: 1.3, neck: 2.02, shoulder: [0.45, 1.75, 0.02], arm: [0.4, 0.42], hands: [[0.27, 1.4, -0.2], [0.12, 1.45, -0.53]] };

const PLATE = 0x4a525e;
const DEEP = 0x323844;
const RUST = 0x6d4a3a;
const BONE = 0x8a8f96;
const NEON = 0xff2f9e;
const VISOR = 0x7df3ff;
/** Pure red: brighter would turn yellow */
const HOT = 0xff1408;
const RUBBER: Look = [0.85, 0.05, 0];
/** Where the torch comes from, seen from the robot's feet when it looks straight ahead: the same as torchOf() in rules.ts. */
export const TORCH_AT: V3 = [0.35, 1.95, 0];

/** One part of the gun: its shape, colour, place, turn, and whether it glows. */
type Put = (geo: Geo, color: number, at: V3, rot?: V3, glow?: boolean) => void;
/** The guard's gun, from the grip: x to the right, z back. The same in their hands as on their own screen. */
export function cannon(put: Put) {
  // Receiver, with a heavy block on top and the magazine drum under it
  put(block(0.12, 0.17, 0.34, { top: [0.8, 1], bevel: 0.022, marks: { right: ['bars', 0.07, 0.08], left: ['hazard', 0.1, 0.06] } }), PLATE, [0, 0.06, -0.08]);
  put(block(0.085, 0.05, 0.4, { bevel: 0.014 }), DEEP, [0, 0.158, -0.13]);
  put(block(0.14, 0.09, 0.12, { bevel: 0.02 }), RUST, [0, 0.045, 0.02]);
  put(tube(0.085, 0.085, 0.09, 12).rotateZ(Math.PI / 2), DEEP, [0, -0.065, -0.17]);
  put(tube(0.05, 0.05, 0.104, 10).rotateZ(Math.PI / 2), STEEL, [0, -0.065, -0.17]);
  for (let i = 0; i < 6; i++) put(chip(0.098, 0.02, 0.03), DARK, [0, -0.065 + Math.sin(i * 1.05) * 0.078, -0.17 + Math.cos(i * 1.05) * 0.078], [-i * 1.05, 0, 0]);
  // Stock and grip
  put(block(0.07, 0.12, 0.16, { top: [1, 0.8], bevel: 0.018 }), DEEP, [0, 0.04, 0.15]);
  put(block(0.09, 0.17, 0.045, { bevel: 0.016 }), DARK, [0, 0.03, 0.245]);
  put(block(0.05, 0.15, 0.06, { bevel: 0.014 }), DARK, [0, -0.08, 0.035], [0.22, 0, 0]);
  // A square shroud over a thick barrel, open at the sides where it runs hot
  put(barrel(0.04, 0.046, 0.5, 12), STEEL, [0, 0.07, -0.46]);
  for (const x of [-0.055, 0.055]) put(block(0.02, 0.12, 0.34, { bevel: 0.007 }), PLATE, [x, 0.07, -0.41]);
  put(block(0.13, 0.03, 0.36, { bevel: 0.01 }), PLATE, [0, 0.137, -0.41]);
  put(block(0.12, 0.028, 0.32, { bevel: 0.01 }), DEEP, [0, 0.004, -0.4]);
  for (const z of [-0.31, -0.38, -0.45, -0.52]) put(chip(0.134, 0.046, 0.02), DARK, [0, 0.07, z], [0.35, 0, 0]);
  // Muzzle: a slotted brake
  put(block(0.13, 0.13, 0.1, { bevel: 0.028 }), DEEP, [0, 0.07, -0.67]);
  put(block(0.136, 0.03, 0.03, { bevel: 0.006 }), RUST, [0, 0.07, -0.665]);
  put(barrel(0.05, 0.05, 0.012, 14), DARK, [0, 0.07, -0.722]);
  // Front handle, sights, a hose, and light where the charge sits
  put(block(0.045, 0.1, 0.055, { bevel: 0.014 }), DARK, [0, -0.045, -0.36], [-0.12, 0, 0]);
  for (const x of [-0.024, 0.024]) put(chip(0.01, 0.026, 0.03), DARK, [x, 0.195, 0.02]);
  put(chip(0.008, 0.03, 0.02), DARK, [0, 0.167, -0.57]);
  put(look(cord([[0.05, 0.02, 0.06], [0.095, -0.01, -0.02], [0.09, 0.02, -0.16], [0.062, 0.05, -0.24]], 0.012, 12), RUBBER), DARK, [0, 0, 0]);
  for (const s of [1, -1]) put(block(0.006, 0.014, 0.17, { bevel: 0.002 }), NEON, [s * 0.058, 0.108, -0.1], [0, 0, 0], true);
}

/** Three thick fingers and a thumb, closed round something. `s` is 1 for the right hand; the fingers start at the origin and go down. */
export function claw(put: Put, s: number, shut = 1) {
  put(block(0.095, 0.11, 0.13, { top: [0.85, 0.85], bevel: 0.024 }), DEEP, [0, -0.045, 0]);
  put(block(0.03, 0.085, 0.11, { bevel: 0.01 }), PLATE, [s * 0.05, -0.04, 0], [0, 0, s * 0.08]);
  for (const z of [-0.043, 0, 0.043]) {
    put(tube(0.018, 0.018, 0.038, 7).rotateX(Math.PI / 2), STEEL, [s * 0.018, -0.1, z]);
    put(block(0.034, 0.075, 0.034, { bevel: 0.009 }), PLATE, [s * (0.018 - 0.022 * shut), -0.132, z], [0, 0, -s * 0.75 * shut]);
    put(block(0.029, 0.062, 0.03, { bevel: 0.008 }), BONE, [s * (0.018 - 0.078 * shut), -0.152 + 0.022 * shut, z], [0, 0, -s * 1.9 * shut]);
  }
  put(block(0.034, 0.08, 0.036, { bevel: 0.009 }), PLATE, [-s * 0.052, -0.07, -0.05], [0.5, 0, s * 0.25]);
}

function guard(tint: number): Body {
  const d = GUARD_DIMS;
  const b = new Body(d, style({ stride: 0.86, lift: 0.17, stance: 0.24 }));
  const [hx, sx] = [d.hip[0], d.shoulder[0]];
  const rubber = <T extends Geo>(g: T) => look(g, RUBBER);
  const paint = new THREE.Color(tint).lerp(new THREE.Color(0x30343c), 0.12).getHex();
  b.joint('handR', 'foreR', [sx, 0.93, 0.02]);
  b.joint('handL', 'foreL', [-sx, 0.93, 0.02]);
  b.joint('torch', 'chest', TORCH_AT);
  b.joint('socket', 'chest', [0, 1.8, 0.3]);
  b.joint('cell', 'chest', [0, 1.83, 0.375]);
  b.joint('gun', 'aim', [0.27, 1.47, -0.22]);

  // Legs: bare rams and hoses above the knee, all the weight below it
  b.pair('leg*', () => tube(0.1, 0.1, 0.13, 14).rotateZ(Math.PI / 2), STEEL, [hx + 0.02, 1.1, 0.02]);
  b.pair('leg*', () => block(0.06, 0.2, 0.2, { bevel: 0.03 }), PLATE, [hx + 0.105, 1.1, 0.02]);
  b.pair('leg*', () => tube(0.055, 0.065, 0.4, 10), DARK, [hx, 0.86, 0.02]);
  b.pair('leg*', () => block(0.15, 0.28, 0.07, { top: [1.15, 1.1], bevel: 0.022 }), PLATE, [hx + 0.01, 0.87, -0.075], [0.05, 0, 0]);
  b.pair('leg*', () => block(0.045, 0.24, 0.13, { top: [1, 0.8], bevel: 0.014 }), DEEP, [hx + 0.1, 0.85, 0.02]);
  b.pair('leg*', () => tube(0.03, 0.03, 0.17, 9), DEEP, [hx - 0.02, 0.93, 0.1], [0.1, 0, 0]);
  b.pair('leg*', () => tube(0.017, 0.017, 0.24, 8), STEEL, [hx - 0.02, 0.77, 0.087], [0.1, 0, 0]);
  b.pair('leg*', (s) => rubber(bends(cord([[0.02, 1.02, 0.13], [0.075, 0.86, 0.15], [0.07, 0.68, 0.15], [0.03, 0.52, 0.12]], 0.017, 14), (_x, y) => [['shin' + side(s), ease(y, 0.72, 0.56)]])), DARK, [hx, 0, 0]);
  b.pair('shin*', () => tube(0.075, 0.075, 0.2, 14).rotateZ(Math.PI / 2), STEEL, [hx, 0.62, 0.02]);
  b.pair('shin*', () => block(0.17, 0.17, 0.09, { top: [0.75, 0.6], shift: [0, 0.03], bevel: 0.025 }), PLATE, [hx, 0.63, -0.075], [-0.12, 0, 0]);
  b.pair('shin*', () => block(0.19, 0.36, 0.23, { top: [0.86, 0.82], shift: [0, -0.01], bevel: 0.035, marks: { right: ['B4', 0.13, 0, 0.05], left: ['B4', 0.13, 0, 0.05] } }), PLATE, [hx, 0.38, 0.02]);
  b.pair('shin*', () => block(0.14, 0.22, 0.04, { top: [0.8, 1], bevel: 0.012 }), DEEP, [hx, 0.38, -0.105], [-0.06, 0, 0]);
  b.pair('shin*', () => block(0.012, 0.17, 0.012, { bevel: 0.003 }), NEON, [hx + 0.055, 0.4, -0.122], [-0.06, 0, 0.05], true);
  b.pair('shin*', () => tube(0.022, 0.022, 0.26, 8), STEEL, [hx, 0.34, 0.15], [-0.1, 0, 0]);
  b.pair('shin*', () => ball(0.068, 1), DARK, [hx, 0.15, 0.02]);
  b.pair('foot*', () => block(0.2, 0.1, 0.2, { top: [0.72, 0.7], bevel: 0.026 }), PLATE, [hx, 0.075, 0.04]);
  for (const x of [-0.055, 0.055]) {
    b.pair('foot*', () => block(0.09, 0.085, 0.2, { top: [0.85, 0.65], shift: [0, 0.04], bevel: 0.02 }), DEEP, [hx + x, 0.045, -0.13], [0, x * -1.6, 0]);
    b.pair('foot*', () => block(0.07, 0.035, 0.06, { top: [0.9, 0.4], shift: [0, 0.015], bevel: 0.01 }), STEEL, [hx + x * 1.18, 0.02, -0.235], [0, x * -1.6, 0]);
  }
  b.pair('foot*', () => block(0.1, 0.06, 0.11, { top: [0.8, 0.7], bevel: 0.016 }), DEEP, [hx, 0.03, 0.17]);

  // The hips, and a bare spine between them and the chest: no room for anybody in there
  b.add('hips', block(0.28, 0.16, 0.22, { top: [0.8, 0.9], bevel: 0.035 }), DEEP, [0, 1.12, 0.02]);
  b.add('hips', block(0.16, 0.2, 0.06, { top: [1.4, 1], bevel: 0.02 }), PLATE, [0, 1.08, -0.11], [0.12, 0, 0]);
  b.add('hips', block(0.2, 0.14, 0.05, { top: [1.1, 1], bevel: 0.018 }), PLATE, [0, 1.1, 0.145], [-0.15, 0, 0]);
  const waist: Bend = (_x, y) => [['chest', ease(y, 1.2, 1.44)]];
  for (const [i, y] of [1.23, 1.285, 1.34, 1.395].entries()) {
    b.add('hips', bends(tube(0.08, 0.072, 0.036, 12), waist), i % 2 ? STEEL : BONE, [0, y, 0.03]);
    b.add('hips', bends(chip(0.05, 0.034, 0.05), waist), DEEP, [0, y, 0.115]);
  }
  b.add('hips', bends(tube(0.05, 0.05, 0.28, 10), waist), DARK, [0, 1.31, 0.03]);
  b.pair('hips', () => bends(tube(0.02, 0.02, 0.26, 8), waist), STEEL, [0.115, 1.31, 0.06], [0.05, 0, 0.28]);
  b.pair('hips', () => bends(tube(0.031, 0.031, 0.12, 9), waist), DEEP, [0.098, 1.25, 0.063], [0.05, 0, 0.28]);
  for (const [x, c, r] of [[0.07, DARK, 0.016], [0.11, 0x7a2f45, 0.011], [-0.06, DARK, 0.018], [-0.1, 0x31586b, 0.011]]) b.add('hips', rubber(bends(cord([[x * 0.9, 1.17, -0.07], [x * 1.5, 1.28, -0.12], [x * 1.25, 1.38, -0.12], [x, 1.47, -0.08]], r, 10), waist)), c, [0, 0, 0]);

  // Chest: a wide wedge with the machinery of the arms on it
  b.add('chest', block(0.44, 0.14, 0.32, { top: [1.15, 1.05], bevel: 0.035 }), DEEP, [0, 1.48, 0.02]);
  b.add('chest', block(0.62, 0.32, 0.38, { top: [1.16, 1], shift: [0, 0.02], bevel: 0.05 }), DEEP, [0, 1.69, 0.02]);
  b.pair('chest', () => block(0.3, 0.25, 0.09, { top: [1.15, 0.7], shift: [0.03, 0.05], bevel: 0.028 }), PLATE, [0.17, 1.7, -0.19], [0, -0.22, 0]);
  b.add('chest', block(0.13, 0.27, 0.08, { top: [1.35, 0.8], shift: [0, 0.04], bevel: 0.022 }), PLATE, [0, 1.63, -0.215]);
  for (const y of [1.57, 1.61, 1.65]) b.add('chest', chip(0.09, 0.016, 0.03), DARK, [0, y, -0.25], [0.1, 0, 0]);
  b.add('chest', block(0.1, 0.055, 0.02, { bevel: 0.006, marks: { front: ['G2', 0.05] } }), RUST, [-0.24, 1.77, -0.222], [0.12, 0.22, 0]);
  b.pair('chest', () => block(0.15, 0.012, 0.012, { bevel: 0.003 }), NEON, [0.19, 1.6, -0.238], [0, -0.22, 0.32], true);
  b.pair('chest', () => block(0.1, 0.25, 0.27, { top: [0.9, 0.85], bevel: 0.03 }), PLATE, [0.35, 1.62, 0.03], [0, 0, -0.2]);
  // A collar the head sits low in
  b.add('chest', block(0.36, 0.17, 0.32, { top: [0.72, 0.8], shift: [0, 0.03], bevel: 0.035 }), PLATE, [0, 1.9, 0.07]);
  b.pair('chest', () => block(0.05, 0.13, 0.22, { top: [0.9, 0.7], bevel: 0.016 }), DEEP, [0.165, 1.97, -0.02], [0, 0, -0.14]);
  b.add('chest', bends(tube(0.07, 0.062, 0.12, 12), (_x, y) => [['head', ease(y, 1.97, 2.06)]]), DARK, [0, 2.01, 0.02]);
  for (const x of [-0.09, 0.09]) b.add('chest', rubber(bends(cord([[x * 1.3, 1.93, 0.17], [x * 1.4, 2.06, 0.21], [x, 2.13, 0.13]], 0.014, 9), (_x, y) => [['head', ease(y, 2, 2.1)]])), DARK, [0, 0, 0]);

  // The pack, cut off at a slant so that the cell shows from behind and from above
  b.add('chest', block(0.5, 0.36, 0.17, { top: [1.05, 0.55], shift: [0, -0.045], bevel: 0.035, marks: { back: ['hazard', 0.13, 0, -0.1] } }), PLATE, [0, 1.62, 0.28]);
  b.pair('chest', () => block(0.09, 0.36, 0.2, { top: [0.9, 0.5], shift: [0, -0.06], bevel: 0.022 }), DEEP, [0.185, 1.78, 0.27]);
  b.pair('chest', () => tube(0.035, 0.03, 0.2, 9), STEEL, [0.3, 1.68, 0.27], [-0.12, 0, 0]);
  b.pair('chest', () => tube(0.041, 0.041, 0.04, 9), DARK, [0.3, 1.79, 0.257], [-0.12, 0, 0]);
  const slant = -0.72;
  b.add('socket', block(0.27, 0.4, 0.05, { bevel: 0.014 }), DARK, [0, 1.8, 0.29], [slant, 0, 0]);
  for (const [y, z] of [[1.985, 0.17], [1.66, 0.445]]) b.add('socket', block(0.26, 0.045, 0.09, { bevel: 0.014 }), STEEL, [0, y, z], [slant, 0, 0]);
  for (const s of [1, -1]) b.add('socket', block(0.014, 0.31, 0.014, { bevel: 0.004 }), HOT, [s * 0.13, 1.835, 0.33], [slant, 0, 0], true);
  // The cell: two bright rods in a cage, with a handle to pull
  for (const x of [-0.05, 0.05]) b.add('cell', tube(0.043, 0.043, 0.28, 12), HOT, [x, 1.83, 0.37], [slant, 0, 0], true);
  for (const k of [-0.15, 0, 0.15]) b.add('cell', block(0.2, k ? 0.04 : 0.018, 0.1, { bevel: 0.012 }), k ? BONE : DARK, [0, 1.83 + k * Math.cos(slant), 0.37 + k * Math.sin(slant)], [slant, 0, 0]);
  b.add('cell', rubber(cord([[-0.06, 1.72, 0.49], [-0.045, 1.755, 0.53], [0.045, 1.755, 0.53], [0.06, 1.72, 0.49]], 0.011, 12)), BONE, [0, 0, 0]);

  b.joint('padR', 'chest', [sx, 1.75, 0.02]);
  b.joint('padL', 'chest', [-sx, 1.75, 0.02]);
  // Shoulders in the player's colour: a big one on the left, a low one on the right that leaves room for the torch
  b.add('padL', block(0.24, 0.22, 0.36, { top: [0.7, 0.75], shift: [0.045, 0], bevel: 0.045, marks: { left: ['K7', 0.16] } }), paint, [-sx - 0.065, 1.85, 0.02], [0, 0, 0.16]);
  b.add('padL', block(0.25, 0.05, 0.37, { bevel: 0.016 }), DEEP, [-sx - 0.08, 1.73, 0.02], [0, 0, 0.16]);
  b.add('padL', block(0.17, 0.05, 0.24, { top: [0.8, 0.8], bevel: 0.016 }), PLATE, [-sx - 0.035, 1.975, 0.02], [0, 0, 0.16]);
  b.add('padR', block(0.2, 0.17, 0.32, { top: [0.7, 0.78], shift: [-0.035, 0], bevel: 0.04, marks: { right: ['K7', 0.12] } }), paint, [sx + 0.075, 1.81, 0.02], [0, 0, -0.22]);
  b.add('padR', block(0.22, 0.045, 0.33, { bevel: 0.015 }), DEEP, [sx + 0.082, 1.71, 0.02], [0, 0, -0.22]);
  b.pair('arm*', () => ball(0.1, 1), STEEL, [sx, 1.75, 0.02]);
  b.pair('arm*', () => tube(0.055, 0.062, 0.32, 10), DARK, [sx, 1.56, 0.02]);
  b.pair('arm*', () => block(0.06, 0.2, 0.15, { top: [1, 1.15], bevel: 0.018 }), PLATE, [sx + 0.065, 1.56, 0.02]);
  b.pair('arm*', () => tube(0.016, 0.016, 0.26, 7), STEEL, [sx, 1.53, 0.1], [0.06, 0, 0]);
  b.pair('arm*', (s) => rubber(bends(cord([[-0.02, 1.7, 0.1], [0.03, 1.52, 0.15], [0.03, 1.34, 0.14], [0.02, 1.2, 0.11]], 0.014, 12), (_x, y) => [['fore' + side(s), ease(y, 1.45, 1.3)]])), DARK, [sx, 0, 0]);
  b.pair('fore*', () => tube(0.068, 0.068, 0.15, 12).rotateZ(Math.PI / 2), STEEL, [sx, 1.35, 0.02]);
  b.pair('fore*', () => block(0.165, 0.29, 0.18, { top: [1.05, 1.1], bevel: 0.032 }), PLATE, [sx + 0.008, 1.15, 0.02]);
  b.pair('fore*', () => block(0.05, 0.22, 0.11, { top: [1, 0.8], bevel: 0.014 }), DEEP, [sx + 0.095, 1.16, 0.02]);
  b.pair('fore*', () => block(0.01, 0.15, 0.012, { bevel: 0.003 }), NEON, [sx + 0.122, 1.16, -0.02], [0, 0, 0], true);
  b.pair('fore*', () => tube(0.05, 0.045, 0.07, 10), DARK, [sx, 0.98, 0.02]);
  for (const s of [1, -1]) claw((geo, color, [x, y, z], rot) => b.add('hand' + side(s), geo, color, [s * sx + x, 0.93 + y, 0.02 + z], rot), s);

  // Head: low and wide, one strip to see with and two odd lenses under it
  b.add('head', block(0.27, 0.17, 0.27, { top: [0.82, 0.85], shift: [0, 0.02], bevel: 0.035 }), PLATE, [0, 2.17, -0.05]);
  b.add('head', block(0.29, 0.06, 0.13, { bevel: 0.018 }), DARK, [0, 2.2, -0.135]);
  b.add('head', block(0.25, 0.026, 0.02, { bevel: 0.007 }), VISOR, [0, 2.203, -0.202], [0, 0, 0], true);
  b.add('head', block(0.24, 0.045, 0.18, { top: [0.9, 0.7], shift: [0, 0.03], bevel: 0.016 }), DEEP, [0, 2.262, -0.09], [-0.12, 0, 0]);
  b.add('head', block(0.17, 0.09, 0.11, { top: [1.3, 1.1], bevel: 0.022 }), DEEP, [0, 2.11, -0.14], [0.1, 0, 0]);
  b.add('head', barrel(0.028, 0.032, 0.05, 12), STEEL, [0.055, 2.137, -0.2]);
  b.add('head', barrel(0.018, 0.018, 0.012, 10), VISOR, [0.055, 2.137, -0.224], [0, 0, 0], true);
  b.add('head', barrel(0.018, 0.022, 0.04, 10), STEEL, [-0.005, 2.132, -0.2]);
  b.add('head', barrel(0.01, 0.01, 0.01, 8), NEON, [-0.005, 2.132, -0.219], [0, 0, 0], true);
  b.pair('head', () => tube(0.055, 0.055, 0.04, 12).rotateZ(Math.PI / 2), STEEL, [0.145, 2.18, -0.02]);
  b.add('head', tube(0.007, 0.004, 0.26, 5), DARK, [-0.15, 2.32, 0.03], [-0.25, 0, 0.1]);
  b.add('head', tube(0.006, 0.004, 0.16, 5), DARK, [-0.15, 2.28, 0.07], [-0.4, 0, 0.16]);

  // The torch turns with the head, on a bracket of its own
  b.add('chest', tube(0.032, 0.04, 0.1, 9), STEEL, [0.35, 1.87, 0.04]);
  b.add('torch', ball(0.05, 1), DARK, [0.35, 1.915, 0.04]);
  b.add('torch', tube(0.026, 0.026, 0.2, 9), STEEL, [0.35, 1.83, 0.06], [0.25, 0, 0]);
  b.add('torch', barrel(0.075, 0.055, 0.17, 14), PLATE, [0.35, 1.95, 0.02]);
  b.add('torch', barrel(0.08, 0.08, 0.03, 14), DEEP, [0.35, 1.95, -0.075]);
  b.add('torch', barrel(0.062, 0.062, 0.01, 14), 0xffe9bd, [0.35, 1.95, -0.088], [0, 0, 0], true);
  b.add('torch', block(0.13, 0.02, 0.16, { bevel: 0.006 }), DEEP, [0.35, 2.03, -0.01]);

  cannon((geo, color, [x, y, z], rot, glow) => b.add('gun', geo, color, [0.27 + x, 1.47 + y, -0.22 + z], rot, glow));
  return b;
}
export const buildGuard = (tint: number) => build('guard', tint, guard);

/** Some parts as two plain shapes, one solid and one glowing: for things that are held in front of the camera. */
export function merged(fill: (put: Put) => void): { solid: Geo; glow: Geo } {
  const b = new Body(GUARD_DIMS, style({}));
  fill((geo, color, at, rot, glow) => b.add('hips', geo, color, at, rot, glow));
  const { solid, glow } = b.done().paint(b.bake());
  return { solid, glow };
}

export type { Rig };
