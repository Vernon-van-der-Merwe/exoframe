/** Renderer, lights and the arena view. */
import * as THREE from 'three';
import { buildArena, type Arena } from './arena.ts';
import { Fx } from './fx.ts';
import { FIGHTERS, Post } from './post.ts';
import { remotes, settings, S } from './state.ts';
import { current } from './world.ts';

export const canvas = document.getElementById('game') as HTMLCanvasElement;

export const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });

renderer.shadowMap.enabled = true;

renderer.shadowMap.type = THREE.PCFShadowMap;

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
}
showArena();

let post: Post;

/** Things the final picture reacts to. view.ts keeps these up to date. */
export const mood = { rush: 0 };

function resize() {
  renderer.setPixelRatio(settings.quality === 'low' ? Math.min(devicePixelRatio, 1) * 0.85 : Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  post.resize(canvas.width, canvas.height);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

/** Call after changing settings.quality. Low drops effect lights and fine shadows, and draws fewer pixels. */
export function applyQuality() {
  const low = settings.quality === 'low';
  post?.dispose();
  post = new Post(renderer, low);
  // One map covers the whole arena: about 6 cm per point on high
  sun.shadow.mapSize.setScalar(low ? 2048 : 4096);
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  fx.setQuality(low);
  resize();
}
applyQuality();

/** Something else to show for now in the same arena: other actors, seen by another camera. Used by the replay. */
export const stage: { on?: { root: THREE.Object3D; camera: THREE.PerspectiveCamera; fx: Fx } } = {};

/** Everything that moves belongs to the fight going on now; only the arena and its lights are shared with a replay. */
const scenery = (o: THREE.Object3D) => o === arena?.group || o.userData.scenery || ((o as THREE.Light).isLight && !(o as THREE.PointLight).isPointLight);

/** Avatars already put on the fighters layer. */
const marked = new WeakSet<THREE.Object3D>();

export function render() {
  for (const { avatar } of remotes.values()) {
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
  const hidden = other ? scene.children.filter((o) => o !== other.root && o.visible && !scenery(o)) : [];
  for (const o of hidden) o.visible = false;
  post.rush = other ? 0 : mood.rush;
  post.shake = (other?.fx ?? fx).shake;
  post.yaw = view.rotation.y;
  post.pitch = view.rotation.x;
  post.render(scene, view, S.now);
  for (const o of hidden) o.visible = true;
}

addEventListener('resize', resize);
