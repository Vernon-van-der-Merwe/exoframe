/** Short-lived visual effects. Game code names the moment; this file decides what it looks like. */
import * as THREE from 'three';
import { me, remotes, rockets } from './state.ts';
import { HITBOX, PIERCER, PROJ, SLAM, SLUG, SUITS, type SuitId } from './suits.ts';
import type { Move } from './moves.ts';
import { FIELD, fields } from './rules.ts';
import { beside } from './round.ts';
import { boxes, rayWorld } from './world.ts';
import { ARROW, BOLT, Domes, FIRE, FLASH, Grounds, HALO, LAMP, LINE, Marks, type Particle, Particles, PUFF, RING, SPIKE, STREAK } from './particles.ts';
import type { Rig } from './rig.ts';
import { Words, type Word } from './words.ts';

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);
/** Where the light on a suit's back sits, above and behind the chest joint, in a person's measure. */
const LAMPS: Partial<Record<SuitId, [number, number]>> = { kestrel: [0.25, 0.33], bastion: [0.28, 0.41], wraith: [0.22, 0.3], gyre: [0.31, 0.39] };
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sphere = () => new THREE.Vector3().randomDirection();
/** A colour brighter than the screen can show, so it glows. */
const hot = (color: number | THREE.Color, power: number) => new THREE.Color(color).multiplyScalar(power);

/** Smoke, dust thrown up from the floor, and what a blast leaves of it. */
const SMOKE = new THREE.Color(0.44, 0.37, 0.6);
const DUST = new THREE.Color(0.6, 0.57, 0.74);
const RUBBLE = new THREE.Color(0x3b3a56);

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
  /** an empty case rather than a splinter */
  round?: boolean;
}

/** What the effects need to know about a fighter, each frame. */
export interface Seen {
  suit: SuitId;
  pos: THREE.Vector3;
  move: Move;
  grounded: boolean;
  dead: boolean;
  /** Fortify, Overdrive and Cloak */
  fort: boolean;
  over: boolean;
  cloaked: boolean;
}

/** How a fighter was a moment ago, to tell what has just begun. */
interface Trail {
  /** when they were last followed */
  at: number;
  suit: SuitId;
  dead: boolean;
  was: THREE.Vector3;
  vel: THREE.Vector3;
  move: Move;
  fort: boolean;
  over: boolean;
  cloaked: boolean;
  /** seconds until the next bit of a lasting effect */
  next: number;
  /** where the last piece of a flight line ended */
  line: THREE.Vector3;
  drawn: number;
}

interface Beam {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  age: number;
}

