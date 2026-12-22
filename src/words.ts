/** Sound words that pop up over big moments, comic style. */
import * as THREE from 'three';
import { painted } from './textures.ts';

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
      // Solid shadow, ink edge, then a two-tone fill
      g.fillStyle = g.strokeStyle = '#120a24';
      g.lineWidth = 34;
      for (let s = 0; s <= 12; s += 3) g.strokeText(word, s, s);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 14;
      g.strokeText(word, 0, 0);
      const fill = g.createLinearGradient(0, -60, 0, 60);
      const [a, b] = [['#ffe14a', '#ff6a1f'], ['#ffffff', '#3fe0ff'], ['#ffd23c', '#ff2e78'], ['#8ff6ff', '#4a7bff'], ['#ff9ad8', '#c02bff']][i % 5];
      fill.addColorStop(0.48, a);
      fill.addColorStop(0.52, b);
      g.fillStyle = fill;
      g.fillText(word, 0, 0);
      g.restore();
    });
  }));
}

interface Pop {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  age: number;
  size: number;
  tilt: number;
}

export class Words {
  private pops: Pop[] = [];
  private last = 9;

  constructor(scene: THREE.Object3D) {
    const map = atlas();
    for (let i = 0; i < 6; i++) {
      // Cut out rather than blended, so the ink lines wrap around the letters
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, fog: false, side: THREE.DoubleSide }));
      mesh.material.color.setScalar(0.62);
      mesh.visible = false;
      scene.add(mesh);
      this.pops.push({ mesh, age: 9, size: 1, tilt: 0 });
    }
  }

  /** `size` is the height on screen, roughly: 1 is a fifth of the view. */
  show(word: Word, p: THREE.Vector3, camera: THREE.Camera, size = 1) {
    const far = p.distanceTo(camera.position);
    if (far > 70 || far < 2 || this.last < 0.18) return;
    this.last = 0;
    const pop = this.pops.reduce((a, b) => (b.age > a.age ? b : a));
    const i = WORDS.indexOf(word);
    const uv = pop.mesh.geometry.attributes.uv;
    const [u, v] = [(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS];
    [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([x, y], k) => uv.setXY(k, u + x / COLS, v + y / ROWS));
    uv.needsUpdate = true;
    pop.age = 0;
    pop.size = Math.max(1.1, Math.min(far, 34) * 0.15) * size;
    pop.tilt = (Math.random() - 0.5) * 0.4;
    pop.mesh.position.copy(p);
  }

  update(dt: number, camera: THREE.Camera) {
    this.last += dt;
    for (const p of this.pops) {
      p.age += dt;
      p.mesh.visible = p.age < LIFE;
      if (!p.mesh.visible) continue;
      // Drawn on twos: a slam, a settle, then it snaps shut
      const k = Math.floor(p.age * 15) / 15 / LIFE;
      const s = k < 0.12 ? 1.35 : k < 0.24 ? 0.92 : k < 0.8 ? 1 : 1 - (k - 0.8) * 3;
      p.mesh.scale.setScalar(p.size * s);
      p.mesh.quaternion.copy(camera.quaternion);
      p.mesh.rotateZ(p.tilt + (k < 0.12 ? 0.12 : 0));
    }
  }
}
