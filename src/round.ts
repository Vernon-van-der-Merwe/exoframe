/**
 * Upright round walls: a disc, a ring, or a slice of either. Where someone is next to one, and where a shot meets one.
 * Pure. Bodies count as round against these, so everyone slides along a curve without a corner to catch on.
 */
import type * as THREE from 'three';

/** As maps write it down: the middle, from this far out to that far, and which part of the way round, in radians from +x towards +z. */
export interface Arc {
  x: number;
  z: number;
  r0: number;
  r1: number;
  a0: number;
  a1: number;
}

export interface Round extends Arc {
  /** goes all the way round, so it has no ends */
  full: boolean;
  /** its middle direction, and half its width as a direction seen from there */
  mx: number;
  mz: number;
  ex: number;
  ez: number;
  /** which curve the outside and the inside belong to. Pieces of one curve share a number, so a wall in pieces is one wall */
  outer: number;
  inner: number;
}

const FULL = Math.PI * 2 - 1e-6;

const curves = new Map<string, number>();
function curve(x: number, z: number, r: number, side: number) {
  const key = [x, z, r].map((n) => Math.round(n * 100)).join() + side;
  if (!curves.has(key)) curves.set(key, curves.size + 1);
  return curves.get(key)!;
}

export function newRound(a: Arc): Round {
  const mid = (a.a0 + a.a1) / 2;
  const half = (a.a1 - a.a0) / 2;
  return {
    ...a,
    full: a.a1 - a.a0 >= FULL,
    mx: Math.cos(mid),
    mz: Math.sin(mid),
    ex: Math.cos(half),
    ez: Math.sin(half),
    outer: curve(a.x, a.z, a.r1, 1),
    inner: curve(a.x, a.z, a.r0, -1),
  };
}

/** The straight box round it: least x and z, then most. */
export function arcBounds({ x, z, r0, r1, a0, a1 }: Arc): [number, number, number, number] {
  if (a1 - a0 >= FULL) return [x - r1, z - r1, x + r1, z + r1];
  const xs: number[] = [];
  const zs: number[] = [];
  const put = (r: number, a: number) => (xs.push(x + Math.cos(a) * r), zs.push(z + Math.sin(a) * r));
  for (const a of [a0, a1]) for (const r of [r0, r1]) put(r, a);
  for (let q = Math.ceil(a0 / (Math.PI / 2)); (q * Math.PI) / 2 <= a1; q++) put(r1, (q * Math.PI) / 2);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

/** What `beside` found: how far away the nearest side is, below 0 when inside; which way it faces there; and which curve it is, 0 for a flat end and -1 for an edge. */
export const side = { gap: 0, nx: 0, nz: 0, curve: 0 };

/** How far the nearest side of a round wall is from a spot, seen from above. Fills in and returns `side`. */
export function beside(r: Round, x: number, z: number) {
  const dx = x - r.x;
  const dz = z - r.z;
  const d = Math.hypot(dx, dz);
  // Seen from its middle direction, with both halves folded onto each other
  const lx = dx * r.mx + dz * r.mz;
  const across = dz * r.mx - dx * r.mz;
  const lz = Math.abs(across);
  if (r.full || lx >= d * r.ex) {
    side.gap = d - r.r1;
    side.nx = d > 1e-9 ? dx / d : 1;
    side.nz = d > 1e-9 ? dz / d : 0;
    side.curve = r.outer;
    if (r.r0 > 0 && r.r0 - d > side.gap) {
      side.gap = r.r0 - d;
      side.nx = -side.nx;
      side.nz = -side.nz;
      side.curve = r.inner;
    }
    if (r.full || side.gap > 0) return side;
    // Inside: out through an end may be nearer
    const end = lx * r.ex + lz * r.ez > 0 ? r.ex * lz - r.ez * lx : -d;
    if (end > side.gap) face(r, -r.ez, r.ex, across, end, 0);
    return side;
  }
  const t = Math.max(r.r0, Math.min(r.r1, lx * r.ex + lz * r.ez));
  const px = lx - r.ex * t;
  const pz = lz - r.ez * t;
  const gap = Math.hypot(px, pz);
  if (gap < 1e-9 || (t > r.r0 && t < r.r1)) face(r, -r.ez, r.ex, across, gap, 0);
  else face(r, px / gap, pz / gap, across, gap, -1);
  return side;
}
function face(r: Round, lx: number, lz: number, across: number, gap: number, curve: number) {
  if (across < 0) lz = -lz;
  side.gap = gap;
  side.nx = lx * r.mx - lz * r.mz;
  side.nz = lx * r.mz + lz * r.mx;
  side.curve = curve;
}

/** Whether a spot, seen from above, is within it. */
export function within(r: Round, x: number, z: number) {
  const dx = x - r.x;
  const dz = z - r.z;
  const d2 = dx * dx + dz * dz;
  return d2 <= r.r1 * r.r1 && d2 >= r.r0 * r.r0 && (r.full || dx * r.mx + dz * r.mz >= Math.sqrt(d2) * r.ex);
}

/** Where a ray first meets a round wall standing from y0 to y1, or Infinity when that is not before `most`. 0 when it starts inside. */
export function rayRound(o: THREE.Vector3, d: THREE.Vector3, r: Round, y0: number, y1: number, most: number): number {
  let lo = 0;
  let hi = most;
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < y0 || o.y > y1) return Infinity;
  } else {
    const a = (y0 - o.y) / d.y;
    const b = (y1 - o.y) / d.y;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return Infinity;
  }
  const ox = o.x - r.x;
  const oz = o.z - r.z;
  const a = d.x * d.x + d.z * d.z;
  // Straight up or down
  if (a < 1e-12) return within(r, o.x, o.z) ? lo : Infinity;
  const b = ox * d.x + oz * d.z;
  const c = ox * ox + oz * oz;
  const out = b * b - a * (c - r.r1 * r.r1);
  if (out < 0) return Infinity;
  const root = Math.sqrt(out);
  lo = Math.max(lo, (-b - root) / a);
  hi = Math.min(hi, (-b + root) / a);
  if (lo > hi) return Infinity;
  const hole = r.r0 > 0 ? b * b - a * (c - r.r0 * r.r0) : -1;
  if (hole <= 0) return cut(r, ox, oz, d, lo, hi);
  // Through the hole in the middle: the near side first, then the far one
  const gap = Math.sqrt(hole);
  const from = (-b - gap) / a;
  const to = (-b + gap) / a;
  if (lo <= from) {
    const near = cut(r, ox, oz, d, lo, Math.min(hi, from));
    if (near < Infinity) return near;
  }
  lo = Math.max(lo, to);
  return lo > hi ? Infinity : cut(r, ox, oz, d, lo, hi);
}

/** The first moment from `lo` to `hi` at which a ray is between the two ends of a slice. */
function cut(r: Round, ox: number, oz: number, d: THREE.Vector3, lo: number, hi: number) {
  if (r.full) return lo;
  const x = ox + d.x * lo;
  const z = oz + d.z * lo;
  if (x * r.mx + z * r.mz >= Math.hypot(x, z) * r.ex) return lo;
  let best = Infinity;
  for (const s of [1, -1]) {
    const ex = r.ex * r.mx - s * r.ez * r.mz;
    const ez = r.ex * r.mz + s * r.ez * r.mx;
    const t = (ez * ox - ex * oz) / (ex * d.z - ez * d.x);
    if (t >= lo && t <= hi && t < best && (ox + d.x * t) * ex + (oz + d.z * t) * ez > 0) best = t;
  }
  return best;
}
