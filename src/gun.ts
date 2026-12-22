/** The first-person carbine and the hands holding it, as separate parts so each can move. Points along -Z. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { armour as surfaced, CLOTH, DARK, look, lookOf, STEEL, SURFACE, WHITE, type Look } from './armour.ts';
import { barrel, block, chip } from './rig.ts';

/** Height of the sight above the gun's middle, so aiming can centre it. */
export const SIGHT = 0.108;

/** One forearm and hand. Its middle is the hand; the arm runs from there along `out`. */
export interface Hand {
  group: THREE.Group;
  /** where it holds the carbine, in the carbine's space */
  rest: THREE.Vector3;
  out: THREE.Vector3;
  /** closed round something, and open; one shows at a time */
  shut: THREE.Object3D;
  open: THREE.Object3D;
  /** a suit's gauntlet: shells that close round the arm, and the glove that follows */
  shells: THREE.Mesh[];
  glove: THREE.Mesh;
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
  /** colours the gauntlets for a suit */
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
const box = (w: number, h: number, d: number, at: At, r = 0.006) => place(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), at);
/** A tube along Z. */
const tube = (r: number, len: number, at: At, sides = 14) => place(new THREE.CylinderGeometry(r, r, len, sides).rotateX(Math.PI / 2), at);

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
      fill('look', l ?? (p.userData.look as Look | undefined) ?? lookOf(color));
      fill('color', c.toArray());
      all.push(p);
    }
  }
  const geo = mergeGeometries(all);
  for (const n of Object.keys(SURFACE)) if (!geo.attributes[n]) throw new Error(`no ${n}`);
  for (const p of all) p.dispose();
  return { geo, tinted };
}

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
  const SHELL = 0x5b6880;
  const DEEP = 0x363f50;
  const heat = new THREE.MeshStandardMaterial({ color: 0x30241c, roughness: 0.5, metalness: 0.7, emissive: 0xff8a3a, emissiveIntensity: 0 });
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc35a).multiplyScalar(2.6) });

  const sides = [1, -1];
  put([
    [
      SHELL,
      [
        // Upper receiver, narrower on top, and the front plates over the barrel
        plate(0.066, 0.058, 0.25, [0, 0.026, 0.005], 0.006, { top: [0.72, 1], marks: { left: ['OSTREN', 0.075, 0.075, -0.012], right: ['OSTREN', 0.075, -0.075, -0.012] } }),
        plate(0.05, 0.016, 0.28, [0, 0.043, -0.27], 0.004, { top: [0.7, 1] }),
        plate(0.05, 0.02, 0.24, [0, -0.034, -0.25], 0.005),
        ...sides.flatMap((s) => [-0.15, -0.225, -0.3, -0.375].map((z) => plate(0.011, 0.076, 0.026, [s * 0.026, 0.004, z, -0.42], 0.003))),
        // An open stock: a tube on top, a strut below
        plate(0.034, 0.034, 0.1, [0, 0.022, 0.235], 0.006),
        plate(0.02, 0.022, 0.15, [0, -0.052, 0.27, 0.3], 0.005),
      ],
    ],
    [
      DEEP,
      [
        plate(0.056, 0.05, 0.24, [0, -0.026, 0.02], 0.006, { top: [1.1, 1] }),
        plate(0.058, 0.07, 0.075, [0, -0.045, -0.04], 0.006, { top: [0.9, 1] }),
        plate(0.044, 0.05, 0.11, [0, 0.02, 0.3], 0.01, { marks: { top: ['bars', 0.09] } }),
        plate(0.044, 0.02, 0.055, [0, 0.063, 0.03], 0.005),
      ],
    ],
    [
      DARK,
      [
        plate(0.07, 0.088, 0.022, [0, 0.0, 0.142], 0.007, { top: [0.76, 1] }),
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
      STEEL,
      [
        pipe(0.011, 0.013, 0.17, [0, 0.005, -0.47]),
        pipe(0.024, 0.024, 0.012, [0, 0.005, -0.6]),
        pipe(0.024, 0.024, 0.01, [0, 0.005, -0.545]),
        ...sides.map((s) => bit(0.006, 0.014, 0.03, [s * 0.0195, 0.005, -0.572])),
        // Sight: two swept posts and a hood
        ...sides.map((s) => plate(0.007, 0.07, 0.034, [s * 0.031, SIGHT - 0.004, 0.012, -0.12], 0.002)),
        plate(0.07, 0.007, 0.042, [0, SIGHT + 0.032, 0.008], 0.002),
        plate(0.006, 0.02, 0.012, [0, 0.062, -0.4], 0.002),
        // Trigger and its guard
        plate(0.012, 0.006, 0.075, [0, -0.09, 0.075], 0.002),
        plate(0.008, 0.03, 0.008, [0, -0.066, 0.082, 0.3], 0.002),
        ...sides.map((s) => pipe(0.006, 0.006, 0.03, [s * 0.024, 0.022, 0.19])),
      ],
    ],
    [HOLDER, [plate(0.0545, 0.0185, 0.03, [0, 0.0425, -0.385], 0.004, { top: [0.72, 1] }), plate(0.068, 0.012, 0.09, [0, 0.0, 0.07], 0.003), plate(0.072, 0.004, 0.02, [0, SIGHT + 0.037, 0.018], 0.001)]],
  ]);
  add([tube(0.017, 0.24, [0, 0.005, -0.27], 10)], heat);
  add([...sides.map((s) => bit(0.004, 0.007, 0.05, [s * 0.034, 0.0, -0.075])), bit(0.02, 0.006, 0.004, [0, 0.063, 0.0595]), bit(0.004, 0.004, 0.006, [0, 0.074, -0.4])], lit);
  // The magazine bends forward: two parts, ribs, a window that shows the charge
  put(
    [
      [DARK, [plate(0.042, 0.075, 0.066, [0, -0.082, -0.036, 0.1], 0.007), plate(0.042, 0.08, 0.064, [0, -0.142, -0.052, 0.3], 0.007), ...[0, 1, 2].map((i) => bit(0.046, 0.006, 0.05, [0, -0.115 - i * 0.02, -0.04 - i * 0.006, 0.28]))]],
      [HOLDER, [plate(0.048, 0.018, 0.072, [0, -0.182, -0.064, 0.3], 0.005)]],
    ],
    mag,
  );
  add([...sides.map((s) => bit(0.004, 0.055, 0.014, [s * 0.0215, -0.115, -0.068, 0.24]))], lit, mag);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.05).translate(0, SIGHT + 0.002, 0.012),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(0.03), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  group.add(glass);

  const GLOVE = 0x2b3038;
  const SLEEVE = 0x55647a;
  // Takes the suit's colour, so its parts are white
  const armour = surfaced();
  const seams = new THREE.MeshBasicMaterial({ toneMapped: false });
  const fingers = (x: number, y: number, z: number, rx: number, side: number) =>
    [0, 1, 2, 3].map((i) => box(0.022, 0.024, 0.05, [x + side * 0.004, y - i * 0.024, z + i * 0.007, rx, side * 0.5], 0.01));
  const shutParts = [
    [box(0.05, 0.105, 0.075, [0.026, -0.098, 0.165, -0.32], 0.022), ...fingers(-0.02, -0.062, 0.11, -0.3, 1), box(0.022, 0.026, 0.075, [-0.03, -0.045, 0.13, 0.1, 0.1], 0.01)],
    [
      box(0.085, 0.045, 0.1, [-0.004, -0.083, -0.285, 0, 0, -0.12], 0.02),
      ...[0, 1, 2, 3].map((i) => box(0.026, 0.055, 0.021, [0.038, -0.052, -0.322 + i * 0.025, 0, 0, 0.35], 0.01)),
      box(0.024, 0.055, 0.026, [-0.043, -0.045, -0.245, 0.3, 0, -0.3], 0.01),
    ],
  ];
  /** Hard plates on the backs of the closed hands. */
  const knuckles = [
    [plate(0.012, 0.07, 0.05, [0.054, -0.096, 0.16, -0.32], 0.004, { top: [1, 0.8] }), ...[0, 1, 2].map((n) => plate(0.012, 0.018, 0.03, [0.046, -0.07 - n * 0.024, 0.118 + n * 0.007, -0.32, -0.35], 0.003))],
    [plate(0.07, 0.01, 0.08, [-0.006, -0.108, -0.285, 0, 0, -0.12], 0.004), plate(0.01, 0.034, 0.08, [-0.048, -0.085, -0.285, 0, 0, -0.12], 0.003)],
  ];
  const makeHand = (i: number, rest: THREE.Vector3, wrist: THREE.Vector3, elbow: THREE.Vector3): Hand => {
    const g = new THREE.Group();
    const s = i ? -1 : 1;
    const out = elbow.clone().sub(wrist).normalize();
    // Things made along Z, with the hand towards -Z, turned to lie along the arm
    const along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
    const lie = (parts: THREE.BufferGeometry[]) => parts.map((p) => p.applyQuaternion(along));
    const arm = new THREE.CapsuleGeometry(0.036, wrist.distanceTo(elbow), 4, 12);
    const pos = arm.attributes.position;
    for (let n = 0; n < pos.count; n++) {
      const k = 1 + 0.45 * THREE.MathUtils.clamp(pos.getY(n) / wrist.distanceTo(elbow) + 0.5, 0, 1);
      pos.setX(n, pos.getX(n) * k);
      pos.setZ(n, pos.getZ(n) * k);
    }
    arm.computeVertexNormals();
    arm.rotateX(Math.PI / 2).applyQuaternion(along).translate(...wrist.clone().add(elbow).multiplyScalar(0.5).sub(rest).toArray());
    // A sleeve with a cuff and a strap, and a guard over the back of the forearm
    put(
      [
        [SLEEVE, [arm.toNonIndexed()], CLOTH],
        [DARK, lie([pipe(0.044, 0.046, 0.026, [0, 0, 0.075]), pipe(0.053, 0.054, 0.02, [0, 0, 0.27])])],
        [DEEP, lie([plate(0.064, 0.03, 0.15, [0, 0.036, 0.185, 0.05], 0.009, { top: [0.72, 0.9], marks: { top: ['tally', 0.07, 0, -0.06] } }), plate(0.05, 0.018, 0.05, [0, 0.034, 0.07], 0.006, { top: [0.8, 0.8] })])],
        [HOLDER, lie([plate(0.05, 0.006, 0.022, [0, 0.053, 0.13], 0.002)])],
      ],
      g,
    );
    const here = (p: THREE.BufferGeometry) => p.translate(-rest.x, -rest.y, -rest.z);
    const shut = put([[GLOVE, shutParts[i].map(here), CLOTH], [DEEP, knuckles[i].map(here)]], g);
    const open = put([[GLOVE,
      lie([
        box(0.082, 0.032, 0.1, [0, 0, 0.01], 0.014),
        ...[0, 1, 2, 3].flatMap((n) => {
          const x = (n - 1.5) * 0.021;
          const long = n === 0 || n === 3 ? 0.042 : 0.05;
          return [box(0.018, 0.022, long, [x * 1.08, -0.003, -0.055 - long / 2, 0.12, -x * 2.2], 0.008), box(0.016, 0.019, long * 0.85, [x * 1.35, -0.016, -0.06 - long * 1.4, 0.5, -x * 2.2], 0.007)];
        }),
        box(0.021, 0.024, 0.06, [-s * 0.05, -0.006, -0.012, 0.1, s * 0.75], 0.009),
      ]), CLOTH],
      [DEEP, lie([plate(0.066, 0.014, 0.06, [0, 0.02, 0.006], 0.005, { top: [0.85, 0.8] }), ...[0, 1, 2, 3].map((n) => plate(0.016, 0.01, 0.024, [(n - 1.5) * 0.0215, 0.013, -0.066, 0.12], 0.003))])],
    ], g);
    open.visible = false;
    // The gauntlet: an upper and a lower shell with a lit seam between them, then the armoured hand
    const shells = [1, -1].map((up) => {
      // Turned over for the lower one, so both narrow away from the arm
      const over = up > 0 ? 0 : Math.PI;
      const m = put(
        [
          [
            0xffffff,
            lie([
              plate(0.128, 0.052, 0.2, [0, up * 0.036, 0.2, 0, 0, over], 0.012, { top: [0.72, 0.94], marks: up > 0 ? {} : { left: ['bars', 0.05] } }),
              plate(0.106, 0.05, 0.075, [0, up * 0.034, 0.068, 0, 0, over], 0.01, { top: [0.75, 0.85] }),
              ...(up > 0 ? [plate(0.05, 0.03, 0.2, [0, 0.07, 0.19], 0.008, { top: [0.7, 0.85] })] : []),
            ]),
          ],
          [DARK, lie([bit(0.09, 0.03, 0.02, [0, up * 0.026, 0.102]), ...(up > 0 ? [0, 1, 2].map((n) => bit(0.03, 0.006, 0.009, [0, 0.086, 0.245 + n * 0.016])) : [])])],
        ],
        g,
        armour,
      );
      add(lie([box(0.132, 0.006, 0.17, [0, up * 0.008, 0.2], 0.002)]), seams, m);
      if (up > 0) add(lie([box(0.02, 0.012, 0.14, [0, 0.088, 0.19], 0.004)]), seams, m);
      return m;
    });
    const glove = put([[0x2a303c,
      lie([
        plate(0.1, 0.05, 0.115, [0, 0.008, 0.005], 0.012),
        ...[0, 1, 2, 3].flatMap((n) => {
          const x = (n - 1.5) * 0.025;
          return [plate(0.021, 0.03, 0.05, [x * 1.05, 0, -0.078, 0.35, -x * 2], 0.006), plate(0.019, 0.026, 0.042, [x * 1.15, -0.024, -0.112, 1, -x * 2], 0.005)];
        }),
        plate(0.025, 0.03, 0.065, [-s * 0.062, -0.012, -0.02, 0.3, s * 0.6], 0.007),
      ])]], g);
    put([[0xffffff, lie([plate(0.08, 0.018, 0.07, [0, 0.038, 0.004], 0.006, { top: [0.8, 0.8] }), ...[0, 1, 2, 3].map((n) => plate(0.019, 0.012, 0.03, [(n - 1.5) * 0.026, 0.021, -0.077, 0.35, -(n - 1.5) * 0.05], 0.004))])]], glove, armour);
    add(lie([box(0.05, 0.006, 0.012, [0, 0.049, -0.012], 0.002)]), seams, glove);
    for (const m of [...shells, glove]) m.visible = false;
    return { group: g, rest, out, shut, open, shells, glove };
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hands: [Hand, Hand] = [
    makeHand(0, V(0.026, -0.098, 0.165), V(0.05, -0.15, 0.24), V(0.16, -0.34, 0.62)),
    makeHand(1, V(-0.004, -0.083, -0.285), V(-0.035, -0.125, -0.24), V(-0.17, -0.42, 0.3)),
  ];
  const paint = (color: number, seam: number) => {
    armour.color.set(color);
    seams.color.set(seam).multiplyScalar(1.6);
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
      [DEEP, [plate(0.076, 0.05, 0.3, [0, -0.032, 0.02], 0.008, { top: [1.08, 1] }), plate(0.05, 0.03, 0.12, [0, 0.0, 0.33], 0.008), plate(0.022, 0.022, 0.14, [0, -0.06, 0.29, 0.25], 0.005)]],
      [
        DARK,
        [
          plate(0.04, 0.12, 0.05, [0, -0.1, 0.09, -0.3], 0.012),
          plate(0.04, 0.1, 0.046, [0, -0.1, -0.25, 0.1], 0.012),
          plate(0.05, 0.13, 0.03, [0, -0.03, 0.4], 0.01),
          ...sides.map((s) => plate(0.012, 0.04, 0.5, [s * 0.034, 0.008, -0.38], 0.003)),
          pipe(0.027, 0.03, 0.045, [0, 0.008, -0.735]),
          ...sides.flatMap((s) => [0, 1, 2, 3].map((n) => bit(0.004, 0.024, 0.008, [s * 0.038, 0.016, -0.115 + n * 0.017, -0.3, 0, s * 0.24]))),
          // Side scope: body, and the bracket that holds it
          pipe(0.021, 0.021, 0.12, [0.058, 0.068, -0.01]),
          plate(0.03, 0.014, 0.05, [0.044, 0.046, -0.01], 0.003),
        ],
      ],
      [
        STEEL,
        [
          pipe(0.018, 0.018, 0.6, [0, 0.008, -0.42]),
          pipe(0.033, 0.033, 0.012, [0, 0.008, -0.75]),
          pipe(0.026, 0.022, 0.024, [0.058, 0.068, -0.076]),
          pipe(0.022, 0.025, 0.016, [0.058, 0.068, 0.056]),
          plate(0.012, 0.03, 0.03, [0, 0.052, -0.62], 0.003, { top: [0.6, 0.5] }),
          ...sides.map((s) => plate(0.006, 0.05, 0.024, [s * 0.026, 0.1, 0.02, -0.12], 0.002)),
          plate(0.058, 0.006, 0.026, [0, 0.077, 0.02], 0.002),
          plate(0.012, 0.006, 0.07, [0, -0.09, 0.03], 0.002),
        ],
      ],
      [WHITE, [-0.24, -0.4, -0.56].map((z) => pipe(0.0515, 0.0515, 0.012, [0, 0.008, z], 14))],
      [HOLDER, [plate(0.087, 0.012, 0.09, [0, -0.008, 0.08], 0.003)]],
    ],
    lanceGroup,
  );
  add([bit(0.016, 0.01, 0.44, [0, 0.053, -0.36]), ...[-0.32, -0.48].flatMap((z) => [-0.02, 0, 0.02].map((o) => pipe(0.036, 0.036, 0.008, [0, 0.008, z + o]))), pipe(0.0175, 0.0175, 0.003, [0.058, 0.068, 0.0645])], coils, lanceGroup);
  const breech = new THREE.Group();
  breech.position.set(0, 0.05, 0.17);
  put(
    [
      [SHELL, [plate(0.088, 0.088, 0.125, [0, -0.05, 0.07], 0.012, { top: [0.68, 0.92] })]],
      [DARK, [plate(0.05, 0.012, 0.07, [0, -0.002, 0.07], 0.004), ...[0, 1, 2].map((n) => bit(0.092, 0.05, 0.007, [0, -0.062, 0.045 + n * 0.02]))]],
      // The lever that opens it
      [STEEL, [plate(0.012, 0.016, 0.075, [-0.052, -0.04, 0.09], 0.004), pipe(0.011, 0.011, 0.03, [-0.058, -0.04, 0.125, 0, Math.PI / 2])]],
    ],
    breech,
  );
  lanceGroup.add(breech);
  const dart = new THREE.Group();
  add([place(new THREE.ConeGeometry(0.017, 0.09, 8).rotateX(-Math.PI / 2), [0, 0, -0.13])], coils, dart);
  put([[STEEL, [pipe(0.017, 0.017, 0.15, [0, 0, -0.01]), ...[0, 1, 2].map((i) => bit(0.004, 0.05, 0.05, [Math.sin(i * 2.1) * 0.018, Math.cos(i * 2.1) * 0.018, 0.05, 0, 0, -i * 2.1]))]]], dart);
  dart.position.set(0, 0.008, 0.12);
  lanceGroup.add(dart);
  const lanceMuzzle = new THREE.Object3D();
  lanceMuzzle.position.set(0, 0.008, -0.77);
  lanceGroup.add(lanceMuzzle);
  const lance: Lance = { group: lanceGroup, breech, dart, muzzle: lanceMuzzle, coils };
  lanceGroup.visible = false;

  const bolt = put([[STEEL, [...sides.map((s) => plate(0.006, 0.013, 0.05, [s * 0.0325, 0.028, -0.035, 0, 0, s * 0.16], 0.002)), ...sides.map((s) => plate(0.022, 0.011, 0.013, [s * 0.044, 0.028, -0.02, 0, s * 0.25], 0.003))]]]);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, -0.61);
  group.add(muzzle);
  return { group, lance, hands, mag, paint, tint: tintTo, bolt, muzzle, heat };
}
