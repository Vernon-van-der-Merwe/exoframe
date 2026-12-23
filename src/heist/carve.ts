/**
 * Buildings cut out of solid blocks. A list of blocks to fill and to hollow out, later ones over earlier ones, becomes
 * collision boxes that never overlap and only those faces that can be seen. Pure.
 */

/** x0, x1, y0, y1, z0, z1 */
export type Span = [number, number, number, number, number, number];
export interface Op {
  at: Span;
  /** colour of what is filled, or undefined for hollow */
  fill?: number;
}
export interface Quad {
  /** a corner, and unit vectors along both sides and out of it: u x v = n */
  o: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  n: [number, number, number];
  w: number;
  h: number;
  color: number;
}

export const fill = (color: number, ...at: Span): Op => ({ at, fill: color });
export const hollow = (...at: Span): Op => ({ at });

const lines = (values: number[]) => [...new Set(values.map((v) => +v.toFixed(3)))].sort((a, b) => a - b);

export function carve(ops: Op[]) {
  const xs = lines(ops.flatMap((o) => [o.at[0], o.at[1]]));
  const ys = lines(ops.flatMap((o) => [o.at[2], o.at[3]]));
  const zs = lines(ops.flatMap((o) => [o.at[4], o.at[5]]));
  const [nx, ny, nz] = [xs.length - 1, ys.length - 1, zs.length - 1];
  const colors: number[] = [];
  /** 0 for hollow, or the place of its colour plus one */
  const cell = new Uint8Array(nx * ny * nz);
  const id = (x: number, y: number, z: number) => (y * nz + z) * nx + x;
  for (const { at, fill } of ops) {
    if (fill !== undefined && !colors.includes(fill)) colors.push(fill);
    const what = fill === undefined ? 0 : colors.indexOf(fill) + 1;
    const [x0, x1, y0, y1, z0, z1] = at.map((v, i) => (i < 2 ? xs : i < 4 ? ys : zs).indexOf(+v.toFixed(3)));
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) cell[id(x, y, z)] = what;
  }

  const boxes: { min: [number, number, number]; max: [number, number, number] }[] = [];
  const done = new Uint8Array(cell.length);
  const free = (x: number, y: number, z: number) => cell[id(x, y, z)] && !done[id(x, y, z)];
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    if (!free(x, y, z)) continue;
    let [a, b, c] = [x + 1, y + 1, z + 1];
    while (a < nx && free(a, y, z)) a++;
    const row = (yy: number, zz: number) => { for (let i = x; i < a; i++) if (!free(i, yy, zz)) return false; return true; };
    while (c < nz && row(y, c)) c++;
    const sheet = (yy: number) => { for (let k = z; k < c; k++) if (!row(yy, k)) return false; return true; };
    while (b < ny && sheet(b)) b++;
    for (let j = y; j < b; j++) for (let k = z; k < c; k++) for (let i = x; i < a; i++) done[id(i, j, k)] = 1;
    boxes.push({ min: [xs[x], ys[y], zs[z]], max: [xs[a], ys[b], zs[c]] });
  }

  const quads: Quad[] = [];
  const size = [nx, ny, nz];
  const grid = [xs, ys, zs];
  const unit = (k: number, s = 1): [number, number, number] => [k === 0 ? s : 0, k === 1 ? s : 0, k === 2 ? s : 0];
  for (let k = 0; k < 3; k++) {
    // p and q run along the face; upright faces have q pointing up
    const p = k === 0 ? 2 : 0;
    const q = k === 1 ? 2 : 1;
    const at = [0, 0, 0];
    const look = (i: number, a: number, b: number) => {
      if (i < 0 || i >= size[k]) return 0;
      at[k] = i; at[p] = a; at[q] = b;
      return cell[id(at[0], at[1], at[2])];
    };
    for (const s of [1, -1]) for (let i = 0; i < size[k]; i++) {
      const mask = new Uint8Array(size[p] * size[q]);
      for (let b = 0; b < size[q]; b++) for (let a = 0; a < size[p]; a++) {
        const c = look(i, a, b);
        // The outside of the whole block is never seen
        if (c && i + s >= 0 && i + s < size[k] && !look(i + s, a, b)) mask[b * size[p] + a] = c;
      }
      for (let b = 0; b < size[q]; b++) for (let a = 0; a < size[p]; a++) {
        const c = mask[b * size[p] + a];
        if (!c) continue;
        let a1 = a + 1;
        while (a1 < size[p] && mask[b * size[p] + a1] === c) a1++;
        let b1 = b + 1;
        grow: for (; b1 < size[q]; b1++) for (let j = a; j < a1; j++) if (mask[b1 * size[p] + j] !== c) break grow;
        for (let j = b; j < b1; j++) mask.fill(0, j * size[p] + a, j * size[p] + a1);
        const o: [number, number, number] = [0, 0, 0];
        o[k] = grid[k][s > 0 ? i + 1 : i];
        o[q] = grid[q][b];
        const [w, h] = [grid[p][a1] - grid[p][a], grid[q][b1] - grid[q][b]];
        const [u, v, n] = [unit(p), unit(q), unit(k, s)];
        const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const right = cross[k] === s;
        o[p] = grid[p][right ? a : a1];
        quads.push({ o, u: right ? u : unit(p, -1), v, n, w, h, color: colors[c - 1] });
      }
    }
  }
  return { boxes, quads };
}
