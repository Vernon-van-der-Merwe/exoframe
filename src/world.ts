import * as THREE from 'three';
import { MAPS } from './maps/index.ts';
import type { MapDef, Pad } from './maps/kit.ts';
import { beside, newRound, rayRound, type Round } from './round.ts';
import { SIZES, type Size } from './suits.ts';

/** The loaded arena: its collision boxes, spawns and core. */

export interface Box {
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** set when it is not a straight box but a round wall, which then fills only part of min to max */
  round: Round | null;
  color: number;
  glow: number;
}

export const GRAVITY = 24;
/** Someone on foot: collision half-width and height, and the highest step they walk up. */
export const { half: PR, height: PH, step: STEP_UP } = SIZES.marine;

/** The loaded map. Changes when the host picks another. */
export let current: MapDef;
export let boxes: Box[] = [];

export function loadMap(id: string) {
  current = MAPS.find((m) => m.id === id) ?? MAPS[0];
  // Written out in full: copied with "..." they are slower to read, and nothing is read as often
  boxes = current.boxes.map(({ min, max, color, glow, round }) => ({ min: new THREE.Vector3(...min), max: new THREE.Vector3(...max), color, glow, round: round ? newRound(round) : null }));
  curved = boxes.some((b) => b.round);
  taken = [];
  cells = Math.ceil((current.half * 2 + 8) / CELL);
  around = Array.from({ length: cells * cells }, () => []);
  crossed = Array.from({ length: cells * cells }, () => []);
  arched = Array.from({ length: cells * cells }, () => []);
  boxes.forEach((b, i) => {
    file(around, b, REACH, b);
    file(b.round ? arched : crossed, b, 0, i);
  });
  flats = around.map((list) => (list.some((b) => b.round) ? list.filter((b) => !b.round) : list));
  rounds = around.map((list, i) => (list === flats[i] ? NONE : list.filter((b) => b.round)));
  rayed = new Uint32Array(boxes.length);
}

// Boxes by square of floor, so that moving and shooting only look at what is close by
const CELL = 6;
/** The furthest anyone moves in one step or looks for a wall, plus half the widest body. */
const REACH = 2;
const NONE: Box[] = [];
let cells = 0;
/** boxes within reach of anyone standing in each square */
let around: Box[][] = [];
/** the same, straight and round apart. Without any round ones it is the very same list */
let flats: Box[][] = [];
let rounds: Box[][] = [];
/** whether this arena has any round walls */
let curved = false;
/** which boxes are over each square itself, for shots passing through */
let crossed: number[][] = [];
/** the same for round ones */
let arched: number[][] = [];
const cellAt = (v: number) => Math.max(0, Math.min(cells - 1, Math.floor((v + current.half + 4) / CELL)));
function file<T>(grid: T[][], b: Box, margin: number, item: T) {
  for (let z = cellAt(b.min.z - margin); z <= cellAt(b.max.z + margin); z++)
    for (let x = cellAt(b.min.x - margin); x <= cellAt(b.max.x + margin); x++) {
      // A ring is over far fewer squares than the box round it
      if (b.round && beside(b.round, (x + 0.5) * CELL - current.half - 4, (z + 0.5) * CELL - current.half - 4).gap > (CELL / 2 + margin) * 1.42) continue;
      grid[z * cells + x].push(item);
    }
}
/** Everything someone at this spot could touch. */
export const boxesNear = (p: THREE.Vector3) => around[cellAt(p.z) * cells + cellAt(p.x)];
/** the last ray that tried each box, so one spanning several squares is only tried once */
let rayed = new Uint32Array();
let rays = 0;
let taken: [number, number][] = [];
loadMap(MAPS[0].id);

/** The power core: standing here alone on foot charges your suit quickly. */
export function inCore(p: THREE.Vector3) {
  const c = current.core;
  return Math.abs(p.x - c.x) < c.half && Math.abs(p.z - c.z) < c.half && p.y > c.floor - 0.5 && p.y < c.top;
}

