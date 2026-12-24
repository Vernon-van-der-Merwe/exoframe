/**
 * Ways through the building, for spies and for guards. Places are one metre apart, several above each other. Spies also
 * climb edges and walls, drop down, and use pipes, beams and lockers. Built once from the loaded map. Pure.
 */
import * as THREE from 'three';
import { boxesNear, current, roomAt } from '../world.ts';
import { heist } from './map.ts';
import { GUARD, SPY } from './numbers.ts';
import { climbFrom } from './walls.ts';
import type { Side } from './rules.ts';
import type { Size } from '../suits.ts';

export type Go = 'walk' | 'climb' | 'drop' | 'pipe' | 'locker' | 'wall';
export interface Edge {
  to: number;
  cost: number;
  go: Go;
  /** which pipe or locker, or which way the wall is, see WALLS */
  on: number;
}
export interface Node {
  x: number;
  y: number;
  z: number;
  /** only room to crouch, or to crawl */
  tight: boolean;
  duct: boolean;
  edges: Edge[];
}
export interface Nav {
  nodes: Node[];
  find: Map<number, number[]>;
}
/** The four ways a wall can be from someone who climbs it. */
export const WALLS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const key = (x: number, z: number) => (z + 64) * 128 + x + 64;
const p = new THREE.Vector3();
const EPS = 0.02;

/** Tops of everything at a spot, from low to high. */
function floors(x: number, z: number, half: number) {
  p.set(x, 0, z);
  const tops = [0];
  for (const b of boxesNear(p)) if (x + half > b.min.x && x - half < b.max.x && z + half > b.min.z && z - half < b.max.z) tops.push(b.max.y);
  return [...new Set(tops.map((t) => +t.toFixed(3)))].sort((a, b) => a - b);
}
const under = (x: number, z: number, y: number, size: Size) => Math.max(-Infinity, ...floors(x, z, size.half).filter((t) => t <= y + EPS));
const fits = (x: number, y: number, z: number, size: Size) => roomAt(p.set(x, y + EPS, z), size);

/** Walks in a straight line in small steps. Returns the height it ends at, or undefined when something is in the way. */
function walk(a: Node, x: number, z: number, size: Size, fall: number) {
  let y = a.y;
  let most = 0;
  const n = Math.ceil(Math.hypot(x - a.x, z - a.z) / 0.2);
  for (let i = 1; i <= n; i++) {
    const [px, pz] = [a.x + ((x - a.x) * i) / n, a.z + ((z - a.z) * i) / n];
    const top = under(px, pz, y + size.step, size);
    if (top < y - fall || !fits(px, Math.max(top, y > top + size.step ? y : top), pz, size)) return;
    most = Math.max(most, y - top);
    y = top;
  }
  return { y, most };
}

export function buildNav(side: Side): Nav {
  const size = side === 'guard' ? GUARD.size : SPY.low;
  const nodes: Node[] = [];
  const find = new Map<number, number[]>();
  const edge = Math.floor(current.half - size.half);
  for (let z = -edge; z <= edge; z++) for (let x = -edge; x <= edge; x++) {
    const here: number[] = [];
    for (const y of floors(x, z, size.half)) {
      if (y > 14.5 || !fits(x, y, z, size)) continue;
      const tight = side === 'spy' && !fits(x, y, z, SPY.tall);
      here.push(nodes.length);
      nodes.push({ x, y, z, tight, duct: tight && !fits(x, y, z, { ...SPY.low, height: 1.3 }) && ((y > 3.6 && y < 4.9) || (y > 8.6 && y < 9.9)), edges: [] });
    }
    if (here.length) find.set(key(x, z), here);
  }
  const at = (x: number, y: number, z: number) => (find.get(key(x, z)) ?? []).find((i) => Math.abs(nodes[i].y - y) < 0.06);
  nodes.forEach((a, i) => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [x, z] = [a.x + dx, a.z + dz];
      const len = Math.hypot(dx, dz);
      const to = walk(a, x, z, size, side === 'spy' ? 5.6 : size.step);
      const j = to && at(x, to.y, z);
      if (to && j !== undefined) {
        const drop = to.most > 0.6;
        // Straight into gaps, never across a corner
        if (len === 1 || (!drop && nodes[j].tight === a.tight)) a.edges.push({ to: j, cost: len + (drop ? 0.5 + to.most * 0.8 : 0) + Math.abs(to.y - a.y) * 0.3, go: drop ? 'drop' : 'walk', on: -1 });
      }
      if (side === 'guard' || len > 1) continue;
      // Up an edge in front, where there is room above to pull up
      for (const k of find.get(key(x, z)) ?? []) {
        const up = nodes[k].y - a.y;
        if (up <= size.step || up > 2.3 || !fits(a.x, a.y, a.z, { ...size, height: up + size.height })) continue;
        if (!fits(a.x + dx * 0.5, nodes[k].y, a.z + dz * 0.5, size) || (up > 1 && a.tight)) continue;
        a.edges.push({ to: k, cost: 2 + up, go: 'climb', on: -1 });
      }
    }
    void i;
  });
  const link = (a: number | undefined, b: number | undefined, cost: number, go: Go, on: number) => {
    if (a === undefined || b === undefined) return;
    nodes[a].edges.push({ to: b, cost, go, on });
    nodes[b].edges.push({ to: a, cost, go, on });
  };
  if (side === 'spy') {
    heist.pipes.forEach((q, on) => {
      const ends = [q.at, ...q.stops].map(([x, y, z]) => at(x, y, z));
      ends.forEach((a, i) => ends.slice(i + 1).forEach((b, k) => link(a, b, 2 + Math.abs((q.stops[i + k]?.[1] ?? 0) - (i ? q.stops[i - 1][1] : q.at[1])) * 1.5, 'pipe', on)));
    });
    // Up walls, where that leads somewhere no step or jump does
    const feet = new THREE.Vector3();
    nodes.forEach((a) => {
      if (a.tight) return;
      WALLS.forEach(([dx, dz], on) => {
        if (!fits(a.x, a.y, a.z, SPY.tall)) return;
        const way = climbFrom(feet.set(a.x, a.y + EPS, a.z), dx, dz);
        if (!way || way.to.y - a.y < 1.5) return;
        const land: Node = { x: way.to.x, y: under(way.to.x, way.to.z, way.to.y + 0.1, size), z: way.to.z, tight: false, duct: false, edges: [] };
        const near = [0, 1].flatMap((i) => [0, 1].map((k) => at(Math.floor(land.x) + i, land.y, Math.floor(land.z) + k))).filter((j) => j !== undefined)
          .sort((i, j) => Math.hypot(nodes[i].x - land.x, nodes[i].z - land.z) - Math.hypot(nodes[j].x - land.x, nodes[j].z - land.z))
          .find((j) => walk(land, nodes[j].x, nodes[j].z, size, 0.3));
        if (near === undefined || a.edges.some((e) => e.to === near)) return;
        a.edges.push({ to: near, cost: 3 + (nodes[near].y - a.y) * 1.7, go: 'wall', on });
      });
    });
    heist.lockers.forEach((l, on) => link(at(...l.sides[0]), at(...l.sides[1]), 5, 'locker', on));
  }
  return { nodes, find };
}

