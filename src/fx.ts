/** Short-lived visual effects. Game code names the moment; this file decides what it looks like. */
import * as THREE from 'three';
import { me, rockets } from './state.ts';
import { PROJ } from './suits.ts';
import { boxes, rayWorld } from './world.ts';
import { FIRE, FLASH, HALO, Marks, type Particle, Particles, PUFF, RING, STREAK } from './particles.ts';
import { Words, type Word } from './words.ts';

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sphere = () => new THREE.Vector3().randomDirection();
/** A colour brighter than the screen can show, so it glows. */
const hot = (color: number | THREE.Color, power: number) => new THREE.Color(color).multiplyScalar(power);

interface Light {
  light: THREE.PointLight;
  age: number;
  life: number;
  power: number;
}

interface Chunk {
  p: THREE.Vector3;
  v: THREE.Vector3;
  axis: THREE.Vector3;
  angle: number;
  spin: number;
  size: THREE.Vector3;
  color: THREE.Color;
  age: number;
  life: number;
  floor: number;
  /** part of the player's own gun, so it may be close to the camera */
  near?: boolean;
}

interface Beam {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  age: number;
}

const CHUNKS = 170;
const BEAM_LIFE = 0.75;

export class Fx {
  /** How hard the camera shakes, 0 to 1. Fades by itself; view.ts reads it. */
  shake = 0;
  /** Where the first-person barrel ends on screen. Set by view.ts; undefined while the gun is hidden. */
  barrel: () => { p: THREE.Vector3; scale: number } | undefined = () => undefined;

  /** Where the first-person magazine sits, while it shows. Set by view.ts. */
  well: () => THREE.Vector3 | undefined = () => undefined;

  /** What trails smoke behind it. The replay has its own. */
  flying: { pos: THREE.Vector3; kind: number }[] = rockets;

  /** The barrel that a shot from `from` really comes out of, as drawn on whoever fired. Set by bodies.ts. */
  gun: (from: THREE.Vector3, single: boolean) => { p: THREE.Vector3; suit: string } | undefined = () => undefined;

  private solid = new Particles(true);
  private glowing = new Particles(false);
  private words: Words;
  private pick = 0;
  private marks = new Marks();
  private lights: Light[] = [];
  private chunks: Chunk[] = [];
  private chunkMesh: THREE.InstancedMesh;
  private beams: Beam[] = [];
  private low = false;
  private smoked = new WeakMap<object, THREE.Vector3>();
  private camera: THREE.Camera;

