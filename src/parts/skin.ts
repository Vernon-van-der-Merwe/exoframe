/** Draws the collision boxes of an arena themselves, so that what one sees is what stops one. */
import type { Build, Kind, P } from './build.ts';
import { layers } from './town.ts';

interface Solid { min: P; max: P; color: number }
/** What boxes of one colour look like. `rock` is laid in beds with something growing on top; `none` is drawn by hand elsewhere. */
export type Skin =
  | { kind: Kind; hex: number; top?: Kind; topHex?: number }
  | { rock: number; top?: Kind; topHex?: number }
  | { hedge: readonly number[] }
  | 'none';

/** Sheets that run along the longest side of what they are on. */
const LONG = new Set<string>(['wood', 'deck']);
/** The longest piece a face is cut into, so that pieces covered by something else can be left out. */
const PIECE = 5;

export function skin(b: Build, boxes: readonly Solid[], look: Record<number, Skin>) {
  // Only what is close can cover a face
  const CELL = 8, near = new Map<string, Solid[]>();
  const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (const q of boxes) for (let x = Math.floor(q.min[0] / CELL); x <= Math.floor(q.max[0] / CELL); x++) for (let z = Math.floor(q.min[2] / CELL); z <= Math.floor(q.max[2] / CELL); z++) {
    const k = `${x},${z}`;
    near.set(k, [...(near.get(k) ?? []), q]);
  }
  const hidden = (x: number, y: number, z: number) => y < 0 || !!near.get(key(x, z))?.some((q) => x > q.min[0] && x < q.max[0] && y > q.min[1] && y < q.max[1] && z > q.min[2] && z < q.max[2]);

  /** One face, in pieces. `axis` is the way it looks along, `s` to which side. */
  const face = (q: Solid, axis: 0 | 1 | 2, s: number, kind: Kind, hex: number) => {
    const [u, v] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1];
    const at = s > 0 ? q.max[axis] : q.min[axis], U = q.max[u] - q.min[u], W = q.max[v] - q.min[v];
    const nu = Math.max(1, Math.ceil(U / PIECE)), nv = Math.max(1, Math.ceil(W / PIECE));
    const spot = (a: number, c: number, out = 0): P => { const p: P = [0, 0, 0]; p[axis] = at + s * out; p[u] = q.min[u] + a * U; p[v] = q.min[v] + c * W; return p; };
    // Seen from its front, the first way of the piece has to run to the right
    const flip = axis === 1 ? s > 0 : axis === 0 ? s > 0 : s < 0;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const [a0, a1, c0, c1] = [i / nu, (i + 1) / nu, j / nv, (j + 1) / nv];
      if ([[0.04, 0.04], [0.96, 0.04], [0.5, 0.5], [0.04, 0.96], [0.96, 0.96]].every(([p, r]) => hidden(...spot(a0 + (a1 - a0) * p, c0 + (c1 - c0) * r, 0.04)))) continue;
      const c = [spot(a0, c0), spot(a1, c0), spot(a1, c1), spot(a0, c1)] as [P, P, P, P];
      const m = c.map((p): [number, number] => (LONG.has(kind) && W > U ? [p[v], p[u]] : [p[u], p[v]]));
      if (flip) (c.reverse(), m.reverse());
      b.grid(kind, hex, 1, 1, (p, r) => b.point(c[r ? (p ? 2 : 3) : p ? 1 : 0]), (p, r) => m[r ? (p ? 2 : 3) : p ? 1 : 0]);
    }
  };

  for (const q of boxes) {
    const how = look[q.color];
    if (!how) throw new Error(`nothing says what boxes of colour ${q.color.toString(16)} look like`);
    if (how === 'none') continue;
    const [x0, y0, z0] = q.min, [x1, y1, z1] = q.max;
    if ('hedge' in how) { b.hedge((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, how.hedge); continue; }
    if ('rock' in how) {
      layers(b, x0, x1, z0, z1, y0 || -0.4, y1, how.rock, null, 0, hidden);
      face(q, 1, 1, how.top ?? 'turf', how.topHex ?? 0x7f9c4a);
      if (y0 > 0) face(q, 1, -1, 'layers', how.rock);
      continue;
    }
    for (const axis of [0, 2] as const) for (const s of [1, -1]) face(q, axis, s, how.kind, how.hex);
    face(q, 1, 1, how.top ?? how.kind, how.topHex ?? how.hex);
    if (y0 > 0) face(q, 1, -1, how.kind, how.hex);
  }
}