/** How far from the nearest enemy people like to start: close enough to be back in a fight soon, too far to be shot at. */
const FRESH = [30, 46];

/**
 * A random pick among the three best spawn points: out of every enemy's sight and a short run from the nearest one.
 * The last two handed out are skipped, so that people arriving together do not land on each other.
 */
export function pickSpawn(enemies: THREE.Vector3[]): [number, number] {
  const free = current.spawns.filter((s) => !taken.includes(s));
  const cost = new Map<[number, number], number>();
  for (const s of free) {
    const eye = new THREE.Vector3(s[0], 1.6, s[1]);
    let near = Infinity;
    let seen = 0;
    for (const e of enemies) {
      const d = new THREE.Vector3(e.x - eye.x, e.y + 1.5 - eye.y, e.z - eye.z);
      const far = d.length();
      near = Math.min(near, far);
      if (rayWorld(eye, d.divideScalar(far || 1)) >= far) seen++;
    }
    const late = near === Infinity ? 0 : Math.max(0, near - FRESH[1]);
    cost.set(s, Math.max(0, FRESH[0] - near) * 4 + late + seen * 40 + Math.random() * 12);
  }
  const spot = free.sort((a, b) => cost.get(a)! - cost.get(b)!)[Math.floor(Math.random() * 3)];
  taken = [spot, ...taken].slice(0, 2);
  return spot;
}

// ---- launch pads

/** Half the width of a launch pad. */
export const PAD = 1.3;

/** The launch pad someone is standing on. */
export const padAt = (p: THREE.Vector3) =>
  current.pads.find(({ at }) => Math.abs(p.x - at[0]) < PAD && Math.abs(p.z - at[2]) < PAD && Math.abs(p.y - at[1]) < 0.1);

/**
 * Sets the speed that carries someone from here along the pad's arc, and says how many seconds the flight takes. Only
 * gravity may act on them until then. "dt" is the frame time, so that slow computers land in the same place.
 */
export function launch(pad: Pad, p: THREE.Vector3, v: THREE.Vector3, dt = 0): number {
  const [x, y, z] = pad.to;
  const up = Math.sqrt(2 * GRAVITY * (pad.apex - p.y));
  const seconds = up / GRAVITY + Math.sqrt((2 * (pad.apex - y)) / GRAVITY);
  v.set((x - p.x) / seconds, up + (GRAVITY * dt) / 2, (z - p.z) / seconds);
  return seconds;
}

/** Whether a body this wide at x, z has any of itself over or under a box, seen from above. With 0 it is the spot itself. */
export const over = (b: Box, x: number, z: number, half = 0) =>
  x + half > b.min.x && x - half < b.max.x && z + half > b.min.z && z - half < b.max.z && (b.round === null || beside(b.round, x, z).gap < half);
/** Whether a point is inside a box. */
export const holds = (b: Box, p: THREE.Vector3) => p.y > b.min.y && p.y < b.max.y && over(b, p.x, p.z);

function overlaps(p: THREE.Vector3, b: Box, { half, height }: Size) {
  return (
    p.x + half > b.min.x &&
    p.x - half < b.max.x &&
    p.y + height > b.min.y &&
    p.y < b.max.y &&
    p.z + half > b.min.z &&
    p.z - half < b.max.z
  );
}
/** The same for a round wall. The two are kept apart because the straight ones are tried so very often. */
const meets = (p: THREE.Vector3, b: Box, size: Size) => overlaps(p, b, size) && beside(b.round!, p.x, p.z).gap < size.half;

const EPS = 0.001;

/**
 * Wall touched during the last moveAndCollide call: its outward normal and the height of its top. "step" is how far
 * that call moved the character up, or down when negative, to follow stairs. "roof" is whether a head hit something.
 * A round wall can face any way, so its normal comes apart, as "rx" and "rz".
 */
export const contact = { wall: false, nx: 0, nz: 0, rx: 0, rz: 0, top: 0, step: 0, roof: false };

