/** Everything in the air: drawn smoke, fire, stars and rings, light, scorch marks, shields and heavy ground. The graphics card does the moving. */
import * as THREE from 'three';
import { brushTexture, noiseTexture } from './textures.ts';

export const PUFF = 0;
/** a glowing dash that follows its own path */
export const STREAK = 1;
/** flat on the ground */
export const RING = 2;
export const FLASH = 3;
/** a burning lump that turns to smoke */
export const FIRE = 4;
/** a ring that faces the camera */
export const HALO = 5;
/** an arrow head pointing the way it moves */
export const ARROW = 6;
/** a pointed ink stroke thrown outwards */
export const SPIKE = 7;
/** lightning that stands still, from `p` along `v` for `length` */
export const BOLT = 8;
/** a straight line that stands still, from `p` along `v` for `length` */
export const LINE = 9;
/** a painted lamp: a disc with an ink rim and its glow, laid over the picture so it keeps its colour in front of anything */
export const LAMP = 10;

export interface Particle {
  shape: number;
  p: THREE.Vector3;
  v?: THREE.Vector3;
  color: THREE.Color;
  life: number;
  /** makes a puff or a ring light instead of ink and paint */
  light?: boolean;
  /** size at the start and end, in metres */
  size: [number, number];
  gravity?: number;
  drag?: number;
  /** longest a streak may be */
  length?: number;
  /** seconds before it appears */
  wait?: number;
  /** smoke lit from inside at first, 0 to 1 */
  warm?: number;
}

const MAX = 1800;
const FLOATS = 20;
/** Solid shapes redraw this many times a second, like hand-drawn animation. */
const DRAWN = 16;

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

const OUTPUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/** Painted shapes with hard edges, in two or three tones broken up by the brush. */
const SOLID = `
  uniform sampler2D noise, brush;
  varying vec2 q; varying vec3 tint; varying float k, seed, close, warm; flat varying int shape;
  const vec3 INK = vec3(.03, .018, .06);
  float hash(float n){ return fract(sin(n * 12.98 + seed * 78.2) * 43758.5); }
  void main(){
    float r = length(q), dab = texture2D(brush, q * .19 + seed).r - .5;
    vec3 white = max(tint.r, max(tint.g, tint.b)) * vec3(1., .9, .7), c = tint;
    // Never fill the view with something right in front of the camera
    if (close < 1. || r > 1.42) discard;
    if (shape == ${FLASH}) {
      // A burst: long and short spikes, no two alike
      float a = atan(q.y, q.x);
      a = (a + sin(a * 2. + seed * 6.3) * .22 + sin(a * 3. - seed * 9.) * .1) * 1.90986 + 24.;
      float i = mod(floor(a + .5), 12.), tip = 1. - abs(fract(a) - .5) * 2.;
      float far = mod(i, 2.) < 1. ? .72 + .28 * hash(i) : .42 + .22 * hash(i);
      float reach = mix(.3, far, pow(1. - tip, 1.7)) * (1. - k * .25);
      if (r > reach) discard;
      r += dab * .25 * reach;
      c = r < reach * .5 ? white * 1.1 : r < reach * .78 ? mix(white, tint, .55) : tint * .85;
    } else if (shape == ${HALO} || shape == ${RING}) {
      // A shock wave: brush strokes that taper off. Its outer edge is exactly as far as it reaches
      float t = atan(q.y, q.x) + seed * 6.3, n = .5 + .3 * sin(t * 3. + seed * 9.) + .2 * sin(t * 7. - seed * 5.) + (texture2D(noise, vec2(t * .31831, seed)).r - .5) * .18;
      float w = mix(.12, .035, k) * smoothstep(k * .8 - .1, k * .8 + .3, n), d = 1. - r;
      if (d < 0. || d > w || w < .008) discard;
      // The brush runs dry on the inside, the edge that counts stays whole
      float hair = texture2D(brush, vec2(t * .55, d * 1.6 + seed)).r;
      if (hair < mix(-.1, .62, d / w) + k * .12) discard;
      c = mix(tint * .8, white * .85, smoothstep(.5, .75, hair) * .45);
    } else if (shape == ${ARROW}) {
      float x = abs(q.x), y = q.y + x * .85, fold = smoothstep(.55, 1., k) * .3;
      float d = min(min(y - .1 - fold, .78 - fold - y), .82 - x);
      if (d < 0.) discard;
      c = d < .07 ? INK : (q.x < 0. ? tint : tint * .72) * (.88 + dab);
    } else if (shape == ${SPIKE}) {
      float y = q.y * .5 + .5, w = y < .72 ? y / .72 : (1. - y) / .28;
      float d = w * (1. - k * k) - abs(q.x);
      if (d < 0.) discard;
      c = abs(q.x) < w * .3 ? mix(tint, white, .5) : tint * .8;
    } else {
      // A cloud: lumps painted over each other, lit from the upper left, with an ink line where one lies on the next
      float edge = -1., lit = 0., over = 1.;
      for (int i = 0; i < 9; i++) {
        float h = hash(float(i)), a = float(i) * 2.4 + seed * 6.3;
        vec2 d = q - (i == 0 ? vec2(0.) : vec2(cos(a), sin(a)) * (.38 + .2 * h));
        float fat = (i == 0 ? .58 : .24 + .17 * hash(float(i) + 20.)) * (1. - k * k * (.3 + h * .5));
        float into = fat - length(d);
        if (into > 0.) { d /= fat; lit = dot(d, vec2(-.5, .75)) * .8 + sqrt(1. - dot(d, d)) * .6; over = i == 0 ? 1. : into; }
        edge = max(edge, into);
      }
      // It comes apart as a hole eats into it from one side
      float s = seed * 6.3, bite = length(q - vec2(cos(s), sin(s) * .6 + .25) * .75) - smoothstep(.4, 1., k) * 1.35;
      if (edge < 0. || bite < 0.) discard;
      float line = step(over, .035) * step(.3, lit);
      if (shape == ${FIRE}) {
        float heat = 1.02 - r * .75 + (texture2D(noise, q * .16 + seed).r - .5) * .9 + dab * .7 + lit * .12 - k * 1.6;
        c = heat > .8 ? white * vec3(1.05, .95, .62) : heat > .45 ? mix(tint, white * vec3(1., .66, .16), .65) : heat > .08 ? tint * .85 : heat > -.18 ? tint * vec3(.45, .26, .22) : (lit > .12 ? vec3(.26, .23, .22) : vec3(.12, .105, .11)) * (1. + dab);
        c = mix(c, c * .45, line * step(heat, .5));
      } else {
        lit += dab * .7;
        c = mix(tint * vec3(.48, .47, .54), tint * vec3(1.04, 1., .94), smoothstep(.02, .22, lit)) * (1. + dab * .5);
        float glow = warm * (1. - k * 1.6) - lit * .9 - .25;
        if (glow > 0.) c = glow > .3 ? vec3(1.3, .68, .22) : vec3(.8, .28, .14);
        c = mix(c, c * .4, line * .7);
      }
    }
    gl_FragColor = vec4(c, 1.);${OUTPUT}
  }`;

