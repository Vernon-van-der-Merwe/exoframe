/** First person: what the carbine and the player's own hands do, and a suit closing around them. */
import * as THREE from 'three';
import type { Gun, Hand } from './gun.ts';
import type { Move } from './moves.ts';
import { me, S } from './state.ts';
import { GAUNTLETS, SUITS } from './suits.ts';
import { mix, ramp } from './legs.ts';
import { reloading, SWAPPED, swapping, type Reloading } from './reloads.ts';

type V3 = [number, number, number];
/** A hand off the weapon: where the hand and the elbow are, as seen from the eye. Right, up, and back. */
type Free = [hand: V3, elbow: V3, roll: number];
/** How the carbine moves aside: place, and turn. */
type Aside = [at: V3, turn: V3];

const LEFT: Partial<Record<Move | 'slide' | 'throw0' | 'throw1', Free>> = {
  wallLeft: [[-0.46, 0.03, -0.62], [-0.62, -0.5, -0.1], 0.9],
  climb: [[-0.13, 0.2, -0.6], [-0.3, -0.55, -0.25], 0],
  mantle: [[-0.2, -0.3, -0.52], [-0.52, -0.3, -0.02], 0.2],
  doubleJump: [[-0.45, -0.16, -0.62], [-0.72, -0.62, -0.15], 0.3],
  slideJump: [[-0.42, -0.1, -0.66], [-0.7, -0.6, -0.15], 0.3],
  wallKick: [[-0.44, -0.06, -0.62], [-0.7, -0.6, -0.15], 0.6],
  slide: [[-0.46, -0.3, -0.62], [-0.82, -0.55, -0.15], 0.4],
  throw0: [[-0.42, 0.1, -0.34], [-0.62, -0.42, -0.02], 0],
  throw1: [[-0.03, 0.02, -0.92], [-0.24, -0.4, -0.3], 0],
};
const GUN: Partial<Record<Move | 'throw', Aside>> = {
  wallLeft: [[0.03, -0.01, 0.02], [0.04, 0.04, -0.2]],
  wallRight: [[-0.08, 0.02, 0.05], [0.14, 0.22, 0.5]],
  climb: [[0.12, -0.2, 0.1], [0.5, 0.35, -0.5]],
  mantle: [[0.08, -0.12, 0.06], [0.3, 0.3, -0.35]],
  doubleJump: [[0.03, 0.02, 0.04], [0.2, 0.05, -0.18]],
  slideJump: [[0.02, 0.02, 0.05], [0.16, 0.12, -0.3]],
  wallKick: [[0.02, 0, 0.03], [0.05, 0.12, -0.3]],
  throw: [[0.06, -0.06, 0.05], [-0.06, 0.18, -0.22]],
};
const MOVED = Object.keys({ ...LEFT, ...GUN }) as Move[];

const w: Record<string, number> = Object.fromEntries(MOVED.map((n) => [n, 0]));
let last = 0;
/** when the hands last came into view, and when the last grenade was thrown */
let shown = -9;
let thrown = -9;
let hidden = true;
/** which gun is in the hands, and when that last changed */
let held = 0;
let swapped = -9;
let load: Reloading;
const target = new THREE.Vector3();

/** Which gun is seen right now: a swap shows the old one until it is down. */
const heavyNow = () => (S.now - swapped < SWAPPED ? !held : !!held);
/** Where the shot leaves the gun on screen. */
export const muzzleOf = (gun: Gun) => (heavyNow() ? gun.lance.muzzle : gun.muzzle);

/** The part a reload throws away, for where the empty one falls from. */
export const spentOf = (gun: Gun) => (heavyNow() ? gun.lance.dart : gun.mag.children[0]);

/** Where the left hand goes in a reload, in the gun's space: the magazine, the bolt or breech, and the elbow behind it. */
const CARBINE = { mag: [-0.004, -0.2, -0.045] as V3, bolt: [-0.055, 0.03, 0.0] as V3 };
const LANCE = { mag: [-0.01, 0.0, 0.2] as V3, bolt: [-0.05, 0.07, 0.24] as V3 };
/** How both hands hold the lance. */
const HOLD: [V3, V3] = [[0.026, -0.098, 0.12], [0, -0.1, -0.24]];

export const throwHand = () => void (thrown = S.now);

const hand = new THREE.Vector3();
const elbow = new THREE.Vector3();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const e = new THREE.Euler();