/** Whether there is something right under the middle of someone, at the height of their feet. */
const stands = (p: THREE.Vector3, boxes: Box[]) => boxes.some((b) => Math.abs(b.max.y - p.y) < 0.01 && over(b, p.x, p.z));

/** Lifts someone on the ground onto whatever low steps they just walked into. They may be standing on a round one. */
function stepUp(p: THREE.Vector3, boxes: Box[], size: Size, round: Box[]) {
  const from = p.y;
  let top = from;
  for (const b of boxes) if (overlaps(p, b, size)) top = Math.max(top, b.max.y);
  if (top === from || top - from > size.step) return;
  // High steps only from where it really stands: with just a toe on a crate, a mech would go straight on up the next one
  if (top - from > STEP_UP && from > EPS && !stands(p, boxes) && !stands(p, round)) return;
  p.y = top;
  if (boxes.some((b) => overlaps(p, b, size))) p.y = from;
  else contact.step += top - from;
}

/** How high the ground right under someone is, if it is within a step of their feet. */
function footing(p: THREE.Vector3, boxes: Box[], round: Box[], { half, step }: Size) {
  let top = p.y <= step ? 0 : -Infinity;
  for (const b of boxes) {
    if (b.max.y > p.y + EPS || b.max.y < p.y - step || b.max.y <= top) continue;
    if (p.x + half > b.min.x && p.x - half < b.max.x && p.z + half > b.min.z && p.z - half < b.max.z) top = b.max.y;
  }
  if (round !== NONE) for (const b of round) if (b.max.y <= p.y + EPS && b.max.y >= p.y - step && b.max.y > top && over(b, p.x, p.z, half)) top = b.max.y;
  return top;
}

/** Whether someone fits here, with their feet at `p`. */
export const roomAt = (p: THREE.Vector3, size = SIZES.marine) => {
  const cell = cellAt(p.z) * cells + cellAt(p.x);
  return !flats[cell].some((b) => overlaps(p, b, size)) && !rounds[cell].some((b) => meets(p, b, size));
};

const spot = new THREE.Vector3();
const way = new THREE.Vector3();
/**
 * The nearest place around `p` where a body this size fits, at most a step to the side and with nothing solid in between.
 * Undefined when there is none.
 */
export function fitNear(p: THREE.Vector3, size: Size): THREE.Vector3 | undefined {
  for (let r = 0; r < 1.5; r += 0.15)
    for (let i = 0; i < (r ? 16 : 1); i++) {
      const a = (i * Math.PI) / 8;
      spot.set(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r);
      const edge = current.half - size.half;
      if (Math.abs(spot.x) > edge || Math.abs(spot.z) > edge || !roomAt(spot, size)) continue;
      const clear = [0.3, 1, 1.7].every((h) => !r || rayWorld(way.copy(p).setY(p.y + h), new THREE.Vector3(Math.cos(a), 0, Math.sin(a))) > r);
      if (clear) return spot.clone();
    }
}

/** Whether there is ground to land on at most this far below someone's feet. */
export function groundWithin(p: THREE.Vector3, depth: number, { half } = SIZES.marine) {
  if (p.y <= depth) return true;
  const cell = cellAt(p.z) * cells + cellAt(p.x);
  return (
    flats[cell].some(
      (b) => b.max.y <= p.y + EPS && b.max.y >= p.y - depth && p.x + half > b.min.x && p.x - half < b.max.x && p.z + half > b.min.z && p.z - half < b.max.z,
    ) || rounds[cell].some((b) => b.max.y <= p.y + EPS && b.max.y >= p.y - depth && over(b, p.x, p.z, half))
  );
}

export interface Wall {
  nx: number;
  nz: number;
  /** distance from someone's side to it, and the height of its top */
  gap: number;
  top: number;
  /** which curve it is part of; 0 for a straight wall */
  curve: number;
}
/** Someone feeling ahead along a hollow curve gets this far into it. */
const INTO = 0.35;

