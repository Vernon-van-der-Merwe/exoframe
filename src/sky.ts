/** Everything beyond the walls: sky, a planet or a moon, and a city or a works yard to the horizon, coloured from the map's look. */
import * as THREE from 'three';
import type { MapLook } from './maps/kit.ts';
import { handheld } from './state.ts';
import { painted, seeded, noiseTexture } from './textures.ts';

export type Look = MapLook;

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
/** Where the planet or the moon hangs. */
const MOON = new THREE.Vector3(-215, 128, -190);

/** Arenas built of brick stand in a works yard of chimneys and furnaces, the others in a city of towers. */
const isWorks = (look: Look) => Object.values(look.clad ?? {}).includes('brick');

/** The colours the whole scene leans on. */
export function skyColors(look: Look) {
  if (look.air) {
    const { power = [1, 1, 1, 1] } = look.air;
    const c = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);
    return { top: c(look.air.top, power[0]), haze: c(look.air.haze, power[1]), warm: c(look.air.warm, power[2]), fog: c(look.air.fog, power[3]) };
  }
  const base = lift(look.sky, 0.035, 0.8);
  if (isWorks(look)) {
    // Furnace light on low smoke: red along the ground, plum above
    const warm = new THREE.Color(0xff4a1e);
    const haze = base.clone().lerp(new THREE.Color(0x6a3fb0), 0.5).multiplyScalar(1.35);
    return { top: base.clone().lerp(new THREE.Color(0x35145e), 0.5).multiplyScalar(0.55), haze, warm, fog: haze.clone().lerp(warm, 0.05).multiplyScalar(0.85) };
  }
  // The horizon leans to hot pink on the bright side and violet elsewhere
  const warm = new THREE.Color(look.core).lerp(new THREE.Color(0xff2f86), 0.6);
  const haze = base.clone().lerp(new THREE.Color(0x5a55d8), 0.4).multiplyScalar(2.1);
  return { top: base.clone().multiplyScalar(0.55), haze, warm, fog: haze.clone().lerp(warm, 0.05).multiplyScalar(0.8) };
}

/** The clear sky in any direction, below the horizon too. Far things fade into this, so nothing ends in a hard line. */
const AIR = `
  uniform vec3 top, haze, warm, glow; uniform float burn;
  vec3 air(vec3 n){
    float up = abs(n.y), near = max(dot(n, glow), 0.);
    vec3 c = mix(haze, top, pow(smoothstep(0., .75, up), .55));
    // Over the works the glow eats the blue, so it burns red instead of pink
    c *= 1. - burn * vec3(0., .5, .8) * pow(near, 2.) * exp(-up * 2.2);
    c += warm * (pow(near, 5.) * .55 * exp(-up * 5.) + pow(near, 40.) * .8 * exp(-up * 9.));
    return c * mix(1., .3, smoothstep(0., -.7, n.y));
  }`;

const airOf = (look: Look): Record<string, THREE.IUniform> => {
  const c = skyColors(look);
  return { top: { value: c.top }, haze: { value: c.haze }, warm: { value: c.warm }, glow: { value: GLOW }, burn: { value: isWorks(look) ? 1 : 0 } };
};

function dome(look: Look) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(500, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...airOf(look), noise: { value: noiseTexture() } },
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec3 d; uniform sampler2D noise;
        ${AIR}
        // Blurred noise, so clouds have round edges and few crumbs
        float puff(vec2 p){ return textureLod(noise, p, 2.).r * .62 + textureLod(noise, p * 2.3 + .31, 2.).g * .27 + textureLod(noise, p * 5.3 + .7, 1.).b * .11; }
        void main(){
          vec3 n = normalize(d);
          float up = max(n.y, 0.), near = max(dot(n, glow), 0.);
          vec3 c = air(n);
          ${
            isWorks(look)
              ? `// Long banks of smoke, lit from below
          vec2 p = n.xz / (up + .22);
          p = vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6) * vec2(.07, .2);
          float t = puff(p + 5.), low = puff(p * vec2(1., 1.) + 5. + vec2(.004, .03));
          float bank = smoothstep(.53, .6, t), belly = smoothstep(.01, .1, t - low);
          vec3 body = c * .74, lit = c * 1.12 + warm * (.02 + .16 * pow(near, 2.));
          c = mix(c, mix(body, lit, belly), bank * .85 * smoothstep(.03, .16, up) * (1. - .6 * up));`
              : `// Heaped clouds: a shaded body with a bright side towards the glow
          vec2 p = n.xz / (up + .28) * .17, to = normalize(glow.xz) * .022;
          float t = puff(p + 3.), ahead = puff(p + 3. + to);
          float bank = smoothstep(.56, .6, t), edge = smoothstep(-.005, .05, t - ahead);
          vec3 body = c * .6 + haze * .38, lit = c * .5 + haze * .62 + warm * (.06 + .26 * pow(near, 3.));
          c = mix(c, mix(body, lit, edge), bank * .8 * smoothstep(.04, .2, up) * (1. - .5 * up));
          c += vec3(.35, .2, .6) * pow(puff(p * .55 + 9.), 4.) * up * .5;`
          }
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
}

