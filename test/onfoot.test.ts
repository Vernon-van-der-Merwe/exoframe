import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/maps/index.ts';
import { charge, heal, HEALTH, reward } from '../src/rules.ts';
import { loadMap } from '../src/world.ts';
import { simulate } from '../playtest/simulate.ts';

const foot = MAPS.find((m) => m.onFoot)!, suited = MAPS.find((m) => !m.onFoot)!;
const someone = (hp = 100) => ({ suit: 'marine' as const, charge: 0, hp });
/** Seconds of healing, at sixty steps a second. */
const rest = (who: { hp: number }, seconds: number, sinceHit: number, core: boolean) => {
  for (let i = 0; i < seconds * 60; i++) heal(who, sinceHit + i / 60, core, 1 / 60);
  return Math.round(who.hp);
};

test('nothing charges a suit where there are none, and everything does elsewhere', () => {
  const earn = () => {
    const who = someone();
    charge(who, 30);
    reward(who, 'kill');
    reward(who, 'broke');
    return who.charge;
  };
  loadMap(foot.id);
  assert.equal(earn(), 0);
  loadMap(suited.id);
  assert.ok(earn() > 30);
});

test('the core of an arena on foot heals at once and up to 150, which stays', () => {
  loadMap(foot.id);
  assert.equal(rest(someone(40), 2, 0, true), 40 + 2 * HEALTH.core);
  assert.equal(rest(someone(40), 30, 0, true), HEALTH.most);
  assert.equal(rest(someone(140), 30, 0, false), 140, 'it neither rises nor falls outside');
  assert.equal(rest(someone(40), 4, 0, false), 40, 'outside one waits first');
  assert.equal(rest(someone(40), 30, 0, false), HEALTH.full);
});

test('the core of any other arena gives no health', () => {
  loadMap(suited.id);
  assert.equal(rest(someone(40), 4, 0, true), 40);
  assert.equal(rest(someone(100), 30, 0, true), HEALTH.full);
});

test('bots in suits come out of them when the arena changes to one on foot', () => {
  loadMap(suited.id);
  const { bots } = simulate(3, 5);
  for (const b of bots.list) Object.assign(b, { suit: 'kestrel', armor: 50, charge: 60 });
  const states = structuredClone(bots.states());
  loadMap(foot.id);
  bots.adopt(states);
  assert.deepEqual(bots.list.map((b) => b.suit), ['marine', 'marine', 'marine']);
});