/** The nearest wall within this distance of someone, at hip height unless told otherwise, and which way it faces. */
export function wallBeside(p: THREE.Vector3, within: number, { half, height } = SIZES.marine, up = height * 0.55): Wall | undefined {
  let best: Wall | undefined;
  let gap = within;
  const hip = p.y + up;
  const cell = cellAt(p.z) * cells + cellAt(p.x);
  for (const b of flats[cell]) {
    if (hip < b.min.y || hip > b.max.y) continue;
    if (p.z > b.min.z && p.z < b.max.z) {
      const west = b.min.x - p.x - half;
      const east = p.x - half - b.max.x;
      if (west > -EPS && west < gap) best = { nx: -1, nz: 0, gap: (gap = west), top: b.max.y, curve: 0 };
      if (east > -EPS && east < gap) best = { nx: 1, nz: 0, gap: (gap = east), top: b.max.y, curve: 0 };
    }
    if (p.x > b.min.x && p.x < b.max.x) {
      const north = b.min.z - p.z - half;
      const south = p.z - half - b.max.z;
      if (north > -EPS && north < gap) best = { nx: 0, nz: -1, gap: (gap = north), top: b.max.y, curve: 0 };
      if (south > -EPS && south < gap) best = { nx: 0, nz: 1, gap: (gap = south), top: b.max.y, curve: 0 };
    }
  }
  for (const b of rounds[cell]) {
    if (hip < b.min.y || hip > b.max.y) continue;
    const s = beside(b.round!, p.x, p.z);
    const far = s.gap - half;
    if (s.curve >= 0 && far > -INTO && far < gap) best = { nx: s.nx, nz: s.nz, gap: (gap = far), top: b.max.y, curve: s.curve };
  }
  // A wall goes on up through whatever stands on it, such as the edge of a roof
  if (best) {
    const x = p.x - best.nx * (half + best.gap + 0.1);
    const z = p.z - best.nz * (half + best.gap + 0.1);
    const above = boxesNear(p).filter((b) => over(b, x, z));
    for (let on = true; on; ) {
      const next = above.find((b) => b.max.y > best!.top + EPS && b.min.y <= best!.top + EPS);
      if ((on = !!next)) best.top = next!.max.y;
    }
  }
  return best;
}

/**
 * Moves `p` (feet position) by `v * dt`, resolving against the arena. Returns true when standing on something. `lift` is
 * how far below an edge feet may be in the air to still get onto it.
 */
export function moveAndCollide(p: THREE.Vector3, v: THREE.Vector3, dt: number, size = SIZES.marine, lift = STEP_UP): boolean {
  contact.wall = contact.roof = false;
  contact.nx = contact.nz = contact.rx = contact.rz = contact.step = 0;
  // Fast movers go in several short steps, so nobody passes through a wall or a floor
  const parts = Math.ceil((Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt) / (curved ? SHORT : 0.7)) || 1;
  let grounded = false;
  for (let i = 0; i < parts; i++) grounded = move(p, v, dt / parts, size, lift) || (grounded && v.y <= 0);
  return grounded;
}

/** How far one step goes where there are round walls: less than half a body, so its middle never gets into one. */
const SHORT = 0.27;

/** The most someone is moved aside to get round a corner, as a share of their half-width, and down to get under an edge. */
const ASIDE = 0.6;
const UNDER = 0.4;

/**
 * Gets someone past what only just stands in their way, at the speed they had: onto an edge their feet almost cleared,
 * under one their head almost did, or round a corner caught with a shoulder. Returns false when it is really in the way.
 */