/** What metal reflects: the sky plus a few studio-style light panels. */
function reflections(renderer: THREE.WebGLRenderer, look: Look) {
  const room = new THREE.Scene();
  // Slightly greyer than the real sky, so shaded walls keep their own colour, and without the red of the works
  const grey: Look = { ...look, clad: undefined, air: look.air && { ...look.air, haze: look.air.fog, power: [1.6, 0.8, 0.8, 1] }, sky: new THREE.Color(look.sky).lerp(new THREE.Color(0x15161a), 0.55).getHex() };
  room.add(dome(grey));
  const c = skyColors(grey);
  const panel = (dir: [number, number, number], w: number, h: number, color: THREE.Color, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...dir).normalize().multiplyScalar(100);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel([0.3, 0.9, 0.2], 90, 60, new THREE.Color(0xfff0dc), 2);
  panel([-1, 0.3, 0.1], 130, 26, new THREE.Color(0x9cc4ff), 2.2);
  panel([0.2, 0.25, 1], 130, 22, new THREE.Color(0xbcd4ff), 1.8);
  panel([1, 0.2, -0.8], 90, 30, c.warm.clone().lerp(new THREE.Color(0xcdbfae), 0.6), 1.6);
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
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2;
    const y = 0.16 + rnd() * 0.84;
    const r = Math.sqrt(1 - y * y);
    pos.push(Math.cos(a) * r * 360, y * 360, Math.sin(a) * r * 360);
    const b = (0.25 + Math.pow(rnd(), 6) * 2.2) * Math.min(1, (y - 0.1) * 2.2);
    const t = rnd();
    col.push(b * (0.8 + t * 0.3), b * 0.95, b * (1.2 - t * 0.35));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
}

