import * as THREE from 'three';
import { launch, PAD, PH, PR, boxes, current, type Box } from './world.ts';

/**
 * Walkable map for bots. The arena is a 1 m grid where each cell can hold several standing heights
 * (floor, crate, stair, roof), linked wherever a character can walk, hop up, drop down or ride a launch pad.
 */

let R = 0;
let SIZE = 1;
let built = '';
/** Highest step a bot can hop up. */
const STEP = 1.3;

// One entry per standing spot. The spots of cell c are first[c] up to first[c + 1]
let nx = new Int16Array();
let ny = new Float32Array();
let nz = new Int16Array();
let first = new Int32Array();
/** Which area a spot is in, for the changing costs below. */
let area = new Uint8Array();
/** Whether it can be walked to from a spawn. */
let open = new Uint8Array();
// The links out of spot i are from[i] up to from[i + 1]
let from = new Int32Array();
let links = new Int32Array();
let costs = new Float32Array();

let g = new Float32Array();
let came = new Int32Array();
let seen = new Int32Array();
let run = 0;

const cellOf = (x: number, z: number) => (z + R) * SIZE + (x + R);
const inside = (x: number, z: number) => Math.abs(x) <= R && Math.abs(z) <= R;

/** Boxes a character standing in each cell could touch, so a check does not go through the whole arena. */
let near: Box[][] = [];

/** Whether a character in this cell touches nothing, with their feet anywhere from y up to top. */
function clear(c: number, y: number, top = y) {
  for (const b of near[c]) if (top + PH > b.min.y && y + 0.01 < b.max.y) return false;
  return true;
}

/**
 * Some areas cost more to cross than others, and which ones changes every so often. Without this every bot takes the
 * one shortest way and the rest of the arena stays empty.
 */
const AREA = 7;
const LEVEL = 3.5;
const DETOUR = 1.5;
const RESHUFFLE = 60;
const mood = new Float32Array(211);

/** Maps out the loaded arena. */
function build() {
  built = current.id;
  R = Math.floor(current.half) - 1;
  SIZE = R * 2 + 1;
  near = Array.from({ length: SIZE * SIZE }, () => []);
  const r = PR - 0.001;
  for (const b of boxes) {
    for (let z = Math.max(-R, Math.ceil(b.min.z - r)); z <= Math.min(R, b.max.z + r); z++) {
      for (let x = Math.max(-R, Math.ceil(b.min.x - r)); x <= Math.min(R, b.max.x + r); x++) near[cellOf(x, z)].push(b);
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
      for (const b of near[c]) if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) levels.add(b.max.y);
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
  near = [];

  open = new Uint8Array(n);
  const [sx, sz] = current.spawns[0];
  const todo = [at(Math.round(sx), 0, Math.round(sz))];
  open[todo[0]] = 1;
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
  run = 0;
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
  // Keep looking further out while all there is lies overhead, such as the roof of the tunnel someone is in
  for (let r = 0; r <= (goal ? 12 : 4) && bestD >= 20; r++) {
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
  }
  return best;
}

// Binary heap of spots still to visit, lowest total first
let heapF = new Float32Array(1024);
let heapI = new Int32Array(1024);
let size = 0;

function push(f: number, i: number) {
  if (size === heapF.length) {
    const [a, b] = [heapF, heapI];
    heapF = new Float32Array(size * 2);
    heapI = new Int32Array(size * 2);
    heapF.set(a);
    heapI.set(b);
  }
  let k = size++;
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
  const f = heapF[--size];
  const i = heapI[size];
  let k = 0;
  for (;;) {
    let c = k * 2 + 1;
    if (c >= size) break;
    if (c + 1 < size && heapF[c + 1] < heapF[c]) c++;
    if (heapF[c] >= f) break;
    heapF[k] = heapF[c];
    heapI[k] = heapI[c];
    k = c;
  }
  heapF[k] = f;
  heapI[k] = i;
  return top;
}

/** Ways found lately. Bots ask again every second while walking, so most questions are answered by the last answer. */
let known: { goal: number; way: number[] }[] = [];

/** Leans the search towards the goal. The changing costs make a perfectly shortest way pointless. */
const EAGER = 1.35;

/** Waypoints from one place to another. If the goal cannot be walked to, leads as close as possible. */
export function findPath(start: THREE.Vector3, end: THREE.Vector3): THREE.Vector3[] {
  if (built !== current.id) build();
  const a = nearest(start);
  const goal = nearest(end, true);
  if (a < 0 || goal < 0) return [];
  if (run++ % RESHUFFLE === 0) {
    for (let i = 0; i < mood.length; i++) mood[i] = 1 + Math.random() * DETOUR;
    known = [];
  }
  for (const k of known) {
    if (k.goal !== goal) continue;
    const i = k.way.indexOf(a);
    if (i >= 0) return points(k.way.slice(i));
  }
  const h = (i: number) => (Math.hypot(nx[i] - nx[goal], nz[i] - nz[goal]) + Math.abs(ny[i] - ny[goal])) * EAGER;
  size = 0;
  push(h(a), a);
  g[a] = 0;
  came[a] = -1;
  seen[a] = run;
  let best = a;
  let bestH = h(a);
  while (size) {
    const f = heapF[0];
    const i = pop();
    const hi = h(i);
    if (f > g[i] + hi + 0.01) continue;
    if (hi < bestH) {
      bestH = hi;
      best = i;
    }
    if (i === goal) break;
    for (let k = from[i]; k < from[i + 1]; k++) {
      const j = links[k];
      const cost = g[i] + costs[k] * mood[area[j]];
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
  known.unshift({ goal, way });
  if (known.length > 16) known.pop();
  return points(way);
}

const points = (way: number[]) => way.map((i) => new THREE.Vector3(nx[i], ny[i], nz[i]));