/** Moves the carbine aside for what the body is doing, then puts both hands where they belong. `scale` is how small it is all drawn. */
export function poseHands(gun: Gun, holder: THREE.Object3D, scale: number, visible: boolean) {
  const gap = S.now - last;
  const dt = Math.min(1 / 30, Math.max(0, gap));
  last = S.now;
  if (!visible) {
    hidden = true;
    return;
  }
  if (hidden) {
    shown = S.now;
    held = me.held;
    swapped = -9;
  }
  hidden = false;
  if (me.held !== held) {
    held = me.held;
    swapped = S.now;
  }
  load = reloading(me.reloadT);
  const heavy = heavyNow();
  const calmed = 1 - load.busy;
  const age = S.now - thrown;
  const throwing = age < 0.55 ? ramp(age, -0.02, 0.05) * (1 - ramp(age, 0.3, 0.55)) : 0;
  // Shooting brings the weapon straight back up
  const busy = me.ads || S.now < me.nextShot + 0.12 ? 1 : 0;
  for (const n of MOVED) {
    if (n in w) w[n] += ((n === me.move || ((n as string) === 'slide' && me.slideT > 0) ? 1 : 0) - w[n]) * (1 - Math.exp(-(n === me.move ? 22 : 11) * dt));
  }
  const suiting = me.suit === 'marine' ? 0 : me.suitT;
  /** the carbine goes away as the gauntlets close; before that, and after a respawn, it is being drawn */
  const away = suiting ? ramp(suiting, GAUNTLETS - 0.05, GAUNTLETS + 0.06) : 0;
  const draw = 1 - ramp(S.now - shown, 0.02, 0.34);

  const put = (g: Aside, k: number) => {
    if (!k) return;
    holder.position.add(p.set(...g[0]).multiplyScalar(k * scale));
    holder.quaternion.multiply(q.setFromEuler(e.set(g[1][0] * k, g[1][1] * k, g[1][2] * k)));
  };
  const calm = busy ? 0.25 : 1;
  w.calm = mix(w.calm ?? 1, calm, 1 - Math.exp(-18 * dt));
  for (const n of MOVED) if (GUN[n]) put(GUN[n]!, w[n] * w.calm * (1 - load.busy * 0.8));
  // Rides higher and closer than the carbine, on the shoulder
  if (heavy && !me.ads) put([[0.02, 0.03, 0.06], [0, 0.02, 0]], 1);
  const jolt = load.click;
  put(heavy ? [[0, -0.05 - jolt * 0.02, -0.2 - jolt * 0.03], [0.08, 0.32, 0.12]] : [[0.02, 0.04 + jolt * 0.025, 0.02], [0.3 - jolt * 0.06, 0.12, -0.5 + jolt * 0.05]], load.busy);
  put([[0.03, -0.24, 0.08], [-0.65, 0.3, -0.3]], swapping(S.now - swapped));
  put(GUN.throw!, throwing);
  put([[0.05, -0.34, 0.1], [-0.9, 0.5, -0.5]], Math.max(draw, away));
  gun.group.visible = away < 0.98 && !heavy;
  gun.lance.group.visible = away < 0.98 && heavy;
  gun.mag.visible = gun.lance.dart.visible = load.shown;
  gun.mag.position.set(-load.out * 0.05, -load.out * 0.34, load.out * 0.09);
  gun.mag.rotation.x = load.out * 0.3;
  gun.bolt.position.z = Math.max(gun.bolt.position.z, load.pull * 0.065);
  gun.lance.breech.rotation.x = load.open * -1.25;
  gun.lance.dart.position.set(-load.out * 0.08, 0.008 - load.out * 0.1, 0.12 + load.out * 0.2);
  // Dark until there is a dart in it
  gun.lance.coils.color.setHex(0xff5ad1).multiplyScalar(load.busy || me.nextShot > S.now + 0.7 ? 0.25 + load.click * 2 : 1.5 + Math.sin(S.now * 5) * 0.2);

  // The left hand leaves the carbine for walls, ledges, balance and throws
  hand.set(0, 0, 0);
  elbow.set(0, 0, 0);
  let roll = 0;
  let free = 0;
  const add = (f: Free, k: number) => {
    if (k < 0.001) return;
    free += k;
    hand.add(p.set(...f[0]).multiplyScalar(k));
    elbow.add(p.set(...f[1]).multiplyScalar(k));
    roll += f[2] * k;
  };
  for (const n of MOVED) if (LEFT[n]) add(LEFT[n]!, w[n] * w.calm * calmed * (n === ('slide' as Move) ? 0.9 : 1));
  // Down out of sight for the next magazine
  if (load.pouch) add([[-0.3, -0.62, -0.3], [-0.55, -0.9, 0.05], 0], load.pouch);
  if (throwing) {
    const k = ramp(age, 0.03, 0.15);
    add(LEFT.throw0!, throwing * (1 - k) * 4);
    add(LEFT.throw1!, throwing * k * 4);
  }
  place(gun, 1, holder, scale, free, roll, away);
  hand.set(0, 0, 0);
  elbow.set(0, 0, 0);
  place(gun, 0, holder, scale, 0, 0, away);
  gauntlets(gun, suiting);
}

