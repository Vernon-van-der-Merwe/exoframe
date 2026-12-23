/** What fighters, torches, gadgets and tools look like, and how plain a spy is on this screen. */
import * as THREE from 'three';
import { scene } from '../scene.ts';
import { S } from '../state.ts';
import { rayWorld } from '../world.ts';
import { Figure } from './figures.ts';
import type { Game } from './game.ts';
import { heist } from './map.ts';
import { GUARD, SCAN, TORCH } from './numbers.ts';
import { ZIP_LINE } from './poses.ts';
import { lookDir, plain, torchOf, type Fighter } from './rules.ts';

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
  private lines = zipLines();
  private exits = heist.exits.map(({ at: [x, y, z] }) => {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3, 40, 1, true).translate(0, 1.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.55, 0.3), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }));
    g.position.set(x, y, z);
    return g;
  });

  constructor() {
    for (const m of [this.puffs, this.traps, this.eyes, this.things]) (m.count = 0), (m.frustumCulled = false);
    scene.add(this.lines, this.puffs, this.traps, this.eyes, this.things, ...this.rings, this.ways, ...this.vaults, ...this.exits);
    this.vaults.forEach((v, i) => v.position.set(heist.vaults[i].at[0], heist.vaults[i].at[1] + 1.5, heist.vaults[i].at[2]));
  }

  figure(seat: number) {
    return this.figures[seat];
  }

  /**
   * `eyes` is the seat this screen looks through, `at` where its camera is, `first` whether that is from inside the figure.
   */
  /** `fade` is how much the player's own spy is in the way of the camera, 0 to 1. */
  update(game: Game, eyes: number, camera: THREE.Vector3, first: boolean, dt: number, fade = 0) {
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
      } else if (i === eyes) k *= Math.min(Math.max(0, Math.min(1, (away - 0.95) / 0.45)), 1 - Math.max(0, fade - 0.15));
      at.copy(f.pos).setY(f.pos.y + 1);
      const light = game.light.near(at);
      g.held = guard && game.fighters.some((s) => s.how === 'hold' && s.on === i);
      g.show(f, guard ? light : Math.max(light, f.shown * 0.9), k, least, down, dt);
      if (guard) {
        const on = f.torch && !down && r.phase !== 'end';
        this.beams[beam++]?.show(f, on, i === eyes && first);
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
    scene.remove(this.lines, this.puffs, this.traps, this.eyes, this.things, ...this.rings, this.ways, ...this.vaults, ...this.exits);
  }
}

/** Ropes from the roof to the grounds, a little above whoever rides them. */
function zipLines() {
  const group = new THREE.Group();
  for (const { from, to } of heist.zips) {
    const [a, b] = [new THREE.Vector3(from[0], from[1] + ZIP_LINE, from[2]), new THREE.Vector3(to[0], to[1] + ZIP_LINE, to[2])];
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, a.distanceTo(b), 6), new THREE.MeshLambertMaterial({ color: 0x9a8a68, emissive: 0x2a261c }));
    rope.position.copy(a).add(b).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    group.add(rope);
  }
  return group;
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
  for (const { from: [x, y, z] } of heist.zips) box(x - 0.12, x + 0.12, y + 0.2, y + 2.4, z - 0.12, z + 0.12);
  for (const { from: [ax, y, az], to: [bx, , bz] } of heist.beams) for (const s of [-0.2, 0.2]) line([ax === bx ? ax + s : ax, y - 0.02, ax === bx ? az : az + s], [ax === bx ? bx + s : bx, y - 0.02, ax === bx ? bz : bz + s]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(0.25, 1.1, 0.95), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
}

export { plain };