/** Heavy ground starts to close this long before it ends, so none of it is shown once it is over. */
export const CLOSES = 0.25;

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
  private caseMesh: THREE.InstancedMesh;
  private domes = new Domes();
  private grounds = new Grounds();
  private trails = new Map<string, Trail>();
  private seen: Seen = { suit: 'marine', pos: new THREE.Vector3(), move: 'none', grounded: true, dead: false, fort: false, over: false, cloaked: false };
  private falling = 0;
  private clock = 0;
  private beams: Beam[] = [];
  private low = false;
  private smoked = new WeakMap<object, { last: THREE.Vector3; was: THREE.Vector3 }>();
  private camera: THREE.Camera;

  constructor(scene: THREE.Object3D, camera: THREE.Camera) {
    this.camera = camera;
    scene.add(this.solid.mesh, this.glowing.mesh, this.marks.mesh, this.domes.mesh, this.grounds.mesh);
    this.words = new Words(scene);
    // A fixed set of lights: adding one later would rebuild every material
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 18, 1.8);
      scene.add(light);
      this.lights.push({ light, age: 1, life: 1, power: 0 });
    }
    const bits = (g: THREE.BufferGeometry, metalness: number) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness, flatShading: true }), CHUNKS);
      m.setColorAt(0, WHITE);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    this.chunkMesh = bits(splinter(), 0.2);
    this.caseMesh = bits(emptyCase(), 0.6);
    for (let i = 0; i < 4; i++) this.beams.push({ mesh: makeBeam(), age: 9 });
    scene.add(...this.beams.map((b) => b.mesh));
  }

  /** Called by scene.ts when the quality setting changes. */
  setQuality(low: boolean) {
    this.low = low;
    for (const l of this.lights) l.light.visible = !low;
    this.chunkMesh.castShadow = this.caseMesh.castShadow = !low;
  }

  /** Clears marks left on the last map's walls. */
  newMap() {
    this.marks.clear();
    this.chunks.length = 0;
    this.domes.clear();
    this.grounds.clear();
    this.trails.clear();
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
      this.toss(p, side.multiplyScalar(rand(1.6, 2.6)).setY(rand(1.6, 2.6)).multiplyScalar(mine ? 0.7 : 1), new THREE.Vector3(1, 0.36, 0.36).multiplyScalar(casing * (mine ? 0.32 : 1.3)), new THREE.Color(0xd9a441), !!mine, true);
    }

    const many = ends.length > 3;
    const heavy = !many && (color === SLUG.color || color === PIERCER.color);
    for (const end of ends) {
      if (heavy) this.lance(start, end, new THREE.Color(color === SLUG.color ? SUITS.wraith.weapon.color : color));
      this.tracer(start, end, tint, many ? 0.014 : held?.suit === 'bastion' ? 0.034 : 0.022);
      this.impact(from, end, tint, many ? 0.7 : heavy ? 2 : held?.suit === 'bastion' ? 1.4 : 1);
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
      this.add({ shape: HALO, light: true, p: at(0.18), color: hot(tint, 3), life: 0.1, size: [0.08 * big, 0.34 * big] });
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
      for (const k of [0.2, 0.6]) this.add({ shape: HALO, light: true, p: at(k), color: hot(tint, 3), life: 0.13, size: [0.06 * big, (0.42 - k * 0.3) * big], wait: k * 0.03 });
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

  /** `kind` is the projectile kind, or 'drone'. The shock wave stops exactly where the blast does. */
  explosion(p: THREE.Vector3, radius: number, kind: number | 'drone') {
    const floor = this.drop(p);
    // Drones never go down at ankle height: that is a Bastion landing
    if (kind === 'drone' && floor < 0.3) return this.slam(p.clone().setY(p.y - floor));
    if (kind !== 'drone' && PROJ[kind]?.push) return this.lift(p, radius, floor, PROJ[kind].color);
    const r = radius;
    const color = new THREE.Color(kind === 'drone' ? 0xff4a34 : kind === 1 ? 0xff9440 : 0xff7a1e);
    const few = this.low ? 0.5 : 1;
    this.jolt(p, r * 5, Math.min(0.75, 0.13 * r));
    this.flash(p.clone().setY(p.y + r * 0.3), new THREE.Color(0xffb070), 18 * r, 0.3);
    this.add({ shape: FLASH, p, color: hot(0xff9a10, 1.4), life: 0.12, size: [r * 0.42, r * 0.7] });
    this.add({ shape: HALO, p, color: hot(0xff8c1a, 1), life: 0.26, size: [r * 0.5, r] });
    // Pointed strokes shoot out ahead of the fire
    for (let i = 0; i < 11 * few; i++) {
      const d = sphere();
      if (floor < r * 0.6) d.y = Math.abs(d.y);
      this.add({ shape: SPIKE, p: p.clone().addScaledVector(d, r * 0.12), v: d.multiplyScalar(r * rand(4, 6)), color: hot(i % 3 ? color : 0xffb400, 1.1), life: rand(0.2, 0.34), size: [r * 0.05, r * 0.02], length: r * rand(0.3, 0.5), drag: 6 });
    }
    // Lumps of fire that turn to smoke as they go, then a little smoke rising
    for (let i = 0; i < 9 * few; i++) {
      const d = sphere();
      this.add({ shape: FIRE, p: p.clone().addScaledVector(d, r * 0.1), v: d.multiplyScalar(r * rand(1, 2.7)).setY(Math.abs(d.y) * 0.9 + r * 0.4), color: hot(color, 1.15), life: rand(0.32, 0.6), size: [r * 0.12, r * rand(0.2, 0.36)], drag: 5 });
    }
    for (let i = 0; i < 4 * few; i++) {
      const d = sphere();
      this.add({ shape: PUFF, p: p.clone().addScaledVector(d, r * 0.25), v: d.multiplyScalar(r * 0.5).setY(rand(1.4, 3)), color: SMOKE, warm: 1, life: rand(0.5, 0.75), size: [r * 0.1, r * rand(0.16, 0.26)], drag: 1.6, wait: 0.12 });
    }
    this.sparks(p, UP, hot(color, 6), 18 * few, 0.4, r * 4.5);
    if (r > 2.6) this.say(p.clone().setY(p.y + r * 0.45 + 0.9), kind === 1 ? ['KRAK!', 'POP!'] : ['BOOM!', 'KABLAM!', 'WHAM!'], kind === 1 ? 0.7 : 1.15);
    if (floor < r * 0.6) {
      const g = p.clone().setY(p.y - floor + 0.06);
      this.add({ shape: RING, p: g, color: hot(color, 1), life: 0.36, size: [r * 0.4, r] });
      this.marks.add(g.setY(p.y - floor), UP, r * 0.46, hot(color, 1.2));
      if (r > 4) this.scrap(p, 7, RUBBLE, r * 1.7, 0.4);
    } else {
      const s = this.surface(p, 0.4);
      if (s) this.marks.add(s.p, s.n, r * 0.36, hot(color, 1.2));
    }
    if (kind === 'drone') this.scrap(p, 9, new THREE.Color(0x4a5468), 7, 0.42);
  }

  /** A lift charge: no fire. The ground heaves and everything in reach is swept up, arrows first. */
  private lift(p: THREE.Vector3, r: number, floor: number, color: number) {
    const few = this.low ? 0.5 : 1;
    const lime = hot(0x9be01a, 1);
    this.jolt(p, r * 5, 0.6);
    this.flash(p.clone().setY(p.y + r * 0.3), new THREE.Color(color), 16 * r, 0.35);
    this.add({ shape: FLASH, p, color: hot(color, 1.5), life: 0.12, size: [r * 0.3, r * 0.5] });
    this.add({ shape: HALO, p, color: lime, life: 0.3, size: [r * 0.3, r] });
    const low = p.y - Math.min(floor, r * 0.5);
    // Hoops rise off the ground one after another
    for (let i = 0; i < 4; i++) this.add({ shape: RING, p: new THREE.Vector3(p.x, low + 0.08, p.z), v: new THREE.Vector3(0, i * 5, 0), color: lime, life: 0.42 + i * 0.05, size: [r * 0.3, r * (1 - i * 0.2)], drag: 2, wait: i * 0.04 });
    for (let i = 0; i < 18 * few; i++) {
      const a = i * 2.4;
      const d = r * Math.sqrt((i + 0.5) / 18) * 0.92;
      this.add({ shape: ARROW, p: new THREE.Vector3(p.x + Math.cos(a) * d, low + rand(0.1, 0.8), p.z + Math.sin(a) * d), v: new THREE.Vector3(0, rand(9, 16), 0), color: lime, life: rand(0.35, 0.6), size: [0.2, rand(0.3, 0.5)], drag: 2.6, wait: rand(0, 0.1) });
    }
    for (let i = 0; i < 9 * few; i++) {
      const a = rand(0, 6.28);
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.add({ shape: PUFF, p: new THREE.Vector3(p.x, low + 0.2, p.z).addScaledVector(d, r * rand(0.2, 0.6)), v: d.multiplyScalar(r * 0.7).setY(rand(3, 7)), color: DUST, life: rand(0.4, 0.65), size: [0.15, rand(0.4, 0.8)], drag: 3 });
    }
    this.sparks(p, UP, hot(color, 5), 16 * few, 1.5, r * 3.5);
    if (floor < r * 0.6) {
      this.marks.add(new THREE.Vector3(p.x, p.y - floor, p.z), UP, r * 0.4, hot(color, 1.2));
      this.scrap(p, 6, RUBBLE, r * 1.9, 0.36);
    }
    this.say(p.clone().setY(p.y + r * 0.45 + 0.9), ['VWOOM!', 'WHUMP!'], 1.15);
  }

  /** A Bastion lands hard: the shock runs along the floor and breaks it. `radius` is how far it hurts. */
  slam(p: THREE.Vector3, radius: number = SLAM.radius[0]) {
    const orange = SUITS.bastion.color;
    const g = p.clone().setY(p.y + 0.06);
    const few = this.low ? 0.5 : 1;
    this.jolt(p, 26, 0.5);
    this.flash(p.clone().setY(p.y + 1.6), new THREE.Color(orange), 70, 0.25);
    this.add({ shape: RING, p: g, color: hot(orange, 1), life: 0.36, size: [radius * 0.3, radius] });
    this.add({ shape: RING, p: g, color: hot(DUST, 1.3), life: 0.3, size: [radius * 0.15, radius * 0.7], wait: 0.07 });
    for (let i = 0; i < 16 * few; i++) {
      const a = (i / (16 * few)) * Math.PI * 2 + rand(-0.12, 0.12);
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.add({ shape: PUFF, p: g.clone().addScaledVector(d, 0.8).setY(p.y + 0.35), v: d.clone().multiplyScalar(radius * rand(2.2, 4.2)).setY(rand(0.6, 2.4)), color: DUST, life: rand(0.3, 0.62), size: [0.2, rand(0.22, 0.8)], drag: 4.5 });
      if (i % 2) this.add({ shape: SPIKE, p: g.clone().addScaledVector(d, 0.9).setY(p.y + 0.25), v: d.multiplyScalar(radius * 5).setY(radius * 0.8), color: hot(i % 4 > 1 ? 0xffc832 : orange, 1.5), life: 0.28, size: [0.14, 0.05], length: radius * 0.4, drag: 6 });
    }
    this.scrap(p, 14, RUBBLE, 8, 0.5);
    this.marks.add(p.clone(), UP, radius * 0.55, hot(orange, 1.2));
    this.say(p.clone().setY(p.y + 4), ['WHUMP!', 'KRUNCH!'], 1.1);
  }

  /** Someone leaves a launch pad: hoops and arrows go up the way they fly. */
  padLaunch(at: THREE.Vector3, v: THREE.Vector3, color: THREE.Color) {
    const way = v.clone().normalize();
    const lit = color.clone().multiplyScalar(1.3);
    this.flash(at.clone().setY(at.y + 1), color, 40, 0.25);
    this.add({ shape: RING, p: at.clone().setY(at.y + 0.1), color: lit, life: 0.34, size: [0.8, 3] });
    for (let i = 0; i < 3; i++) this.add({ shape: RING, p: at.clone().setY(at.y + 0.2), v: way.clone().multiplyScalar(8 + i * 7), color: lit, life: 0.4, size: [1.3, 0.7 - i * 0.12], drag: 1.6, wait: i * 0.05 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = new THREE.Vector3(at.x + Math.cos(a) * 1.3, at.y + 0.2, at.z + Math.sin(a) * 1.3);
      this.add({ shape: ARROW, p, v: way.clone().multiplyScalar(rand(9, 15)), color: lit, life: rand(0.3, 0.45), size: [0.24, 0.16], drag: 1.5 });
      this.add({ shape: PUFF, p, v: new THREE.Vector3(Math.cos(a) * 5, 0.6, Math.sin(a) * 5), color: DUST, life: 0.4, size: [0.12, 0.36], drag: 4 });
    }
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

  /** The light on a suit's back, where it is weak. Call it each frame, after the suit has been posed. */
  weakSpot(avatar: THREE.Object3D, suit: SuitId, dt: number) {
    const { bones, style } = avatar.userData.rig as Rig;
    const [y, z] = LAMPS[suit]!;
    bones.chest.updateWorldMatrix(true, false);
    const p = bones.chest.localToWorld(new THREE.Vector3(0, y * style.reach, z * style.reach));
    // Pure red, and no brighter than the page can show as red: more of it turns yellow, then white
    this.add({ shape: LAMP, light: true, p, color: hot(0xff0a06, 1.15), life: Math.max(dt * 1.5, 0.001), size: [0.33, 0.33] });
  }

  /** One small solid thing thrown from a gun. */
  private toss(p: THREE.Vector3, v: THREE.Vector3, size: THREE.Vector3, color: THREE.Color, near: boolean, round = false) {
    if (this.chunks.length >= CHUNKS) this.chunks.shift();
    if (near) v.add(me.vel);
    this.chunks.push({ p, v, axis: sphere(), angle: rand(0, 6), spin: rand(-16, 16), size, color, age: 0, life: rand(1.3, 2), floor: p.y - this.drop(p), near, round });
  }

  death(feet: THREE.Vector3) {
    const mid = feet.clone().setY(feet.y + 1);
    const red = new THREE.Color(0xff3b3b);
    this.jolt(mid, 14, 0.25);
    this.flash(mid, red, 26, 0.3);
    this.add({ shape: FLASH, p: mid, color: hot(red, 1.6), life: 0.16, size: [0.8, 1.3] });
    this.add({ shape: HALO, p: mid, color: hot(red, 1), life: 0.32, size: [0.8, 2.1] });
    this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.06), color: hot(red, 1), life: 0.42, size: [0.5, 2] });
    for (let i = 0; i < 9; i++) this.add({ shape: SPIKE, p: mid, v: sphere().multiplyScalar(rand(8, 13)), color: hot(i % 3 ? red : 0xffd0a0, 1.4), life: rand(0.2, 0.32), size: [0.09, 0.03], length: rand(0.6, 1.1), drag: 6 });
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
    this.flash(feet.clone().setY(feet.y + 1.6), tint, own ? 14 : 80, own ? 0.25 : 0.5);
    // The pod streaks in, then the ground answers
    this.add({ shape: STREAK, p: feet.clone().setY(feet.y + 60), v: new THREE.Vector3(0, -600, 0), color: hot(tint, 9), life: 0.1, size: [0.5, 0.5], length: 30 });
    const g = feet.clone().setY(feet.y + 0.07);
    this.add({ shape: RING, p: g, color: hot(tint, 1), life: 0.42, size: [0.4, 4.6] });
    this.add({ shape: RING, p: g, color: hot(tint, 1), life: 0.6, size: [0.3, 2.8], wait: 0.08 });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rand(-0.1, 0.1);
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.add({ shape: PUFF, p: feet.clone().addScaledVector(d, 0.7).setY(feet.y + 0.35), v: d.clone().multiplyScalar(rand(5, 12)).setY(rand(0.2, 1.8)), color: DUST.clone().lerp(tint, 0.25), life: rand(0.3, 0.6), size: [0.2, rand(0.2, 0.75)], drag: 4.5 });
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
    this.flash(mid, tint, this.close(feet) ? 14 : 70, this.close(feet) ? 0.2 : 0.45);
    this.add({ shape: FLASH, p: mid, color: hot(tint, 1.6), life: 0.18, size: [1.2, 2] });
    this.add({ shape: HALO, p: mid, color: hot(tint, 1), life: 0.32, size: [1.2, 3.4] });
    this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.07), color: hot(tint, 1), life: 0.42, size: [0.8, 3.6] });
    for (let i = 0; i < 12; i++) this.add({ shape: SPIKE, p: mid, v: sphere().multiplyScalar(rand(14, 22)), color: hot(i % 3 ? tint : 0xffe08a, 1.5), life: rand(0.22, 0.36), size: [0.15, 0.05], length: rand(1, 1.8), drag: 6 });
    for (let i = 0; i < 7; i++) {
      const d = sphere();
      this.add({ shape: FIRE, p: mid.clone().addScaledVector(d, 0.4), v: d.multiplyScalar(rand(3, 6)), color: hot(0xff7a1e, 1.4), life: rand(0.32, 0.55), size: [0.3, rand(0.5, 0.85)], drag: 5 });
    }
    for (let i = 0; i < 3; i++) {
      const d = sphere();
      this.add({ shape: PUFF, p: mid.clone().addScaledVector(d, 0.6), v: d.multiplyScalar(2).setY(rand(1, 2.5)), color: SMOKE, warm: 1, life: rand(0.5, 0.8), size: [0.3, 0.6], drag: 2, wait: 0.08 });
    }
    this.sparks(mid, UP, hot(tint, 6), 30, 0.1, 15);
    this.sparks(mid, UP, hot(0xffc070, 6), 14, 0.3, 10);
    // The plates themselves fly off too, see plates.ts; these are the splinters
    this.scrap(mid, 10, tint, 9, 0.34);
    this.say(feet.clone().setY(feet.y + 3.2), ['KRUNCH!'], 1.2);
  }

  /** One piece of a suit closing: a snap of light and a few sparks. */
  lockOn(p: THREE.Vector3, color: number, big: boolean) {
    const away = p.distanceTo(this.camera.position);
    if (away < 1.4 || away > 45) return;
    p = p.clone();
    this.add({ shape: HALO, p, light: true, color: hot(color, 2.5), life: 0.14, size: [0.08, big ? 0.7 : 0.36] });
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
      const a = start + (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.add({ shape: PUFF, p: feet.clone().addScaledVector(d, 0.25).setY(feet.y + 0.08), v: d.multiplyScalar((1.5 + power * 2.6) * rand(0.65, 1.2)).setY(rand(0.3, 0.8)), color: DUST, life: 0.25 + 0.15 * Math.min(1, power), size: [0.06, (0.12 + 0.13 * Math.min(1.4, power)) * rand(0.6, 1.4)], drag: 4.5 });
    }
    if (power > 1) this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.06), color: hot(DUST, 1.2), life: 0.3, size: [0.3, 1.3 + power] });
  }

  airJump(feet: THREE.Vector3, color: number) {
    this.add({ shape: RING, p: feet.clone(), color: hot(color, 1.5), life: 0.3, size: [0.25, 1.1] });
    for (let i = 0; i < 6; i++) {
      this.add({ shape: PUFF, p: feet.clone(), v: new THREE.Vector3(rand(-2, 2), rand(-3, -1), rand(-2, 2)), color: new THREE.Color(0.6, 0.62, 0.75), life: 0.3, size: [0.08, 0.2], drag: 4 });
    }
  }

  // ---- building blocks

  /** Smoke, fire, stars, strokes and shock waves are ink and paint; everything else is light. */
  private add(o: Particle) {
    const { shape } = o;
    const solid = shape === FLASH || shape === FIRE || shape === ARROW || shape === SPIKE || (!o.light && (shape === PUFF || shape === HALO || shape === RING));
    (solid ? this.solid : this.glowing).add(o);
  }

  /** Pops a word up above a spot. words.ts keeps it clear of the crosshair. */
  private say(p: THREE.Vector3, words: Word[], size: number) {
    this.words.show(words[this.pick++ % words.length], p, this.camera, size);
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3, tint: THREE.Color, width: number) {
    const len = a.distanceTo(b);
    if (len < 0.8) return;
    const speed = 420;
    const v = new THREE.Vector3().subVectors(b, a).divideScalar(len);
    // The bullet, and a faint line that shows where it came from
    this.add({ shape: STREAK, p: a, v: v.clone().multiplyScalar(speed), color: hot(tint, 6), life: Math.max(0.03, (len / speed) * 1.05), size: [width, width], length: 9 });
    this.add({ shape: LINE, p: a, v, color: hot(tint, 0.2), life: 0.08, size: [width * 0.5, 0], length: len });
  }

  /** One heavy round: a line that hangs in the air for a moment, with rings along the first of it. */
  private lance(a: THREE.Vector3, b: THREE.Vector3, tint: THREE.Color) {
    const len = a.distanceTo(b);
    if (len < 0.8) return;
    const v = new THREE.Vector3().subVectors(b, a).divideScalar(len);
    this.add({ shape: LINE, p: a, v, color: hot(tint, 2.4), life: 0.32, size: [0.05, 0.015], length: len });
    this.add({ shape: BOLT, p: a, v, color: hot(tint, 1.6), life: 0.2, size: [0.16, 0.3], length: Math.min(len, 14) });
    for (let d = 1.6; d < Math.min(len, 13); d += 2.4) this.add({ shape: HALO, light: true, p: a.clone().addScaledVector(v, d), color: hot(tint, 1.6), life: 0.24, size: [0.08, 0.42 - d * 0.018], wait: d * 0.006 });
  }

  /** Who a shot that ended here has hit, if anyone: their name in the room. */
  private struck(end: THREE.Vector3) {
    const inside = (p: THREE.Vector3, suit: SuitId) => {
      const [half, tall] = HITBOX[suit];
      return Math.abs(end.x - p.x) < half + 0.4 && Math.abs(end.z - p.z) < half + 0.4 && end.y > p.y - 0.2 && end.y < p.y + tall + 0.2;
    };
    for (const [id, t] of this.trails) if (!t.dead && this.clock - t.at < 0.3 && inside(t.was, t.suit)) return id;
  }

  /** Where a shot lands: chips and dust off a wall, a slash of light on a fighter, a ripple on a shield. */
  private impact(from: THREE.Vector3, end: THREE.Vector3, tint: THREE.Color, size: number) {
    const away = end.distanceTo(this.camera.position);
    if (away > 80) return;
    const back = new THREE.Vector3().subVectors(from, end);
    const len = back.length();
    back.divideScalar(len || 1);
    const few = this.low ? 0.5 : 1;
    const s = this.surface(end, 0.03);
    if (!s) {
      const who = this.struck(end);
      // Nothing there: it ran out of range
      if (!who && len > 44) return;
      if (who && this.trails.get(who)?.fort) return this.deflect(who, from, end, back, size);
      // Drawn larger far away, so a hit is seen where it counts
      const k = size * Math.min(1.8, 0.8 + away / 40);
      const p = end.clone().addScaledVector(back, 0.12);
      this.add({ shape: FLASH, p, color: hot(tint, 1.5), life: 0.09, size: [0.2 * k, 0.4 * k] });
      for (let i = 0; i < 3 * few; i++) this.add({ shape: SPIKE, p, v: sphere().addScaledVector(back, 0.7).multiplyScalar(rand(6, 10)), color: hot(i ? tint : WHITE, 1.4), life: rand(0.14, 0.2), size: [0.05 * k, 0.02 * k], length: 0.6 * k, drag: 5 });
      this.sparks(p, back, hot(tint, 6), 6 * few * size, 0.9, 7);
      return;
    }
    const { n } = s;
    const p = end.clone().addScaledVector(n, 0.05);
    const flat = Math.abs(n.y) > 0.5;
    this.add({ shape: FLASH, p, color: hot(0xffb01f, 1.5), life: 0.08, size: [0.12 * size, 0.24 * size] });
    this.sparks(p, n, hot(0xffb060, 6), 5 * few * size, 1, 6);
    for (let i = 0; i < 2 * size * few; i++) this.add({ shape: SPIKE, p, v: sphere().multiplyScalar(0.8).add(n).multiplyScalar(rand(4, 7)), color: hot(0xffd080, 1.3), life: rand(0.13, 0.2), size: [0.03 * size, 0.012], length: 0.4 * size, drag: 6 });
    this.add({ shape: PUFF, p, v: n.clone().multiplyScalar(1.5).setY(n.y * 1.5 + (flat ? 0 : 0.5)), color: DUST, life: rand(0.28, 0.4), size: [0.06 * size, 0.2 * size], drag: 3 });
    if (away < 25 && Math.random() < 0.6 * size * few) this.scrap(p, 1, RUBBLE, 3.5, 0.1);
    this.marks.add(s.p, n, 0.15 * size, hot(tint, 1.6));
  }

  /** A shot stopped by Fortify glances off, and the plates around it ring. */
  private deflect(who: string, from: THREE.Vector3, end: THREE.Vector3, back: THREE.Vector3, size: number) {
    const p = end.clone().addScaledVector(back, 0.7);
    const orange = SUITS.bastion.color;
    this.domes.strike(who, from.distanceToSquared(end) > 9 ? p.clone().addScaledVector(back, 3) : p);
    this.add({ shape: HALO, p, color: hot(orange, 1), life: 0.18, size: [0.12, 0.5 * size] });
    for (let i = 0; i < 4; i++) this.add({ shape: SPIKE, p, v: sphere().addScaledVector(back, 0.4).multiplyScalar(rand(8, 13)), color: hot(i % 2 ? orange : 0xffe08a, 1.4), life: 0.18, size: [0.05, 0.02], length: 0.7, drag: 4 });
  }

  /** Bright bits thrown along `n`. `aim` near 0 sends them everywhere. */
  private sparks(p: THREE.Vector3, n: THREE.Vector3, color: THREE.Color, count: number, aim: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const v = sphere().addScaledVector(n, aim).normalize().multiplyScalar(speed * rand(0.35, 1.1));
      this.add({ shape: STREAK, p, v, color, life: rand(0.18, 0.5), size: [0.018, 0.005], length: rand(0.2, 0.55), gravity: 16, drag: 1.8 });
    }
  }

  // ---- what fighters are doing, seen from where they are, so nothing has to be sent

  /** Everyone in the fight going on now, once a frame. A replay calls `follow` and `weigh` for its own stand-ins. */
  private watch(dt: number) {
    const s = this.seen;
    for (const [id, r] of remotes) {
      if (!r.seen) continue;
      Object.assign(s, { suit: r.suit, pos: r.pos, move: r.move, grounded: r.grounded, dead: r.dead, fort: r.shield.visible && !r.protected, over: r.overT > 0, cloaked: r.cloaked });
      this.follow(id, s, dt);
    }
    if (me.deployed) {
      Object.assign(s, { suit: me.suitT < 1 ? 'marine' : me.suit, pos: me.pos, move: me.move, grounded: me.grounded, dead: me.dead, fort: me.fortT > 0, over: me.overT > 0, cloaked: me.cloakT > 0 });
      this.follow(me.id, s, dt);
    }
    for (const f of fields) if (f.left > CLOSES) this.weigh(f.p, dt, f);
  }

  /** Shows what one fighter's suit does. */
  follow(id: string, who: Seen, dt: number) {
    let t = this.trails.get(id);
    if (!t) this.trails.set(id, (t = { at: 0, suit: who.suit, dead: who.dead, was: who.pos.clone(), vel: new THREE.Vector3(), move: who.move, fort: who.fort, over: who.over, cloaked: who.cloaked, next: 0, line: who.pos.clone(), drawn: 0 }));
    const { pos, suit, move } = who;
    const jumped = t.was.distanceToSquared(pos) > 100;
    if (dt > 0) t.vel.subVectors(pos, t.was).divideScalar(dt);
    if (jumped) t.vel.set(0, 0, 0), t.line.copy(pos);
    t.was.copy(pos);
    const gone = who.dead || who.cloaked;
    const tall = HITBOX[suit][1];
    const mid = pos.clone().setY(pos.y + tall * 0.5);
    const near = mid.distanceToSquared(this.camera.position) < 4900;
    const tint = SUITS[suit].color;
    if (who.fort && !who.dead) {
      // The same size as the bubble in models.ts
      this.domes.show(id, mid, (HITBOX[suit][0] + 0.62) * 1.41, tall * 0.66, hot(tint, 1.1));
      if (!t.fort) this.fortify(pos, tint);
    }
    if (near && !jumped && !who.dead) {
      if (who.cloaked !== t.cloaked) this.cloak(mid, tall, who.cloaked);
      if (who.over && !t.over) this.overdrive(pos, mid, tint);
      if (!who.over && t.over) this.add({ shape: HALO, light: true, p: mid, color: hot(tint, 2), life: 0.3, size: [1.6, 0.2] });
    }
    if (near && !jumped && !gone) {
      if (move !== t.move) {
        if (move === 'dash') this.dash(suit, pos, mid, t.vel, who.grounded);
        if (move === 'takeoff') this.takeoff(pos, tint);
        if (id !== me.id && (move === 'doubleJump' || move === 'wallKick')) this.airJump(pos, tint);
      }
      t.next -= dt;
      if (t.next <= 0) {
        t.next = this.low ? 0.09 : 0.05;
        if (who.over) this.crackle(mid, tall, t.vel, tint);
        if (move === 'none' && suit === 'marine' && who.grounded && Math.hypot(t.vel.x, t.vel.z) > 13.5) this.add({ shape: PUFF, p: pos.clone().setY(pos.y + 0.08), v: new THREE.Vector3(rand(-1, 1), 0.7, rand(-1, 1)), color: DUST, life: 0.32, size: [0.07, 0.2], drag: 3 });
        if (move === 'charge' && Math.random() < 0.5) this.add({ shape: PUFF, p: pos.clone().setY(pos.y + 0.12), v: new THREE.Vector3(rand(-1.5, 1.5), 1, rand(-1.5, 1.5)), color: DUST, life: 0.4, size: [0.12, 0.36], drag: 3 });
        if (move === 'drift') this.add({ shape: RING, p: pos.clone().setY(pos.y + 0.08), light: true, color: hot(tint, 1), life: 0.35, size: [0.3, 0.9] });
      }
      this.flightLine(t, pos, mid, move, tint, who.over, dt);
    } else t.line.copy(mid);
    Object.assign(t, { at: this.clock, suit, dead: who.dead, move, fort: who.fort && !who.dead, over: who.over && !who.dead, cloaked: who.cloaked });
  }

  /** A line left in the air behind a fast flyer, two for the Kestrel's wings. */
  private flightLine(t: Trail, pos: THREE.Vector3, mid: THREE.Vector3, move: Move, tint: number, over: boolean, dt: number) {
    const fast = move === 'cruise' || move === 'dive' || move === 'dash' || (over && t.vel.lengthSq() > 60);
    t.drawn += dt;
    const back = new THREE.Vector3().subVectors(mid, t.line);
    const len = back.length();
    if (!fast || len > 6) return void t.line.copy(mid);
    if (t.drawn < 0.03 || len < 0.3) return;
    t.drawn = 0;
    back.divideScalar(len);
    const side = new THREE.Vector3().crossVectors(back, UP).normalize();
    // It starts well behind, clear of the body
    const from = t.line.clone().addScaledVector(back, -1.6);
    const wide = tint === SUITS.kestrel.color ? 0.75 : tint === SUITS.bastion.color ? 0.3 : 0.14;
    for (const s of [1, -1]) this.add({ shape: LINE, p: from.clone().addScaledVector(side, s * wide), v: back, color: hot(tint, over ? 2.4 : 1.1), life: over ? 0.5 : 0.34, size: [over ? 0.07 : 0.045, 0.01], length: len });
    if (tint === SUITS.bastion.color) this.add({ shape: PUFF, p: from.setY(from.y - 0.4), v: sphere().multiplyScalar(0.5), color: SMOKE, warm: 1, life: 0.4, size: [0.16, 0.34] });
    t.line.copy(mid);
  }

  /** Fortify: a ring slams onto the floor and the shell builds up out of it. */
  private fortify(feet: THREE.Vector3, tint: number) {
    const g = feet.clone().setY(feet.y + 0.08);
    this.add({ shape: RING, p: g, color: hot(tint, 1), life: 0.34, size: [3.4, 1.9] });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.add({ shape: SPIKE, p: new THREE.Vector3(feet.x + Math.cos(a) * 1.9, feet.y + 0.1, feet.z + Math.sin(a) * 1.9), v: new THREE.Vector3(0, rand(7, 11), 0), color: hot(i % 2 ? tint : 0xffe08a, 1.4), life: rand(0.24, 0.36), size: [0.09, 0.03], length: 0.9, drag: 4, wait: i * 0.008 });
    }
  }

  /** Overdrive: lightning breaks out of the wings. */
  private overdrive(feet: THREE.Vector3, mid: THREE.Vector3, tint: number) {
    this.flash(mid, new THREE.Color(tint), 30, 0.25);
    this.add({ shape: HALO, p: mid, color: hot(tint, 1), life: 0.28, size: [0.5, 2.7] });
    this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.08), color: hot(tint, 1), life: 0.34, size: [0.4, 2.4] });
    for (let i = 0; i < 9; i++) {
      const d = sphere();
      this.add({ shape: BOLT, p: mid.clone().addScaledVector(d, 0.7), v: d, color: hot(tint, 4), life: rand(0.18, 0.34), size: [0.26, 0.2], length: rand(1.2, 2.2), wait: rand(0, 0.08) });
    }
  }

  /** While Overdrive lasts: sparks jump about the suit and speed streams off it. */
  private crackle(mid: THREE.Vector3, tall: number, vel: THREE.Vector3, tint: number) {
    const d = sphere();
    const p = mid.clone().add(new THREE.Vector3(d.x * 0.95, d.y * tall * 0.42, d.z * 0.95));
    this.add({ shape: BOLT, p, v: sphere().setY(rand(-0.4, 1)).normalize(), color: hot(tint, 3.5), life: 0.14, size: [0.15, 0.12], length: rand(0.5, 1) });
    const way = vel.lengthSq() > 9 ? vel.clone().multiplyScalar(-0.35) : new THREE.Vector3(0, 5, 0);
    this.add({ shape: STREAK, p, v: way, color: hot(tint, 3), life: 0.3, size: [0.03, 0.01], length: 1.4 });
  }

  /** Cloak: the light folds in on itself and closes. Coming back, it opens the same way. */
  private cloak(mid: THREE.Vector3, tall: number, hides: boolean) {
    const tint = SUITS.wraith.color;
    this.add({ shape: HALO, light: true, p: mid, color: hot(tint, 1.6), life: 0.3, size: hides ? [tall * 0.65, 0.1] : [0.2, tall * 0.55] });
    // Slices as tall as the body, each gone at its own moment
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const d = 0.16 * Math.sqrt(i + 1);
      const p = new THREE.Vector3(mid.x + Math.cos(a) * d, mid.y + tall * rand(-0.5, 0.35), mid.z + Math.sin(a) * d);
      this.add({ shape: SPIKE, p, v: new THREE.Vector3(0, (hides ? 1 : -1) * rand(6, 16), 0), color: hot(i % 4 ? 0x7a2dff : 0xc79aff, 1), life: rand(0.16, 0.34), size: [0.1, 0.02], length: tall * rand(0.25, 0.55), drag: 8, wait: rand(0, 0.08) });
    }
    if (hides) for (let i = 0; i < 7; i++) this.add({ shape: PUFF, p: mid.clone().add(new THREE.Vector3(rand(-0.4, 0.4), tall * (i / 6 - 0.5) * 0.9, rand(-0.4, 0.4))), v: sphere().multiplyScalar(0.9).setY(rand(0.4, 1.6)), color: new THREE.Color(0.3, 0.17, 0.5), life: rand(0.3, 0.55), size: [rand(0.4, 0.75), 0.15], drag: 2 });
  }

  /** Every suit leaves its dash behind in its own way. */
  private dash(suit: SuitId, feet: THREE.Vector3, mid: THREE.Vector3, vel: THREE.Vector3, grounded: boolean) {
    if (vel.lengthSq() < 1) return;
    const way = vel.clone().normalize();
    const back = way.clone().negate();
    const side = new THREE.Vector3().crossVectors(way, UP).normalize();
    const tint = SUITS[suit].color;
    const at = (across: number, up: number, behind = 0) => mid.clone().addScaledVector(side, across).addScaledVector(back, behind).setY(mid.y + up);
    if (suit === 'bastion') {
      // A shove from four big burners
      for (let i = 0; i < 6; i++) this.add({ shape: FIRE, p: at(rand(-0.6, 0.6), rand(-0.9, 0.7), 0.9), v: back.clone().multiplyScalar(rand(5, 11)).add(sphere()), color: hot(0xff7a1e, 1.4), life: rand(0.26, 0.42), size: [0.2, rand(0.35, 0.6)], drag: 4 });
      for (let i = 0; i < 4; i++) this.add({ shape: SPIKE, p: at(rand(-0.7, 0.7), rand(-0.8, 0.8), 1), v: back.clone().multiplyScalar(rand(14, 20)), color: hot(tint, 1.5), life: 0.24, size: [0.12, 0.04], length: 1.4, drag: 4 });
      if (grounded) this.stomp(feet, 1.1);
    } else if (suit === 'wraith') {
      // Cuts in the air, all along the way
      for (let i = 0; i < 7; i++) this.add({ shape: SPIKE, p: at(rand(-0.7, 0.7), rand(-1.2, 1.2), 0.6), v: way.clone().multiplyScalar(rand(16, 26)), color: hot(i % 3 ? tint : 0xf0d8ff, 1.3), life: rand(0.22, 0.36), size: [0.09, 0.02], length: rand(2, 3.6), drag: 5, wait: i * 0.012 });
      for (let i = 0; i < 4; i++) this.add({ shape: PUFF, p: at(rand(-0.4, 0.4), rand(-1, 1), rand(0, 0.8)), v: way.clone().multiplyScalar(3), color: new THREE.Color(0.32, 0.18, 0.55), life: rand(0.25, 0.4), size: [0.36, 0.1], drag: 3 });
    } else if (suit === 'gyre') {
      // Falls sideways: arrows point where its gravity went
      for (let i = 0; i < 3; i++) this.add({ shape: HALO, light: true, p: at(0, 0, -i * 1.2), color: hot(tint, 1.8), life: 0.34, size: [0.4, 1.7 - i * 0.3], wait: i * 0.05 });
      for (let i = 0; i < 5; i++) this.add({ shape: ARROW, p: at(rand(-1.1, 1.1), rand(-1.1, 1.1), 0.8), v: way.clone().multiplyScalar(rand(10, 15)), color: hot(tint, 1.2), life: rand(0.3, 0.42), size: [0.16, 0.26], drag: 3, wait: i * 0.02 });
    } else {
      // One clean crack through the air
      this.add({ shape: HALO, p: at(0, 0, 0.6), color: hot(tint, 1), life: 0.26, size: [0.4, 1.7] });
      for (let i = 0; i < 8; i++) this.add({ shape: STREAK, p: at(rand(-1.2, 1.2), rand(-1.3, 1.3), 1), v: way.clone().multiplyScalar(rand(26, 38)), color: hot(tint, 4), life: rand(0.2, 0.32), size: [0.045, 0.01], length: rand(2.4, 4.5), drag: 4 });
    }
  }

  /** Thrusters light: a ring under the feet, and dust if the floor is close. */
  private takeoff(feet: THREE.Vector3, tint: number) {
    this.add({ shape: RING, p: feet.clone().setY(feet.y + 0.1), color: hot(tint, 1), life: 0.3, size: [0.4, 1.6] });
    const o = feet.clone().setY(feet.y + 0.1);
    const floor = this.drop(o);
    if (floor > 3) return;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      this.add({ shape: PUFF, p: new THREE.Vector3(feet.x, o.y - floor + 0.12, feet.z), v: new THREE.Vector3(Math.cos(a) * 7, 0.7, Math.sin(a) * 7), color: DUST, life: rand(0.3, 0.45), size: [0.12, 0.32], drag: 4.5 });
    }
  }

  /** Heavy ground: the floor is pressed in and arrows rain down all over it. */
  weigh(p: THREE.Vector3, dt: number, name: object) {
    const lime = hot(SUITS.gyre.color, 1.2);
    if (this.grounds.show(name, p, FIELD.radius, lime)) {
      this.jolt(p, 20, 0.35);
      this.add({ shape: RING, p: p.clone().setY(p.y + 0.09), color: lime, life: 0.34, size: [1, FIELD.radius] });
      this.falling = 0;
      for (let i = 0; i < 12; i++) this.weight(p, i / 12, lime);
    }
    if (p.distanceToSquared(this.camera.position) > 6400) return;
    this.falling += dt * (this.low ? 9 : 18);
    for (; this.falling > 1; this.falling--) this.weight(p, Math.random(), lime);
  }

  private weight(p: THREE.Vector3, turn: number, color: THREE.Color) {
    const d = FIELD.radius * (Math.random() < 0.6 ? 0.96 : Math.sqrt(rand(0.1, 0.9)));
    const high = rand(3, 7);
    this.add({ shape: ARROW, p: new THREE.Vector3(p.x + Math.cos(turn * 6.283) * d, p.y + high, p.z + Math.sin(turn * 6.283) * d), v: new THREE.Vector3(0, -high / 0.5, 0), color, life: 0.5, size: [0.16, 0.24] });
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
        size: new THREE.Vector3(rand(0.5, 1), rand(0.4, 1), rand(0.5, 1)).multiplyScalar(size),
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
      if (b.round) {
        const { gap, nx, nz } = beside(b.round, p.x, p.z);
        if (gap > slack) continue;
        for (const s of [1, -1]) {
          const face = s > 0 ? b.max.y : b.min.y;
          if (Math.abs(p.y - face) <= slack) return { p: p.clone().setY(face), n: new THREE.Vector3(0, s, 0) };
        }
        if (gap < -slack) continue;
        return { p: new THREE.Vector3(p.x - nx * gap, p.y, p.z - nz * gap), n: new THREE.Vector3(nx, 0, nz) };
      }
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
    this.clock += dt;
    if (this.flying === rockets) this.watch(dt);
    this.wakes(dt);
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
    this.domes.update(dt);
    this.grounds.update(dt);
  }

  /** What flies leaves a wake: flame and smoke for a rocket, a thin line for a missile, a dotted arc for what is thrown. */
  private wakes(dt: number) {
    // Long enough for this picture and no other, or a fast rocket drags a row of them
    const once = dt * 1.5;
    for (const r of this.flying) {
      const wake = this.smoked.get(r);
      // The first moment only tells where it starts
      if (!wake) {
        this.smoked.set(r, { last: r.pos.clone(), was: r.pos.clone() });
        continue;
      }
      const { last, was } = wake;
      const back = was.clone().sub(r.pos);
      if (back.lengthSq() < 1e-6) continue;
      back.normalize();
      was.copy(r.pos);
      const step = new THREE.Vector3().subVectors(r.pos, last);
      const len = step.length();
      const tail = r.pos.clone().addScaledVector(back, 0.35);
      const lift = !!PROJ[r.kind]?.push;
      if (r.kind === 0) {
        // Drawn afresh every frame, so it licks
        this.add({ shape: LINE, p: tail, v: back, color: hot(0xff6a1a, 5), life: 0.04, size: [0.2, 0.1], length: rand(1.5, 2.3) });
        this.add({ shape: LINE, p: tail, v: back, color: hot(0xffe0a0, 6), life: 0.04, size: [0.09, 0.04], length: rand(0.7, 1) });
        this.add({ shape: FLASH, p: tail, color: hot(0xffa030, 1.5), life: once, size: [0.3, 0.3] });
      } else if (r.kind === 1) {
        this.add({ shape: LINE, p: tail, v: back, color: hot(SUITS.kestrel.color, 4), life: 0.04, size: [0.09, 0.05], length: rand(0.8, 1.3) });
      } else {
        const tint = lift ? PROJ[r.kind].color : 0xff5a2a;
        this.add({ shape: FLASH, p: r.pos, color: hot(tint, 1.5), life: once, size: [lift ? 0.3 : 0.2, 0.3] });
      }
      const gap = r.kind === 0 ? 0.5 : r.kind === 1 ? 1.1 : 0.75;
      if (len < gap) continue;
      for (let d = gap; d <= len; d += gap) {
        const p = last.clone().addScaledVector(step, d / len);
        if (r.kind === 0) this.add({ shape: PUFF, p, v: sphere().multiplyScalar(0.8), color: SMOKE, warm: 1, life: rand(0.25, 0.6), size: [0.14, rand(0.18, 0.46)] });
        else if (r.kind === 1) this.add({ shape: PUFF, p, v: sphere().multiplyScalar(0.5), color: DUST, life: rand(0.2, 0.34), size: [0.05, 0.13] });
        else if (lift) this.add({ shape: HALO, light: true, p, color: hot(PROJ[r.kind].color, 1.6), life: 0.32, size: [0.42, 0.06] });
        else this.add({ shape: PUFF, p, color: DUST, life: 0.34, size: [0.11, 0.05] });
      }
      if (r.kind === 1 || lift) this.add({ shape: LINE, p: last, v: step.divideScalar(len), color: hot(lift ? PROJ[r.kind].color : SUITS.kestrel.color, 1), life: 0.3, size: [0.04, 0.01], length: len });
      last.copy(r.pos);
    }
  }

  private tumble(dt: number) {
    if (!this.chunks.length && !this.chunkMesh.count && !this.caseMesh.count) return;
    this.chunks = this.chunks.filter((c) => (c.age += dt) < c.life);
    let [bits, cases] = [0, 0];
    for (const c of this.chunks) {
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
      S.copy(c.size).multiplyScalar(Math.min(1, (c.life - c.age) * 4) * clear);
      const mesh = c.round ? this.caseMesh : this.chunkMesh;
      const i = c.round ? cases++ : bits++;
      mesh.setMatrixAt(i, M.compose(c.p, Q.setFromAxisAngle(c.axis, c.angle), S));
      mesh.setColorAt(i, c.color);
    }
    this.chunkMesh.count = bits;
    this.caseMesh.count = cases;
    for (const m of [this.chunkMesh, this.caseMesh]) if (m.count) m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
  }
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();

