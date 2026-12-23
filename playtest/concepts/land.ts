/** What lies round the arena in the rough scenes: sky, sun, mountains, a sea of cloud and the dark city far below. */
import * as THREE from 'three';
import { noiseTexture, seeded } from '/src/textures.ts';
import { Build, V } from './kit.ts';

export interface Light {
  sun: [color: number, power: number, at: [number, number, number]];
  hemi: [up: number, down: number, power: number];
  fill: [color: number, power: number];
  fog: [color: number, near: number, far: number];
  env: number;
  exposure: number;
  sky: { top: number; mid: number; low: number; warm: number; cloud: number; shade: number; cover: number };
  /** compass direction of the city, and how dark and lit it is */
  city?: { yaw: number; far: number; foot: number; body: number; haze: number; lit: number; wide?: number; mist?: number };
}

const AIR = `
  uniform vec3 top, mid, low, warm, sunAt;
  vec3 air(vec3 n){
    float up = max(n.y, 0.), s = max(dot(n, sunAt), 0.);
    vec3 c = mix(low, mid, smoothstep(0., .22, up)); c = mix(c, top, smoothstep(.12, .8, up));
    return c + warm * (pow(s, 6.) * .45 * exp(-up * 1.6) + pow(s, 60.) * .5 + smoothstep(.9994, .9997, s) * 4.);
  }`;

export function sky(l: Light, renderer: THREE.WebGLRenderer) {
  const c = (h: number) => ({ value: new THREE.Color(h) });
  const uniforms = { top: c(l.sky.top), mid: c(l.sky.mid), low: c(l.sky.low), warm: c(l.sky.warm), cloud: c(l.sky.cloud), shade: c(l.sky.shade), sunAt: { value: V(...l.sun[2]).normalize() }, noise: { value: noiseTexture() } };
  const dome = () => new THREE.Mesh(new THREE.SphereGeometry(640, 64, 40), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform sampler2D noise; uniform vec3 cloud, shade; ${AIR}
      float puff(vec2 p){ return textureLod(noise, p, 2.).r * .6 + textureLod(noise, p * 2.3 + .31, 2.).g * .27 + textureLod(noise, p * 5.3 + .7, 1.).b * .13; }
      void main(){
        vec3 n = normalize(d); float up = max(n.y, 0.); vec3 c = air(n);
        vec2 p = n.xz / (up + .3) * .19, to = normalize(sunAt.xz + .001) * .02;
        float t = puff(p + 3.), ahead = puff(p + 3. + to);
        float bank = smoothstep(${(0.62 - l.sky.cover * 0.12).toFixed(3)}, ${(0.655 - l.sky.cover * 0.12).toFixed(3)}, t), edge = smoothstep(-.012, .05, t - ahead);
        c = mix(c, mix(shade, cloud, edge), bank * .92 * smoothstep(.02, .16, up));
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
  const room = new THREE.Scene();
  room.add(dome());
  const floor = new THREE.Mesh(new THREE.CircleGeometry(600, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(l.hemi[1]).multiplyScalar(0.5) }));
  floor.position.y = -20;
  room.add(floor);
  const maker = new THREE.PMREMGenerator(renderer);
  const environment = maker.fromScene(room, 0.03, 0.1, 1000).texture;
  const group = new THREE.Group();
  const seen = dome();
  seen.renderOrder = -10;
  seen.frustumCulled = false;
  group.add(seen);
  if (l.city) group.add(city(l, uniforms));
  return { group, environment };
}

/** Towers standing shoulder to shoulder, dark against the haze, with few small lights: what this town was built to be the opposite of. */
function city(l: Light, air: Record<string, THREE.IUniform>) {
  const { yaw, far, foot, body, haze, lit, wide = 0.95, mist = l.city!.foot } = l.city!;
  const rnd = seeded(12);
  const spots: [number, number, number, number, number][] = [];
  for (let i = 0; i < 430; i++) {
    const a = (rnd() + rnd() - 1) * wide, r = far + rnd() * 210, mid = Math.max(Math.exp(-((a / (wide * 0.16)) ** 2)), 0.75 * Math.exp(-(((a + wide * 0.42) / (wide * 0.12)) ** 2)), 0.6 * Math.exp(-(((a - wide * 0.5) / (wide * 0.1)) ** 2)));
    const s = 6 + rnd() ** 2 * 16;
    spots.push([Math.sin(yaw + a) * -r, Math.cos(yaw + a) * -r, s, 26 + rnd() * 28 + mid * (18 + rnd() ** 2 * 92), s * (0.7 + rnd() * 0.6)]);
  }
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: { ...air, body: { value: new THREE.Color(body) }, haze: { value: haze }, lit: { value: lit }, foot: { value: mist }, far: { value: far } },
    vertexShader: `varying vec3 p, n; varying vec2 w; varying float own;
      void main(){ vec3 k = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vec4 q = modelMatrix * instanceMatrix * vec4(position, 1.); p = q.xyz; n = normal;
        own = fract(sin(instanceMatrix[3].x * 3.7) * 437.5); w = vec2(abs(normal.x) > .5 ? position.z * k.z : position.x * k.x, position.y * k.y); gl_Position = projectionMatrix * viewMatrix * q; }`,
    fragmentShader: `varying vec3 p, n; varying vec2 w; varying float own; uniform vec3 body; uniform float haze, lit, foot, far; ${AIR}
      float luck(vec2 q){ return fract(sin(dot(q, vec2(12.99, 78.23))) * 4375.85); }
      void main(){
        vec3 d = normalize(p - cameraPosition); vec3 back = air(normalize(vec3(d.x, max(d.y, .01), d.z)));
        vec3 c = body * (.6 + .5 * own) * (n.y > .5 ? 1.5 : .75 + .5 * max(0., dot(n, sunAt)));
        vec2 cell = w / vec2(1.5, 2.6), f = fract(cell); float l1 = luck(floor(cell) + own * 91.);
        vec3 tint = own < .5 ? vec3(1., .66, .34) : own < .8 ? vec3(.5, .8, 1.) : vec3(1., .42, .5);
        float on = step(1. - .3 * lit, l1) * step(.2, f.x) * step(f.x, .8) * step(.25, f.y) * step(f.y, .75) * step(n.y, .5);
        c = mix(c, tint * (.5 + .6 * lit), on * lit);
        // One long sign on a few of them
        c = mix(c, tint * 1.2, lit * step(.95, own) * step(abs(f.x - .5), .5) * step(abs(w.x - 1.), .4) * step(14., w.y) * step(n.y, .5));
        float deep = haze + (.8 - haze) * smoothstep(far * .95, far + 240., length(p.xz)); float k = deep + (1. - deep) * exp(-max(0., p.y - foot) / 24.);
        gl_FragColor = vec4(mix(c, back, clamp(k, 0., 1.)), 1.);
      }`,
  });
  const m = new THREE.InstancedMesh(geo, mat, spots.length);
  spots.forEach(([x, z, s, h, d], i) => m.setMatrixAt(i, new THREE.Matrix4().compose(V(x, foot, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.25), V(s, h, d))));
  m.frustumCulled = false;
  return m;
}

