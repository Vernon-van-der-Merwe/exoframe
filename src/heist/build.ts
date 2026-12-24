/**
 * Draws the building at night. How bright a spot on a wall is comes from the same numbers as everything else (light.ts),
 * worked out once for every lamp by itself, so that a lamp that goes out only has to be taken away again.
 */
import * as THREE from 'three';
import { rayWorld } from '../world.ts';
import type { Arena } from '../arena.ts';
import { clear, fade, GLOOM, MOON, MOON_AT } from './light.ts';
import { heist, roomAt, smoothAt, WALL } from './map.ts';

/** How far apart the spots are whose light is worked out, and how wide the picture that holds them is. */
const STEP = 0.36;
const WIDE = 1024;

/** Warm lamps, cold moon. */
const WARM = [1, 0.8, 0.52];
const COLD = [0.5, 0.68, 1];
/** What the walls are drawn with: brighter than the numbers, so that light places look light. */
const GAIN = 1.5;

interface Lit {
  /** places in the picture, and how much this lamp gives each */
  at: Uint32Array;
  e: Float32Array;
}
export interface Lamps {
  /** Puts lamps out, or on again. */
  show: (out: Set<number>) => void;
}
export let lamps: Lamps = { show: () => {} };

function bake() {
  const { quads } = heist;
  // Every face gets a rectangle, with a spot to spare round it
  const size = quads.map((q) => [Math.max(2, Math.ceil(q.w / STEP) + 1), Math.max(2, Math.ceil(q.h / STEP) + 1)]);
  const order = quads.map((_, i) => i).sort((a, b) => size[b][1] - size[a][1]);
  const at: [number, number][] = [];
  let [x, y, row] = [1, 1, 0];
  for (const i of order) {
    const [w, h] = size[i];
    if (x + w + 1 > WIDE) (x = 1), (y += row + 1), (row = 0);
    at[i] = [x, y];
    x += w + 1;
    row = Math.max(row, h);
  }
  const high = 2 ** Math.ceil(Math.log2(y + row + 1));
  const moon = new Float32Array(WIDE * high);
  const from = heist.lamps.map((l) => new THREE.Vector3(...l.at));
  const lists = heist.lamps.map(() => ({ at: [] as number[], e: [] as number[] }));
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const to = new THREE.Vector3();
  quads.forEach((q, i) => {
    const [w, h] = size[i];
    n.set(...q.n);
    const sun = n.dot(MOON_AT);
    // Lamps that can reach this face at all
    const near = from.map((_, k) => k).filter((k) => {
      to.set(...q.o);
      const d = p.copy(from[k]).sub(to);
      const off = d.dot(n);
      if (off < 0.02 || off > heist.lamps[k].reach) return false;
      const u = d.x * q.u[0] + d.y * q.u[1] + d.z * q.u[2];
      const v = d.x * q.v[0] + d.y * q.v[1] + d.z * q.v[2];
      const r = heist.lamps[k].reach;
      return u > -r && u < q.w + r && v > -r && v < q.h + r;
    });
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) {
      const id = (at[i][1] + b) * WIDE + at[i][0] + a;
      // A little inside the edge, or corners would count as being in the wall
      const u = Math.max(0.03, Math.min(q.w - 0.03, (q.w * a) / (w - 1)));
      const v = Math.max(0.03, Math.min(q.h - 0.03, (q.h * b) / (h - 1)));
      p.set(q.o[0] + q.u[0] * u + q.v[0] * v + q.n[0] * 0.03, q.o[1] + q.u[1] * u + q.v[1] * v + q.n[1] * 0.03, q.o[2] + q.u[2] * u + q.v[2] * v + q.n[2] * 0.03);
      if (sun > 0.05 && rayWorld(p, MOON_AT) === Infinity) moon[id] = MOON * (0.45 + 0.55 * sun);
      for (const k of near) {
        to.subVectors(from[k], p);
        const d = to.length();
        const e = fade(heist.lamps[k], d);
        if (e < 0.004) continue;
        const slant = to.dot(n) / d;
        if (slant < 0 || !clear(p, from[k])) continue;
        lists[k].at.push(id);
        lists[k].e.push(e * (0.35 + 0.65 * slant));
      }
    }
  });
  const lit: Lit[] = lists.map((l) => ({ at: new Uint32Array(l.at), e: new Float32Array(l.e) }));
  return { size, at, high, moon, lit };
}

