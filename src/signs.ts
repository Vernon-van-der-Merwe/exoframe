/** What people put on the arena: lanes painted on the ground, billboards and neon signs. All names are made up. */
import * as THREE from 'three';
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
  ['OOMI', 'noodles till late', '#ff5a3c', '#fff1d6', (g) => {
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
  ['ZUBBA', 'so fizzy it hums', '#17b8a6', '#fff7c9', (g) => {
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
  ['HALVEK', 'heavy things, moved', '#ffb02e', '#241a3a', (g) => {
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 ? 52 : 38;
      for (const d of [-0.12, 0.12]) g.lineTo(Math.cos(a + d) * r, Math.sin(a + d) * r);
    }
    g.arc(0, 0, 17, 0, 7, true);
    g.fill('evenodd');
  }],
  ['DROSSEL', 'the night line', '#5a4bff', '#ffe4f3', (g) => {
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

/** Hangs signs flat on walls: billboards on free-standing boards, tall neon on city blocks. */
export function signs(half: number, inside: (p: THREE.Vector3) => boolean) {
  const rnd = seeded(29);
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
        if (hang(w, w / 2, [(i % 2) / 2, 0.75 - (i >> 1) * 0.25, (i % 2) / 2 + 0.5, 1 - (i >> 1) * 0.25], 0.7)) ads++;
      } else if (rnd() > 0.45) {
        const h = Math.min(8, sy * 0.6);
        mid.y = b.max.y - 1.4 - h / 2;
        mid.addScaledVector(u, (wide / 2 - h / 8 - 0.7) * (rnd() > 0.5 ? 1 : -1));
        const i = neon % 8;
        if (hang(h / 4, h, [i / 8, 0, (i + 1) / 8, 0.5], 1.15)) neon++;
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