/** What the hands need to know about whoever they belong to. */
export type Owner = Pick<typeof me, 'suit' | 'suitT' | 'held' | 'reloadT' | 'move' | 'slideT' | 'ads' | 'nextShot'>;

/**
 * A second pair of hands, for the replay. The result runs `f` as if `who` were the player and the time were `now`, with
 * a memory of its own, and then puts everything back.
 */
export function otherHands() {
  let own = { last: 0, shown: -9, thrown: -9, hidden: true, held: 0, swapped: -9 };
  const poses = Object.fromEntries(MOVED.map((n) => [n, 0]));
  const trade = () => {
    const mine = { last, shown, thrown, hidden, held, swapped };
    ({ last, shown, thrown, hidden, held, swapped } = own);
    own = mine;
    const was = { ...w };
    Object.assign(w, poses);
    Object.assign(poses, was);
  };
  return (who: Owner, now: number, f: () => void) => {
    const { suit, suitT, held, reloadT, move, slideT, ads, nextShot } = me;
    const then = S.now;
    trade();
    Object.assign(me, who);
    S.now = now;
    try {
      f();
    } finally {
      Object.assign(me, { suit, suitT, held, reloadT, move, slideT, ads, nextShot });
      S.now = then;
      trade();
    }
  };
}

/** Puts one hand on the weapon, or as far off it as `free` says. */
function place(gun: Gun, i: 0 | 1, holder: THREE.Object3D, scale: number, free: number, roll: number, away: number) {
  const h = gun.hands[i];
  const { group } = h;
  const heavy = heavyNow();
  target.copy(h.rest);
  if (heavy) target.set(...HOLD[i]);
  // The left hand goes to the magazine and moves with it, then works the bolt
  const kit = heavy ? LANCE : CARBINE;
  const at = i ? load.mag + load.bolt : 0;
  if (at > 0.001) {
    const mag = heavy ? gun.lance.dart.position : gun.mag.position;
    p.set(...kit.mag).add(mag);
    if (heavy) p.sub(DART);
    target.lerp(p, load.mag);
    p.set(...kit.bolt);
    p.z += load.pull * 0.07;
    if (heavy) p.y += load.open * 0.12;
    target.lerp(p, load.bolt);
  }
  group.position.copy(target).multiplyScalar(scale).applyQuaternion(holder.quaternion).add(holder.position);
  group.quaternion.copy(holder.quaternion);
  if (at > 0.001) {
    // The arm comes from the lower left whatever the gun does
    p.copy(group.position).divideScalar(scale);
    save.copy(hand);
    hand.copy(p);
    aim(h, elbowAt, 0.5);
    hand.copy(save);
    group.quaternion.slerp(q2, Math.min(1, at));
  }
  group.scale.setScalar(scale);
  if (free > 0.001) {
    hand.divideScalar(free);
    elbow.divideScalar(free);
    aim(h, elbow, roll / free);
    const k = Math.min(1, free);
    group.position.lerp(p.copy(hand).multiplyScalar(scale), k);
    group.quaternion.slerp(q2, k);
  }
  if (away) {
    // Both fists come up as the suit takes over
    const s = i ? -1 : 1;
    const beat = Math.sin(S.now * 30 + i) * 0.004 * (1 - away);
    hand.set(s * 0.3, -0.19 + beat, -0.62);
    elbow.set(s * 0.52, -0.66, -0.2);
    aim(h, elbow, s * -0.35);
    group.position.lerp(p.copy(hand).multiplyScalar(scale), away);
    group.quaternion.slerp(q2, away);
  }
  const open = (free > 0.45 && !(i && load.busy)) || away > 0.3;
  h.open.visible = open && !h.glove.visible;
  h.shut.visible = !open && !h.glove.visible;
}

const DART = new THREE.Vector3(0, 0.008, 0.12);
const elbowAt = new THREE.Vector3(-0.3, -0.62, -0.12);
const save = new THREE.Vector3();

/** The turn that points a hand's arm at an elbow, into `q2`. */
function aim(h: Hand, at: THREE.Vector3, roll: number) {
  p.subVectors(at, hand).normalize();
  q2.setFromUnitVectors(h.out, p);
  q2.premultiply(q.setFromAxisAngle(p, roll));
}

