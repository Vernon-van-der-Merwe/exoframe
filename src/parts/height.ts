/** Heights of land, worked out from nothing but the place. Runs without a page. */

const luck = (x: number, z: number) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Rolling noise, -0.5 to 0.5, with one bump about every `scale` metres. */
export function rough(x: number, z: number, scale: number, more = 0) {
  const u = x / scale + more * 17.3 + 100, v = z / scale - more * 9.7 + 100, i = Math.floor(u), j = Math.floor(v);
  const a = (u - i) ** 2 * (3 - 2 * (u - i)), b = (v - j) ** 2 * (3 - 2 * (v - j));
  return (luck(i, j) * (1 - a) + luck(i + 1, j) * a) * (1 - b) + (luck(i, j + 1) * (1 - a) + luck(i + 1, j + 1) * a) * b - 0.5;
}
/** Sharp ridges with valleys between, 0 to 1. */
export function ridges(x: number, z: number, scale: number) {
  let s = 0, amp = 0.56, k = scale * 0.42, w = 1;
  for (let i = 0; i < 5; i++) {
    const r = 1 - Math.min(1, Math.abs(rough(x, z, k, i)) * 2.3);
    s += amp * r * r * w;
    w = 0.35 + 0.65 * r;
    amp *= 0.5;
    k *= 0.48;
  }
  return s;
}
/** From 0 at a to 1 at b, with a soft start and end. */
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