function slip(p: THREE.Vector3, v: THREE.Vector3, along: 'x' | 'z', from: number, dt: number, boxes: Box[], size: Size, lift: number) {
  const other = along === 'x' ? 'z' : 'x';
  let top = -Infinity;
  let low = Infinity;
  let left = Infinity;
  let right = -Infinity;
  for (const b of boxes) {
    if (!overlaps(p, b, size)) continue;
    top = Math.max(top, b.max.y);
    low = Math.min(low, b.min.y);
    left = Math.min(left, b.min[other]);
    right = Math.max(right, b.max[other]);
  }
  const free = () => !boxes.some((b) => overlaps(p, b, size));
  const y = p.y;
  // Not onto the walls around the arena, which nobody gets over
  if (top - y <= lift && Math.abs(p[along]) + size.half <= current.half) {
    p.y = top;
    if (free()) {
      // The way up is paid for out of the jump, so nobody gets higher than they would have
      if (v.y > 0) v.y = Math.sqrt(Math.max(0, v.y * v.y - 2 * GRAVITY * (top - y)));
      contact.step += top - y;
      return true;
    }
    p.y = y;
  }
  if (lift && y + size.height - low <= size.height * UNDER) {
    p.y = low - size.height - EPS;
    if (p.y >= 0 && free()) {
      v.y = Math.min(0, v.y);
      contact.step += p.y - y;
      return true;
    }
    p.y = y;
  }
  const at = p[other];
  const back = at + size.half - left + EPS;
  const on = right - at + size.half + EPS;
  const way = back < on ? -1 : 1;
  const need = Math.min(back, on);
  const speed = Math.abs(v[along]);
  // Someone moving further into it means to go there
  if (need > size.half * ASIDE || v[other] * way < speed * -0.5) return false;
  p[other] = at + way * need;
  const clear = free();
  if (clear && need > speed * dt) {
    p[other] = at + way * speed * dt;
    p[along] = from;
    if (free()) return true;
  }
  if (clear && need <= speed * dt) return true;
  p[other] = at;
  return false;
}

/**
 * Settles someone who just moved against the round walls: up low steps, onto edges they almost cleared, and otherwise
 * straight out of the curve, which leaves the speed along it. `from` is where they were, which is free, for a corner
 * too tight to get out of; `was` is the height they had gone up by then.
 */
function bend(p: THREE.Vector3, v: THREE.Vector3, from: THREE.Vector3, was: number, cell: number, size: Size, walking: boolean, lift: number) {
  const all = around[cell];
  const free = () => !flats[cell].some((b) => overlaps(p, b, size)) && !rounds[cell].some((b) => meets(p, b, size));
  let steps = walking;
  for (let i = 0; i < 6; i++) {
    let top = -Infinity;
    let low = Infinity;
    let high = false;
    for (const b of rounds[cell]) {
      if (!meets(p, b, size)) continue;
      top = Math.max(top, b.max.y);
      low = Math.min(low, b.min.y);
      if (!steps || b.max.y - p.y > size.step) high = true;
    }
    if (top === -Infinity) {
      if (free()) return;
      // Pushed into a straight wall: back out of it the short way
      for (const b of flats[cell]) {
        if (!overlaps(p, b, size)) continue;
        const x = p.x < (b.min.x + b.max.x) / 2 ? b.min.x - size.half - EPS - p.x : b.max.x + size.half + EPS - p.x;
        const z = p.z < (b.min.z + b.max.z) / 2 ? b.min.z - size.half - EPS - p.z : b.max.z + size.half + EPS - p.z;
        contact.wall = true;
        contact.top = b.max.y;
        if (Math.abs(x) < Math.abs(z)) {
          p.x += x;
          contact.nx = Math.sign(x);
          if (v.x * x < 0) v.x = 0;
        } else {
          p.z += z;
          contact.nz = Math.sign(z);
          if (v.z * z < 0) v.z = 0;
        }
      }
      continue;
    }
    const y = p.y;
    if (!high) {
      if (top - y <= STEP_UP || y <= EPS || stands(p, all)) {
        p.y = top;
        if (free()) {
          contact.step += top - y;
          return;
        }
        p.y = y;
      }
      steps = false;
      continue;
    }
    if (!walking && top - y <= lift) {
      p.y = top;
      if (free()) {
        if (v.y > 0) v.y = Math.sqrt(Math.max(0, v.y * v.y - 2 * GRAVITY * (top - y)));
        contact.step += top - y;
        return;
      }
      p.y = y;
    }
    if (lift && y + size.height - low <= size.height * UNDER) {
      p.y = low - size.height - EPS;
      if (p.y >= 0 && free()) {
        v.y = Math.min(0, v.y);
        contact.step += p.y - y;
        return;
      }
      p.y = y;
    }
    for (const b of rounds[cell]) {
      if ((steps && b.max.y - p.y <= size.step) || !meets(p, b, size)) continue;
      const { gap, nx, nz } = beside(b.round!, p.x, p.z);
      p.x += nx * (size.half - gap + EPS);
      p.z += nz * (size.half - gap + EPS);
      const into = v.x * nx + v.z * nz;
      if (into < 0) (v.x -= nx * into), (v.z -= nz * into);
      contact.wall = true;
      contact.top = b.max.y;
      contact.rx = nx;
      contact.rz = nz;
    }
  }
  if (Math.hypot(p.x - from.x, p.z - from.z) < size.half && free()) return;
  p.copy(from);
  contact.step = was;
  v.x = v.z = 0;
}