const GLOWING = `
  uniform sampler2D noise; uniform float time;
  varying vec2 q; varying vec3 tint; varying float k, seed, close, warm; flat varying int shape;
  float hash(float n){ return fract(sin(n * 12.98 + seed * 78.2) * 43758.5); }
  void main(){
    float r = length(q), a = 0., cover = 0.;
    vec3 c = tint;
    float top = max(c.r, max(c.g, c.b));
    if (shape == ${STREAK}) {
      float along = q.y * .5 + .5;
      a = (1. - q.x * q.x) * along * along * (1. - k * k);
      c = mix(c, vec3(top), smoothstep(.6, 0., abs(q.x)) * along * .6);
    } else if (shape == ${LINE}) {
      a = (1. - q.x * q.x) * (1. - k) * (1. - k);
      c = mix(c, vec3(top), smoothstep(.5, 0., abs(q.x)) * .5 * (1. - k));
    } else if (shape == ${BOLT}) {
      // Jumps to another path a few times while it lasts
      float y = (q.y * .5 + .5) * 6., i = floor(y), beat = floor(k * 3.) * 7.;
      float at = mix(hash(i + beat), hash(i + 1. + beat), fract(y)) * 1.5 - .75;
      at *= smoothstep(0., .8, min(y, 6. - y));
      float d = abs(q.x - at);
      a = smoothstep(.24, .1, d) * (1. - k * k);
      c = mix(c, vec3(top * 1.4), smoothstep(.12, .05, d));
    } else if (shape == ${PUFF}) {
      a = smoothstep(1., .5, r) * (1. - k);
    } else if (shape == ${LAMP}) {
      float disc = smoothstep(.46, .42, r), rim = smoothstep(.58, .54, r);
      // Never more than all of it: that would take away light that is not there
      a = cover = max(rim, .45 * pow(clamp((1. - r) / .42, 0., 1.), 2.));
      c = mix(tint, vec3(.03, .018, .06), rim * (1. - disc));
    } else {
      // Rings of light thin out as they grow, and break up into strokes
      float n = texture2D(noise, vec2(atan(q.y, q.x) * .31831, seed)).r;
      float w = mix(.2, .03, k) * smoothstep(k * .8, k * .8 + .25, n + .2), d = 1. - r;
      a = smoothstep(0., .015, d) * smoothstep(w, w * .55, d) * (1. - k * .5) * step(.004, w);
    }
    // Lamps keep their strength, sparks and trails stay calm
    a *= close * (shape == ${LAMP} ? 1. : .72);
    if (a < .003) discard;
    gl_FragColor = vec4(c * a, 1.);${OUTPUT}
    gl_FragColor.a = cover * close;
  }`;

