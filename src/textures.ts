/** Surface textures, drawn in code. Colours stay grey so each map tints them with its own. */
import * as THREE from 'three';
import { handheld } from './state.ts';

export interface Sheet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** red: window glass, green: roughness, blue: metalness */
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

/**
 * What makes a surface look painted by hand, the same at opposite edges so it can repeat. It is laid on walls and armour
 * in their own space, never on the screen, so it stays put. Red: brush strokes, light and dark. Green: where paint flakes
 * off, higher first. Blue: rows of pen strokes. Alpha: dirt that has run down.
 */
let brush: THREE.Texture | undefined;
export function brushTexture() {
  if (brush) return brush;
  const size = handheld ? 512 : 1024;
  const rnd = seeded(61);
  const layer = (back: number, draw: (g: Pen) => void) => {
    const g = pen(size, back);
    g.scale(size / 512, size / 512);
    draw(g);
    return g.getImageData(0, 0, size, size).data;
  };
  /** Draws something again where it sticks out over an edge. */
  const wrapped = (g: Pen, x: number, y: number, reach: number, draw: () => void) => {
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      if (x + ox < -reach || x + ox > 512 + reach || y + oy < -reach || y + oy > 512 + reach) continue;
      g.save();
      g.translate(x + ox, y + oy);
      draw();
      g.restore();
    }
  };
  const strokes = layer(128, (g) => {
    g.lineCap = 'round';
    // Broad ones first, then shorter ones over them. Every stroke is a bundle of bristles, each of its own tone
    for (let i = 0; i < 420; i++) {
      const k = i / 420;
      const [x, y] = [rnd() * 512, rnd() * 512];
      const [long, wide] = [150 - 105 * k + rnd() * 50, 34 - 22 * k];
      const tone = 128 + (rnd() - 0.5) * (150 - 30 * k);
      const turn = (rnd() - 0.5) * 0.7 + (rnd() > 0.86 ? 1.3 : 0);
      const bend = (rnd() - 0.5) * 26;
      const hairs = Array.from({ length: Math.round(wide / 2.6) }, () => [rnd(), rnd(), rnd()]);
      wrapped(g, x, y, long, () => {
        g.rotate(turn);
        hairs.forEach(([a, b, c], n) => {
          const at = ((n + 0.5) / hairs.length - 0.5) * wide;
          g.globalAlpha = 0.3 + 0.4 * a;
          g.strokeStyle = grey(Math.round(tone + (b - 0.5) * 34));
          g.lineWidth = 2 + c * 2.6;
          g.beginPath();
          g.moveTo(-long / 2 + a * 16, at);
          g.quadraticCurveTo(0, at + bend, long / 2 - b * 26, at);
          g.stroke();
        });
      });
    }
  });
  const pens = layer(0, (g) => {
    // Rows of parallel strokes, none quite like the next
    g.lineCap = 'round';
    for (let j = 0; j < 8; j++) for (let i = 0; i < 32; i++) {
      const [x, y] = [i * 16 + (rnd() - 0.5) * 4 + (j % 2) * 8, j * 64 + 32 + (rnd() - 0.5) * 12];
      const [long, lean, wide] = [58 + rnd() * 26, 20 + rnd() * 5, 1.6 + rnd() * 2.2];
      wrapped(g, x, y, 60, () => {
        g.strokeStyle = grey(200 + Math.round(rnd() * 55));
        for (const [from, w] of [[0.5, wide * 0.6], [0.3, wide]]) {
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(lean * from, -long * from);
          g.quadraticCurveTo(2, 0, -lean * from, long * from);
          g.stroke();
        }
      });
    }
  });
  const runs = layer(0, (g) => {
    for (let i = 0; i < 90; i++) {
      const [x, y, long, wide, dark] = [rnd() * 512, rnd() * 512, 60 + rnd() ** 2 * 330, 2 + rnd() ** 2 * 16, 60 + rnd() * 150];
      wrapped(g, x, y, long + 20, () => {
        const down = g.createLinearGradient(0, 0, 0, long);
        down.addColorStop(0, `rgba(255,255,255,${dark / 255})`);
        down.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = down;
        g.beginPath();
        g.moveTo(-wide / 2, 0);
        g.lineTo(wide / 2, 0);
        g.lineTo(wide / 5, long);
        g.lineTo(-wide / 5, long);
        g.fill();
      });
    }
  });
  const d = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => cloud[(y & (N - 1)) * N + (x & (N - 1))];
  const step = N / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Canvas rows run down, texture rows run up
      const o = ((size - 1 - y) * size + x) * 4;
      const [cx, cy] = [x * step, y * step];
      const fine = at(cx * 4 + 40, cy * 4 + 90);
      d[o] = strokes[i];
      d[o + 1] = 255 * Math.max(0, Math.min(1, at(cx * 2 + 17, cy * 2 + 60) * 0.62 + fine * 0.38 + (strokes[i] - 128) / 700));
      d[o + 2] = pens[i];
      d[o + 3] = runs[i] * (0.6 + 0.4 * fine);
    }
  }
  return (brush = finish(d, size));
}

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
function sheet(size: number, metal: number, bump: number, draw: (paint: Pen, height: Pen, rough: Pen, size: number, glass: Pen) => void): Sheet {
  const paint = pen(size, 205);
  const glass = pen(size, 0);
  const height = pen(size, 150);
  const rough = pen(size, 140);
  draw(paint, height, rough, size, glass);
  const G = glass.getImageData(0, 0, size, size).data;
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
      orm[o] = G[i];
      orm[o + 3] = 255;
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

/** Wall cladding: four metres square. A kick plate at the foot, large plates above it, and a service channel on top. */
function walls(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  const rnd = seeded(11);
  const fill = (x: number, y: number, w: number, h: number, level: number, shade: number, gloss?: number) => {
    height.fillStyle = grey(level);
    height.fillRect(x * u, y * u, w * u, h * u);
    paint.fillStyle = grey(shade);
    paint.fillRect(x * u, y * u, w * u, h * u);
    if (gloss !== undefined) {
      rough.fillStyle = grey(gloss);
      rough.fillRect(x * u, y * u, w * u, h * u);
    }
  };
  const plate = (x: number, y: number, w: number, h: number, tone: number, bolts = true) => {
    const g = 0.018;
    fill(x, y, w, h, 60, 46);
    fill(x + g, y + g, w - g * 2, h - g * 2, 150, tone, 115 + rnd() * 40);
    if (bolts) for (const bx of [0.08, w - 0.08]) for (const by of [0.08, h - 0.08]) bolt(height, paint, (x + bx) * u, (y + by) * u, u * 0.016);
  };
  const inset = (x: number, y: number, w: number, h: number, tone: number) => {
    fill(x, y, w, h, 100, tone * 0.5);
    fill(x + 0.025, y + 0.025, w - 0.05, h - 0.05, 130, tone * 0.96);
  };
  // Large plates
  plate(0, 1, 2, 2, 207);
  inset(0.18, 1.2, 1.64, 1.6, 207);
  plate(2, 1, 1.5, 2, 203);
  plate(3.5, 1, 0.5, 2, 197, false);
  for (let i = 0; i < 3; i++) fill(3.6 + i * 0.12, 1.12, 0.05, 1.76, 185, 208);
  // A hatch and a stamped serial on the second one
  inset(2.55, 1.95, 0.6, 0.85, 200);
  fill(2.62, 2.3, 0.1, 0.18, 200, 225);
  paint.fillStyle = grey(148);
  for (let s = 0; s < 6; s++) paint.fillRect((2.16 + s * 0.05) * u, 1.16 * u, u * (0.014 + rnd() * 0.02), u * 0.09);
  // Kick plates, one with a vent
  plate(0, 3, 1, 1, 190);
  plate(1, 3, 3, 1, 194);
  fill(0.16, 3.22, 0.68, 0.56, 50, 62);
  for (let i = 0; i < 6; i++) fill(0.18, 3.25 + i * 0.088, 0.64, 0.045, 165, 165);
  fill(1.03, 3.62, 2.94, 0.02, 100, 150);
  // Service channel: two pipes in a recess, held by brackets
  plate(0, 0, 4, 1, 201, false);
  fill(0, 0.3, 4, 0.4, 80, 118, 150);
  for (const [y, r] of [[0.41, 0.055], [0.57, 0.075]] as const) {
    for (let k = -5; k <= 5; k++) fill(0, y + (k / 5) * r - 0.006, 4, r * 0.24, 95 + 95 * Math.sqrt(1 - (k / 5.4) ** 2), 176, 90);
  }
  for (const x of [0.5, 1.83, 3.16]) {
    fill(x, 0.27, 0.13, 0.46, 205, 192);
    for (const y of [0.31, 0.69]) bolt(height, paint, (x + 0.065) * u, y * u, u * 0.014);
  }
  streaks(paint, size, 34, 0.09);
}

/** Brickwork: courses of a quarter metre, a few bricks proud or burnt darker. */
function bricks(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  const rnd = seeded(19);
  paint.fillStyle = grey(128);
  paint.fillRect(0, 0, size, size);
  height.fillStyle = grey(85);
  height.fillRect(0, 0, size, size);
  rough.fillStyle = grey(215);
  rough.fillRect(0, 0, size, size);
  for (let row = 0; row < 16; row++) {
    // Every eighth course stands on end, as a band
    const band = row % 8 === 7;
    const n = band ? 32 : 8;
    const w = 4 / n;
    for (let i = 0; i <= n; i++) {
      const x = (i - (row % 2 && !band ? 0.5 : 0)) * w;
      const odd = rnd();
      const tone = i === n ? 200 : 192 + odd * 16 - (odd > 0.94 ? 40 : 0);
      const m = 0.013;
      height.fillStyle = grey(band ? 172 : odd > 0.88 ? 178 : 150);
      height.fillRect((x + m) * u, (row * 0.25 + m) * u, (w - m * 2) * u, (0.25 - m * 2) * u);
      paint.fillStyle = grey(tone);
      paint.fillRect((x + m) * u, (row * 0.25 + m) * u, (w - m * 2) * u, (0.25 - m * 2) * u);
    }
  }
  streaks(paint, size, 26, 0.12);
}

/** Pressed steel: upright ribs between two rails. */
function ribs(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  rough.fillStyle = grey(120);
  rough.fillRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    const x = i * 0.25;
    for (const [from, to, level, shade] of [[0, 0.05, 120, 188], [0.05, 0.16, 175, 204], [0.16, 0.21, 125, 192], [0.21, 0.25, 95, 174]] as const) {
      height.fillStyle = grey(level);
      height.fillRect((x + from) * u, 0, (to - from) * u + 1, size);
      paint.fillStyle = grey(shade);
      paint.fillRect((x + from) * u, 0, (to - from) * u + 1, size);
    }
  }
  for (const y of [0, 2]) {
    height.fillStyle = grey(60);
    height.fillRect(0, y * u, size, 0.26 * u);
    height.fillStyle = grey(200);
    height.fillRect(0, (y + 0.02) * u, size, 0.22 * u);
    paint.fillStyle = grey(200);
    paint.fillRect(0, (y + 0.02) * u, size, 0.22 * u);
    for (let i = 0; i < 8; i++) bolt(height, paint, (i + 0.5) * 0.5 * u, (y + 0.13) * u, u * 0.022);
  }
  streaks(paint, size, 30, 0.12);
}

