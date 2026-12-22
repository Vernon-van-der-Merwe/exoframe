/**
 * What armour is made of: paint, bare metal or rubber, with panel lines, bolts, worn edges and stencilled marks drawn on
 * by the graphics card. Shapes carry the numbers it needs, so all of a character still draws in one go.
 */
import * as THREE from 'three';

/** Colours that are a material of their own on every character. */
export const DARK = 0x1b1f27;
export const STEEL = 0x76819a;
export const WHITE = 0xdfe6ee;
export const BRASS = 0xd9a043;

/** How rough, how metallic, and how strongly panel lines show. */
export type Look = [rough: number, metal: number, lines: number];
const PAINT: Look = [0.5, 0.12, 1];
const LOOKS = new Map<number, Look>([
  [STEEL, [0.3, 0.85, 0.55]],
  [BRASS, [0.3, 0.9, 0]],
  [DARK, [0.8, 0.1, 0.5]],
]);
/** Trousers and sleeves: soft, with seams instead of panel lines. */
export const CLOTH: Look = [0.95, 0, 0.3];
export const lookOf = (color: number) => LOOKS.get(color) ?? PAINT;

/** Stencils, in the order they sit in the picture below. */
export const MARKS = ['K7', 'B4', 'W9', 'G2', 'hazard', 'warn', 'arrow', 'bars', 'OSTREN', 'HALVEK', 'NO STEP', 'wing', 'wall', 'claw', 'orbit', 'tally'] as const;
export type Mark = (typeof MARKS)[number];

/** Gives a shape a surface other than its colour's usual one. */
export function look<T extends THREE.BufferGeometry>(geo: T, l: Look): T {
  geo.userData.look = l;
  return geo;
}
/** A small detail: left out of the outline around a fighter. */
export function fine<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.fine = true;
  return geo;
}

let sheet: THREE.Texture | undefined;
function marks() {
  if (sheet) return sheet;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = g.strokeStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineCap = 'butt';
  const path = (pts: number[][], close = true) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (close) g.closePath();
  };
  const draw: Partial<Record<Mark, () => void>> = {
    hazard: () => {
      for (let i = -2; i < 6; i++) {
        path([[i * 28, 92], [i * 28 + 14, 92], [i * 28 + 42, 36], [i * 28 + 28, 36]]);
        g.fill();
      }
    },
    warn: () => {
      g.lineWidth = 9;
      g.lineJoin = 'round';
      path([[64, 22], [108, 100], [20, 100]]);
      g.stroke();
      g.fillRect(59, 48, 10, 28);
      g.fillRect(59, 82, 10, 9);
    },
    arrow: () => {
      for (const y of [20, 50, 80]) {
        path([[64, y], [100, y + 28], [84, y + 28], [64, y + 13], [44, y + 28], [28, y + 28]]);
        g.fill();
      }
    },
    bars: () => {
      [6, 3, 8, 3, 5, 9, 3, 6, 4, 7].reduce((x, w) => (g.fillRect(x, 34, w, 44), x + w + 5), 16);
      g.fillRect(16, 86, 60, 7);
    },
    wing: () => {
      for (const s of [1, -1]) for (const k of [0, 1, 2]) {
        path([[64 + s * 6, 78 + k * 12], [64 + s * (56 - k * 13), 30 + k * 18], [64 + s * (44 - k * 11), 54 + k * 14], [64 + s * 6, 86 + k * 12]]);
        g.fill();
      }
    },
    wall: () => {
      g.lineWidth = 8;
      path([[20, 24], [108, 24], [108, 72], [64, 108], [20, 72]]);
      g.stroke();
      g.fillRect(36, 40, 24, 14);
      g.fillRect(68, 40, 24, 14);
      g.fillRect(52, 62, 24, 14);
    },
    claw: () => {
      for (const x of [0, 26, 52]) {
        path([[34 + x, 18], [46 + x, 22], [32 + x, 108], [22 + x, 84]]);
        g.fill();
      }
    },
    orbit: () => {
      g.lineWidth = 8;
      g.beginPath();
      g.ellipse(64, 64, 48, 20, -0.5, 0, 7);
      g.stroke();
      g.beginPath();
      g.arc(64, 64, 15, 0, 7);
      g.fill();
    },
    tally: () => {
      for (let i = 0; i < 4; i++) g.fillRect(26 + i * 18, 30, 8, 66);
      path([[16, 88], [22, 96], [104, 40], [98, 32]]);
      g.fill();
    },
  };
  MARKS.forEach((m, i) => {
    g.save();
    g.beginPath();
    g.translate((i % 4) * 128, (i >> 2) * 128);
    g.rect(3, 3, 122, 122);
    g.clip();
    if (draw[m]) draw[m]!();
    else {
      g.font = `700 ${m.length < 3 ? 84 : 200 / m.length}px Bahnschrift, "Arial Narrow", Arial, sans-serif`;
      g.fillText(m, 64, 66);
      if (m.length > 2) g.fillRect(16, 92, 96, 5);
    }
    g.restore();
  });
  // Green holds flakes of missing paint, the same at opposite edges so it can repeat
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = '#0f0';
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wrap = [-512, 0, 512];
  for (let i = 0; i < 150; i++) {
    const [x, y, size, turn] = [rnd() * 512, rnd() * 512, 4 + rnd() ** 3 * 26, rnd() * 6];
    const pts = Array.from({ length: 6 }, (_, k) => [Math.cos(k * 1.05) * size * (0.4 + rnd() * 0.7), Math.sin(k * 1.05) * size * (0.2 + rnd() * 0.5)]);
    for (const ox of wrap) for (const oy of wrap) {
      path(pts.map(([a, b]) => [x + ox + a * Math.cos(turn) - b * Math.sin(turn), y + oy + a * Math.sin(turn) + b * Math.cos(turn)]));
      g.fill();
    }
  }
  g.globalCompositeOperation = 'source-over';
  sheet = new THREE.CanvasTexture(c);
  sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping;
  sheet.format = THREE.RGBAFormat;
  sheet.anisotropy = 4;
  return sheet;
}

