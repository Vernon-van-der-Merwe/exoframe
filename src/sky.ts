/** Everything beyond the walls: sky, stars, a ringed planet and a city skyline, coloured from the map's look. */
import * as THREE from 'three';
import { painted, seeded, noiseTexture } from './textures.ts';

export interface Look {
  sky: number;
  floor: number;
  grid: [number, number];
  core: number;
  clad?: Record<number, 'brick' | 'ribs' | 'wall'>;
}

/** Same hue as a map colour, but bright enough to read once lit. */
export function lift(hex: number, floor = 0.07, gain = 0.75) {
  const c = new THREE.Color(hex);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (l < 1e-4) return c.setRGB(floor, floor, floor);
  return c.multiplyScalar((floor + gain * Math.pow(l, 0.75)) / l);
}

const SUN = new THREE.Vector3(30, 60, 20).normalize();
/** Where the horizon glows warmest. */
const GLOW = new THREE.Vector3(0.75, 0.05, -0.66).normalize();

/** The colours the whole scene leans on. */
export function skyColors(look: Look) {
  const base = lift(look.sky, 0.035, 0.8);
  // The horizon leans to hot pink on the bright side and violet elsewhere
  const warm = new THREE.Color(look.core).lerp(new THREE.Color(0xff2f86), 0.6);
  const haze = base.clone().lerp(new THREE.Color(0x5a55d8), 0.4).multiplyScalar(2.1);
  return { top: base.clone().multiplyScalar(0.55), haze, warm, fog: haze.clone().lerp(warm, 0.05).multiplyScalar(0.8) };
}