function geometry(size: number[][], at: [number, number][], high: number) {
  const { quads } = heist;
  const pos = new Float32Array(quads.length * 12);
  const nor = new Float32Array(quads.length * 12);
  const col = new Float32Array(quads.length * 12);
  const uv = new Float32Array(quads.length * 8);
  const grip = new Float32Array(quads.length * 4);
  const index = new Uint32Array(quads.length * 6);
  const color = new THREE.Color();
  const tint = new THREE.Color();
  const rooms = new Map(heist.rooms.map((r) => [r.name, r.tint]));
  quads.forEach((q, i) => {
    const mid = q.o.map((o, k) => o + (q.u[k] * q.w + q.v[k] * q.h) / 2 + q.n[k] * 0.4);
    const own = rooms.get(roomAt(mid[0], mid[1] - 0.1, mid[2]));
    color.set(q.color);
    if (own !== undefined) color.lerp(tint.set(own), q.n[1] < 0 ? 0.35 : 0.6);
    // What walls are made of says whether spies can climb them, see `surface`
    const upright = Math.abs(q.n[1]) < 0.5;
    const smooth = upright && smoothAt(mid[0], mid[1], mid[2], q.n[0], q.n[2]);
    grip.fill(!upright ? 0 : smooth ? 3 : q.color === WALL ? 1 : 2, i * 4, i * 4 + 4);
    if (smooth) color.lerp(tint.set(GLAZE), 0.55);
    // Floors a little darker than walls, so that rooms read as rooms
    color.multiplyScalar(q.n[1] > 0 ? 0.8 : q.n[1] < 0 ? 0.7 : 1);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b], k) => {
      for (let c = 0; c < 3; c++) {
        pos[i * 12 + k * 3 + c] = q.o[c] + q.u[c] * q.w * a + q.v[c] * q.h * b;
        nor[i * 12 + k * 3 + c] = q.n[c];
      }
      col.set([color.r, color.g, color.b], i * 12 + k * 3);
      uv.set([(at[i][0] + 0.5 + a * (size[i][0] - 1)) / WIDE, (at[i][1] + 0.5 + b * (size[i][1] - 1)) / high], i * 8 + k * 2);
    });
    index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('grip', new THREE.BufferAttribute(grip, 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** Smooth walls are pale and cold, whatever the room. */
const GLAZE = 0xa9d3e6;
/**
 * Stone in courses, with joints that fingers and toes fit into; everything else with rungs of light and shade across it.
 * What is too smooth to climb is large, glossy panels with a slanting gleam and nothing across them.
 */
function surface(m: THREE.MeshLambertMaterial) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float grip;\nvarying float vGrip;\nvarying vec3 vSpot;\nvarying vec3 vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrip = grip; vSpot = position; vOut = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vGrip; varying vec3 vSpot; varying vec3 vOut;
      // How much of a line this wide lies in this pixel, for lines 1 apart. Far away it is an even grey
      float seam(float x, float wide) {
        float w = max(fwidth(x), 1e-4);
        float d = abs(fract(x + .5) - .5);
        return mix(1. - smoothstep(wide * .5 - w * .5, wide * .5 + w * .5, d), wide, smoothstep(.25, .8, w));
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (vGrip > .5) {
        float along = abs(vOut.x) > .5 ? vSpot.z : vSpot.x;
        if (vGrip < 1.5) {
          float row = vSpot.y / .42;
          float n = floor(row);
          float col = along / .95 + fract(n * .5);
          float one = fract(sin(dot(vec2(floor(col), n), vec2(12.99, 78.23))) * 437.58);
          float near = 1. - smoothstep(.1, .5, fwidth(col));
          diffuseColor.rgb *= 1. + (one - .5) * .16 * near;
          diffuseColor.rgb *= 1. - .42 * max(seam(row, .1), seam(col, .045));
        } else if (vGrip < 2.5) {
          diffuseColor.rgb *= 1. - .3 * seam(vSpot.y / .36, .16);
        } else {
          float gleam = fract((along + vSpot.y * .6) / 2.4);
          diffuseColor.rgb *= 1. + .3 * (smoothstep(.32, .36, gleam) - smoothstep(.5, .54, gleam)) + .18 * (smoothstep(.6, .62, gleam) - smoothstep(.65, .67, gleam));
          diffuseColor.rgb *= 1. - .5 * seam(along / 2.4, .012);
        }
      }`);
  };
  return m;
}

function night() {
  const g = new THREE.BufferGeometry();
  const p: number[] = [];
  const c: number[] = [];
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2;
    const y = rnd() ** 0.7;
    const r = Math.sqrt(1 - y * y);
    p.push(Math.cos(a) * r * 400, y * 400 - 20, Math.sin(a) * r * 400);
    const l = 0.25 + rnd() ** 3 * 0.9;
    c.push(l * 0.85, l * 0.92, l);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, toneMapped: false }));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(16, 40), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false, toneMapped: false }));
  moon.position.copy(MOON_AT).multiplyScalar(390);
  moon.lookAt(0, 0, 0);
  const group = new THREE.Group();
  group.add(stars, moon);
  return group;
}

/** Stands in for `buildArena` while the building is the loaded map. */
export function buildHeist(): Arena {
  const { size, at, high, moon, lit } = bake();
  const data = new Uint8Array(WIDE * high * 4);
  const sum = new Float32Array(WIDE * high);
  for (const l of lit) l.at.forEach((id, i) => (sum[id] += l.e[i]));
  const map = new THREE.DataTexture(data, WIDE, high, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));
  const paint = (id: number) => {
    for (let c = 0; c < 3; c++) data[id * 4 + c] = srgb(Math.min(1, (GLOOM * COLD[c] + moon[id] * COLD[c] * 1.5 + Math.max(0, sum[id]) * WARM[c]) / 1.6));
    data[id * 4 + 3] = 255;
  };
  for (let i = 0; i < sum.length; i++) paint(i);
  map.needsUpdate = true;
  map.channel = 0;

  const group = new THREE.Group();
  const walls = new THREE.Mesh(geometry(size, at, high), surface(new THREE.MeshLambertMaterial({ vertexColors: true, lightMap: map, lightMapIntensity: 1.6 * GAIN * Math.PI })));
  walls.castShadow = walls.receiveShadow = true;
  group.add(walls);

  // The lamps themselves: a flat box under the ceiling
  const box = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), new THREE.MeshBasicMaterial({ toneMapped: false }), heist.lamps.length);
  const m = new THREE.Matrix4();
  heist.lamps.forEach((l, i) => box.setMatrixAt(i, m.makeTranslation(l.at[0], l.at[1] + 0.1, l.at[2])));
  const on = new THREE.Color(2.4, 1.9, 1.15);
  const off = new THREE.Color(0.05, 0.05, 0.06);
  group.add(box);
  const now = new Set<number>();
  lamps = {
    show(out) {
      heist.lamps.forEach((_, i) => {
        if (out.has(i) === now.has(i)) return;
        const by = out.has(i) ? -1 : 1;
        by < 0 ? now.add(i) : now.delete(i);
        lit[i].at.forEach((id, k) => ((sum[id] += by * lit[i].e[k]), paint(id)));
        map.needsUpdate = true;
      });
      heist.lamps.forEach((_, i) => box.setColorAt(i, now.has(i) ? off : on));
      box.instanceColor!.needsUpdate = true;
    },
  };
  lamps.show(new Set());

  const sky = night();
  group.add(sky);
  return {
    group,
    // A plain colour does as a background; there is nothing for metal to reflect at night
    sky: { group: sky, background: new THREE.Color(0x0a1022) as unknown as THREE.Texture, environment: null as unknown as THREE.Texture, fog: new THREE.Color(0x0a1022), update: () => {}, dispose: () => {} },
    update: () => {},
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        const k = o as THREE.Mesh;
        if (!k.geometry) return;
        k.geometry.dispose();
        (k.material as THREE.Material).dispose();
      });
      map.dispose();
    },
  };
}
