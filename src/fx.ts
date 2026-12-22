import * as THREE from 'three';

interface Item {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  tick: (k: number, mesh: THREE.Mesh) => void;
}

const UP = new THREE.Vector3(0, 1, 0);
const tracerGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 5);
const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);

function glow(color: number, opacity: number) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** Short-lived visual effects: tracers, explosions and suit beams. */
export class Fx {
  private items: Item[] = [];
  private dir = new THREE.Vector3();

  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  // ---- moments in the game

  /** A weapon firing: one end point per pellet. */
  shot(from: THREE.Vector3, ends: THREE.Vector3[], color: number) {
    for (const e of ends) this.tracer(from, e, color);
  }

  /** `kind` is the projectile kind, or 'drone'. */
  explosion(p: THREE.Vector3, radius: number, kind: number | 'drone') {
    this.burst(p, kind === 'drone' ? 0xff6b4d : 0xffa040, radius);
  }

  death(feet: THREE.Vector3) {
    this.burst(feet.clone().setY(feet.y + 1), 0xff4d4d, 2.5);
  }

  suitDrop(feet: THREE.Vector3, color: number) {
    this.beam(feet, color);
  }

  suitBreak(feet: THREE.Vector3, color: number) {
    this.burst(feet.clone().setY(feet.y + 1), color, 3.5);
  }

  airJump(feet: THREE.Vector3, color: number) {
    this.burst(feet, color, 1.2);
  }

  // ---- building blocks

  private push(mesh: THREE.Mesh, life: number, tick: Item['tick']) {
    this.scene.add(mesh);
    this.items.push({ mesh, age: 0, life, tick });
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3, color: number) {
    const len = a.distanceTo(b);
    if (len < 0.05) return;
    const m = new THREE.Mesh(tracerGeo, glow(color, 0.9));
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, this.dir.subVectors(b, a).normalize());
    m.scale.set(1, len, 1);
    this.push(m, 0.09, (k, mesh) => {
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    });
  }

  private burst(p: THREE.Vector3, color: number, radius: number) {
    const m = new THREE.Mesh(sphereGeo, glow(color, 0.8));
    m.position.copy(p);
    this.push(m, 0.45, (k, mesh) => {
      mesh.scale.setScalar(0.3 + radius * (1 - (1 - k) * (1 - k)));
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    });
  }

  private beam(p: THREE.Vector3, color: number) {
    const m = new THREE.Mesh(beamGeo, glow(color, 0.7));
    m.position.set(p.x, p.y + 30, p.z);
    m.scale.set(1.3, 60, 1.3);
    this.push(m, 0.8, (k, mesh) => {
      const w = 1.3 * (1 - k) + 0.05;
      mesh.scale.set(w, 60, w);
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k);
    });
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.life) {
        this.scene.remove(it.mesh);
        (it.mesh.material as THREE.Material).dispose();
        this.items.splice(i, 1);
      } else {
        it.tick(it.age / it.life, it.mesh);
      }
    }
  }
}
