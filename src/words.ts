/** Sound words that pop up over big moments, comic style. */
import * as THREE from 'three';
import { painted } from './textures.ts';
import { rayWorld } from './world.ts';

const WORDS = ['BOOM!', 'KRAK!', 'WHAM!', 'THOOM!', 'KRUNCH!', 'POP!', 'ZONK!', 'KABLAM!', 'VWOOM!', 'WHUMP!'] as const;
export type Word = (typeof WORDS)[number];

const COLS = 2;
const ROWS = WORDS.length / COLS;
const LIFE = 0.6;

let sheet: THREE.Texture | undefined;
function atlas() {
  return (sheet ??= painted(1024, ROWS * 256, (g) => {
    WORDS.forEach((word, i) => {
      g.save();
      g.translate((i % COLS) * 512 + 256, Math.floor(i / COLS) * 256 + 132);
      g.transform(1, -0.09, -0.14, 1, 0, 0);
      g.font = 'italic 900 150px Impact, "Arial Black", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      const fit = Math.min(1, 410 / g.measureText(word).width);
      g.scale(fit, 1);
      // Ink, then paint laid on in strokes, lighter towards the top
      g.strokeStyle = '#191320';
      g.lineWidth = 24;
      for (let s = 0; s <= 6; s += 3) g.strokeText(word, s, s);
      const [a, b] = [['#f0d9a4', '#d9783a'], ['#ece4cf', '#7fa6a4'], ['#efd08e', '#b8483c'], ['#e4e6d6', '#6b8aa0'], ['#ecd2c0', '#a8566a']][i % 5];
      const fill = g.createLinearGradient(0, -75, 0, 75);
      fill.addColorStop(0.1, a);
      fill.addColorStop(0.9, b);
      g.fillStyle = fill;
      g.fillText(word, 0, 0);
      // Dry strokes across the letters only
      g.globalCompositeOperation = 'source-atop';
      g.lineCap = 'round';
      for (let k = 0; k < 26; k++) {
        const y = -80 + ((k * 61) % 160);
        g.globalAlpha = 0.16;
        g.strokeStyle = k % 2 ? a : b;
        g.lineWidth = 4 + ((k * 7) % 9);
        g.beginPath();
        g.moveTo(-230 + ((k * 137) % 300), y);
        g.lineTo(-90 + ((k * 137) % 300), y - 12);
        g.stroke();
      }
      g.restore();
    });
  }));
}

interface Pop {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** the spot it belongs to, and which way it makes room for the crosshair */
  at: THREE.Vector3;
  way: number;
  age: number;
  size: number;
  tilt: number;
}

/** The most of the view's height a word may take up, and how much stays clear around the crosshair, both as a share of half the view. */
const TALLEST = 0.13;
const CLEAR = { x: 0.1, y: 0.14 };

export class Words {
  private pops: Pop[] = [];
  private last = 9;
  private eye = new THREE.Vector3();
  private ray = new THREE.Vector3();

  constructor(scene: THREE.Object3D) {
    const map = atlas();
    for (let i = 0; i < 4; i++) {
      // Cut out rather than blended, so the ink lines wrap around the letters
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, fog: false, side: THREE.DoubleSide }));
      mesh.material.color.setScalar(0.62);
      mesh.visible = false;
      scene.add(mesh);
      this.pops.push({ mesh, at: new THREE.Vector3(), way: 1, age: 9, size: 1, tilt: 0 });
    }
  }

  /** `size` 1 is a big moment. Something behind a wall says nothing. */
  show(word: Word, p: THREE.Vector3, camera: THREE.Camera, size = 1) {
    const far = p.distanceTo(camera.position);
    if (far > 70 || far < 2 || this.last < 0.18) return;
    if (rayWorld(camera.position, this.ray.subVectors(p, camera.position).divideScalar(far)) < far * 0.85) return;
    this.last = 0;
    const pop = this.pops.reduce((a, b) => (b.age > a.age ? b : a));
    const i = WORDS.indexOf(word);
    const uv = pop.mesh.geometry.attributes.uv;
    const [u, v] = [(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS];
    [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([x, y], k) => uv.setXY(k, u + x / COLS, v + y / ROWS));
    uv.needsUpdate = true;
    pop.age = 0;
    pop.size = Math.max(1.1, Math.min(far, 34) * 0.11) * size;
    pop.tilt = (Math.random() - 0.5) * 0.4;
    pop.at.copy(p);
    pop.way = this.eye.copy(p).applyMatrix4(camera.matrixWorldInverse).x < 0 ? -1 : 1;
  }

  update(dt: number, camera: THREE.Camera) {
    this.last += dt;
    for (const p of this.pops) {
      p.age += dt;
      p.mesh.visible = p.age < LIFE;
      if (p.mesh.visible) this.place(p, camera as THREE.PerspectiveCamera);
    }
  }

  /** Keeps a word small, whole, in view and off the crosshair, wherever the camera has gone since. */
  private place(p: Pop, camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    const { eye, ray } = this;
    eye.copy(p.at).applyMatrix4(camera.matrixWorldInverse);
    if (eye.z > -1.5) return void (p.mesh.visible = false);
    const up = Math.tan((camera.fov * Math.PI) / 360);
    const across = up * camera.aspect;
    let far = -eye.z;
    const tall = Math.min(TALLEST, p.size / 2 / (far * up));
    const wide = (tall * 2) / camera.aspect;
    let x = eye.x / (far * across);
    let y = eye.y / (far * up);
    if (Math.abs(x) > 1.1 || Math.abs(y) > 1.1) return void (p.mesh.visible = false);
    x = Math.max(wide - 0.98, Math.min(0.98 - wide, x));
    y = Math.max(tall - 0.95, Math.min(0.9 - tall, y));
    const [ox, oy] = [wide + CLEAR.x, tall + CLEAR.y];
    if (Math.abs(x) < ox && Math.abs(y) < oy) {
      if (y > 0 && oy - y < ox - Math.abs(x)) y = oy;
      else x = ox * p.way;
    }
    // In front of any wall it would sink into
    for (const [dx, dy] of CORNERS) {
      ray.set((x + dx * wide) * across, (y + dy * tall) * up, -1);
      const long = ray.length();
      far = Math.min(far, (rayWorld(camera.position, ray.divideScalar(long).transformDirection(camera.matrixWorld)) / long) * 0.94);
    }
    if (far < 1.5) return void (p.mesh.visible = false);
    // Drawn on twos: a slam, a settle, then it snaps shut
    const k = Math.floor(p.age * 15) / 15 / LIFE;
    const s = k < 0.12 ? 1.25 : k < 0.24 ? 0.92 : k < 0.8 ? 1 : 1 - (k - 0.8) * 3;
    p.mesh.position.set(x * across * far, y * up * far, -far).applyMatrix4(camera.matrixWorld);
    p.mesh.scale.setScalar(tall * 2 * far * up * s);
    p.mesh.quaternion.copy(camera.quaternion);
    p.mesh.rotateZ(p.tilt + (k < 0.12 ? 0.12 : 0));
  }
}

const CORNERS = [[0, 0], [-1, -0.7], [1, -0.7], [-1, 0.7], [1, 0.7]] as const;
