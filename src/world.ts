import * as THREE from 'three';

export interface Box {
  min: THREE.Vector3;
  max: THREE.Vector3;
  color: number;
  glow: number;
}

/** Half the arena width. */
export const ARENA = 44;
export const CEILING = 40;
export const GRAVITY = 24;
/** Player collision half-width and height. */
export const PR = 0.4;
export const PH = 1.8;

export const boxes: Box[] = [];

function add(cx: number, cz: number, w: number, d: number, y0: number, h: number, color = 0x2a3140, glow = 0x35b8ff) {
  boxes.push({
    min: new THREE.Vector3(cx - w / 2, y0, cz - d / 2),
    max: new THREE.Vector3(cx + w / 2, y0 + h, cz + d / 2),
    color,
    glow,
  });
}

/** Hollow hideout: thin walls, a roof, and doorways on the two sides facing the arena centre. */
function building(cx: number, cz: number, w: number, d: number, h: number, sx: number, sz: number) {
  const t = 0.5;
  const door = 1.8;
  const dh = 2.2;
  const col = 0x2d3547;
  const glow = 0xb06bff;
  add(cx, cz, w, d, h, 0.4, col, glow);
  for (const s of [1, -1]) {
    const z = cz + s * (d / 2 - t / 2);
    if (s === -sz) {
      const seg = (w - door) / 2;
      add(cx - (door + seg) / 2, z, seg, t, 0, h, col, glow);
      add(cx + (door + seg) / 2, z, seg, t, 0, h, col, glow);
      add(cx, z, door, t, dh, h - dh, col, glow);
    } else {
      add(cx, z, w, t, 0, h, col, glow);
    }
    const x = cx + s * (w / 2 - t / 2);
    const len = d - 2 * t;
    if (s === -sx) {
      const seg = (len - door) / 2;
      add(x, cz - (door + seg) / 2, t, seg, 0, h, col, glow);
      add(x, cz + (door + seg) / 2, t, seg, 0, h, col, glow);
      add(x, cz, t, door, dh, h - dh, col, glow);
    } else {
      add(x, cz, t, len, 0, h, col, glow);
    }
  }
}

/** Open-ended covered passage running along z. */
function container(cx: number, cz: number, len: number) {
  add(cx - 1.5, cz, 0.3, len, 0, 2.4, 0x34403a, 0x3ddc84);
  add(cx + 1.5, cz, 0.3, len, 0, 2.4, 0x34403a, 0x3ddc84);
  add(cx, cz, 3.3, len, 2.4, 0.3, 0x34403a, 0x3ddc84);
}

// Outer walls
const W = ARENA * 2 + 4;
add(0, ARENA + 1, W, 2, 0, 14, 0x1b2130, 0x22304a);
add(0, -ARENA - 1, W, 2, 0, 14, 0x1b2130, 0x22304a);
add(ARENA + 1, 0, 2, W, 0, 14, 0x1b2130, 0x22304a);
add(-ARENA - 1, 0, 2, W, 0, 14, 0x1b2130, 0x22304a);

// Central tower with stairs on two sides
// The base is split in two with a lintel on top, leaving a tunnel through the middle
add(0, 3, 10, 4, 0, 5, 0x323a4d, 0xff8a3d);
add(0, -3, 10, 4, 0, 5, 0x323a4d, 0xff8a3d);
add(0, 0, 10, 2, 2.4, 2.6, 0x323a4d, 0xff8a3d);
add(0, 0, 4, 4, 5, 4, 0x3b4459, 0xff8a3d);
for (const s of [1, -1]) {
  add(0, s * 6, 4, 2, 0, 4, 0x2c3344);
  add(0, s * 8, 4, 2, 0, 3, 0x2c3344);
  add(0, s * 10, 4, 2, 0, 2, 0x2c3344);
  add(0, s * 12, 4, 2, 0, 1, 0x2c3344);
}

// Corner bunkers with step-ups, pillars and floating pads above
for (const sx of [1, -1]) {
  for (const sz of [1, -1]) {
    building(sx * 26, sz * 26, 10, 10, 3, sx, sz);
    add(sx * 28, sz * 28, 1.6, 1.6, 0, 1.2, 0x3a3f33, 0xffe08a);
    add(sx * 13, sz * 13, 2.5, 2.5, 0, 16, 0x252c3b, 0x35b8ff);
    add(sx * 19, sz * 19, 6, 6, 9, 0.6, 0x39445c, 0x35b8ff);
  }
}

// Cover walls and crates
for (const s of [1, -1]) {
  add(s * 17, 0, 1.5, 8, 0, 2.4, 0x2f384b);
  add(0, s * 24, 8, 1.5, 0, 2.4, 0x2f384b);
  add(s * 8, s * 19, 2, 2, 0, 1.2, 0x3a3f33, 0xffe08a);
  add(s * 21, s * -7, 2, 2, 0, 1.2, 0x3a3f33, 0xffe08a);
  add(s * 31, s * 3, 2.4, 2.4, 0, 1.2, 0x3a3f33, 0xffe08a);
  add(s * -9, s * 33, 2.4, 2.4, 0, 1.2, 0x3a3f33, 0xffe08a);
  // High platforms only suits can reach
  add(0, s * 32, 10, 6, 13, 0.6, 0x39445c, 0x35b8ff);
  add(s * 35, 0, 6, 6, 17, 0.6, 0x39445c, 0x35b8ff);
  // Covered passages to slip through on foot
  container(s * 30, s * -14, 8);
  container(s * -24, s * -3, 7);
}