/** The side of a city block: a storey every four metres, with four windows in it. The red of its `orm` marks the glass. */
function facade(paint: Pen, height: Pen, rough: Pen, size: number, glass: Pen) {
  const u = size / 4;
  const box = (x: number, y: number, w: number, h: number, level: number, shade: number, gloss = 140) => {
    height.fillStyle = grey(level);
    height.fillRect(x * u, y * u, w * u, h * u);
    paint.fillStyle = grey(shade);
    paint.fillRect(x * u, y * u, w * u, h * u);
    rough.fillStyle = grey(gloss);
    rough.fillRect(x * u, y * u, w * u, h * u);
  };
  box(0, 0, 4, 4, 140, 200);
  // Ledge between storeys
  box(0, 3.62, 4, 0.38, 185, 212);
  box(0, 3.58, 4, 0.04, 70, 120);
  for (let i = 0; i < 4; i++) {
    box(i - 0.07, 0, 0.14, 3.58, 172, 206);
    box(i + 0.16, 0.7, 0.68, 1.95, 90, 110);
    box(i + 0.2, 0.74, 0.6, 1.87, 60, 70, 40);
    box(i + 0.2, 1.62, 0.6, 0.05, 110, 130);
    box(i + 0.13, 2.68, 0.74, 0.1, 190, 215);
    glass.fillStyle = '#fff';
    glass.fillRect((i + 0.2) * u, 0.74 * u, 0.6 * u, 0.88 * u);
    glass.fillRect((i + 0.2) * u, 1.67 * u, 0.6 * u, 0.94 * u);
    box(i + 0.2, 3.0, 0.6, 0.36, 128, 190);
  }
  streaks(paint, size, 30, 0.1);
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
      // Nearly the same tone all over: from far away differences would break the floor into blotches
      const tone = 196 + rnd() * 6;
      const gap = u * 0.016;
      paint.fillStyle = grey(tone);
      paint.fillRect(x + gap, y + gap, w - gap * 2, w - gap * 2);
      height.fillStyle = grey(150);
      height.fillRect(x + gap, y + gap, w - gap * 2, w - gap * 2);
      rough.fillStyle = grey(95 + rnd() * 20);
      rough.fillRect(x, y, w, w);
      if (!i && !j) {
        const m = u * 0.2;
        paint.fillStyle = grey(tone * 0.95);
        paint.fillRect(x + m, y + m, w - m * 2, w - m * 2);
        height.fillStyle = grey(130);
        height.fillRect(x + m, y + m, w - m * 2, w - m * 2);
        rough.fillStyle = grey(125);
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

export type Kind = 'wall' | 'deck' | 'paving' | 'crate' | 'brick' | 'ribs' | 'facade' | 'concrete';
/** Stone slabs in rows that do not line up, with a gutter now and then. */
function paving(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  const rnd = seeded(47);
  for (const [p, tone] of [[paint, 120], [height, 70], [rough, 190]] as const) {
    p.fillStyle = grey(tone);
    p.fillRect(0, 0, size, size);
  }
  const slab = (x: number, y: number, w: number, h: number) => {
    const m = 0.014;
    const tone = 194 + rnd() * 9;
    for (const at of x + w > 4 ? [x, x - 4] : [x]) {
      height.fillStyle = grey(150);
      height.fillRect((at + m) * u, (y + m) * u, (w - m * 2) * u, (h - m * 2) * u);
      paint.fillStyle = grey(tone);
      paint.fillRect((at + m) * u, (y + m) * u, (w - m * 2) * u, (h - m * 2) * u);
    }
  };
  [[0, 0, [1.4, 1.2, 1.4]], [1, 0.6, [1, 1.6, 1.4]], [2, 0.2, [1.2, 1.4, 1.4]], [3, 0.9, [1.6, 1.2, 1.2]]].forEach(([y, from, widths]) => {
    let x = from as number;
    for (const w of widths as number[]) {
      slab(x % 4, y as number, w, 1);
      x += w;
    }
  });
}

/** Poured concrete: four metres square, in tall castings with the marks of the boards and the holes of the ties. */
function concrete(paint: Pen, height: Pen, rough: Pen, size: number) {
  const u = size / 4;
  const rnd = seeded(83);
  rough.fillStyle = grey(225);
  rough.fillRect(0, 0, size, size);
  const box = (p: Pen, x: number, y: number, w: number, h: number, v: number) => {
    p.fillStyle = grey(v);
    p.fillRect(x * u, y * u, w * u, h * u);
  };
  for (const x of [0, 2]) for (const [y, h] of [[0, 1.5], [1.5, 2.5]]) {
    const w = 2;
    const tone = 194 + rnd() * 14;
    box(paint, x, y, w, h, tone);
    box(height, x, y, w, h, 146 + rnd() * 8);
    // Boards it was cast in
    for (let k = 0; k < 8; k++) {
      box(paint, x, y + (k * h) / 8, w, h / 8, tone + (rnd() - 0.5) * 16);
      box(height, x, y + (k * h) / 8, w, 0.012, 128);
    }
    // The joint round every casting
    for (const [p, v, t] of [[height, 60, 0.03], [paint, 52, 0.022]] as const) {
      box(p, x, y, w, t, v);
      box(p, x, y, t, h, v);
    }
    for (const hx of [0.3, w - 0.3]) for (const hy of [0.3, h - 0.3]) {
      for (const [p, v, r] of [[height, 70, 0.045], [paint, 70, 0.032]] as const) {
        p.fillStyle = grey(v);
        p.beginPath();
        p.arc((x + hx) * u, (y + hy) * u, r * u, 0, 7);
        p.fill();
      }
    }
  }
  streaks(paint, size, 40, 0.16);
}

const made: Partial<Record<Kind, Sheet>> = {};
/** Every map shares these, so each is made once, when a map first needs it, and kept. */
export function sheetOf(kind: Kind) {
  return (made[kind] ??= {
    wall: () => sheet(1024, 0.32, 0.035, walls),
    deck: () => sheet(1024, 0.4, 0.03, deck),
    paving: () => sheet(1024, 0.03, 0.03, paving),
    crate: () => sheet(512, 0.3, 0.03, crate),
    concrete: () => sheet(1024, 0.02, 0.03, concrete),
    brick: () => sheet(1024, 0.02, 0.035, bricks),
    ribs: () => sheet(512, 0.45, 0.03, ribs),
    facade: () => sheet(512, 0.2, 0.03, facade),
  }[kind]());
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
