import * as THREE from 'three';
import { PH, PR, boxes, current } from './world.ts';

/**
 * Walkable map for bots. The arena is a 1 m grid where each cell can hold several standing heights
 * (floor, crate, stair, roof), linked wherever a character can walk, hop up or drop down.
 */

let R = 0;
let SIZE = 1;
let built = '';
/** Highest step a bot can hop up. */
const STEP = 1.3;

let nx: number[] = [];
let ny: number[] = [];
let nz: number[] = [];
let cells: number[][] = [];
let links: number[][] = [];
let costs: number[][] = [];
let g = new Float32Array();
let came = new Int32Array();
let seen = new Int32Array();
let run = 0;

const cellOf = (x: number, z: number) => (z + R) * SIZE + (x + R);
const inside = (x: number, z: number) => Math.abs(x) <= R && Math.abs(z) <= R;

/** Whether a character standing at this height in this spot touches nothing. */
function clear(x: number, z: number, y: number) {
  const r = PR - 0.001;
  return !boxes.some(
    (b) =>
      x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z && y + PH > b.min.y && y + 0.01 < b.max.y,
  );
}

/** Maps out the loaded arena. */
function build() {
  built = current.id;
  R = Math.floor(current.half) - 1;
  SIZE = R * 2 + 1;
  [nx, ny, nz, links, costs] = [[], [], [], [], []];
  cells = Array.from({ length: SIZE * SIZE }, () => []);

  for (let z = -R; z <= R; z++) {
    for (let x = -R; x <= R; x++) {
      const levels = new Set([0]);
      for (const b of boxes) if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) levels.add(b.max.y);
      for (const y of levels) {
        if (!clear(x, z, y)) continue;
        cells[cellOf(x, z)].push(nx.length);
        nx.push(x);
        ny.push(y);
        nz.push(z);
      }
    }
  }

  for (let i = 0; i < nx.length; i++) {
    const out: number[] = [];
    const cost: number[] = [];
    const flatAt = (x: number, z: number) => cells[cellOf(x, z)].some((j) => Math.abs(ny[j] - ny[i]) < 0.3);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if ((!dx && !dz) || !inside(nx[i] + dx, nz[i] + dz)) continue;
        const diagonal = dx !== 0 && dz !== 0;
        for (const j of cells[cellOf(nx[i] + dx, nz[i] + dz)]) {
          const up = ny[j] - ny[i];
          if (up > STEP) continue;
          // Cut corners only on open, level ground
          if (diagonal && (Math.abs(up) > 0.3 || !flatAt(nx[i] + dx, nz[i]) || !flatAt(nx[i], nz[i] + dz))) continue;
          if (up > 0.05 && !clear(nx[i], nz[i], ny[j])) continue;
          if (up < -0.05 && !clear(nx[j], nz[j], ny[i])) continue;
          out.push(j);
          cost.push((diagonal ? 1.41 : 1) + Math.max(0, up));
        }
      }
    }
    links.push(out);
    costs.push(cost);
  }

  g = new Float32Array(nx.length);
  came = new Int32Array(nx.length);
  seen = new Int32Array(nx.length);
  run = 0;
}

/** The node closest to a point, favouring one at or below it. */
function nearest(p: THREE.Vector3): number {
  const cx = Math.round(p.x);
  const cz = Math.round(p.z);
  let best = -1;
  let bestD = Infinity;
  for (let r = 0; r <= 4 && best < 0; r++) {
    for (let x = cx - r; x <= cx + r; x++) {
      for (let z = cz - r; z <= cz + r; z++) {
        if (!inside(x, z)) continue;
        for (const i of cells[cellOf(x, z)]) {
          const dy = p.y - ny[i];
          const d = Math.hypot(p.x - x, p.z - z) + (dy < -0.6 ? 20 - dy : Math.abs(dy) * 0.5);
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

/** Waypoints from one place to another. If the goal cannot be walked to, leads as close as possible. */
export function findPath(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
  if (built !== current.id) build();
  const start = nearest(from);
  const goal = nearest(to);
  if (start < 0 || goal < 0) return [];
  run++;
  const h = (i: number) => Math.hypot(nx[i] - nx[goal], nz[i] - nz[goal]) + Math.abs(ny[i] - ny[goal]);
  // Binary heap of [priority, node]
  const heap: [number, number][] = [[h(start), start]];
  g[start] = 0;
  came[start] = -1;
  seen[start] = run;
  let best = start;
  let bestH = h(start);
  while (heap.length) {
    const [f, i] = heap[0];
    const tail = heap.pop()!;
    if (heap.length) {
      let k = 0;
      for (;;) {
        let c = k * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= tail[0]) break;
        heap[k] = heap[c];
        k = c;
      }
      heap[k] = tail;
    }
    if (f > g[i] + h(i) + 0.001) continue;
    if (h(i) < bestH) {
      bestH = h(i);
      best = i;
    }
    if (i === goal) break;
    for (let n = 0; n < links[i].length; n++) {
      const j = links[i][n];
      const cost = g[i] + costs[i][n];
      if (seen[j] === run && cost >= g[j]) continue;
      seen[j] = run;
      g[j] = cost;
      came[j] = i;
      const item: [number, number] = [cost + h(j), j];
      let k = heap.length;
      heap.push(item);
      while (k > 0) {
        const parent = (k - 1) >> 1;
        if (heap[parent][0] <= item[0]) break;
        heap[k] = heap[parent];
        k = parent;
      }
      heap[k] = item;
    }
  }
  const path: THREE.Vector3[] = [];
  for (let i = best; i >= 0; i = came[i]) path.push(new THREE.Vector3(nx[i], ny[i], nz[i]));
  return path.reverse();
}
