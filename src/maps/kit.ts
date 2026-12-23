import type * as THREE from 'three';
import type { Build } from '../parts/build.ts';
import type { Outside } from '../parts/land.ts';
import type { Ground, Mood } from '../parts/surface.ts';
import { arcBounds, type Arc } from '../round.ts';

/** Building blocks for arenas. Everything solid is an axis-aligned box or an upright round wall. */

export interface Box {
  min: [number, number, number];
  max: [number, number, number];
  /** a disc, a ring or a slice of one instead of a straight box; min and max are then the box round it */
  round?: Arc;
  color: number;
  glow: number;
}

export interface MapLight {
  sun: number;
  sunPower: number;
  /** which way it stands */
  sunAt: [number, number, number];
  /** light off the sky above and the ground below, and how much of it */
  up: number;
  down: number;
  around: number;
  /** a weaker light from the other side */
  fill: number;
  fillPower: number;
  /** how much of the sky shows in metal and on wet ground */
  shine: number;
  exposure: number;
}

/**
 * How an arena looks that is built by hand from `parts/` instead of drawn from its boxes. Then nothing is drawn by itself
 * but the core: `draw` has to show every box, and nothing one could take for solid that is not.
 */
export interface Built {
  outside: Outside;
  ground: Ground;
  mood?: Mood;
  draw: (b: Build) => void;
}

export type Spot = [x: number, y: number, z: number];
/** Where people start: on the floor, or at a height of their own. */
export type Start = [x: number, z: number, y?: number];

/** An opening in a wall: its middle along the wall, width, height, and how far the sill is above the wall's foot. */
export type Gap = [mid: number, width: number, height: number, sill?: number];

/** Openings per side of a building: n and s run along x, w and e along z. */
export type Sides = { n?: Gap[] | null; s?: Gap[] | null; w?: Gap[] | null; e?: Gap[] | null };

/** A launch pad: stepping on it throws you in an arc that peaks at height "apex" and comes down at "to". */
export interface Pad {
  at: Spot;
  to: Spot;
  apex: number;
}

export interface MapDef {
  id: string;
  name: string;
  /** half the arena's width; it is always square and centred on 0,0 */
  half: number;
  /** nobody can fly above this */
  ceiling: number;
  boxes: Box[];
  /** at least 8, spread out */
  spawns: Start[];
  /** launch pads, for getting about on foot */
  pads: Pad[];
  /** where bots wander, as standable spots */
  places: Spot[];
  /** high spots only a flyer gets to, for bots that can fly */
  perches: Spot[];
  /** power core: a square zone charging the suit of whoever holds it alone on foot */
  core: { x: number; z: number; half: number; floor: number; top: number; spots: Spot[] };
  /** practice drones shown in warm-up */
  drones: Spot[];
  /** `clad` names what boxes of a colour are made of, where their shape does not say */
  look: { sky: number; floor: number; grid: [number, number]; core: number; clad?: Record<number, 'brick' | 'ribs' | 'wall'>; light?: Partial<MapLight> };
  /** extra scenery with no collision */
  decorate?: (group: THREE.Group) => void;
  built?: Built;
}

/**
 * Openings are made for people or for mechs, never in between. Anything lower than 5 m gets a lintel at 2.8 m, which no
 * mech fits under, so inside is safe from them.
 */
const PEOPLE = 2.8;
const MECHS = 5;

