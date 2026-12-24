/**
 * Which walls a spy can climb, and what is at the end of a climb: an edge, a window, the top of a fence, or a gutter to
 * swing round. Moving (move.ts) and finding ways (nav.ts) both ask here, so bots can do what people can and nothing else. Pure.
 */
import * as THREE from 'three';
import { SIZES, type Size } from '../suits.ts';
import { boxesNear, current, groundWithin, roomAt, wallBeside } from '../world.ts';
import { smoothAt } from './map.ts';
import { SPY } from './numbers.ts';

const HALF = SIZES.marine.half;
/** How far from a wall the middle of a climber is. */
export const OFF = HALF + 0.01;
/** The room somebody on a wall takes up: arms and knees bent, flat against it. */
export const FLAT: Size = { half: HALF, height: SPY.wall.tall, step: 0 };
const LOW = SPY.low;
const UPRIGHT: Size = { ...SPY.tall, half: HALF + 0.005 };
/** An opening does not have to be hit exactly: this far to the side it is still found. */
const ASIDE = [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45];

const spot = new THREE.Vector3();
const col = new THREE.Vector3();
const front = new THREE.Vector3();

/** Whether there is something solid behind the hands or feet, `h` above the feet of someone at `p`. */
function solid(p: THREE.Vector3, nx: number, nz: number, h: number, side = 0) {
  const [x, y, z] = [p.x - nx * (OFF + 0.05) - nz * side, p.y + h, p.z - nz * (OFF + 0.05) + nx * side];
  return boxesNear(p).some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && y > b.min.y && y < b.max.y);
}
/** Whether somebody at `p` can hold on to a wall that faces this way. */
export const holds = (p: THREE.Vector3, nx: number, nz: number) =>
  (solid(p, nx, nz, 1.1) || solid(p, nx, nz, 0.25)) && !smoothAt(p.x, p.y + 0.8, p.z, nx, nz);

export interface Hold {
  nx: number;
  nz: number;
  at: THREE.Vector3;
}
/** The wall in reach that this way leads into. 'smooth' when there is one, but nothing on it to hold on to. */
export function wallAhead(p: THREE.Vector3, dx: number, dz: number, within: number, steep = 0.8): Hold | 'smooth' | undefined {
  const wall = wallBeside(p, within, SIZES.marine, 1.1);
  if (!wall || -(wall.nx * dx + wall.nz * dz) < steep * Math.hypot(dx, dz)) return;
  const { nx, nz, gap } = wall;
  const at = p.clone().add(front.set(-nx * (gap - 0.01), 0, -nz * (gap - 0.01)));
  if (!roomAt(at, FLAT)) return;
  if (smoothAt(at.x, at.y + 0.8, at.z, nx, nz)) return 'smooth';
  return holds(at, nx, nz) ? { nx, nz, at } : undefined;
}

export interface Way {
  to: THREE.Vector3;
  /** places it goes through first */
  by: THREE.Vector3[];
}
/** The ground under a place, at most this far down. */
function ground(p: THREE.Vector3, depth: number, half: number) {
  let top = p.y <= depth ? 0 : -Infinity;
  for (const b of boxesNear(p)) if (b.max.y <= p.y + 0.01 && b.max.y >= p.y - depth && b.max.y > top && p.x + half > b.min.x && p.x - half < b.max.x && p.z + half > b.min.z && p.z - half < b.max.z) top = b.max.y;
  return top;
}

