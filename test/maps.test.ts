import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS } from '../src/maps/index.ts';
import { Bots } from '../src/bots.ts';
import { boxes, current, GRAVITY, launch, loadMap, moveAndCollide, pickSpawn, rayBox, rayWorld, PAD, padAt, PH, PR, STEP_UP } from '../src/world.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Every spot a character can stand on, half a metre apart, and which of them lead back to the open floor using nothing
 * but walking, a low hop and dropping down. The weakest jumper is the Bastion.
 */
function trapped() {
  const cell = 0.5;
  const hop = 0.8;
  const n = Math.floor((current.half - PR) / cell);
  const w = 2 * n + 1;
  const r = PR - 0.001;
  const near = Array.from({ length: w * w }, () => [] as typeof boxes);
  for (const b of boxes)
    for (let i = Math.max(-n, Math.ceil((b.min.x - r) / cell)); i <= n && i * cell < b.max.x + r; i++)
      for (let k = Math.max(-n, Math.ceil((b.min.z - r) / cell)); k <= n && k * cell < b.max.z + r; k++) near[(k + n) * w + i + n].push(b);
  const clear = (c: number, low: number, high: number) => !near[c].some((b) => high + PH > b.min.y + 0.001 && low + 0.001 < b.max.y);
  const levels = near.map((list, c) => [...new Set([0, ...list.map((b) => b.max.y)])].filter((y) => y < current.ceiling && clear(c, y, y)));
  const free = levels.map((l) => l.map(() => false));
  const start = current.spawns[0].map((s) => Math.round(s / cell) + n);
  const queue: [number, number][] = [[start[1] * w + start[0], 0]];
  free[queue[0][0]][0] = true;
  // Walks backwards from a spawn: marks every spot that can step, hop or drop to one already marked
  for (const [c, l] of queue) {
    const to = levels[c][l];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (c % w) + dx;
      const z = Math.floor(c / w) + dz;
      if (x < 0 || z < 0 || x >= w || z >= w) continue;
      const from = z * w + x;
      levels[from].forEach((y, k) => {
        if (free[from][k] || to - y > hop) return;
        if (to > y ? !clear(from, y, to) : !clear(c, to, y)) return;
        free[from][k] = true;
        queue.push([from, k]);
      });
    }
  }
  return levels.flatMap((l, c) => l.filter((_, k) => !free[c][k]).map((y) => [((c % w) - n) * cell, y, (Math.floor(c / w) - n) * cell]));
}

for (const map of MAPS) test(`${map.name}: there is nowhere to get stuck`, () => {
  loadMap(map.id);
  // The tops of the outer walls are out of bounds, so nothing there counts
  const bad = trapped();
  assert.deepEqual(bad.slice(0, 8), [], `${bad.length} spots with no way out`);
});

for (const map of MAPS) test(`${map.name}: solid all the way round, and nothing thin enough to pass through`, () => {
  loadMap(map.id);
  for (const b of boxes) {
    const size = b.max.clone().sub(b.min);
    assert.ok(Math.min(size.x, size.y, size.z) > 0.29, `a box at ${b.min.toArray()} is only ${size.toArray()}`);
  }
  // Suits thrown at the walls from everywhere, at dash speed and the slowest frame rate
  for (let i = 0; i < 400; i++) {
    const [x, z] = map.spawns[i % map.spawns.length];
    const p = v(x, 0, z);
    const a = i * 2.4;
    const vel = v(0, 0, 0);
    for (let k = 0; k < 60; k++) {
      vel.set(Math.cos(a) * 30, k % 20 < 8 ? 12 : -20, Math.sin(a) * 30);
      moveAndCollide(p, vel, 1 / 30);
      const inside = boxes.some((b) => p.x + PR > b.min.x + 0.01 && p.x - PR < b.max.x - 0.01 && p.z + PR > b.min.z + 0.01 && p.z - PR < b.max.z - 0.01 && p.y + PH > b.min.y + 0.01 && p.y < b.max.y - 0.01);
      assert.ok(!inside, `ended up inside a box at ${p.toArray()}`);
      assert.ok(Math.abs(p.x) < map.half && Math.abs(p.z) < map.half && p.y >= 0 && p.y <= map.ceiling);
    }
  }
});

for (const map of MAPS) test(`${map.name}: nobody spawns in view of the core or of another spawn`, () => {
  loadMap(map.id);
  const { half, floor } = current.core;
  const sees = (a: THREE.Vector3, b: THREE.Vector3) => {
    const d = b.clone().sub(a);
    const far = d.length();
    return rayWorld(a, d.divideScalar(far)) >= far;
  };
  for (const [x, z] of current.spawns) {
    const eye = v(x, 1.62, z);
    for (let cx = -half; cx <= half; cx += 0.7)
      for (let cz = -half; cz <= half; cz += 0.7)
        for (const h of [0.3, 1, 1.7]) assert.ok(!sees(eye, v(cx, floor + h, cz)), `spawn ${x},${z} sees the core at ${cx},${cz}`);
    for (const [ox, oz] of current.spawns) if (ox !== x || oz !== z) assert.ok(!sees(eye, v(ox, 1.6, oz)), `spawn ${x},${z} sees spawn ${ox},${oz}`);
  }
});