export class Particles {
  readonly mesh: THREE.Mesh;
  private data = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * FLOATS), FLOATS);
  private next = 0;
  private from = 0;
  private added = 0;
  private time = { value: 0 };

  /** Solid shapes are cut out of the picture and get ink lines; the others only add light. */
  constructor(solid: boolean) {
    const g = quad();
    this.data.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 5; i++) g.setAttribute(`a${i}`, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4));
    (this.data.array as Float32Array).fill(-1e3);
    g.instanceCount = MAX;
    const mat = new THREE.ShaderMaterial({
      transparent: !solid,
      depthWrite: solid,
      side: THREE.DoubleSide,
      // Light is added; only what covers, which is a lamp, takes away from what is behind it
      blending: solid ? THREE.NoBlending : THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { time: this.time, noise: { value: noiseTexture() }, brush: { value: brushTexture() } },
      vertexShader: `
        attribute vec4 a0, a1, a2, a3, a4;
        uniform float time;
        varying vec2 q; varying vec3 tint; varying float k, seed, close, warm; flat varying int shape;
        void main(){
          float t = time - a0.w;
          ${solid ? `if (t > 0.) t = (floor(t * ${DRAWN}.) + .5) / ${DRAWN}.;` : ''}
          k = t / a1.w;
          gl_Position = vec4(2., 2., 2., 1.);
          if (k < 0. || k >= 1.) return;
          shape = int(a4.x + .5);
          tint = a2.rgb;
          warm = a2.w;
          q = position.xy;
          seed = fract(a4.y * 1.37 + a0.x * .713);
          bool still = shape == ${BOLT} || shape == ${LINE};
          bool strip = shape == ${STREAK} || shape == ${SPIKE} || still;
          float drag = a3.w, slow = exp(-drag * t);
          vec3 p = a0.xyz + (still ? vec3(0.) : a1.xyz * (drag > 0. ? (1. - slow) / drag : t));
          p.y -= .5 * a3.z * t * t;
          float size = mix(a3.x, a3.y, 1. - (1. - k) * (1. - k));
          vec3 eye = cameraPosition - p;
          float far = length(eye);
          bool ring = shape == ${HALO} || shape == ${RING};
          close = strip || ${solid ? 'ring' : 'false'} ? 1. : ${solid ? 'step(3.2, far / max(size, .1))' : 'smoothstep(.5, 1.8, far / max(size, .3))'};
          vec3 w;
          if (strip || shape == ${ARROW}) {
            vec3 v = a1.xyz * (still ? 1. : slow); v.y -= a3.z * t;
            vec3 dir = normalize(v + vec3(0., 1e-5, 0.));
            vec3 across = normalize(cross(dir, eye) + vec3(1e-6));
            if (shape == ${ARROW}) w = p + (dir * position.y + across * position.x) * size;
            else {
              float len = still ? a4.w : min(a4.w, length(p - a0.xyz));
              w = p + dir * len * (still ? .5 + .5 * position.y : .5 * position.y - .5) + across * position.x * max(size, far * ${solid ? '.0022' : '.0011'});
            }
          } else if (shape == ${RING}) {
            w = p + vec3(position.x, 0., position.y) * size;
          } else {
            // Smoke keeps its lit side up; only stars and rings turn
            float r = shape == ${PUFF} || shape == ${FIRE} ? 0. : a4.y;
            vec2 c = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * size;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            // A lamp never gets too small to see, and stands a little in front of what it is fixed to
            if (shape == ${LAMP}) { c *= max(1., far * .009 / size); w = p + eye / far * min(.12, far * .2); } else w = p;
            w += right * c.x + up * c.y;
          }
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
        }`,
      fragmentShader: solid ? SOLID : GLOWING,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = solid ? 0 : 10;
  }

  add(o: Particle) {
    const { p, v, color: c } = o;
    const d = this.data.array;
    let i = this.next * FLOATS;
    d[i++] = p.x; d[i++] = p.y; d[i++] = p.z; d[i++] = this.time.value + (o.wait ?? 0);
    d[i++] = v?.x ?? 0; d[i++] = v?.y ?? 0; d[i++] = v?.z ?? 0; d[i++] = o.life;
    d[i++] = c.r; d[i++] = c.g; d[i++] = c.b; d[i++] = o.warm ?? 0;
    d[i++] = o.size[0]; d[i++] = o.size[1]; d[i++] = o.gravity ?? 0; d[i++] = o.drag ?? 0;
    d[i++] = o.shape; d[i++] = Math.random() * 6.28; d[i++] = 0; d[i] = o.length ?? 1;
    this.next = (this.next + 1) % MAX;
    this.added++;
  }

  update(dt: number) {
    this.time.value += dt;
    if (!this.added) return;
    // Send only what is new; when it wraps round the end, send both parts
    const n = Math.min(this.added, MAX);
    // three.js empties this list when it sends. A picture may be skipped, and then what it would have sent has to wait here
    if (n === MAX || this.data.updateRanges.length > 40) {
      this.data.clearUpdateRanges();
      this.data.addUpdateRange(0, MAX * FLOATS);
    }
    else {
      const first = Math.min(n, MAX - this.from);
      this.data.addUpdateRange(this.from * FLOATS, first * FLOATS);
      if (n > first) this.data.addUpdateRange(0, (n - first) * FLOATS);
    }
    this.data.needsUpdate = true;
    this.from = this.next;
    this.added = 0;
  }
}

