import test from 'node:test';
import assert from 'node:assert/strict';
import { Watch } from '../src/pace.ts';

/** Tiers to go down after `secs` on a screen of `hz`, when the card only manages `card` pictures a second. */
function play(w: Watch, hz: number, card: number, secs: number, from = 0) {
  let down = 0;
  let owed = 0;
  for (let i = 0; i < hz * secs; i++) {
    owed = Math.min(2, owed + card / hz);
    const drew = owed >= 0.999;
    if (drew) owed -= 1;
    down += w.frame(from + (i * 1000) / hz, drew);
  }
  return down;
}

test('graphics stay as they are when the card keeps up', () => {
  assert.equal(play(new Watch(), 60, 60, 20), 0);
  assert.equal(play(new Watch(), 60, 57, 20), 0);
  // A fast screen asks for more than anyone needs
  assert.equal(play(new Watch(), 240, 120, 20), 0);
});

test('graphics go down when the card falls behind, faster when it is far behind', () => {
  assert.equal(play(new Watch(), 60, 40, 2.8), 1);
  assert.equal(play(new Watch(), 60, 15, 2.8), 2);
});

test('one slow second, or coming back to the page, changes nothing', () => {
  const w = new Watch();
  assert.equal(play(w, 60, 30, 1.6) + play(w, 60, 60, 5, 1600), 0);
  assert.equal(play(w, 60, 30, 1.6, 60000) + play(w, 60, 30, 1.6, 90000), 0);
});
