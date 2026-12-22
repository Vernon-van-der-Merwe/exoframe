import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelFor, type Scene } from '../src/sound/music.ts';
import { RECIPES } from '../src/sound/recipes.ts';
import { loudness, RATE } from '../src/sound/synth.ts';

const scene = (s: Partial<Scene> = {}): Scene => ({ menu: false, phase: 'play', heat: 0, progress: 0, final: false, ...s });

test('music is calm on the menu, builds with the fighting and lifts at the end', () => {
  assert.equal(levelFor(scene({ menu: true, heat: 1, final: true })), 0);
  assert.equal(levelFor(scene({ phase: 'end', heat: 1 })), 0);
  assert.equal(levelFor(scene()), 1);
  assert.equal(levelFor(scene({ heat: 0.3 })), 2);
  assert.equal(levelFor(scene({ heat: 0.8 })), 3);
  assert.equal(levelFor(scene({ final: true })), 4);
  assert.ok(levelFor(scene({ heat: 0.4, progress: 1 })) > levelFor(scene({ heat: 0.4 })), 'the same action counts for more later on');
});

test('weapons, projectiles and suits added later still have a sound', () => {
  for (const name of ['shot', 'launch', 'ability']) assert.ok(RECIPES[`${name}:default`], name);
  for (const size of [0, 1, 2]) assert.ok(RECIPES[`step:${size}`] && RECIPES[`land:${size}`]);
});

test('the loudness meter agrees with the broadcast standard', () => {
  // A full-scale 997 Hz tone in one channel reads -3.01
  const tone = Float32Array.from({ length: RATE }, (_, i) => Math.sin((2 * Math.PI * 997 * i) / RATE));
  assert.ok(Math.abs(loudness(tone) + 3.01) < 0.15, String(loudness(tone)));
});