export const SPAWNS: [number, number][] = [
  [38, 10],
  [-38, -10],
  [10, -38],
  [-10, 38],
  [38, -14],
  [-38, 14],
  [-14, -38],
  [14, 38],
];

/** The power core on the tower: standing here alone on foot charges your suit quickly. */
export function inCore(p: THREE.Vector3) {
  return Math.abs(p.x) < 5.4 && Math.abs(p.z) < 5.4 && p.y > 4.5 && p.y < 8.5;
}

/** A random pick among the three spawn points furthest from any enemy. */
export function pickSpawn(enemies: THREE.Vector3[]): [number, number] {
  if (!enemies.length) return SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
  const nearest = ([x, z]: [number, number]) => Math.min(...enemies.map((e) => Math.hypot(e.x - x, e.z - z)));
  const best = [...SPAWNS].sort((a, b) => nearest(b) - nearest(a));
  return best[Math.floor(Math.random() * 3)];
}

export function buildArena(scene: THREE.Scene) {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, W),
    new THREE.MeshStandardMaterial({ color: 0x222a3a, roughness: 0.9, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(W, W / 2, 0x2b5a85, 0x1c2738);
  grid.position.y = 0.02;
  scene.add(grid);

  // Power core: a glowing band around the tower column and a light shaft you can see from anywhere
  const glow = (geo: THREE.BufferGeometry, y: number, opacity: number) => {
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    m.position.y = y;
    scene.add(m);
  };
  glow(new THREE.BoxGeometry(4.15, 0.5, 4.15), 6.6, 0.9);
  glow(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), 5.03, 0.22);
  glow(new THREE.CylinderGeometry(0.9, 0.9, 30, 16, 1, true), 24, 0.16);

  for (const b of boxes) {
    const size = new THREE.Vector3().subVectors(b.max, b.min);
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.75, metalness: 0.25 }));
    mesh.position.addVectors(b.min, b.max).multiplyScalar(0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: b.glow, transparent: true, opacity: 0.55 }),
    );
    edges.position.copy(mesh.position);
    scene.add(edges);
  }
}

function overlaps(p: THREE.Vector3, b: Box) {
  return (
    p.x + PR > b.min.x &&
    p.x - PR < b.max.x &&
    p.y + PH > b.min.y &&
    p.y < b.max.y &&
    p.z + PR > b.min.z &&
    p.z - PR < b.max.z
  );
}

const EPS = 0.001;

/** Wall touched during the last moveAndCollide call: its outward normal and the height of its top. */
export const contact = { wall: false, nx: 0, nz: 0, top: 0 };

/** Moves `p` (feet position) by `v * dt`, resolving against the arena. Returns true when standing on something. */
export function moveAndCollide(p: THREE.Vector3, v: THREE.Vector3, dt: number): boolean {
  contact.wall = false;
  p.x += v.x * dt;
  for (const b of boxes) {
    if (overlaps(p, b)) {
      contact.wall = true;
      contact.nx = v.x > 0 ? -1 : 1;
      contact.nz = 0;
      contact.top = b.max.y;
      p.x = v.x > 0 ? b.min.x - PR - EPS : b.max.x + PR + EPS;
      v.x = 0;
    }
  }
  p.z += v.z * dt;
  for (const b of boxes) {
    if (overlaps(p, b)) {
      contact.wall = true;
      contact.nx = 0;
      contact.nz = v.z > 0 ? -1 : 1;
      contact.top = b.max.y;
      p.z = v.z > 0 ? b.min.z - PR - EPS : b.max.z + PR + EPS;
      v.z = 0;
    }
  }
  // The arena edge carries on above the walls, so flying suits cannot leave
  const edge = ARENA - PR;
  if (Math.abs(p.x) > edge) {
    p.x = Math.sign(p.x) * edge;
    v.x = 0;
  }
  if (Math.abs(p.z) > edge) {
    p.z = Math.sign(p.z) * edge;
    v.z = 0;
  }
  let grounded = false;
  p.y += v.y * dt;
  for (const b of boxes) {
    if (overlaps(p, b)) {
      if (v.y <= 0) {
        p.y = b.max.y;
        grounded = true;
      } else {
        p.y = b.min.y - PH - EPS;
      }
      v.y = 0;
    }
  }
  if (p.y <= 0) {
    p.y = 0;
    if (v.y < 0) v.y = 0;
    grounded = true;
  }
  if (p.y > CEILING) {
    p.y = CEILING;
    if (v.y > 0) v.y = 0;
  }
  return grounded;
}

/** Ray vs axis-aligned box. Returns the entry distance, or Infinity when missed. */
export function rayBox(
  o: THREE.Vector3,
  d: THREE.Vector3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number {
  let tmin = 0;
  let tmax = Infinity;
  const os = [o.x, o.y, o.z];
  const ds = [d.x, d.y, d.z];
  const mins = [minX, minY, minZ];
  const maxs = [maxX, maxY, maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ds[i]) < 1e-8) {
      if (os[i] < mins[i] || os[i] > maxs[i]) return Infinity;
    } else {
      let t1 = (mins[i] - os[i]) / ds[i];
      let t2 = (maxs[i] - os[i]) / ds[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

/** Nearest hit distance against the floor and all boxes, or Infinity. */
export function rayWorld(o: THREE.Vector3, d: THREE.Vector3): number {
  let best = Infinity;
  if (d.y < -1e-8 && o.y > 0) best = -o.y / d.y;
  for (const b of boxes) {
    const t = rayBox(o, d, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
    if (t < best) best = t;
  }
  return best;
}
