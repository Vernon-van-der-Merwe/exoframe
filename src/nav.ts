import * as THREE from 'three';
import { launch, over, PAD, boxes, current, rayWorld, type Box } from './world.ts';
import type { Start } from './maps/kit.ts';
import { SIZES, type Size, type SuitId } from './suits.ts';

/**
 * Walkable map for bots. The arena is a 1 m grid where each cell can hold several standing heights
 * (floor, crate, stair, roof), linked wherever a character can walk, hop up, drop down or ride a launch pad.
 */

/** Highest step a bot can hop up. */
const STEP = 1.3;

/**
 * Some areas cost more to cross than others, and which ones changes every so often. Without this every bot takes the
 * one shortest way and the rest of the arena stays empty.
 */
const AREA = 7;
const LEVEL = 3.5;
const DETOUR = 1.5;
const RESHUFFLE = 60;

/** Leans the search towards the goal. The changing costs make a perfectly shortest way pointless. */
const EAGER = 1.35;
/** Mechs reach most roofs only by flying, so their search ends when this many more spots got it no nearer. */
const ENOUGH = 2500;

/** Where someone who starts looks: this many metres along their way, for this much room ahead at most, and how much the way counts against room. */
const WALK = 5;
const ROOM = 12;
const PULL = 3;

const points = (nx: Int16Array, ny: Float32Array, nz: Int16Array, way: number[]) => way.map((i) => new THREE.Vector3(nx[i], ny[i], nz[i]));

// Binary heap of spots still to visit, lowest total first
let heapF = new Float32Array(1024);
let heapI = new Int32Array(1024);
let waiting = 0;

function push(f: number, i: number) {
  if (waiting === heapF.length) {
    const [a, b] = [heapF, heapI];
    heapF = new Float32Array(waiting * 2);
    heapI = new Int32Array(waiting * 2);
    heapF.set(a);
    heapI.set(b);
  }
  let k = waiting++;
  while (k > 0) {
    const parent = (k - 1) >> 1;
    if (heapF[parent] <= f) break;
    heapF[k] = heapF[parent];
    heapI[k] = heapI[parent];
    k = parent;
  }
  heapF[k] = f;
  heapI[k] = i;
}

function pop() {
  const top = heapI[0];
  const f = heapF[--waiting];
  const i = heapI[waiting];
  let k = 0;
  for (;;) {
    let c = k * 2 + 1;
    if (c >= waiting) break;
    if (c + 1 < waiting && heapF[c + 1] < heapF[c]) c++;
    if (heapF[c] >= f) break;
    heapF[k] = heapF[c];
    heapI[k] = heapI[c];
    k = c;
  }
  heapF[k] = f;
  heapI[k] = i;
  return top;
}

