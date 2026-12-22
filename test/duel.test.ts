import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { blast, CHARGE, chargeRate, INDOORS, isBehind, isHead, reward, scrapped, sheltered, shotHarm, soak, SPOT, WEAK } from '../src/rules.ts';
import { PIERCER, PROJ, SIZES, SUITS, SUIT_ORDER, type SuitId } from '../src/suits.ts';
import { mechFits, mechOutside } from '../src/nav.ts';
import { MAPS } from '../src/maps/index.ts';
import { current, loadMap, rayWorld, roomAt } from '../src/world.ts';
import { Bots, type Actor, type BotWorld } from '../src/bots.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mechs = SUIT_ORDER.filter((s) => s !== 'marine');
const who = (suit: SuitId, armor = SUITS[suit].armor, suitT = 1, hp = 100) => ({ suit, armor, suitT, hp });

test('the weak spot is behind a suit, whichever way it faces, and not beside it', () => {
  // Facing 0 looks along -z, so +z is behind
  assert.ok(isBehind(0, v(0, 0, 0), v(0, 0, 5)));
  assert.ok(!isBehind(0, v(0, 0, 0), v(0, 0, -5)));
  assert.ok(!isBehind(0, v(0, 0, 0), v(5, 0, 0)) && !isBehind(0, v(0, 0, 0), v(-5, 0, 0)));
  assert.ok(isBehind(Math.PI / 2, v(3, 0, 3), v(9, 4, 3)), 'height makes no difference');
  const [front, back] = [shotHarm(PIERCER, 1, false), shotHarm(PIERCER, 1, true)];
  assert.equal(back.suit, Math.round(PIERCER.vsSuit * WEAK));
  assert.equal(front.foot, back.foot, 'people have no weak spot');
});

test('armour takes the damage meant for suits, and health the damage meant for people', () => {
  const harm = { foot: 20, suit: 50 };
  const mech = who('kestrel');
  assert.equal(soak(mech, harm), 'held');
  assert.deepEqual([mech.armor, mech.hp], [SUITS.kestrel.armor - 50, 100]);
  const foot = who('marine', 0);
  soak(foot, harm);
  assert.equal(foot.hp, 80);
  assert.equal(soak(who('marine', 0, 1, 20), harm), 'died');
  // The last hit on a suit does not go through to whoever is in it
  const thin = who('wraith', 1);
  assert.equal(soak(thin, harm), 'broke');
  assert.equal(thin.hp, 100);
  const shielded = who('bastion');
  soak(shielded, harm, 0.4);
  assert.equal(shielded.armor, SUITS.bastion.armor - 20);
});

test('half in a suit, the pieces that are on stop what they can', () => {
  const half = who('gyre', 25, 0.4);
  assert.equal(soak(half, { foot: 20, suit: 50 }), 'held');
  assert.deepEqual([half.armor, half.hp], [0, 90]);
  assert.equal(soak(who('gyre', 0, 0.1, 20), { foot: 20, suit: 50 }), 'died');
});

test('a suit is answered within 20 seconds one against one, and slower the fewer enemies wear one', () => {
  assert.ok(100 / chargeRate(false, 0, 1) > 60, 'waiting around is no way to get a suit');
  const alone = 100 / chargeRate(false, 1, 1);
  assert.ok(alone > 12 && alone < 20, `${alone} s`);
  const rates = [0, 1, 2, 4].map((n) => chargeRate(false, n, 4));
  assert.ok(rates.every((r, i) => !i || r > rates[i - 1]));
  assert.equal(chargeRate(false, 0, 0), CHARGE.slow, 'nobody else here');
  assert.equal(chargeRate(true, 1, 1) - chargeRate(false, 1, 1), CHARGE.core - CHARGE.slow);
});

test('breaking a suit pays, hunting people from inside one hardly does, and saved charge has a limit', () => {
  const foot = { suit: 'marine' as SuitId, charge: 0 };
  reward(foot, 'broke');
  assert.ok(foot.charge >= 30 && foot.charge < 50);
  for (let i = 0; i < 5; i++) reward(foot, 'kill');
  assert.equal(foot.charge, 100);
  const mech = { suit: 'bastion' as SuitId, charge: 0 };
  reward(mech, 'kill');
  assert.ok(mech.charge <= 5);
  for (let i = 0; i < 9; i++) reward(mech, 'broke');
  assert.equal(mech.charge, CHARGE.saved);
  assert.equal(scrapped({ suit: 'bastion', charge: 0, armor: SUITS.bastion.armor }), CHARGE.scrap);
  assert.equal(scrapped({ suit: 'bastion', charge: 20, armor: 0 }), 20);
  assert.equal(scrapped({ suit: 'bastion', charge: 60, armor: SUITS.bastion.armor }), CHARGE.saved, 'never enough for the next suit at once');
});

