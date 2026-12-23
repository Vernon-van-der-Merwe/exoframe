/** The first-person carbine and the hands holding it, as separate parts so each can move. Points along -Z. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { armour as surfaced, coat, look, lookOf, SURFACE, WHITE, type Look } from './armour.ts';
import { barrel, block, chip, hoop, plate as blade } from './rig.ts';
import { SUITS, type SuitId } from './suits.ts';

/** Height of the sight above the gun's middle, so aiming can centre it. */
export const SIGHT = 0.108;

/** One forearm and hand. Its middle is the hand; the arm runs from there along `out`. */
export interface Hand {
  group: THREE.Group;
  /** where it holds the carbine, in the carbine's space */
  rest: THREE.Vector3;
  out: THREE.Vector3;
  /** closed round the gun, open, and closed round a handle; one shows at a time */
  shut: THREE.Object3D;
  open: THREE.Object3D;
  grab: THREE.Object3D;
  /** the middle of what `grab` holds */
  held: THREE.Vector3;
  /** a suit's gauntlet: shells that close round the arm, and the glove that follows */
  shells: THREE.Object3D[];
  glove: THREE.Object3D;
  /** what is worn on the sleeve, which has no room inside a gauntlet */
  worn: THREE.Object3D;
}

/** The other gun: a long coil lance. The breech at its back opens to take one dart at a time. */
export interface Lance {
  group: THREE.Group;
  breech: THREE.Group;
  dart: THREE.Object3D;
  muzzle: THREE.Object3D;
  /** its coils, bright while it is loaded */
  coils: THREE.MeshBasicMaterial;
}

export interface Gun {
  group: THREE.Group;
  lance: Lance;
  /** right, left. Not inside `group`: they can let go of it */
  hands: [Hand, Hand];
  /** what a magazine is made of, on its own joint */
  mag: THREE.Group;
  /** picks the gauntlets of the suit in this colour, with its seams lit in `seam` */
  paint: (color: number, seam: number) => void;
  /** colours the gun for whoever holds it */
  tint: (color: number) => void;
  /** the part that slides back with each shot */
  bolt: THREE.Mesh;
  muzzle: THREE.Object3D;
  /** glows brighter the more it fires */
  heat: THREE.MeshStandardMaterial;
}

type At = [x: number, y: number, z: number, rx?: number, ry?: number, rz?: number];

const place = (g: THREE.BufferGeometry, [x, y, z, rx = 0, ry = 0, rz = 0]: At) => {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  return g.index ? g.toNonIndexed() : g;
};
/** A tube along Z. */
const tube = (r: number, len: number, at: At, sides = 14) => place(new THREE.CylinderGeometry(r, r, len, sides).rotateX(Math.PI / 2), at);

// The sun here is strong and orange, so what should look black and neutral starts out dark and blue
/** Painted shell, and the darker frame under it. */
const SHELL = 0x434f69;
const DEEP = 0x1f2c4c;
/** Rubber: grips, pads, slots. */
const RUBBER = 0x101a33;
/** Blackened metal that must not shine: sights. */
const BLACK = 0x090e1c;
const BARE = 0x55617c;
const OWN = new Map<number, Look>([[DEEP, [0.7, 0.45, 0.85]], [RUBBER, [1, 0.5, 0.4]], [BLACK, [0.95, 0.5, 0]], [BARE, [0.36, 0.9, 0.5]]]);
const GLOVE = 0x26345a;
const PAD = 0x121c38;
/** Gloves. Partly metal, only so that the sun leaves no pale sheen on something this dark. */
const LEATHER: Look = [1, 0.5, 0];
const SLEEVE = 0x3c4c6c;

type Opts = Parameters<typeof block>[3];
/** Panel lines are drawn at the scale of a suit, so these are made twice as large and then halved. */
const half = (geo: THREE.BufferGeometry, at: At) => {
  const l = geo.userData.look as Look | undefined;
  const out = place(geo.scale(0.5, 0.5, 0.5), at);
  if (l) look(out, l);
  return out;
};
const plate = (w: number, h: number, d: number, at: At, bevel = 0.005, more: Opts = {}) => half(block(w * 2, h * 2, d * 2, { bevel: bevel * 2, ...more }), at);
const pipe = (front: number, back: number, len: number, at: At, sides = 12) => half(barrel(front * 2, back * 2, len * 2, sides), at);
const bit = (w: number, h: number, d: number, at: At) => half(chip(w * 2, h * 2, d * 2), at);
/** In place of a colour: the colour of whoever holds the gun. */
const HOLDER = -1;
/** One mesh's worth of parts, each group in its own colour, ready for the armour surface. */
function solid(groups: [color: number, parts: THREE.BufferGeometry[], l?: Look][], tint: number) {
  const all: THREE.BufferGeometry[] = [];
  /** The corners that take the holder's colour. */
  const tinted: [from: number, to: number][] = [];
  let corners = 0;
  for (const [which, parts, l] of groups) {
    const color = which === HOLDER ? tint : which;
    const c = new THREE.Color(color);
    for (const p of parts) {
      const n = p.attributes.position.count;
      if (which === HOLDER) tinted.push([corners, corners + n]);
      corners += n;
      if (!p.attributes.normal) p.computeVertexNormals();
      p.deleteAttribute('uv');
      const fill = (name: string, v: number[]) => p.setAttribute(name, new THREE.Float32BufferAttribute(Array.from({ length: n * v.length }, (_, i) => v[i % v.length]), v.length));
      if (!p.attributes.face) fill('face', [0, 0, 9, 9]);
      if (!p.attributes.mark) fill('mark', [0, 0, 0]);
      const paint = new Float32Array(n * 4);
      coat(p.attributes.position.array, paint, 0, corners, 2.6);
      p.setAttribute('coat', new THREE.BufferAttribute(paint, 4));
      fill('look', l ?? (p.userData.look as Look | undefined) ?? OWN.get(color) ?? lookOf(color));
      fill('color', c.toArray());
      const shade = p.userData.shade as number[] | undefined;
      if (shade) for (let i = 0; i < n * 3; i++) p.attributes.color.array[i] *= shade[Math.floor(i / 3)];
      all.push(p);
    }
  }
  const geo = mergeGeometries(all);
  for (const n of Object.keys(SURFACE)) if (!geo.attributes[n]) throw new Error(`no ${n}`);
  for (const p of all) p.dispose();
  return { geo, tinted };
}

