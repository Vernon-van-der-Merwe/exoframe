/** Jointed bodies: armour shapes made in code, merged into one skinned mesh per character. */
import * as THREE from 'three';

export type V3 = [number, number, number];

/** Joints every character has. Some add their own, such as wings. */
export interface Dims {
  hip: V3;
  /** thigh, shin, and height of the ankle */
  leg: V3;
  /** 1 bends the knee forwards, -1 backwards like a bird */
  bend: 1 | -1;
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
  /** forward hunch, in radians */
  hunch: number;
  bob: number;
  /** how far it leans into flight */
  fly: number;
}

/** What animate.ts keeps between frames. */
export interface Rig {
  bones: Record<string, THREE.Bone>;
  rest: Record<string, THREE.Vector3>;
  dims: Dims;
  style: Style;
  skeleton: THREE.Skeleton;
  hull: THREE.BufferGeometry;
  /** moves wings, rings and other extras */
  extra?: (r: Rig, dt: number) => void;
  last?: THREE.Vector3;
  at: number;
  /** smoothed speed as the character sees it: right, up, forwards */
  vel: THREE.Vector3;
  phase: number;
  airT: number;
  air: number;
  fly: number;
  slide: number;
  landT: number;
  landed: number;
  recoil: number;
  /** seconds since the last shot */
  calm: number;
  carry: number;
}

// ---- shapes

interface BlockOpts {
  /** size of the top compared with the bottom, across and front to back */
  top?: [number, number];
  /** how far the top is moved across and back */
  shift?: [number, number];
  bevel?: number;
}

/** A box with cut edges that can taper and slant: most armour is made of these. */
export function block(w: number, h: number, d: number, { top = [1, 1], shift = [0, 0], bevel }: BlockOpts = {}) {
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
  const tri = (...p: V3[]) => p.forEach((v) => out.push(...v));
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      tri(rings[r][i], rings[r + 1][j], rings[r][j]);
      tri(rings[r][i], rings[r + 1][i], rings[r + 1][j]);
    }
  }
  for (let i = 1; i < 7; i++) {
    tri(rings[0][0], rings[0][i], rings[0][i + 1]);
    tri(rings[3][0], rings[3][i + 1], rings[3][i]);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}

/** Upright round part; `r2` is the top. */
export const tube = (r1: number, r2: number, h: number, sides = 10) => new THREE.CylinderGeometry(r2, r1, h, sides);
/** Round part pointing forwards; `front` and `back` are its radii. */
export const barrel = (front: number, back: number, len: number, sides = 10) =>
  new THREE.CylinderGeometry(front, back, len, sides).rotateX(-Math.PI / 2);
export const ball = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
export const hoop = (r: number, thick: number, sides = 32, arc = Math.PI * 2) => new THREE.TorusGeometry(r, thick, 6, sides, arc);

/** A flat plate cut to an outline, for wings, fins and blades. Points are across and up; it is `thick` front to back. */
export function plate(points: [number, number][], thick: number) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(...p)));
  const bevel = thick * 0.35;
  return new THREE.ExtrudeGeometry(shape, {
    depth: thick - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  }).translate(0, 0, bevel - thick / 2);
}

// ---- building

interface Part {
  joint: string;
  geo: THREE.BufferGeometry;
  color: number;
  glow: boolean;
}

const sideName = (s: number) => (s > 0 ? 'R' : 'L');

/** Collects parts, placed as the character stands at rest: feet on the ground, limbs straight, facing -Z. */
export class Body {
  parts: Part[] = [];
  flames: { joint: string; at: V3; size: number; color: number; tilt: number }[] = [];
  joints: { name: string; parent: string; at: V3 }[] = [];
  extra?: Rig['extra'];
  dims: Dims;
  style: Style;

  constructor(dims: Dims, style: Style) {
    this.dims = dims;
    this.style = style;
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
  }

  joint(name: string, parent: string, at: V3) {
    this.joints.push({ name, parent, at });
  }

