/** What lies round an arena in the mountains: sky, sun, slopes with firs, a sea of cloud and the dark city far below. */
import * as THREE from 'three';
import { noiseTexture, seeded } from '../textures.ts';

/** The world beyond the edge of an arena. The sun and the light come from the map's look. */
export interface Outside {
  sky: { top: number; mid: number; low: number; warm: number; cloud: number; shade: number; cover: number };
  /** what far things fade into, and from where to where */
  fog: [color: number, near: number, far: number];
  /** height of the land outside. Leave it out for none */
  height?: (x: number, z: number) => number;
  rock?: number;
  /** height above which snow lies */
  snow?: number;
  firs?: { many: number; from: number; to: number; low: number; high: number };
  /** compass direction of the city, and how dark and lit it is */
  city?: { yaw: number; far: number; foot: number; body: number; haze: number; lit: number; wide?: number; mist?: number };
  /** a layer of cloud below, for places high up */
  clouds?: { y: number; color: number; shade: number };
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const AIR = `
  uniform vec3 top, mid, low, warm, sunAt;
  vec3 air(vec3 n){
    float up = max(n.y, 0.), s = max(dot(n, sunAt), 0.);
    vec3 c = mix(low, mid, smoothstep(0., .22, up)); c = mix(c, top, smoothstep(.12, .8, up));
    return c + warm * (pow(s, 6.) * .45 * exp(-up * 1.6) + pow(s, 60.) * .5 + smoothstep(.9994, .9997, s) * 4.);
  }`;

export interface Around { group: THREE.Group; background: THREE.Texture; environment: THREE.Texture; dispose: () => void }

export function surroundings(renderer: THREE.WebGLRenderer, l: Outside, sun: [number, number, number], down: number, half: number, sharp: number): Around {
  const c = (h: number) => ({ value: new THREE.Color(h) });
  const uniforms = { top: c(l.sky.top), mid: c(l.sky.mid), low: c(l.sky.low), warm: c(l.sky.warm), cloud: c(l.sky.cloud), shade: c(l.sky.shade), sunAt: { value: V(...sun).normalize() }, noise: { value: noiseTexture() } };
  // The sky is painted once onto a cube, so it is cheap to draw
  const room = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(640, 32, 20), new THREE.ShaderMaterial({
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
  room.add(dome);
  const cube = new THREE.WebGLCubeRenderTarget(sharp, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(1, 1000, cube).update(renderer, room);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(600, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(down).multiplyScalar(0.5) }));
  floor.position.y = -20;
  room.add(floor);
  const maker = new THREE.PMREMGenerator(renderer);
  const env = maker.fromScene(room, 0.03, 0.1, 1000);
  maker.dispose();
  const group = new THREE.Group();
  if (l.height) group.add(slopes(l, l.height, half));
  if (l.city) group.add(city(l.city, uniforms));
  if (l.clouds) group.add(cloudSea(l.clouds, half, uniforms.sunAt.value));
  const drop = (root: THREE.Object3D) => root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); (m.material as THREE.Material).dispose(); (m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).dispose(); });
  drop(room);
  return { group, background: cube.texture, environment: env.texture, dispose() { drop(group); cube.dispose(); env.dispose(); } };
}

