/** What fighters, torches, gadgets and tools look like, and how plain a spy is on this screen. */
import * as THREE from 'three';
import { fx, scene } from '../scene.ts';
import { FIGHTERS } from '../post.ts';
import { animateAvatar, type Mover as Pose } from '../animate.ts';
import { buildAvatar, disposeAvatar } from '../models.ts';
import type { Rig } from '../rig.ts';
import type { Move } from '../moves.ts';
import { S } from '../state.ts';
import { rayWorld } from '../world.ts';
import type { Game } from './game.ts';
import { heist } from './map.ts';
import { inDuct } from './move.ts';
import { GUARD, SCAN, SPY, TORCH } from './numbers.ts';
import { lookDir, plain, torchOf, type Fighter } from './rules.ts';

/** The guards' suit is the heavy one, made to fit through doors. */
export const GUARD_SCALE = GUARD.size.height / 3.4;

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

class Figure {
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

/** The light a guard carries: a real one with shadows, and the dust in its beam for everybody else. */
class Beam {
  readonly light = new THREE.SpotLight(0xfff0d0, 0, TORCH.reach, TORCH.half * 1.12, 0.5, 0.7);
  private cone: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;
  private lens: THREE.Mesh;
  constructor() {
    const { light } = this;
    light.castShadow = true;
    light.shadow.mapSize.setScalar(1024);
    light.shadow.camera.near = 0.3;
    light.shadow.bias = -0.002;
    const wide = Math.tan(TORCH.half) * TORCH.reach;
    const g = new THREE.ConeGeometry(wide, TORCH.reach, 28, 1, true).translate(0, -TORCH.reach / 2, 0).rotateX(Math.PI / 2);
    this.cone = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { far: { value: TORCH.reach } },
      vertexShader: 'varying vec3 vAt, vN, vEye; void main(){ vAt = position; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vEye = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float far; varying vec3 vAt, vN, vEye;
        void main(){
          float z = abs(vAt.z);
          if (z > far) discard;
          float face = abs(dot(normalize(vN), normalize(vEye)));
          float a = .17 * pow(face, 1.3) * smoothstep(${TORCH.reach.toFixed(1)}, 0., z) * smoothstep(0., .5, z) * smoothstep(far, far - .6, z);
          gl_FragColor = vec4(vec3(1., .9, .68) * a, a);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.cone.frustumCulled = false;
    this.lens = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 3.2), toneMapped: false }));
    scene.add(light, light.target, this.cone, this.lens);
  }
  /** `mine` is the player's own, whose beam they do not see from the side. */
  show(f: Fighter, on: boolean, mine: boolean) {
    // Lights that go and come back would mean building every material again
    this.light.intensity = on ? 95 : 0;
    this.cone.visible = this.lens.visible = on && !mine;
    if (!on) return;
    const t = torchOf(f);
    this.light.position.copy(t.from);
    this.light.target.position.copy(t.from).add(t.dir);
    this.light.target.updateMatrixWorld();
    this.cone.position.copy(t.from);
    this.cone.lookAt(this.light.target.position);
    this.cone.rotateY(Math.PI);
    this.cone.material.uniforms.far.value = Math.min(TORCH.reach, rayWorld(t.from, t.dir) + 0.2);
    this.lens.position.copy(t.from).addScaledVector(t.dir, 0.12);
  }
  dispose() {
    scene.remove(this.light, this.light.target, this.cone, this.lens);
    this.light.dispose();
  }
}

const dir = new THREE.Vector3();
const at = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const size = new THREE.Vector3();