/** Stops someone on top of what they fell onto, or under what their head hit. Returns whether they stand on it. */
function rest(p: THREE.Vector3, v: THREE.Vector3, b: Box, from: number, falling: boolean, size: Size) {
  v.y = 0;
  if (falling) p.y = b.max.y;
  else {
    // Never lower than it was, or a head already at the ceiling would push the feet into the floor
    p.y = Math.max(from, b.min.y - size.height - EPS);
    contact.roof = true;
  }
  return falling;
}

const before = new THREE.Vector3();
function move(p: THREE.Vector3, v: THREE.Vector3, dt: number, size: Size, most: number): boolean {
  const cell = cellAt(p.z) * cells + cellAt(p.x);
  // Straight walls one direction at a time. Round ones have their turn after both
  const boxes = flats[cell];
  const round = rounds[cell];
  const was = contact.step;
  if (round !== NONE) before.copy(p);
  // Which way each push goes is settled before the first box stops the movement, or a second box would push back through
  const east = v.x > 0;
  const south = v.z > 0;
  const falling = v.y <= 0;
  const walking = falling && p.y - footing(p, boxes, round, size) <= EPS;
  const lift = walking ? 0 : most;
  const hit = (b: Box) => overlaps(p, b, size);
  const wasX = p.x;
  p.x += v.x * dt;
  if (walking) stepUp(p, boxes, size, round);
  if (boxes.some(hit) && !slip(p, v, 'x', wasX, dt, boxes, size, lift)) for (const b of boxes) {
    if (overlaps(p, b, size)) {
      contact.wall = true;
      contact.nx = east ? -1 : 1;
      contact.top = b.max.y;
      p.x = east ? b.min.x - size.half - EPS : b.max.x + size.half + EPS;
      v.x = 0;
    }
  }
  const wasZ = p.z;
  p.z += v.z * dt;
  if (walking) stepUp(p, boxes, size, round);
  if (boxes.some(hit) && !slip(p, v, 'z', wasZ, dt, boxes, size, lift)) for (const b of boxes) {
    if (overlaps(p, b, size)) {
      contact.wall = true;
      contact.nz = south ? -1 : 1;
      contact.top = b.max.y;
      p.z = south ? b.min.z - size.half - EPS : b.max.z + size.half + EPS;
      v.z = 0;
    }
  }
  if (round !== NONE) bend(p, v, before, was, cell, size, walking, lift);
  // The arena edge carries on above the walls, so flying suits cannot leave
  const edge = current.half - size.half;
  if (Math.abs(p.x) > edge) {
    p.x = Math.sign(p.x) * edge;
    contact.nx = -Math.sign(p.x);
    v.x = 0;
  }
  if (Math.abs(p.z) > edge) {
    p.z = Math.sign(p.z) * edge;
    contact.nz = -Math.sign(p.z);
    v.z = 0;
  }
  let grounded = false;
  if (walking) {
    // Follow stairs down instead of flying off each one
    const ground = footing(p, boxes, round, size);
    if (ground < p.y - EPS && ground > -Infinity) {
      contact.step += ground - p.y;
      p.y = ground;
    }
  }
  const from = p.y;
  p.y += v.y * dt;
  for (const b of boxes) if (overlaps(p, b, size)) grounded = rest(p, v, b, from, falling, size) || grounded;
  if (round !== NONE) for (const b of round) if (meets(p, b, size)) grounded = rest(p, v, b, from, falling, size) || grounded;
  if (p.y <= 0) {
    p.y = 0;
    if (v.y < 0) v.y = 0;
    grounded = true;
  }
  if (p.y > current.ceiling) {
    p.y = current.ceiling;
    contact.roof = true;
    if (v.y > 0) v.y = 0;
  }
  return grounded;
}

