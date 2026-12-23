/** Renderer, lights and the arena view. */
import * as THREE from 'three';
import { buildArena, type Arena } from './arena.ts';
import { Fx } from './fx.ts';
import { dense, HIGH, LOW, Queue, RANGE, TIERS, Watch } from './pace.ts';
import type { MapLight } from './maps/kit.ts';
import { FIGHTERS, Post } from './post.ts';
import { handheld, remotes, saveSettings, settings, S } from './state.ts';
import { current } from './world.ts';

export const canvas = document.getElementById('game') as HTMLCanvasElement;

export const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });

// Asking every shader for its error messages makes the first picture slow, and only helps while developing
renderer.debug.checkShaderErrors = import.meta.env.DEV;

renderer.shadowMap.enabled = true;

renderer.shadowMap.type = THREE.PCFShadowMap;

renderer.shadowMap.autoUpdate = false;


renderer.toneMapping = THREE.ACESFilmicToneMapping;

export const scene = new THREE.Scene();

scene.fog = new THREE.Fog(0x0a0d14, 45, 260);

export const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.06, 700);

camera.rotation.order = 'YXZ';

/** Light unless the map's look says otherwise: warm and hard from one side, cool from everywhere else. */
const LIGHT: MapLight = { sun: 0xffd2a0, sunPower: 4.6, sunAt: [30, 60, 20], up: 0xd5dcec, down: 0x8b7d74, around: 2.3, fill: 0xa9bfe6, fillPower: 1.3, shine: 1, exposure: 1.12 };

const open = new THREE.HemisphereLight();

scene.add(open);

export const sun = new THREE.DirectionalLight();

sun.castShadow = true;

sun.shadow.bias = -0.0004;

sun.shadow.normalBias = 0.05;

scene.add(sun);

export const fill = new THREE.DirectionalLight();

fill.position.set(-25, 30, -35);

scene.add(fill);

export const fx = new Fx(scene, camera);

/** Draws the loaded map, replacing the last one. */
let arena: Arena | undefined;
/** Whether the card has yet to build what this arena or these settings need. */
let fresh = true;
export function showArena() {
  arena?.dispose();
  fx.newMap();
  // Working out the light takes a phone several seconds at full detail
  arena = buildArena(renderer, handheld ? 0.5 : 1);
  fresh = true;
  scene.add(arena.group);
  scene.background = arena.sky.background;
  scene.environment = arena.sky.environment;
  const light = { ...LIGHT, ...current.look.light };
  scene.environmentIntensity = light.shine;
  renderer.toneMappingExposure = light.exposure;
  open.color.set(light.up);
  open.groundColor.set(light.down);
  open.intensity = light.around;
  sun.color.set(light.sun);
  sun.intensity = light.sunPower;
  fill.color.set(light.fill);
  fill.intensity = light.fillPower;
  // Haze starts further out in a bigger arena, so its far side stays readable
  Object.assign(scene.fog!, { near: current.half * 0.75, far: current.half * 3.8 });
  scene.fog!.color.copy(arena.sky.fog);
  // Fit the shadows to the size of the map
  const r = current.half * 1.35;
  sun.position.set(...light.sunAt).setLength(r + 40);
  Object.assign(sun.shadow.camera, { left: -r, right: r, bottom: -r, top: r, near: 1, far: r * 2 + 60 });
  sun.shadow.camera.updateProjectionMatrix();
  // The first pictures of a new arena are slow on any machine
  watch.settle(performance.now(), 2500);
}

const queue = new Queue(renderer.getContext() as WebGL2RenderingContext);
const watch = new Watch();
showArena();

let post: Post;

/** How much is drawn now, see TIERS. Automatic goes down when the card can't keep up, and tries one better on the next visit. */
const range = handheld ? RANGE.handheld : RANGE.computer;
let tier = settings.graphics !== 'auto' ? 0 : settings.tier < 0 ? range.first : Math.min(Math.max(range.best, settings.tier - 1), range.worst);
if (settings.graphics === 'auto' && tier !== settings.tier) {
  settings.tier = tier;
  saveSettings();
}
/** fewer lights and particles, for everything drawn from here on */
export let plain: boolean | undefined;
let pictures = 0;

/** Things the final picture reacts to. view.ts keeps these up to date. */
export const mood = { rush: 0 };