export class Stage {
  private figures: (Figure | undefined)[] = [];
  private beams = [new Beam(), new Beam()];
  private puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0x8b93a5, emissive: 0x2a2f3d }), 48);
  private traps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.28, 0.1, 12), new THREE.MeshLambertMaterial({ color: 0x39404c, emissive: 0x14171d }), 8);
  private eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.15), toneMapped: false }), 8);
  private things = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshLambertMaterial({ color: 0xffb347, emissive: 0x7a4a10 }), 8);
  private rings = [0, 1].map(() => new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.9), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false })));
  /** where spies can go, drawn on their screens only */
  private ways = secretWays();
  private vaults = heist.vaults.map(() => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ toneMapped: false })));
  private exits = heist.exits.map(({ at: [x, y, z] }) => {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3, 40, 1, true).translate(0, 1.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.55, 0.3), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }));
    g.position.set(x, y, z);
    return g;
  });

  constructor() {
    for (const m of [this.puffs, this.traps, this.eyes, this.things]) (m.count = 0), (m.frustumCulled = false);
    scene.add(this.puffs, this.traps, this.eyes, this.things, ...this.rings, this.ways, ...this.vaults, ...this.exits);
    this.vaults.forEach((v, i) => v.position.set(heist.vaults[i].at[0], heist.vaults[i].at[1] + 1.5, heist.vaults[i].at[2]));
  }

  figure(seat: number) {
    return this.figures[seat];
  }

  /**
   * `eyes` is the seat this screen looks through, `at` where its camera is, `first` whether that is from inside the figure.
   */
  update(game: Game, eyes: number, camera: THREE.Vector3, first: boolean, dt: number) {
    const r = game.round;
    const spyEyes = game.spy(eyes);
    let beam = 0;
    game.fighters.forEach((f, i) => {
      const guard = !game.spy(i);
      const color = r.seats[i].color;
      let g = this.figures[i];
      if (!g || g.guard !== guard || g.tint !== color) {
        g?.dispose();
        g = this.figures[i] = new Figure(guard, color);
      }
      const down = r.seats[i].back !== null;
      const away = camera.distanceTo(at.copy(f.pos).setY(f.pos.y + 1));
      let k = r.seats[i].out || (i === eyes && first) || f.how === 'hide' ? 0 : 1;
      let least = 0.3;
      if (!guard && !spyEyes && i !== eyes) {
        k *= plain(f.shown, away);
        // Nothing more than the light that is really there. Someone barely seen is only a hint of a shape
        least = 0.04;
        k = k > 0.96 ? 1 : k * 0.75;
      } else if (i === eyes) k *= Math.max(0, Math.min(1, (away - 1.1) / 0.9));
      at.copy(f.pos).setY(f.pos.y + 1);
      const light = game.light.near(at);
      g.show(f, guard ? light : Math.max(light, f.shown * 0.9), k, least, down, dt);
      if (guard) {
        const on = f.torch && !down && r.phase !== 'end';
        this.beams[beam++]?.show(f, on, i === eyes && first);
        // The power cell on their back, for spies to find
        if (spyEyes && !down) fx.weakSpot(g.avatar, 'bastion', dt);
      }
    });

    let n = 0;
    for (const c of game.clouds) for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const k = Math.sqrt((i + 0.5) / 14) * 0.72;
      const s = c.r * (0.42 + 0.12 * Math.sin(i * 7.1 + S.now * 0.7));
      this.puffs.setMatrixAt(n++, m4.compose(at.set(c.p.x + Math.cos(a) * k * c.r, c.p.y + ((i * 0.37) % 1) * c.r * 0.55 - 0.3, c.p.z + Math.sin(a) * k * c.r), q, size.setScalar(Math.max(0.001, s))));
    }
    this.puffs.count = n;
    this.puffs.instanceMatrix.needsUpdate = true;
    r.traps.forEach((t, i) => {
      this.traps.setMatrixAt(i, m4.makeTranslation(t.at[0], t.at[1] + 0.05, t.at[2]));
      this.eyes.setMatrixAt(i, m4.compose(at.set(t.at[0], t.at[1] + 0.13, t.at[2]), q, size.setScalar(t.arm > 0 || S.now % 0.8 < 0.55 ? 1 : 0.3)));
    });
    this.traps.count = this.eyes.count = r.traps.length;
    game.thrown.slice(0, 8).forEach((t, i) => this.things.setMatrixAt(i, m4.makeTranslation(t.p.x, t.p.y + 0.05, t.p.z)));
    this.things.count = Math.min(8, game.thrown.length);
    for (const mesh of [this.traps, this.eyes, this.things]) mesh.instanceMatrix.needsUpdate = true;

    this.rings.forEach((ring, i) => {
      const s = game.scans[i];
      ring.visible = !!s;
      if (!s) return;
      ring.position.copy(s.at).setY(s.at.y + 0.3);
      ring.scale.setScalar(Math.max(0.01, SCAN.reach * (1 - s.t / SCAN.wait)));
    });
    this.ways.visible = spyEyes;
    this.vaults.forEach((v, i) => {
      const k = r.vaults[i];
      v.scale.set(1.24, 0.04 + 0.3 * k, 1.24);
      (v.material as THREE.MeshBasicMaterial).color.setRGB(...((k >= 1 ? [0.2, 1.6, 0.7] : game.busy[i] > 0 && S.now % 0.5 < 0.25 ? [2, 0.5, 0.2] : [1.5, 1.05, 0.35]) as [number, number, number]));
    });
    const open = r.vaults.filter((v) => v >= 1).length >= 2;
    for (const e of this.exits) e.visible = open;
  }

  /** Where the barrel of a guard's gun is, for the flash. */
  muzzle(f: Fighter) {
    lookDir({ yaw: f.look, pitch: f.pitch }, dir);
    return new THREE.Vector3(f.pos.x + Math.cos(f.look) * 0.3, f.pos.y + GUARD.eye - 0.55, f.pos.z - Math.sin(f.look) * 0.3).addScaledVector(dir, 0.9);
  }

  dispose() {
    for (const g of this.figures) g?.dispose();
    for (const b of this.beams) b.dispose();
    scene.remove(this.puffs, this.traps, this.eyes, this.things, ...this.rings, this.ways, ...this.vaults, ...this.exits);
  }
}

/** Thin frames round everything only a spy can use: gaps, holes, pipes, lockers and beams. */
function secretWays() {
  const p: number[] = [];
  const line = (a: number[], b: number[]) => p.push(...a, ...b);
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    for (const [y, yy] of [[y0, y0], [y1, y1]]) (line([x0, y, z0], [x1, yy, z0]), line([x1, y, z0], [x1, yy, z1]), line([x1, y, z1], [x0, yy, z1]), line([x0, y, z1], [x0, yy, z0]));
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) line([x, y0, z], [x, y1, z]);
  };
  for (const [x0, x1, y0, y1, z0, z1] of heist.gaps) box(x0, x1, y0, y1, z0, z1);
  for (const { at: [x, y, z], pipe: [px, pz], top } of heist.pipes) box(x + px * 0.46 - 0.09, x + px * 0.46 + 0.09, y, top, z + pz * 0.46 - 0.09, z + pz * 0.46 + 0.09);
  for (const { at: [x, y, z] } of heist.lockers) box(x - 0.52, x + 0.52, y, y + 2.12, z - 0.52, z + 0.52);
  for (const { from: [ax, y, az], to: [bx, , bz] } of heist.beams) for (const s of [-0.2, 0.2]) line([ax === bx ? ax + s : ax, y - 0.02, ax === bx ? az : az + s], [ax === bx ? bx + s : bx, y - 0.02, ax === bx ? bz : bz + s]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(0.25, 1.1, 0.95), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
}

export { plain };
