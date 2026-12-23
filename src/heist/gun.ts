/** The gun a guard sees in front of them, and the robot's own hands on it. */
import * as THREE from 'three';
import { armour, DARK, STEEL } from '../armour.ts';
import { block, tube } from '../rig.ts';
import { camera } from '../scene.ts';
import { cannon, claw, cord, merged } from './looks.ts';

/** Where it is held is up to play.ts, which also sets how brightly its parts are lit. */
export const rifle = new THREE.Group();
const metal = armour({ emissive: 0xffffff, emissiveIntensity: 0.16 });

/** How bright it is where the guard stands, from 0.06 in the dark to about 0.6 right under a lamp. */
export function lightRifle(k: number) {
  metal.emissiveIntensity = k;
}

type Put = Parameters<typeof cannon>[0];
/** The same parts, all turned and moved together. */
const moved = (put: Put, by: THREE.Matrix4): Put => (geo, color, at, rot = [0, 0, 0], glow) =>
  put(geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at)).applyMatrix4(by), color, [0, 0, 0], [0, 0, 0], glow);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** A forearm that ends at the wrist, which is the origin, with the elbow above it. */
function forearm(put: Put, s: number) {
  put(tube(0.05, 0.045, 0.08, 10), DARK, [0, 0.03, 0]);
  put(tube(0.058, 0.058, 0.03, 12), STEEL, [0, 0.075, 0]);
  put(block(0.15, 0.32, 0.165, { top: [1.1, 1.12], bevel: 0.03, marks: { back: ['G2', 0.07] } }), 0x4a525e, [0, 0.25, 0]);
  put(block(0.05, 0.24, 0.1, { top: [1, 0.8], bevel: 0.014 }), 0x323844, [s * 0.088, 0.25, 0]);
  put(block(0.09, 0.2, 0.04, { bevel: 0.012 }), 0x323844, [0, 0.25, 0.085]);
  put(tube(0.013, 0.013, 0.24, 7), STEEL, [-s * 0.075, 0.2, 0.06]);
  put(cord([[-s * 0.03, 0.02, 0.05], [-s * 0.07, 0.1, 0.1], [-s * 0.05, 0.3, 0.12]], 0.011, 9), DARK, [0, 0, 0]);
  for (const x of [-0.05, 0.05]) put(block(0.007, 0.13, 0.008, { bevel: 0.002 }), 0xff2f9e, [x, 0.25, 0.107], [0, 0, 0], true);
}

export function makeRifle() {
  const { solid, glow } = merged((all) => {
    // A little lower than the grip, so that the barrel ends where the flash is and the sights clear the view
    const put = moved(all, place(0, -0.07, 0));
    cannon(put);
    claw(moved(put, place(0.074, -0.075, 0.14, Math.PI / 2)), 1);
    forearm(moved(put, place(0.08, -0.08, 0.15, 2.3, 0, -0.4)), 1);
    claw(moved(put, place(-0.074, -0.04, -0.255, Math.PI / 2)), -1);
    forearm(moved(put, place(-0.08, -0.05, -0.245, 2.25, 0, 0.62)), -1);
  });
  const { onBeforeCompile } = metal;
  metal.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(metal, s, r);
    // The room's light falls on its colours from above, and bare metal catches only what light there is
    s.fragmentShader = s.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float up = dot(normalize(vNormal), normalize(vec3(-.3, 1., .35))); totalEmissiveRadiance += emissive * (diffuseColor.rgb * (1.2 + 1.2 * up) - 1.); }')
      .replace('totalEmissiveRadiance += vec3(.3, .36, .5)', 'totalEmissiveRadiance += emissive * vec3(.25, .3, .42)');
  };
  metal.customProgramCacheKey = () => 'armour in hand';
  rifle.add(new THREE.Mesh(solid, metal), new THREE.Mesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true })));
  for (const m of rifle.children) m.frustumCulled = false;
  rifle.scale.setScalar(0.62);
  camera.add(rifle);
}
