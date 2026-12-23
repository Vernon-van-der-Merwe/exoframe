/** The gun a guard sees in their own hands. */
import * as THREE from 'three';
import { armour } from '../armour.ts';
import { camera } from '../scene.ts';

/** Where it is held is up to play.ts, which also sets how brightly its parts are lit. */
export const rifle = new THREE.Group();
export function makeRifle() {
  const steel = armour();
  steel.onBeforeCompile = () => {};
  const mat = (color: number) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.16 });
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.set(x, y, z);
    rifle.add(m);
  };
  steel.dispose();
  part(0.1, 0.12, 0.62, 0, 0, -0.1, 0x59636f);
  part(0.07, 0.05, 0.5, 0, 0.08, -0.14, 0x3b434d);
  part(0.05, 0.05, 0.42, 0, 0.01, -0.58, 0x2b3138);
  part(0.075, 0.075, 0.08, 0, 0.01, -0.78, 0xb9793a);
  part(0.06, 0.2, 0.12, 0, -0.14, 0.02, 0x3b434d);
  part(0.08, 0.16, 0.14, 0, -0.12, -0.2, 0xb9793a);
  part(0.13, 0.13, 0.2, 0.015, -0.03, 0.26, 0x7a5a34);
  rifle.scale.setScalar(0.5);
  camera.add(rifle);
}
