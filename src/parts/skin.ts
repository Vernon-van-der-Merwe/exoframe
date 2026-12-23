/** Draws the collision boxes of an arena themselves, so that what one sees is what stops one. */
import type { Build, Kind, P } from './build.ts';
import { layers, type Piece } from './town.ts';

interface Solid { min: P; max: P; color: number }
/** What boxes of one colour look like. `rock` is laid in beds with something growing on top; `none` is drawn by hand elsewhere. */
export type Skin =
  | { kind: Kind; hex: number; top?: Kind; topHex?: number }
  | { rock: number; top?: Kind; topHex?: number }
  | { hedge: readonly number[] }
  | 'none';

/** Sheets that run along the longest side of what they are on. */
const LONG = new Set<string>(['wood', 'deck']);

export function skin(b: Build, boxes: readonly Solid[], look: Record<number, Skin>) {
  // Only what is close can cover a face
  const CELL = 8, near = new Map<string, Solid[]>();
  const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (const q of boxes) for (let x = Math.floor(q.min[0] / CELL); x <= Math.floor(q.max[0] / CELL); x++) for (let z = Math.floor(q.min[2] / CELL); z <= Math.floor(q.max[2] / CELL); z++) {
    const k = `${x},${z}`;
    near.set(k, [...(near.get(k) ?? []), q]);
  }
  const hidden = (x: number, y: number, z: number) => y < 0 || !!near.get(key(x, z))?.some((q) => x > q.min[0] && x < q.max[0] && y > q.min[1] && y < q.max[1] && z > q.min[2] && z < q.max[2]);

  /**
   * What is left of a piece of a face once everything that stands against it is cut away. Cut exactly: with a few points to try,
   * a narrow strip between two boxes would go missing, and one could see through the rock there.
   */
  const bare = (axis: 0 | 1 | 2, plane: number, [u, v]: readonly [0 | 2, 1 | 2], whole: Piece): Piece[] => {
    const at: P = [0, 0, 0], reach: P = [0, 0, 0];
    at[axis] = reach[axis] = plane;
    [at[u], reach[u], at[v], reach[v]] = whole;
    const by = new Set<Solid>();
    for (let x = Math.floor(at[0] / CELL); x <= Math.floor(reach[0] / CELL); x++) for (let z = Math.floor(at[2] / CELL); z <= Math.floor(reach[2] / CELL); z++) for (const q of near.get(`${x},${z}`) ?? []) if (q.min[axis] < plane && q.max[axis] > plane) by.add(q);
    let left = [whole];
    for (const q of by) left = left.flatMap(([a, c, low, high]): Piece[] => {
      const [l, r, d, t] = [Math.max(a, q.min[u]), Math.min(c, q.max[u]), Math.max(low, q.min[v]), Math.min(high, q.max[v])];
      if (l >= r || d >= t) return [[a, c, low, high]];
      return ([[a, l, low, high], [r, c, low, high], [l, r, low, d], [l, r, t, high]] as Piece[]).filter(([a, c, low, high]) => c - a > 0.005 && high - low > 0.005);
    });
    return left;
  };

  /** One face, as far as it is not covered. `axis` is the way it looks along, `s` to which side. */
  const face = (q: Solid, axis: 0 | 1 | 2, s: number, kind: Kind, hex: number, grow = 0) => {
    const ways = axis === 0 ? ([2, 1] as const) : axis === 1 ? ([0, 2] as const) : ([0, 1] as const), [u, v] = ways;
    const at = s > 0 ? q.max[axis] : q.min[axis], long = LONG.has(kind) && q.max[v] - q.min[v] > q.max[u] - q.min[u];
    // Seen from its front, the first way of the piece has to run to the right
    const flip = axis === 1 ? s > 0 : axis === 0 ? s > 0 : s < 0;
    for (const [a, c, low, high] of bare(axis, at + s * 0.02, ways, [q.min[u], q.max[u], q.min[v], q.max[v]])) {
      const spot = (x: number, y: number): P => { const p: P = [0, 0, 0]; p[axis] = at; p[u] = x; p[v] = y; return p; };
      const corners = [spot(a - grow, low - grow), spot(c + grow, low - grow), spot(c + grow, high + grow), spot(a - grow, high + grow)];
      const m = corners.map((p): [number, number] => (long ? [p[v], p[u]] : [p[u], p[v]]));
      if (flip) (corners.reverse(), m.reverse());
      const pick = (p: number, r: number) => (r ? (p ? 2 : 3) : p ? 1 : 0);
      b.grid(kind, hex, 1, 1, (p, r) => b.point(corners[pick(p, r)]), (p, r) => m[pick(p, r)]);
    }
  };

  for (const q of boxes) {
    const how = look[q.color];
    if (!how) throw new Error(`nothing says what boxes of colour ${q.color.toString(16)} look like`);
    if (how === 'none') continue;
    const [x0, y0, z0] = q.min, [x1, y1, z1] = q.max;
    if ('hedge' in how) { b.hedge((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, how.hedge); continue; }
    if ('rock' in how) {
      // The beds lie five centimetres back in places, so floors and ceilings reach that far in
      layers(b, x0, x1, z0, z1, y0 || -0.4, y1, how.rock, null, 0, hidden, (along, s, piece) => bare(along ? 0 : 2, along ? (s > 0 ? x1 : x0) + s * 0.02 : (s > 0 ? z1 : z0) + s * 0.02, along ? [2, 1] : [0, 1], piece));
      face(q, 1, 1, how.top ?? 'turf', how.topHex ?? 0x7f9c4a, 0.06);
      if (y0 > 0) face(q, 1, -1, 'layers', how.rock, 0.06);
      continue;
    }
    for (const axis of [0, 2] as const) for (const s of [1, -1]) face(q, axis, s, how.kind, how.hex);
    face(q, 1, 1, how.top ?? how.kind, how.topHex ?? how.hex);
    if (y0 > 0) face(q, 1, -1, how.kind, how.hex);
  }
}