/** Numbers a shape carries: place on its face and half the face's size, in metres; the look; place in a mark, and which. */
export const SURFACE = { face: 4, look: 3, mark: 3 } as const;

const VERTEX = 'attribute vec4 face; attribute vec3 look; attribute vec3 mark; varying vec4 vFace; varying vec3 vLook; varying vec3 vMark; varying vec3 vRest;\n';

const PAINTED = `#include <color_fragment>
  {
    // Lines fade before they get thinner than a pixel
    float px = length(fwidth(vRest));
    float near = smoothstep(.03, .009, px);
    vec3 base = diffuseColor.rgb;
    float small = min(vFace.z, vFace.w), long_ = max(vFace.z, vFace.w);
    if (small < .0005) diffuseColor.rgb = mix(base, base * 1.35 + .05, .8 * near);
    else {
      vec2 q = vFace.zw - abs(vFace.xy);
      float d = min(q.x, q.y);
      float inset = clamp(small * .24, .005, .045);
      float w = max(inset * .16, px * .75);
      float big = smoothstep(.016, .03, small) * vLook.z;
      float line = smoothstep(w, w * .45, abs(d - inset));
      // A long plate is made of two
      if (long_ > small * 1.9 && long_ < 5.) {
        float along = vFace.z > vFace.w ? vFace.x : vFace.y;
        line = max(line, smoothstep(w, w * .45, abs(along - long_ * .34)) * step(inset, d));
        diffuseColor.rgb *= 1. - .09 * big * step(long_ * .34, along) * step(inset, d);
      }
      diffuseColor.rgb *= 1. + .07 * big * step(d, inset);
      // Bolts in the corners
      if (small > .05 && long_ < 5.) {
        float r = length(q - inset * 1.9) / (inset * .34);
        line = max(line, smoothstep(1.25, 1., r) * smoothstep(.45, .75, r) * step(.9, vLook.z));
      }
      // Paint chipped off along the edges
      vec4 t = texture2D(marks, (vFace.xy + vFace.zw * 3.1) * 1.4);
      float flake = t.g - t.r;
      float chip = smoothstep(.4, .6, flake) * smoothstep(.034, .012, d) * step(0., d) * step(.9, vLook.z) * near;
      diffuseColor.rgb = mix(diffuseColor.rgb, base * .5 + vec3(.26, .29, .36), chip * .7);
      diffuseColor.rgb *= 1. - .72 * line * big * near;
    }
    if (vMark.z > .5 && vMark.x > 0. && vMark.x < 1. && vMark.y > 0. && vMark.y < 1.) {
      float id = floor(vMark.z - .5);
      float m = texture2D(marks, vec2(mod(id, 4.) + vMark.x, 3. - floor(id / 4.) + vMark.y) / 4.).r;
      float light = dot(base, vec3(.3, .6, .1));
      diffuseColor.rgb = mix(diffuseColor.rgb, light > .22 ? base * .12 : vec3(.82, .86, .9), smoothstep(.35, .65, m) * .92);
    }
  }`;

/** Bare metal picks up a hard streak of sky, the way ink on a page would show it. */
const STREAK = `
  {
    vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz;
    float s = dot(reflect(-normalize(vViewPosition), normal), up);
    totalEmissiveRadiance += vec3(.3, .36, .5) * smoothstep(.1, .16, s) * smoothstep(.6, .52, s) * smoothstep(.5, .8, vLook.y);
  }`;

/** Adds all of this to a standard material's shader. */
export function surface(s: THREE.WebGLProgramParametersWithUniforms) {
  s.uniforms.marks = { value: marks() };
  s.vertexShader = VERTEX + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFace = face; vLook = look; vMark = mark; vRest = position;');
  s.fragmentShader =
    'uniform sampler2D marks; varying vec4 vFace; varying vec3 vLook; varying vec3 vMark; varying vec3 vRest;\n' +
    s.fragmentShader
      .replace('#include <color_fragment>', PAINTED)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vLook.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vLook.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + STREAK);
}

/** The same surface for things without joints: loose plates and first-person guns. */
export function armour(more: THREE.MeshStandardMaterialParameters = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...more });
  mat.onBeforeCompile = surface;
  mat.customProgramCacheKey = () => 'armour';
  return mat;
}
