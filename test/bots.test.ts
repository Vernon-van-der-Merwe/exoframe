import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findPath } from '../src/nav.ts';
import { MAPS } from '../src/maps/index.ts';
import { boxes, inCore, loadMap, PH, PR } from '../src/world.ts';
import { simulate } from '../playtest/simulate.ts';
import { addField, blast, FIELD, fields, heavyAt, pelletDir, tickFields } from '../src/rules.ts';
import { PROJ, SUITS } from '../src/suits.ts';
import { Bots } from '../src/bots.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

for (const map of MAPS) test(`${map.name}: spawns are clear, and bots can walk from each to the core and every place`, () => {
  loadMap(map.id);
  assert.ok(map.spawns.length >= 8);
  assert.ok(map.core.spots.every((s) => inCore(v(...s))), 'core spots are in the core');
  const reach = (from: THREE.Vector3, goal: THREE.Vector3) => {
    const end = findPath(from, goal).at(-1)!;
    assert.ok(end.distanceTo(goal) < 1.5, `${from.toArray()} -> ${goal.toArray()} ended at ${end?.toArray()}`);
  };
  const [middle, ...spots] = map.core.spots.map((s) => v(...s));
  for (const goal of [...spots, ...map.places.map((s) => v(...s))]) reach(middle, goal);
  for (const [x, z] of map.spawns) {
    const blocked = boxes.some((b) => x + PR > b.min.x && x - PR < b.max.x && z + PR > b.min.z && z - PR < b.max.z && b.min.y < PH);
    assert.ok(!blocked, `spawn ${x},${z} is inside something`);
    reach(v(x, 0, z), middle);
  }
});

for (const map of MAPS) test(`${map.name}: a bot match is lively, and nobody gets stuck`, () => {
  loadMap(map.id);
  const r = simulate(4, 480);
  assert.ok(r.kills > 15, `kills ${r.kills}`);
  assert.ok(r.suits > 5, `suits ${r.suits}`);
  // How long the core is held swings a lot from match to match
  const core = r.core + simulate(4, 480).core + simulate(4, 480).core;
  assert.ok(core > 15, `core seconds in three matches ${core}`);
  assert.ok(r.bySuit.gyre.called === 0 || r.fields > 0, 'Gyre bots never set off their heavy ground');
  assert.ok(r.stuck < Math.max(3, r.moving * 0.1), `stuck ${r.stuck}/${r.moving}`);
});

test('a new host can take over bots where they were', () => {
  const { bots } = simulate(3, 20);
  const states = JSON.parse(JSON.stringify(bots.states()));
  bots.adopt(states);
  assert.deepEqual(bots.states().map((s) => [s.id, s.s.slice(0, 3), s.k, s.d]), states.map((s: (typeof states)[0]) => [s.id, s.s.slice(0, 3), s.k, s.d]));
});

test('heavy ground catches everyone but its owner, and runs out', () => {
  fields.length = 0;
  addField(v(10, 5, 0), 'a');
  assert.ok(heavyAt(v(14, 5, 0), 'b'));
  assert.ok(heavyAt(v(10, 5 + FIELD.height - 1, 0), 'b'), 'reaches flyers');
  assert.ok(!heavyAt(v(14, 5, 0), 'a'), 'not the owner');
  assert.ok(!heavyAt(v(10, 0, 0), 'b'), 'not the floor below');
  tickFields(FIELD.seconds + 0.1);
  assert.equal(fields.length, 0);
});

test('a lift charge throws people away from it, and other blasts do not push', () => {
  loadMap('kiln');
  // In the open, away from walls that would stop it
  const p = v(34, 0.05, -10);
  const at = (x: number) => v(p.x + x, 0, p.z);
  const hit = blast(3, p, at(2), false)!;
  assert.ok(hit.push!.x > 5 && hit.push!.y > 5 && Math.abs(hit.push!.z) < 0.01);
  assert.equal(blast(0, p, at(2), false)!.push, undefined);
  assert.equal(blast(3, p, at(PROJ[3].splash + 1), false), undefined);
});

test('the Shear cutter fires a level line', () => {
  const w = { ...SUITS.gyre.weapon, spread: 0 };
  const dirs = Array.from({ length: w.pellets }, (_, i) => pelletDir(v(0, 0, -1), w, i));
  assert.ok(dirs.every((d) => Math.abs(d.y) < 1e-6));
  assert.ok(dirs[0].x < -0.05 && dirs.at(-1)!.x > 0.05);
});

test('Kestrel bots fly on energy, and heavy ground keeps them down', () => {
  loadMap(MAPS[0].id);
  /** Seconds spent off the ground out of 30, with an enemy in plain sight. */
  const airtime = (heavy: boolean) => {
    const pos = v(38, 0, -30);
    const bots = new Bots({
      actors: () => [{ id: 'x', pos, dead: false, protected: false, cloaked: false, suit: 'marine', yaw: 0, armor01: 0 }],
      ray: () => ({ t: 1 }),
      hurt: () => {}, shot: () => {}, launch: () => {}, slam: () => {}, field: () => {}, suitFx: () => {}, broke: () => {}, killed: () => {},
    });
    bots.setCount(1);
    const [b] = bots.list;
    Object.assign(b, { suit: 'kestrel', armor: 120, cdE: 99 });
    b.pos.set(38, 0, -18);
    let air = 0;
    for (let i = 0; i < 1800; i++) {
      fields.length = 0;
      if (heavy) addField(b.pos.clone().setY(0), 'x');
      bots.update(1 / 60);
      assert.ok(b.energy > -2);
      if (!b.grounded) air++;
    }
    fields.length = 0;
    return air / 60;
  };
  const free = airtime(false);
  assert.ok(free > 8 && free < 28, `${free}s in the air`);
  assert.ok(airtime(true) < 1);
});
