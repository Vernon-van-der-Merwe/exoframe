import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Bots, type BotWorld } from '../src/bots.ts';
import { findPath } from '../src/nav.ts';
import { HITBOX, PROJ, SUIT_ORDER } from '../src/suits.ts';
import { MAPS } from '../src/maps/index.ts';
import { boxes, current, inCore, loadMap, PH, PR, rayBox, rayWorld } from '../src/world.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

for (const map of MAPS) test(`${map.name}: spawns are clear, and bots can walk from each to the core and every place`, () => {
  loadMap(map.id);
  assert.ok(map.spawns.length >= 8);
  assert.ok(map.core.spots.every((s) => inCore(v(...s))), 'core spots are in the core');
  const goals = [...map.core.spots, ...map.places].map((s) => v(...s));
  for (const [x, z] of map.spawns) {
    const blocked = boxes.some((b) => x + PR > b.min.x && x - PR < b.max.x && z + PR > b.min.z && z - PR < b.max.z && b.min.y < PH);
    assert.ok(!blocked, `spawn ${x},${z} is inside something`);
    for (const goal of goals) {
      const path = findPath(v(x, 0, z), goal);
      const end = path.at(-1)!;
      assert.ok(end.distanceTo(goal) < 1.5, `${x},${z} -> ${goal.toArray()} ended at ${end?.toArray()}`);
    }
  }
});

/** Plays bots against each other with no graphics or network. */
export function simulate(count: number, seconds: number, level = 1) {
  const kills = new Map<string, number>();
  const stats = { kills: 0, selfKills: 0, suits: 0, core: 0, stuck: 0, moving: 0, maxStep: 0 };
  const rockets: { p: THREE.Vector3; v: THREE.Vector3; kind: number; owner: string; life: number }[] = [];
  const actors = () => bots.list.map((b) => ({ id: b.id, pos: b.pos, dead: b.dead, protected: b.protT > 0, cloaked: b.cloakT > 0 }));
  const ray: BotWorld['ray'] = (o, d, max, skip) => {
    let t = Math.min(max, rayWorld(o, d));
    let id: string | undefined;
    for (const b of bots.list) {
      if (b.dead || b.id === skip) continue;
      const [w, h] = HITBOX[b.suit];
      const p = b.pos;
      const hit = rayBox(o, d, p.x - w, p.y, p.z - w, p.x + w, p.y + h, p.z + w);
      if (hit < t) [t, id] = [hit, b.id];
    }
    return { t, id };
  };
  const bots = new Bots({
    actors,
    ray,
    hurt: (id, dmg, from) => bots.damage(id, dmg, from),
    shot: () => {},
    launch: (o, d, kind, owner) => rockets.push({ p: o.clone(), v: d.clone().multiplyScalar(PROJ[kind].speed), kind, owner, life: 4 }),
    suitFx: (_p, kind) => { if (kind === 'drop') stats.suits++; },
    killed: (k, victim) => {
      if (k === victim) stats.selfKills++;
      else { stats.kills++; bots.credit(k); const s = bots.list.find((b) => b.id === k)?.suit ?? '?'; kills.set(s, (kills.get(s) ?? 0) + 1); }
    },
  });
  bots.level = level;
  bots.setCount(count);
  const dt = 1 / 60;
  const mark = new Map(bots.list.map((b) => [b.id, b.pos.clone()]));
  for (let i = 0; i < seconds * 60; i++) {
    const t = performance.now();
    bots.update(dt);
    stats.maxStep = Math.max(stats.maxStep, performance.now() - t);
    for (let r = rockets.length - 1; r >= 0; r--) {
      const k = rockets[r];
      const P = PROJ[k.kind];
      k.v.y -= P.gravity * dt;
      const step = k.v.length() * dt;
      const d = k.v.clone().normalize();
      const hit = ray(k.p, d, step, k.owner);
      k.p.addScaledVector(d, hit.t);
      if (hit.t >= step && (k.life -= dt) > 0) continue;
      for (const b of bots.list) {
        const dist = b.pos.clone().setY(b.pos.y + 0.9).distanceTo(k.p);
        if (dist < P.splash) bots.damage(b.id, Math.round(P.damage * (1 - 0.6 * (dist / P.splash)) * (b.id === k.owner ? 0.4 : 1)), k.owner);
      }
      rockets.splice(r, 1);
    }
    for (const b of bots.list) {
      assert.ok(Math.abs(b.pos.x) < current.half && Math.abs(b.pos.z) < current.half && Number.isFinite(b.pos.y), 'bot left the arena');
      if (inCore(b.pos)) stats.core++;
    }
    if (i % 180 === 179) {
      for (const b of bots.list) {
        if (!b.dead && !b.target && b.path.length) { stats.moving++; if (mark.get(b.id)!.distanceTo(b.pos) < 1) stats.stuck++; }
        mark.set(b.id, b.pos.clone());
      }
    }
  }
  return { ...stats, core: Math.round(stats.core / 60), bySuit: Object.fromEntries(SUIT_ORDER.map((s) => [s, kills.get(s) ?? 0])), bots };
}

for (const map of MAPS) test(`${map.name}: a bot match is lively, and nobody gets stuck`, () => {
  loadMap(map.id);
  const r = simulate(4, 480);
  assert.ok(r.kills > 15, `kills ${r.kills}`);
  assert.ok(r.suits > 5, `suits ${r.suits}`);
  assert.ok(r.core > 5, `core seconds ${r.core}`);
  assert.ok(r.stuck < Math.max(3, r.moving * 0.1), `stuck ${r.stuck}/${r.moving}`);
});

test('a new host can take over bots where they were', () => {
  const { bots } = simulate(3, 20);
  const states = JSON.parse(JSON.stringify(bots.states()));
  bots.adopt(states);
  assert.deepEqual(bots.states().map((s) => [s.id, s.s.slice(0, 3), s.k, s.d]), states.map((s: (typeof states)[0]) => [s.id, s.s.slice(0, 3), s.k, s.d]));
});