type P3 = [number, number, number];
const v3 = (p: P3) => new THREE.Vector3(...p);
/** Turns something made along Z, with its outside up, to run from one point to another with its outside towards `up`. */
function span<T extends THREE.BufferGeometry>(geo: T, a: P3, b: P3, up: P3): T {
  const z = v3(b).sub(v3(a)).normalize();
  const x = new THREE.Vector3().crossVectors(v3(up), z).normalize();
  const m = new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z);
  return geo.applyMatrix4(m.setPosition(v3(a).add(v3(b)).multiplyScalar(0.5)));
}
/** A soft limb through some points, round at every joint: fingers, palms, wrists. */
const limb = (points: P3[], radii: number[]) =>
  points.flatMap((p, i) => {
    const ball = new THREE.SphereGeometry(radii[i], 10, 7).toNonIndexed().translate(...p);
    if (!i) return [ball];
    const len = v3(p).distanceTo(v3(points[i - 1]));
    const up: P3 = Math.abs(p[1] - points[i - 1][1]) > len * 0.9 ? [1, 0, 0] : [0, 1, 0];
    // Its top lies towards the second point
    return [ball, span(new THREE.CylinderGeometry(radii[i], radii[i - 1], len, 10, 1, true).rotateX(Math.PI / 2).toNonIndexed(), points[i - 1], p, up)];
  });
/** A hard plate lying on a limb, from one point to another. `up` is which way it faces, `off` how far out it sits. */
const guard = (w: number, thick: number, a: P3, b: P3, up: P3, off: number, more: Opts = {}) => {
  const n = v3(up).normalize().multiplyScalar(off);
  const [p, q] = [a, b].map((e) => v3(e).add(n).toArray() as P3);
  return span(plate(w, thick, v3(a).distanceTo(v3(b)), [0, 0, 0], 0.003, { top: [0.8, 0.85], ...more }), p, q, up);
};
/** A thin bar in the plane of a sight, corner to corner. */
const bar = (a: [number, number], b: [number, number], thick: number, deep: number, z: number) =>
  half(chip(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 + thick, thick * 2, deep * 2), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]);

/** A sleeve along Z, from the wrist at 0 to the elbow: cloth that bunches up in folds. */
function sleeve(len: number, r0: number, r1: number) {
  const geo = new THREE.CylinderGeometry(1, 1, len, 26, 80, true).rotateX(Math.PI / 2).translate(0, 0, len / 2);
  const p = geo.attributes.position;
  const shade: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = z / len;
    const a = Math.atan2(y, x);
    // Slanted creases, deeper towards the elbow and just behind the cuff
    const crease = Math.abs(Math.sin(k * 27 + Math.sin(a + k * 6) * 1.4 + Math.sin(a * 2 + 1 + k * 9) * 0.6));
    // Some fade out on the way round, so they are not rings
    const here = 0.45 + 0.55 * THREE.MathUtils.smoothstep(Math.sin(a * 1.5 + k * 11 + 2), -0.6, 0.5);
    const deep = (0.006 + 0.005 * THREE.MathUtils.smoothstep(k, 0.4, 0.8)) * here;
    const r = r0 + (r1 - r0) * Math.pow(k, 0.8) + (Math.sqrt(crease) - 0.75) * deep;
    p.setXY(i, x * r, y * r * 0.94);
    shade.push(1 - 0.75 * here * (1 - THREE.MathUtils.smoothstep(crease, 0.03, 0.3)));
  }
  geo.computeVertexNormals();
  const out = geo.toNonIndexed();
  out.userData.shade = Array.from(geo.index!.array, (i) => shade[i]);
  return out;
}

// ---- gauntlets, one set for each suit. Along Z with the hand towards -Z and the back of the hand up

type Groups = [color: number, parts: THREE.BufferGeometry[], l?: Look][];
interface Gauntlet {
  /** upper and lower half */
  shells: [Groups, Groups];
  glove: Groups;
  /** what glows, on the upper half, the lower half and the glove */
  lit: [THREE.BufferGeometry[], THREE.BufferGeometry[], THREE.BufferGeometry[]];
}