/** Ray vs axis-aligned box. Returns the entry distance, or Infinity when missed. */
export function rayBox(
  o: THREE.Vector3,
  d: THREE.Vector3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number {
  let tmin = 0;
  let tmax = Infinity;
  const os = [o.x, o.y, o.z];
  const ds = [d.x, d.y, d.z];
  const mins = [minX, minY, minZ];
  const maxs = [maxX, maxY, maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ds[i]) < 1e-8) {
      if (os[i] < mins[i] || os[i] > maxs[i]) return Infinity;
    } else {
      let t1 = (mins[i] - os[i]) / ds[i];
      let t2 = (maxs[i] - os[i]) / ds[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

/** Nearest hit distance against the floor and all boxes, or Infinity. */
export function rayWorld(o: THREE.Vector3, d: THREE.Vector3): number {
  let best = Infinity;
  if (d.y < -1e-8 && o.y > 0) best = -o.y / d.y;
  if (++rays === 0xffffffff) {
    rays = 1;
    rayed.fill(0);
  }
  // Walk the squares under the ray, nearest first, and stop once the next one is beyond the best hit
  const edge = -current.half - 4;
  let x = cellAt(o.x);
  let z = cellAt(o.z);
  const sx = d.x > 0 ? 1 : -1;
  const sz = d.z > 0 ? 1 : -1;
  const ix = 1 / d.x;
  const iy = 1 / d.y;
  const iz = 1 / d.z;
  let tx = Math.abs(d.x) < 1e-9 ? Infinity : (edge + (x + (sx > 0 ? 1 : 0)) * CELL - o.x) * ix;
  let tz = Math.abs(d.z) < 1e-9 ? Infinity : (edge + (z + (sz > 0 ? 1 : 0)) * CELL - o.z) * iz;
  const dtx = Math.abs(CELL * ix);
  const dtz = Math.abs(CELL * iz);
  for (;;) {
    for (const i of crossed[z * cells + x]) {
      if (rayed[i] === rays) continue;
      rayed[i] = rays;
      const { min, max } = boxes[i];
      let near = 0;
      let far = best;
      // A side the ray runs along gives infinities, or NaN right on its edge, which Math.min and max would spread
      let a = (min.x - o.x) * ix;
      let c = (max.x - o.x) * ix;
      if (a > c) [a, c] = [c, a];
      if (a > near) near = a;
      if (c < far) far = c;
      a = (min.y - o.y) * iy;
      c = (max.y - o.y) * iy;
      if (a > c) [a, c] = [c, a];
      if (a > near) near = a;
      if (c < far) far = c;
      a = (min.z - o.z) * iz;
      c = (max.z - o.z) * iz;
      if (a > c) [a, c] = [c, a];
      if (a > near) near = a;
      if (c < far) far = c;
      if (near <= far && near < best) best = near;
    }
    if (curved) for (const i of arched[z * cells + x]) {
      if (rayed[i] === rays) continue;
      rayed[i] = rays;
      const b = boxes[i];
      best = Math.min(best, rayRound(o, d, b.round!, b.min.y, b.max.y, best));
    }
    const next = Math.min(tx, tz);
    if (next >= best || next === Infinity) return best;
    if (tx < tz) {
      x += sx;
      tx += dtx;
      if (x < 0 || x >= cells) return best;
    } else {
      z += sz;
      tz += dtz;
      if (z < 0 || z >= cells) return best;
    }
  }
}
