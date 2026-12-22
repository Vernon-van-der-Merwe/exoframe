/** Surface textures, drawn in code. Colours stay grey so each map tints them with its own. */
import * as THREE from 'three';

export interface Sheet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** green: roughness, blue: metalness */
  orm: THREE.Texture;
}

/** Same pattern on every run, so everyone sees the same arena. */
export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const N = 256;
/** Tiling cloud noise, 0 to 1. */
const cloud = (() => {
  const rnd = seeded(7);
  const out = new Float32Array(N * N);
  let total = 0;
  for (let cells = 4, amp = 1; cells <= 128; cells *= 2, amp *= 0.55) {
    total += amp;
    const grid = Float32Array.from({ length: cells * cells }, rnd);
    for (let y = 0; y < N; y++) {
      const gy = (y / N) * cells;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const r0 = y0 * cells;
      const r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const gx = (x / N) * cells;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const x1 = (x0 + 1) % cells;
        const a = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * sx;
        const b = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * sx;
        out[y * N + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  return out.map((v) => Math.max(0, Math.min(1, (v / total - 0.5) * 1.7 + 0.5)));
})();

function finish(data: Uint8Array, size: number, srgb = false) {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

let noiseTex: THREE.Texture | undefined;
export function noiseTexture() {
  if (!noiseTex) {
    const d = new Uint8Array(N * N * 4);
    cloud.forEach((v, i) => d.set([v * 255, cloud[(i * 7 + 91) % (N * N)] * 255, cloud[(i + N * 97 + 31) % (N * N)] * 255, 255], i * 4));
    noiseTex = finish(d, N);
  }
  return noiseTex;
}

type Pen = CanvasRenderingContext2D;

function pen(size: number, grey: number): Pen {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = `rgb(${grey},${grey},${grey})`;
  g.fillRect(0, 0, size, size);
  return g;
}

const grey = (v: number) => `rgb(${v},${v},${v})`;

/** Draws paint, height and roughness side by side, then works out normals, worn edges and dirt from the height. */
function sheet(size: number, metal: number, bump: number, draw: (paint: Pen, height: Pen, rough: Pen, size: number) => void): Sheet {
  const paint = pen(size, 205);
  const height = pen(size, 150);
  const rough = pen(size, 140);
  draw(paint, height, rough, size);
  const P = paint.getImageData(0, 0, size, size).data;
  const H = height.getImageData(0, 0, size, size).data;
  const R = rough.getImageData(0, 0, size, size).data;
  const col = new Uint8Array(size * size * 4);
  const nor = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const m = size - 1;
  const far = Math.max(2, size >> 8);
  const h = (x: number, y: number) => H[((y & m) * size + (x & m)) * 4];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Canvas rows run down, texture rows run up
      const o = ((size - 1 - y) * size + x) * 4;
      const big = cloud[((y >> 2) & (N - 1)) * N + ((x >> 2) & (N - 1))];
      const here = H[i];
      const around = (h(x - far, y) + h(x + far, y) + h(x, y - far) + h(x, y + far)) / 4;
      const worn = Math.max(0, Math.min(1, ((here - around) / 14) * (big * 1.6 - 0.35)));
      const dirt = Math.max(0, Math.min(1, (around - here) / 26));
      const c = P[i] * (0.95 + big * 0.08) * (1 - dirt * 0.65) + worn * 50;
      col[o] = col[o + 1] = col[o + 2] = Math.min(255, c);
      col[o + 3] = 255;
      const dx = (h(x - 1, y) - h(x + 1, y)) * bump ;
      const dy = (h(x, y + 1) - h(x, y - 1)) * bump;
      const l = 1 / Math.hypot(dx, dy, 1);
      nor[o] = (dx * l * 0.5 + 0.5) * 255;
      nor[o + 1] = (dy * l * 0.5 + 0.5) * 255;
      nor[o + 2] = (l * 0.5 + 0.5) * 255;
      nor[o + 3] = 255;
      orm[o] = orm[o + 3] = 255;
      orm[o + 1] = Math.max(30, Math.min(255, R[i] + (big - 0.5) * 30 + dirt * 60 - worn * 60));
      orm[o + 2] = Math.min(255, metal * 255 + worn * 130);
    }
  }
  return { map: finish(col, size, true), normalMap: finish(nor, size), orm: finish(orm, size) };
}

function bolt(height: Pen, paint: Pen, x: number, y: number, r: number) {
  height.fillStyle = grey(80);
  height.beginPath();
  height.arc(x, y, r * 1.5, 0, 7);
  height.fill();
  height.fillStyle = grey(200);
  height.beginPath();
  height.arc(x, y, r, 0, 7);
  height.fill();
  paint.fillStyle = grey(165);
  paint.beginPath();
  paint.arc(x, y, r, 0, 7);
  paint.fill();
}

/** Wall cladding: four metres square, with seams on whole metres. */
function walls(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  const rnd = seeded(11);
  const panel = (cx: number, cy: number, cw: number, ch: number, kind: string) => {
    const [x, y, w, h] = [cx * u, cy * u, cw * u, ch * u];
    const gap = u * 0.018;
    paint.fillStyle = grey(70);
    paint.fillRect(x, y, w, h);
    height.fillStyle = grey(60);
    height.fillRect(x, y, w, h);
    const tone = 200 + rnd() * 18;
    paint.fillStyle = grey(tone);
    paint.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
    height.fillStyle = grey(150);
    height.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
    rough.fillStyle = grey(115 + rnd() * 50);
    rough.fillRect(x, y, w, h);
    const inset = (m: number, level: number, shade: number) => {
      height.fillStyle = grey(level);
      height.fillRect(x + m, y + m, w - m * 2, h - m * 2);
      paint.fillStyle = grey(shade);
      paint.fillRect(x + m, y + m, w - m * 2, h - m * 2);
    };
    if (kind === 'inset') {
      inset(u * 0.13, 95, tone * 0.62);
      inset(u * 0.155, 128, tone * 0.93);
    } else if (kind === 'vent') {
      inset(u * 0.14, 50, 60);
      for (let v = y + u * 0.18; v < y + h - u * 0.2; v += u * 0.085) {
        height.fillStyle = grey(165);
        height.fillRect(x + u * 0.16, v, w - u * 0.32, u * 0.045);
        paint.fillStyle = grey(tone * 0.8);
        paint.fillRect(x + u * 0.16, v, w - u * 0.32, u * 0.045);
      }
    } else if (kind === 'ribs') {
      for (let v = x + u * 0.16; v < x + w - u * 0.18; v += u * 0.14) {
        height.fillStyle = grey(185);
        height.fillRect(v, y + u * 0.1, u * 0.05, h - u * 0.2);
      }
    } else if (kind === 'hatch') {
      inset(u * 0.1, 175, tone * 0.93);
      inset(u * 0.2, 120, tone * 0.72);
      paint.fillStyle = grey(tone * 1.05);
      paint.fillRect(x + w / 2 - u * 0.16, y + h / 2 - u * 0.035, u * 0.32, u * 0.07);
      height.fillStyle = grey(210);
      height.fillRect(x + w / 2 - u * 0.16, y + h / 2 - u * 0.035, u * 0.32, u * 0.07);
    } else {
      // Plain plate with a stamped line and a serial stripe
      height.fillStyle = grey(115);
      height.fillRect(x + gap, y + h * 0.5, w - gap * 2, u * 0.012);
      paint.fillStyle = grey(tone * 0.72);
      for (let s = 0; s < 5; s++) paint.fillRect(x + u * (0.13 + s * 0.045), y + h - u * 0.17, u * (0.012 + rnd() * 0.02), u * 0.07);
    }
    for (const bx of [0.06, w / u - 0.06]) for (const by of [0.06, h / u - 0.06]) bolt(height, paint, x + bx * u, y + by * u, u * 0.014);
  };
  panel(0, 0, 2, 1, 'plain');
  panel(2, 0, 1, 1, 'vent');
  panel(3, 0, 1, 2, 'inset');
  panel(0, 1, 1, 1, 'hatch');
  panel(1, 1, 2, 2, 'inset');
  panel(0, 2, 1, 2, 'ribs');
  panel(3, 2, 1, 1, 'plain');
  panel(1, 3, 1, 1, 'plain');
  panel(2, 3, 2, 1, 'plain');
  streaks(paint, size, 70, 0.1);
}

/** Dirt running down a wall. */
function streaks(paint: Pen, size: number, count: number, strength: number) {
  const rnd = seeded(23);
  for (let i = 0; i < count; i++) {
    const x = rnd() * size;
    const y = Math.floor(rnd() * 4) * (size / 4);
    const len = size * (0.05 + rnd() * 0.18);
    const g = paint.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, `rgba(20,20,20,${strength * (0.5 + rnd())})`);
    g.addColorStop(1, 'rgba(20,20,20,0)');
    paint.fillStyle = g;
    paint.fillRect(x, y, 2 + rnd() * size * 0.012, len);
  }
}

/** Deck plates: two metres each, with grip studs on some. */
function deck(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  const rnd = seeded(31);
  paint.fillStyle = grey(60);
  paint.fillRect(0, 0, size, size);
  height.fillStyle = grey(60);
  height.fillRect(0, 0, size, size);
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const [x, y, w] = [i * 2 * u, j * 2 * u, 2 * u];
      const tone = 180 + rnd() * 35;
      const gap = u * 0.016;
      paint.fillStyle = grey(tone);
      paint.fillRect(x + gap, y + gap, w - gap * 2, w - gap * 2);
      height.fillStyle = grey(150);
      height.fillRect(x + gap, y + gap, w - gap * 2, w - gap * 2);
      rough.fillStyle = grey(75 + rnd() * 45);
      rough.fillRect(x, y, w, w);
      if ((i + j) % 2 === 0) {
        const m = u * 0.2;
        paint.fillStyle = grey(tone * 0.84);
        paint.fillRect(x + m, y + m, w - m * 2, w - m * 2);
        height.fillStyle = grey(130);
        height.fillRect(x + m, y + m, w - m * 2, w - m * 2);
        rough.fillStyle = grey(150);
        rough.fillRect(x + m, y + m, w - m * 2, w - m * 2);
        height.strokeStyle = grey(200);
        height.lineWidth = u * 0.018;
        const step = u * 0.1;
        for (let a = 0, py = y + m + step; py < y + w - m - step / 2; py += step, a++) {
          for (let b = 0, px = x + m + step; px < x + w - m - step / 2; px += step, b++) {
            const s = (a + b) % 2 ? 1 : -1;
            height.beginPath();
            height.moveTo(px - u * 0.026, py - s * u * 0.026);
            height.lineTo(px + u * 0.026, py + s * u * 0.026);
            height.stroke();
          }
        }
      } else {
        height.fillStyle = grey(110);
        height.fillRect(x + w / 2 - u * 0.007, y + gap, u * 0.014, w - gap * 2);
        height.fillRect(x + gap, y + w * 0.7, w - gap * 2, u * 0.014);
      }
      for (const bx of [0.09, 1.91]) for (const by of [0.09, 1.91]) bolt(height, paint, x + bx * u, y + by * u, u * 0.02);
    }
  }
}

