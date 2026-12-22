/** The first-person carbine and the hands holding it, as separate parts so each can move. Points along -Z. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

export function makeGun(tint: number): Gun {
  const group = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, to: THREE.Object3D = group) => {
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    for (const p of parts) p.dispose();
    to.add(m);
    return m;
  };
  const mag = new THREE.Group();
  group.add(mag);
  const shell = new THREE.MeshStandardMaterial({ color: 0x4a535e, roughness: 0.45, metalness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.32, metalness: 0.85 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.85, metalness: 0.05 });
  const accent = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.45, metalness: 0.3 });
  const heat = new THREE.MeshStandardMaterial({ color: 0x30241c, roughness: 0.5, metalness: 0.7, emissive: 0xff8a3a, emissiveIntensity: 0 });
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc35a).multiplyScalar(2.6) });

  add(
    [
      box(0.074, 0.082, 0.3, [0, 0.008, 0.02], 0.012),
      box(0.062, 0.03, 0.2, [0, -0.04, -0.06], 0.008),
      // Handguard: four slats around the barrel
      box(0.066, 0.02, 0.27, [0, 0.042, -0.27]),
      box(0.066, 0.02, 0.27, [0, -0.032, -0.27]),
      box(0.014, 0.07, 0.05, [0.03, 0.005, -0.16]),
      box(0.014, 0.07, 0.05, [-0.03, 0.005, -0.16]),
      box(0.014, 0.07, 0.04, [0.03, 0.005, -0.388]),
      box(0.014, 0.07, 0.04, [-0.03, 0.005, -0.388]),
      // Stock
      box(0.05, 0.05, 0.16, [0, -0.002, 0.24], 0.012),
      box(0.05, 0.115, 0.045, [0, -0.028, 0.325], 0.012),
    ],
    shell,
  );
  add(
    [
      tube(0.013, 0.3, [0, 0.005, -0.44]),
      tube(0.022, 0.075, [0, 0.005, -0.56], 8),
      tube(0.026, 0.014, [0, 0.005, -0.535], 8),
      // Rail
      ...Array.from({ length: 13 }, (_, i) => box(0.03, 0.012, 0.014, [0, 0.057, 0.1 - i * 0.036], 0.002)),
      // Open sight: a base and a thin frame around the glass
      box(0.04, 0.018, 0.085, [0, 0.068, 0.03], 0.005),
      box(0.006, 0.062, 0.03, [0.031, SIGHT - 0.002, 0.012], 0.002),
      box(0.006, 0.062, 0.03, [-0.031, SIGHT - 0.002, 0.012], 0.002),
      box(0.068, 0.006, 0.036, [0, SIGHT + 0.03, 0.012], 0.002),
      box(0.008, 0.03, 0.05, [0.041, -0.002, 0.06], 0.003),
      box(0.05, 0.008, 0.075, [0, -0.082, 0.075], 0.003),
    ],
    steel,
  );
  add(
    [
      box(0.042, 0.12, 0.052, [0, -0.1, 0.135, -0.32], 0.014),
      box(0.056, 0.03, 0.12, [0, -0.052, -0.28], 0.012),
    ],
    grip,
  );
  add([box(0.078, 0.018, 0.09, [0, 0.022, 0.1], 0.004), box(0.068, 0.022, 0.022, [0, 0.043, -0.4], 0.004)], accent);
  add([tube(0.017, 0.2, [0, 0.005, -0.27], 10)], heat);
  add([box(0.079, 0.007, 0.06, [0, -0.004, -0.02], 0.002)], lit);
  add([box(0.046, 0.13, 0.066, [0, -0.1, -0.035, 0.16], 0.01)], grip, mag);
  add([box(0.05, 0.02, 0.07, [0, -0.168, -0.047, 0.16], 0.006)], accent, mag);
  add([box(0.048, 0.06, 0.007, [0, -0.1, -0.071, 0.16], 0.002)], lit, mag);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.05).translate(0, SIGHT + 0.002, 0.012),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(0.03), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  group.add(glass);

  const cloth = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.8 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x3c4756, roughness: 0.95 });
  const pad = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 });
  const armour = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: 0.4, metalness: 0.6 });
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
    add([arm.toNonIndexed()], sleeve, g);
    // A guard over the back of the forearm
    const guard = box(0.07, 0.035, 0.17, [0, 0.03, 0.2], 0.014);
    add([...lie([guard])], pad, g);
    const shut = add(shutParts[i].map((p) => p.translate(-rest.x, -rest.y, -rest.z)), cloth, g);
    const open = add(
      lie([
        box(0.082, 0.032, 0.1, [0, 0, 0.01], 0.014),
        ...[0, 1, 2, 3].flatMap((n) => {
          const x = (n - 1.5) * 0.021;
          const long = n === 0 || n === 3 ? 0.042 : 0.05;
          return [box(0.018, 0.022, long, [x * 1.08, -0.003, -0.055 - long / 2, 0.12, -x * 2.2], 0.008), box(0.016, 0.019, long * 0.85, [x * 1.35, -0.016, -0.06 - long * 1.4, 0.5, -x * 2.2], 0.007)];
        }),
        box(0.021, 0.024, 0.06, [-s * 0.05, -0.006, -0.012, 0.1, s * 0.75], 0.009),
      ]),
      cloth,
      g,
    );
    open.visible = false;
    // The gauntlet: an upper and a lower shell with a lit seam between them, then the armoured hand
    const shells = [1, -1].map((up) => {
      const m = add(
        lie([box(0.128, 0.052, 0.2, [0, up * 0.036, 0.2], 0.02), box(0.108, 0.05, 0.08, [0, up * 0.034, 0.075], 0.018), ...(up > 0 ? [box(0.05, 0.03, 0.22, [0, 0.07, 0.19], 0.012)] : [])]),
        armour,
        g,
      );
      add(lie([box(0.132, 0.006, 0.17, [0, up * 0.008, 0.2], 0.002)]), seams, m);
      if (up > 0) add(lie([box(0.02, 0.012, 0.14, [0, 0.088, 0.19], 0.004)]), seams, m);
      return m;
    });
    const glove = add(
      lie([
        box(0.1, 0.05, 0.115, [0, 0.008, 0.005], 0.016),
        ...[0, 1, 2, 3].flatMap((n) => {
          const x = (n - 1.5) * 0.025;
          return [box(0.021, 0.03, 0.05, [x * 1.05, 0, -0.078, 0.35, -x * 2], 0.007), box(0.019, 0.026, 0.042, [x * 1.15, -0.024, -0.112, 1, -x * 2], 0.006)];
        }),
        box(0.025, 0.03, 0.065, [-s * 0.062, -0.012, -0.02, 0.3, s * 0.6], 0.008),
      ]),
      dark,
      g,
    );
    add(lie([box(0.08, 0.018, 0.07, [0, 0.038, 0.004], 0.008)]), armour, glove);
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
    accent.color.set(color);
    glass.material.color.set(color).multiplyScalar(0.03);
  };

  // ---- the piercer
  const lanceGroup = new THREE.Group();
  const coils = new THREE.MeshBasicMaterial({ toneMapped: false });
  add(
    [
      box(0.088, 0.1, 0.3, [0, 0, 0.02], 0.018),
      box(0.06, 0.05, 0.2, [0, -0.06, -0.12], 0.012),
      box(0.03, 0.05, 0.12, [0.05, 0.062, 0], 0.008),
      ...[-0.24, -0.4, -0.56].map((z) => tube(0.05, 0.045, [0, 0.008, z], 8)),
    ],
    shell,
    lanceGroup,
  );
  add([tube(0.02, 0.62, [0, 0.008, -0.42]), tube(0.03, 0.05, [0, 0.008, -0.73], 8), ...[1, -1].map((s) => box(0.014, 0.05, 0.5, [s * 0.036, 0.008, -0.38], 0.004)), box(0.02, 0.03, 0.04, [0, 0.06, -0.62], 0.004)], steel, lanceGroup);
  add([box(0.042, 0.12, 0.052, [0, -0.1, 0.09, -0.3], 0.014), box(0.042, 0.1, 0.05, [0, -0.1, -0.25, 0.1], 0.014), box(0.05, 0.05, 0.05, [0, -0.02, 0.34], 0.012)], grip, lanceGroup);
  add([box(0.02, 0.012, 0.44, [0, 0.058, -0.36], 0.003), ...[-0.32, -0.48].map((z) => tube(0.041, 0.012, [0, 0.008, z], 8))], coils, lanceGroup);
  add([box(0.092, 0.018, 0.08, [0, 0.03, 0.08], 0.004)], accent, lanceGroup);
  // Open sight on top
  add([box(0.006, 0.05, 0.02, [0.026, 0.1, 0.02], 0.002), box(0.006, 0.05, 0.02, [-0.026, 0.1, 0.02], 0.002), box(0.058, 0.006, 0.02, [0, 0.078, 0.02], 0.002)], steel, lanceGroup);
  const breech = new THREE.Group();
  breech.position.set(0, 0.05, 0.17);
  add([box(0.09, 0.094, 0.13, [0, -0.05, 0.07], 0.018)], shell, breech);
  add([box(0.05, 0.02, 0.06, [0, 0.004, 0.08], 0.006), box(0.03, 0.03, 0.05, [-0.056, -0.04, 0.09], 0.008)], steel, breech);
  lanceGroup.add(breech);
  const dart = new THREE.Group();
  add([place(new THREE.ConeGeometry(0.017, 0.09, 8).rotateX(-Math.PI / 2), [0, 0, -0.13])], coils, dart);
  add([tube(0.017, 0.15, [0, 0, -0.01], 8), ...[0, 1, 2].map((i) => box(0.004, 0.05, 0.05, [Math.sin(i * 2.1) * 0.018, Math.cos(i * 2.1) * 0.018, 0.05, 0, 0, -i * 2.1], 0.001))], steel, dart);
  dart.position.set(0, 0.008, 0.12);
  lanceGroup.add(dart);
  const lanceMuzzle = new THREE.Object3D();
  lanceMuzzle.position.set(0, 0.008, -0.77);
  lanceGroup.add(lanceMuzzle);
  const lance: Lance = { group: lanceGroup, breech, dart, muzzle: lanceMuzzle, coils };
  lanceGroup.visible = false;

  const bolt = add([box(0.02, 0.03, 0.07, [0.03, 0.02, 0.02], 0.004), box(0.03, 0.012, 0.014, [0.048, 0.024, 0.045], 0.004)], steel);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, -0.61);
  group.add(muzzle);
  return { group, lance, hands, mag, paint, tint: tintTo, bolt, muzzle, heat };
}
