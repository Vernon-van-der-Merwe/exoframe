/** What spies and guards look like and how they hold themselves: solarpunk ninjas and cyberpunk robots. */
import * as THREE from 'three';
import { scene } from '../scene.ts';
import { FIGHTERS } from '../post.ts';
import { animateAvatar, type Mover as Pose } from '../animate.ts';
import { buildAvatar, disposeAvatar } from '../models.ts';
import type { Rig } from '../rig.ts';
import type { Move } from '../moves.ts';
import { S } from '../state.ts';
import { inDuct } from './move.ts';
import { GUARD, SPY } from './numbers.ts';
import type { Fighter } from './rules.ts';

/** The guards' suit is the heavy one, made to fit through doors. */
const GUARD_SCALE = GUARD.size.height / 3.4;

/** Light from the building's own numbers on a figure: the lights of the scene know nothing of the lamps. */
function lamplit(avatar: THREE.Object3D, uniforms: Record<string, THREE.IUniform>) {
  avatar.traverse((o) => {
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
        : s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= shows;'));
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= shows;');
    };
    mat.customProgramCacheKey = () => key + ' lamplit';
  });
}

export class Figure {
  readonly holder = new THREE.Group();
  readonly avatar: THREE.Group;
  /** the pose rig stands inside this one, which lies down in crawl ways and under beams */
  private tilt = new THREE.Group();
  private shows = { value: 1 };
  private lamp = { value: new THREE.Color() };
  private pose: Pose = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, thrusting: false, grounded: true, slideT: 0, move: 'none', suitT: 1, held: 0 };
  private meshes: THREE.Mesh[] = [];
  private solid = true;
  private marked = false;
  private style: { crouch: number; hunch: number };
  private rest: { crouch: number; hunch: number };
  private low = 0;
  private flat = 0;
  /** how dark a downed guard has gone */
  private out = 0;
  readonly guard: boolean;
  readonly tint: number;

  constructor(guard: boolean, tint: number) {
    this.guard = guard;
    this.tint = tint;
    // Spies wear their colour dark
    this.avatar = buildAvatar(guard ? 'bastion' : 'marine', guard ? tint : new THREE.Color(tint).multiplyScalar(0.3).getHex());
    if (guard) this.avatar.scale.setScalar(GUARD_SCALE);
    const rig = this.avatar.userData.rig as Rig;
    this.rest = { crouch: rig.style.crouch, hunch: rig.style.hunch };
    this.style = rig.style = { ...rig.style };
    lamplit(this.avatar, { shows: this.shows, lamp: this.lamp });
    this.avatar.traverse((o) => (o as THREE.Mesh).isMesh && this.meshes.push(o as THREE.Mesh));
    this.tilt.add(this.avatar);
    this.holder.add(this.tilt);
    scene.add(this.holder);
  }

  dispose() {
    scene.remove(this.holder);
    disposeAvatar(this.avatar);
  }

  /**
   * `light` is how bright it is where they are, `k` how plain they are on this screen from 0 to 1, `least` how bright this
   * screen shows them at least.
   */
  show(f: Fighter, light: number, k: number, least: number, down: boolean, dt: number) {
    const { pose, style, rest } = this;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.holder.visible = k > 0.02;
    if (!this.holder.visible) return;
    const crawl = !this.guard && (inDuct(f.pos) || f.how === 'hang');
    this.low += ((f.low && !crawl ? 1 : 0) - this.low) * ease(14);
    this.flat += ((crawl ? 1 : 0) - this.flat) * ease(12);
    this.out += ((down ? 1 : 0) - this.out) * ease(5);
    style.crouch = rest.crouch + this.low * 0.4 + this.out * 0.62;
    style.hunch = rest.hunch + this.low * 0.5 + this.out * 1.1;
    const scale = this.guard ? GUARD_SCALE : 1;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    const move: Move = f.how === 'climb' || f.how === 'hold' || crawl ? 'climb' : 'none';
    const grounded = f.how !== 'climb' && f.how !== 'hang' && f.how !== 'hold' && !crawl && Math.abs(f.vel.y) < 5;
    Object.assign(pose, { yaw: f.yaw, pitch: down ? -0.9 : this.guard ? f.pitch : 0, move, grounded, slideT: f.low && speed > SPY.sneak * 1.7 && !crawl ? 1 : 0 });
    pose.pos.copy(f.pos).divideScalar(scale);
    this.holder.position.copy(f.pos);
    this.avatar.rotation.y = f.yaw;
    animateAvatar(this.avatar, pose, S.now, { quiet: true, armour: 1 });
    // Spies leave their guns at home
    if (!this.guard) for (const n of ['carbine', 'piercer', 'slungC', 'slungP']) (this.avatar.userData.rig as Rig).bones[n]?.scale.setScalar(0.0001);
    // Flat on the belly in a crawl way, on the back under a beam
    const t = this.tilt;
    if (this.flat > 0.01) {
      const under = f.how === 'hang';
      const axis = side.set(Math.cos(f.yaw), 0, -Math.sin(f.yaw));
      t.quaternion.setFromAxisAngle(axis, (under ? 1.45 : -1.4) * this.flat);
      const back = (under ? -0.85 : 0.85) * this.flat;
      t.position.set(Math.sin(f.yaw) * back, (under ? 1.0 : 0.28) * this.flat, Math.cos(f.yaw) * back);
      t.position.y += Math.abs(Math.sin(S.now * 7)) * 0.03 * Math.min(1, speed);
    } else (t.quaternion.identity(), t.position.set(0, 0, 0));

    const bright = Math.max(light, least) * (1 - this.out * 0.6);
    this.lamp.value.setRGB(1, 0.95, 0.88).multiplyScalar(bright * 2.1);
    this.shows.value = k;
    const solid = k > 0.97;
    if (solid !== this.solid) {
      this.solid = solid;
      for (const m of this.meshes) {
        const mat = m.material as THREE.Material;
        // See-through things leave no ink line, no outline and no shadow
        if (m === this.avatar.userData.flames) continue;
        mat.transparent = !solid;
        mat.depthWrite = solid;
        mat.needsUpdate = true;
        m.castShadow = solid;
      }
    }
    // The outline that every fighter has in the arena, only for those who are plain to see
    const marked = k > 0.9;
    if (marked !== this.marked) {
      this.marked = marked;
      for (const m of this.meshes) marked ? m.layers.enable(FIGHTERS) : m.layers.disable(FIGHTERS);
    }
  }
}
const side = new THREE.Vector3();