/** A ringed planet over the city; a scarred red moon with a small companion over the works. */
function planet(look: Look) {
  const works = isWorks(look);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 190),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...airOf(look), noise: { value: noiseTexture() } },
      vertexShader: `varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec2 p; uniform vec3 haze, warm; uniform sampler2D noise;
        const vec3 LIGHT = normalize(vec3(.75, .45, .3));
        ${
          works
            ? `
        // Dents: each spot of a loose grid holds one, seen as a lit and a shaded lip
        float dents(vec2 q){
          float h = 0.;
          for (int k = 0; k < 2; k++) {
            vec2 g = q * (k == 0 ? 2.6 : 5.4) + float(k) * 7.3, cell = floor(g);
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
              vec2 c = cell + vec2(x, y);
              vec3 r = fract(sin(vec3(dot(c, vec2(12.9, 78.2)), dot(c, vec2(39.3, 11.1)), dot(c, vec2(73.1, 52.2)))) * 4375.8);
              vec2 o = g - c - .2 - r.xy * .6;
              float s = .16 + .28 * r.z, e = length(o);
              h += (1. - smoothstep(s * .82, s, e)) * dot(normalize(o + 1e-4), -LIGHT.xy) * smoothstep(s * .3, s, e) * step(.35, r.z);
            }
          }
          return h;
        }
        vec4 ball(vec2 q, float seed){
          float r = length(q), w = fwidth(r), disc = 1. - smoothstep(1. - w, 1. + w, r);
          vec3 n = vec3(q, sqrt(max(0., 1. - r * r)));
          vec2 s = q * (1. + .25 * r * r) + seed;
          float day = smoothstep(-.05, .55, dot(n, LIGHT) + dents(s) * .3);
          float sea = smoothstep(.45, .6, textureLod(noise, s * .11, 3.).r);
          vec3 body = mix(vec3(1., .5, .34), vec3(.62, .22, .24), sea);
          return vec4(body * day * .95 + haze * .5 + haze * pow(min(r, 1.), 6.) * day * .5, disc);
        }
        void main(){
          vec4 a = ball(p / .5, 0.), b = ball((p - vec2(.74, .5)) / .085, 4.);
          vec4 c = mix(b, a, step(.001, a.a));
          if (c.a < .003) discard;
          gl_FragColor = vec4(c.rgb, c.a * .95);`
            : `
        void main(){
          vec2 q = p / .46;
          float r = length(q), w = fwidth(r);
          float disc = 1. - smoothstep(1. - w, 1. + w, r);
          vec3 n = vec3(q, sqrt(max(0., 1. - r * r)));
          float day = smoothstep(-.12, .8, dot(n, LIGHT));
          // Broad belts, bent round the ball
          float lat = q.y * .93 + q.x * .36, along = (q.x * .93 - q.y * .36) * .5;
          lat += .09 * along * along;
          float band = textureLod(noise, vec2(along * .06, lat * .42), 2.).r * .65 + textureLod(noise, vec2(along * .1 + .4, lat * .9), 2.).g * .35;
          vec3 body = mix(vec3(.55, .42, .5), vec3(.95, .72, .5), smoothstep(.4, .62, band));
          vec3 c = body * day * .75 + haze * .35;
          c += haze * pow(min(r, 1.), 6.) * day * 1.2;
          // Rings, tilted the same way as the bands; the near half crosses in front
          vec2 t = vec2(q.x * .93 - q.y * .36, (q.y * .93 + q.x * .36) / .2);
          float rr = length(t), v = fwidth(rr);
          float ring = smoothstep(1.35, 1.35 + v, rr) * (1. - smoothstep(2.05, 2.05 + v, rr));
          ring *= .55 + .45 * smoothstep(.4, .6, textureLod(noise, vec2(rr * .7, .3), 1.).r);
          ring *= 1. - .85 * smoothstep(.05, .05 - v, abs(rr - 1.72));
          if (t.y > 0.) ring *= 1. - disc;
          float a = max(disc, ring * .75);
          // The ring throws its shadow on the ball
          c *= 1. - .35 * disc * smoothstep(.16, .06, abs(lat + .2 - .1 * along * along)) * step(t.y, 0.);
          c = mix(c, vec3(.9, .75, .62) * .6 + haze * .2, ring * .75);
          a *= .92;
          if (a < .003) discard;
          gl_FragColor = vec4(c, a);`
        }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  m.position.copy(MOON);
  if (works) m.position.set(-230, 104, -170), m.scale.setScalar(1.15);
  m.lookAt(0, 0, 0);
  return m;
}

type Spot = [number, number];
/** How a wall is lit: 0 rows of windows, 1 long ribbons, 2 tall strips, 3 not at all. */
const ROWS = 0;
const BARE = 3.5;

/** Collects walls and lights of far buildings into one mesh. */
class Stack {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private light: number[] = [];
  private idx: number[] = [];
  /** how walls are lit from here on, with the building's own luck behind the comma */
  style = BARE;
  /** where this building starts in the pattern of windows */
  at: Spot = [0, 0];

  /** Four corners, anticlockwise from outside. A colour makes it a lamp. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, uv: [number, number, number, number], color?: THREE.Color) {
    const k = this.pos.length / 3;
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a));
    if (n.lengthSq() < 1e-6) n.subVectors(c, b).cross(new THREE.Vector3().subVectors(d, b));
    n.normalize();
    for (const p of [a, b, c, d]) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.light.push(color?.r ?? 0, color?.g ?? 0, color?.b ?? 0, color ? 9 : this.style);
    }
    const [u0, v0, u1, v1] = uv;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  /** Walls on a footprint. `shrink` scales the top; `slant` lifts it towards one side. */
  prism(foot: Spot[], y0: number, y1: number, { shrink = 1, slant = [0, 0] as Spot, color = undefined as THREE.Color | undefined, cap = true } = {}) {
    const n = foot.length;
    const mx = foot.reduce((s, p) => s + p[0], 0) / n;
    const mz = foot.reduce((s, p) => s + p[1], 0) / n;
    const low = foot.map(([x, z]) => new THREE.Vector3(x, y0, z));
    const high = foot.map(([x, z]) => new THREE.Vector3(mx + (x - mx) * shrink, y1 + (x - mx) * slant[0] + (z - mz) * slant[1], mz + (z - mz) * shrink));
    let u = this.at[0];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      // Whole windows only, so none is cut by a corner
      const w = n > 6 ? low[i].distanceTo(low[j]) / 1.7 : Math.max(1, Math.round(low[i].distanceTo(low[j]) / 1.7));
      this.quad(low[i], low[j], high[j], high[i], [u, this.at[1] + y0 / 2.6, u + w, this.at[1] + y1 / 2.6], color);
      u += w;
    }
    if (!cap) return;
    const was = this.style;
    this.style = BARE;
    const mid = new THREE.Vector3(mx, y1, mz);
    for (let i = 0; i < n; i += 2) this.quad(mid, high[i], high[(i + 1) % n], high[(i + 2) % n], [0, 0, 0, 0], color);
    this.style = was;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('light', new THREE.Float32BufferAttribute(this.light, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const rect = (x: number, z: number, w: number, d: number): Spot[] => [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]];
const round = (x: number, z: number, r: number, n = 10): Spot[] => Array.from({ length: n }, (_, i) => [x + Math.sin((i / n) * Math.PI * 2) * r, z + Math.cos((i / n) * Math.PI * 2) * r]);

/** Distance turns everything into the colour of the sky behind it, sooner near the ground. */
const FADE = `
  float thick(vec3 at){
    float far = distance(at, cameraPosition);
    float k = 1. - exp(-pow(far / 230., 1.7));
    return clamp(k + (1. - k) * .55 * exp(-max(at.y, 0.) / 20.) * smoothstep(90., 210., far), 0., 1.);
  }
  vec3 behind(vec3 at){ vec3 e = normalize(at - cameraPosition); return air(normalize(vec3(e.x, clamp(e.y, -.7, .12), e.z))); }`;

const WORLD = `
  attribute vec4 light; varying vec3 at, n; varying vec2 w; varying vec4 lamp;
  void main(){
    vec4 p = modelMatrix * vec4(position, 1.);
    at = p.xyz; n = mat3(modelMatrix) * normal; w = uv; lamp = light;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;

function facades(look: Look, paint?: number) {
  const works = isWorks(look);
  return new THREE.ShaderMaterial({
    uniforms: { ...airOf(look), body: { value: new THREE.Color(paint ?? look.town?.color ?? (works ? 0x46223c : 0x2a3350)) } },
    vertexShader: WORLD,
    fragmentShader: `
      varying vec3 at, n; varying vec2 w; varying vec4 lamp; uniform vec3 body;
      ${AIR}
      ${FADE}
      float luck(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.85); }
      /** A box from a to b in each cell, softened to a pixel. */
      float slot(float x, float a, float b, float px){ return clamp((x - a) / px + .5, 0., 1.) * clamp((b - x) / px + .5, 0., 1.); }
      void main(){
        float k = thick(at);
        vec3 back = behind(at);
        if (lamp.a > 8.) { gl_FragColor = vec4(mix(lamp.rgb, back, k * .55), 1.); return; }
        // Three clear tones: the side towards the glow, the side towards the moon, the rest
        float toGlow = dot(n, glow), toMoon = dot(n, normalize(vec3(-.7, .3, -.62)));
        vec3 c = body * (.55 + .5 * smoothstep(.1, .3, toMoon) + .6 * smoothstep(.6, .8, n.y));
        c += warm * .07 * smoothstep(.25, .5, toGlow);
        float style = floor(lamp.a), own = fract(lamp.a);
        if (style < 2.5) {
          vec2 px = fwidth(w), cell = floor(w), f = fract(w);
          float row = luck(vec2(cell.y, own * 91.)), on, shape;
          if (style < .5) {
            on = step(.72 - .3 * row * row, luck(cell));
            shape = slot(f.x, .2, .8, px.x) * slot(f.y, .22, .8, px.y);
          } else if (style < 1.5) {
            on = step(.55, luck(vec2(floor(w.x / 5. + row * 7.), cell.y)));
            shape = slot(f.y, .3, .72, px.y);
          } else {
            on = step(.5, luck(vec2(cell.x, own * 37.))) * step(.25, luck(vec2(cell.x, floor(w.y / 7.))));
            shape = slot(f.x, .34, .66, px.x);
          }
          // Windows smaller than a pixel melt into an even shine instead of flickering
          float tiny = smoothstep(.45, 1.1, max(px.x, px.y));
          float lit = mix(on * shape, .13, tiny);
          float mood = luck(cell + own * 13.);
          vec3 tint = own < .7 ? vec3(1., .6, .26) : own < .92 ? vec3(.55, .74, .82) : vec3(.95, .42, .4);
          tint = mix(tint, vec3(1., .86, .66), step(.8, mood) * .7);
          c = mix(c, tint * (.55 + .75 * mood), lit * ${works ? '.5' : '.6'});
        }
        gl_FragColor = vec4(mix(c, back, k), 1.);
      }`,
  });
}

/** Streets between the blocks, with the light that hangs in them. */
function ground(look: Look, cell: number) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(460, 64).rotateX(-Math.PI / 2),
    // No depth, so its edge gets no ink line and it ends in the sky unseen
    new THREE.ShaderMaterial({
      depthWrite: false,
      uniforms: { ...airOf(look), body: { value: lift(look.floor, 0.02, 0.2) } },
      vertexShader: `varying vec3 at; void main(){ vec4 p = modelMatrix * vec4(position, 1.); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `
        varying vec3 at; uniform vec3 body;
        ${AIR}
        ${FADE}
        void main(){
          vec2 q = at.xz / ${cell.toFixed(1)} + .5, e = abs(fract(q) - .5) - .5, px = fwidth(q);
          vec2 road = smoothstep(.13, .05, -e), line = smoothstep(px * 1.5 + .012, vec2(0.), -e);
          vec3 c = body + warm * .16 * max(road.x, road.y) + mix(warm, vec3(1., .75, .5), .5) * .8 * max(line.x, line.y) * smoothstep(.25, .06, max(px.x, px.y));
          vec3 eye = normalize(at - cameraPosition);
          float k = max(thick(at), smoothstep(230., 440., length(at.xz)));
          gl_FragColor = vec4(mix(c, air(eye), k), 1.);
        }`,
    }),
  );
  m.position.y = -0.6;
  m.renderOrder = -1;
  return m;
}

const NAMES = ['OOMI', 'ZUBBA', 'HALVEK', 'DROSSEL', 'TOVIK', 'PELLO', 'OSTREN'];
const INKS = ['#ff6a4a', '#3ff0d8', '#ffb02e', '#8f7bff', '#ffd23c', '#ff7ad1', '#8dff9a'];

/** Names in lights. The left half of the sheet holds them lying, the right half standing. */
function nameSheet() {
  const t = painted(1024, 1024, (g) => {
    g.fillStyle = '#0b0818';
    g.fillRect(0, 0, 1024, 1024);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    NAMES.forEach((name, i) => {
      g.fillStyle = g.strokeStyle = INKS[i];
      g.lineWidth = 9;
      g.strokeRect(12, i * 128 + 12, 488, 104);
      g.font = `italic 900 84px "Arial Black", Impact, sans-serif`;
      g.fillText(name, 256, i * 128 + 68, 440);
      g.strokeRect(512 + i * 73 + 7, 10, 59, 1004);
      g.font = `900 60px "Arial Black", Impact, sans-serif`;
      [...name].forEach((c, k) => g.fillText(c, 512 + i * 73 + 36, 512 + (k - (name.length - 1) / 2) * 134, 46));
    });
  });
  return t;
}
const lying = (i: number): [number, number, number, number] => [0, 1 - (i + 1) / 8, 0.5, 1 - i / 8];
const standing = (i: number): [number, number, number, number] => [0.5 + (i * 73) / 1024, 0, 0.5 + ((i + 1) * 73) / 1024, 1];

/** Lights and smoke that move by themselves. Everything here is far away and slow. */
interface Alive {
  time: THREE.IUniform<number>;
  ship?: THREE.Object3D;
  art?: THREE.Texture;
}

/** What stands outside the walls, out to where the haze takes over. */
function outskirts(half: number, look: Look, alive: Alive) {
  const works = isWorks(look);
  const rnd = seeded(works ? 41 : 17);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const s = new Stack();
  const names = new Stack();
  const tips: number[] = [];
  const smoke: [number, number, number, number][] = [];
  const neon = (works ? ['#ff5a26', '#ff8a2e', '#ff3d52', '#38e0c0'] : ['#2fb8ff', '#b04bff', '#ff4fa0', '#ff9a3c', '#37e6d0']).map((c) => new THREE.Color(c).multiplyScalar(1.25));
  const CELL = 28;
  let hung = 0;

  // Most blocks go without: their bands are plain ledges then
  const share = look.town?.lit ?? 0.25;
  const plain = new THREE.Color(0, 0, 0);
  const lamp = () => (rnd() < share ? neon[Math.floor(rnd() * neon.length)] : plain);
  /** A glowing band round a footprint. */
  const band = (foot: Spot[], y: number, h: number, color: THREE.Color) => {
    const was = s.style;
    s.style = BARE;
    s.prism(foot, y, y + h, { color: color === plain ? undefined : color, cap: false });
    s.style = was;
  };
  const mast = (x: number, z: number, y: number, h: number) => {
    s.style = BARE;
    s.prism(rect(x, z, 0.9, 0.9), y, y + h, { shrink: 0.4 });
    tips.push(x, y + h + 0.6, z);
  };
  /** A name on the side of a block that looks at the arena. */
  const sign = (x: number, z: number, w: number, d: number, top: number, up: boolean) => {
    const i = hung++ % NAMES.length;
    const side = Math.abs(x) > Math.abs(z);
    const face = side ? d : w;
    const [sw, sh] = up ? [Math.min(face * 0.34, 5), Math.min(face * 0.34, 5) * 6] : [face * 0.94, face * 0.235];
    const n = side ? new THREE.Vector3(-Math.sign(x), 0, 0) : new THREE.Vector3(0, 0, -Math.sign(z));
    const u = new THREE.Vector3(0, 1, 0).cross(n);
    const o = new THREE.Vector3(x, top - (up ? 2 + sh / 2 : -sh / 2 - 0.8), z).addScaledVector(n, (side ? w : d) / 2 + (up ? 0.5 : 0.1));
    if (up) o.addScaledVector(u, (face / 2 - sw / 2 - 0.6) * (rnd() > 0.5 ? 1 : -1));
    const p = (a: number, b: number) => o.clone().addScaledVector(u, a * sw * 0.5).add(new THREE.Vector3(0, b * sh * 0.5, 0));
    names.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), up ? standing(i) : lying(i));
  };

  const city: ((x: number, z: number, w: number, d: number, h: number) => void)[] = [
    // Steps up to a mast, lit along the edges
    (x, z, w, d, h) => {
      const c = lamp();
      s.prism(rect(x, z, w, d), -20, h * 0.55);
      s.prism(rect(x, z, w * 0.76, d * 0.76), h * 0.55, h * 0.82);
      s.prism(rect(x, z, w * 0.5, d * 0.5), h * 0.82, h);
      band(rect(x, z, w * 1.02, d * 1.02), h * 0.55 - 0.9, 0.9, c);
      band(rect(x, z, w * 0.53, d * 0.53), h - 0.9, 0.9, c);
      mast(x, z, h, h * 0.2);
    },
    // A slab cut off at an angle
    (x, z, w, d, h) => {
      const a = rnd() > 0.5 ? 0.55 : -0.55;
      const foot = rect(x, z, w, d * 0.7);
      s.prism(foot, -20, h, { slant: [a, 0] });
      const c = lamp();
      const e = Math.sign(a) * (w / 2);
      for (const o of [-1, 1]) band(rect(x + e, z + o * d * 0.35, 0.8, 0.8), h * 0.35, h * 0.65 + Math.abs(a) * w * 0.5, c);
      band(rect(x + e, z, 0.8, d * 0.7), h + Math.abs(a) * w * 0.5 - 0.3, 0.8, c);
    },
    // Two towers holding hands
    (x, z, w, d, h) => {
      const o = w * 0.32;
      s.prism(rect(x - o, z, w * 0.36, d * 0.7), -20, h, { slant: [0.7, 0] });
      s.prism(rect(x + o, z, w * 0.36, d * 0.7), -20, h * 0.86, { slant: [-0.7, 0] });
      const c = lamp();
      s.style = BARE;
      for (const y of [0.45, 0.68]) {
        s.prism(rect(x, z, w * 0.4, d * 0.34), h * y, h * y + 3);
        band(rect(x, z, w * 0.4, d * 0.36), h * y - 0.7, 0.7, c);
      }
    },
    // Round, with a lit crown
    (x, z, w, _d, h) => {
      const c = lamp();
      const r = w * 0.42;
      s.prism(round(x, z, r), -20, h * 0.86);
      s.style = BARE;
      s.prism(round(x, z, r * 0.8), h * 0.86, h * 0.9, { cap: false });
      band(round(x, z, r * 1.45), h * 0.9, 1, c);
      s.prism(round(x, z, r * 1.1), h * 0.88, h * 0.9, { shrink: 1.32, cap: false });
      s.prism(round(x, z, r * 1.45), h * 0.9 + 1, h * 0.95 + 1, { shrink: 0.6 });
      mast(x, z, h * 0.95, h * 0.18);
    },
    // A gate: a window to the sky near the top
    (x, z, w, d, h) => {
      s.prism(rect(x, z, w, d * 0.6), -20, h * 0.6);
      s.prism(rect(x - w * 0.37, z, w * 0.26, d * 0.6), h * 0.6, h * 0.86, { cap: false });
      s.prism(rect(x + w * 0.37, z, w * 0.26, d * 0.6), h * 0.6, h * 0.86, { cap: false });
      s.prism(rect(x, z, w, d * 0.6), h * 0.86, h);
      const c = lamp();
      band(rect(x, z, w * 0.5, d * 0.5), h * 0.6, 0.9, c);
      band(rect(x, z, w * 0.5, d * 0.5), h * 0.86 - 0.9, 0.9, c);
    },
    // A needle with a line of light up its edge
    (x, z, w, d, h) => {
      s.prism(rect(x, z, w * 0.8, d * 0.8), -20, h, { shrink: 0.42 });
      const c = lamp();
      s.style = BARE;
      s.prism(rect(x, z, w * 0.34, d * 0.34), h, h * 1.16, { shrink: 0.05 });
      band(rect(x, z, w * 0.37, d * 0.37), h - 0.5, 1.1, c);
      tips.push(x, h * 1.16 + 0.6, z);
    },
    // Boxes piled up askew
    (x, z, w, d, h) => {
      let y = -20;
      for (const [k, to] of [0.4, 0.7, 1].entries()) {
        s.prism(rect(x + between(-1, 1) * w * 0.12, z + between(-1, 1) * d * 0.12, w * (0.92 - k * 0.12), d * (0.92 - k * 0.12)), y, h * to);
        y = h * to;
      }
    },
  ];

  const yard: typeof city = [
    // Chimney with lit rings
    (x, z, w, _d, h) => {
      s.style = BARE;
      const [r, top] = [w * 0.16, h * 1.25];
      s.prism(round(x, z, r * 1.5), -20, top, { shrink: 0.62 });
      for (const y of [0.72, 0.86]) band(round(x, z, r * 1.5 * (1 - 0.38 * y) + 0.15), top * y, 1.1, neon[0]);
      s.prism(round(x, z, r * 1.08), top - 1.5, top + 0.6);
      band(round(x, z, r * 1.1), top - 2, 0.6, neon[1]);
      s.prism(rect(x, z, w * 0.9, w * 0.7), -20, between(8, 14));
      smoke.push([x, top + 0.5, z, r]);
    },
    // Cooling tower
    (x, z, w, _d, h) => {
      s.style = BARE;
      const top = Math.min(h, 52);
      const waist = [1, 0.8, 0.67, 0.62, 0.66];
      for (let i = 0; i < 4; i++) s.prism(round(x, z, w * 0.62 * waist[i], 14), i ? (top * i) / 4 : -20, (top * (i + 1)) / 4, { shrink: waist[i + 1] / waist[i], cap: false });
      band(round(x, z, w * 0.42, 14), top - 0.9, 0.9, neon[2]);
      smoke.push([x, top - 2, z, w * 0.4]);
    },
    // Hall with a saw-tooth roof
    (x, z, w, d, h) => {
      const y = between(14, 20) + h * 0.12;
      s.prism(rect(x, z, w * 1.15, d * 1.1), -20, y);
      s.style = BARE;
      for (let i = 0; i < 4; i++) {
        const o = x + (i - 1.5) * w * 0.287;
        s.prism(rect(o, z, w * 0.287, d * 1.1), y, y + 2.6, { slant: [0.55, 0] });
        band(rect(o + w * 0.144, z, 0.3, d * 1.02), y + 0.8, 3, neon[1]);
      }
    },
    // Tanks side by side
    (x, z, w, _d, h) => {
      s.style = BARE;
      for (const [o, k] of [[-0.3, 0.62], [0.28, 0.5]]) {
        const top = Math.min(h, 46) * k + 8;
        s.prism(round(x + o * w, z, w * 0.27), -20, top);
        s.prism(round(x + o * w, z, w * 0.27), top, top + 2.6, { shrink: 0.3 });
        band(round(x + o * w, z, w * 0.28), top * 0.8, 0.8, neon[3]);
      }
    },
    // Furnace: a frame round a glowing throat
    (x, z, w, d, h) => {
      s.style = BARE;
      const top = Math.min(h, 60);
      for (const a of [-1, 1]) for (const b of [-1, 1]) s.prism(rect(x + a * w * 0.36, z + b * d * 0.36, 1.6, 1.6), -20, top);
      for (const y of [0.35, 0.65, 0.97]) s.prism(rect(x, z, w * 0.84, d * 0.84), top * y, top * y + 1.3);
      s.prism(round(x, z, w * 0.3), -20, top * 0.9, { shrink: 0.6 });
      band(round(x, z, w * 0.25), top * 0.5, top * 0.09, neon[1]);
      s.prism(rect(x + w * 0.1, z, 2, 2), top, top * 1.2);
      smoke.push([x + w * 0.1, top * 1.2, z, 1.6]);
    },
    // Crane
    (x, z, w, _d, h) => {
      s.style = BARE;
      const top = Math.min(h, 62);
      const way = rnd() > 0.5 ? 1 : -1;
      s.prism(rect(x, z, 2, 2), -20, top + 7, { shrink: 0.6 });
      s.prism(rect(x + way * w * 0.62, z, w * 1.8, 1.5), top, top + 1.5);
      s.prism(rect(x - way * w * 0.36, z, 4, 3), top - 3, top);
      s.prism(rect(x + way * w * 1.2, z, 0.4, 0.4), top - 14, top);
      s.prism(rect(x + way * w * 1.2, z, 3, 2), top - 16, top - 14);
      tips.push(x, top + 7.8, z, x + way * w * 1.5, top + 2, z);
      s.prism(rect(x, z, w * 0.9, w * 0.8), -20, between(7, 12));
    },
    // Plain brick block
    (x, z, w, d, h) => {
      s.style = ROWS + 0.01 + rnd() * 0.5;
      const top = h * 0.62;
      s.prism(rect(x, z, w * 0.9, d * 0.8), -20, top);
      s.style = BARE;
      s.prism(rect(x + w * 0.2, z, 3, 3), top, top + 4);
    },
  ];

  const kinds = works ? yard : city;
  const reach = Math.ceil(300 / CELL);
  const warm = Math.atan2(GLOW.z, GLOW.x);
  const moon = Math.atan2(MOON.z, MOON.x);
  const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  let turn = 0;
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const edge = Math.max(Math.abs(i), Math.abs(j)) * CELL;
      const far = Math.hypot(i, j) * CELL;
      if (edge - CELL / 2 < half + 4 || far > 300) continue;
      const x = i * CELL + between(-1.5, 1.5);
      const z = j * CELL + between(-1.5, 1.5);
      const [w, d] = [between(13, 19), between(13, 19)];
      const angle = Math.atan2(z, x);
      s.at = [Math.floor(rnd() * 400), Math.floor(rnd() * 400)];
      s.style = Math.floor(rnd() * 3) + 0.01 + rnd() * 0.98;
      const out = (edge - half) / 200;
      // Clusters of height with gaps between them; low towards the moon and the glow, so both stay in view
      const rise = 0.5 + 0.5 * Math.sin(angle * 5 + 1.3) * Math.sin(angle * 2 + 0.4);
      const open = Math.min(1, 0.35 + apart(angle, moon) * 1.6) * Math.min(1, 0.45 + apart(angle, warm) * 1.1);
      if (rnd() < (works ? 0.3 : 0.24) + rise * 0.16) {
        let h = (26 + Math.pow(rnd(), 1.5) * 46 + rise * 34) * (0.8 + out * 0.45) * open * (works ? 0.72 : 1) + 8;
        // The airship passes over the nearest ones
        if (!works && edge < half + 75) h = Math.min(h, 72);
        kinds[turn++ % kinds.length](x, z, w, d, h);
        if (!works && out < 0.55 && h > 34 && rnd() < 0.55) sign(x, z, w, d, h * 0.54, rnd() > 0.4);
      } else {
        // The rest of the town, mostly below the wall
        const h = between(5, 17);
        if (works && rnd() > 0.5) s.style = BARE;
        s.prism(rect(x, z, w, d), -20, h);
        if (rnd() > 0.6) s.prism(rect(x + w * 0.2, z - d * 0.2, w * 0.3, d * 0.3), h, h + 3);
        if (out < 0.35 && h > 13 && rnd() > 0.5) sign(x, z, w, d, h, false);
      }
    }
  }

  const beacons = new THREE.BufferGeometry();
  beacons.setAttribute('position', new THREE.Float32BufferAttribute(tips, 3));
  const nameArt = new THREE.ShaderMaterial({
    uniforms: { ...airOf(look), art: { value: (alive.art = nameSheet()) } },
    vertexShader: WORLD,
    fragmentShader: `
      varying vec3 at; varying vec2 w; uniform sampler2D art;
      ${AIR}
      ${FADE}
      void main(){ gl_FragColor = vec4(mix(texture2D(art, w).rgb * 1.5, behind(at), thick(at) * .5), 1.); }`,
  });
  const list: THREE.Object3D[] = [
    new THREE.Mesh(s.geometry(), facades(look)),
    new THREE.Mesh(names.geometry(), nameArt),
    ground(look, CELL),
    glints(beacons, look, alive),
    traffic(half, CELL, look, alive),
  ];
  if (smoke.length) list.push(plumes(smoke, look, alive));
  if (!works) list.push((alive.ship = airship(look, nameArt)));
  return list;
}

/** Round lights a few pixels wide, whatever the size of the picture. */
function lights(g: THREE.BufferGeometry, look: Look, alive: Alive, place: string, more = '') {
  const tall = { value: 1080 };
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...airOf(look), time: alive.time, tall },
      vertexShader: `${more} uniform float time, tall; varying vec3 shine;
        ${AIR}
        ${FADE}
        void main(){
          vec3 at, tint; float size;
          ${place}
          float k = thick(at);
          shine = tint * (1. - k * .6);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
          gl_PointSize = max(2., size * tall / 1080.);
        }`,
      fragmentShader: `varying vec3 shine; void main(){ gl_FragColor = vec4(shine * smoothstep(.5, .2, length(gl_PointCoord - .5)), 1.); }`,
    }),
  );
  m.frustumCulled = false;
  const size = new THREE.Vector2();
  m.onBeforeRender = (r) => void (tall.value = r.getDrawingBufferSize(size).y);
  return m;
}

/** Red lamps on the highest tips, breathing slowly and never together. */
const glints = (g: THREE.BufferGeometry, look: Look, alive: Alive) =>
  lights(g, look, alive, `at = position; size = 5.; tint = vec3(3., .55, .4) * (.35 + .65 * smoothstep(-.3, .7, sin(time * 1.3 + position.x * 1.7 + position.z)));`);

/** Craft drifting along the streets above the roofs: pale lights one way, red ones the other. */
function traffic(half: number, cell: number, look: Look, alive: Alive) {
  const rnd = seeded(23);
  const n = isWorks(look) ? 60 : 130;
  const pos: number[] = [];
  const lane: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = Math.ceil((half + 6) / cell - 0.5) + 0.5 + Math.floor(rnd() * 3);
    const way = rnd() > 0.5 ? 1 : -1;
    // Each lane keeps its height, so craft follow each other
    const line = k * cell * (rnd() > 0.5 ? 1 : -1);
    pos.push(line + way * 2.5, 20 + ((k * 7) % 4) * 9 + way * 2 + rnd() * 1.5, rnd());
    lane.push(rnd() > 0.5 ? 1 : 0, way, 0.8 + rnd() * 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 3));
  return lights(
    g,
    look,
    alive,
    `float along = (fract(position.z + time * lane.y * lane.z * .016) - .5) * 560.;
     at = lane.x > .5 ? vec3(position.x, position.y, along) : vec3(along, position.y, position.x);
     // Pale when it comes this way, red when it leaves
     float coming = -sign(along * lane.y);
     tint = coming > 0. ? vec3(1.5, 1.35, 1.1) : vec3(1.7, .25, .22);
     tint *= smoothstep(280., 220., abs(along));
     size = 4.;`,
    'attribute vec3 lane;',
  );
}

/** Smoke leaning in the wind, one sheet for each chimney. */
function plumes(from: [number, number, number, number][], look: Look, alive: Alive) {
  const pos: number[] = [];
  const uv: number[] = [];
  const root: number[] = [];
  const idx: number[] = [];
  from.forEach(([x, y, z, r], i) => {
    const k = pos.length / 3;
    const long = 42 + r * 6;
    // Across the view from the arena, blown to the same side everywhere
    const [cx, cz] = [-z / Math.hypot(x, z), x / Math.hypot(x, z)];
    const lean = cx * 0.8 + cz * 0.6 > 0 ? 1 : -1;
    for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const wide = r * 1.5 + b * (9 + r * 2);
      const off = a * wide + b * lean * long * 0.55;
      pos.push(x + cx * off, y + b * long, z + cz * off);
      uv.push(a, b);
      root.push(i * 0.37, (a * wide) / 90, (b * long) / 90);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('root', new THREE.Float32BufferAttribute(root, 3));
  g.setIndex(idx);
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...airOf(look), time: alive.time, noise: { value: noiseTexture() } },
      vertexShader: `attribute vec3 root; varying vec3 at, own; varying vec2 w; void main(){ at = position; w = uv; own = root; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec3 at, own; varying vec2 w; uniform float time; uniform sampler2D noise;
        ${AIR}
        ${FADE}
        void main(){
          vec2 p = own.yz + vec2(own.x, -time * .012);
          float puff = textureLod(noise, p * .8, 4.).r * .75 + textureLod(noise, p * 1.7, 4.).g * .25;
          float body = 1. - w.x * w.x - w.y * .25 + (puff - .5) * 1.7;
          float a = smoothstep(.36, .44, body) * smoothstep(1., .45, w.y);
          if (a < .01) discard;
          vec3 back = air(normalize(at - cameraPosition));
          vec3 c = mix(back * .7, back * 1.05 + warm * .03, smoothstep(.5, .62, body - w.x * .5 + (puff - .5) * .6));
          c += warm * .4 * exp(-w.y * 10.);
          gl_FragColor = vec4(c, a * .9);
        }`,
    }),
  );
}

/** An airship that carries a name round the city, once in a quarter of an hour. */
function airship(look: Look, nameArt: THREE.Material) {
  const s = new Stack();
  const hull = [0, 0.55, 0.82, 0.97, 1, 0.94, 0.78, 0.5, 0.12];
  for (let i = 0; i < 8; i++) {
    const r = Math.max(0.05, hull[i]) * 4.6;
    s.prism(round(0, 0, r, 12), i * 4 - 16, i * 4 - 12, { shrink: hull[i + 1] / Math.max(0.05, hull[i]), cap: false });
  }
  const g = s.geometry().rotateZ(-Math.PI / 2);
  const more = new Stack();
  more.prism(rect(1, 0, 8, 1.8), -6, -4.2);
  for (const z of [-1, 1]) more.prism(rect(-13, z * 3.6, 4.5, 0.4), -1.4, 1.4);
  more.prism(rect(-13, 0, 5, 0.4), -6, 6);
  const lampColor = new THREE.Color(0xff9a3c).multiplyScalar(1.3);
  more.prism(rect(1, 0, 8.2, 2), -5.3, -4.9, { color: lampColor, cap: false });
  const names = new Stack();
  for (const z of [-1, 1]) {
    const p = (a: number, b: number) => new THREE.Vector3(a * 8 * z, b * 2 + 0.2, z * 4.75);
    names.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), lying(3));
  }
  const ship = new THREE.Group();
  const skin = facades(look, 0x8d84d8);
  ship.add(new THREE.Mesh(g, skin), new THREE.Mesh(more.geometry(), skin), new THREE.Mesh(names.geometry(), nameArt));
  return ship;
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
  /** Moves the lights, the smoke and the airship. */
  update: (time: number) => void;
  dispose: () => void;
}

export function buildSky(renderer: THREE.WebGLRenderer, look: Look, half: number): Sky {
  const group = new THREE.Group();
  const alive: Alive = { time: { value: 0 } };
  group.add(stars(), planet(look), ...outskirts(half, look, alive));

  // The sky itself is painted once onto a cube, so it is cheap to draw
  const paint = new THREE.Scene();
  paint.add(dome(look));
  const cube = new THREE.WebGLCubeRenderTarget(handheld ? 512 : 768, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(1, 1000, cube).update(renderer, paint);
  free(paint);

  const env = reflections(renderer, look);
  return {
    group,
    background: cube.texture,
    environment: env.texture,
    fog: skyColors(look).fog,
    update(time) {
      alive.time.value = time;
      const a = 2.2 + time * 0.007;
      const r = half + 50;
      alive.ship?.position.set(Math.cos(a) * r, 97 + Math.sin(time * 0.2) * 0.8, Math.sin(a) * r);
      alive.ship?.rotation.set(0, -a - Math.PI / 2, 0);
    },
    dispose() {
      free(group);
      alive.art?.dispose();
      cube.dispose();
      env.dispose();
    },
  };
}

export { SUN };
