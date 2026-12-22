import * as THREE from 'three';
import { SUITS, type SuitId } from './suits';

interface PartOpts {
  emissive?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  metal?: number;
}

function part(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  o: PartOpts = {},
) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: o.metal ? 0.35 : 0.8,
    metalness: o.metal ?? 0.1,
    emissive: o.emissive ?? 0x000000,
    emissiveIntensity: o.emissive ? 2 : 0,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  m.castShadow = true;
  g.add(m);
  return m;
}

function flame(g: THREE.Group, x: number, y: number, z: number, color: number, size = 1) {
  const m = new THREE.Mesh(
    new THREE.ConeGeometry(0.1 * size, 0.7 * size, 8),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  m.rotation.x = Math.PI;
  m.position.set(x, y, z);
  m.visible = false;
  g.add(m);
  (g.userData.flames as THREE.Mesh[]).push(m);
}

/** Builds a character facing -Z with its feet at the origin. `tint` is the player's own colour. */
export function buildAvatar(suit: SuitId, tint: number): THREE.Group {
  const g = new THREE.Group();
  g.userData.flames = [];
  const dark = 0x1b1f27;

  if (suit === 'marine') {
    const cloth = 0x4d573f;
    for (const s of [1, -1]) {
      part(g, 0.2, 0.85, 0.24, cloth, s * 0.14, 0.425, 0);
      part(g, 0.15, 0.6, 0.17, cloth, s * 0.37, 1.16, 0);
    }
    part(g, 0.56, 0.62, 0.3, cloth, 0, 1.16, 0);
    part(g, 0.6, 0.38, 0.35, 0x2c3329, 0, 1.22, 0);
    part(g, 0.26, 0.26, 0.26, 0xc79a78, 0, 1.6, 0);
    part(g, 0.34, 0.16, 0.36, tint, 0, 1.74, 0);
    part(g, 0.08, 0.12, 0.8, 0x111317, 0.3, 1.2, -0.45, { metal: 0.7 });
    return g;
  }

  const c = SUITS[suit].color;
  const bulk = suit === 'bastion' ? 1.25 : suit === 'wraith' ? 0.9 : 1;
  for (const s of [1, -1]) {
    part(g, 0.26 * bulk, 0.9, 0.3 * bulk, c, s * 0.18 * bulk, 0.45, 0, { metal: 0.7 });
    part(g, 0.28 * bulk, 0.2, 0.34 * bulk, dark, s * 0.18 * bulk, 0.52, -0.02, { metal: 0.7 });
    part(g, 0.2 * bulk, 0.65, 0.22 * bulk, c, s * 0.5 * bulk, 1.12, 0, { metal: 0.7 });
    part(g, 0.3 * bulk, 0.26, 0.36 * bulk, tint, s * 0.5 * bulk, 1.55, 0, { metal: 0.6 });
  }
  part(g, 0.7 * bulk, 0.7, 0.42 * bulk, c, 0, 1.25, 0, { metal: 0.7 });
  part(g, 0.5 * bulk, 0.25, 0.44 * bulk, dark, 0, 0.98, 0, { metal: 0.7 });
  part(g, 0.18, 0.18, 0.05, tint, 0, 1.32, -0.22 * bulk, { emissive: tint });
  part(g, 0.3, 0.3, 0.32, c, 0, 1.78, 0, { metal: 0.7 });
  part(g, 0.24, 0.08, 0.04, 0xffffff, 0, 1.8, -0.17, { emissive: c });
  part(g, 0.12, 0.16, 0.9, dark, 0.5 * bulk, 1.15, -0.5, { metal: 0.8 });

  if (suit === 'kestrel') {
    for (const s of [1, -1]) {
      part(g, 1.1, 0.06, 0.42, c, s * 0.78, 1.52, 0.28, { rz: s * 0.38, metal: 0.7 });
      part(g, 0.5, 0.05, 0.3, tint, s * 1.2, 1.74, 0.3, { rz: s * 0.6, metal: 0.6 });
      part(g, 0.16, 0.42, 0.16, dark, s * 0.2, 1.25, 0.3, { metal: 0.8 });
      flame(g, s * 0.2, 0.75, 0.3, 0x7fe3ff, 1.2);
      flame(g, s * 0.18, -0.2, 0, 0x7fe3ff, 0.8);
    }
  } else if (suit === 'bastion') {
    for (const s of [1, -1]) {
      part(g, 0.5, 0.42, 0.55, c, s * 0.68, 1.6, 0, { metal: 0.7 });
      flame(g, s * 0.24, -0.25, 0, 0xffa040, 1.3);
    }
    part(g, 0.3, 0.3, 1.0, dark, -0.62, 2.0, -0.1, { metal: 0.8 });
    part(g, 0.22, 0.22, 0.06, 0xffa040, -0.62, 2.0, -0.62, { emissive: 0xffa040 });
    part(g, 0.5, 0.6, 0.28, dark, 0, 1.3, 0.34, { metal: 0.8 });
  } else {
    for (const s of [1, -1]) {
      part(g, 0.05, 0.7, 0.3, tint, s * 0.2, 1.5, 0.3, { rx: -0.5, emissive: c });
      part(g, 0.04, 0.5, 0.1, 0xffffff, s * 0.52, 0.85, -0.1, { emissive: c });
      flame(g, s * 0.16, -0.2, 0, 0xd9a8ff, 0.7);
    }
  }
  return g;
}

/** Adds a bright edge around every part so the character stands out against the dark arena. Walls still hide it. */
export function addOutline(avatar: THREE.Group, tint: number) {
  const color = new THREE.Color(tint);
  const parts = avatar.children.filter((o) => (o as THREE.Mesh).geometry instanceof THREE.BoxGeometry) as THREE.Mesh[];
  for (const m of parts) {
    const { width, height, depth } = (m.geometry as THREE.BoxGeometry).parameters;
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.08, height + 0.08, depth + 0.08),
      new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false, toneMapped: false }),
    );
    m.add(edge);
  }
}

