import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULT_RULES as R, newMatch, stepMatch } from '../src/match.ts';
import { current, moveAndCollide, pickSpawn, rayWorld } from '../src/world.ts';

const p = (id: string, kills = 0, ready = false) => ({ id, kills, ready });

test('warm-up waits for a second player', () => {
  let m = stepMatch(newMatch(), [p('a')], 1, R);
  assert.equal(m.phase, 'warmup');
  m = stepMatch(m, [p('a'), p('b')], 1, R);
  assert.deepEqual([m.phase, m.n, m.left], ['play', 1, R.seconds]);
});

test('reaching the kill limit wins and is tallied', () => {
  const m = stepMatch({ ...newMatch(), n: 1, phase: 'play', left: 100 }, [p('a', 3), p('b', R.kills)], 1, R);
  assert.deepEqual([m.phase, m.win, m.wins.b], ['end', 'b', 1]);
});

test('a tie at time up plays on until someone leads', () => {
  let m = stepMatch({ ...newMatch(), n: 1, phase: 'play', left: 0.5 }, [p('a', 4), p('b', 4)], 1, R);
  assert.deepEqual([m.phase, m.left], ['play', 0]);
  m = stepMatch(m, [p('a', 5), p('b', 4)], 1, R);
  assert.deepEqual([m.phase, m.win], ['end', 'a']);
});

test('rematch needs everyone, or the countdown', () => {
  const end = { ...newMatch(), n: 1, phase: 'end' as const, left: 10, wins: { a: 1 } };
  assert.equal(stepMatch(end, [p('a', 0, true), p('b')], 1, R).phase, 'end');
  const next = stepMatch(end, [p('a', 0, true), p('b', 0, true)], 1, R);
  assert.deepEqual([next.phase, next.n, next.wins.a], ['play', 2, 1]);
  assert.equal(stepMatch(end, [p('a'), p('b')], 11, R).phase, 'play');
  assert.equal(stepMatch(end, [p('a')], 11, R).phase, 'warmup');
});

test('a player leaving drops back to warm-up', () => {
  assert.equal(stepMatch({ ...newMatch(), n: 1, phase: 'play', left: 50 }, [p('a', 9)], 1, R).phase, 'warmup');
});

test('nobody can fly out over the walls', () => {
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) {
    const pos = new THREE.Vector3((current.half - 3) * x, current.ceiling - 5, (current.half - 3) * z);
    for (let i = 0; i < 300; i++) moveAndCollide(pos, new THREE.Vector3(x * 20, 0, z * 20), 1 / 60);
    assert.ok(Math.abs(pos.x) < current.half && Math.abs(pos.z) < current.half, pos.toArray().join());
  }
});

test('spawns are out of sight of enemies, not on top of them, and not at the far end of the arena', () => {
  for (const place of current.places) {
    const enemy = new THREE.Vector3(...place);
    for (let i = 0; i < 20; i++) {
      const [x, z] = pickSpawn([enemy]);
      const far = Math.hypot(x - enemy.x, z - enemy.z);
      assert.ok(far > 18 && far < 90, `${far} m from an enemy at ${place}`);
      const eye = new THREE.Vector3(x, 1.6, z);
      const way = enemy.clone().setY(enemy.y + 1.5).sub(eye);
      const d = way.length();
      assert.ok(rayWorld(eye, way.normalize()) < d, `${x},${z} is in sight of ${place}`);
    }
  }
  assert.ok(current.spawns.includes(pickSpawn([])));
});
