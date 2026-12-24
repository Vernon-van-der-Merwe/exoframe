import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS } from '../src/maps/index.ts';
import { ROUNDS } from '../src/maps/highbloom.ts';
import { LOOKERS } from '../src/maps/seedhall.ts';
import { Build } from '../src/parts/build.ts';
import { Bots } from '../src/bots.ts';
import { lookFrom, mechFits, mechOutside, openAhead } from '../src/nav.ts';
import { CALLABLE, SIZES, type Size } from '../src/suits.ts';
import { boxes, current, GRAVITY, launch, loadMap, moveAndCollide, pickSpawn, rayBox, rayWorld, roomAt, PAD, padAt, STEP_UP } from '../src/world.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The arenas suits can be called in. */
const SUITED = MAPS.filter((m) => !m.onFoot);

const CELL = 0.5;
/** Every spot someone of this size can stand on, half a metre apart. */
function standing(size: Size) {
  const cell = CELL;
  const n = Math.floor((current.half - size.half) / cell);
  const w = 2 * n + 1;
  const r = size.half - 0.001;
  const near = Array.from({ length: w * w }, () => [] as typeof boxes);
  for (const b of boxes)
    for (let i = Math.max(-n, Math.ceil((b.min.x - r) / cell)); i <= n && i * cell < b.max.x + r; i++)
      for (let k = Math.max(-n, Math.ceil((b.min.z - r) / cell)); k <= n && k * cell < b.max.z + r; k++) near[(k + n) * w + i + n].push(b);
  const clear = (c: number, low: number, high: number) => !near[c].some((b) => high + size.height > b.min.y + 0.001 && low + 0.001 < b.max.y);
  const levels = near.map((list, c) => [...new Set([0, ...list.map((b) => b.max.y)])].filter((y) => y < current.ceiling && clear(c, y, y)));
  return { n, w, clear, levels };
}

/**
 * The spots that do not lead back to the open floor using nothing but walking, a low hop and dropping down. Mechs fly, so
 * for them it is the spots they can get to from the open sky but not back out of.
 */
function trapped(size = SIZES.marine) {
  const cell = CELL;
  const mech = size !== SIZES.marine;
  const hop = mech ? 12 : 0.8;
  const { n, w, clear, levels } = standing(size);
  const free = levels.map((l) => l.map(() => false));
  const [sx, sz, sy = 0] = current.spawns[0];
  const start = (Math.round(sz / cell) + n) * w + Math.round(sx / cell) + n;
  const queue: [number, number][] = [];
  if (!mech) queue.push([start, levels[start].indexOf(sy)]);
  else levels.forEach((l, c) => l.forEach((y, k) => clear(c, y, current.ceiling) && queue.push([c, k])));
  for (const [c, l] of queue) free[c][l] = true;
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
  const into = levels.map((l) => l.map(() => !mech));
  if (mech) {
    const way = queue.filter(([c, l]) => clear(c, levels[c][l], current.ceiling));
    for (const [c, l] of way) into[c][l] = true;
    for (const [c, l] of way) {
      const y = levels[c][l];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = (c % w) + dx;
        const z = Math.floor(c / w) + dz;
        if (x < 0 || z < 0 || x >= w || z >= w) continue;
        const to = z * w + x;
        levels[to].forEach((high, k) => {
          if (into[to][k] || high - y > hop || (high > y ? !clear(c, y, high) : !clear(to, high, y))) return;
          into[to][k] = true;
          way.push([to, k]);
        });
      }
    }
  }
  return levels.flatMap((l, c) => l.filter((_, k) => into[c][k] && !free[c][k]).map((y) => [((c % w) - n) * cell, y, (Math.floor(c / w) - n) * cell]));
}

for (const map of MAPS) test(`${map.name}: there is nowhere to get stuck`, () => {
  loadMap(map.id);
  // The tops of the outer walls are out of bounds, so nothing there counts
  const bad = trapped();
  assert.deepEqual(bad.slice(0, 8), [], `${bad.length} spots with no way out`);
});

for (const map of SUITED) test(`${map.name}: no mech gets stuck anywhere`, () => {
  loadMap(map.id);
  for (const size of [SIZES.kestrel, SIZES.bastion]) {
    const bad = trapped(size);
    assert.deepEqual(bad.slice(0, 8), [], `${bad.length} spots with no way out for something ${size.height} m tall`);
  }
});