/** Four jointed fingers and a thumb, on the side `s` says. */
function claws(s: number, w: number, h: number, long: number, point: number) {
  const gap = w * 1.2;
  return [
    ...[0, 1, 2, 3].flatMap((n) => {
      const x = (n - 1.5) * gap;
      const l = long * (n === 1 || n === 2 ? 1.08 : 0.94);
      const y = -Math.abs(n - 1.5) * 0.002;
      return [
        plate(w, h, l * 0.95, [x, y - 0.002, -0.066 - l * 0.35, 0.3, -x * 1.6], 0.005),
        plate(w * 0.92, h * 0.9, l * 0.85, [x * 1.05, y - 0.02, -0.066 - l * 1.05, 0.95, -x * 1.6], 0.005, { top: [point, 1] }),
      ];
    }),
    plate(w * 1.1, h, long * 1.1, [-s * (gap * 2 + 0.006), -0.012, -0.024, 0.25, s * 0.5], 0.006),
    plate(w, h * 0.9, long * 0.8, [-s * (gap * 2 - 0.004), -0.02, -0.066, 0.45, s * 0.05], 0.005, { top: [point, 1] }),
  ];
}
const caps = (w: number, long: number) => [0, 1, 2, 3].map((n) => plate(w, 0.011, long, [(n - 1.5) * w * 1.24, 0.016, -0.071, 0.3], 0.003, { top: [0.8, 0.8] }));
const sideways = [1, -1];
/** Half a pipe along Z, closed at its ends: the upper half, or the lower one when `up` is -1. */
const trough = (r0: number, r1: number, thick: number, len: number, z: number, up: number) => {
  const pts = [[r0 - thick, -len / 2], [r0, -len / 2], [r1, len / 2], [r1 - thick, len / 2], [r0 - thick, -len / 2]].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 14, -Math.PI / 2, Math.PI).toNonIndexed();
  geo.computeVertexNormals();
  return geo.rotateX(Math.PI / 2).rotateZ(up > 0 ? Math.PI : 0).translate(0, 0, z);
};
const arc = (r: number, thick: number, z: number, up: number) => hoop(r, thick, 18, Math.PI).toNonIndexed().rotateZ(up > 0 ? 0 : Math.PI).translate(0, 0, z);

type Armoured = Exclude<SuitId, 'marine'>;
/** The suit painted in this colour, or nothing for someone on foot. */
export const suitIn = (color: number) => (Object.keys(SUITS) as SuitId[]).find((s): s is Armoured => s !== 'marine' && SUITS[s].color === color);

const GAUNTLET: Record<Armoured, (s: number) => Gauntlet> = {
  // Slim and swept, with white fins that trail past the elbow
  kestrel(s) {
    const c = 0x1c7fc4;
    const deep = 0x12508a;
    const pale = 0xa9b6c8;
    const half_ = (up: number): Groups => {
      const over = up > 0 ? 0 : Math.PI;
      return [
        [up > 0 ? c : deep, [plate(0.104, 0.05, 0.22, [0, up * 0.034, 0.205, 0, 0, over], 0.012, { top: [0.6, 0.94] }), plate(0.09, 0.042, 0.07, [0, up * 0.03, 0.062, 0, 0, over], 0.01, { top: [0.66, 0.8] })]],
        [pale, up > 0 ? [plate(0.026, 0.024, 0.25, [0, 0.066, 0.2], 0.006, { top: [0.4, 0.8], shift: [0, 0.03] }), ...sideways.map((k) => blade([[0, 0], [0.08, 0.022], [0.2, 0.052], [0.17, 0.014], [0.11, -0.006]], 0.008).rotateY(-Math.PI / 2).rotateZ(-k * 0.95).translate(k * 0.05, 0.026, 0.115))] : []],
        [RUBBER, [bit(0.076, 0.03, 0.018, [0, up * 0.024, 0.099])]],
      ];
    };
    return {
      shells: [half_(1), half_(-1)],
      glove: [
        [RUBBER, [plate(0.088, 0.044, 0.11, [0, 0.004, 0.004], 0.012), ...claws(s, 0.019, 0.024, 0.044, 0.8)]],
        [c, [plate(0.08, 0.02, 0.085, [0, 0.03, 0.004], 0.007, { top: [0.7, 0.7], shift: [0, 0.008] })]],
        [pale, caps(0.018, 0.034)],
      ],
      lit: [sideways.map((k) => bit(0.004, 0.004, 0.15, [k * 0.0215, 0.0605, 0.205])), [], [bit(0.03, 0.004, 0.008, [0, 0.041, 0.018])]],
    };
  },
  // Thick slabs, steel knuckles, a ram on each side
  bastion(s) {
    const c = 0xc4561a;
    const deep = 0x7a3512;
    const half_ = (up: number): Groups => {
      const over = up > 0 ? 0 : Math.PI;
      return [
        [c, [plate(0.156, 0.072, 0.17, [0, up * 0.042, 0.215, 0, 0, over], 0.014, { top: [0.82, 0.92], marks: up > 0 ? { top: ['hazard', 0.09, 0, -0.04] } : {} })]],
        [deep, [plate(0.136, 0.06, 0.06, [0, up * 0.036, 0.085, 0, 0, over], 0.012, { top: [0.86, 0.8] })]],
        [BARE, up > 0 ? [...sideways.flatMap((k) => [pipe(0.009, 0.009, 0.16, [k * 0.084, 0.012, 0.13]), ...[0.158, 0.236].map((z) => place(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 6), [k * 0.044, 0.079, z]))])] : []],
        [RUBBER, [bit(0.12, 0.05, 0.02, [0, up * 0.032, 0.123]), ...(up > 0 ? sideways.map((k) => pipe(0.015, 0.015, 0.075, [k * 0.084, 0.012, 0.23])) : [])]],
      ];
    };
    return {
      shells: [half_(1), half_(-1)],
      glove: [
        [RUBBER, [plate(0.118, 0.06, 0.11, [0, 0.006, 0.004], 0.014), ...claws(s, 0.026, 0.034, 0.044, 0.95)]],
        [c, [plate(0.112, 0.026, 0.085, [0, 0.042, 0.008], 0.009, { top: [0.85, 0.8] })]],
        [BARE, caps(0.026, 0.036).map((g) => g.translate(0, 0.005, 0))],
      ],
      lit: [[bit(0.05, 0.006, 0.007, [0, 0.0785, 0.26]), bit(0.05, 0.006, 0.007, [0, 0.0785, 0.278])], [], [bit(0.036, 0.005, 0.009, [0, 0.055, 0.012])]],
    };
  },
  // A dark sleeve of narrow plates, a long blade along the back, pointed fingers
  wraith(s) {
    const c = 0x7a35c8;
    const shell = 0x2b2250;
    const half_ = (up: number): Groups => {
      const over = up > 0 ? 0 : Math.PI;
      return [
        [shell, [0.075, 0.145, 0.215, 0.285].map((z, i) => plate(0.084 + i * 0.008, 0.044, 0.078, [0, up * (0.027 + i * 0.001), z, up * 0.09, 0, over], 0.009, { top: [0.56, 0.9] }))],
        [c, up > 0 ? [
          blade([[-0.03, 0], [0.05, 0.034], [0.3, 0.085], [0.2, 0.012], [0.1, -0.006]], 0.013).rotateY(-Math.PI / 2).translate(0, 0.05, 0.06),
          ...sideways.map((k) => plate(0.012, 0.028, 0.19, [k * 0.047, 0.012, 0.21, 0.04, k * 0.05], 0.004, { top: [1, 0.7], shift: [0, 0.02] })),
        ] : []],
      ];
    };
    return {
      shells: [half_(1), half_(-1)],
      glove: [
        [RUBBER, [plate(0.084, 0.04, 0.11, [0, 0.004, 0.004], 0.012), ...claws(s, 0.018, 0.022, 0.052, 0.35)]],
        [c, [plate(0.03, 0.022, 0.1, [0, 0.029, 0.0], 0.006, { top: [0.4, 0.8] }), ...caps(0.017, 0.044)]],
        [shell, sideways.map((k) => plate(0.026, 0.014, 0.075, [k * 0.028, 0.026, 0.01, 0, 0, -k * 0.25], 0.004))],
      ],
      lit: [sideways.map((k) => bit(0.003, 0.005, 0.18, [k * 0.027, 0.046, 0.19, -0.02])), [], sideways.map((k) => bit(0.003, 0.004, 0.05, [k * 0.0165, 0.034, 0.006]))],
    };
  },
  // Round, with rings about the forearm
  gyre(s) {
    const c = 0x6f9c1e;
    const shell = 0x1f2a30;
    const half_ = (up: number): Groups => [
      [shell, [trough(0.05, 0.064, 0.012, 0.25, 0.185, up)]],
      [c, [trough(0.063, 0.072, 0.012, 0.075, 0.255, up), trough(0.056, 0.06, 0.012, 0.036, 0.08, up)]],
      [BARE, sideways.map((k) => pipe(0.005, 0.005, 0.1, [k * 0.045, up * 0.042, 0.155]))],
    ];
    return {
      shells: [half_(1), half_(-1)],
      glove: [
        [RUBBER, [place(new THREE.SphereGeometry(0.05, 16, 10).scale(0.96, 0.56, 1.2), [0, 0.004, 0.004]), ...claws(s, 0.021, 0.026, 0.042, 0.85)]],
        [c, [place(new THREE.CylinderGeometry(0.028, 0.034, 0.018, 18), [0, 0.031, 0.006]), ...caps(0.019, 0.03)]],
      ],
      lit: [[arc(0.071, 0.0045, 0.155, 1), arc(0.071, 0.0045, 0.185, 1)], [arc(0.071, 0.0045, 0.155, -1), arc(0.071, 0.0045, 0.185, -1)], [place(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 16), [0, 0.041, 0.006])]],
    };
  },
};