/** One face of a supply crate. */
function crate(paint: Pen, height: Pen, rough: Pen, size: number) {
  const s = size;
  const frame = s * 0.1;
  height.fillStyle = grey(185);
  height.fillRect(0, 0, s, s);
  paint.fillStyle = grey(225);
  paint.fillRect(0, 0, s, s);
  height.fillStyle = grey(70);
  height.fillRect(frame, frame, s - frame * 2, s - frame * 2);
  paint.fillStyle = grey(95);
  paint.fillRect(frame, frame, s - frame * 2, s - frame * 2);
  const m = frame * 1.18;
  height.fillStyle = grey(115);
  height.fillRect(m, m, s - m * 2, s - m * 2);
  paint.fillStyle = grey(165);
  paint.fillRect(m, m, s - m * 2, s - m * 2);
  // Pressed ribs, then a flat plate across the middle
  for (let i = 0; i < 7; i++) {
    height.fillStyle = grey(155);
    height.fillRect(m + (i + 0.5) * ((s - m * 2) / 7) - s * 0.018, m + s * 0.03, s * 0.036, s - m * 2 - s * 0.06);
  }
  height.fillStyle = grey(175);
  height.fillRect(m, s * 0.38, s - m * 2, s * 0.24);
  paint.fillStyle = grey(215);
  paint.fillRect(m, s * 0.38, s - m * 2, s * 0.24);
  rough.fillStyle = grey(110);
  rough.fillRect(m, s * 0.38, s - m * 2, s * 0.24);
  paint.fillStyle = grey(80);
  for (let i = 0; i < 6; i++) {
    const x = s * (0.2 + i * 0.045);
    paint.beginPath();
    paint.moveTo(x, s * 0.56);
    paint.lineTo(x + s * 0.02, s * 0.56);
    paint.lineTo(x + s * 0.06, s * 0.44);
    paint.lineTo(x + s * 0.04, s * 0.44);
    paint.fill();
  }
  paint.fillRect(s * 0.6, s * 0.45, s * 0.2, s * 0.03);
  paint.fillRect(s * 0.6, s * 0.51, s * 0.13, s * 0.03);
  for (const x of [0.05, 0.95]) for (const y of [0.05, 0.35, 0.65, 0.95]) bolt(height, paint, x * s, y * s, s * 0.012);
  streaks(paint, s, 24, 0.12);
}

let made: { wall: Sheet; deck: Sheet; crate: Sheet } | undefined;
/** Every map shares these, so they are made once and kept. */
export function sheets() {
  made ??= {
    wall: sheet(1024, 0.32, 0.035, walls),
    deck: sheet(1024, 0.4, 0.03, deck),
    crate: sheet(512, 0.3, 0.03, crate),
  };
  return made;
}

/** Text or drawing on a see-through canvas. */
export function painted(w: number, h: number, draw: (g: Pen) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
