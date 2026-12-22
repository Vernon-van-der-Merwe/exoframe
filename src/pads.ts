/** Launch pads as you see and hear them: a lit plate, arrows pointing the way, and more of them climbing the arc you will fly. */
import * as THREE from 'three';
import { current, GRAVITY, launch, PAD } from './world.ts';
import type { MapDef, Pad } from './maps/kit.ts';
import { camera, fx, scene } from './scene.ts';
import { me, remotes, S } from './state.ts';
import { play } from './sound.ts';

const COLOR = new THREE.Color(0x9dff57);
const DARK = new THREE.Color(0x1d2a18);
const ARROWS = 3;
/** Climbing arrows per pad, spread over the first part of the arc. */
const CLIMB = 6;
const SHOWN = 0.32;

interface Shown {
  pad: Pad;
  at: THREE.Vector3;
  /** start speed of the arc, and how long it takes */
  v: THREE.Vector3;
  seconds: number;
  /** how bright it still is from the last launch, and since when it last fired */
  flash: number;
  firedAt: number;
}

let drawn: MapDef | undefined;
let group: THREE.Group | undefined;
let shown: Shown[] = [];
let arrows: THREE.InstancedMesh;
let climbers: THREE.InstancedMesh;

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const size = new THREE.Vector3();
const tint = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, -1);
const way = new THREE.Vector3();

/** A flat arrow head, pointing along -z. */
function arrowShape() {
  const s = new THREE.Shape([
    new THREE.Vector2(0, 0.42), new THREE.Vector2(0.8, -0.18), new THREE.Vector2(0.8, -0.5),
    new THREE.Vector2(0, 0.1), new THREE.Vector2(-0.8, -0.5), new THREE.Vector2(-0.8, -0.18),
  ]);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

function build() {
  if (group) {
    scene.remove(group);
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
  }
  drawn = current;
  shown = current.pads.map((pad) => {
    const at = new THREE.Vector3(...pad.at);
    const v = new THREE.Vector3();
    return { pad, at, v, seconds: launch(pad, at, v), flash: 0, firedAt: -9 };
  });
  const n = shown.length;
  const lit = () => new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide });
  const plates = new THREE.InstancedMesh(new THREE.BoxGeometry(PAD * 2, 0.06, PAD * 2), new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.6 }), n);
  const rims = new THREE.InstancedMesh(new THREE.BoxGeometry(PAD * 2 + 0.24, 0.04, PAD * 2 + 0.24), lit(), n);
  arrows = new THREE.InstancedMesh(arrowShape(), lit(), n * ARROWS);
  climbers = new THREE.InstancedMesh(arrowShape(), lit(), n * CLIMB);
  shown.forEach(({ at }, i) => {
    plates.setMatrixAt(i, m.makeTranslation(at.x, at.y + 0.03, at.z));
    rims.setMatrixAt(i, m.makeTranslation(at.x, at.y + 0.02, at.z));
    rims.setColorAt(i, COLOR);
  });
  plates.receiveShadow = true;
  climbers.frustumCulled = arrows.frustumCulled = false;
  group = new THREE.Group();
  group.userData.scenery = true;
  group.add(plates, rims, arrows, climbers);
  scene.add(group);
}

/** Whether someone is just leaving this pad. */
const leaving = (at: THREE.Vector3, who: THREE.Vector3) =>
  Math.abs(who.x - at.x) < PAD + 0.8 && Math.abs(who.z - at.z) < PAD + 0.8 && who.y > at.y + 0.3 && who.y < at.y + 3.5;

/** Called every frame. Launches are seen from where fighters are, so nothing has to be sent. */
export function updatePads(dt: number) {
  if (drawn !== current) build();
  shown.forEach((s, i) => {
    const { at, v } = s;
    let fired = !me.dead && me.vel.y > 8 && leaving(at, me.pos);
    for (const r of remotes.values()) fired ||= !r.dead && r.seen && !r.cloaked && leaving(at, r.pos);
    if (fired && S.now - s.firedAt > 0.9) {
      s.flash = 1;
      play('pad', { at });
      fx.padLaunch(at, v, COLOR);
    }
    if (fired) s.firedAt = S.now;
    s.flash = Math.max(0, s.flash - dt * 1.6);

    // Arrows light up one after the other, front last
    q.setFromAxisAngle(UP, Math.atan2(-v.x, -v.z));
    for (let k = 0; k < ARROWS; k++) {
      const along = (k - 1) * 0.72;
      const flat = Math.hypot(v.x, v.z) || 1;
      p.set(at.x + (v.x / flat) * along, at.y + 0.075, at.z + (v.z / flat) * along);
      arrows.setMatrixAt(i * ARROWS + k, m.compose(p, q, size.setScalar(1)));
      const wave = Math.max(0, Math.sin(S.now * 5 - k * 1.1));
      arrows.setColorAt(i * ARROWS + k, tint.copy(COLOR).multiplyScalar(0.3 + 0.7 * wave + s.flash));
    }
    // More of them climb the arc, tipped the way it goes, and shrink to nothing where it is no longer needed
    for (let k = 0; k < CLIMB; k++) {
      const part = (S.now * 0.4 + k / CLIMB) % 1;
      const t = part * SHOWN * s.seconds;
      p.set(at.x + v.x * t, at.y + 0.2 + v.y * t - (GRAVITY * t * t) / 2, at.z + v.z * t);
      q.setFromUnitVectors(AHEAD, way.set(v.x, v.y - GRAVITY * t, v.z).normalize());
      // One right in front of the camera would block the view
      const clear = Math.min(1, Math.max(0, p.distanceTo(camera.position) - 1.5) / 2.5);
      const wide = Math.min(1, part * 8) * (1 - part) * (0.42 + 0.3 * s.flash) * clear;
      climbers.setMatrixAt(i * CLIMB + k, m.compose(p, q, size.setScalar(wide)));
      climbers.setColorAt(i * CLIMB + k, tint.copy(COLOR).multiplyScalar(0.5 + 0.5 * (1 - part) + s.flash));
    }
  });
  for (const mesh of [arrows, climbers]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
