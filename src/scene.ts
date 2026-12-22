/** Renderer, lights and the arena view. */
import * as THREE from 'three';
import { buildArena } from './world.ts';
import { disposeAvatar } from './models.ts';
import { Fx } from './fx.ts';

export const canvas = document.getElementById('game') as HTMLCanvasElement;

export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });

renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

renderer.setSize(innerWidth, innerHeight);

renderer.shadowMap.enabled = true;

renderer.shadowMap.type = THREE.PCFShadowMap;

renderer.toneMappingExposure = 1.35;

renderer.toneMapping = THREE.ACESFilmicToneMapping;

export const scene = new THREE.Scene();

scene.background = new THREE.Color(0x0a0d14);

scene.fog = new THREE.Fog(0x0a0d14, 70, 190);

export const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 400);

camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xa9c6ff, 0x2a2436, 2.4));

export const sun = new THREE.DirectionalLight(0xfff0dd, 2.8);

sun.position.set(30, 60, 20);

sun.castShadow = true;

sun.shadow.mapSize.set(2048, 2048);

sun.shadow.camera.left = sun.shadow.camera.bottom = -60;

sun.shadow.camera.right = sun.shadow.camera.top = 60;

sun.shadow.camera.far = 160;

scene.add(sun);

export const fill = new THREE.DirectionalLight(0x8fb0ff, 1.1);

fill.position.set(-25, 30, -35);

scene.add(fill);

/** Draws the loaded map, replacing the last one. */
let arenaView: THREE.Group | undefined;
export function showArena() {
  if (arenaView) {
    scene.remove(arenaView);
    disposeAvatar(arenaView);
  }
  arenaView = buildArena();
  scene.add(arenaView);
}
showArena();

export const fx = new Fx(scene);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
