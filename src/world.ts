import * as THREE from 'three';
import { MAPS } from './maps/index.ts';
import type { MapDef } from './maps/kit.ts';

/** The loaded arena: its collision boxes, spawns and core. */

export interface Box {
  min: THREE.Vector3;
  max: THREE.Vector3;
  color: number;
  glow: number;
}

export const GRAVITY = 24;
/** Player collision half-width and height. */
export const PR = 0.4;
export const PH = 1.8;
/** Steps up to this high are walked up and down without jumping. */
export const STEP_UP = 0.55;

/** The loaded map. Changes when the host picks another. */
export let current: MapDef;
export let boxes: Box[] = [];

export function loadMap(id: string) {
  current = MAPS.find((m) => m.id === id) ?? MAPS[0];
  boxes = current.boxes.map((b) => ({ ...b, min: new THREE.Vector3(...b.min), max: new THREE.Vector3(...b.max) }));
}
loadMap(MAPS[0].id);

/** The power core: standing here alone on foot charges your suit quickly. */
export function inCore(p: THREE.Vector3) {
  const c = current.core;
  return Math.abs(p.x - c.x) < c.half && Math.abs(p.z - c.z) < c.half && p.y > c.floor - 0.5 && p.y < c.top;
}

/** The last two spawns handed out, skipped so that people arriving together do not land on each other. */
let taken: [number, number][] = [];

/** A random pick among the three free spawn points furthest from any enemy. */
export function pickSpawn(enemies: THREE.Vector3[]): [number, number] {
  const spot = freeSpawn(enemies);
  taken = [spot, ...taken].slice(0, 2);
  return spot;
}

function freeSpawn(enemies: THREE.Vector3[]): [number, number] {
  const spawns = current.spawns.filter((s) => !taken.includes(s));
  if (!enemies.length) return spawns[Math.floor(Math.random() * spawns.length)];
  const nearest = ([x, z]: [number, number]) => Math.min(...enemies.map((e) => Math.hypot(e.x - x, e.z - z)));
  const best = [...spawns].sort((a, b) => nearest(b) - nearest(a));
  return best[Math.floor(Math.random() * 3)];
}

/** Everything you see of the loaded map. */
export function buildArena(): THREE.Group {
  const group = new THREE.Group();
  const { half, look, core } = current;
  const size = half * 2 + 4;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ color: look.floor, roughness: 0.9, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const grid = new THREE.GridHelper(size, size / 2, ...look.grid);
  grid.position.y = 0.02;
  group.add(grid);

  // Power core: a lit floor and a light shaft you can see from anywhere
  const glow = (geo: THREE.BufferGeometry, y: number, opacity: number) => {
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: look.core,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(core.x, y, core.z);
    group.add(m);
  };
  glow(new THREE.PlaneGeometry(core.half * 1.85, core.half * 1.85).rotateX(-Math.PI / 2), core.floor + 0.03, 0.22);
  glow(new THREE.CylinderGeometry(0.9, 0.9, 30, 16, 1, true), core.floor + 19, 0.16);
  current.decorate?.(group);

  for (const b of boxes) {
    const size = new THREE.Vector3().subVectors(b.max, b.min);
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.75, metalness: 0.25 }));
    mesh.position.addVectors(b.min, b.max).multiplyScalar(0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: b.glow, transparent: true, opacity: 0.55 }),
    );
    edges.position.copy(mesh.position);
    group.add(edges);
  }
  return group;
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

/**
 * Wall touched during the last moveAndCollide call: its outward normal and the height of its top. "step" is how far
 * that call moved the character up, or down when negative, to follow stairs.
 */
export const contact = { wall: false, nx: 0, nz: 0, top: 0, step: 0 };

/** Lifts someone on the ground onto whatever low steps they just walked into. */
function stepUp(p: THREE.Vector3) {
  const from = p.y;
  let top = from;
  for (const b of boxes) if (overlaps(p, b)) top = Math.max(top, b.max.y);
  if (top === from || top - from > STEP_UP) return;
  p.y = top;
  if (boxes.some((b) => overlaps(p, b))) p.y = from;
  else contact.step += top - from;
}

/** How high the ground right under someone is, if it is within a step of their feet. */
function footing(p: THREE.Vector3) {
  let top = p.y <= STEP_UP ? 0 : -Infinity;
  for (const b of boxes) {
    if (b.max.y > p.y + EPS || b.max.y < p.y - STEP_UP || b.max.y <= top) continue;
    if (p.x + PR > b.min.x && p.x - PR < b.max.x && p.z + PR > b.min.z && p.z - PR < b.max.z) top = b.max.y;
  }
  return top;
}

/** Moves `p` (feet position) by `v * dt`, resolving against the arena. Returns true when standing on something. */
export function moveAndCollide(p: THREE.Vector3, v: THREE.Vector3, dt: number): boolean {
  contact.wall = false;
  contact.step = 0;
  // Which way each push goes is settled before the first box stops the movement, or a second box would push back through
  const east = v.x > 0;
  const south = v.z > 0;
  const falling = v.y <= 0;
  const walking = falling && p.y - footing(p) <= EPS;
  p.x += v.x * dt;
  if (walking) stepUp(p);
  for (const b of boxes) {
    if (overlaps(p, b)) {
      contact.wall = true;
      contact.nx = east ? -1 : 1;
      contact.nz = 0;
      contact.top = b.max.y;
      p.x = east ? b.min.x - PR - EPS : b.max.x + PR + EPS;
      v.x = 0;
    }
  }
  p.z += v.z * dt;
  if (walking) stepUp(p);
  for (const b of boxes) {
    if (overlaps(p, b)) {
      contact.wall = true;
      contact.nx = 0;
      contact.nz = south ? -1 : 1;
      contact.top = b.max.y;
      p.z = south ? b.min.z - PR - EPS : b.max.z + PR + EPS;
      v.z = 0;
    }
  }
  // The arena edge carries on above the walls, so flying suits cannot leave
  const edge = current.half - PR;
  if (Math.abs(p.x) > edge) {
    p.x = Math.sign(p.x) * edge;
    v.x = 0;
  }
  if (Math.abs(p.z) > edge) {
    p.z = Math.sign(p.z) * edge;
    v.z = 0;
  }
  let grounded = false;
  if (walking) {
    // Follow stairs down instead of flying off each one
    const ground = footing(p);
    if (ground < p.y - EPS && ground > -Infinity) {
      contact.step += ground - p.y;
      p.y = ground;
    }
  }
  p.y += v.y * dt;
  for (const b of boxes) {
    if (overlaps(p, b)) {
      if (falling) {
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
  if (p.y > current.ceiling) {
    p.y = current.ceiling;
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