/** A torn piece of plate, about one metre long before it is scaled: thick at one end, sharp at the other. */
function splinter() {
  const top = [[-0.5, 0.1], [-0.18, 0.34], [0.2, 0.2], [0.5, -0.04], [0.1, -0.3], [-0.34, -0.22]];
  const p: number[] = [];
  const at = (i: number, up: number) => p.push(top[i % 6][0] * (up ? 0.8 : 1), up * (0.2 - top[i % 6][0] * 0.16) - 0.08, top[i % 6][1] * (up ? 0.72 : 1));
  for (let i = 0; i < 6; i++) {
    at(i, 0), at(i, 1), at(i + 1, 0);
    at(i + 1, 0), at(i, 1), at(i + 1, 1);
    if (i > 0 && i < 5) (at(0, 1), at(i + 1, 1), at(i, 1)), (at(0, 0), at(i, 0), at(i + 1, 0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/** An empty case lying along x, open at one end, with a rim at the other. */
function emptyCase() {
  const side = [[0, -0.5], [0.5, -0.5], [0.5, -0.42], [0.4, -0.38], [0.46, -0.34], [0.46, 0.2], [0.36, 0.3], [0.36, 0.5], [0.24, 0.5], [0.24, 0]];
  return new THREE.LatheGeometry(side.map(([x, y]) => new THREE.Vector2(x, y)), 9).rotateZ(-Math.PI / 2);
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
          // A bright skin around a clearer middle, so who stands in it still shows
          float a = pow(edge, 10.) * .3 + smoothstep(.62, .3, edge) * smoothstep(.0, .2, edge) * .85 + .1 * edge;
          a *= (1. - k) * (1. - k) * pow(1. - h, .6) * smoothstep(2., 11., length(e));
          a = floor(a * 6. + .5) / 6.;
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