/** The arena as walked by someone of this size. Mechs also count as able to get anywhere under the open sky. */
function grid(size: Size, flies: boolean) {
  let R = 0;
  let SIZE = 1;
  let built = '';

  // One entry per standing spot. The spots of cell c are first[c] up to first[c + 1]
  let nx = new Int16Array();
  let ny = new Float32Array();
  let nz = new Int16Array();
  let first = new Int32Array();
  /** Which area a spot is in, for the changing costs below. */
  let area = new Uint8Array();
  /** Whether it can be walked to from a spawn. For a mech, which can fly, whether it can get out from under the open sky to here. */
  let open = new Uint8Array();
  /** For a mech, whether it can fly here from under the open sky. */
  let flown = new Uint8Array();
  /** Whether there is nothing above it. */
  let under = new Uint8Array();
  // The links out of spot i are from[i] up to from[i + 1]
  let from = new Int32Array();
  let links = new Int32Array();
  let costs = new Float32Array();

  let g = new Float32Array();
  let came = new Int32Array();
  let seen = new Int32Array();
  let run = 0;
  /** how many ways bots asked for, which is what changes the costs now and then */
  let asked = 0;

  const cellOf = (x: number, z: number) => (z + R) * SIZE + (x + R);
  const inside = (x: number, z: number) => Math.abs(x) <= R && Math.abs(z) <= R;

  /** Boxes a character standing in each cell could touch, so a check does not go through the whole arena. */
  let near: Box[][] = [];

  /** Whether a character in this cell touches nothing, with their feet anywhere from y up to top. */
  function clear(c: number, y: number, top = y) {
    for (const b of near[c]) if (top + size.height > b.min.y && y + 0.01 < b.max.y) return false;
    return true;
  }

  const mood = new Float32Array(211);

  /** Maps out the loaded arena. */
  function build() {
    built = current.id;
    R = Math.floor(current.half) - 1;
    SIZE = R * 2 + 1;
    near = Array.from({ length: SIZE * SIZE }, () => []);
    const r = size.half - 0.001;
    for (const b of boxes) {
      for (let z = Math.max(-R, Math.ceil(b.min.z - r)); z <= Math.min(R, b.max.z + r); z++) {
        for (let x = Math.max(-R, Math.ceil(b.min.x - r)); x <= Math.min(R, b.max.x + r); x++) if (!b.round || over(b, x, z, r)) near[cellOf(x, z)].push(b);
      }
    }

    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    first = new Int32Array(SIZE * SIZE + 1);
    for (let z = -R; z <= R; z++) {
      for (let x = -R; x <= R; x++) {
        const c = cellOf(x, z);
        const levels = new Set([0]);
        for (const b of near[c]) if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && (!b.round || over(b, x, z))) levels.add(b.max.y);
        for (const y of levels) {
          if (y > current.ceiling - 2 || !clear(c, y)) continue;
          xs.push(x);
          ys.push(y);
          zs.push(z);
        }
        first[c + 1] = xs.length;
      }
    }
    const n = xs.length;
    nx = Int16Array.from(xs);
    ny = Float32Array.from(ys);
    nz = Int16Array.from(zs);
    area = Uint8Array.from(xs, (x, i) => (Math.floor((x + R) / AREA) * 31 + Math.floor((zs[i] + R) / AREA) * 17 + Math.floor(ys[i] / LEVEL) * 7) % mood.length);

    // Someone standing on a pad has no choice but to fly
    const pads = new Map<number, [number, number]>();
    const v = new THREE.Vector3();
    for (const pad of current.pads) {
      const to = at(...pad.to);
      for (let x = Math.ceil(pad.at[0] - PAD); x <= pad.at[0] + PAD; x++) {
        for (let z = Math.ceil(pad.at[2] - PAD); z <= pad.at[2] + PAD; z++) {
          const i = at(x, pad.at[1], z);
          if (i >= 0 && to >= 0) pads.set(i, [to, launch(pad, new THREE.Vector3(x, pad.at[1], z), v) * 9]);
        }
      }
    }

    from = new Int32Array(n + 1);
    const out: number[] = [];
    const cost: number[] = [];
    for (let i = 0; i < n; i++) {
      const c = cellOf(nx[i], nz[i]);
      const fly = pads.get(i);
      if (fly) {
        out.push(fly[0]);
        cost.push(fly[1]);
      }
      for (let dx = -1; dx <= 1 && !fly; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if ((!dx && !dz) || !inside(nx[i] + dx, nz[i] + dz)) continue;
          const diagonal = dx !== 0 && dz !== 0;
          const to = cellOf(nx[i] + dx, nz[i] + dz);
          for (let j = first[to]; j < first[to + 1]; j++) {
            const up = ny[j] - ny[i];
            if (up > STEP) continue;
            // Cut corners only on open, level ground
            if (diagonal && (Math.abs(up) > 0.3 || !level(nx[i] + dx, nz[i], ny[i]) || !level(nx[i], nz[i] + dz, ny[i]))) continue;
            if (up > 0.05 && !clear(c, ny[j])) continue;
            // Nothing in the way of the drop, such as a floor in between
            if (up < -0.05 && !clear(to, ny[j], ny[i])) continue;
            out.push(j);
            cost.push((diagonal ? 1.41 : 1) + Math.max(0, up));
          }
        }
      }
      from[i + 1] = out.length;
    }
    links = Int32Array.from(out);
    costs = Float32Array.from(cost);
    const sky: number[] = [];
    if (flies) for (let i = 0; i < n; i++) if (clear(cellOf(nx[i], nz[i]), ny[i], current.ceiling)) sky.push(i);
    flown = new Uint8Array(n);
    under = new Uint8Array(n);
    for (const i of sky) flown[i] = under[i] = 1;
    const air = [...sky];
    for (const i of air) {
      const c = cellOf(nx[i], nz[i]);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!inside(nx[i] + dx, nz[i] + dz)) continue;
        const to = cellOf(nx[i] + dx, nz[i] + dz);
        for (let j = first[to]; j < first[to + 1]; j++) {
          if (flown[j] || !(ny[j] > ny[i] ? clear(c, ny[i], ny[j]) : clear(to, ny[j], ny[i]))) continue;
          flown[j] = 1;
          air.push(j);
        }
        // Over the top of something thin, with no room to stand between it and the ground beside it
        if (!inside(nx[i] + dx * 2, nz[i] + dz * 2)) continue;
        const on = cellOf(nx[i] + dx * 2, nz[i] + dz * 2);
        for (let j = first[on]; j < first[on + 1]; j++) {
          const top = Math.max(ny[i], ny[j]);
          if (flown[j] || !clear(c, ny[i], top) || !clear(to, top) || !clear(on, ny[j], top)) continue;
          flown[j] = 1;
          air.push(j);
        }
      }
    }
    near = [];

    open = new Uint8Array(n);
    const [sx, sz, sy = 0] = current.spawns[0];
    const todo = flies ? sky : [at(Math.round(sx), sy, Math.round(sz))];
    for (const i of todo) open[i] = 1;
    for (const i of todo) {
      for (let k = from[i]; k < from[i + 1]; k++) {
        if (open[links[k]]) continue;
        open[links[k]] = 1;
        todo.push(links[k]);
      }
    }

    g = new Float32Array(n);
    came = new Int32Array(n);
    seen = new Int32Array(n);
    run = asked = 0;
  }

  /** The spot in this cell at this height, or -1. */
  function at(x: number, y: number, z: number) {
    const c = cellOf(Math.round(x), Math.round(z));
    for (let i = first[c]; i < first[c + 1]; i++) if (Math.abs(ny[i] - y) < 0.3) return i;
    return -1;
  }
  const level = (x: number, z: number, y: number) => at(x, y, z) >= 0;

  /** The spot closest to a point, favouring one at or below it. Goals have to be somewhere a bot can get to. */
  function nearest(p: THREE.Vector3, goal = false): number {
    const cx = Math.round(p.x);
    const cz = Math.round(p.z);
    let best = -1;
    let bestD = Infinity;
    let found = false;
    // Keep looking further out while all there is lies overhead, such as the roof of the tunnel someone is in
    for (let r = 0; r <= (goal ? 12 : 4) && !found; r++) {
      // Someone hugging a wall over a cellar stands a metre from the next spot on their own floor: look there as well
      found = bestD < 20;
      for (let x = cx - r; x <= cx + r; x++) {
        for (let z = cz - r; z <= cz + r; z++) {
          if (!inside(x, z) || Math.max(Math.abs(x - cx), Math.abs(z - cz)) !== r) continue;
          const c = cellOf(x, z);
          for (let i = first[c]; i < first[c + 1]; i++) {
            if (goal && !open[i]) continue;
            const dy = p.y - ny[i];
            const d = Math.hypot(p.x - x, p.z - z) + (dy < -0.6 ? 20 - dy : Math.min(19, Math.abs(dy) * 0.5));
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
        }
      }
      if (bestD < 20 && p.y - ny[best] <= STEP) break;
    }
    return best;
  }

  /** Ways found lately. Bots ask again every second while walking, so most questions are answered by the last answer. */
  let known: { goal: number; way: number[] }[] = [];


  /**
   * Waypoints from one place to another. If the goal cannot be walked to, leads as close as possible. `plain` is the
   * shortest way every time, without the detours that keep bots from all taking the same one.
   */
  function find(start: THREE.Vector3, end: THREE.Vector3, plain = false): THREE.Vector3[] {
    if (built !== current.id) build();
    const a = nearest(start);
    const goal = nearest(end, true);
    if (a < 0 || goal < 0) return [];
    run++;
    if (!plain && asked++ % RESHUFFLE === 0) {
      for (let i = 0; i < mood.length; i++) mood[i] = 1 + Math.random() * DETOUR;
      known = [];
    }
    for (const k of plain ? [] : known) {
      if (k.goal !== goal) continue;
      const i = k.way.indexOf(a);
      if (i >= 0) return points(nx, ny, nz, k.way.slice(i));
    }
    const h = (i: number) => (Math.hypot(nx[i] - nx[goal], nz[i] - nz[goal]) + Math.abs(ny[i] - ny[goal])) * EAGER;
    waiting = 0;
    push(h(a), a);
    g[a] = 0;
    came[a] = -1;
    seen[a] = run;
    let best = a;
    let bestH = h(a);
    let idle = 0;
    while (waiting) {
      const f = heapF[0];
      const i = pop();
      const hi = h(i);
      if (f > g[i] + hi + 0.01) continue;
      if (hi < bestH) {
        idle = 0;
        bestH = hi;
        best = i;
      }
      if (i === goal || (flies && ++idle > ENOUGH)) break;
      for (let k = from[i]; k < from[i + 1]; k++) {
        const j = links[k];
        const cost = g[i] + costs[k] * (plain ? 1 : mood[area[j]]);
        if (seen[j] === run && cost >= g[j]) continue;
        seen[j] = run;
        g[j] = cost;
        came[j] = i;
        push(cost + h(j), j);
      }
    }
    const way: number[] = [];
    for (let i = best; i >= 0; i = came[i]) way.push(i);
    way.reverse();
    if (!plain) known.unshift({ goal, way });
    if (known.length > 16) known.pop();
    return points(nx, ny, nz, way);
  }

  /** The way on foot to the nearest spot with open sky above, for a mech that has to fly out of somewhere. */
  function toSky(start: THREE.Vector3): THREE.Vector3[] {
    if (built !== current.id) build();
    const a = nearest(start);
    if (a < 0) return [];
    run++;
    seen[a] = run;
    came[a] = -1;
    const todo = [a];
    for (const i of todo) {
      if (under[i]) {
        const way: number[] = [];
        for (let k = i; k >= 0; k = came[k]) way.push(k);
        return points(nx, ny, nz, way.reverse());
      }
      for (let k = from[i]; k < from[i + 1]; k++) {
        if (seen[links[k]] === run) continue;
        seen[links[k]] = run;
        came[links[k]] = i;
        todo.push(links[k]);
      }
    }
    return [];
  }

  /** Whether there is a standing spot right here that is not shut in. */
  function fits(p: THREE.Vector3) {
    if (built !== current.id) build();
    const x = Math.round(p.x);
    const z = Math.round(p.z);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!inside(x + dx, z + dz)) continue;
        const c = cellOf(x + dx, z + dz);
        for (let i = first[c]; i < first[c + 1]; i++) if (open[i] && Math.abs(ny[i] - p.y) < 0.6) return true;
      }
    return false;
  }

  /** Whether someone at this place, on the ground or in the air, can get out under the open sky. */
  function outside(p: THREE.Vector3) {
    if (built !== current.id) build();
    // All of the body, or a gap in a roof too narrow to leave by would count as open sky
    const r = size.half;
    if (!boxes.some((b) => b.max.y > p.y + 1 && over(b, p.x, p.z, r))) return true;
    // Under something: there has to be a way out from the ground right below, on this side of any wall
    const x = Math.round(p.x);
    const z = Math.round(p.z);
    const eye = p.clone().setY(p.y + 1);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!inside(x + dx, z + dz)) continue;
        const c = cellOf(x + dx, z + dz);
        for (let i = first[c]; i < first[c + 1]; i++) {
          if (!flown[i] || ny[i] > p.y + 0.6) continue;
          const d = new THREE.Vector3(nx[i], ny[i] + 1, nz[i]).sub(eye);
          const far = d.length();
          if (far < 0.01 || rayWorld(eye, d.divideScalar(far)) >= far) return true;
        }
      }
    return false;
  }

  return { find, toSky, fits, outside };
}