for (const map of SUITED) test(`${map.name}: the inside of buildings is closed to every mech, and has two ways out for people`, () => {
  loadMap(map.id);
  const inside = [...map.places, ...map.spawns.map(([x, z, y = 0]): [number, number, number] => [x, y, z])].filter((q) => !mechFits(v(...q)));
  assert.ok(inside.length >= 16, `only ${inside.length}`);
  for (const q of map.core.spots) assert.equal(mechFits(v(...q)), map.id !== 'kiln', 'the core is indoors in Kiln and in the open everywhere else');
  const { n, w, clear, levels } = standing(SIZES.marine);
  /** Where someone at this spot first gets outside, going no closer than 2 m to `shut`. */
  const out = (from: THREE.Vector3, shut?: THREE.Vector3) => {
    const c = (Math.round(from.z / CELL) + n) * w + Math.round(from.x / CELL) + n;
    const queue = [[c, levels[c].findIndex((y) => Math.abs(y - from.y) < 0.6)]];
    const seen = new Set([queue[0].join()]);
    for (const [c, l] of queue) {
      const y = levels[c]?.[l];
      const p = v(((c % w) - n) * CELL, y, (Math.floor(c / w) - n) * CELL);
      const near = shut && p.distanceTo(shut) < 2;
      if (near && p.distanceTo(from) > 1.5) continue;
      if (!near && mechFits(p)) return p;
      for (const to of [c + 1, c - 1, c + w, c - w])
        levels[to]?.forEach((high, k) => {
          if (seen.has(`${to},${k}`) || high - y > 1.7 || (high > y ? !clear(c, y, high) : !clear(to, high, y))) return;
          seen.add(`${to},${k}`);
          queue.push([to, k]);
        });
    }
  };
  const bad = inside.filter((q) => {
    const door = out(v(...q));
    return !door || !out(v(...q), door);
  });
  assert.deepEqual(bad, []);
});

/** Every place a body this size can fly to from high above the middle: for each square, the heights its feet can be at. */
function flyable({ half, height }: { half: number; height: number }, top: number, edge: number, cell = CELL / 2) {
  const n = Math.floor((edge - half) / cell);
  const w = 2 * n + 1;
  const at = (i: number) => (i - n) * cell;
  const free: [number, number][][] = [];
  for (let c = 0; c < w * w; c++) {
    const [x, z] = [at(c % w), at(Math.floor(c / w))];
    let y = 0;
    const gaps: [number, number][] = [];
    const over = boxes.filter((b) => x + half > b.min.x && x - half < b.max.x && z + half > b.min.z && z - half < b.max.z).sort((p, q) => p.min.y - q.min.y);
    for (const b of over) {
      if (b.min.y - height >= y) gaps.push([y, b.min.y - height]);
      y = Math.max(y, b.max.y);
    }
    gaps.push([y, top]);
    free.push(gaps);
  }
  const start = n * w + n;
  const seen = new Set([`${start},${free[start].length - 1}`]);
  const queue = [[start, free[start].length - 1]];
  for (const [c, g] of queue)
    for (const to of [c % w ? c - 1 : -1, (c + 1) % w ? c + 1 : -1, c - w, c + w])
      free[to]?.forEach(([low, high], k) => {
        if (seen.has(`${to},${k}`) || Math.max(low, free[c][g][0]) > Math.min(high, free[c][g][1])) return;
        seen.add(`${to},${k}`);
        queue.push([to, k]);
      });
  return ([x, y, z]: [number, number, number]) => {
    const c = (Math.round(z / cell) + n) * w + Math.round(x / cell) + n;
    return !!free[c]?.some(([low, high], k) => y > low - 0.6 && y < high + 0.6 && seen.has(`${c},${k}`));
  };
}