  add(joint: string, geo: THREE.BufferGeometry, color: number, at: V3, rot: V3 = [0, 0, 0], glow = false) {
    if (rot.some(Boolean)) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    geo.translate(...at);
    this.parts.push({ joint, geo, color, glow });
  }

  /** The same part on both sides. Joints ending in * get R or L; `make` is given 1 for right and -1 for left. */
  pair(joint: string, make: (s: number) => THREE.BufferGeometry, color: number, at: V3, rot: V3 = [0, 0, 0], glow = false) {
    for (const s of [1, -1]) {
      this.add(joint.replace('*', sideName(s)), make(s), color, [s * at[0], at[1], at[2]], [rot[0], s * rot[1], s * rot[2]], glow);
    }
  }

  flame(joint: string, at: V3, size: number, color: number, tilt = 0) {
    this.flames.push({ joint, at, size, color, tilt });
  }

  /** Merges some of the parts into one skinned geometry. `grow` pushes the surface out, for outlines. */
  private merge(pick: (p: Part) => boolean, grow = 0) {
    const parts = this.parts.filter(pick).map((p) => {
      const geo = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      geo.computeVertexNormals();
      const bone = this.joints.findIndex((j) => j.name === p.joint);
      if (bone < 0) throw new Error(`no joint ${p.joint}`);
      return { bone, pos: geo.attributes.position.array, nor: geo.attributes.normal.array };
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
    return { solid: this.merge((p) => !p.glow), glow: this.merge((p) => p.glow), hull: this.merge(() => true, 0.045) };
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
      for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) out.setAttribute(n, geo.attributes[n]);
      out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      out.userData.shared = true;
      return out;
    };
    return { solid: tinted(plain.solid, false), glow: tinted(plain.glow, true), hull: plain.hull };
  }
}

export interface Baked {
  solid: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  hull: THREE.BufferGeometry;
}

const flameGeo = new THREE.ConeGeometry(0.11, 1, 8, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
flameGeo.userData.shared = true;

/** Every skinned part of a character moves with one skeleton. */
export function skin(geo: THREE.BufferGeometry, mat: THREE.Material, skeleton: THREE.Skeleton) {
  const m = new THREE.SkinnedMesh(geo, mat);
  m.bind(skeleton, new THREE.Matrix4());
  // Roomy enough for any pose, so it never has to be worked out from the vertices
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.4);
  return m;
}

/** Puts a body together: bones, meshes and flames. The rig is left in `userData.rig` for animate.ts. */
export function assemble(body: Body, baked: Baked, metal: number): THREE.Group {
  const avatar = new THREE.Group();
  const bones: Rig['bones'] = {};
  const rest: Rig['rest'] = {};
  for (const j of body.joints) {
    const b = new THREE.Bone();
    b.name = j.name;
    b.position.set(...j.at);
    const parent = body.joints.find((p) => p.name === j.parent);
    if (parent) b.position.sub(new THREE.Vector3(...parent.at));
    (bones[j.parent] ?? avatar).add(b);
    bones[j.name] = b;
    rest[j.name] = b.position.clone();
  }
  avatar.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(Object.values(bones));
  const solid = skin(
    baked.solid,
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: metal, roughness: 0.5 }),
    skeleton,
  );
  solid.castShadow = true;
  const glow = skin(baked.glow, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), skeleton);
  avatar.add(solid, glow);

  avatar.userData.flames = body.flames.map((f) => {
    const m = new THREE.Mesh(
      flameGeo,
      new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    const j = body.joints.find((x) => x.name === f.joint)!;
    m.position.set(f.at[0] - j.at[0], f.at[1] - j.at[1], f.at[2] - j.at[2]);
    m.rotation.x = f.tilt;
    m.userData.size = f.size;
    m.visible = false;
    bones[f.joint].add(m);
    return m;
  });
  avatar.userData.rig = {
    bones, rest, skeleton, dims: body.dims, style: body.style, hull: baked.hull, extra: body.extra,
    at: 0, vel: new THREE.Vector3(), phase: 0, airT: 0, air: 0, fly: 0, slide: 0, landT: 9, landed: 0, recoil: 0, calm: 9, carry: 0,
  } satisfies Rig;
  return avatar;
}