/** Shells swing in from the sides and close round each forearm, right then left, then the glove snaps on. */
function gauntlets(gun: Gun, k: number) {
  gun.hands.forEach((h, i) => {
    const late = i * 0.05;
    const s = i ? -1 : 1;
    h.shells.forEach((m, n) => {
      const t = ramp(k, 0.24 + late + n * 0.03, 0.4 + late + n * 0.03);
      m.visible = k > 0.24 + late;
      if (!m.visible) return;
      const gap = 1 - t;
      const up = n ? -1 : 1;
      m.position.set(s * gap * 0.55, up * (gap * 0.35 + 0.05 * Math.sin(Math.PI * t)), gap * 0.35);
      m.rotation.set(up * gap * 1.4, 0, s * gap * 1.8);
      m.scale.setScalar(t >= 1 ? 1 + 0.12 * (1 - ramp(k, 0.4 + late, 0.47 + late)) : 1);
    });
    const t = ramp(k, 0.4 + late, GAUNTLETS - 0.05 + late);
    h.glove.visible = t > 0;
    h.glove.position.copy(h.out).multiplyScalar(-(1 - t) * 0.35);
    h.glove.scale.setScalar(mix(1.5, 1, t));
  });
}

// ---- the helmet

const SHAPES: [number, number][][] = [
  // Brow, chin, and a cheek on each side; in halves of the screen's height, from its edge inwards
  [[-2.4, 1.5], [2.4, 1.5], [2.4, 0.78], [1.15, 0.8], [0.5, 0.7], [0, 0.66], [-0.5, 0.7], [-1.15, 0.8], [-2.4, 0.78]],
  [[-2.4, -1.5], [-2.4, -0.7], [-1.1, -0.8], [-0.42, -0.74], [-0.3, -0.68], [0.3, -0.68], [0.42, -0.74], [1.1, -0.8], [2.4, -0.7], [2.4, -1.5]],
  [[0.32, -1.3], [0.32, 1.3], [-0.05, 0.95], [-0.16, 0.5], [-0.06, 0.1], [-0.13, -0.4], [0, -0.95]],
];

export interface Visor {
  group: THREE.Group;
  pose: (k: number, out: number, camera: THREE.PerspectiveCamera) => void;
  paint: (color: number, seam: number) => void;
}

/** Plates that close in from the edges of the view and leave most of it clear. */
export function makeVisor(): Visor {
  const group = new THREE.Group();
  group.visible = false;
  const inner = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide });
  const edge = new THREE.MeshBasicMaterial({ toneMapped: false });
  const plates = [0, 1, 2, 2].map((n, i) => {
    const pts = SHAPES[n].map(([x, y]) => new THREE.Vector2(i === 3 ? -x : x, y));
    if (i === 3) pts.reverse();
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.1, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }), inner);
    const g = new THREE.Group();
    g.add(m);
    // A lit line just inside the rim
    const rim = n === 0 ? pts.slice(2) : n === 1 ? pts.slice(1, -1) : i === 3 ? pts.slice(0, 5) : pts.slice(2);
    for (let j = 0; j + 1 < rim.length; j++) {
      const [a, b] = [rim[j], rim[j + 1]];
      const bar = new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b), 0.012, 0.01), edge);
      bar.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0.14);
      bar.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
      bar.position.y += n === 0 ? 0.045 : n === 1 ? -0.045 : 0;
      bar.position.x += n === 2 ? (i === 3 ? -0.045 : 0.045) : 0;
      g.add(bar);
    }
    group.add(g);
    return g;
  });
  return {
    group,
    paint(color, seam) {
      inner.color.set(color).multiplyScalar(0.45);
      edge.color.set(seam).multiplyScalar(1.5);
    },
    pose(k, out, camera) {
      group.visible = k > 0.54 && out < 0.5;
      if (!group.visible) return;
      const far = 0.22;
      const half = Math.tan((camera.fov * Math.PI) / 360) * far;
      group.position.z = -far;
      // It is left behind as the view pulls out through it
      group.scale.setScalar(half * (1 + ramp(out, 0, 0.3) * 1.1));
      const shut = (from: number, to: number) => 1 - ramp(k, from, to) + 0.05 * Math.max(0, Math.sin(Math.max(0, k - to) * 60)) * Math.exp(-Math.max(0, k - to) * 30);
      const cheeks = shut(0.55, 0.64);
      const brow = shut(0.6, 0.69);
      const chin = shut(0.62, 0.71);
      plates[0].position.set(0, brow * 1.1, 0);
      plates[1].position.set(0, -chin * 1.1, 0);
      plates[2].position.set(camera.aspect + cheeks * 0.9, 0, -0.05);
      plates[3].position.set(-camera.aspect - cheeks * 0.9, 0, -0.05);
      plates[2].rotation.y = cheeks * -1;
      plates[3].rotation.y = cheeks;
    },
  };
}

/** Seam light by suit, for the parts of it seen in first person. */
export const seamOf = () => ({ marine: 0xffc46b, kestrel: 0x9beaff, bastion: 0xffb060, wraith: 0xe3c2ff, gyre: 0xe2ff9a })[me.suit];
export const plateOf = () => SUITS[me.suit].color;