for (const map of SUITED) test(`${map.name}: not even the smallest mech can fly into a building`, () => {
  loadMap(map.id);
  const inside = [...map.places, ...map.spawns.map(([x, z, y = 0]): [number, number, number] => [x, y, z])].filter((q) => !mechFits(v(...q)));
  const reach = flyable(SIZES.kestrel, map.ceiling, map.half);
  assert.ok(map.perches.every((q) => reach(q)), 'perches can be flown to');
  // The gallery in Tower's hangar is out of the Bastion's reach, but the hangar is meant for mechs
  assert.deepEqual(inside.filter((q) => reach(q) && q[1] !== 5), []);
  // The second floor of Tower's terraces, where the stairs come up through a hole in the roof
  if (map.id === 'tower') assert.deepEqual([[62, 7, -10], [68, 7, -10], [62, 7, 10], [65, 7, 16]].filter((q) => reach(q as [number, number, number])), []);
});

for (const map of MAPS) test(`${map.name}: solid all the way round, and nothing thin enough to pass through`, () => {
  loadMap(map.id);
  for (const b of boxes) {
    const size = b.max.clone().sub(b.min);
    assert.ok(Math.min(size.x, size.y, size.z) > 0.29, `a box at ${b.min.toArray()} is only ${size.toArray()}`);
  }
  // People and suits thrown at the walls from everywhere, faster than any of them can go and at the slowest frame rate
  for (let i = 0; i < 400; i++) {
    const size = [SIZES.marine, SIZES.kestrel, SIZES.bastion][i % 3];
    const [x, z, y = 0] = map.spawns[i % map.spawns.length];
    const p = v(x, y, z);
    if (!roomAt(p, size)) p.copy(v(...map.places.filter((q) => mechFits(v(...q)))[i % 9]));
    const a = i * 2.4;
    const vel = v(0, 0, 0);
    for (let k = 0; k < 60; k++) {
      vel.set(Math.cos(a) * 52, k % 20 < 8 ? 20 : -40, Math.sin(a) * 52);
      moveAndCollide(p, vel, 1 / 30, size);
      const inside = boxes.some((b) => p.x + size.half > b.min.x + 0.01 && p.x - size.half < b.max.x - 0.01 && p.z + size.half > b.min.z + 0.01 && p.z - size.half < b.max.z - 0.01 && p.y + size.height > b.min.y + 0.01 && p.y < b.max.y - 0.01);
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
  for (const [x, z, y = 0] of current.spawns) {
    const eye = v(x, y + 1.62, z);
    for (let cx = -half; cx <= half; cx += 0.7)
      for (let cz = -half; cz <= half; cz += 0.7)
        for (const h of [0.3, 1, 1.7]) assert.ok(!sees(eye, v(cx, floor + h, cz)), `spawn ${x},${z} sees the core at ${cx},${cz}`);
    for (const [ox, oz, oy = 0] of current.spawns) if (ox !== x || oz !== z) assert.ok(!sees(eye, v(ox, oy + 1.6, oz)), `spawn ${x},${z} sees spawn ${ox},${oz}`);
  }
});

for (const map of MAPS) test(`${map.name}: whoever starts looks into the open, not at a wall`, () => {
  loadMap(map.id);
  for (const s of current.spawns) assert.ok(openAhead(s, lookFrom(s)) > 5, `${s}: ${openAhead(s, lookFrom(s)).toFixed(1)} m of room`);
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

test('mech bots find the way out of the glazing shed, whose only opening for them is in the roof', () => {
  loadMap('kiln');
  let total = 0;
  // Some need a second try, a Bastion now and then a minute: with fewer rounds the average itself is a matter of luck
  const rounds = 8;
  for (const suit of Array.from({ length: rounds }, () => CALLABLE).flat()) {
    const bots = new Bots({
      actors: () => [],
      ray: () => ({ t: 1 }),
      hurt: () => {}, shot: () => {}, launch: () => {}, slam: () => {}, field: () => {}, suitFx: () => {}, broke: () => {}, killed: () => {},
    });
    bots.setCount(1);
    const [b] = bots.list;
    for (const [x, z] of [[-18, 54], [-16, 60], [-10, 54]]) {
      Object.assign(b, { suit, armor: 200, energy: 100, flight: 'down', flying: false, flyAt: 0, path: [], repathAt: 0, goalUntil: 0 });
      b.pos.set(x, 0, z);
      b.vel.set(0, 0, 0);
      for (let i = 0; i < 60 * 60 && b.pos.y < 6 && b.pos.x < 14 && b.pos.x > -20 && b.pos.z > 52 && b.pos.z < 62; i++, total++) bots.update(1 / 60);
    }
  }
  const each = total / 60 / (rounds * CALLABLE.length * 3);
  assert.ok(each < 9, `${each.toFixed(1)} s each`);
});

test('jumping with the head against a ceiling does not push anyone through the floor', () => {
  // The warehouse gallery and the load under the crane in Kiln are exactly as high as a Bastion
  loadMap('kiln');
  for (const [x, y, z] of [[58, 5, -56], [22.6, 7.6, -22.1]]) {
    const p = v(x, y, z);
    assert.ok(roomAt(p, SIZES.bastion));
    const vel = v(0, 7, 0);
    for (let i = 0; i < 60; i++) {
      vel.y -= GRAVITY / 60;
      moveAndCollide(p, vel, 1 / 60, SIZES.bastion);
      assert.ok(p.y > y - 0.01, `fell from ${y} to ${p.y}`);
    }
  }
});

test('the air above the thin walls under the aqueduct is no shelter, and inside a store still is', () => {
  loadMap('kiln');
  for (const y of [3.4, 4.5, 7]) for (const x of [-12, -6.2, 14, 20.5]) assert.ok(mechOutside(new THREE.Vector3(x, y, 46)), `${x}, ${y}`);
  assert.ok(!mechOutside(new THREE.Vector3(49, 0, 15.5)));
  assert.ok(!mechOutside(new THREE.Vector3(0, 0, 22)));
});

test('people arriving together get different spawns', () => {
  for (const map of MAPS) {
    loadMap(map.id);
    const enemies = [v(map.spawns[0][0], map.spawns[0][2] ?? 0, map.spawns[0][1])];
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

for (const map of SUITED) test(`${map.name}: flying bots reach every perch, most of them at the first try`, () => {
  loadMap(map.id);
  let flights = 0;
  for (const perch of map.perches) {
    const goal = v(...perch);
    assert.ok(boxes.some((b) => Math.abs(b.max.y - goal.y) < 0.01 && goal.x > b.min.x && goal.x < b.max.x && goal.z > b.min.z && goal.z < b.max.z), `${perch} is not on anything`);
    const bots = new Bots({
      actors: () => [],
      ray: () => ({ t: 1 }),
      hurt: () => {}, shot: () => {}, launch: () => {}, slam: () => {}, field: () => {}, suitFx: () => {}, broke: () => {}, killed: () => {},
    });
    bots.setCount(1);
    const [b] = bots.list;
    const starts = map.places.filter((s) => s[1] === 0 && mechFits(v(...s)) && Math.hypot(s[0] - goal.x, s[2] - goal.z) < 60);
    let made = false;
    for (const [x, , z] of starts) {
      if (made) break;
      flights++;
      Object.assign(b, { suit: 'kestrel', armor: 120, energy: 100, flight: 'down', flying: false, flyAt: 0, path: [], repathAt: 0, goalUntil: Infinity });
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

for (const [id, list] of [['highbloom', ROUNDS], ['seedhall', LOOKERS]] as const) test(`${id}: carriers fly round roofs, trees and towers, never through them`, () => {
  loadMap(id);
  const hits = new Set<string>();
  list.forEach(({ at, whole }, i) => {
    for (let t = 0; t < whole; t += 0.1) {
      const [x, y, z] = at(t);
      // Rotors and frame; what hangs under it goes down to the lift on purpose
      for (const b of boxes) if (x + 1.5 > b.min.x && x - 1.5 < b.max.x && y + 0.3 > b.min.y && y - 0.2 < b.max.y && z + 1.5 > b.min.z && z - 1.5 < b.max.z) hits.add(`round ${i} at ${[x, y, z].map(Math.round)}: box ${b.min.toArray()} to ${b.max.toArray()}`);
    }
  });
  assert.deepEqual([...hits], []);
});

for (const id of ['highbloom', 'seedhall']) test(`${id}: everything that moves comes round to where it began and stays in one piece`, () => {
  const b = new Build();
  loadMap(id);
  current.built!.draw(b);
  const out = b.pieces.map(() => new THREE.Matrix4());
  assert.ok(out.length > 20);
  for (let t = 0; t < 400; t += 7.3) for (const m of b.pose(t, out)) assert.ok(m.elements.every(Number.isFinite));
});