test('no suit weapon is better against people than against suits, and the piercer breaks any suit in 4 to 6 hits, and in 3 or 4 from behind', () => {
  for (const s of mechs) {
    assert.ok(SUITS[s].weapon.vsSuit > SUITS[s].weapon.damage, s);
    const [front, back] = [false, true].map((b) => Math.ceil(SUITS[s].armor / shotHarm(PIERCER, 1, b).suit));
    assert.ok(front >= 4 && front <= 6 && back >= 3 && back <= 4, `${s}: ${front} and ${back}`);
  }
});

for (const map of MAPS)
  test(`${map.name}: walls stop explosions, and rockets do little to people indoors`, () => {
    loadMap(map.id);
    const inside = map.places.map((p) => v(...p)).filter((p) => roomAt(p) && sheltered(p));
    const outside = map.places.map((p) => v(...p)).filter((p) => mechFits(p) && mechOutside(p));
    assert.ok(inside.length > 2 && outside.length > 2);
    for (const p of inside) {
      const hit = blast(0, p.clone().setY(p.y + 0.9), p, false)!;
      assert.equal(hit.foot, Math.round(PROJ[0].damage * INDOORS));
      const frag = blast(2, p.clone().setY(p.y + 0.9), p, false)!;
      assert.equal(frag.foot, PROJ[2].damage, 'grenades are thrown by hand, and work anywhere');
      // Right behind the nearest wall
      for (let a = 0; a < 6.28; a += 0.4) {
        const d = v(Math.cos(a), 0, Math.sin(a));
        const wall = rayWorld(p.clone().setY(p.y + 1), d);
        if (wall > 3) continue;
        const past = p.clone().setY(p.y + 1).addScaledVector(d, wall + 0.9);
        const clear = [0.3, 0.9, 1.6].some((h) => {
          const way = p.clone().setY(p.y + h).sub(past);
          const far = way.length();
          return rayWorld(past, way.normalize()) > far - 0.05;
        });
        assert.equal(!!blast(0, past, p, false), clear && past.distanceTo(p.clone().setY(Math.max(p.y + 0.9, Math.min(p.y + 0.9, past.y)))) < PROJ[0].splash);
      }
    }
    for (const p of outside) assert.equal(blast(0, p.clone().setY(p.y + 0.9), p, false)!.foot, PROJ[0].damage);
  });

test('no suit can be called anywhere on the floor of the Kiln core', () => {
  loadMap('kiln');
  const { x, z, half, floor } = current.core;
  for (let dx = -half; dx <= half; dx += 0.25)
    for (let dz = -half; dz <= half; dz += 0.25) assert.ok(!mechOutside(v(x + dx, floor, z + dz)), `${x + dx}, ${z + dz}`);
});

test('high ground under a roof is no shelter where mechs can fly to it', () => {
  // A hangar gallery and a container in there, the block under the gate's bridge, and a stack in the warehouse
  for (const [map, ...spots] of [['tower', v(55, 5, 69.5), v(72, 2.7, 62), v(-5, 2.6, 60.75)], ['kiln', v(40.4, 3, -42.7)]] as [string, ...THREE.Vector3[]][]) {
    loadMap(map);
    for (const p of spots) {
      assert.ok(roomAt(p, SIZES.bastion), `${map} ${p.toArray()} has room`);
      assert.ok(!sheltered(p), `${map} ${p.toArray()} counts as indoors`);
    }
  }
});

/** One bot and one enemy standing still in the open on Tower. */
function meet(enemy: Partial<Actor>, seconds: number, each: (bots: Bots) => void) {
  loadMap('tower');
  const other = { id: 'x', pos: v(42, 0, -6), yaw: 0, suit: 'marine', suitT: 1, armor01: 1, dead: false, protected: false, cloaked: false, ...enemy } as Actor;
  const bots: Bots = new Bots({
    actors: () => [other, ...bots.list.map((b) => ({ ...b, armor01: 1, protected: false, cloaked: false }) as unknown as Actor)],
    ray: (o: THREE.Vector3, d: THREE.Vector3, far: number) => ({ t: Math.min(far, rayWorld(o, d)) }),
    ...Object.fromEntries(['hurt', 'shot', 'launch', 'field', 'slam', 'suitFx', 'killed', 'broke'].map((k) => [k, () => {}])),
  } as unknown as BotWorld);
  bots.setCount(1);
  bots.list[0].pos.set(42, 0, 8);
  bots.list[0].yaw = 0;
  for (let i = 0; i < seconds * 60; i++) (bots.update(1 / 60), each(bots));
}

