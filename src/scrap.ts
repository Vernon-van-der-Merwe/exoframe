/** Loose armour: single plates that fly off, tumble, come to rest and fade away. */
import * as THREE from 'three';
import { scrapOf, type Rig } from './rig.ts';
import { rayWorld } from './world.ts';

interface Bit {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  age: number;
  life: number;
  floor: number;
  /** how thick it is lying down */
  size: number;
}

const MOST = 64;
/** Add this to the scene once. */
export const scrap = new THREE.Group();
/** Where loose plates go. A replay has a pile of its own, apart from the fight going on meanwhile. */
export const newPile = (group = new THREE.Group()) => ({ group, bits: [] as Bit[] });
let pile = newPile(scrap);
/** Runs `f` with another pile in place of the usual one. */
export function onPile(other: typeof pile, f: () => void) {
  const usual = pile;
  pile = other;
  f();
  pile = usual;
}
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.55 });
const free: THREE.Mesh[] = [];
const down = new THREE.Vector3(0, -1, 0);
const q = new THREE.Quaternion();
const o = new THREE.Vector3();

/** Lets one joint's plates go, from where they are now, at speed `v`. */
export function shed(r: Rig, joint: string, at: THREE.Matrix4, v: THREE.Vector3) {
  const geo = scrapOf(r.body, r.baked, joint);
  if (!geo.attributes.position.count) return;
  const { group, bits } = pile;
  if (bits.length >= MOST) drop(0);
  const mesh = free.pop() ?? new THREE.Mesh(geo, mat);
  mesh.geometry = geo;
  at.decompose(mesh.position, mesh.quaternion, mesh.scale);
  mesh.scale.setScalar(1);
  group.add(mesh);
  o.copy(mesh.position).y += 0.2;
  bits.push({
    mesh,
    v: v.clone().add(o.randomDirection().multiplyScalar(1.6)),
    axis: new THREE.Vector3().randomDirection(),
    spin: 4 + Math.random() * 10,
    age: 0,
    life: 1.3 + Math.random() * 1.1,
    floor: mesh.position.y - rayWorld(o.copy(mesh.position).setY(mesh.position.y + 0.2), down) + 0.2,
    size: geo.boundingSphere!.radius * 0.3,
  });
}

function drop(i: number) {
  const [b] = pile.bits.splice(i, 1);
  pile.group.remove(b.mesh);
  free.push(b.mesh);
}

/** `eye` is the camera: plates that would cover the view are not drawn. */
export function updateScrap(dt: number, eye?: THREE.Vector3) {
  const { bits } = pile;
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i];
    b.age += dt;
    if (b.age > b.life) {
      drop(i);
      continue;
    }
    b.v.y -= 22 * dt;
    const { position, quaternion, scale } = b.mesh;
    position.addScaledVector(b.v, dt);
    quaternion.premultiply(q.setFromAxisAngle(b.axis, b.spin * dt));
    if (position.y < b.floor + b.size && b.v.y < 0) {
      position.y = b.floor + b.size;
      b.v.multiplyScalar(0.5).setY(Math.abs(b.v.y) * 0.55);
      b.spin *= 0.55;
    }
    scale.setScalar(Math.min(1, (b.life - b.age) * 4));
    b.mesh.visible = !eye || position.distanceToSquared(eye) > 3.4;
  }
}

export function clearScrap() {
  while (pile.bits.length) drop(0);
}