const luck = (x: number, z: number) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Rolling noise, -0.5 to 0.5, with one bump about every `scale` metres. */
export function rough(x: number, z: number, scale: number, more = 0) {
  const u = x / scale + more * 17.3 + 100, v = z / scale - more * 9.7 + 100, i = Math.floor(u), j = Math.floor(v);
  const a = (u - i) ** 2 * (3 - 2 * (u - i)), b = (v - j) ** 2 * (3 - 2 * (v - j));
  return (luck(i, j) * (1 - a) + luck(i + 1, j) * a) * (1 - b) + (luck(i, j + 1) * (1 - a) + luck(i + 1, j + 1) * a) * b - 0.5;
}
/** Sharp ridges with valleys between, 0 to 1. */
export const ridges = (x: number, z: number, scale: number) => { let s = 0, amp = 0.56, k = scale * 0.42, w = 1; for (let i = 0; i < 5; i++) { const r = 1 - Math.min(1, Math.abs(rough(x, z, k, i)) * 2.3); s += amp * r * r * w; w = 0.35 + 0.65 * r; amp *= 0.5; k *= 0.48; } return s; };

/** The mountains outside, from a height for every place. The square of the arena is left out. */
export function terrain(b: Build, height: (x: number, z: number) => number, color: number, hole: number, reach = 560) {
  const n = 220;
  // Finer near the arena
  const at = (t: number) => { const q = t * 2 - 1; return Math.sign(q) * (hole * 1.0 * Math.min(1, Math.abs(q) * 4) + (reach - hole) * Math.max(0, (Math.abs(q) - 0.25) / 0.75) ** 1.7); };
  b.grid('land', color, n, n, (u, v) => {
    const x = at(u), z = -at(v), inside = Math.max(Math.abs(x), Math.abs(z)) < hole - 0.5;
    return V(x, inside ? -6 : height(x, z), z);
  }, (u, v) => [at(u), at(v)]);
}

/** Firs on the slopes, seen from far: one cone of dark green each. */
export function firs(b: Build, n: number, height: (x: number, z: number) => number, from: number, to: number, ok: (x: number, z: number, y: number) => boolean, colors = [0x2f5134, 0x3b6040, 0x2a4a35]) {
  for (let i = 0, made = 0; i < n * 6 && made < n; i++) {
    const a = b.rnd() * 6.283, r = from + (to - from) * b.rnd() ** 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r, y = height(x, z);
    if (!ok(x, z, y)) continue;
    made++;
    const tall = b.r(6, 12), color = b.pick(colors);
    for (const [y0, w, h] of [[0.08, 0.26, 0.5], [0.34, 0.2, 0.42], [0.6, 0.13, 0.42]]) b.lathe('bush', color, x, z, [[w * tall, y + y0 * tall], [0.02, y + (y0 + h) * tall]], 9);
  }
}

/** A layer of cloud below, for places high up. */
export function cloudSea(l: Light, y: number, hole: number, color: number, shade: number) {
  const g = new THREE.PlaneGeometry(3600, 3600, 1, 1).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { noise: { value: noiseTexture() }, a: { value: new THREE.Color(color) }, b: { value: new THREE.Color(shade) }, sunAt: { value: V(...l.sun[2]).normalize() } },
    vertexShader: 'varying vec3 p; void main(){ vec4 q = modelMatrix * vec4(position, 1.); p = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `varying vec3 p; uniform sampler2D noise; uniform vec3 a, b, sunAt;
      float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      float puff(vec2 q){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n(q); q = mat2(.8, .6, -.6, .8) * q * 2.03 + 7.; a *= .5; } return s; }
      void main(){ vec2 q = p.xz * .013; float t = puff(q), s = puff(q + normalize(sunAt.xz) * .34); float r = max(abs(p.x), abs(p.z));
        float far = smoothstep(170., 460., length(p.xz));
        vec3 c = mix(b, a, clamp(smoothstep(-.09, .1, t - s) * .85 + far * .45, 0., 1.));
        gl_FragColor = vec4(c, max(smoothstep(.28, .46, t), smoothstep(110., 230., length(p.xz))) * smoothstep(${hole.toFixed(1)}, ${(hole + 26).toFixed(1)}, r)); }`,
  }));
  m.position.y = y;
  m.renderOrder = 1;
  return m;
}