function dome(look: Look) {
  const c = skyColors(look);
  return new THREE.Mesh(
    new THREE.SphereGeometry(500, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: c.top }, haze: { value: c.haze }, warm: { value: c.warm }, glow: { value: GLOW }, noise: { value: noiseTexture() } },
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec3 d; uniform vec3 top, haze, warm, glow; uniform sampler2D noise;
        float cloud(vec2 p){ return texture2D(noise, p).r * .55 + texture2D(noise, p * 2.7 + .31).g * .3 + texture2D(noise, p * 6.1 + .7).b * .15; }
        void main(){
          vec3 n = normalize(d);
          float up = max(n.y, 0.);
          float near = max(dot(n, glow), 0.);
          vec3 c = mix(haze, top, pow(smoothstep(0., .75, up), .55));
          c += warm * (pow(near, 5.) * .55 * exp(-up * 5.) + pow(near, 40.) * .8 * exp(-up * 9.));
          vec2 p = n.xz / (up + .28);
          float bank = smoothstep(.5, .85, cloud(p * .16 + 3.));
          vec3 lit = mix(haze * 1.15, warm * .8 + haze, pow(near, 3.) * .8);
          c = mix(c, lit, bank * .55 * smoothstep(.02, .2, up) * (1. - .55 * up));
          c += vec3(.35, .2, .6) * pow(cloud(p * .09 + 9.), 4.) * up * .5;
          if (n.y < 0.) c = mix(haze * .8, haze * .22, smoothstep(0., -.25, n.y));
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
}

/** What metal reflects: the sky plus a few studio-style light panels. */
function reflections(renderer: THREE.WebGLRenderer, look: Look) {
  const room = new THREE.Scene();
  // Slightly greyer than the real sky, so shaded walls keep their own colour
  const grey = { ...look, sky: new THREE.Color(look.sky).lerp(new THREE.Color(0x15161a), 0.55).getHex() };
  room.add(dome(grey));
  const c = skyColors(look);
  const panel = (dir: [number, number, number], w: number, h: number, color: THREE.Color, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...dir).normalize().multiplyScalar(100);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel([0.3, 0.9, 0.2], 90, 60, new THREE.Color(0xffffff), 3);
  panel([-1, 0.3, 0.1], 130, 26, new THREE.Color(0x9cc4ff), 2.2);
  panel([0.2, 0.25, 1], 130, 22, new THREE.Color(0xbcd4ff), 1.8);
  panel([1, 0.2, -0.8], 90, 30, c.warm, 2.6);
  const maker = new THREE.PMREMGenerator(renderer);
  const target = maker.fromScene(room, 0.02, 0.1, 1000);
  maker.dispose();
  free(room);
  return target;
}

function stars() {
  const rnd = seeded(5);
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < 1100; i++) {
    const a = rnd() * Math.PI * 2;
    const y = 0.12 + rnd() * 0.88;
    const r = Math.sqrt(1 - y * y);
    pos.push(Math.cos(a) * r * 360, y * 360, Math.sin(a) * r * 360);
    const b = (0.25 + Math.pow(rnd(), 6) * 2.2) * Math.min(1, y * 2.2);
    const t = rnd();
    col.push(b * (0.8 + t * 0.3), b * 0.95, b * (1.2 - t * 0.35));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
}

function planet(look: Look) {
  const c = skyColors(look);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 190),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { haze: { value: c.haze }, warm: { value: c.warm }, noise: { value: noiseTexture() } },
      vertexShader: `varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec2 p; uniform vec3 haze, warm; uniform sampler2D noise;
        void main(){
          vec2 q = p / .46;
          float r = length(q), w = fwidth(r);
          float disc = 1. - smoothstep(1. - w, 1. + w, r);
          vec3 n = vec3(q, sqrt(max(0., 1. - r * r)));
          float day = smoothstep(-.12, .8, dot(n, normalize(vec3(.75, .45, .3))));
          float lat = q.y * .93 + q.x * .36;
          float band = texture2D(noise, vec2(q.x * .05, lat * .55)).r * .6 + texture2D(noise, vec2(q.x * .12 + .4, lat * 1.4)).g * .4;
          vec3 body = mix(vec3(.55, .42, .5), vec3(.95, .72, .5), smoothstep(.3, .75, band));
          vec3 c = body * day * .75 + haze * .35;
          c += haze * pow(min(r, 1.), 6.) * day * 1.2;
          // Rings, tilted the same way as the bands; the near half crosses in front
          vec2 t = vec2(q.x * .93 - q.y * .36, (q.y * .93 + q.x * .36) / .2);
          float rr = length(t);
          float ring = smoothstep(1.35, 1.42, rr) * (1. - smoothstep(2., 2.08, rr));
          ring *= .35 + .65 * texture2D(noise, vec2(rr * .9, .3)).r;
          ring *= 1. - .8 * smoothstep(.03, .0, abs(rr - 1.72));
          if (t.y > 0.) ring *= 1. - disc;
          float a = max(disc, ring * .75);
          c = mix(c, vec3(.9, .75, .62) * .6 + haze * .2, ring * .75);
          a *= .92;
          if (a < .003) discard;
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  m.position.set(-215, 128, -190);
  m.lookAt(0, 0, 0);
  return m;
}

/** Dark towers with lit windows, in rings outside the walls. */
function skyline(half: number, look: Look) {
  const rnd = seeded(17);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const quad = (o: number[], u: number[], v: number[], n: number[], tu: number, tv: number) => {
    const k = pos.length / 3;
    const [ou, ov] = [Math.floor(rnd() * 16) / 16, Math.floor(rnd() * 32) / 32];
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      pos.push(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b);
      nor.push(...n);
      uv.push(ou + a * tu, ov + b * tv);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const block = (x: number, z: number, w: number, d: number, y: number, h: number) => {
    const [x0, x1, z0, z1] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    const [tu, tw, tv] = [Math.round(w / 0.9) / 16, Math.round(d / 0.9) / 16, Math.round(h / 1.5) / 32];
    quad([x1, y, z1], [0, 0, -d], [0, h, 0], [1, 0, 0], tw, tv);
    quad([x0, y, z0], [0, 0, d], [0, h, 0], [-1, 0, 0], tw, tv);
    quad([x0, y, z1], [w, 0, 0], [0, h, 0], [0, 0, 1], tu, tv);
    quad([x1, y, z0], [-w, 0, 0], [0, h, 0], [0, 0, -1], tu, tv);
    quad([x0, y + h, z1], [w, 0, 0], [0, 0, -d], [0, 1, 0], 0, 0);
  };
  const lights: number[] = [];
  for (const [ring, count] of [[half + 48, 22], [half + 85, 34], [half + 135, 46]] as const) {
    for (let i = 0; i < count; i++) {
      const a = ((i + rnd() * 0.7) / count) * Math.PI * 2;
      // Push rings out to a square so corners never touch the walls
      const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const r = ring * (0.55 + 0.45 * sq) + rnd() * 14;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const w = 8 + rnd() * 11;
      const d = 8 + rnd() * 11;
      const h = (18 + Math.pow(rnd(), 2) * 74) * (0.7 + ring / 330);
      block(x, z, w, d, -20, h * 0.72 + 20);
      const crown = rnd();
      if (crown > 0.6) block(x, z, w * 0.68, d * 0.68, h * 0.72, h * 0.28);
      else if (crown > 0.3) {
        // Stepped, off to one side
        block(x - w * 0.16, z, w * 0.62, d * 0.8, h * 0.72, h * 0.28);
        block(x + w * 0.3, z, w * 0.3, d * 0.7, h * 0.72, h * 0.13);
      } else {
        block(x, z, w * 0.8, d * 0.8, h * 0.72, h * 0.18);
        block(x, z, w * 0.5, d * 0.5, h * 0.9, h * 0.1);
        for (const o of [-1, 1]) block(x + o * w * 0.3, z + o * d * 0.25, w * 0.1, d * 0.1, h * 0.9, h * 0.05);
      }
      if (rnd() > 0.55) {
        block(x, z, 0.7, 0.7, h, 7 + rnd() * 8);
        lights.push(x, h + 8, z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const windows = painted(128, 256, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 128, 256);
    for (let y = 0; y < 32; y++) {
      const floorOn = rnd();
      for (let x = 0; x < 16; x++) {
        if (rnd() > 0.06 + floorOn * floorOn * 0.42) continue;
        const v = 60 + rnd() * 195;
        const t = rnd();
        c.fillStyle = t > 0.4 ? `rgb(${v},${v * 0.72},${v * 0.42})` : `rgb(${v * 0.5},${v * 0.8},${v})`;
        c.fillRect(x * 8 + 1, y * 8 + 2, 6, 4);
      }
    }
  });
  windows.wrapS = windows.wrapT = THREE.RepeatWrapping;
  const towers = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ color: lift(look.floor, 0.05, 0.4), roughness: 0.7, metalness: 0.4, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 0.6 }),
  );
  const tips = new THREE.BufferGeometry();
  tips.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  const beacons = new THREE.Points(tips, new THREE.PointsMaterial({ color: new THREE.Color(0xff3b30).multiplyScalar(3), size: 3, sizeAttenuation: false, fog: false }));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(330, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: lift(look.floor, 0.03, 0.3), roughness: 0.9 }));
  ground.position.y = -0.6;
  return [towers, beacons, ground];
}

/** Frees everything under an object, except what `keep` says other scenes still use. */
export function free(root: THREE.Object3D, keep?: Set<THREE.Texture>) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const mat of [m.material ?? []].flat()) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !keep?.has(v)) v.dispose();
      mat.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

export interface Sky {
  group: THREE.Group;
  background: THREE.Texture;
  environment: THREE.Texture;
  fog: THREE.Color;
  dispose: () => void;
}

export function buildSky(renderer: THREE.WebGLRenderer, look: Look, half: number): Sky {
  const group = new THREE.Group();
  group.add(stars(), planet(look), ...skyline(half, look));

  // The sky itself is painted once onto a cube, so it is cheap to draw
  const paint = new THREE.Scene();
  paint.add(dome(look));
  const cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(1, 1000, cube).update(renderer, paint);
  free(paint);

  const env = reflections(renderer, look);
  return {
    group,
    background: cube.texture,
    environment: env.texture,
    fog: skyColors(look).fog,
    dispose() {
      free(group);
      cube.dispose();
      env.dispose();
    },
  };
}

export { SUN };
