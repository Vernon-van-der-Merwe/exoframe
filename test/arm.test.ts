import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { moveArm, newArm } from '../src/arm.ts';
import { MAPS } from '../src/maps/index.ts';
import { SIZES, SUITS } from '../src/suits.ts';
import { boxes, loadMap } from '../src/world.ts';

/** An empty arena with only these boxes, each as x0, x1, y0, y1, z0, z1. */
function yard(...list: number[][]) {
  const id = 'arm-yard';
  const i = MAPS.findIndex((m) => m.id === id);
  if (i >= 0) MAPS.splice(i, 1);
  MAPS.push({ ...MAPS[0], id, half: 200, pads: [], boxes: list.map(([x0, x1, y0, y1, z0, z1]) => ({ min: [x0, y0, z0], max: [x1, y1, z1], color: 0, glow: 0 })) } as (typeof MAPS)[number]);
  loadMap(id);
}
const FWD = new THREE.Vector3(0, 0, -1);
const RIGHT = new THREE.Vector3(1, 0, 0);
const [SIDE, BACK, UP] = SUITS.wraith.camera;

/** A Wraith looking north, the camera behind it. `each` sees how far out and back that is, sixty times a second. */
function ride(seconds: number, vel: [number, number, number], each: (side: number, back: number, camera: THREE.Vector3) => void, at: [number, number, number] = [0, 0, 0], arm = newArm()) {
  const who = { pos: new THREE.Vector3(...at), vel: new THREE.Vector3(...vel), size: SIZES.wraith, turning: 0 };
  const pivot = new THREE.Vector3();
  const camera = new THREE.Vector3();
  for (let t = 0; t < seconds; t += 1 / 60) {
    who.pos.addScaledVector(who.vel, 1 / 60);
    pivot.copy(who.pos).setY(who.pos.y + 2.6);
    moveArm(arm, who, pivot, RIGHT, FWD, [SIDE, UP, BACK], 1 / 60, camera);
    each(camera.x - pivot.x, camera.z - pivot.z, camera);
  }
  return arm;
}

test('in the open the camera is over the shoulder', () => {
  yard();
  let last = [0, 0];
  ride(2, [0, 0, 0], (side, back) => (last = [side, back]));
  assert.ok(Math.abs(last[0] - SIDE) < 0.01 && Math.abs(last[1] - BACK) < 0.01, String(last));
});

test('a post that hides the suit brings the camera in before it, calmly and without moving the aim', () => {
  // Left of the line of sight, right between the camera and the suit
  yard([0.3, 1.5, 0, 12, 3.6, 4.4]);
  let was = [SIDE, BACK];
  let most = 0;
  let aside = 0;
  const arm = newArm();
  arm.side = Math.hypot(SIDE, UP);
  arm.back = BACK;
  ride(2, [0, 0, 0], (side, back) => {
    most = Math.max(most, Math.abs(back - was[1]));
    aside = Math.max(aside, Math.abs(side - SIDE));
    was = [side, back];
  }, [0, 0, 0], arm);
  assert.ok(was[1] < 3.6 && was[1] > 2, `${was[1]} m back`);
  assert.ok(most < 0.5, `${most} m in one frame`);
  assert.ok(aside < 0.001, `${aside} m aside`);
});

test('something right at its back does not hide the suit', () => {
  // A post half a metre behind it, thin enough for the line of sight to pass beside it
  yard([-1.4, 1, 0, 12, 1.4, 2]);
  const arm = newArm();
  arm.side = Math.hypot(SIDE, UP);
  arm.back = BACK;
  let last = 0;
  let most = 0;
  ride(2, [0, 0, 0], (_, back) => {
    if (last) most = Math.max(most, last - back);
    last = back;
  }, [0, 0, 0], arm);
  assert.ok(last < 1.5, `${last} m back, behind the post`);
  assert.ok(most < 1, `${most} m in one frame`);
  assert.ok(arm.fade > 0.3, 'and that close the suit is partly see-through');
});

test('with a wall at its shoulder the camera goes up over the head, slowly, and stays there for a while', () => {
  // The wall is on the right and comes closer behind, so there is no room out there
  yard([0.8, 3, 0, 40, -30, 30], [0.1, 3, 0, 40, 1.2, 30]);
  const arm = newArm();
  let was: THREE.Vector3 | undefined;
  let most = 0;
  let end = new THREE.Vector3();
  ride(3, [0, 0, 0], (side, back, at) => {
    end = new THREE.Vector3(side, at.y - 2.6, back);
    if (was) most = Math.max(most, Math.hypot(end.x - was.x, end.y - was.y));
    was = end;
  }, [0, 0, 0], arm);
  assert.ok(end.z > BACK * 0.9 && end.y > 1.9, `${end.toArray().map((v) => v.toFixed(2))}`);
  assert.ok(most < 0.25, `the aim moves ${most} m in one frame`);
  assert.ok(arm.fade < 0.1, 'the suit is not in the way there');
  yard();
  ride(1, [0, 0, 0], () => {}, [0, 0, 0], arm);
  assert.ok(arm.lift > 0.9, 'it does not come down at once');
  ride(9, [0, 0, 0], () => {}, [0, 0, 0], arm);
  assert.ok(arm.lift < 0.02 && Math.abs(arm.back - BACK) < 0.01, 'but it does in the end');
});

test('flying past the edge of a roof the camera comes in ahead of time, and is never inside it', () => {
  // Rising along the front of a slab, which ends up between the suit and the camera
  yard([-20, 20, 9, 10, 1.2, 30]);
  const arm = newArm();
  ride(1, [0, 0, 0], () => {}, [0, 0, 0], arm);
  let was = BACK;
  let most = 0;
  ride(1.2, [0, 11, 0], (_, back, at) => {
    most = Math.max(most, was - back);
    was = back;
    for (const b of boxes) assert.ok(!(at.x > b.min.x && at.x < b.max.x && at.y > b.min.y && at.y < b.max.y && at.z > b.min.z && at.z < b.max.z), `inside at ${at.toArray()}`);
  }, [0, 0, 0], arm);
  assert.ok(most < 0.8, `${most} m in one frame`);
});