/** Mechs share the grid of the biggest, so any of them can follow any way through it. */
const feet = grid(SIZES.marine, false);
const mechs = grid(SIZES.bastion, true);

/** Waypoints from one place to another. If the goal cannot be walked to, leads as close as possible. */
export const findPath = (start: THREE.Vector3, end: THREE.Vector3, suit: SuitId = 'marine') => (suit === 'marine' ? feet : mechs).find(start, end);
/** How far someone sees and can walk from here, looking this way: over what is knee high, and with a little room to each side. */
export function openAhead([x, z, foot = 0]: Readonly<Start>, yaw: number) {
  let far = Infinity;
  for (const y of [0.5, 1.6])
    for (const off of [-0.25, -0.12, 0, 0.12, 0.25]) far = Math.min(far, rayWorld(new THREE.Vector3(x, foot + y, z), new THREE.Vector3(-Math.sin(yaw + off), 0, -Math.cos(yaw + off))));
  return far;
}

const looks = new WeakMap<object, number>();
/** Which way to look when starting at this place: into the open, as near as can be to the way to the core. */
export function lookFrom(spot: Readonly<Start>) {
  let look = looks.get(spot);
  if (look !== undefined) return look;
  const at = new THREE.Vector3(spot[0], spot[2] ?? 0, spot[1]);
  const way = feet.find(at, new THREE.Vector3(...current.core.spots[0]), true).find((p) => Math.hypot(p.x - at.x, p.z - at.z) > WALK) ?? new THREE.Vector3();
  const out = Math.atan2(at.x - way.x, at.z - way.z);
  let best = -Infinity;
  look = out;
  for (let i = 0; i < 48; i++) {
    const yaw = out + (i * Math.PI) / 24;
    const worth = Math.min(openAhead(spot, yaw), ROOM) + PULL * Math.cos(yaw - out);
    if (worth > best) (best = worth), (look = yaw);
  }
  look = Math.atan2(Math.sin(look), Math.cos(look));
  looks.set(spot, look);
  return look;
}

/** The way for a mech to the nearest place it can take off from. */
export const pathToSky = (start: THREE.Vector3) => mechs.toSky(start);
/** Whether a mech can stand here, and get here from outside. */
export const mechFits = (p: THREE.Vector3) => mechs.fits(p);
/** Whether a mech here is in the open, or can walk there. */
export const mechOutside = (p: THREE.Vector3) => mechs.outside(p);
