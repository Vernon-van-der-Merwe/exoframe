/** Renderer, lights and the arena view. */
import * as THREE from 'three';
import { buildArena, type Arena } from './arena.ts';
import { Fx } from './fx.ts';
import { HIGH, LOW, Queue, TIERS, Watch } from './pace.ts';
import { hideShell } from './halo.ts';
import { FIGHTERS, Post } from './post.ts';
import { remotes, saveSettings, settings, S } from './state.ts';
import { current } from './world.ts';

export const canvas = document.getElementById('game') as HTMLCanvasElement;

export const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });

renderer.shadowMap.enabled = true;

renderer.shadowMap.type = THREE.PCFShadowMap;

renderer.shadowMap.autoUpdate = false;

renderer.toneMappingExposure = 1.15;

renderer.toneMapping = THREE.ACESFilmicToneMapping;

export const scene = new THREE.Scene();

scene.fog = new THREE.Fog(0x0a0d14, 45, 260);

export const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.06, 700);

camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xd5dcec, 0x7d7478, 1.7));

export const sun = new THREE.DirectionalLight(0xffd2a0, 4.2);

sun.castShadow = true;

sun.shadow.bias = -0.0004;

sun.shadow.normalBias = 0.05;

scene.add(sun);

export const fill = new THREE.DirectionalLight(0xa9bfe6, 1.3);

fill.position.set(-25, 30, -35);

scene.add(fill);

export const fx = new Fx(scene, camera);

/** Draws the loaded map, replacing the last one. */
let arena: Arena | undefined;
export function showArena() {
  arena?.dispose();
  fx.newMap();
  arena = buildArena(renderer);
  scene.add(arena.group);
  scene.background = arena.sky.background;
  scene.environment = arena.sky.environment;
  scene.environmentIntensity = 1.15;
  // Haze starts further out in a bigger arena, so its far side stays readable
  Object.assign(scene.fog!, { near: current.half * 0.75, far: current.half * 3.8 });
  scene.fog!.color.copy(arena.sky.fog);
  // Fit the shadows to the size of the map
  const r = current.half * 1.35;
  sun.position.set(30, 60, 20).setLength(r + 40);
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
let tier = settings.graphics === 'auto' ? Math.min(Math.max(0, settings.tier - 1), TIERS.length - 1) : 0;
if (settings.graphics === 'auto' && tier !== settings.tier) {
  settings.tier = tier;
  saveSettings();
}
/** Without effect lights and part of the particles. */
export let plain: boolean | undefined;
let pictures = 0;

/** Things the final picture reacts to. view.ts keeps these up to date. */
export const mood = { rush: 0 };

function resize() {
  const t = TIERS[tier];
  renderer.setPixelRatio(Math.min(devicePixelRatio, t.ratio) * t.scale);
  renderer.setSize(innerWidth, innerHeight);
  post.resize(canvas.width, canvas.height);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

/** Call after changing settings.graphics. */
export function applyQuality() {
  tier = settings.graphics === 'auto' ? Math.min(Math.max(0, settings.tier), TIERS.length - 1) : settings.graphics === 'low' ? LOW : HIGH;
  const t = TIERS[tier];
  post?.dispose();
  post = new Post(renderer, t.samples);
  // One map covers the whole arena: about 6 cm per point at its finest
  sun.shadow.mapSize.setScalar(t.shadows);
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  pictures = 0;
  // Another number of lights means building every material again, which would freeze a fight for a moment
  if (plain === undefined || !S.locked) fx.setQuality((plain = t.plain));
  resize();
  watch.settle(performance.now(), 700);
}

/** Draws less when the card can't keep up. */
function keepUp(now: number, drew: boolean) {
  const down = watch.frame(now, drew);
  if (!down || settings.graphics !== 'auto' || tier === TIERS.length - 1) return;
  settings.tier = tier = Math.min(tier + down, TIERS.length - 1);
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
  const now = performance.now();
  const wait = queue.full(now);
  keepUp(now, !wait);
  if (wait) return;
  renderer.shadowMap.needsUpdate = pictures++ % TIERS[tier].every === 0;
  for (const { avatar } of remotes.values()) {
    hideShell(avatar);
    if (marked.has(avatar)) continue;
    marked.add(avatar);
    avatar.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.material as THREE.Material).transparent) m.layers.enable(FIGHTERS);
    });
  }
  arena?.update(S.now);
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
  post.shake = (other?.fx ?? fx).shake;
  post.yaw = view.rotation.y;
  post.pitch = view.rotation.x;
  post.render(scene, view, S.now);
  for (const o of hidden) o.visible = true;
  queue.add(now);
}

addEventListener('resize', resize);