test('a bot on its way to the core keeps going while it reloads, and only hides when it is hurt', () => {
  for (const hp of [100, 50]) {
    let hid = 0;
    let t = 0;
    meet({ suit: 'bastion' }, 3, ({ list: [b] }) => {
      b.goal.set(...current.core.spots[0]);
      b.goalUntil = 1e9;
      Object.assign(b, { hp, hurtAt: 1e9, held: 1, ammo: { Piercer: 0 } });
      if (t++ > 60 && b.hiding) hid++;
    });
    assert.equal(hid > 0, hp < 60, `${hp} health: hid for ${hid} frames`);
  }
});

test('a cloak hides a suit from everyone but a Kestrel close by', () => {
  const seen = (suit: SuitId, far: number) => {
    let found = false;
    meet({ suit: 'wraith', cloaked: true, pos: v(42, 0, 8 - far) }, 0.3, ({ list: [b] }) => {
      Object.assign(b, { suit, suitT: 1, armor: SUITS[suit].armor });
      b.pos.set(42, 0, 8);
      b.vel.set(0, 0, 0);
      found ||= b.target === 'x';
    });
    return found;
  };
  assert.ok(seen('kestrel', SPOT - 2));
  assert.ok(!seen('kestrel', SPOT + 3));
  for (const suit of ['marine', 'bastion', 'wraith', 'gyre'] as const) assert.ok(!seen(suit, SPOT - 2), suit);
});

test('a Bastion bot keeps Fortify for when its suit is on', () => {
  for (const suitT of [0.5, 1])
    meet({ dead: true }, 1 / 60, (bots) => {
      const [b] = bots.list;
      Object.assign(b, { suit: 'bastion', suitT, armor: 100, cdE: 0, protT: 0 });
      bots.damage(b.id, { foot: 5, suit: 5 }, 'x');
      assert.equal(b.fortT > 0, suitT === 1, `at ${suitT}`);
    });
});

test('a bot with a full charge leaves a building to call its suit, even while it is after someone', () => {
  let late = 0;
  for (let i = 0; i < 6; i++) {
    let at = 0;
    let t = 0;
    // The enemy is on the other side of the wall
    meet({ pos: v(65, 0, 24) }, 25, ({ list: [b] }) => {
      if (!t++) b.pos.set(65, 7, 0);
      if (b.suit === 'marine') b.charge = 100;
      else at ||= t / 60;
      b.lastSeen.set(74, 7, 9);
      b.huntUntil = 1e9;
    });
    if (!at || at > 15) late++;
  }
  assert.ok(late < 2, `${late} of 6 took over 15 s`);
});

test('bots take the piercer to a suit and the carbine to people, and get out of sight to reload', () => {
  const held = { bastion: 0, marine: 0 };
  let hid = 0;
  for (const suit of ['bastion', 'marine'] as const)
    meet({ suit }, 6, ({ list: [b] }) => {
      held[suit] += b.held;
      if (b.hiding) hid++;
    });
  assert.ok(held.bastion > 200, `${held.bastion}`);
  assert.equal(held.marine, 0);
  assert.ok(hid > 30, `${hid}`);
});

test('a shot to the head hurts more with a precise gun, only on foot, and lower on someone sliding', () => {
  const gun = SUITS.marine.weapon;
  assert.ok(shotHarm(gun, 1, false, 1).foot > gun.damage * 1.4);
  assert.equal(shotHarm(gun, 1, false, 1).suit, gun.vsSuit);
  assert.equal(shotHarm(SUITS.wraith.weapon, 9, false, 9).foot, SUITS.wraith.weapon.damage * 9, 'a wide shot has no aim to reward');
  const at = (suit: SuitId, y: number, tall = 1) => isHead({ suit, pos: v(0, 2, 0) }, 2 + y, tall);
  assert.ok(at('marine', 1.65) && !at('marine', 1.3) && at('marine', 1.2, 0.7) && !at('kestrel', 2.9));
});

test('a bot follows a steady runner, and a sudden turn throws it off for a moment', () => {
  const runner = { id: 'x', pos: v(0, 0, 0) } as Actor;
  const bots = new Bots({ actors: () => [runner] } as unknown as BotWorld);
  const seen = () => (bots as unknown as { track(a: Actor, late: number): THREE.Vector3[] }).track(runner, 0.12)[0].distanceTo(runner.pos);
  const run = (x: number, z: number, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      runner.pos.x += x / 60;
      runner.pos.z += z / 60;
      bots.update(1 / 60);
    }
  };
  run(12, 0, 1);
  assert.ok(seen() < 0.05, 'straight on');
  run(0, 30, 0.1);
  assert.ok(seen() > 1.5, 'just after a dash');
  run(0, 12, 0.5);
  assert.ok(seen() < 0.05, 'and it catches up');
  runner.pos.set(50, 0, 50);
  bots.update(1 / 60);
  assert.ok(seen() < 0.05, 'a respawn is no movement');
});