export function setFlames(avatar: THREE.Group, on: boolean, t: number) {
  const flames = avatar.userData.flames as THREE.Mesh[] | undefined;
  if (!flames) return;
  for (const f of flames) {
    f.visible = on;
    if (on) f.scale.y = 0.8 + Math.sin(t * 40 + f.position.x * 9) * 0.3;
  }
}

export function disposeAvatar(avatar: THREE.Object3D) {
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
}

/** Makes an avatar see-through (used for the local player's own cloak). */
export function setGhost(avatar: THREE.Object3D, on: boolean) {
  avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    mat.transparent = true;
    mat.opacity = on ? 0.25 : mat instanceof THREE.MeshBasicMaterial ? 0.85 : 1;
  });
}

/** Translucent bubble shown around a fortified suit. */
export function makeShield(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 20, 14),
    new THREE.MeshBasicMaterial({
      color: 0xffa040,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  m.position.y = 1.1;
  m.visible = false;
  return m;
}

/** First-person carbine, parented to the camera. */
export function makeViewGun(): THREE.Group {
  const g = new THREE.Group();
  part(g, 0.07, 0.1, 0.55, 0x4a515c, 0, 0, 0, { metal: 0.4 });
  part(g, 0.05, 0.05, 0.3, 0x2a2f38, 0, 0.02, -0.4, { metal: 0.8 });
  part(g, 0.06, 0.16, 0.08, 0x3a4048, 0, -0.12, 0.12, { metal: 0.4 });
  part(g, 0.05, 0.14, 0.07, 0x3d4630, 0, -0.11, -0.08);
  part(g, 0.02, 0.04, 0.02, 0xffe08a, 0, 0.07, -0.2, { emissive: 0xffe08a });
  g.scale.setScalar(0.62);
  g.traverse((o) => {
    o.castShadow = false;
  });
  return g;
}