test('stairs are walked up and down without jumping, and walls still stop you', () => {
  loadMap('kiln');
  const walk = (p: THREE.Vector3, x: number, z: number, frames: number) => {
    let air = 0;
    const vel = v(0, 0, 0);
    for (let i = 0; i < frames; i++) {
      vel.set(x, vel.y - 24 / 60, z);
      if (!moveAndCollide(p, vel, 1 / 60)) air++;
    }
    return air;
  };
  // Up the conveyor and back down
  const p = v(10, 0, 14);
  assert.equal(walk(p, -8, 0, 80), 0, 'left the ground on the way up');
  assert.equal(p.y, 4);
  assert.equal(walk(p, 8, 0, 80), 0, 'left the ground on the way down');
  assert.equal(p.y, 0);
  // A crate is more than a step
  const q = v(-13, 0, 24.5);
  const crate = current.boxes.find((b) => b.max[1] === 1.2 && b.min[1] === 0)!;
  q.set(crate.min[0] - 1, 0, (crate.min[2] + crate.max[2]) / 2);
  walk(q, 8, 0, 60);
  assert.ok(crate.max[1] > STEP_UP && q.y === 0 && q.x < crate.min[0], q.toArray().join());
});

for (const map of MAPS) test(`${map.name}: shots hit the same thing as when every box is tried`, () => {
  loadMap(map.id);
  const rnd = (n: number) => (Math.random() * 2 - 1) * n;
  for (let i = 0; i < 4000; i++) {
    const o = v(rnd(map.half), Math.random() * map.ceiling, rnd(map.half));
    // Some straight along an axis, where dividing by the direction gives infinity
    const d = i % 10 ? v(rnd(1), rnd(1), rnd(1)).normalize() : v(i % 20 ? 1 : 0, 0, i % 20 ? 0 : -1);
    let best = d.y < 0 ? -o.y / d.y : Infinity;
    for (const b of boxes) best = Math.min(best, rayBox(o, d, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z));
    const got = rayWorld(o, d);
    assert.ok(best === got || Math.abs(best - got) < 1e-6, `${o.toArray()} -> ${d.toArray()}: ${got} is not ${best}`);
  }
});

test('people arriving together get different spawns', () => {
  for (const map of MAPS) {
    loadMap(map.id);
    const enemies = [v(map.spawns[0][0], 0, map.spawns[0][1])];
    for (let i = 0; i < 20; i++) assert.equal(new Set([1, 2, 3].map(() => pickSpawn(enemies).join())).size, 3);
    for (let i = 0; i < 20; i++) assert.equal(new Set([1, 2, 3].map(() => pickSpawn([]).join())).size, 3);
  }
});

for (const map of MAPS) test(`${map.name}: launch pads carry you to where they say, from any corner and at any frame rate`, () => {
  loadMap(map.id);
  for (const pad of map.pads) {
    for (const dt of [1 / 30, 1 / 144]) {
      for (const [dx, dz] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p = v(pad.at[0] + dx * (PAD - 0.05), pad.at[1], pad.at[2] + dz * (PAD - 0.05));
        const from = p.clone();
        assert.equal(padAt(p), pad);
        const vel = v(0, 0, 0);
        const seconds = launch(pad, p, vel, dt);
        let t = 0;
        let down = false;
        while (!down && t < seconds + 1) {
          vel.y -= GRAVITY * dt;
          down = moveAndCollide(p, vel, dt);
          t += dt;
        }
        assert.ok(down && p.distanceTo(v(...pad.to)) < 2, `pad ${pad.at}: from ${from.toArray()} to ${p.toArray()}`);
        assert.ok(!padAt(p), `pad ${pad.at} lands on another pad`);
      }
    }
  }
});

for (const map of MAPS) test(`${map.name}: flying bots reach every perch, most of them at the first try`, () => {
  loadMap(map.id);
  let flights = 0;
  for (const perch of map.perches) {
    const goal = v(...perch);
    assert.ok(boxes.some((b) => Math.abs(b.max.y - goal.y) < 0.01 && goal.x > b.min.x && goal.x < b.max.x && goal.z > b.min.z && goal.z < b.max.z), `${perch} is not on anything`);
    const bots = new Bots({
      actors: () => [],
      ray: () => ({ t: 1 }),
      hurt: () => {}, shot: () => {}, launch: () => {}, field: () => {}, suitFx: () => {}, killed: () => {},
    });
    bots.setCount(1);
    const [b] = bots.list;
    const starts = map.spawns.filter((s) => Math.hypot(s[0] - goal.x, s[1] - goal.z) < 60);
    let made = false;
    for (const [x, z] of starts) {
      if (made) break;
      flights++;
      Object.assign(b, { suit: 'kestrel', armor: 120, energy: 100, flight: 'down', flyAt: 0, path: [], repathAt: 0, goalUntil: Infinity });
      b.pos.set(x, 0, z);
      b.vel.set(0, 0, 0);
      b.goal.copy(goal);
      for (let i = 0; i < 60 * 16; i++) {
        bots.update(1 / 60);
        b.goal.copy(goal);
        b.goalUntil = Infinity;
        if (!b.grounded || b.pos.distanceTo(goal) > 4) continue;
        made = true;
        break;
      }
    }
    assert.ok(made, `nobody got to ${perch}`);
  }
  assert.ok(flights < map.perches.length * 2, `${flights} flights for ${map.perches.length} perches`);
});