/** Towers standing shoulder to shoulder, dark against the haze, with few small lights: what the town was built to be the opposite of. */
function city(l: NonNullable<Outside['city']>, air: Record<string, THREE.IUniform>) {
  const { yaw, far, foot, body, haze, lit, wide = 0.95, mist = l.foot } = l;
  const rnd = seeded(12);
  const spots: [number, number, number, number, number][] = [];
  for (let i = 0; i < 430; i++) {
    const a = (rnd() + rnd() - 1) * wide, r = far + rnd() * 210, mid = Math.max(Math.exp(-((a / (wide * 0.16)) ** 2)), 0.75 * Math.exp(-(((a + wide * 0.42) / (wide * 0.12)) ** 2)), 0.6 * Math.exp(-(((a - wide * 0.5) / (wide * 0.1)) ** 2)));
    const s = 6 + rnd() ** 2 * 16;
    spots.push([Math.sin(yaw + a) * -r, Math.cos(yaw + a) * -r, s, 26 + rnd() * 28 + mid * (18 + rnd() ** 2 * 92), s * (0.7 + rnd() * 0.6)]);
  }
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
        // Windows too far away to be told apart become an even shimmer
        float fine = smoothstep(.5, .2, max(fwidth(cell.x), fwidth(cell.y)));
        float on = step(1. - .3 * lit, l1) * step(.2, f.x) * step(f.x, .8) * step(.25, f.y) * step(f.y, .75);
        on = mix(.09 * lit, on, fine) * step(n.y, .5);
        c = mix(c, tint * (.5 + .6 * lit), on * lit);
        c = mix(c, tint * 1.2, lit * step(.95, own) * step(abs(w.x - 1.), .4) * step(14., w.y) * step(n.y, .5));
        float deep = haze + (.8 - haze) * smoothstep(far * .95, far + 240., length(p.xz)); float k = deep + (1. - deep) * exp(-max(0., p.y - foot) / 24.);
        gl_FragColor = vec4(mix(c, back, clamp(k, 0., 1.)), 1.);
      }`,
  });
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, spots.length);
  spots.forEach(([x, z, s, h, d], i) => m.setMatrixAt(i, new THREE.Matrix4().compose(V(x, foot, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.25), V(s, h, d))));
  m.frustumCulled = false;
  return m;
}

/** The mountains outside, in rings that grow wider with the distance, and the firs on them. */
function slopes(l: Outside, height: (x: number, z: number) => number, half: number) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const around = 128, rings = 34, reach = 600;
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sq = half / Math.max(Math.abs(c), Math.abs(s)), t = j / rings;
    // From the square of the arena to a circle far away
    const near = sq + 90 * t, r = near + (reach - 90 - half) * t ** 2.4, x = c * r, z = s * r;
    pos.push(x, height(x, z), z);
    col.push(0, 0, 0);
    if (i < around && j < rings) { const k = j * (around + 1) + i; idx.push(k, k + 1, k + around + 2, k, k + around + 2, k + around + 1); }
  }
  const rnd = seeded(31), { many = 0, from = 0, to = 0, low = 0, high = 0 } = l.firs ?? {};
  const shades = [0x2f5134, 0x3b6040, 0x2a4a35].map((h) => new THREE.Color(h));
  for (let n = 0, made = 0; n < many * 6 && made < many; n++) {
    const a = rnd() * 6.283, r = from + (to - from) * rnd() ** 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r, y = height(x, z);
    if (y > high || y < low || Math.max(Math.abs(x), Math.abs(z)) < half + 6) continue;
    made++;
    const tall = 6 + rnd() * 6, c = shades[Math.floor(rnd() * 3)];
    for (const [y0, w, h] of [[0.05, 0.26, 0.6], [0.42, 0.18, 0.58]]) {
      const k = pos.length / 3;
      pos.push(x, y + (y0 + h) * tall, z);
      col.push(c.r * 1.3, c.g * 1.3, c.b * 1.3);
      for (let q = 0; q < 5; q++) { const b = (q / 5) * 6.283 + a; pos.push(x + Math.cos(b) * w * tall, y + y0 * tall, z + Math.sin(b) * w * tall); col.push(c.r * 0.7, c.g * 0.7, c.b * 0.7); idx.push(k, k + 1 + ((q + 1) % 5), k + 1 + q); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('own', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const rock = new THREE.Color(l.rock ?? 0x9a938a), snow = (l.snow ?? 95).toFixed(1);
  mat.onBeforeCompile = (s) => {
    s.uniforms.cloud = { value: noiseTexture() };
    s.uniforms.rock = { value: rock };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 own; varying vec3 vOwn, vSpot, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = own; vSpot = position; vUp = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn, vSpot, vUp; uniform sampler2D cloud; uniform vec3 rock;').replace('#include <color_fragment>', `
      if (vOwn.g > 0.) diffuseColor.rgb = vOwn; else {
        vec3 W = vSpot; float up = abs(normalize(vUp).y), n1 = texture2D(cloud, W.xz * .0035).r, n2 = texture2D(cloud, W.xz * .019).g, n3 = texture2D(cloud, W.xz * .11).b;
        float steep = smoothstep(.86, .68, up + (n2 - .5) * .22);
        vec3 grass = mix(vec3(.16, .27, .07), vec3(.36, .43, .13), n2) * (.8 + .4 * n3), wood = vec3(.05, .13, .07) * (.7 + .7 * n3);
        vec3 c = mix(rock * (.7 + .5 * n2) * (.85 + .3 * texture2D(cloud, vec2(W.x + W.z, W.y * 3.) * .02).r), mix(grass, wood, smoothstep(.47, .53, n1 + (n3 - .5) * .1)), (1. - steep) * smoothstep(${snow} - 20., ${snow} - 45., W.y));
        diffuseColor.rgb = mix(c, vec3(.93, .95, 1.), smoothstep(${snow} - 6., ${snow} + 6., W.y + (n2 - .5) * 34.) * smoothstep(.5, .72, up + (n3 - .5) * .2));
      }`);
  };
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  return m;
}

function cloudSea({ y, color, shade }: NonNullable<Outside['clouds']>, half: number, sunAt: THREE.Vector3) {
  const m = new THREE.Mesh(new THREE.RingGeometry(half * 1.02, 1300, 48, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { noise: { value: noiseTexture() }, a: { value: new THREE.Color(color) }, b: { value: new THREE.Color(shade) }, sunAt: { value: sunAt } },
    vertexShader: 'varying vec3 p; void main(){ vec4 q = modelMatrix * vec4(position, 1.); p = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `varying vec3 p; uniform sampler2D noise; uniform vec3 a, b, sunAt;
      float puff(vec2 q){ return textureLod(noise, q, 1.).r * .55 + textureLod(noise, q * 2.7 + .3, 1.).g * .28 + textureLod(noise, q * 6.1 + .6, 0.).b * .17; }
      void main(){ vec2 q = p.xz * .0016; float t = puff(q), s = puff(q + normalize(sunAt.xz) * .008), r = max(abs(p.x), abs(p.z)), far = smoothstep(170., 460., length(p.xz));
        vec3 c = mix(b, a, clamp(smoothstep(-.03, .04, t - s) * .85 + far * .45, 0., 1.));
        gl_FragColor = vec4(c, max(smoothstep(.34, .5, t), smoothstep(110., 230., length(p.xz))) * smoothstep(${(half + 4).toFixed(1)}, ${(half + 30).toFixed(1)}, r)); }`,
  }));
  m.position.y = y;
  m.renderOrder = 1;
  m.frustumCulled = false;
  return m;
}
