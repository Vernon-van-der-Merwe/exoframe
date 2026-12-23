/** Shapes, materials and plants for the rough arena scenes. For pictures only: nothing here is solid. */
import * as THREE from 'three';
import { noiseTexture, seeded } from '/src/textures.ts';

export type P = [number, number, number];
export type Kind = 'wood' | 'deck' | 'earth' | 'ceramic' | 'tile' | 'plaster' | 'copper' | 'solar' | 'cloth' | 'stone' | 'metal' | 'soil' | 'water' | 'fall' | 'glass' | 'algae' | 'glow' | 'bush' | 'screen' | 'rock' | 'layers' | 'land' | 'shingle' | 'pane' | 'turf';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** What each material looks like close by. `m` are metres along and across a surface, `W` the place in the world. */
const PATTERN: Record<Kind, string> = {
  wood: `
    float lam = floor(m.y / .14 + .001), h = hash(vec2(lam, 3.));
    float grain = tex(vec2(m.x * .05 + h, m.y * 1.3 + h * 7.)).r;
    c *= (.78 + .42 * grain) * (.93 + .14 * h);
    c *= 1. - .38 * ln(m.y / .14, .05) - .3 * ln(m.x / 3.1 + h * 5., .003);`,
  deck: `
    float pl = floor(m.y / .32), h = hash(vec2(pl, 7.)), seg = floor(m.x / 3.4 + h * 9.), k = hash(vec2(pl, seg));
    float grain = tex(vec2(m.x * .06 + k, m.y * .9 + k * 5.)).r;
    // Old boards go silver; the ones replaced this year are still honey coloured
    c = mix(c, k > .84 ? vec3(.8, .5, .22) : vec3(dot(c, vec3(.4))) * vec3(1.05, 1., .92), k > .84 ? .85 : .25 + .3 * h);
    c *= (.8 + .4 * grain) * (.88 + .2 * k);
    c *= 1. - .75 * ln(m.y / .32, .04) - .6 * ln(m.x / 3.4 + h * 9., .006);`,
  earth: `
    float wav = tex(W.xz * .012).r * 1.6 + tex(vec2(W.x + W.z, W.y) * .05).g * .35;
    float y = (W.y + wav) / .42, b = floor(y), f = fract(y);
    float h = hash(vec2(b, 11.)), next = hash(vec2(b + 1., 11.));
    float t = mix(h, next, smoothstep(.8, 1., f));
    c = mix(c, c * vec3(1.3, 1.22, 1.08) + .05, smoothstep(.55, .75, t));
    c = mix(c, c * vec3(.72, .56, .5), smoothstep(.32, .15, t));
    c *= .86 + .28 * tex(vec2((W.x + W.z) * .16, W.y * .5)).b;
    c *= 1. - .3 * ln(W.y / 1.26, .012);`,
  ceramic: `
    vec2 g = m / vec2(1.2, .6); g.x += .5 * mod(floor(g.y), 2.);
    c *= .95 + .08 * hash(floor(g));
    c *= 1. - .22 * max(ln(g.x, .01), ln(g.y, .02));`,
  tile: `
    vec2 g = m / .4, id = floor(g), f = fract(g) - .5;
    float h = hash(id);
    float ring = smoothstep(.03, .0, abs(length(f - .5 * sign(f.x * f.y > 0. ? vec2(1.) : vec2(1., -1.)) * sign(f.x + .0001)) - .5) - .05);
    c *= .82 + .32 * h;
    c = mix(c, vec3(.9, .86, .74), ring * .55 * near(.25));
    c *= 1. - .4 * max(ln(g.x, .03), ln(g.y, .03));`,
  plaster: `
    c *= .88 + .24 * tex(m * .11).r; c *= .95 + .1 * tex(m * .9).g;`,
  copper: `
    float v = tex(vec2(m.x * .1, m.y * .035)).r * .6 + tex(m * .31).g * .4;
    float green = smoothstep(.4, .62, v);
    c = mix(c, vec3(.17, .47, .4), green * .8);
    c *= .85 + .3 * tex(m * .4).b;
    c *= 1. - .45 * ln(m.x / 1.1, .012);
    metalK = mix(.75, .1, green); roughK = mix(.35, .7, green);`,
  solar: `
    vec2 g = m / .52; float seg = max(ln(m.x / 2.6, .02), ln(m.y / 2.08, .02));
    c *= .8 + .45 * hash(floor(g)); c += vec3(.0, .015, .05) * tex(W.xz * .05).r;
    c = mix(c, vec3(.32, .5, .72), .55 * max(ln(g.x, .02), ln(g.y, .02)) * near(.35));
    c = mix(c, vec3(.86, .82, .7), seg);
    roughK = mix(.16, .5, seg); metalK = .35 * (1. - seg);`,
  cloth: `
    float s = step(.5, fract(m.x / 2.4));
    c = mix(c, vec3(.93, .88, .76), s * STRIPE);
    c *= .93 + .1 * tex(m * vec2(.2, .05)).r; c *= 1. - .16 * ln(m.y / 1.2, .012);`,
  stone: `
    vec2 g = vec2(m.x / 1.7, m.y / .9); g.x += hash(vec2(floor(g.y), 5.)) * 3.;
    c *= .86 + .2 * hash(floor(g)); c *= .9 + .18 * tex(m * .3).g;
    float j = max(ln(g.x, .014), ln(g.y, .026));
    c = mix(c, vec3(.24, .3, .12), j * .75);`,
  metal: `
    c *= .9 + .2 * tex(m * .2).r; c *= 1. - .4 * max(ln(m.x / 1.3, .008), ln(m.y / 1.3, .008));`,
  soil: `
    c *= .6 + .7 * tex(W.xz * .35).g; c *= .8 + .4 * smoothstep(.2, .8, abs(fract(m.y / .8) - .5) * 2.);`,
  water: `
    vec2 q = W.xz * .06 + (tex(W.xz * .02).rg - .5) * .5;
    float a = tex(q).r, b = tex(q * 1.7 + .3).g, k = abs(a - b);
    c *= .72 + .5 * tex(W.xz * .025 + .4).b;
    c = mix(c, vec3(.75, .97, .92), smoothstep(.05, .012, k) * .6 * near(.35));
    c = mix(c, vec3(.92, 1., .97), smoothstep(.35, .0, m.y) * .75);
    roughK = .07;`,
  fall: `
    float s = tex(vec2(m.x * .55, m.y * .018)).r * .6 + tex(vec2(m.x * 1.7, m.y * .04 + .4)).g * .4;
    c = mix(c, vec3(.96, 1., .99), smoothstep(.42, .62, s)); alpha = smoothstep(.33, .55, s) * .8 + .08; roughK = .3;`,
  glass: `
    float r = tex(W.xy * .03 + W.z * .021).r; float sh = smoothstep(.52, .56, fract((W.x + W.y * 1.4 + W.z * .7) * .055 + r * .15)) * smoothstep(.74, .7, fract((W.x + W.y * 1.4 + W.z * .7) * .055 + r * .15));
    alpha = .13 + .16 * sh; roughK = .06;`,
  algae: `
    float bub = tex(vec2(m.x * .5, m.y * .22)).r; c *= .7 + .7 * bub; c += vec3(.5, .8, .2) * smoothstep(.66, .72, tex(m * .7).g) * .5;
    lightK = c * LAMP; roughK = .15;`,
  glow: `lightK = c * 2.2;`,
  bush: `c *= .5 + .75 * tex(W.xz * .22 + W.y * .19).g;`,
  rock: `
    float own = hash(floor(m / vec2(40., 40.)) + 2.);
    c *= .82 + .34 * tex(vec2((W.x + W.z) * .09, W.y * .05)).r;
    c *= 1. - .45 * ln(W.y / 2.7 + hash(floor(vec2(W.x, W.z) * .8)) * 3., .012) * step(N.y, .6);
    float moss = smoothstep(.5, .62, tex(W.xz * .06).g) * smoothstep(.55, .8, N.y);
    c = mix(c, vec3(.2, .32, .08) * (.7 + .6 * tex(W.xz * .3).b), moss * MOSS);`,
  layers: `
    // Beds of stone of unequal thickness, cracked across, no two blocks the same shade
    float w = tex(W.xz * .02).r * 1.3, y = (W.y + w) / 1.35, b = floor(y), up = fract(y), thin = hash(vec2(b, 4.));
    float along = (abs(N.x) > .5 ? W.z : W.x) + W.y * .12, wide = 2.4 + 2.6 * thin, id = floor(along / wide + thin * 7.);
    float h = hash(vec2(id, b));
    vec2 q = vec2(along, W.y);
    c *= (.84 + .26 * h) * (.8 + .42 * tex(q * .06).r) * (.9 + .2 * tex(q * .33 + .2).b);
    c = mix(c, c * vec3(1.12, .95, .8), smoothstep(.5, .7, tex(q * .031 + .5).r) * .7);
    float side = step(N.y, .6), ragged = tex(q * .21).b;
    c *= 1. - .5 * ln(y, .012 + .02 * ragged) * side - .42 * ln(along / wide + thin * 7., .008) * side * step(.25, h);
    c *= 1. - .3 * smoothstep(.3, .0, up) * side;
    float moss = smoothstep(.45, .6, tex(W.xz * .05).g) * smoothstep(.55, .8, N.y);
    c = mix(c, vec3(.24, .33, .1) * (.7 + .6 * tex(W.xz * .3).b), moss * MOSS);`,
  land: `
    float n1 = tex(W.xz * .0035).r, n2 = tex(W.xz * .019).g, n3 = tex(W.xz * .11).b;
    float steep = smoothstep(.86, .68, N.y + (n2 - .5) * .22);
    vec3 grass = mix(vec3(.16, .27, .07), vec3(.36, .43, .13), n2) * (.8 + .4 * n3);
    vec3 wood = vec3(.05, .13, .07) * (.7 + .7 * n3);
    c = mix(c * (.7 + .5 * n2) * (.85 + .3 * tex(vec2(W.x + W.z, W.y * 3.) * .02).r), mix(grass, wood, smoothstep(.47, .53, n1 + (n3 - .5) * .1)), (1. - steep) * smoothstep(SNOW - 20., SNOW - 45., W.y));
    c = mix(c, vec3(.93, .95, 1.), smoothstep(SNOW - 6., SNOW + 6., W.y + (n2 - .5) * 34.) * smoothstep(.5, .72, N.y + (n3 - .5) * .2));`,
  turf: `
    float fine = tex(W.xz * .23).b, big = tex(W.xz * .02).g;
    c = mix(c * vec3(.7, .85, .6), c * vec3(1.15, 1.08, .8), smoothstep(.35, .65, big)) * (.7 + .55 * fine);`,
  shingle: `
    vec2 g = m / vec2(.46, .34); g.x += .5 * mod(floor(g.y), 2.);
    vec2 f = fract(g); float h = hash(floor(g));
    float tail = length(vec2(f.x - .5, max(0., .5 - f.y)) * vec2(1., 1.)) ;
    c *= .8 + .36 * h; c = mix(c, c * vec3(1.18, 1.1, 1.), step(.9, h));
    c *= 1. - .5 * near(.2) * smoothstep(.38, .5, tail) - .12 * f.y;`,
  pane: `
    float up = fract(m.y), r = tex(vec2(W.x + W.z, W.y) * .05).r;
    vec3 sky_ = mix(vec3(.05, .12, .16), vec3(.3, .48, .55), smoothstep(.45, .6, fract((W.x + W.z + W.y * 1.6) * .21 + r)));
    lightK = c * LAMP; c = mix(sky_, c, min(1., LAMP * .8)); roughK = .12;`,
  screen: `
    vec2 g = fract(m / vec2(1.2, .8)); float bar = step(.18, g.x) * step(g.x, .22 + .6 * hash(vec2(floor(g.y * 6.), floor(m.x)))) * step(.35, fract(g.y * 6.));
    vec3 ink = mix(vec3(.02, .06, .07), c, bar); c = ink; lightK = ink * 1.1; roughK = .2;`,
};
const BASE: Record<Kind, [rough: number, metal: number]> = {
  wood: [0.72, 0], deck: [0.8, 0], earth: [0.95, 0], ceramic: [0.32, 0], tile: [0.25, 0], plaster: [0.9, 0], copper: [0.4, 0.7], solar: [0.2, 0.3], cloth: [0.9, 0], stone: [0.85, 0], metal: [0.45, 0.55],
  soil: [1, 0], water: [0.08, 0], fall: [0.4, 0], glass: [0.06, 0], algae: [0.2, 0], glow: [0.5, 0], bush: [0.95, 0], screen: [0.2, 0], rock: [0.92, 0], layers: [0.92, 0], land: [1, 0], shingle: [0.7, 0], turf: [1, 0], pane: [0.12, 0],
};