function resize() {
  const t = TIERS[tier];
  renderer.setPixelRatio(Math.min(devicePixelRatio, t.ratio * (handheld ? dense(innerWidth, innerHeight) : 1)) * t.scale);
  renderer.setSize(innerWidth, innerHeight, !handheld);
  post.resize(canvas.width, canvas.height);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

/** Call after changing settings.graphics. */
export function applyQuality() {
  tier = settings.graphics === 'auto' ? Math.min(Math.max(0, settings.tier), TIERS.length - 1) : settings.graphics === 'low' ? LOW : HIGH;
  const t = TIERS[tier];
  post?.dispose();
  post = new Post(renderer, t.samples, t.bare);
  // One map covers the whole arena: about 6 cm per point at its finest
  sun.shadow.mapSize.setScalar(Math.min(t.shadows, range.shadows));
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  pictures = 0;
  fresh = true;
  // Another number of lights means building every material again, which would freeze a fight for a moment
  if (plain === undefined || !S.locked) fx.setQuality((plain = t.plain));
  resize();
  watch.settle(performance.now(), 700);
}

/** Draws less when the card can't keep up. */
function keepUp(now: number, drew: boolean) {
  const down = watch.frame(now, drew);
  if (!down || settings.graphics !== 'auto' || tier >= range.worst) return;
  settings.tier = tier = Math.min(tier + down, range.worst);
  saveSettings();
  applyQuality();
}

/** Whether the browser draws without the graphics card, which no setting can make fast. */
export function noCard() {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return /swiftshader|llvmpipe|basic render|software/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}
applyQuality();

/** Something else to show for now in the same arena: other actors, seen by another camera. Used by the replay. */
export const stage: { on?: { root: THREE.Object3D; camera: THREE.PerspectiveCamera; fx: Fx } } = {};

/** Everything that moves belongs to the fight going on now; only the arena and its lights are shared with a replay. */
const scenery = (o: THREE.Object3D) => o === arena?.group || o.userData.scenery || ((o as THREE.Light).isLight && !(o as THREE.PointLight).isPointLight);

/** Avatars already put on the fighters layer. */
const marked = new WeakSet<THREE.Object3D>();

/** Draws the picture, unless the card is still busy with earlier ones. */
export function render() {
  if (lost) return;
  const now = performance.now();
  const wait = queue.full(now);
  keepUp(now, !wait);
  if (wait) return;
  renderer.shadowMap.needsUpdate = pictures++ % TIERS[tier].every === 0;
  for (const { avatar } of remotes.values()) {
    if (marked.has(avatar)) continue;
    marked.add(avatar);
    avatar.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.material as THREE.Material).transparent) m.layers.enable(FIGHTERS);
    });
  }
  arena?.update(S.now);
  arena?.sky.update(S.now);
  const other = stage.on;
  const view = other?.camera ?? camera;
  // The window can change shape while a paused replay stands still
  if (view.aspect !== camera.aspect) {
    view.aspect = camera.aspect;
    view.updateProjectionMatrix();
  }
  const hidden = other ? scene.children.filter((o) => o !== other.root && o.visible && !scenery(o)) : [];
  for (const o of hidden) o.visible = false;
  post.rush = other ? 0 : mood.rush;
  post.bloom = current.look.bloom ?? 0.12;
  if (fresh) post.prepare(scene, view);
  fresh = false;
  post.render(scene, view, S.now);
  for (const o of hidden) o.visible = true;
  queue.add(now);
}

// On a phone the address bar slides in and out: until that is over the last picture is stretched to fit
let resizing = 0;
addEventListener('resize', () => {
  if (!handheld) return resize();
  clearTimeout(resizing);
  resizing = window.setTimeout(resize, 120);
});

// Phones take the graphics card away from a page in the background, or when memory runs short
let lost = false;
let waiting = 0;
canvas.addEventListener('webglcontextlost', () => {
  lost = true;
  // Usually it comes back at once. If not, only loading the page again helps
  waiting = window.setTimeout(() => document.body.classList.add('lost'), 4000);
});
canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(waiting);
  document.body.classList.remove('lost');
  lost = false;
  queue.clear();
  // The renderer sends shapes and textures again by itself, but not what the card had drawn: sky, reflections, targets
  showArena();
  applyQuality();
});
document.getElementById('lost')!.addEventListener('click', () => location.reload());
