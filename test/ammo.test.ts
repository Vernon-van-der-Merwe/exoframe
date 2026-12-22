import test from 'node:test';
import assert from 'node:assert/strict';
import { beats, canFire, gunOf, lastRounds, newArms, rearm, roundsIn, spend, startReload, stopReload, swap, tickReload, type Arms } from '../src/ammo.ts';
import { PIERCER, SUITS, type SuitId } from '../src/suits.ts';

const fighter = (suit: SuitId = 'marine', suitT = 1): Arms => ({ ...newArms(), suit, suitT });
const { weapon: carbine } = SUITS.marine;

test('a magazine runs out, and a reload fills it after its full time', () => {
  const a = fighter();
  for (let i = carbine.mag; i > 0; i--) assert.ok(canFire(a) && spend(a) === i - 1);
  assert.ok(!canFire(a));
  assert.ok(startReload(a) && !startReload(a), 'starts once');
  const heard = [];
  let t = 0;
  for (; a.reloadT < 1; t += 1 / 60) heard.push(...tickReload(a, 1 / 60));
  assert.ok(Math.abs(t - carbine.reload) < 0.05, `${t}s`);
  assert.deepEqual(heard, ['out', 'in', 'ready']);
  assert.equal(roundsIn(a), carbine.mag);
  assert.ok(!startReload(a), 'nothing to do when full');
});

test('taking the hands off the gun loses the reload but no rounds', () => {
  const a = fighter();
  spend(a);
  startReload(a);
  tickReload(a, 1);
  stopReload(a);
  assert.ok(canFire(a));
  assert.equal(roundsIn(a), carbine.mag - 1);
});

test('each gun on foot keeps its own rounds, and suits cannot swap', () => {
  const a = fighter();
  spend(a);
  assert.ok(swap(a));
  assert.equal(gunOf(a), PIERCER);
  spend(a);
  startReload(a);
  assert.ok(swap(a), 'swapping works during a reload');
  assert.equal(roundsIn(a), carbine.mag - 1);
  swap(a);
  assert.equal(roundsIn(a), 0, 'the piercer is still empty');
  rearm(a);
  assert.deepEqual([gunOf(a), roundsIn(a)], [carbine, carbine.mag]);
  assert.ok(!swap(fighter('kestrel')));
});

test('while a suit locks on, the gun from before works until the gauntlets close, and nothing reloads', () => {
  const a = fighter('bastion', 0.2);
  a.held = 1;
  assert.equal(gunOf(a), PIERCER);
  spend(a);
  assert.ok(!startReload(a));
  a.suitT = 0.6;
  assert.equal(gunOf(a), SUITS.bastion.weapon);
  assert.equal(roundsIn(a), SUITS.bastion.weapon.mag);
});

test('others hear every beat of a reload once, even when updates are missed or a new one starts', () => {
  assert.deepEqual(beats(1, 0.05), []);
  assert.deepEqual(beats(0.05, 0.7), ['out', 'in']);
  assert.deepEqual(beats(0.7, 0.7), []);
  assert.deepEqual(beats(0.9, 0.3), ['out']);
});

test('only the last few rounds are counted down', () => {
  assert.deepEqual([5, 4, 1, 0].map((n) => lastRounds(n, carbine)), [0, 5, 2, 1]);
  assert.equal(lastRounds(0, PIERCER), 0);
});
