/** Sparks, smoke, tracers and scorch marks. Each kind is one draw call; the graphics card does the moving. */
import * as THREE from 'three';
import { noiseTexture } from './textures.ts';

export const PUFF = 0;
export const STREAK = 1;
/** flat on the ground */
export const RING = 2;
export const FLASH = 3;
export const FIRE = 4;
/** faces the camera */
export const HALO = 5;

export interface Particle {
  shape: number;
  p: THREE.Vector3;
  v?: THREE.Vector3;
  color: THREE.Color;
  life: number;
  /** makes a puff a soft light instead of solid smoke */
  light?: boolean;
  /** size at the start and end, in metres */
  size: [number, number];
  gravity?: number;
  drag?: number;
  /** longest a streak may be */
  length?: number;
  spin?: number;
  /** seconds before it appears */
  wait?: number;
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

/** Flat shapes with hard edges, in two or three tones. */
const SOLID = `
  uniform sampler2D noise;
  varying vec2 q; varying vec3 tint; varying float k, seed, close; flat varying int shape;
  void main(){
    float r = length(q), n = texture2D(noise, q * .13 + seed).r;
    vec3 white = vec3(max(tint.r, max(tint.g, tint.b))), c = tint;
    if (shape == ${FLASH}) {
      // A jagged star: each spike has its own length
      float a = atan(q.y, q.x) * 1.7507 + seed * 6.;
      float spike = abs(fract(a) - .5) * 2.;
      float reach = mix(.42, .68 + .32 * fract(sin(floor(a + .5) * 12.98 + seed * 78.) * 43758.5), pow(1. - spike, 1.3)) * (1. - k * .25);
      if (r > reach) discard;
      c = r < reach * .62 ? white * 1.4 : tint;
    } else if (shape == ${FIRE}) {
      float body = 1. - r + (n - .5) * .8 - k * k * 1.1;
      if (body < .12 || r > .98) discard;
      float heat = body - k * .55;
      c = heat > .42 ? white * vec3(1.2, 1.05, .6) : heat > .1 ? tint : tint * vec3(.32, .1, .16);
    } else {
      float body = 1. - r + (n - .5) * .75 - k * k * 1.15;
      if (body < .14 || r > .98) discard;
      c = q.y + q.x * .4 + (n - .5) * .9 > -.05 ? tint : tint * vec3(.5, .45, .62);
    }
    // Never fill the view with something right in front of the camera
    if (close < 1.) discard;
    gl_FragColor = vec4(c, 1.);${OUTPUT}
  }`;

const GLOWING = `
  uniform sampler2D noise;
  varying vec2 q; varying vec3 tint; varying float k, seed, close; flat varying int shape;
  void main(){
    float r = length(q), a = 0.;
    vec3 c = tint;
    if (shape == ${STREAK}) {
      float along = q.y * .5 + .5;
      a = (1. - q.x * q.x) * along * along * (1. - k * k);
      c = mix(c, vec3(max(c.r, max(c.g, c.b))), smoothstep(.6, 0., abs(q.x)) * along * .6);
    } else if (shape == ${PUFF}) {
      a = smoothstep(1., .5, r) * (1. - k);
    } else {
      // Rings break up into brush strokes as they grow
      float w = mix(.34, .07, k), n = texture2D(noise, vec2(atan(q.y, q.x) * .32, seed)).r;
      a = smoothstep(w, w * .4, abs(r - (1. - w))) * smoothstep(k * .85 - .1, k * .85 + .05, n + .12) * (1. - k * .6);
    }
    a *= close;
    if (a < .003) discard;
    gl_FragColor = vec4(c * a, 1.);${OUTPUT}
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
      blending: solid ? THREE.NoBlending : THREE.AdditiveBlending,
      uniforms: { time: this.time, noise: { value: noiseTexture() } },
      vertexShader: `
        attribute vec4 a0, a1, a2, a3, a4;
        uniform float time;
        varying vec2 q; varying vec3 tint; varying float k, seed, close; flat varying int shape;
        void main(){
          float t = time - a0.w;
          ${solid ? `if (t > 0.) t = (floor(t * ${DRAWN}.) + .5) / ${DRAWN}.;` : ''}
          k = t / a1.w;
          gl_Position = vec4(2., 2., 2., 1.);
          if (k < 0. || k >= 1.) return;
          shape = int(a4.x + .5);
          tint = a2.rgb;
          q = position.xy;
          seed = fract(a4.y * 1.37 + a0.x * .713);
          float drag = a3.w, slow = exp(-drag * t);
          vec3 p = a0.xyz + a1.xyz * (drag > 0. ? (1. - slow) / drag : t);
          p.y -= .5 * a3.z * t * t;
          float size = mix(a3.x, a3.y, 1. - (1. - k) * (1. - k));
          vec3 eye = cameraPosition - p;
          float far = length(eye);
          close = shape == ${STREAK} ? 1. : ${solid ? 'step(3.2, far / max(size, .1))' : 'smoothstep(.5, 1.8, far / max(size, .3))'};
          vec3 w;
          if (shape == ${STREAK}) {
            vec3 v = a1.xyz * slow; v.y -= a3.z * t;
            vec3 dir = normalize(v + vec3(0., 1e-5, 0.));
            float len = min(a4.w, length(p - a0.xyz));
            vec3 across = normalize(cross(dir, eye) + vec3(1e-6));
            w = p - dir * len * (.5 - .5 * position.y) + across * position.x * max(size, far * .0011);
          } else if (shape == ${RING}) {
            w = p + vec3(position.x, 0., position.y) * size;
          } else {
            float r = a4.y + a4.z * t;
            vec2 c = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * size;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            w = p + right * c.x + up * c.y;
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
    this.data.array.set(
      [
        p.x, p.y, p.z, this.time.value + (o.wait ?? 0),
        v?.x ?? 0, v?.y ?? 0, v?.z ?? 0, o.life,
        c.r, c.g, c.b, 0,
        o.size[0], o.size[1], o.gravity ?? 0, o.drag ?? 0,
        o.shape, Math.random() * 6.28, o.spin ?? 0, o.length ?? 1,
      ],
      this.next * FLOATS,
    );
    this.next = (this.next + 1) % MAX;
    this.added++;
  }

  update(dt: number) {
    this.time.value += dt;
    if (!this.added) return;
    // Send only what is new; when it wraps round the end, send both parts
    const n = Math.min(this.added, MAX);
    this.data.clearUpdateRanges();
    if (n === MAX) this.data.addUpdateRange(0, MAX * FLOATS);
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
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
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
        void main(){
          float r = length(q);
          float n = texture2D(noise, q * .22 + seed).r, m = texture2D(noise, vec2(atan(q.y, q.x) * .5, seed)).g;
          float hole = big > .5 ? 0. : smoothstep(.34, .22, r);
          float burn = smoothstep(1., .1, r + (n - .5) * .6 + (m - .5) * .5) * (big > .5 ? .8 : .55);
          float fade = smoothstep(25., 18., age);
          float a = max(hole * .95, burn) * fade;
          float heat = exp(-age * (big > .5 ? 2.2 : 3.5)) * smoothstep(big > .5 ? .75 : .5, 0., r + (n - .5) * .5);
          if (a < .004) discard;
          gl_FragColor = vec4(vec3(.012, .012, .016) * a + hot * heat * 2., 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.a = a;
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
