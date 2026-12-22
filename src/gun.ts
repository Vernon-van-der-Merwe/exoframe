/** The first-person carbine, with the hands holding it. Points along -Z. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Height of the sight above the gun's middle, so aiming can centre it. */
export const SIGHT = 0.108;

export interface Gun {
  group: THREE.Group;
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
  const add = (parts: THREE.BufferGeometry[], mat: THREE.Material) => {
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    for (const p of parts) p.dispose();
    group.add(m);
    return m;
  };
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
      box(0.046, 0.13, 0.066, [0, -0.1, -0.035, 0.16], 0.01),
      box(0.056, 0.03, 0.12, [0, -0.052, -0.28], 0.012),
    ],
    grip,
  );
  add([box(0.078, 0.018, 0.09, [0, 0.022, 0.1], 0.004), box(0.05, 0.02, 0.07, [0, -0.168, -0.047, 0.16], 0.006), box(0.068, 0.022, 0.022, [0, 0.043, -0.4], 0.004)], accent);
  add([tube(0.017, 0.2, [0, 0.005, -0.27], 10)], heat);
  add([box(0.079, 0.007, 0.06, [0, -0.004, -0.02], 0.002), box(0.048, 0.06, 0.007, [0, -0.1, -0.071, 0.16], 0.002)], lit);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.05).translate(0, SIGHT + 0.002, 0.012),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(0.03), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  group.add(glass);

  // Hands
  const glove = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.8 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x20252a, roughness: 0.95 });
  const fingers = (x: number, y: number, z: number, rx: number, side: number) =>
    [0, 1, 2, 3].map((i) => box(0.022, 0.024, 0.05, [x + side * 0.004, y - i * 0.024, z + i * 0.007, rx, side * 0.5], 0.01));
  add(
    [
      box(0.05, 0.105, 0.075, [0.026, -0.098, 0.165, -0.32], 0.022),
      ...fingers(-0.02, -0.062, 0.11, -0.3, 1),
      box(0.022, 0.026, 0.075, [-0.03, -0.045, 0.13, 0.1, 0.1], 0.01),
      box(0.085, 0.045, 0.1, [-0.004, -0.083, -0.285, 0, 0, -0.12], 0.02),
      ...[0, 1, 2, 3].map((i) => box(0.026, 0.055, 0.021, [0.038, -0.052, -0.322 + i * 0.025, 0, 0, 0.35], 0.01)),
      box(0.024, 0.055, 0.026, [-0.043, -0.045, -0.245, 0.3, 0, -0.3], 0.01),
    ],
    glove,
  );
  const arm = (r0: number, r1: number, a: [number, number, number], b: [number, number, number]) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CapsuleGeometry(r0, p.distanceTo(q), 4, 12);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = 1 + (r1 / r0 - 1) * THREE.MathUtils.clamp(pos.getY(i) / p.distanceTo(q) + 0.5, 0, 1);
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
    g.computeVertexNormals();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
    return place(g, p.add(q).multiplyScalar(0.5).toArray() as At);
  };
  add([arm(0.036, 0.052, [0.05, -0.15, 0.24], [0.16, -0.34, 0.62]), arm(0.034, 0.05, [-0.035, -0.125, -0.24], [-0.17, -0.42, 0.3])], sleeve);

  const bolt = add([box(0.02, 0.03, 0.07, [0.03, 0.02, 0.02], 0.004), box(0.03, 0.012, 0.014, [0.048, 0.024, 0.045], 0.004)], steel);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, -0.61);
  group.add(muzzle);
  return { group, bolt, muzzle, heat };
}
