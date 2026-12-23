/** Shows a rough arena scene in the game's own renderer, in place of the loaded arena. */
import * as THREE from 'three';
import { drones } from '/src/fighters.ts';
import { LOOK } from '/src/post.ts';
import { applyQuality, camera, fill, renderer, scene, sun } from '/src/scene.ts';
import { noiseTexture } from '/src/textures.ts';
import { Build, material, type Mood } from './kit.ts';
import { sky, type Light } from './land.ts';

export interface View { at: [number, number, number]; look?: [number, number, number]; yaw?: number; pitch?: number; fov?: number; cast?: [suit: string, at: [number, number, number], yaw: number, more?: object][] }
/** Colours: red grass, green soil, blue slabs; black is gravel. Drawn in metres, x to the right and z down. */
export interface Concept {
  light: Light;
  mood?: Mood;
  look?: Record<string, number>;
  half: number;
  ground: { size: number; gravel: number; slab: number; grass: [number, number]; draw: (g: CanvasRenderingContext2D) => void };
  build: (b: Build) => THREE.Object3D[] | void;
  views: Record<string, View>;
}

export const PAINTED = { lookOn: 1, uInk: 1, uFold: 0.9, uPaint: 0.8, uAo: 0.95, uSat: 1.1, uBand: 0.25, uWear: 1, uHalo: 0.7, uWarm: 1, uContrast: 0.3, uGlow: 0.12, uHatch: 0.55, uThick: 1.5 };

function floor(c: Concept) {
  const { size, gravel, slab, grass, draw } = c.ground, px = 4096;
  const can = document.createElement('canvas');
  can.width = can.height = px;
  const g = can.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, px, px);
  g.translate(px / 2, px / 2);
  g.scale(px / size, px / size);
  g.lineCap = g.lineJoin = 'round';
  draw(g);
  const mask = new THREE.CanvasTexture(can);
  mask.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  geo.setAttribute('m', geo.getAttribute('uv').clone());
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(1), 3));
  const mat = material('plaster');
  const was = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    was.call(mat, s, r);
    const col = (h: number) => { const k = new THREE.Color(h); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; };
    s.uniforms.mask = { value: mask };
    s.uniforms.cloud = { value: noiseTexture() };
    s.fragmentShader = s.fragmentShader.replace('uniform sampler2D cloud;', 'uniform sampler2D cloud, mask;').replace(/\/\*own\*\/[^]*?\/\*end\*\//, `{
      vec3 W = vW; float fine = tex(W.xz * .23).b, mid = tex(W.xz * .05).g, big = tex(W.xz * .011).r;
      vec2 wob = (tex(W.xz * .17).rg - .5) * .5;
      vec3 k = texture2D(mask, vec2(W.x, -W.z) / ${size.toFixed(1)} + .5 + wob / ${size.toFixed(1)}).rgb, hard = texture2D(mask, vec2(W.x, -W.z) / ${size.toFixed(1)} + .5).rgb;
      vec3 c = ${col(gravel)} * (.82 + .2 * mid + .22 * fine);
      // Slabs, laid by hand: rows of unequal stones
      vec2 g = vec2(W.x / 1.5, W.z / 1.05); g.x += hash(vec2(floor(g.y), 5.)) * 3.; g.y += 0.;
      vec3 stone = ${col(slab)} * (.86 + .22 * hash(floor(g))) * (.9 + .2 * mid);
      vM = W.xz;
      float j = max(ln(g.x, .016), ln(g.y, .022));
      stone = mix(stone, mix(vec3(.3, .24, .17), vec3(.2, .3, .08), smoothstep(.45, .6, mid)), j * .75);
      c = mix(c, stone, smoothstep(.45, .55, hard.b));
      vec3 earth = vec3(.16, .095, .05) * (.7 + .7 * fine);
      c = mix(c, earth, smoothstep(.45, .55, k.g));
      vec3 lawn = mix(${col(grass[0])}, ${col(grass[1])}, smoothstep(.35, .65, big * .6 + mid * .4)) * (.72 + .5 * fine);
      float gr = smoothstep(.42, .58, k.r + (fine - .5) * .3);
      c = mix(c, lawn, gr);
      c *= 1. - .3 * smoothstep(.0, .5, k.r) * (1. - gr) * step(k.b, .5);
      diffuseColor.rgb = c; }`).replaceAll('vM = W.xz;', '');
  };
  mat.customProgramCacheKey = () => `ground ${size} ${gravel} ${slab}`;
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

let root: THREE.Group | undefined;
let current: Concept | undefined;
/** Hides whatever the game itself put into the scene. Call before adding fighters. */
export function bare() {
  for (const d of drones) d.mesh.removeFromParent();
  for (const o of scene.children) if (o !== root && (!(o as THREE.Light).isLight || (o as THREE.PointLight).isPointLight)) o.visible = false;
}

export function show(c: Concept) {
  const b = new Build();
  b.mood = c.mood ?? {};
  current = c;
  const l = c.light;
  const air = sky(l, renderer);
  const more = c.build(b) ?? [];
  root = new THREE.Group();
  root.add(b.done(), floor(c), air.group, ...more);
  scene.add(root);
  scene.background = null;
  scene.environment = air.environment;
  scene.environmentIntensity = l.env;
  scene.fog = new THREE.Fog(l.fog[0], l.fog[1], l.fog[2]);
  renderer.toneMappingExposure = l.exposure;
  sun.color.set(l.sun[0]);
  sun.intensity = l.sun[1];
  const r = c.half * 1.32;
  sun.position.set(...l.sun[2]).setLength(r + 70);
  Object.assign(sun.shadow.camera, { left: -r, right: r, bottom: -r, top: r, near: 1, far: r * 2 + 120 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.06;
  fill.color.set(l.fill[0]);
  fill.intensity = l.fill[1];
  const hemi = scene.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight;
  hemi.color.set(l.hemi[0]);
  hemi.groundColor.set(l.hemi[1]);
  hemi.intensity = l.hemi[2];
  Object.assign(LOOK, PAINTED, c.look);
  camera.near = 0.1;
  camera.far = 1500;
  applyQuality();
  sun.shadow.mapSize.setScalar(8192);
  return b.size();
}

/** What one picture of the scene costs: draw calls and triangles, shadows included. */
export const cost = () => { const i = renderer.info.render; return `${i.calls} calls, ${Math.round(i.triangles / 1000)}k triangles in the last pass`; };

/** Straight down without haze, for the plan. */
export function plan(on: boolean) {
  // The menu zooms the camera to frame its crew; here it is the same for every picture, and none for a plan drawn to scale
  camera.zoom = on ? 1 : 1.65;
  (scene.fog as THREE.Fog).near = on ? 5000 : current!.light.fog[1];
  (scene.fog as THREE.Fog).far = on ? 9000 : current!.light.fog[2];
}
