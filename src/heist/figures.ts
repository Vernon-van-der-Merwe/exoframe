/** Spies and guards as they stand in the building: the model, how it moves, and how much of it this screen shows. */
import * as THREE from 'three';
import { scene } from '../scene.ts';
import { FIGHTERS } from '../post.ts';
import { disposeAvatar } from '../models.ts';
import type { Rig } from '../rig.ts';
import { S } from '../state.ts';
import { buildGuard, buildSpy, KNOT, Ribbon } from './looks.ts';
import { inDuct } from './move.ts';
import { Poser } from './poses.ts';
import type { Fighter } from './rules.ts';

/** Light from the building's own numbers on a figure: the lights of the scene know nothing of the lamps. */
function lamplit(root: THREE.Object3D, uniforms: Record<string, THREE.IUniform>) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const before = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey();
    mat.onBeforeCompile = (s, r) => {
      before.call(mat, s, r);
      Object.assign(s.uniforms, uniforms);
      const cut = 'uniform float shows; uniform vec3 lamp;\n';
      s.fragmentShader = cut + (mat.isMeshStandardMaterial
        ? s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float up = dot(normalize(vNormal), normalize((viewMatrix * vec4(.35, 1., .25, 0.)).xyz)); totalEmissiveRadiance += diffuseColor.rgb * lamp * (.5 + .5 * up); }')
          // Bare metal catches only what light there is
          .replace('totalEmissiveRadiance += vec3(.3, .36, .5)', 'totalEmissiveRadiance += lamp * vec3(.12, .15, .21)')
        : s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= shows;'));
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= shows;');
    };
    mat.customProgramCacheKey = () => key + ' lamplit';
  });
}

const right = new THREE.Vector3();
const back = new THREE.Vector3();
const knot = new THREE.Vector3();
const body: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];

export class Figure {
  readonly holder = new THREE.Group();
  readonly avatar: THREE.Group;
  readonly guard: boolean;
  readonly tint: number;
  /** for a guard: a spy is on its back and at its cell. draw.ts says so */
  held = false;
  private rig: Rig;
  private poser: Poser;
  /** the loose ends of a spy's scarf */
  private tails: Ribbon[] = [];
  private shows = { value: 1 };
  private lamp = { value: new THREE.Color() };
  private meshes: THREE.Mesh[] = [];
  private solid = true;
  private marked = false;
  /** how dark a guard has gone, and how long somebody has been pulling at it */
  private out = 0;
  private pulled = 0;
  private torch = 1;
  private at: Record<string, number>;

  constructor(guard: boolean, tint: number) {
    this.guard = guard;
    this.tint = tint;
    this.avatar = guard ? buildGuard(tint) : buildSpy(tint);
    this.rig = this.avatar.userData.rig as Rig;
    this.poser = new Poser(this.rig, guard);
    this.at = Object.fromEntries(this.rig.body.joints.map((j, i) => [j.name, i]));
    this.holder.add(this.avatar);
    if (!guard) {
      this.tails = [new Ribbon(tint, 0.8, 0.08, 0), new Ribbon(tint, 0.58, 0.07, 2.4)];
      this.holder.add(...this.tails.map((r) => r.mesh));
    }
    lamplit(this.holder, { shows: this.shows, lamp: this.lamp });
    this.holder.traverse((o) => (o as THREE.Mesh).isMesh && this.meshes.push(o as THREE.Mesh));
    scene.add(this.holder);
  }

  dispose() {
    scene.remove(this.holder);
    disposeAvatar(this.avatar);
    for (const r of this.tails) r.dispose();
  }

  /**
   * `light` is how bright it is where they are, `k` how plain they are on this screen from 0 to 1, `least` how bright this
   * screen shows them at least.
   */
  show(f: Fighter, light: number, k: number, least: number, down: boolean, dt: number) {
    this.holder.visible = k > 0.02;
    if (!this.holder.visible) return;
    this.holder.position.copy(f.pos);
    this.poser.pose(this.avatar, f, { down, held: this.held, tight: !this.guard && f.how === 'foot' && inDuct(f.pos) }, S.now, dt);
    this.holder.updateMatrixWorld(true);
    if (this.guard) this.machine(f, down, dt);
    else this.cloth(f, dt);

    this.lamp.value.setRGB(1, 0.95, 0.88).multiplyScalar(Math.max(light, least) * (1 - this.out * 0.45) * 2.1);
    this.shows.value = k;
    const solid = k > 0.97;
    if (solid !== this.solid) {
      this.solid = solid;
      for (const m of this.meshes) {
        const mat = m.material as THREE.Material;
        // See-through things leave no ink line, no outline and no shadow
        mat.transparent = !solid;
        mat.depthWrite = solid;
        mat.needsUpdate = true;
        m.castShadow = solid;
      }
    }
    // The outline that every fighter has in the arena, only for those who are plain to see. Never on something see-through:
    // the outline needs its depth, and without it fills the whole body
    const marked = solid;
    if (marked !== this.marked) {
      this.marked = marked;
      for (const m of this.meshes) marked ? m.layers.enable(FIGHTERS) : m.layers.disable(FIGHTERS);
    }
  }

  /** The ends of the scarf follow wherever its knot goes. */
  private cloth(f: Fighter, dt: number) {
    const { chest, hips } = this.rig.bones;
    right.setFromMatrixColumn(chest.matrixWorld, 0).normalize();
    back.setFromMatrixColumn(chest.matrixWorld, 2).normalize();
    chest.localToWorld(body[0].set(0, 0.28, 0));
    hips.localToWorld(body[1].set(0, 0, 0));
    this.tails.forEach((r, i) => r.step(chest.localToWorld(knot.set(...KNOT[i])), right, back, body, f.pos.y, f.pos, S.now, dt));
  }

  /** What is lit on a robot, and the cell on its back. */
  private machine(f: Fighter, down: boolean, dt: number) {
    const { rig, at } = this;
    const { cell } = rig.bones;
    this.out += ((down ? 1 : 0) - this.out) * (1 - Math.exp(-7 * dt));
    this.pulled = this.held ? this.pulled + dt : 0;
    this.torch += ((f.torch && !down ? 1 : 0) - this.torch) * (1 - Math.exp(-20 * dt));
    // Dying lights stutter
    const stutter = Math.sin(S.now * 47) + Math.sin(S.now * 31) > 0.3 ? 1 : 0.35;
    const lit = down ? Math.max(0, 1 - this.out * 1.15) * stutter : this.held ? 0.6 + 0.4 * stutter : 1;
    const { plates } = rig;
    for (let i = 0; i < rig.body.joints.length; i++) plates[i * 2] = lit;
    plates[at.head * 2] = lit * 1.7;
    plates[at.torch * 2] = this.torch * 1.4;
    const pulse = 1 + Math.sin(S.now * 3.1) * 0.12;
    plates[at.cell * 2] = down ? 0 : 1.15 * pulse;
    plates[at.socket * 2] = lit * pulse;
    // It gives way before it comes out
    const loose = Math.max(0, Math.min(1, (this.pulled - 0.6) / 0.5));
    cell.position.copy(rig.rest.cell);
    cell.position.y += loose * 0.07;
    cell.position.z += loose * 0.13;
    cell.scale.setScalar(down ? 0.0001 : 1);
  }
}