/** The place nearest to where someone is, on their own level when there is one. */
export function nodeAt({ nodes, find }: Nav, at: { x: number; y: number; z: number }, reach = 3): number {
  let best = -1;
  let least = Infinity;
  const [cx, cz] = [Math.round(at.x), Math.round(at.z)];
  for (let r = 0; r <= reach && (best < 0 || r < 4); r++)
    for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) !== r) continue;
      for (const i of find.get(key(x, z)) ?? []) {
        const n = nodes[i];
        const d = Math.hypot(n.x - at.x, n.z - at.z) + Math.abs(n.y - at.y) * 2.5;
        if (d < least) (least = d), (best = i);
      }
    }
  return best;
}

export interface Step {
  node: number;
  /** how to get there from the one before */
  go: Go;
  on: number;
}
/** What going along an edge costs somebody, on top of its length. Infinity closes it. */
export type Price = (to: Node, e: Edge) => number;

let cost = new Float32Array();
let from = new Int32Array();
let by: Edge[] = [];

/** The cheapest way from one place to the nearest of others, or undefined. The first step is where it starts. */
export function findWay(nav: Nav, start: number, goals: number[], price: Price = () => 0): Step[] | undefined {
  const { nodes } = nav;
  if (start < 0 || !goals.length) return;
  if (cost.length < nodes.length) (cost = new Float32Array(nodes.length)), (from = new Int32Array(nodes.length));
  cost.fill(Infinity);
  by = [];
  const goal = new Set(goals);
  const aim = nodes[goals[0]];
  const guess = (n: Node) => (goals.length > 1 ? 0 : Math.hypot(n.x - aim.x, n.z - aim.z) * 0.95);
  // A binary heap of places by cost so far and guess to go
  const heap: [number, number][] = [];
  const push = (v: [number, number]) => {
    let i = heap.push(v) - 1;
    while (i && heap[(i - 1) >> 1][0] > v[0]) (heap[i] = heap[(i - 1) >> 1]), (i = (i - 1) >> 1);
    heap[i] = v;
  };
  const pop = () => {
    const top = heap[0];
    const v = heap.pop()!;
    if (!heap.length) return top;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1;
      if (k >= heap.length) break;
      if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
      if (heap[k][0] >= v[0]) break;
      heap[i] = heap[k];
      i = k;
    }
    heap[i] = v;
    return top;
  };
  cost[start] = 0;
  from[start] = -1;
  push([guess(nodes[start]), start]);
  while (heap.length) {
    const [f, i] = pop();
    if (goal.has(i)) {
      const way: Step[] = [];
      for (let k = i; k >= 0; k = from[k]) way.unshift({ node: k, go: by[k]?.go ?? 'walk', on: by[k]?.on ?? -1 });
      return way;
    }
    if (f > cost[i] + guess(nodes[i]) + 0.01) continue;
    for (const e of nodes[i].edges) {
      const c = cost[i] + e.cost + Math.max(0, price(nodes[e.to], e));
      if (c >= cost[e.to] - 1e-4) continue;
      cost[e.to] = c;
      from[e.to] = i;
      by[e.to] = e;
      push([c + guess(nodes[e.to]), e.to]);
    }
  }
}
