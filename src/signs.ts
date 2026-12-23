/** What people put on the arena: lanes painted on the ground, billboards and neon signs. All names are made up. */
import * as THREE from 'three';
import { handheld } from './state.ts';
import { painted, seeded } from './textures.ts';
import { boxes, current } from './world.ts';

type Pen = CanvasRenderingContext2D;
const FONT = 'Bahnschrift, "Arial Narrow", Arial, sans-serif';

/** Lanes, bays and letters on the ground, as seen from above. Red is white paint, green is orange. */
export function floorPaint(half: number) {
  const size = 1024;
  const t = painted(size, size, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    g.scale(size / (half * 2), size / (half * 2));
    const white = '#f00';
    const orange = '#0f0';
    const line = (w: number, color: string, pts: [number, number][], dash: number[] = []) => {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.setLineDash(dash);
      g.beginPath();
      pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
      g.stroke();
      g.setLineDash([]);
    };
    const { core, pads } = current;
    // Both halves of an arena are the same, turned round
    for (const s of [1, -1]) {
      g.save();
      g.scale(s, s);
      const [a, b] = [half * 0.52, half * 0.86];
      // Two roads: one round the middle, one along the walls
      for (const r of [a, b]) {
        for (const off of [-1.9, 1.9]) line(0.28, white, [[-r - off, r + off], [r + off, r + off], [r + off, -r - off]]);
        line(0.3, white, [[-r, r], [r, r], [r, -r]], [2.4, 2.6]);
      }
      // Crossings, and chevrons that point to the core
      for (let i = -3; i <= 3; i++) {
        g.fillStyle = white;
        g.fillRect(a - 7, i * 1.05 - 0.3, 3.6, 0.6);
        g.fillRect(i * 1.05 - 0.3, a - 7, 0.6, 3.6);
      }
      const from = core.half + 5.5;
      for (const turn of [0, Math.PI / 2]) {
        g.save();
        g.rotate(turn);
        for (let i = 0; i < 3; i++) line(0.55, orange, [[from + i * 1.7 + 1, -1.3], [from + i * 1.7, 0], [from + i * 1.7 + 1, 1.3]]);
        g.restore();
      }
      // Loading bays, hatched
      for (const [x, z] of [[half * 0.7, half * 0.36], [-half * 0.36, half * 0.7]]) {
        line(0.25, orange, [[x - 4, z - 3], [x + 4, z - 3], [x + 4, z + 3], [x - 4, z + 3], [x - 4, z - 3.12]]);
        for (let i = -3; i <= 3; i++) line(0.32, orange, [[x + i - 0.9, z + 2.9], [x + i + 0.9, z - 2.9]]);
      }
      g.restore();
    }
    // A letter in each quarter, readable from the middle
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 6px ${FONT}`;
    g.fillStyle = white;
    ['A', 'B', 'C', 'D'].forEach((letter, i) => {
      g.save();
      g.rotate((i * Math.PI) / 2 + Math.PI / 4);
      g.translate(0, half * 0.53);
      g.fillText(letter, 0, 0);
      g.fillRect(-2.6, 3.3, 5.2, 0.4);
      g.restore();
    });
    // The edge of the core, and a frame to keep clear round every launch pad on the ground
    if (core.floor < 1) line(0.5, orange, [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1.05]].map(([x, z]) => [core.x + x * (core.half + 1), core.z + z * (core.half + 1)]), [1.2, 0.9]);
    for (const { at: [x, y, z] } of pads) if (y < 0.1) line(0.4, orange, [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1.05]].map(([a, b]) => [x + a * 2.1, z + b * 2.1]), [0.7, 0.5]);
  });
  // It holds amounts, not colours
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  return t;
}

/** Billboards: name, line under it, paper, ink, and a drawing. */
const ADS: [string, string, string, string, (g: Pen) => void][] = [
  ['OOMI', 'noodles till late', '#d4543a', '#fbe9cb', (g) => {
    g.fillRect(-52, 0, 104, 10);
    g.beginPath();
    g.arc(0, 8, 46, 0, Math.PI);
    g.fill();
    g.lineWidth = 7;
    for (const x of [-22, 0, 22]) {
      g.beginPath();
      g.moveTo(x, -10);
      g.bezierCurveTo(x + 16, -24, x - 16, -34, x, -50);
      g.stroke();
    }
  }],
  ['ZUBBA', 'so fizzy it hums', '#2b8f86', '#f7edc0', (g) => {
    g.beginPath();
    g.roundRect(-26, -52, 52, 104, 10);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(-30, 22);
    g.lineTo(30, -18);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
    for (const [x, y, r] of [[44, -40, 8], [54, -14, 5], [42, 8, 6]]) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  }],
  ['HALVEK', 'heavy things, moved', '#dd9c36', '#2a2230', (g) => {
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 ? 52 : 38;
      for (const d of [-0.12, 0.12]) g.lineTo(Math.cos(a + d) * r, Math.sin(a + d) * r);
    }
    g.arc(0, 0, 17, 0, 7, true);
    g.fill('evenodd');
  }],
  ['DROSSEL', 'the night line', '#46508f', '#f3dfd0', (g) => {
    for (const k of [0, 1, 2]) {
      g.beginPath();
      g.moveTo(-56 + k * 12, 26 - k * 30);
      g.lineTo(56, -34 - k * 6);
      g.lineTo(10 + k * 10, 36 - k * 26);
      g.fill();
    }
  }],
];
const NEON: [string, string][] = [['OOMI', '#ff6a4a'], ['HOTEL', '#4fd8ff'], ['TOVIK', '#ffd23c'], ['PELLO', '#ff7ad1'], ['OSTREN', '#8dff9a'], ['BATHS', '#6fa8ff'], ['ZUBBA', '#3ff0d8'], ['OPEN', '#ffb35a']];

function sheet() {
  const t = painted(1024, 1024, (g) => {
    g.textBaseline = 'middle';
    ADS.forEach(([name, line, paper, ink, icon], i) => {
      g.save();
      g.beginPath();
      g.translate((i % 2) * 512, (i >> 1) * 256);
      g.rect(0, 0, 512, 256);
      g.clip();
      g.fillStyle = '#0d0a1c';
      g.fillRect(0, 0, 512, 256);
      g.fillStyle = paper;
      g.fillRect(10, 10, 492, 236);
      // Rays behind the drawing, then a solid slab with the name
      g.globalAlpha = 0.16;
      g.fillStyle = '#fff';
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        g.beginPath();
        g.moveTo(110, 122);
        g.lineTo(110 + Math.cos(a) * 700, 122 + Math.sin(a) * 700);
        g.lineTo(110 + Math.cos(a + 0.35) * 700, 122 + Math.sin(a + 0.35) * 700);
        g.fill();
      }
      g.globalAlpha = 1;
      const art = document.createElement('canvas');
      art.width = art.height = 160;
      const p = art.getContext('2d')!;
      p.translate(80, 80);
      p.fillStyle = p.strokeStyle = ink;
      icon(p);
      g.drawImage(art, 22, 34, 176, 176);
      g.fillStyle = ink;
      g.textAlign = 'left';
      g.font = `italic 900 104px "Arial Black", Impact, sans-serif`;
      g.fillText(name, 200, 112, 282);
      g.font = `700 30px ${FONT}`;
      g.fillText(line, 206, 188, 276);
      g.fillRect(206, 208, 270, 6);
      g.restore();
    });
    weather(g, 1024, 512, 900);
    NEON.forEach(([name, color], i) => {
      g.save();
      g.translate(i * 128, 512);
      g.fillStyle = '#0f0b20';
      g.fillRect(0, 0, 128, 512);
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = 7;
      g.strokeRect(12, 12, 104, 488);
      g.textAlign = 'center';
      g.font = `700 84px ${FONT}`;
      const gap = 440 / name.length;
      [...name].forEach((c, k) => g.fillText(c, 64, 40 + (k + 0.5) * gap));
      g.restore();
    });
  });
  return t;
}

/** Brush marks and scratches over a picture that hangs outside. */
function weather(g: Pen, w: number, h: number, n: number) {
  const rnd = seeded(37);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const scratch = i % 6 === 0;
    const [x, y, long, lean] = [rnd() * w, rnd() * h, scratch ? 6 + rnd() * 30 : 40 + rnd() * 120, (rnd() - 0.5) * 0.7];
    g.globalAlpha = scratch ? 0.45 : 0.05 + rnd() * 0.05;
    g.strokeStyle = scratch ? '#2a2430' : rnd() > 0.5 ? '#fff' : '#000';
    g.lineWidth = scratch ? 1 + rnd() * 1.6 : 4 + rnd() * 16;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + long * Math.cos(lean), y + long * Math.sin(lean));
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** What is pasted, sprayed and hung on walls: eight across and two down, each twice as tall as wide; below them four sheets of tarpaulin. */
const BILLS: [paper: string, ink: string, word: string][] = [
  ['#d8c7a0', '#8f3426', 'OOMI'], ['#2f5a60', '#e8dcb8', 'BATHS'], ['#c4603a', '#2b1f22', 'LOUD'], ['#e0d6bc', '#2f4668', 'LOST'],
  ['#8a3a4a', '#f0d8b0', 'TOVIK'], ['#c99a3e', '#2a2430', 'PELLO'], ['#51613c', '#e6dcb4', 'GROW'], ['#3a3550', '#d98a5a', 'NIGHT'],
];
const TARPS = ['#a8562f', '#3f6a68', '#6c6f42', '#7c4a56'];
function bills() {
  // People walk right up to these
  const fine = handheld ? 1 : 2;
  return painted(1024 * fine, 1024 * fine, (g) => {
    const rnd = seeded(53);
    g.clearRect(0, 0, 1024 * fine, 1024 * fine);
    g.scale(fine, fine);
    BILLS.forEach(([paper, ink, word], i) => {
      g.save();
      g.translate(i * 128, 0);
      // Torn round the edges, with a corner gone
      const torn = (x: number, y: number) => [x + (rnd() - 0.5) * 5, y + (rnd() - 0.5) * 5] as const;
      g.beginPath();
      const gone = 14 + rnd() * 40;
      for (let k = 0; k <= 8; k++) g.lineTo(...torn(8 + k * 14 * (1 - gone / 160), 8));
      for (let k = 0; k <= 12; k++) g.lineTo(...torn(120, 8 + gone + (k * (240 - gone)) / 12));
      for (let k = 0; k <= 8; k++) g.lineTo(...torn(120 - k * 14, 248));
      for (let k = 0; k <= 12; k++) g.lineTo(...torn(8, 248 - k * 20));
      g.closePath();
      g.fillStyle = paper;
      g.fill();
      g.clip();
      g.fillStyle = g.strokeStyle = ink;
      g.globalAlpha = 0.92;
      g.lineWidth = 9;
      const kind = i % 4;
      g.beginPath();
      if (kind === 0) g.arc(64, 96, 38, 0, 7);
      else if (kind === 1) for (let k = 0; k < 4; k++) g.rect(22, 52 + k * 26, 84 - k * 14, 14);
      else if (kind === 2) for (let k = 0; k < 7; k++) g.lineTo(26 + k * 13, k % 2 ? 52 : 138);
      else for (let k = 0; k < 9; k++) g.lineTo(64 + Math.cos(k * 2.793) * 44, 96 + Math.sin(k * 2.793) * 44);
      kind === 0 || kind === 1 ? g.fill() : g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `900 ${Math.min(46, 150 / word.length)}px "Arial Black", Impact, sans-serif`;
      g.fillText(word, 64, 178, 104);
      for (let k = 0; k < 3; k++) g.fillRect(24, 206 + k * 11, 80 - k * 18, 4);
      g.restore();
    });
    TARPS.forEach((color, i) => {
      const [x0, y0] = [i * 256, 512];
      g.save();
      g.beginPath();
      g.moveTo(x0 + 6, y0 + 8);
      for (let k = 0; k <= 12; k++) g.lineTo(x0 + 6 + k * 20.3, y0 + 8 + (k % 3 ? 5 : 0));
      for (let k = 12; k >= 0; k--) g.lineTo(x0 + 8 + k * 20, y0 + 226 + Math.sin(k * 1.7 + i) * 14);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.clip();
      // Folds fall from the eyelets
      for (let k = 0; k < 15; k++) {
        const [x, w] = [x0 + rnd() * 256, 6 + rnd() * 18];
        g.fillStyle = k % 3 ? 'rgba(12,8,20,.3)' : 'rgba(255,236,200,.24)';
        g.beginPath();
        g.moveTo(x, y0);
        g.quadraticCurveTo(x + w, y0 + 120, x + (rnd() - 0.5) * 60, y0 + 256);
        g.lineTo(x + w * 1.8, y0 + 256);
        g.quadraticCurveTo(x + w * 1.6, y0 + 120, x + 2, y0);
        g.fill();
      }
      g.fillStyle = 'rgba(20,14,24,.85)';
      for (let k = 0; k <= 4; k++) g.fillRect(x0 + 12 + k * 56, y0 + 14, 8, 8);
      g.strokeStyle = 'rgba(20,14,24,.8)';
      g.lineWidth = 5;
      g.stroke();
      g.restore();
    });
    g.globalCompositeOperation = 'source-atop';
    weather(g, 1024, 768, 900);
    g.globalCompositeOperation = 'source-over';
  });
}

/** Posters in groups at eye height, and tarpaulins over low walls. Lit like everything round them. */
export function pasted(half: number, inside: (p: THREE.Vector3) => boolean) {
  const rnd = seeded(67);
  const [pos, nor, uv, idx]: number[][] = [[], [], [], []];
  const up = new THREE.Vector3(0, 1, 0);
  const [n, u, p, mid] = Array.from({ length: 4 }, () => new THREE.Vector3());
  const put = (along: number, y: number, w: number, h: number, turn: number, off: number, [u0, v0, u1, v1]: number[]) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (a: number, b: number, out: number) => p.copy(mid).addScaledVector(u, along + a * c - b * s).addScaledVector(n, out).setY(y + a * s + b * c);
    for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) if (inside(at(a * w, b * h, 0.12)) || !inside(at(a * w, b * h, -0.06))) return;
    const k = pos.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      at((a - 0.5) * w, (b - 0.5) * h, off);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (const b of boxes) {
    const size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    const edge = Math.max(Math.abs(b.max.x), Math.abs(b.min.x), Math.abs(b.max.z), Math.abs(b.min.z)) > half + 0.5;
    if (size[1] < 2.2 || (b.min.y > 0 && size[1] < 2.6)) continue;
    // Not over windows
    if (!edge && !current.look.clad && size[1] >= 9 && Math.min(size[0], size[2]) >= 4.5) continue;
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const wide = x ? size[2] : size[0];
      if (wide < 2.6 || (x ? size[0] : size[2]) < 0.4) continue;
      n.set(x, 0, z);
      u.crossVectors(up, n);
      mid.set((b.min.x + b.max.x) / 2 + (x * size[0]) / 2, 0, (b.min.z + b.max.z) / 2 + (z * size[2]) / 2);
      for (let from = -wide / 2 + 1.4; from < wide / 2 - 1; from += edge ? 13 : 7) {
        const luck = rnd();
        const [shift, pick] = [rnd() * Math.min(5, wide / 2), rnd()];
        if (luck < 0.24) {
          const count = 1 + Math.floor(rnd() * 3);
          for (let k = 0; k < count; k++) {
            const i = Math.floor(rnd() * 8);
            put(from + shift + k * 0.95, b.min.y + 1.65 + (rnd() - 0.5) * 0.3, 0.84, 1.68, (rnd() - 0.5) * 0.09, 0.012 + k * 0.004, [i / 8, 0.75, (i + 1) / 8, 1]);
          }
        } else if (luck < 0.38 && size[1] < 6 && wide > 4) {
          const i = Math.floor(pick * 4);
          put(from + shift + 0.6, b.max.y - 1.25, 2.9, 2.3, 0, 0.03, [i / 4, 0.25, (i + 1) / 4, 0.5]);
        }
      }
    }
  }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: bills(), alphaTest: 0.5, color: 0xb8b2aa }));
  m.receiveShadow = true;
  return m;
}

/** Hangs signs flat on walls: billboards on free-standing boards, tall neon on city blocks. */
export function signs(half: number, inside: (p: THREE.Vector3) => boolean) {
  const rnd = seeded(29);
  const bright = current.look.signs ?? 0.55;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let ads = 0;
  let neon = 0;
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  const u = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const p = new THREE.Vector3();
  const hang = (w: number, h: number, [u0, v0, u1, v1]: number[], light: number) => {
    // Only where the wall is free all over
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (inside(p.copy(mid).addScaledVector(u, (a * w) / 2).addScaledVector(up, (b * h) / 2).addScaledVector(n, 0.15))) return false;
    const k = pos.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      p.copy(mid).addScaledVector(u, (a - 0.5) * w).addScaledVector(up, (b - 0.5) * h).addScaledVector(n, 0.03);
      pos.push(p.x, p.y, p.z);
      uv.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
      col.push(light, light, light);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    return true;
  };
  for (const b of boxes) {
    const [sx, sy, sz] = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    if (Math.max(Math.abs(b.max.x), Math.abs(b.min.x), Math.abs(b.max.z), Math.abs(b.min.z)) > half + 0.5) continue;
    const board = Math.min(sx, sz) < 2 && Math.max(sx, sz) >= 10 && sy >= 8;
    const tall = Math.min(sx, sz) >= 4.5 && sy >= 9 && !current.look.clad;
    if (!board && !tall) continue;
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [wide, deep] = x ? [sz, sx] : [sx, sz];
      if (board && deep > wide) continue;
      n.set(x, 0, z);
      u.crossVectors(up, n);
      mid.set((b.min.x + b.max.x) / 2 + (x * sx) / 2, 0, (b.min.z + b.max.z) / 2 + (z * sz) / 2);
      if (board) {
        const w = Math.min(wide - 2.4, (sy - 2.4) * 2);
        mid.y = b.min.y + sy / 2 - 0.1;
        const i = (ads + (ads >> 2)) % 4;
        if (hang(w, w / 2, [(i % 2) / 2, 0.75 - (i >> 1) * 0.25, (i % 2) / 2 + 0.5, 1 - (i >> 1) * 0.25], bright)) ads++;
      } else if (rnd() > 0.45) {
        const h = Math.min(8, sy * 0.6);
        mid.y = b.max.y - 1.4 - h / 2;
        mid.addScaledVector(u, (wide / 2 - h / 8 - 0.7) * (rnd() > 0.5 ? 1 : -1));
        const i = neon % 8;
        if (hang(h / 4, h, [i / 8, 0, (i + 1) / 8, 0.5], bright * 1.8)) neon++;
      }
    }
  }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: sheet(), vertexColors: true }));
}