const COMMON = `
  varying vec2 vM; varying vec3 vW, vN; uniform sampler2D cloud;
  vec3 tex(vec2 p){ return texture2D(cloud, p).rgb; }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // A thin line at every whole number, as wide as told but never thinner than a pixel, fading out where they would run together
  float ln(float x, float w){ float p = max(fwidth(x), 1e-5); float f = abs(fract(x - .5) - .5); return smoothstep(w + p, w, f) * smoothstep(.45, .12, p) * min(1., w * 2. / p + .35); }
  float near(float at){ float p = max(fwidth(vM.x), fwidth(vM.y)); return smoothstep(at, at * .3, p); }
`;

export interface Mood { lamp?: number; snow?: number; moss?: number }

export function material(kind: Kind, mood: Mood = {}) {
  const [roughness, metalness] = BASE[kind];
  const clear = kind === 'glass' || kind === 'fall';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, side: THREE.DoubleSide, transparent: clear, depthWrite: !clear });
  if (kind === 'bush') mat.envMapIntensity = 0.5;
  mat.onBeforeCompile = (s) => {
    s.uniforms.cloud = { value: noiseTexture() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 m; varying vec2 vM; varying vec3 vW, vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = m; vW = position; vN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float roughK = roughness, metalK = metalness, alpha = 1.; vec3 lightK = vec3(0.);
        /*own*/{ vec3 c = diffuseColor.rgb; vec3 W = vW, N = normalize(vN); vec2 m = vM; ${PATTERN[kind].replace('STRIPE', '1.').replaceAll('LAMP', (mood.lamp ?? 0.25).toFixed(2)).replaceAll('SNOW', (mood.snow ?? 95).toFixed(1)).replaceAll('MOSS', (mood.moss ?? 0.8).toFixed(2))} diffuseColor.rgb = max(c, 0.); diffuseColor.a = alpha; }/*end*/`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughK;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalK;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += lightK;');
    if (kind === 'bush') s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.a = .5;');
  };
  mat.customProgramCacheKey = () => `concept ${kind} ${mood.lamp}`;
  return mat;
}

interface Bucket { pos: number[]; nor: number[]; m: number[]; col: number[]; idx: number[] }
type Leaf = 'leaf' | 'tuft' | 'rosette' | 'ball' | 'frond';
interface Inst { at: THREE.Matrix4; color: THREE.Color; out: THREE.Vector3 }

export interface SweepOptions { side?: P; closed?: boolean; taper?: (t: number) => number; up?: P }

export class Build {
  rnd = seeded(5);
  /** also build everything turned half a turn */
  twin = false;
  /** colours that the turned copy swaps, so people know which side they are on */
  paint: Record<number, number> = {};
  private at = new THREE.Matrix4();
  private buckets = new Map<Kind, Bucket>();
  private plants = new Map<Leaf, Inst[]>();
  mood: Mood = {};

  /** Everything built inside `f` is moved to x, y, z and turned by `turn` around the upright. */
  put(x: number, y: number, z: number, turn: number, f: () => void, scale = 1, tilt = 0) {
    const was = this.at.clone();
    this.at.multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ')), V(scale, scale, scale)));
    f();
    this.at = was;
  }
  both(f: () => void) {
    const was = this.twin;
    this.twin = true;
    f();
    this.twin = was;
  }
  pick<T>(list: T[]) { return list[Math.floor(this.rnd() * list.length)]; }
  r(a: number, b: number) { return a + this.rnd() * (b - a); }

  /** A bent sheet: `f` gives the point at u, v (0 to 1), `m` the metres along and across it. */
  grid(kind: Kind, color: number, nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3, m: (u: number, v: number) => [number, number], wrap = false, tint?: (u: number, v: number) => number) {
    let b = this.buckets.get(kind);
    if (!b) this.buckets.set(kind, (b = { pos: [], nor: [], m: [], col: [], idx: [] }));
    const p: THREE.Vector3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(f(i / nu, j / nv).applyMatrix4(this.at));
    const w = nu + 1;
    const du = V(), dv = V(), n = V();
    for (const turn of this.twin ? [1, -1] : [1]) {
      const c = new THREE.Color(turn < 0 ? this.paint[color] ?? color : color);
      const k = b.pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const q = p[j * w + i];
        const i0 = wrap && i === 0 ? nu - 1 : Math.max(0, i - 1), i1 = wrap && i === nu ? 1 : Math.min(nu, i + 1);
        du.subVectors(p[j * w + i1], p[j * w + i0]);
        if (du.lengthSq() < 1e-8) { const o = j === 0 ? 1 : j - 1; du.subVectors(p[o * w + i1], p[o * w + i0]); }
        dv.subVectors(p[Math.min(nv, j + 1) * w + i], p[Math.max(0, j - 1) * w + i]);
        n.crossVectors(du, dv).normalize();
        b.pos.push(q.x * turn, q.y, q.z * turn);
        b.nor.push(n.x * turn, n.y, n.z * turn);
        b.m.push(...m(i / nu, j / nv));
        const t = tint?.(i / nu, j / nv) ?? 1;
        b.col.push(c.r * t, c.g * t, c.b * t);
        if (i < nu && j < nv) { const a = k + j * w + i; b.idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
      }
    }
  }

  /** x, z are its middle, y its foot. */
  box(kind: Kind, color: number, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, tilt = 0) {
    this.put(x, y, z, turn, () => {
      const X = w / 2, Z = d / 2;
      const face = (o: P, u: P, v: P, a: number, b: number) => this.grid(kind, color, 1, 1, (s, t) => V(o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t), (s, t) => [s * a + x, t * b + z * 0.37]);
      // Grain runs along the longest side
      const f = (o: P, u: P, v: P, a: number, b: number) => (b > a && (kind === 'wood' || kind === 'deck') ? face(o, v, u, b, a) : face(o, u, v, a, b));
      f([-X, 0, Z], [w, 0, 0], [0, h, 0], w, h);
      f([X, 0, -Z], [-w, 0, 0], [0, h, 0], w, h);
      f([X, 0, Z], [0, 0, -d], [0, h, 0], d, h);
      f([-X, 0, -Z], [0, 0, d], [0, h, 0], d, h);
      f([-X, h, Z], [w, 0, 0], [0, 0, -d], w, d);
      f([-X, 0, -Z], [w, 0, 0], [0, 0, d], w, d);
    }, 1, tilt);
  }

  /** A beam with a square section along a line of points. `side` fixes which way its width lies. */
  sweep(kind: Kind, color: number, pts: THREE.Vector3[], w: number, h: number, o: SweepOptions = {}) {
    const n = pts.length - 1;
    const long = [0];
    for (let i = 1; i <= n; i++) long.push(long[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const frame = pts.map((p, i) => {
      const t = V().subVectors(pts[o.closed && i === n ? 1 : Math.min(n, i + 1)], pts[o.closed && i === 0 ? n - 1 : Math.max(0, i - 1)]).normalize();
      const s = o.side ? V(...o.side) : V().crossVectors(t, V(...(o.up ?? [0, 1, 0]))).normalize();
      return { p, s, u: V().crossVectors(s, t).normalize() };
    });
    const at = (i: number, a: number, b: number) => {
      const { p, s, u } = frame[i], k = o.taper?.(long[i] / long[n]) ?? 1;
      return p.clone().addScaledVector(s, (a * w * k) / 2).addScaledVector(u, (b * h * k) / 2);
    };
    for (const [a, b, c, d, wide] of [[-1, 1, 1, 1, w], [1, 1, 1, -1, h], [1, -1, -1, -1, w], [-1, -1, -1, 1, h]])
      this.grid(kind, color, n, 1, (u, v) => at(Math.round(u * n), a + (c - a) * v, b + (d - b) * v), (u, v) => [long[Math.round(u * n)], v * wide], o.closed);
    if (!o.closed) for (const i of [0, n]) this.grid(kind, color, 1, 1, (u, v) => at(i, u * 2 - 1, v * 2 - 1), (u, v) => [u * w, v * h]);
  }

  /** A round bar or pipe. */
  tube(kind: Kind, color: number, pts: THREE.Vector3[], r: number, seg = 10, taper?: (t: number) => number, closed = false) {
    const n = pts.length - 1;
    const long = [0];
    for (let i = 1; i <= n; i++) long.push(long[i - 1] + pts[i].distanceTo(pts[i - 1]));
    let s = V(1, 0, 0);
    const frame = pts.map((p, i) => {
      const t = V().subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (Math.abs(s.dot(t)) > 0.95) s = Math.abs(t.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
      s = s.clone().addScaledVector(t, -s.dot(t)).normalize();
      return { p, s, u: V().crossVectors(t, s) };
    });
    this.grid(kind, color, seg, n, (u, v) => {
      const i = Math.round(v * n), a = u * TAU, k = r * (taper?.(long[i] / long[n]) ?? 1);
      return frame[i].p.clone().addScaledVector(frame[i].s, Math.cos(a) * k).addScaledVector(frame[i].u, Math.sin(a) * k);
    }, (u, v) => [long[Math.round(v * n)], u * TAU * r], true);
    void closed;
  }
  rod(kind: Kind, color: number, a: P, b: P, r: number, seg = 8) { this.tube(kind, color, [V(...a), V(...b)], r, seg); }
  beam(kind: Kind, color: number, a: P, b: P, w: number, h: number) {
    const up: P = Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) < 0.01 ? [1, 0, 0] : [0, 1, 0];
    this.sweep(kind, color, [V(...a), V(...b)], w, h, { up });
  }

  /** Turns an outline of [radius, height] round the upright through x, z. Sharp corners stay sharp. */
  lathe(kind: Kind, color: number, x: number, z: number, line: [number, number][], seg = 64, from = 0, to = TAU) {
    const full = Math.abs(to - from - TAU) < 1e-6;
    const groups: [number, number][][] = [[line[0]]];
    for (let i = 1; i < line.length; i++) {
      groups[groups.length - 1].push(line[i]);
      if (i === line.length - 1) break;
      const a = Math.atan2(line[i][1] - line[i - 1][1], line[i][0] - line[i - 1][0]), b = Math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0]);
      if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > 0.6) groups.push([line[i]]);
    }
    for (const g of groups) {
      const long = [0];
      for (let i = 1; i < g.length; i++) long.push(long[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
      const mean = Math.max(...g.map((q) => q[0]));
      this.grid(kind, color, Math.max(3, Math.round((seg * (to - from)) / TAU)), g.length - 1, (u, v) => {
        const [r, y] = g[Math.round(v * (g.length - 1))], a = from + (to - from) * u;
        return V(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      }, (u, v) => [u * (to - from) * mean, long[Math.round(v * (g.length - 1))]], full);
    }
  }

  /** A curved block between two radii and two heights, over part of a circle. */
  arc(kind: Kind, color: number, x: number, z: number, r0: number, r1: number, y0: number, y1: number, from = 0, to = TAU, top?: Kind, topColor = color) {
    this.lathe(kind, color, x, z, [[r1, y0], [r1, y1]], 96, from, to);
    if (r0 > 0) this.lathe(kind, color, x, z, [[r0, y1], [r0, y0]], 96, from, to);
    const flat = (k: Kind, c: number, y: number) => this.grid(k, c, Math.max(3, Math.round((96 * (to - from)) / TAU)), 1, (u, v) => {
      const a = from + (to - from) * u, r = r1 + (r0 - r1) * v;
      return V(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    }, (u, v) => [u * (to - from) * r1, v * (r1 - r0)]);
    flat(top ?? kind, topColor, y1);
    if (y0 > 0.05) flat(kind, color, y0);
    if (to - from < TAU - 1e-6) for (const a of [from, to]) this.grid(kind, color, 1, 1, (u, v) => V(x + Math.cos(a) * (r0 + (r1 - r0) * u), y0 + (y1 - y0) * v, z + Math.sin(a) * (r0 + (r1 - r0) * u)), (u, v) => [u * (r1 - r0), v * (y1 - y0)]);
  }

  // ---- plants

  plant(kind: Leaf, p: THREE.Vector3, size: THREE.Vector3 | number, turn: THREE.Quaternion, color: THREE.Color, out = V(0, 1, 0)) {
    let list = this.plants.get(kind);
    if (!list) this.plants.set(kind, (list = []));
    const s = typeof size === 'number' ? V(size, size, size) : size;
    const at = new THREE.Matrix4().compose(p, turn, s).premultiply(this.at);
    const o = out.clone().transformDirection(this.at);
    list.push({ at, color, out: o });
    if (this.twin) list.push({ at: at.clone().premultiply(new THREE.Matrix4().makeRotationY(Math.PI)), color, out: V(-o.x, o.y, -o.z) });
  }
  private toward(out: THREE.Vector3, loose = 0.7) {
    const d = out.clone().add(V(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).multiplyScalar(loose)).normalize();
    return new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.rnd() * TAU));
  }
  leaf(p: THREE.Vector3, out: THREE.Vector3, size: number, colors: number[], light = 1, loose = 0.7) {
    this.plant('leaf', p, size, this.toward(out, loose), new THREE.Color(this.pick(colors)).multiplyScalar(light * this.r(0.8, 1.15)), out);
  }

  /** A ball of leaves. `thick` is how many leaves per square metre. */
  crown(x: number, y: number, z: number, rx: number, ry: number, colors: number[], leaf = 0.42, thick = 5, bottom = -0.82) {
    const seed = this.rnd() * 9;
    const lump = (d: THREE.Vector3) => 1 + 0.13 * Math.sin(d.x * 5 + seed) * Math.cos(d.z * 6 - seed) + 0.09 * Math.sin(d.y * 7 + seed * 3);
    this.grid('bush', colors[0], 20, 12, (u, v) => {
      const a = u * TAU, h = Math.cos(v * Math.PI), s = Math.sin(v * Math.PI), d = V(Math.cos(a) * s, Math.max(h, bottom), Math.sin(a) * s), k = lump(d) * 0.9;
      return V(x + d.x * rx * k, y + d.y * ry * k, z + d.z * rx * k);
    }, (u, v) => [u * 9, v * 5], true, (_, v) => 0.55 + 0.35 * (1 - v));
    const n = Math.round(4 * Math.PI * rx * ((rx + ry) / 2) * thick);
    for (let i = 0; i < n; i++) {
      const h = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + seed, s = Math.sqrt(1 - h * h), d = V(Math.cos(a) * s, h, Math.sin(a) * s);
      if (h < bottom) continue;
      const k = lump(d) * this.r(0.88, 1.04);
      this.leaf(V(x + d.x * rx * k, y + d.y * ry * k, z + d.z * rx * k), V(d.x / rx, d.y / ry, d.z / rx).normalize(), leaf * this.r(0.75, 1.25), colors, 0.62 + 0.5 * (h * 0.5 + 0.5));
    }
  }

  tree(x: number, y: number, z: number, tall: number, colors: number[], o: { wide?: number; fruit?: number; bark?: number; blobs?: number; thick?: number } = {}) {
    const { wide = tall * 0.34, bark = 0x7a5a40, blobs = 5, thick = 4 } = o;
    const lean = V(this.r(-0.06, 0.06) * tall, tall * 0.55, this.r(-0.06, 0.06) * tall);
    const bend = (t: number) => V(x + lean.x * t * t, y + lean.y * t, z + lean.z * t * t);
    this.tube('wood', bark, [0, 0.2, 0.45, 0.7, 1].map(bend), tall * 0.035, 9, (t) => 1.5 - t * 0.8 + (t < 0.05 ? 0.5 : 0));
    const top = bend(1);
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * TAU + this.rnd(), d = i === 0 ? 0 : wide * 0.62, up = i === 0 ? tall * 0.26 : this.r(-0.02, 0.17) * tall;
      const c = V(top.x + Math.cos(a) * d, top.y + up, top.z + Math.sin(a) * d), r = wide * (i === 0 ? 0.72 : this.r(0.46, 0.6));
      if (i) this.tube('wood', bark, [bend(0.75), bend(0.9).lerp(c, 0.4), c], tall * 0.016, 6);
      this.crown(c.x, c.y, c.z, r, r * 0.82, colors, Math.min(0.6, 0.24 + r * 0.13), thick);
      if (o.fruit) for (let k = 0; k < 7; k++) {
        const b = this.rnd() * TAU, h = this.r(-0.5, 0.5), s = Math.sqrt(1 - h * h) * r * 1.02;
        this.plant('ball', V(c.x + Math.cos(b) * s, c.y + h * r * 0.84, c.z + Math.sin(b) * s), 0.115, new THREE.Quaternion(), new THREE.Color(o.fruit), V(Math.cos(b), 0.4, Math.sin(b)).normalize());
      }
    }
  }

  /** Tall and narrow, like a flame. */
  spire(x: number, y: number, z: number, tall: number, colors: number[]) {
    this.rod('wood', 0x6b5138, [x, y, z], [x, y + tall * 0.2, z], tall * 0.02);
    const n = 5;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); this.crown(x, y + tall * (0.2 + 0.68 * t), z, tall * 0.13 * (1 - 0.75 * t * t) + 0.15, tall * 0.17, colors, 0.36, 4); }
  }

  palm(x: number, y: number, z: number, tall: number, colors: number[]) {
    const a0 = this.rnd() * TAU, lean = this.r(0.03, 0.12) * tall;
    const at = (t: number) => V(x + Math.cos(a0) * lean * t * t, y + tall * t, z + Math.sin(a0) * lean * t * t);
    this.tube('wood', 0x8d6f4e, [0, 0.1, 0.3, 0.5, 0.75, 1].map(at), 0.27, 9, (t) => 1.25 - t * 0.55);
    const top = at(1);
    this.crown(top.x, top.y, top.z, 0.55, 0.5, colors, 0.3, 4);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.39996, up = this.r(-0.15, 0.95), long = this.r(2.6, 3.5) * (tall / 9 + 0.35);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-up * 0.75, a, 0, 'YXZ'));
      this.plant('frond', top.clone(), long, q, new THREE.Color(this.pick(colors)).multiplyScalar(this.r(0.8, 1.15) * (0.75 + up * 0.35)), V(Math.sin(a) * 0.5, 1, Math.cos(a) * 0.5).normalize());
    }
  }

  /** A clipped hedge: a solid block, dense enough to hide behind. */
  hedge(x: number, y: number, z: number, w: number, h: number, d: number, colors: number[], turn = 0, thick = 9) {
    this.put(x, y, z, turn, () => {
      this.box('bush', colors[0], 0, 0, 0, w - 0.16, h - 0.08, d - 0.16);
      const side = (o: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3) => {
        const count = Math.round(u.length() * v.length() * thick);
        for (let i = 0; i < count; i++) { const t = this.rnd(); this.leaf(o.clone().addScaledVector(u, this.rnd()).addScaledVector(v, t).addScaledVector(n, this.r(-0.07, 0.02)), n, this.r(0.2, 0.3), colors, n.y > 0.5 ? 1.12 : 0.7 + 0.35 * t, 0.9); }
      };
      const X = w / 2, Z = d / 2;
      side(V(-X, 0, Z), V(w), V(0, h), V(0, 0, 1)); side(V(-X, 0, -Z), V(w), V(0, h), V(0, 0, -1));
      side(V(X, 0, -Z), V(0, 0, d), V(0, h), V(1)); side(V(-X, 0, -Z), V(0, 0, d), V(0, h), V(-1));
      side(V(-X, h, -Z), V(w), V(0, 0, d), V(0, 1));
    });
  }

  /** Leaves hanging over an edge from a to b, on the side `out`. */
  trail(a: P, b: P, out: P, long: number, colors: number[], full = 0.75, blooms: number[] = []) {
    const A = V(...a), B = V(...b), O = V(...out), w = A.distanceTo(B);
    const phase = this.rnd() * 9;
    for (let s = 0; s < w; s += 0.22) {
      const wave = 0.5 + 0.5 * Math.sin(s * 0.9 + phase) * Math.sin(s * 0.37 + phase * 2), here = long * (0.15 + 0.85 * wave) * this.r(0.6, 1.1);
      if (this.rnd() > full) continue;
      for (let d = -0.1; d < here; d += 0.2) {
        const p = A.clone().lerp(B, s / w).addScaledVector(O, 0.05 + this.rnd() * 0.12 + (d < 0.1 ? 0.05 : 0)).add(V(this.r(-0.1, 0.1), -d, this.r(-0.1, 0.1)));
        const bloom = blooms.length && this.rnd() < 0.08;
        this.leaf(p, O.clone().add(V(0, 0.35)).normalize(), this.r(0.2, 0.32) * (1 - (0.4 * d) / (long + 0.1)), bloom ? blooms : colors, 1.05 - (0.3 * d) / long, 0.8);
      }
    }
  }

  /** Low rows of vegetables, in a bed of w by d. Never higher than a shin. */
  rows(x: number, y: number, z: number, w: number, d: number, sets: number[][], gap = 0.8, turn = 0, size = 0.42) {
    this.put(x, y, z, turn, () => {
      let row = 0;
      for (let a = -d / 2 + gap / 2; a < d / 2; a += gap, row++) {
        const colors = sets[Math.floor(row / 2) % sets.length];
        for (let b = -w / 2 + 0.3; b < w / 2 - 0.1; b += size * 1.35) {
          const s = size * this.r(0.8, 1.15);
          this.plant('rosette', V(b + this.r(-0.05, 0.05), 0.02, a + this.r(-0.05, 0.05)), s, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.rnd() * 6), new THREE.Color(this.pick(colors)).multiplyScalar(this.r(0.85, 1.12)));
        }
      }
    });
  }
  /** Grass or reeds scattered over a patch. `inside` says where. */
  tufts(n: number, spread: () => P, colors: number[], size = 0.35, tall = 1) {
    for (let i = 0; i < n; i++) {
      const s = size * this.r(0.7, 1.3);
      this.plant('tuft', V(...spread()), V(s, s * tall, s), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.rnd() * 6), new THREE.Color(this.pick(colors)).multiplyScalar(this.r(0.85, 1.15)));
    }
  }

  // ---- machines and things people left there

  /** A gardening machine: an arm on a carriage. It stands at 0,0,0 and works towards +z. */
  arm(x: number, y: number, z: number, turn: number, body = 0xf2ede0, accent = 0xe2703a, reach = 1) {
    this.put(x, y, z, turn, () => {
      this.box('metal', 0x3b4046, 0, 0, 0, 1.5, 0.35, 1.1);
      this.box('plaster', body, 0, 0.35, 0, 1.15, 0.5, 0.9);
      this.box('screen', 0x7de3c8, 0, 0.45, 0.455, 0.6, 0.28, 0.02);
      this.lathe('plaster', accent, 0, 0, [[0, 0.85], [0.42, 0.85], [0.42, 1.1], [0, 1.1]], 24);
      const a: P = [0, 1.3, 0], b: P = [0, 3 * reach, -0.55], c: P = [0, 3.7 * reach, 1.7 * reach], d: P = [0, 2.5 * reach, 2.6 * reach];
      const joint = (p: P, r: number) => this.tube('metal', 0x3b4046, [V(p[0] - r, p[1], p[2]), V(p[0] + r, p[1], p[2])], r * 0.95, 18);
      this.sweep('plaster', body, [V(...a), V(...b)], 0.4, 0.46, { side: [1, 0, 0] });
      this.sweep('plaster', accent, [V(...b), V(...c)], 0.3, 0.36, { side: [1, 0, 0] });
      this.sweep('plaster', body, [V(...c), V(...d)], 0.22, 0.24, { side: [1, 0, 0] });
      joint(a, 0.34); joint(b, 0.32); joint(c, 0.24); joint(d, 0.16);
      this.tube('metal', 0x24282d, [V(0.26, 1.2, -0.1), V(0.4, 2.2, -0.7), V(0.3, 3.1 * reach, -0.5), V(0.26, 3.7 * reach, 0.7)], 0.045, 6);
      for (const k of [0, 1, 2]) { const q = k * 2.094; this.sweep('metal', 0x5a6168, [V(...d), V(d[0] + Math.cos(q) * 0.3, d[1] - 0.25, d[2] + Math.sin(q) * 0.3), V(d[0] + Math.cos(q) * 0.14, d[1] - 0.6, d[2] + Math.sin(q) * 0.14)], 0.07, 0.07); }
      this.box('glow', 0x9dffd0, 0, 0.66, 0.46, 0.14, 0.06, 0.03);
    });
  }

  drone(x: number, y: number, z: number, turn: number, load = true, accent = 0xe2703a) {
    this.put(x, y, z, turn, () => {
      this.lathe('plaster', 0xf2ede0, 0, 0, [[0, 0.2], [0.35, 0.16], [0.5, 0], [0.35, -0.14], [0, -0.18]], 20);
      for (let k = 0; k < 4; k++) {
        const a = k * (TAU / 4) + 0.78, p = V(Math.cos(a) * 1.05, 0.12, Math.sin(a) * 1.05);
        this.rod('metal', 0x3b4046, [0, 0, 0], [p.x, p.y, p.z], 0.05);
        this.lathe('plaster', k < 2 ? accent : 0xf2ede0, p.x, p.z, [[0.5, 0.06], [0.56, 0.06], [0.56, 0.2], [0.5, 0.2], [0.5, 0.06]], 24);
        this.lathe('metal', 0x8d949b, p.x, p.z, [[0, 0.13], [0.47, 0.13]], 16);
      }
      this.box('glow', 0x9dffd0, 0, -0.06, 0.48, 0.2, 0.07, 0.05);
      if (load) {
        for (const s of [-1, 1]) this.rod('metal', 0x3b4046, [s * 0.3, -0.1, 0], [s * 0.36, -0.85, 0], 0.02);
        this.crate(0, -1.4, 0, 0.3, 0.8);
      }
    });
  }

  /** An open crate of whatever was picked today. */
  crate(x: number, y: number, z: number, turn = 0, size = 1.2, fruit = [0xe8842e, 0xf0a03c, 0xd9522c]) {
    this.put(x, y, z, turn, () => {
      const h = size * 0.5, t = 0.05;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        this.box('wood', 0xc9955a, 0, i * h * 0.34, (s * size) / 2, size, h * 0.26, t);
        this.box('wood', 0xb98650, (s * size) / 2, i * h * 0.34, 0, t, h * 0.26, size);
      }
      this.box('wood', 0x7c5a38, 0, h * 0.5, 0, size * 0.95, 0.03, size * 0.95);
      const c = new THREE.Color(this.pick(fruit));
      for (let i = 0; i < 26; i++) this.plant('ball', V(this.r(-0.42, 0.42) * size, h * this.r(0.78, 1.05), this.r(-0.42, 0.42) * size), size * 0.1, new THREE.Quaternion(), c.clone().multiplyScalar(this.r(0.8, 1.15)));
    });
  }

  /** Rakes, spades and a hose, each in its place. */
  rack(x: number, y: number, z: number, turn = 0) {
    this.put(x, y, z, turn, () => {
      for (const s of [-1.5, 1.5]) this.box('wood', 0x9c6f43, s, 0, 0, 0.14, 2.2, 0.14);
      for (const h of [0.8, 1.8]) this.box('wood', 0xb98650, 0, h, 0, 3.1, 0.14, 0.1);
      const heads = [0xe2703a, 0x3f7f86, 0xe0b040, 0xe2703a, 0x3f7f86, 0x55606a];
      heads.forEach((c, i) => {
        const X = -1.15 + i * 0.46;
        this.rod('wood', 0xd8ab6c, [X, 0.25, 0.14], [X, 2.15, 0.1], 0.028, 6);
        this.box('metal', c, X, 0.08, 0.16, i % 2 ? 0.3 : 0.36, i % 2 ? 0.36 : 0.12, 0.05);
      });
      for (let i = 0; i < 4; i++) this.lathe('plaster', 0x4c8f5a, 1.95, 0, [[0.3, 0.1 + i * 0.09], [0.36, 0.06 + i * 0.09], [0.42, 0.1 + i * 0.09], [0.36, 0.14 + i * 0.09], [0.3, 0.1 + i * 0.09]], 20);
    });
  }

  /** Poles and boards round something being mended, with new wood waiting beside it. */
  scaffold(x: number, y: number, z: number, w: number, h: number, turn = 0) {
    this.put(x, y, z, turn, () => {
      for (let a = -w / 2; a <= w / 2 + 0.01; a += w / Math.max(1, Math.round(w / 2.4))) for (const d of [-0.55, 0.55]) this.rod('metal', 0xe0a63c, [a, 0, d], [a, h + 1, d], 0.05, 7);
      for (let v = 2; v <= h + 0.1; v += 2) {
        this.box('deck', 0xd9a566, 0, v, 0, w + 0.4, 0.08, 1.2);
        for (const d of [-0.55, 0.55]) this.rod('metal', 0xe0a63c, [-w / 2, v + 0.9, d], [w / 2, v + 0.9, d], 0.035, 6);
      }
      this.rod('metal', 0xe0a63c, [-w / 2, 0, 0.55], [w / 2, h, 0.55], 0.035, 6);
      for (let i = 0; i < 7; i++) this.box('wood', 0xe8b878, w / 2 + 1.4 + (i % 3) * 0.24, Math.floor(i / 3) * 0.12, 0, 0.22, 0.11, 3.4);
    });
  }

  /** A launch pad as it might look here: a leaf-shaped plate with a painted ring. */
  pad(x: number, y: number, z: number, ring = 0xf6c445, plate = 0x35505a) {
    this.lathe('metal', plate, x, z, [[0, y + 0.1], [1.35, y + 0.1], [1.55, y]], 40);
    this.lathe('glow', ring, x, z, [[1.02, y + 0.115], [1.2, y + 0.115]], 40);
    this.lathe('plaster', ring, x, z, [[0.0, y + 0.115], [0.42, y + 0.115]], 24);
  }

  /** How much was built, for judging what it costs to draw. */
  size() {
    let tris = 0;
    for (const b of this.buckets.values()) tris += b.idx.length / 3;
    const leaves = [...this.plants].map(([k, l]) => `${k} ${l.length}`).join(', ');
    return `${Math.round(tris / 1000)}k triangles in ${this.buckets.size} meshes; ${leaves}`;
  }

  done() {
    const g = new THREE.Group();
    for (const [kind, b] of this.buckets) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      geo.setAttribute('m', new THREE.Float32BufferAttribute(b.m, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geo.setIndex(b.idx);
      const mesh = new THREE.Mesh(geo, material(kind, this.mood));
      const clear = kind === 'glass' || kind === 'fall' || kind === 'glow';
      mesh.castShadow = !clear;
      mesh.receiveShadow = true;
      if (kind === 'glass') mesh.renderOrder = 3;
      if (kind === 'fall') mesh.renderOrder = 2;
      g.add(mesh);
    }
    for (const [kind, list] of this.plants) {
      const geo = SHAPES[kind]();
      geo.setAttribute('out_', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => [l.out.x, l.out.y, l.out.z])), 3));
      const mesh = new THREE.InstancedMesh(geo, leafMaterial(kind), list.length);
      list.forEach((l, i) => { mesh.setMatrixAt(i, l.at); mesh.setColorAt(i, l.color); });
      mesh.castShadow = kind !== 'tuft' && kind !== 'ball';
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      g.add(mesh);
    }
    return g;
  }
}

/** Leaves take their light as part of the whole crown, so a tree reads as round instead of as confetti. */
function leafMaterial(kind: Leaf) {
  const soft = { leaf: 0.8, tuft: 0.95, rosette: 0.45, ball: 0, frond: 0.4 }[kind];
  const mat = new THREE.MeshStandardMaterial({ roughness: kind === 'ball' ? 0.45 : 0.75, side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 0.7 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 out_;')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>\ntransformedNormal = normalize(mix(normalize(transformedNormal), normalize(normalMatrix * out_), ${soft.toFixed(2)}));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <dithering_fragment>', kind === 'ball' ? '' : 'gl_FragColor.a = .5;');
  };
  mat.customProgramCacheKey = () => `concept leaf ${kind}`;
  return mat;
}

/** One leaf from `a` to its tip, folded along the middle; dark at the foot. */
function blade(pos: number[], col: number[], foot: THREE.Vector3, tip: THREE.Vector3, wide: THREE.Vector3, sag: THREE.Vector3, low = 0.72) {
  const mid = foot.clone().lerp(tip, 0.45).add(sag), l = mid.clone().add(wide).addScaledVector(sag, -0.5), r = mid.clone().sub(wide).addScaledVector(sag, -0.5);
  for (const [a, b, c] of [[foot, l, mid], [foot, mid, r], [l, tip, mid], [mid, tip, r]]) for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); const t = p === foot ? low : p === tip ? 1.12 : p === mid ? 0.9 : 1; col.push(t, t, t); }
}
function shape(f: (pos: number[], col: number[]) => void) {
  const pos: number[] = [], col: number[] = [];
  f(pos, col);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const SHAPES: Record<Leaf, () => THREE.BufferGeometry> = {
  // Four broad leaves opening towards +z
  leaf: () => shape((p, c) => { for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU, d = V(Math.cos(a), Math.sin(a), 0.35); blade(p, c, V(), d.clone(), V(-Math.sin(a) * 0.38, Math.cos(a) * 0.38, 0), V(0, 0, 0.12)); } }),
  tuft: () => shape((p, c) => { for (let i = 0; i < 6; i++) { const a = i * 2.4, k = 0.25 + (i % 3) * 0.14; blade(p, c, V(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), V(Math.cos(a) * (0.2 + k), 1 - k * 0.6, Math.sin(a) * (0.2 + k)), V(-Math.sin(a) * 0.07, 0, Math.cos(a) * 0.07), V(0, 0.12, 0), 0.6); } }),
  rosette: () => shape((p, c) => { for (let i = 0; i < 9; i++) { const a = i * 2.39996, up = i < 5 ? 0.35 : 0.85, out = i < 5 ? 0.85 : 0.42; blade(p, c, V(0, 0.05, 0), V(Math.cos(a) * out, up, Math.sin(a) * out), V(-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3), V(0, 0.12, 0), 0.65); } }),
  ball: () => { const g = new THREE.IcosahedronGeometry(1, 2); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count * 3).fill(1), 3)); return g; },
  // A feather of narrow leaves along a bent rib, one metre long, reaching out along +z
  frond: () => shape((p, c) => {
    const rib = (t: number) => V(0, 0.28 * Math.sin(t * 2.2) - 0.42 * t * t, t);
    for (let i = 0; i < 13; i++) { const t = 0.12 + (i / 13) * 0.88, l = 0.3 * Math.sin(0.5 + t * 2.4); for (const s of [-1, 1]) { const a = rib(t); blade(p, c, a, a.clone().add(V(s * l, -0.1, l * 0.55)), V(0, 0, 0.035), V(0, 0.02, 0), 0.8); } }
    for (let i = 0; i < 6; i++) { const a = rib(i / 6), b = rib((i + 1) / 6); blade(p, c, a, b, V(0.018, 0, 0), V(0, 0.01, 0), 0.9); }
  }),
};