export function makeGun(tint: number): Gun {
  const group = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, to: THREE.Object3D = group) => {
    for (const p of parts) {
      if (!p.attributes.normal) p.computeVertexNormals();
      for (const n of Object.keys(p.attributes)) if (n !== 'position' && n !== 'normal') p.deleteAttribute(n);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    for (const p of parts) p.dispose();
    to.add(m);
    return m;
  };
  const mag = new THREE.Group();
  group.add(mag);
  const metal = surfaced();
  const inTint: ReturnType<typeof solid>[] = [];
  const put = (groups: Parameters<typeof solid>[0], to: THREE.Object3D = group, mat: THREE.Material = metal) => {
    const made = solid(groups, tint);
    if (made.tinted.length) inTint.push(made);
    const m = new THREE.Mesh(made.geo, mat);
    to.add(m);
    return m;
  };
  const heat = new THREE.MeshStandardMaterial({ color: 0x141b2c, roughness: 0.6, metalness: 0.7, emissive: 0xff8a3a, emissiveIntensity: 0 });
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc35a).multiplyScalar(1.7) });

  const sides = sideways;
  /** Outline of the sight's frame, open at the bottom where it stands on its foot. */
  const FRAME: [number, number][] = [[-0.017, -0.037], [-0.031, -0.024], [-0.031, 0.02], [-0.022, 0.03], [0.022, 0.03], [0.031, 0.02], [0.031, -0.024], [0.017, -0.037]].map(([x, y]) => [x, SIGHT + y]);
  put([
    [
      SHELL,
      [
        // Upper receiver, narrower on top, and the front plates over the barrel
        plate(0.066, 0.058, 0.25, [0, 0.026, 0.005], 0.006, { top: [0.72, 1], marks: { left: ['OSTREN', 0.075, 0.075, -0.012], right: ['OSTREN', 0.075, -0.075, -0.012] } }),
        plate(0.05, 0.016, 0.28, [0, 0.043, -0.27], 0.004, { top: [0.7, 1] }),
        plate(0.05, 0.02, 0.24, [0, -0.034, -0.25], 0.005),
        ...sides.flatMap((s) => [-0.15, -0.225, -0.3, -0.375].map((z) => plate(0.011, 0.076, 0.026, [s * 0.026, 0.004, z, -0.42], 0.003))),
        // The stock: a beam on top, a strut below
        plate(0.036, 0.034, 0.17, [0, 0.016, 0.238], 0.008, { top: [0.7, 1] }),
        plate(0.02, 0.022, 0.15, [0, -0.052, 0.27, 0.3], 0.005),
      ],
    ],
    [
      DEEP,
      [
        plate(0.056, 0.05, 0.24, [0, -0.026, 0.02], 0.006, { top: [1.1, 1] }),
        plate(0.058, 0.07, 0.075, [0, -0.045, -0.04], 0.006, { top: [0.9, 1] }),
        plate(0.05, 0.03, 0.08, [0, 0.005, 0.315], 0.008),
        // The back of the receiver narrows into the stock
        plate(0.062, 0.07, 0.036, [0, 0.004, 0.146], 0.009, { top: [0.66, 0.8] }),
        plate(0.04, 0.02, 0.05, [0, 0.063, 0.022], 0.005, { top: [0.8, 0.8] }),
      ],
    ],
    [
      RUBBER,
      [
        // Cheek pad, with ribs, and the butt
        plate(0.034, 0.014, 0.13, [0, 0.036, 0.25], 0.006, { top: [0.75, 0.95] }),
        ...[0, 1, 2, 3, 4].map((i) => bit(0.026, 0.002, 0.004, [0, 0.0435, 0.206 + i * 0.012])),
        plate(0.042, 0.13, 0.024, [0, -0.026, 0.352], 0.008),
        plate(0.04, 0.12, 0.05, [0, -0.1, 0.135, -0.32], 0.012),
        plate(0.052, 0.026, 0.11, [0, -0.054, -0.28], 0.008),
        ...[0, 1, 2, 3].map((i) => bit(0.05, 0.007, 0.011, [0, -0.069, -0.245 - i * 0.022])),
        // Slot the bolt runs in, and vents behind it
        ...sides.flatMap((s) => [bit(0.004, 0.015, 0.105, [s * 0.0315, 0.028, -0.015, 0, 0, s * 0.16]), ...[0, 1, 2].map((i) => bit(0.004, 0.03, 0.007, [s * 0.031, 0.022, 0.085 + i * 0.015, -0.35, 0, s * 0.16]))]),
        ...Array.from({ length: 12 }, (_, i) => bit(0.026, 0.009, 0.013, [0, 0.0575, -0.02 - i * 0.031])),
        pipe(0.021, 0.021, 0.07, [0, 0.005, -0.572]),
      ],
    ],
    [
      BARE,
      [
        pipe(0.011, 0.013, 0.17, [0, 0.005, -0.47]),
        pipe(0.024, 0.024, 0.012, [0, 0.005, -0.6]),
        pipe(0.024, 0.024, 0.01, [0, 0.005, -0.545]),
        ...sides.map((s) => bit(0.006, 0.014, 0.03, [s * 0.0195, 0.005, -0.572])),
        // Trigger and its guard
        plate(0.012, 0.006, 0.075, [0, -0.09, 0.075], 0.002),
        plate(0.008, 0.03, 0.008, [0, -0.066, 0.082, 0.3], 0.002),
        // A pin through the back of the receiver
        ...sides.map((s) => pipe(0.005, 0.005, 0.005, [s * 0.0285, -0.012, 0.146, 0, Math.PI / 2])),
      ],
    ],
    [BLACK, [...FRAME.slice(1).map((b, i) => bar(FRAME[i], b, 0.0028, 0.016, 0.012)), plate(0.004, 0.018, 0.012, [0, 0.062, -0.4], 0.001)]],
    [HOLDER, [plate(0.0545, 0.0185, 0.03, [0, 0.0425, -0.385], 0.004, { top: [0.72, 1] }), plate(0.068, 0.012, 0.09, [0, 0.0, 0.07], 0.003)]],
  ]);
  add([tube(0.017, 0.24, [0, 0.005, -0.27], 10)], heat);
  add([...sides.map((s) => bit(0.004, 0.007, 0.05, [s * 0.034, 0.0, -0.075])), bit(0.0026, 0.0026, 0.004, [0, 0.0725, -0.4])], lit);
  // The magazine bends forward: two parts, ribs, a window that shows the charge
  put(
    [
      [RUBBER, [plate(0.042, 0.075, 0.066, [0, -0.082, -0.036, 0.1], 0.007), plate(0.042, 0.08, 0.064, [0, -0.142, -0.052, 0.3], 0.007), ...[0, 1, 2].map((i) => bit(0.046, 0.006, 0.05, [0, -0.115 - i * 0.02, -0.04 - i * 0.006, 0.28]))]],
      [HOLDER, [plate(0.048, 0.018, 0.072, [0, -0.182, -0.064, 0.3], 0.005)]],
    ],
    mag,
  );
  add([...sides.map((s) => bit(0.004, 0.055, 0.014, [s * 0.0215, -0.115, -0.068, 0.24]))], lit, mag);

  const glass = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(FRAME.map((p) => new THREE.Vector2(...p)))).translate(0, 0, 0.012),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(0.03), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  group.add(glass);

  const seams = new THREE.MeshBasicMaterial({ toneMapped: false });
  const grip = (x: number, up: number, fwd: number): P3 => [x, -0.1 + up * 0.95 - fwd * 0.31, 0.135 - up * 0.31 - fwd * 0.95];
  const four = [0, 1, 2, 3];
  /** Closed hands: soft parts, the darker finger ends, and hard plates on the outside. */
  const SHUT = [
    (() => {
      // Round the grip from the right, the first finger on the trigger
      const chain = four.map((i): P3[] => {
        const up = 0.03 - i * 0.022;
        return i ? [grip(0.033, up, 0.008), grip(0.027, up, 0.042), grip(-0.013, up - 0.002, 0.045), grip(-0.031, up - 0.003, 0.02)] : [grip(0.032, up + 0.004, 0.012), grip(0.031, up + 0.006, 0.05), grip(0.008, up + 0.007, 0.062), grip(-0.008, up + 0.007, 0.058)];
      });
      const heel = four.map((i) => grip(0.024, 0.016 - i * 0.014, -0.046));
      return {
        soft: [
          ...chain.flatMap((c) => limb(c.slice(0, 3), [0.013, 0.0115, 0.011])),
          ...chain.flatMap((c, i) => limb([c[0], heel[i]], [0.013, 0.017])),
          ...limb([grip(0.01, 0.0, -0.045), [0.05, -0.15, 0.24]], [0.022, 0.028]),
          ...limb([grip(0.016, 0.02, -0.044), grip(-0.02, 0.036, -0.032)], [0.016, 0.013]),
        ],
        ends: [...chain.flatMap((c) => limb(c.slice(2), [0.0116, 0.0098])), ...limb([grip(-0.02, 0.036, -0.032), grip(-0.033, 0.032, 0.012)], [0.0128, 0.0105])],
        hard: [...chain.map((c, i) => guard(0.017, 0.007, c[0], c[1], [1, 0, i ? -0.25 : 0], 0.0115)), guard(0.056, 0.012, grip(0.034, -0.006, -0.004), grip(0.026, -0.006, -0.044), [1, 0, 0.2], 0.016, { top: [0.8, 0.75] })],
      };
    })(),
    (() => {
      // Under the barrel: fingers up the right side, thumb up the left
      const chain = four.map((i): P3[] => {
        const z = -0.324 + i * 0.0235;
        return [[0.014, -0.086, z], [0.044, -0.072, z - 0.003], [0.0455, -0.046, z - 0.002], [0.043, -0.026, z]];
      });
      const heel = four.map((i): P3 => [-0.022, -0.09, -0.296 + i * 0.015]);
      return {
        soft: [
          ...chain.flatMap((c) => limb(c.slice(0, 3), [0.0135, 0.0115, 0.0105])),
          ...chain.flatMap((c, i) => limb([c[0], heel[i]], [0.0135, 0.017])),
          ...limb([[-0.024, -0.094, -0.262], [-0.035, -0.125, -0.21]], [0.022, 0.028]),
          ...limb([[-0.026, -0.088, -0.262], [-0.045, -0.062, -0.28]], [0.016, 0.0125]),
        ],
        ends: [...chain.flatMap((c) => limb(c.slice(2), [0.0111, 0.0095])), ...limb([[-0.045, -0.062, -0.28], [-0.044, -0.036, -0.312]], [0.0123, 0.0102])],
        hard: [...chain.map((c) => guard(0.017, 0.007, c[1], c[0], [0.35, -1, 0], 0.0115)), guard(0.07, 0.012, [0.008, -0.09, -0.29], [-0.03, -0.094, -0.278], [-0.1, -1, 0], 0.017, { top: [0.8, 0.7] })],
      };
    })(),
  ];
  /** A hand along Z, back up, the thumb on the side `s` says: open, or curled round something across it. */
  const flatHand = (s: number, curled: boolean) => {
    const chain = four.map((n): P3[] => {
      const x = (n - 1.5) * 0.0215;
      // The little finger is on the side away from the thumb
      const l = [0.92, 1.08, 1, 0.8][s > 0 ? n : 3 - n];
      const y = 0.006 - Math.abs(n - 1.5) * 0.0025;
      const fan = x * 0.28;
      const z = -0.045 + Math.abs(n - 1.5) * 0.004;
      if (curled) return [[x, y, z], [x, y - 0.01, z - 0.032 * l], [x * 0.96, y - 0.036, z - 0.037 * l], [x * 0.94, y - 0.047, z - 0.013]];
      return [[x, y, z], [x + fan, y - 0.002, -0.048 - 0.036 * l], [x + fan * 1.6, y - 0.012, -0.048 - 0.062 * l], [x + fan * 1.9, y - 0.026, -0.048 - 0.08 * l]];
    });
    const thumb: P3[] = curled ? [[-s * 0.043, -0.02, -0.014], [-s * 0.026, -0.04, -0.046]] : [[-s * 0.048, -0.012, -0.012], [-s * 0.056, -0.018, -0.046]];
    return {
      soft: [
        ...chain.flatMap((c) => limb(c.slice(0, 3), [0.013, 0.0115, 0.0106])),
        ...chain.flatMap((c, n) => limb([c[0], [(n - 1.5) * 0.013, 0.002, 0.03]], [0.013, 0.018])),
        ...limb([[0, 0, 0.03], [0, 0, 0.085]], [0.024, 0.028]),
        ...limb([[-s * 0.022, -0.006, 0.02], thumb[0]], [0.018, 0.0128]),
      ],
      ends: [...chain.flatMap((c) => limb(c.slice(2), [0.0112, 0.0094])), ...limb(thumb, [0.0128, 0.0104])],
      hard: [...chain.map((c) => guard(0.017, 0.007, c[1], c[0], [0, 1, 0], 0.0115)), guard(0.062, 0.012, [0, 0.006, -0.036], [0, 0.002, 0.024], [0, 1, 0], 0.017, { top: [0.82, 0.8] })],
    };
  };
  type Dress = { dress: (suit: Armoured) => void };
  const makeHand = (i: number, rest: THREE.Vector3, wrist: THREE.Vector3, elbow: THREE.Vector3): Hand & Dress => {
    const g = new THREE.Group();
    const s = i ? -1 : 1;
    const out = elbow.clone().sub(wrist).normalize();
    // Things made along Z, with the hand towards -Z, turned to lie along the arm
    const along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
    const lie = (parts: THREE.BufferGeometry[]) => parts.map((p) => p.applyQuaternion(along));
    // A sleeve with a cuff and a strap, and a guard over the back of the forearm
    const start = wrist.clone().sub(rest).toArray() as P3;
    put(
      [
        [SLEEVE, lie([sleeve(wrist.distanceTo(elbow) + 0.12, 0.036, 0.062)]), [0.95, 0, 0]],
        [RUBBER, lie([pipe(0.0405, 0.042, 0.022, [0, 0, 0.008]), pipe(0.0385, 0.0385, 0.008, [0, 0, 0.026])])],
      ],
      g,
    ).position.set(...start);
    const worn = put(
      [
        [PAD, lie([place(new THREE.CylinderGeometry(0.052, 0.0505, 0.02, 18).scale(1, 1, 0.94).rotateX(Math.PI / 2), [0, 0, 0.175])]), LEATHER],
        [DEEP, lie([plate(0.06, 0.026, 0.115, [0, 0.04, 0.095, 0.08], 0.008, { top: [0.72, 0.88], marks: { top: ['tally', 0.042, 0, -0.008] } }), plate(0.03, 0.016, 0.026, [0, 0.05, 0.175], 0.004)])],
        [HOLDER, lie([plate(0.042, 0.005, 0.012, [0, 0.0505, 0.05, 0.08], 0.0015)])],
      ],
      g,
    );
    worn.position.set(...start);
    const here = (p: THREE.BufferGeometry) => p.translate(-rest.x, -rest.y, -rest.z);
    const hold = SHUT[i];
    const shut = put([[GLOVE, hold.soft.map(here), LEATHER], [PAD, hold.ends.map(here), LEATHER], [DEEP, hold.hard.map(here)]], g);
    const [open, grab] = [false, true].map((curled) => {
      const h = flatHand(s, curled);
      const m = put([[GLOVE, lie(h.soft), LEATHER], [PAD, lie(h.ends), LEATHER], [DEEP, lie(h.hard)]], g);
      m.visible = false;
      return m;
    });
    const held = new THREE.Vector3(0, -0.026, -0.058).applyQuaternion(along);
    // The gauntlet: an upper and a lower shell, then the armoured hand. Each suit has its own
    const shells = [new THREE.Group(), new THREE.Group()];
    const glove = new THREE.Group();
    for (const m of [...shells, glove]) {
      m.visible = false;
      g.add(m);
    }
    const dress = (suit: Armoured) => {
      const made = GAUNTLET[suit](s);
      [...shells, glove].forEach((to, n) => {
        const set = new THREE.Group();
        set.name = suit;
        put((n < 2 ? made.shells[n] : made.glove).filter(([, parts]) => parts.length).map(([c, parts, l]) => [c, lie(parts), l]), set);
        if (made.lit[n].length) add(lie(made.lit[n]), seams, set);
        to.add(set);
      });
    };
    return { group: g, rest, out, shut, open, grab, held, shells, glove, worn, dress };
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hands: [Hand & Dress, Hand & Dress] = [
    makeHand(0, V(0.026, -0.098, 0.165), V(0.05, -0.15, 0.24), V(0.16, -0.34, 0.62)),
    makeHand(1, V(-0.004, -0.083, -0.285), V(-0.035, -0.125, -0.21), V(-0.17, -0.42, 0.3)),
  ];
  const paint = (color: number, seam: number) => {
    const suit = suitIn(color);
    if (!suit) return;
    seams.color.set(seam).multiplyScalar(1.3);
    for (const h of hands) {
      // Made the first time a suit is called
      if (!h.glove.getObjectByName(suit)) h.dress(suit);
      for (const m of [...h.shells, h.glove]) for (const set of m.children) set.visible = set.name === suit;
    }
  };

  const tintTo = (color: number) => {
    const c = new THREE.Color(color);
    for (const { geo, tinted } of inTint) {
      const at = geo.attributes.color as THREE.BufferAttribute;
      for (const [from, to] of tinted) for (let i = from; i < to; i++) at.setXYZ(i, c.r, c.g, c.b);
      at.needsUpdate = true;
    }
    glass.material.color.set(color).multiplyScalar(0.03);
  };

  // ---- the piercer
  const lanceGroup = new THREE.Group();
  const coils = new THREE.MeshBasicMaterial({ toneMapped: false });
  const FORK: [number, number][] = [[-0.022, 0.022], [-0.026, -0.022], [-0.012, -0.044], [0.012, -0.044], [0.026, -0.022], [0.022, 0.022]].map(([x, y]) => [x, SIGHT + y]);
  put(
    [
      [
        SHELL,
        [
          plate(0.084, 0.062, 0.28, [0, 0.018, 0.0], 0.009, { top: [0.66, 0.96], marks: { left: ['HALVEK', 0.08, 0.02, -0.004] } }),
          plate(0.05, 0.03, 0.2, [0, -0.04, -0.22], 0.007, { top: [1.2, 1] }),
          ...[-0.24, -0.4, -0.56].map((z) => pipe(0.045, 0.05, 0.05, [0, 0.008, z], 14)),
        ],
      ],
      [DEEP, [plate(0.076, 0.05, 0.3, [0, -0.032, 0.02], 0.008, { top: [1.08, 1] }), plate(0.05, 0.034, 0.11, [0, 0.0, 0.345], 0.008),
        // A rail under the breech joins the stock to the rest, also while it is open
        plate(0.044, 0.024, 0.25, [0, -0.062, 0.265], 0.006), plate(0.034, 0.05, 0.03, [0, -0.034, 0.37], 0.006),
        // The mouth of the barrel, and the hinge on top of it
        plate(0.068, 0.062, 0.034, [0, 0.01, 0.153], 0.007, { top: [0.72, 1] }),
        ...sides.map((s) => plate(0.01, 0.022, 0.03, [s * 0.026, 0.045, 0.165], 0.004))]],
      [
        RUBBER,
        [
          plate(0.04, 0.12, 0.05, [0, -0.1, 0.09, -0.3], 0.012),
          plate(0.052, 0.024, 0.13, [0, -0.062, -0.235], 0.008),
          ...four.map((i) => bit(0.05, 0.006, 0.011, [0, -0.0755, -0.2 - i * 0.022])),
          pipe(0.023, 0.023, 0.01, [0, 0.008, 0.171]),
          plate(0.05, 0.13, 0.03, [0, -0.03, 0.4], 0.01),
          ...sides.map((s) => plate(0.012, 0.04, 0.5, [s * 0.034, 0.008, -0.38], 0.003)),
          pipe(0.027, 0.03, 0.045, [0, 0.008, -0.735]),
          ...sides.flatMap((s) => [0, 1, 2, 3].map((n) => bit(0.004, 0.024, 0.008, [s * 0.038, 0.016, -0.115 + n * 0.017, -0.3, 0, s * 0.24]))),
          // Side scope: body, and the bracket that holds it
          pipe(0.0125, 0.0125, 0.1, [0.05, 0.052, -0.01]),
          plate(0.024, 0.012, 0.04, [0.038, 0.04, -0.01], 0.003),
        ],
      ],
      [
        BARE,
        [
          pipe(0.018, 0.018, 0.6, [0, 0.008, -0.42]),
          pipe(0.033, 0.033, 0.012, [0, 0.008, -0.75]),
          pipe(0.0155, 0.013, 0.018, [0.05, 0.052, -0.064]),
          pipe(0.0135, 0.0145, 0.01, [0.05, 0.052, 0.044]),
          pipe(0.0055, 0.0055, 0.064, [0, 0.05, 0.17, 0, Math.PI / 2]),
          plate(0.012, 0.03, 0.03, [0, 0.052, -0.62], 0.003, { top: [0.6, 0.5] }),
          plate(0.012, 0.006, 0.07, [0, -0.09, 0.03], 0.002),
          plate(0.008, 0.03, 0.008, [0, -0.068, 0.036, 0.3], 0.002),
        ],
      ],
      // Sight: a fork, open at the top
      [BLACK, [...FORK.slice(1).map((b, i) => bar(FORK[i], b, 0.003, 0.014, 0.02)), plate(0.03, 0.014, 0.034, [0, 0.055, 0.02], 0.003, { top: [0.7, 0.8] })]],
      [WHITE, [-0.24, -0.4, -0.56].map((z) => pipe(0.0515, 0.0515, 0.012, [0, 0.008, z], 14))],
      [HOLDER, [plate(0.087, 0.012, 0.09, [0, -0.008, 0.08], 0.003)]],
    ],
    lanceGroup,
  );
  add([bit(0.016, 0.01, 0.44, [0, 0.053, -0.36]), ...[-0.32, -0.48].flatMap((z) => [-0.02, 0, 0.02].map((o) => pipe(0.036, 0.036, 0.008, [0, 0.008, z + o])))], coils, lanceGroup);
  // Dark glass, with one glint across it
  add([pipe(0.0112, 0.0112, 0.002, [0.05, 0.052, 0.049], 16)], new THREE.MeshStandardMaterial({ color: 0x1a0a2c, roughness: 0.08, metalness: 0.4 }), lanceGroup);
  add([bit(0.0016, 0.007, 0.001, [0.0465, 0.0545, 0.0505, 0, 0, -0.7])], new THREE.MeshBasicMaterial({ color: 0x6a5590 }), lanceGroup);
  const breech = new THREE.Group();
  breech.position.set(0, 0.05, 0.17);
  put(
    [
      [SHELL, [plate(0.088, 0.088, 0.125, [0, -0.05, 0.07], 0.012, { top: [0.68, 0.92] })]],
      [RUBBER, [plate(0.05, 0.012, 0.07, [0, -0.002, 0.07], 0.004), ...[0, 1, 2].map((n) => bit(0.092, 0.05, 0.007, [0, -0.062, 0.045 + n * 0.02]))]],
      // The lever that opens it
      [BARE, [plate(0.012, 0.016, 0.075, [-0.052, -0.04, 0.09], 0.004), pipe(0.011, 0.011, 0.03, [-0.058, -0.04, 0.125, 0, Math.PI / 2])]],
    ],
    breech,
  );
  lanceGroup.add(breech);
  const dart = new THREE.Group();
  add([place(new THREE.ConeGeometry(0.017, 0.09, 8).rotateX(-Math.PI / 2), [0, 0, -0.13])], coils, dart);
  put([[BARE, [pipe(0.017, 0.017, 0.15, [0, 0, -0.01]), ...[0, 1, 2].map((i) => bit(0.004, 0.05, 0.05, [Math.sin(i * 2.1) * 0.018, Math.cos(i * 2.1) * 0.018, 0.05, 0, 0, -i * 2.1]))]]], dart);
  dart.position.set(0, 0.008, 0.12);
  lanceGroup.add(dart);
  const lanceMuzzle = new THREE.Object3D();
  lanceMuzzle.position.set(0, 0.008, -0.77);
  lanceGroup.add(lanceMuzzle);
  const lance: Lance = { group: lanceGroup, breech, dart, muzzle: lanceMuzzle, coils };
  lanceGroup.visible = false;

  const bolt = put([[BARE, [...sides.map((s) => plate(0.006, 0.013, 0.05, [s * 0.0325, 0.028, -0.035, 0, 0, s * 0.16], 0.002)), ...sides.map((s) => plate(0.016, 0.01, 0.012, [s * 0.041, 0.028, -0.02, 0, s * 0.25], 0.003))]]]);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, -0.61);
  group.add(muzzle);
  return { group, lance, hands, mag, paint, tint: tintTo, bolt, muzzle, heat };
}