export function kit() {
  const boxes: Box[] = [];
  function add(cx: number, cz: number, w: number, d: number, y0: number, h: number, color = 0x2a3140, glow = 0x35b8ff) {
    boxes.push({ min: [cx - w / 2, y0, cz - d / 2], max: [cx + w / 2, y0 + h, cz + d / 2], color, glow });
  }

  /** A disc, or a ring when r0 is above 0, all the way round or from angle a0 to a1. Angles go from +x towards +z. */
  function arc(x: number, z: number, r0: number, r1: number, y0: number, y1: number, a0 = 0, a1 = Math.PI * 2, color = 0x2a3140, glow = 0x35b8ff) {
    const [x0, z0, x1, z1] = arcBounds({ x, z, r0, r1, a0, a1 });
    boxes.push({ min: [x0, y0, z0], max: [x1, y1, z1], round: { x, z, r0, r1, a0, a1 }, color, glow });
  }

  /** Walls around the edge. */
  function walls(half: number, height = 14, color = 0x1b2130, glow = 0x22304a) {
    const w = half * 2 + 4;
    for (const s of [1, -1]) {
      add(0, s * (half + 1), w, 2, 0, height, color, glow);
      add(s * (half + 1), 0, 2, w, 0, height, color, glow);
    }
  }

  /** Hollow hideout: thin walls, a roof, and doorways on the two sides facing the arena centre. */
  function building(cx: number, cz: number, w: number, d: number, h: number, sx: number, sz: number) {
    const t = 0.5;
    const door = 1.8;
    const dh = 2.2;
    const col = 0x2d3547;
    const glow = 0xb06bff;
    add(cx, cz, w, d, h, 0.4, col, glow);
    for (const s of [1, -1]) {
      const z = cz + s * (d / 2 - t / 2);
      if (s === -sz) {
        const seg = (w - door) / 2;
        add(cx - (door + seg) / 2, z, seg, t, 0, h, col, glow);
        add(cx + (door + seg) / 2, z, seg, t, 0, h, col, glow);
        add(cx, z, door, t, dh, h - dh, col, glow);
      } else {
        add(cx, z, w, t, 0, h, col, glow);
      }
      const x = cx + s * (w / 2 - t / 2);
      const len = d - 2 * t;
      if (s === -sx) {
        const seg = (len - door) / 2;
        add(x, cz - (door + seg) / 2, t, seg, 0, h, col, glow);
        add(x, cz + (door + seg) / 2, t, seg, 0, h, col, glow);
        add(x, cz, t, door, dh, h - dh, col, glow);
      } else {
        add(x, cz, t, len, 0, h, col, glow);
      }
    }
  }

  /** Open-ended covered passage running along z. */
  function container(cx: number, cz: number, len: number) {
    add(cx - 1.5, cz, 0.3, len, 0, 2.4, 0x34403a, 0x3ddc84);
    add(cx + 1.5, cz, 0.3, len, 0, 2.4, 0x34403a, 0x3ddc84);
    add(cx, cz, 3.3, len, 2.4, 0.3, 0x34403a, 0x3ddc84);
  }

  /** A box given by its edges instead of its centre. */
  function block(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, color?: number, glow?: number) {
    add((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y0, y1 - y0, color, glow);
  }

  /** A wall with doors and windows cut out, running from a to b along x or z. "at" is its centre line on the other axis. */
  function wall(along: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, gaps: Gap[] = [], color?: number, glow?: number, t = 0.5) {
    const part = (from: number, to: number, low: number, high: number) => {
      if (to - from < 0.01 || high - low < 0.01) return;
      if (along === 'x') block(from, to, at - t / 2, at + t / 2, low, high, color, glow);
      else block(at - t / 2, at + t / 2, from, to, low, high, color, glow);
    };
    let done = a;
    for (const [mid, w, high, sill = 0] of [...gaps].sort((p, q) => p[0] - q[0])) {
      const h = high < MECHS ? Math.min(high, PEOPLE) : high;
      part(done, mid - w / 2, y0, y1);
      part(mid - w / 2, mid + w / 2, y0, y0 + sill);
      part(mid - w / 2, mid + w / 2, y0 + sill + h, y1);
      done = mid + w / 2;
    }
    part(done, b, y0, y1);
  }

  /**
   * Four walls with openings, listed per side; a side that is null is left out. The bounds are the outer faces.
   * The top is open; put a slab on it for a roof.
   */
  function room(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, gaps: Sides, color?: number, glow?: number, t = 0.5) {
    if (gaps.n !== null) wall('x', z0 + t / 2, x0, x1, y0, y1, gaps.n, color, glow, t);
    if (gaps.s !== null) wall('x', z1 - t / 2, x0, x1, y0, y1, gaps.s, color, glow, t);
    if (gaps.w !== null) wall('z', x0 + t / 2, z0 + t, z1 - t, y0, y1, gaps.w, color, glow, t);
    if (gaps.e !== null) wall('z', x1 - t / 2, z0 + t, z1 - t, y0, y1, gaps.e, color, glow, t);
  }

  /**
   * A tall building: a lobby you can walk through, and solid above it up to its roof. A lift shaft fills the middle of the
   * lobby, so nobody at a door sees all of it.
   */
  function highrise(x0: number, x1: number, z0: number, z1: number, h: number, gaps: Sides, color?: number, glow?: number, lobby = 4.6) {
    room(x0, x1, z0, z1, 0, lobby, gaps, color, glow);
    const aisle = 2.4;
    block(x0 + aisle, x1 - aisle, z0 + aisle, z1 - aisle, 0, lobby, color, glow);
    block(x0, x1, z0, z1, lobby, h, color, glow);
  }

  /** A flat floor or roof with its top at y, and room for one rectangular hole. */
  function slab(x0: number, x1: number, z0: number, z1: number, y: number, hole?: [x0: number, x1: number, z0: number, z1: number], color?: number, glow?: number, t = 0.4) {
    if (!hole) return block(x0, x1, z0, z1, y - t, y, color, glow);
    const [hx0, hx1, hz0, hz1] = hole;
    const strips = [[x0, x1, z0, hz0], [x0, x1, hz1, z1], [x0, hx0, hz0, hz1], [hx1, x1, hz0, hz1]];
    for (const [a, b, c, d] of strips) if (b - a > 0.01 && d - c > 0.01) block(a, b, c, d, y - t, y, color, glow);
  }

  /**
   * A ramp of half-metre steps, low enough to run up without jumping. The low end is at x, z. It climbs one step per
   * metre and stops one step short of y1, so it meets a floor at that height.
   */
  function steps(x: number, z: number, dir: '+x' | '-x' | '+z' | '-z', width: number, y0: number, y1: number, color?: number, glow?: number) {
    const s = dir[0] === '+' ? 1 : -1;
    const n = Math.round((y1 - y0) / 0.5) - 1;
    for (let i = 0; i < n; i++) {
      const mid = s * (i + 0.5);
      const h = (i + 1) * 0.5;
      if (dir[1] === 'x') add(x + mid, z, 1, width, y0, h, color, glow);
      else add(x, z + mid, width, 1, y0, h, color, glow);
    }
  }

  return { boxes, add, arc, walls, building, container, block, wall, room, highrise, slab, steps };
}

/**
 * The same boxes turned half a turn around the middle, so both ends of an arena are equally good. "paint" swaps colours,
 * so people can still tell the two ends apart.
 */
export const turned = (boxes: Box[], paint: Record<number, number> = {}): Box[] =>
  boxes.map((b) => ({
    color: paint[b.color] ?? b.color,
    glow: paint[b.glow] ?? b.glow,
    min: [-b.max[0], b.min[1], -b.max[2]],
    max: [-b.min[0], b.max[1], -b.min[2]],
    ...(b.round && { round: { ...b.round, x: -b.round.x, z: -b.round.z, a0: b.round.a0 + Math.PI, a1: b.round.a1 + Math.PI } }),
  }));

/** Spots together with the same ones turned half a turn. */
export const both = (list: Spot[]): Spot[] => list.flatMap(([x, y, z]): Spot[] => [[x, y, z], [-x, y, -z]]);
export const bothPads = (list: Pad[]): Pad[] => list.flatMap((p) => [p, { ...p, at: both([p.at])[1], to: both([p.to])[1] }]);