  constructor(scene: THREE.Object3D, camera: THREE.Camera) {
    this.camera = camera;
    scene.add(this.solid.mesh, this.glowing.mesh, this.marks.mesh);
    this.words = new Words(scene);
    // A fixed set of lights: adding one later would rebuild every material
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 18, 1.8);
      scene.add(light);
      this.lights.push({ light, age: 1, life: 1, power: 0 });
    }
    this.chunkMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.6 }),
      CHUNKS,
    );
    this.chunkMesh.setColorAt(0, WHITE);
    this.chunkMesh.count = 0;
    this.chunkMesh.castShadow = true;
    this.chunkMesh.frustumCulled = false;
    scene.add(this.chunkMesh);
    for (let i = 0; i < 4; i++) this.beams.push({ mesh: makeBeam(), age: 9 });
    scene.add(...this.beams.map((b) => b.mesh));
  }

  /** Called by scene.ts when the quality setting changes. */
  setQuality(low: boolean) {
    this.low = low;
    for (const l of this.lights) l.light.visible = !low;
    this.chunkMesh.castShadow = !low;
  }

  /** Clears marks left on the last map's walls. */
  newMap() {
    this.marks.clear();
    this.chunks.length = 0;
  }

  // ---- moments in the game

  /** A weapon firing: one end point per pellet. */
  shot(from: THREE.Vector3, ends: THREE.Vector3[], color: number, casing = 0) {
    const mine = from.distanceToSquared(this.camera.position) < 0.8 ? this.barrel() : undefined;
    const held = mine ? undefined : this.gun(from, ends.length === 1);
    const start = mine?.p ?? held?.p ?? from;
    const scale = mine?.scale ?? 1;
    const away = start.distanceTo(this.camera.position);
    const tint = new THREE.Color(color);

    // Muzzle: a star, a soft glow, and gas pushed forward
    const dir = new THREE.Vector3().subVectors(ends[0], start).normalize();
    const suited = held && held.suit !== 'marine';
    const big = (ends.length > 3 ? 1.5 : suited ? 1.35 : 1) * scale;
    const at = start.clone().addScaledVector(dir, 0.1 * scale);
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    this.blaze(held?.suit, start, dir, side, tint, big, ends.length === 1);
    if (!mine && away < 40) this.add({ shape: PUFF, p: at, v: dir.clone().multiplyScalar(2.5), color: new THREE.Color(0.55, 0.55, 0.68), life: 0.25, size: [0.06, 0.16], drag: 4 });
    if (away < 30) this.flash(at, tint, mine ? 9 : 16, 0.07);

    if (casing && away < 28) {
      // The empty case, out of the right side of the gun
      const p = start.clone().addScaledVector(dir, mine ? -0.23 : held?.suit === 'bastion' ? -1 : -0.35).addScaledVector(side, 0.05 * scale);
      this.toss(p, side.multiplyScalar(rand(1.6, 2.6)).setY(rand(1.6, 2.6)).multiplyScalar(mine ? 0.7 : 1), new THREE.Vector3(1, 0.36, 0.36).multiplyScalar(casing * (mine ? 0.32 : 1.3)), new THREE.Color(0xd9a441), !!mine);
    }

    const many = ends.length > 3;
    for (const end of ends) {
      this.tracer(start, end, tint, many ? 0.012 : 0.02);
      this.impact(from, end, tint, many ? 0.7 : 1);
    }
  }

  /** The flash at a barrel: every weapon burns in its own way. */
  private blaze(suit: string | undefined, start: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, tint: THREE.Color, big: number, single: boolean) {
    const star = (p: THREE.Vector3, size: number, life = 0.06) => this.add({ shape: FLASH, p, color: hot(tint, 1.5), life, size: [0.2 * size, 0.3 * size] });
    const tongue = (p: THREE.Vector3, d: THREE.Vector3, long: number, wide: number) => this.add({ shape: STREAK, p, v: d.clone().multiplyScalar(long * 17), color: hot(tint, 7), life: 0.055, size: [wide, wide * 0.3], length: long });
    const at = (ahead: number, across = 0) => start.clone().addScaledVector(dir, ahead * big).addScaledVector(side, across * big);
    if (suit === 'kestrel') {
      // A tight ring that opens as the pulse leaves the rails
      star(at(0.05), big * 0.7);
      this.add({ shape: HALO, p: at(0.18), color: hot(tint, 3), life: 0.1, size: [0.08 * big, 0.34 * big] });
      tongue(start.clone(), dir, 1.1 * big, 0.05 * big);
    } else if (suit === 'bastion') {
      // One big star and two flames out of the sides
      star(at(0.12), big * 1.35);
      for (const s of [1, -1]) tongue(at(-0.05, s * 0.05), side.clone().multiplyScalar(s).addScaledVector(dir, 0.7).normalize(), 0.55 * big, 0.09 * big);
      tongue(start.clone(), dir, 0.9 * big, 0.1 * big);
    } else if (suit === 'wraith' && !single) {
      // Both barrels at once, wide and flat
      for (const s of [1, -1]) {
        star(at(0.06, s * 0.12), big * 0.85);
        for (const a of [0.1, 0.45]) tongue(at(0, s * 0.1), dir.clone().addScaledVector(side, s * a).normalize(), 0.7 * big, 0.07 * big);
      }
      this.add({ shape: PUFF, p: at(0.2), v: dir.clone().multiplyScalar(4), color: new THREE.Color(0.55, 0.45, 0.72), life: 0.35, size: [0.1, 0.42], drag: 4 });
    } else if (suit === 'gyre') {
      // The edge leaves whole, as a row of short strokes from horn to horn
      for (let i = -4; i <= 4; i++) tongue(at(0.1 - Math.abs(i) * 0.03, i * 0.075), dir, (0.75 - Math.abs(i) * 0.1) * big, 0.05 * big);
      star(at(0.05), big * 0.55);
    } else if (single && big > 1) {
      // A slug or a dart: a long needle through two rings
      star(at(0.05), big);
      tongue(start.clone(), dir, 2.2 * big, 0.07 * big);
      for (const k of [0.2, 0.6]) this.add({ shape: HALO, p: at(k), color: hot(tint, 3), life: 0.13, size: [0.06 * big, (0.42 - k * 0.3) * big], wait: k * 0.03 });
    } else {
      star(at(0.1), big);
      tongue(start.clone(), dir, 0.8 * big, 0.07 * big);
    }
  }

  /** A launcher going off: flame at the mouth, and for a rocket a blast of smoke out of the back. */
  launch(p: THREE.Vector3, dir: THREE.Vector3, color: number, back: number) {
    if (p.distanceTo(this.camera.position) > 60) return;
    const tint = new THREE.Color(color);
    this.add({ shape: FLASH, p: p.clone(), color: hot(tint, 1.5), life: 0.09, size: [0.25, 0.5] });
    this.add({ shape: HALO, p: p.clone(), color: hot(tint, 2.5), life: 0.22, size: [0.15, 0.85] });
    this.flash(p, tint, 30, 0.12);
    if (!back) return;
    const rear = p.clone().addScaledVector(dir, -back);
    this.add({ shape: FIRE, p: rear.clone(), v: dir.clone().multiplyScalar(-5), color: hot(0xff8a30, 1.5), life: 0.22, size: [0.14, 0.4], drag: 4 });
    for (let i = 0; i < (this.low ? 3 : 7); i++) this.add({ shape: PUFF, p: rear.clone(), v: dir.clone().multiplyScalar(rand(-9, -4)).add(sphere().multiplyScalar(1.4)), color: new THREE.Color(0.6, 0.56, 0.7), life: rand(0.35, 0.65), size: [0.12, rand(0.3, 0.55)], drag: 4, wait: i * 0.012 });
  }

  /** `kind` is the projectile kind, or 'drone'. Blasts that push are the colour of their shell, not of fire. */
  explosion(p: THREE.Vector3, radius: number, kind: number | 'drone') {
    const r = radius;
    const lift = kind !== 'drone' && PROJ[kind]?.push ? PROJ[kind].color : undefined;
    const color = new THREE.Color(lift ?? (kind === 'drone' ? 0xff5a3c : kind === 1 ? 0xffa860 : 0xff8a30));
    const few = this.low ? 0.5 : 1;
    this.jolt(p, r * 5, Math.min(0.75, 0.13 * r));
    this.flash(p, new THREE.Color(lift ?? 0xffc080), 60 * r, 0.35);
    this.add({ shape: FLASH, p: p.clone(), color: hot(lift ?? 0xffc21f, 1.6), life: 0.14, size: [r * 0.55, r * 0.95] });
    this.add({ shape: HALO, p: p.clone(), color: hot(color, 1.6), life: 0.28, size: [r * 0.2, r * 1.05] });
    // Fire first, then smoke rising out of it, thin enough to see through
    for (let i = 0; i < 9 * few; i++) {
      const d = sphere();
      this.add({ shape: FIRE, p: p.clone().addScaledVector(d, r * 0.12), v: d.multiplyScalar(r * rand(1.2, 3)).setY(d.y * 0.8 + r * 0.35), color: hot(color, 1.5), life: rand(0.25, 0.45), size: [r * 0.12, r * rand(0.26, 0.42)], drag: 5 });
    }
    for (let i = 0; i < 6 * few; i++) {
      const d = sphere();
      this.add({ shape: PUFF, p: p.clone().addScaledVector(d, r * 0.2), v: d.multiplyScalar(r * 0.8).setY(rand(0.6, 1.8)), color: new THREE.Color(0.42, 0.34, 0.56), life: rand(0.45, 0.75), size: [r * 0.12, r * rand(0.2, 0.32)], drag: 2.2, wait: 0.12 });
    }
    this.sparks(p, UP, hot(color, 6), 22 * few, 0.4, r * 4.5);
    if (r > 2.6) this.say(p.clone().setY(p.y + r * 0.45 + 0.9), kind === 'drone' ? ['POP!', 'ZONK!'] : kind === 1 ? ['KRAK!', 'POP!'] : lift ? ['VWOOM!', 'WHUMP!'] : ['BOOM!', 'KABLAM!', 'WHAM!'], kind !== 'drone' && kind !== 1 ? 1.15 : 0.7);
    const floor = this.drop(p);
    if (floor < r * 0.6) {
      const g = p.clone().setY(p.y - floor + 0.06);
      this.add({ shape: RING, p: g, color: hot(color, 1.5), life: 0.4, size: [r * 0.2, r * 1.3] });
      this.marks.add(g.setY(p.y - floor), UP, r * 0.42, hot(color, 1.2));
    } else {
      const s = this.surface(p, 0.4);
      if (s) this.marks.add(s.p, s.n, r * 0.36, hot(color, 1.2));
    }
    if (kind === 'drone') this.scrap(p, 9, new THREE.Color(0x3a4250), 7, 0.26);
  }

  /** An empty magazine falls out of the gun of someone `height` tall. */
  magazine(feet: THREE.Vector3, yaw: number, height: number, color: number, own: boolean) {
    const gun = own ? this.well() : undefined;
    const ahead = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const p = gun ?? feet.clone().setY(feet.y + height * 0.62).addScaledVector(ahead, height * 0.24);
    if (p.distanceToSquared(this.camera.position) > 1600) return;
    const size = gun ? 0.05 : height * 0.075;
    this.toss(p, ahead.multiplyScalar(0.4).setY(gun ? -0.6 : 0), new THREE.Vector3(0.45, 1.4, 0.75).multiplyScalar(size), new THREE.Color(color), !!gun);
  }

  /** The light on a suit's back, where hits do more. Drawn anew every frame, so it lasts for just this one. */
  weakSpot(feet: THREE.Vector3, yaw: number, { half, height }: { half: number; height: number }, dt: number) {
    const p = feet.clone().setY(feet.y + height * 0.64);
    p.x += Math.sin(yaw) * (half + 0.3);
    p.z += Math.cos(yaw) * (half + 0.3);
    for (const [size, power] of [[0.36, 3], [0.17, 9]] as const) this.add({ shape: PUFF, light: true, p, color: hot(0xff3b1f, power), life: dt * 3, size: [size, size] });
  }

  /** One small solid thing thrown from a gun. */
  private toss(p: THREE.Vector3, v: THREE.Vector3, size: THREE.Vector3, color: THREE.Color, near: boolean) {
    if (this.chunks.length >= CHUNKS) this.chunks.shift();
    if (near) v.add(me.vel);
    this.chunks.push({ p, v, axis: sphere(), angle: rand(0, 6), spin: rand(-16, 16), size, color, age: 0, life: rand(1.3, 2), floor: p.y - this.drop(p), near });
  }

  death(feet: THREE.Vector3) {
    const mid = feet.clone().setY(feet.y + 1);
    const red = new THREE.Color(0xff3b3b);
    this.jolt(mid, 14, 0.25);
    this.flash(mid, red, 60, 0.3);
    this.add({ shape: FLASH, p: mid, color: hot(red, 1.6), life: 0.18, size: [0.8, 1.35] });
    this.add({ shape: HALO, p: mid, color: hot(red, 2.5), life: 0.4, size: [0.3, 2.3] });
    this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.06), color: hot(red, 2), life: 0.5, size: [0.3, 2.2] });
    this.sparks(mid, UP, hot(0xff7a50, 5), 22, 0.45, 8);
    this.say(feet.clone().setY(feet.y + 2.7), ['KRAK!', 'WHAM!', 'ZONK!'], 0.85);
    // Embers lift off where they stood
    for (let i = 0; i < 26; i++) {
      this.add({ shape: PUFF, p: new THREE.Vector3(feet.x + rand(-0.4, 0.4), feet.y + rand(0, 1.8), feet.z + rand(-0.4, 0.4)), v: new THREE.Vector3(rand(-0.7, 0.7), rand(0.6, 3), rand(-0.7, 0.7)), light: true, color: hot(i % 3 ? red : 0xffb070, 5), life: rand(0.6, 1.5), size: [0.09, 0.01], drag: 0.8, wait: rand(0, 0.12) });
    }
  }

  suitDrop(feet: THREE.Vector3, color: number) {
    const tint = new THREE.Color(color);
    const b = this.beams.reduce((a, c) => (c.age > a.age ? c : a));
    b.age = 0;
    b.mesh.position.set(feet.x, feet.y + 45, feet.z);
    b.mesh.material.uniforms.color.value.copy(tint);
    b.mesh.visible = true;
    this.jolt(feet, 26, 0.6);
    const own = this.close(feet);
    this.flash(feet.clone().setY(feet.y + 1.6), tint, own ? 14 : 170, own ? 0.25 : 0.6);
    // The pod streaks in, then the ground answers
    this.add({ shape: STREAK, p: feet.clone().setY(feet.y + 60), v: new THREE.Vector3(0, -600, 0), color: hot(tint, 9), life: 0.1, size: [0.5, 0.5], length: 30 });
    const g = feet.clone().setY(feet.y + 0.07);
    this.add({ shape: RING, p: g, color: hot(tint, 5), life: 0.45, size: [0.4, 5.5] });
    this.add({ shape: RING, p: g, color: hot(tint, 2.5), life: 0.8, size: [0.3, 3.4], wait: 0.08 });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rand(-0.1, 0.1);
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.add({ shape: PUFF, p: feet.clone().addScaledVector(d, 0.7).setY(feet.y + 0.25), v: d.clone().multiplyScalar(rand(7, 11)).setY(rand(0.2, 1)), color: new THREE.Color(0.55, 0.55, 0.7).lerp(tint, 0.3), life: rand(0.35, 0.6), size: [0.2, rand(0.35, 0.6)], drag: 4.5 });
    }
    for (let i = 0; i < 22; i++) {
      const a = rand(0, 6.28);
      this.add({ shape: STREAK, p: feet.clone().add(new THREE.Vector3(Math.cos(a) * 1.1, rand(0, 0.4), Math.sin(a) * 1.1)), v: new THREE.Vector3(0, rand(4, 13), 0), color: hot(tint, 4), life: rand(0.3, 0.75), size: [0.025, 0.008], length: 0.7, drag: 1.5, wait: rand(0, 0.18) });
    }
    this.sparks(g, UP, hot(tint, 6), 24, 0.7, 13);
    this.say(feet.clone().setY(feet.y + 3.6), ['THOOM!'], 1.1);
    const floor = this.drop(feet.clone().setY(feet.y + 0.3)) - 0.3;
    if (floor < 0.5) this.marks.add(g.setY(feet.y - floor), UP, 1.9, hot(tint, 1.6));
  }

  suitBreak(feet: THREE.Vector3, color: number) {
    const mid = feet.clone().setY(feet.y + 1.2);
    const tint = new THREE.Color(color);
    this.jolt(mid, 22, 0.7);
    this.flash(mid, tint, this.close(feet) ? 14 : 150, this.close(feet) ? 0.2 : 0.45);
    this.add({ shape: FLASH, p: mid, color: hot(tint, 1.7), life: 0.2, size: [1.2, 2.1] });
    this.add({ shape: HALO, p: mid, color: hot(tint, 4), life: 0.35, size: [0.5, 4] });
    this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.07), color: hot(tint, 3), life: 0.5, size: [0.5, 4.4] });
    for (let i = 0; i < 7; i++) {
      const d = sphere();
      this.add({ shape: FIRE, p: mid.clone().addScaledVector(d, 0.4), v: d.multiplyScalar(rand(3, 6)), color: hot(0xff8a30, 1.5), life: rand(0.25, 0.42), size: [0.3, rand(0.6, 0.95)], drag: 5 });
    }
    for (let i = 0; i < 5; i++) {
      const d = sphere();
      this.add({ shape: PUFF, p: mid.clone().addScaledVector(d, 0.6), v: d.multiplyScalar(2).setY(rand(1, 2.5)), color: new THREE.Color(0.42, 0.34, 0.56), life: rand(0.45, 0.8), size: [0.35, 0.75], drag: 2, wait: 0.08 });
    }
    this.sparks(mid, UP, hot(tint, 6), 30, 0.1, 15);
    this.sparks(mid, UP, hot(0xffc070, 6), 14, 0.3, 10);
    // The plates themselves fly off too, see plates.ts; these are the splinters
    this.scrap(mid, 8, tint, 9, 0.2);
    this.say(feet.clone().setY(feet.y + 3.2), ['KRUNCH!'], 1.2);
  }

  /** One piece of a suit closing: a snap of light and a few sparks. */
  lockOn(p: THREE.Vector3, color: number, big: boolean) {
    const away = p.distanceTo(this.camera.position);
    if (away < 1.4 || away > 45) return;
    p = p.clone();
    this.add({ shape: HALO, p, color: hot(color, 1.5), life: 0.14, size: [0.08, big ? 0.7 : 0.36] });
    this.sparks(p, UP, hot(color, 5), (big ? 9 : 4) * (this.low ? 0.5 : 1), 0.3, big ? 5 : 3.4);
  }

  /** An armour plate tearing off. */
  plateOff(p: THREE.Vector3, color: number) {
    const away = p.distanceTo(this.camera.position);
    if (away < 1.4 || away > 60) return;
    p = p.clone();
    this.add({ shape: FLASH, p, color: hot(0xffc21f, 1.5), life: 0.1, size: [0.2, 0.5] });
    this.sparks(p, UP, hot(color, 5), 5, 0.4, 7);
    this.sparks(p, UP, hot(0xffb060, 6), 7 * (this.low ? 0.5 : 1), 0.4, 6);
  }

  /** A heavy foot, or a suit landing: dust kicked out along the ground. `power` is about 0.2 for a step, up to 2. */
  stomp(feet: THREE.Vector3, power: number) {
    const away = feet.distanceTo(this.camera.position);
    if (away > 40 || power < 0.15) return;
    this.jolt(feet, 8 + power * 8, 0.1 * power);
    const n = Math.round(Math.min(12, 2 + power * 6) * (this.low ? 0.5 : 1));
    const start = rand(0, 6);
    for (let i = 0; i < n; i++) {
      const a = start + (i / n) * Math.PI * 2;
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.add({ shape: PUFF, p: feet.clone().addScaledVector(d, 0.25).setY(feet.y + 0.08), v: d.multiplyScalar(1.5 + power * 2.6).setY(0.5), color: new THREE.Color(0.55, 0.53, 0.62), life: 0.25 + 0.15 * Math.min(1, power), size: [0.06, 0.12 + 0.13 * Math.min(1.4, power)], drag: 4.5 });
    }
    if (power > 1) this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.06), color: new THREE.Color(0.7, 0.65, 0.6), life: 0.3, size: [0.3, 1.3 + power] });
  }

  airJump(feet: THREE.Vector3, color: number) {
    this.add({ shape: RING, p: feet.clone(), color: hot(color, 2.2), life: 0.32, size: [0.15, 1.2] });
    for (let i = 0; i < 6; i++) {
      this.add({ shape: PUFF, p: feet.clone(), v: new THREE.Vector3(rand(-2, 2), rand(-3, -1), rand(-2, 2)), color: new THREE.Color(0.6, 0.62, 0.75), life: 0.3, size: [0.08, 0.2], drag: 4 });
    }
  }

  // ---- building blocks

  /** Stars, fire and smoke are drawn solid; everything else is light. */
  private add(o: Particle) {
    const solid = o.shape === FLASH || o.shape === FIRE || o.shape === PUFF && !o.light;
    (solid ? this.solid : this.glowing).add(o);
  }

  /** Pops a word up above and beside a spot, clear of what you are aiming at. */
  private say(p: THREE.Vector3, words: Word[], size: number) {
    // Up close it moves to the side, away from the messages in the middle
    if (p.distanceTo(this.camera.position) < 9) p = p.clone().add(new THREE.Vector3(-2.6, -0.6, 0).applyQuaternion(this.camera.quaternion));
    this.words.show(words[this.pick++ % words.length], p, this.camera, size);
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3, tint: THREE.Color, width: number) {
    const len = a.distanceTo(b);
    if (len < 0.8) return;
    const speed = 420;
    const v = new THREE.Vector3().subVectors(b, a).divideScalar(len);
    // The bullet, and a faint line that shows where it came from
    this.add({ shape: STREAK, p: a.clone(), v: v.clone().multiplyScalar(speed), color: hot(tint, 6), life: Math.max(0.03, (len / speed) * 1.05), size: [width, width], length: 9 });
    this.add({ shape: STREAK, p: a.clone(), v: v.multiplyScalar(len / 0.004), color: hot(tint, 0.55), life: 0.09, size: [width * 0.7, 0], length: len });
  }

  /** Sparks and a mark where a shot lands. */
  private impact(from: THREE.Vector3, end: THREE.Vector3, tint: THREE.Color, size: number) {
    const s = this.surface(end, 0.03);
    const back = new THREE.Vector3().subVectors(from, end);
    const len = back.length();
    if (end.distanceToSquared(this.camera.position) > 6400) return;
    const n = s?.n ?? back.divideScalar(len || 1);
    // Nothing there: it ran out of range, or hit someone
    if (!s && len > 44) return;
    const p = end.clone().addScaledVector(n, 0.04);
    this.add({ shape: FLASH, p, color: hot(s ? 0xffc21f : tint, 1.5), life: 0.09, size: [0.14 * size, (s ? 0.26 : 0.42) * size] });
    this.sparks(p, n, hot(s ? 0xffb060 : tint, 6), (s ? 5 : 7) * (this.low ? 0.5 : 1) * size, 0.9, 6);
    if (!s) return;
    this.add({ shape: PUFF, p, v: n.clone().multiplyScalar(1.6), color: new THREE.Color(0.5, 0.5, 0.62), life: 0.32, size: [0.05, 0.17 * size], drag: 3 });
    this.marks.add(s.p, n, 0.13 * size, hot(tint, 1.6));
  }

  /** Bright bits thrown along `n`. `aim` near 0 sends them everywhere. */
  private sparks(p: THREE.Vector3, n: THREE.Vector3, color: THREE.Color, count: number, aim: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const v = sphere().addScaledVector(n, aim).normalize().multiplyScalar(speed * rand(0.35, 1.1));
      this.add({ shape: STREAK, p: p.clone(), v, color, life: rand(0.18, 0.5), size: [0.018, 0.005], length: rand(0.2, 0.55), gravity: 16, drag: 1.8 });
    }
  }

  private scrap(p: THREE.Vector3, count: number, color: THREE.Color, speed: number, size: number) {
    if (this.low) count *= 0.5;
    const floor = p.y - this.drop(p);
    for (let i = 0; i < count; i++) {
      if (this.chunks.length >= CHUNKS) this.chunks.shift();
      this.chunks.push({
        p: p.clone().addScaledVector(sphere(), 0.4),
        v: sphere().multiplyScalar(speed * rand(0.4, 1)).add(new THREE.Vector3(0, speed * 0.5, 0)),
        axis: sphere(),
        angle: rand(0, 6),
        spin: rand(-14, 14),
        size: new THREE.Vector3(rand(0.4, 1), rand(0.12, 0.4), rand(0.3, 0.8)).multiplyScalar(size),
        color: color.clone().multiplyScalar(i % 3 ? 0.9 : 0.25),
        age: 0,
        life: rand(1.4, 2.4),
        floor,
      });
    }
  }

  private flash(p: THREE.Vector3, color: THREE.Color, power: number, life: number) {
    if (this.low) return;
    const l = this.lights.reduce((a, b) => (b.power * (1 - b.age / b.life) < a.power * (1 - a.age / a.life) ? b : a));
    l.light.position.copy(p);
    l.light.color.copy(color);
    Object.assign(l, { age: 0, power, life });
  }

  /** Shakes the camera, less the further away it is. */
  private jolt(p: THREE.Vector3, reach: number, amount: number) {
    const near = 1 - p.distanceTo(this.camera.position) / reach;
    if (near > 0) this.shake = Math.min(1, this.shake + amount * near * near);
  }

  /** Whether it happens to this player, or as good as: a bright light there would hide the fight. */
  private close(feet: THREE.Vector3) {
    return feet.distanceToSquared(this.camera.position) < 12;
  }

  /** How far below a point the ground is. */
  private drop(p: THREE.Vector3) {
    return rayWorld(p, DOWN);
  }

  /** The wall or floor a point is touching, if any. */
  private surface(p: THREE.Vector3, slack: number): { p: THREE.Vector3; n: THREE.Vector3 } | undefined {
    if (Math.abs(p.y) < slack) return { p: p.clone().setY(0), n: UP };
    for (const b of boxes) {
      if (p.x < b.min.x - slack || p.x > b.max.x + slack || p.y < b.min.y - slack || p.y > b.max.y + slack || p.z < b.min.z - slack || p.z > b.max.z + slack) continue;
      for (const k of ['x', 'y', 'z'] as const) {
        for (const s of [1, -1]) {
          const face = s > 0 ? b.max[k] : b.min[k];
          if (Math.abs(p[k] - face) > slack) continue;
          const n = new THREE.Vector3();
          n[k] = s;
          const q = p.clone();
          q[k] = face;
          return { p: q, n };
        }
      }
    }
  }

  update(dt: number) {
    this.shake = Math.max(0, this.shake - dt * (0.6 + this.shake * 1.6));
    this.trails();
    for (const l of this.lights) {
      l.age += dt;
      const k = Math.max(0, 1 - l.age / l.life);
      l.light.intensity = l.power * k * k;
    }
    for (const b of this.beams) {
      b.age += dt;
      b.mesh.visible = b.age < BEAM_LIFE;
      b.mesh.material.uniforms.k.value = b.age / BEAM_LIFE;
    }
    this.tumble(dt);
    this.solid.update(dt);
    this.glowing.update(dt);
    this.words.update(dt, this.camera);
    this.marks.update(dt);
  }

  /** Smoke and glow behind everything in flight. */
  private trails() {
    for (const r of this.flying) {
      let last = this.smoked.get(r);
      if (!last) this.smoked.set(r, (last = r.pos.clone()));
      // Lobbed ones have no engine to glow
      const lobbed = r.kind >= 2;
      const tint = PROJ[r.kind]?.push ? PROJ[r.kind].color : 0xffa030;
      const gap = lobbed ? 0.35 : 0.55;
      const size = r.kind === 0 ? 1 : 0.6;
      const back = new THREE.Vector3().subVectors(r.pos, last);
      const len = back.length();
      for (let d = gap; d <= len; d += gap) {
        const p = last.clone().addScaledVector(back, d / len);
        this.add({ shape: PUFF, p, v: sphere().multiplyScalar(0.4), color: new THREE.Color(0.6, 0.56, 0.72), life: rand(0.3, 0.5), size: [0.1 * size, 0.24 * size] });
        if (!lobbed) this.add({ shape: PUFF, p, light: true, color: hot(0xff8a3c, 5), life: 0.12, size: [0.2 * size, 0.04] });
      }
      if (len >= gap) last.copy(r.pos);
      this.add({ shape: FLASH, p: r.pos.clone(), color: hot(tint, 1.5), life: 0.035, size: [0.32 * size, 0.32 * size] });
    }
  }

  private tumble(dt: number) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    this.chunks = this.chunks.filter((c) => (c.age += dt) < c.life);
    this.chunks.forEach((c, i) => {
      c.v.y -= 22 * dt;
      c.p.addScaledVector(c.v, dt);
      c.angle += c.spin * dt;
      const rest = c.floor + c.size.y / 2;
      if (c.p.y < rest) {
        c.p.y = rest;
        c.v.multiplyScalar(0.55).setY(Math.abs(c.v.y) * 0.6);
        c.spin *= 0.6;
      }
      // Bits that fly into the camera would block the view
      const clear = c.near || c.p.distanceToSquared(this.camera.position) > 2.5 ? 1 : 0;
      s.copy(c.size).multiplyScalar(Math.min(1, (c.life - c.age) * 4) * clear);
      this.chunkMesh.setMatrixAt(i, m.compose(c.p, q.setFromAxisAngle(c.axis, c.angle), s));
      this.chunkMesh.setColorAt(i, c.color);
    });
    this.chunkMesh.count = this.chunks.length;
    if (this.chunks.length) this.chunkMesh.instanceMatrix.needsUpdate = this.chunkMesh.instanceColor!.needsUpdate = true;
  }
}

/** The light a suit drops through. */
function makeBeam() {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 90, 24, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { k: { value: 1 }, color: { value: new THREE.Color() } },
      vertexShader: `uniform float k; varying vec3 n, e; varying float h;
        void main(){
          h = uv.y;
          float w = mix(1.7, .15, smoothstep(.1, 1., k));
          vec4 v = modelViewMatrix * vec4(position.x * w, position.y, position.z * w, 1.);
          n = normalMatrix * normal; e = -v.xyz;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `uniform float k; uniform vec3 color; varying vec3 n, e; varying float h;
        void main(){
          float edge = abs(dot(normalize(n), normalize(e)));
          float a = pow(edge, 3.) * .9 + pow(edge, 14.) * 1.6;
          a *= (1. - k) * (1. - k) * pow(1. - h, .6) * smoothstep(2., 11., length(e));
          a = floor(a * 5. + .5) / 5.;
          gl_FragColor = vec4(color * a * 2.2, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  m.visible = false;
  m.renderOrder = 9;
  m.frustumCulled = false;
  return m;
}