/** Light and ink in one layer: what is given as colour is added, and `a` darkens what lies behind. */
const LAID = {
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;
const LAID_OUTPUT = `
  gl_FragColor = vec4(c, 1.);${OUTPUT}
  gl_FragColor.a = a;`;

const MARKS = 160;

/** Bullet holes and burns on walls and floors. The oldest are reused. */
export class Marks {
  readonly mesh: THREE.Mesh;
  private a = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4).fill(-1e3), 4);
  private b = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4);
  private c = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4);
  private next = 0;
  private time = { value: 0 };

  constructor() {
    const g = quad();
    g.setAttribute('a', this.a);
    g.setAttribute('b', this.b);
    g.setAttribute('c', this.c);
    g.instanceCount = MARKS;
    const mat = new THREE.ShaderMaterial({
      ...LAID,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      uniforms: { time: this.time, noise: { value: noiseTexture() } },
      vertexShader: `
        attribute vec4 a, b, c; uniform float time;
        varying vec2 q; varying float age, big, seed; varying vec3 hot;
        void main(){
          age = time - a.w; q = position.xy; big = step(.5, b.w); hot = c.rgb; seed = fract(a.x * 3.1 + a.z * 7.7);
          if (age < 0. || age > 25.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec3 n = b.xyz, u = normalize(abs(n.y) > .5 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), n)), v = cross(n, u);
          float s = seed * 6.28;
          vec2 r = mat2(cos(s), sin(s), -sin(s), cos(s)) * q * b.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + n * .012 + u * r.x + v * r.y, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D noise;
        varying vec2 q; varying float age, big, seed; varying vec3 hot;
        float hash(float n){ return fract(sin(n * 12.98 + seed * 78.2) * 43758.5); }
        void main(){
          float r = length(q), t = atan(q.y, q.x), n = texture2D(noise, q * .22 + seed).r;
          float a = 0., heat = 0.;
          if (big > .5) {
            // Soot flung outwards in tongues, then strokes that run past them, and cracks that stay hot for a moment
            float s = t * 3.5014 + sin(t * 3. + seed * 9.) * .5 + 40., i = mod(floor(s), 22.), tip = 1. - abs(fract(s) - .5) * 2.;
            float reach = .42 + (.2 + .36 * hash(i)) * smoothstep(0., .8, tip) + (n - .5) * .25;
            a = smoothstep(reach, reach - .04, r) * mix(.88, .5, smoothstep(.1, .75, r + n * .3));
            // Each crack kinks in its own way and stops at its own length
            float x = t * 1.1141 + 40., arm = mod(floor(x), 7.) * 11., k = r * 9., far = .42 + .3 * hash(arm + 5.);
            float kink = mix(hash(arm + floor(k)), hash(arm + floor(k) + 1.), fract(k)) - .5;
            float crack = smoothstep(.07, .025, abs(fract(x) - .5 + kink * .5) * r) * smoothstep(far, far * .6, r);
            heat = max(crack, smoothstep(.3, .0, r + n * .15) * .6) * exp(-age * 1.5) * 1.6;
          } else {
            // A hole, a chipped rim and three or four cracks
            float s = t * .79577 + seed * 5. + 40., i = floor(s);
            float crack = step(abs(fract(s) - .5 + (n - .5) * .5) * r, .045 * (1. - r)) * step(r, .5 + .5 * hash(mod(i, 5.)));
            float hole = step(r, .3 + (n - .5) * .22);
            float chip = step(r, .5 + (n - .5) * .5);
            a = max(max(hole * .95, crack * .8), chip * .42);
            heat = smoothstep(.55, 0., r) * exp(-age * 5.);
          }
          a *= smoothstep(25., 18., age);
          if (a + heat < .004) discard;
          vec3 c = vec3(.012, .01, .02) * a + hot * heat * .9;${LAID_OUTPUT}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  add(p: THREE.Vector3, n: THREE.Vector3, size: number, hot: THREE.Color) {
    const i = this.next;
    this.next = (i + 1) % MARKS;
    this.a.setXYZW(i, p.x, p.y, p.z, this.time.value);
    this.b.setXYZW(i, n.x, n.y, n.z, size);
    this.c.setXYZ(i, hot.r, hot.g, hot.b);
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }

  /** A new map has other walls. */
  clear() {
    this.a.array.fill(-1e3);
    this.a.needsUpdate = true;
  }

  update(dt: number) {
    this.time.value += dt;
  }
}

/** Never more fighters than this in a room. */
const SLOTS = 8;

/** Things that stay as long as the game says so: each has a slot by name, opens when first shown and closes when no longer shown. */
class Kept {
  readonly mesh: THREE.Mesh;
  protected time = { value: 0 };
  private g: THREE.InstancedBufferGeometry;
  private names: (unknown | undefined)[] = new Array(SLOTS).fill(undefined);
  private held = new Array<boolean>(SLOTS).fill(false);
  /** place and opening time; size and closing time */
  protected a = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4);
  protected b = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4);
  protected c = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4);
  protected d = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4);
  private closing: number;

  constructor(shape: THREE.BufferGeometry, mat: THREE.ShaderMaterialParameters, closing: number) {
    this.closing = closing;
    const g = (this.g = new THREE.InstancedBufferGeometry());
    g.index = shape.index;
    for (const n in shape.attributes) g.setAttribute(n, shape.attributes[n]);
    for (const n of ['a', 'b', 'c', 'd'] as const) g.setAttribute(n, this[n].setUsage(THREE.DynamicDrawUsage));
    this.b.array.fill(-1e3);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...LAID, ...mat, uniforms: { time: this.time, noise: { value: noiseTexture() } } }));
    this.mesh.frustumCulled = false;
  }

  /** Call every frame while it lasts. Gives back its slot, and whether it has just opened. */
  protected hold(name: unknown, p: THREE.Vector3, x: number, y: number, z: number, color: THREE.Color): [number, boolean] {
    const now = this.time.value;
    let i = this.names.indexOf(name);
    const fresh = i < 0;
    if (fresh) {
      i = this.names.indexOf(undefined);
      if (i < 0) i = 0;
      this.names[i] = name;
      this.a.setW(i, now);
      this.d.setXYZW(i, 0, 1, 0, -1e3);
    }
    this.held[i] = true;
    this.a.setXYZ(i, p.x, p.y, p.z);
    this.b.setXYZW(i, x, y, z, 1e6);
    this.c.setXYZ(i, color.r, color.g, color.b);
    return [i, fresh];
  }

  protected slot = (name: unknown) => this.names.indexOf(name);

  clear() {
    this.names.fill(undefined);
    this.held.fill(false);
    this.b.array.fill(-1e3);
  }

  update(dt: number) {
    const now = (this.time.value += dt);
    let top = 0;
    for (let i = 0; i < SLOTS; i++) {
      if (this.names[i] === undefined) continue;
      top = i + 1;
      if (!this.held[i] && this.b.getW(i) > 1e5) this.b.setW(i, now);
      if (now - this.b.getW(i) > this.closing) this.names[i] = undefined;
      this.held[i] = false;
    }
    if (this.g.instanceCount || top) for (const x of [this.a, this.b, this.c, this.d]) x.needsUpdate = true;
    this.g.instanceCount = top;
  }
}

/** A ball of plates: every corner of the simple ball becomes the middle of a six-sided plate. */
function plated(detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = p.count;
  const which = new Float32Array(n * 3);
  const mids = [0, 1, 2].map(() => new Float32Array(n * 3));
  for (let i = 0; i < n; i++) {
    which[i * 3 + (i % 3)] = 1;
    const first = i - (i % 3);
    mids.forEach((m, k) => m.set([p.getX(first + k), p.getY(first + k), p.getZ(first + k)], i * 3));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', p);
  out.setAttribute('which', new THREE.BufferAttribute(which, 3));
  mids.forEach((m, k) => out.setAttribute('m' + k, new THREE.BufferAttribute(m, 3)));
  return out;
}

/** Fortify: a shell of plates that builds up from the ground, rings where it is hit, and falls away. */
export class Domes extends Kept {
  constructor() {
    super(
      plated(2),
      {
        vertexShader: `
          attribute vec3 which, m0, m1, m2; attribute vec4 a, b, c, d; uniform float time;
          varying vec3 w, tint, n, e, hit; flat varying vec3 u0, u1, u2; varying float age, gone, struck;
          void main(){
            age = time - a.w; gone = max(0., time - b.w); struck = time - d.w;
            w = which; u0 = m0; u1 = m1; u2 = m2; tint = c.rgb; hit = d.xyz;
            vec3 p = a.xyz + position * b.xyz * (1. + gone * .5);
            n = normalize(position / b.xyz); e = cameraPosition - p;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
          }`,
        fragmentShader: `
          uniform float time;
          varying vec3 w, tint, n, e, hit; flat varying vec3 u0, u1, u2; varying float age, gone, struck;
          void main(){
            float top = max(w.x, max(w.y, w.z)), low = min(w.x, min(w.y, w.z)), next = 1. - top - low, d = top - next;
            vec3 mid = normalize(w.x == top ? u0 : w.y == top ? u1 : u2);
            float lot = fract(sin(dot(mid, vec3(12.98, 78.2, 37.7))) * 43758.5);
            // Plates arrive from the ground up and leave at random
            float in_ = age * 7. - (mid.y + 1.) * .9 - lot * .5, out_ = gone * 5. - lot * .7;
            float size = clamp(in_ * 1.5, 0., 1.) * (1. - clamp(out_ * 2., 0., 1.));
            if (d < 1. - size || size <= 0.) discard;
            float face = abs(dot(normalize(n), normalize(e))), rim = pow(1. - face, 2.2);
            float line = smoothstep(.13, .07, d - (1. - size));
            float fresh = max(0., 1. - max(0., in_ - .6) * .7);
            // A hit runs outwards from plate to plate
            float far = acos(clamp(dot(mid, hit), -1., 1.)), wave = struck < .5 ? smoothstep(.26, 0., abs(far - struck * 4.5)) * (1. - struck * 2.) : 0.;
            float blow = struck < .12 && far < .26 ? 1. : 0.;
            float a = line * (.1 + .5 * rim) * .9;
            float glow = line * (.16 + rim * 1.5) + (1. - line) * (rim * .3 + lot * lot * .05) + fresh * .3 + wave * (.12 + line * .8) + blow * .5;
            float back = gl_FrontFacing ? 1. : .35;
            vec3 c = mix(tint, vec3(1.6, 1.3, .8), clamp(blow + wave * .5 + fresh * .3, 0., 1.)) * glow * back;
            a *= back;
            if (glow < .01) discard;${LAID_OUTPUT}
          }`,
      },
      0.35,
    );
    this.mesh.renderOrder = 8;
  }

  /** Call every frame while it is up. True when it has just gone up. */
  show(name: unknown, middle: THREE.Vector3, half: number, tall: number, color: THREE.Color) {
    return this.hold(name, middle, half, tall, half, color)[1];
  }

  /** Something hit it, coming from `from`. */
  strike(name: unknown, from: THREE.Vector3) {
    const i = this.slot(name);
    if (i < 0) return;
    const x = from.x - this.a.getX(i), y = from.y - this.a.getY(i), z = from.z - this.a.getZ(i);
    const l = Math.hypot(x, y, z) || 1;
    this.d.setXYZW(i, x / l, y / l, z / l, this.time.value);
  }
}

/** Heavy ground: the floor is pressed down. Rings close in on the middle, cracks run out, and teeth point inwards at its edge. */
export class Grounds extends Kept {
  constructor() {
    super(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      {
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
        vertexShader: `
          attribute vec4 a, b, c; uniform float time;
          varying vec2 q; varying vec3 tint; varying float age, gone, wide, seed;
          void main(){
            age = time - a.w; gone = max(0., time - b.w); tint = c.rgb; wide = b.x; seed = fract(a.x * .31 + a.z * .77);
            q = position.xz * b.x;
            gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + vec3(q.x, .035, q.y), 1.);
          }`,
        fragmentShader: `
          uniform float time; uniform sampler2D noise;
          varying vec2 q; varying vec3 tint; varying float age, gone, wide, seed;
          float hash(float n){ return fract(sin(n * 12.98 + seed * 78.2) * 43758.5); }
          void main(){
            float r = length(q), t = atan(q.y, q.x), n = texture2D(noise, q * .06 + seed).r;
            float open = wide * min(1., age * 5. + .1) * (1. - min(1., gone * 4.));
            if (r > open) discard;
            float s = t * 1.75070 + (n - .5) * 1.6 + 30., i = mod(floor(s), 11.);
            float crack = step(abs(fract(s) - .5) * r, .1 * (1. - r / wide)) * step(r, wide * (.45 + .45 * hash(i)));
            // Slow at the edge, falling in faster towards the middle
            float ring = fract(sqrt(r / wide) * 4. + time * .9);
            float stroke = smoothstep(.1, .04, abs(ring - .5)) * step(.34, texture2D(noise, vec2(t * .31831, floor(sqrt(r / wide) * 4. + time * .9) * .37)).r);
            float tooth = abs(fract(t * 6.3662) - .5) * 2., edge = open - r;
            float teeth = step(edge, .16 + .75 * (1. - tooth) * step(.25, 1. - tooth));
            float a = max(crack * .85, .2 * smoothstep(0., wide, r));
            vec3 c = tint * (teeth * .55 + stroke * .4 * smoothstep(.0, 1.5, r) * (1. - crack));${LAID_OUTPUT}
          }`,
      },
      0.25,
    );
    this.mesh.renderOrder = 1;
  }

  show(name: unknown, middle: THREE.Vector3, radius: number, color: THREE.Color) {
    return this.hold(name, middle, radius, 1, 1, color)[1];
  }
}