/** Over an edge in reach: onto a roof, in at a window, across a parapet or a fence. */
export function crest(p: THREE.Vector3, nx: number, nz: number, reach = 1.5): Way | undefined {
  // Quick answer for the middle of a wall
  if (ASIDE.slice(-2).concat(0).every((s) => solid(p, nx, nz, 0.5, s) && solid(p, nx, nz, 1, s) && solid(p, nx, nz, reach, s))) return;
  for (const side of ASIDE) {
    const [sx, sz] = [p.x - nz * side, p.z + nx * side];
    const over = (d: number, y: number) => spot.set(sx - nx * (OFF + d), y, sz - nz * (OFF + d));
    if (side && !roomAt(col.set(sx, p.y, sz), FLAT)) continue;
    for (let h = 0; h <= reach + 0.01; h += 0.1) {
      const y = p.y + h + 0.02;
      if (!roomAt(over(0.4, y), LOW)) continue;
      if (Math.max(Math.abs(spot.x), Math.abs(spot.z)) > current.half - HALF) break;
      if (!roomAt(col.set(sx, p.y, sz), { ...LOW, height: h + LOW.height })) break;
      const lift = new THREE.Vector3(sx, y, sz);
      // Thin things are gone over in one go, down to the floor behind them
      let thin = true;
      for (const d of [0.6, 0.8, 1]) thin &&= roomAt(over(d, y), LOW);
      const floor = thin ? ground(over(1, y), 1.4, LOW.half) : -Infinity;
      if (thin && floor > -Infinity && floor < y - 0.2 && roomAt(over(1, floor + 0.01), UPRIGHT)) return { to: spot.clone(), by: [lift, over(0.45, y).clone()] };
      if (groundWithin(over(0.4, y), 0.14, { ...LOW, half: 0.1 })) return { to: spot.clone().setY(ground(spot, 0.14, 0.1) + 0.001), by: [lift] };
      // Nothing to stand on: over it and down by itself
      if (thin) return { to: over(1, y).clone(), by: [lift] };
      break;
    }
  }
}

/** Round something that sticks out overhead, such as a gutter or a balcony: out along its underside, up, and onto it. */
export function round(p: THREE.Vector3, nx: number, nz: number): Way | undefined {
  for (let out = 0.6; out <= SPY.wall.out; out += 0.1) {
    const [x, z] = [p.x + nx * out, p.z + nz * out];
    if (Math.max(Math.abs(x), Math.abs(z)) > current.half - HALF || !roomAt(spot.set(x, p.y, z), FLAT)) return;
    // Up past it
    if (!roomAt(spot, { ...FLAT, height: FLAT.height + 0.6 })) continue;
    for (let h = 1.3; h <= 2.8; h += 0.1) {
      if (!roomAt(col.set(x, p.y, z), { ...LOW, height: h + LOW.height })) return;
      const y = p.y + h + 0.02;
      if (!roomAt(spot.set(x - nx * 0.75, y, z - nz * 0.75), LOW) || !groundWithin(spot, 0.14, { ...LOW, half: 0.1 })) continue;
      return { to: spot.clone().setY(ground(spot, 0.14, 0.1) + 0.001), by: [new THREE.Vector3(x, p.y + 0.3, z), new THREE.Vector3(x, y, z)] };
    }
    return;
  }
}

/** Round the corner at the end of a wall, onto its next side. `s` is which way along the wall, 1 or -1. */
export function corner(p: THREE.Vector3, nx: number, nz: number, s: number): (Way & { nx: number; nz: number }) | undefined {
  const [tx, tz] = [-nz * s, nx * s];
  for (let d = 0.1; d <= 1.1; d += 0.1) {
    if (!roomAt(spot.set(p.x + tx * d, p.y, p.z + tz * d), FLAT)) return;
    const turn = spot.clone();
    const to = turn.clone().add(col.set(-nx * (OFF + 0.3), 0, -nz * (OFF + 0.3)));
    if (!roomAt(to, FLAT)) continue;
    const next = wallAhead(to, -tx, -tz, 0.4);
    return next && next !== 'smooth' ? { to: next.at, by: [turn], nx: next.nx, nz: next.nz } : undefined;
  }
}

/** Where climbing straight up from here ends, and how high that is. For finding ways. */
export function climbFrom(p: THREE.Vector3, dx: number, dz: number): Way | undefined {
  const start = wallAhead(p, dx, dz, 1.15);
  if (!start || start === 'smooth') return;
  const { nx, nz, at } = start;
  for (let up = 0; up < 12; up += 0.15) {
    const over = crest(at, nx, nz);
    if (over) return over;
    at.y += 0.15;
    if (roomAt(at, FLAT) && holds(at, nx, nz)) continue;
    at.y -= 0.15;
    return roomAt(at, { ...FLAT, height: FLAT.height + 0.2 }) ? undefined : round(at, nx, nz);
  }
}
