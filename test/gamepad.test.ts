import assert from 'node:assert/strict';
import { test } from 'node:test';
import { printedOn, readPad, runStick, trim, watchAxes, type RawPad } from '../src/gamepad-map.ts';

const pad = (id: string, mapping: string, count: number, axes: number[], ...down: number[]): RawPad => ({
  id, mapping, axes, buttons: Array.from({ length: count }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
});
const read = (p: RawPad, android = false, swap = false) => readPad(p, watchAxes(p), android, swap);
const held = (p: RawPad, android = false, swap = false) => read(p, android, swap).buttons.flatMap((v, i) => (v ? [i] : []));

const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
const PRO2 = '8BitDo Pro 2 (Vendor: 2dc8 Product: 6003)';
const ULTIMATE = '8BitDo Ultimate 2C (Vendor: 2dc8 Product: 301b)';
const REST = [0, 0, 0, 0, 0, 0, 0, 0, 0, 9 / 7];

test('a controller the browser knows is taken as it is', () => {
  assert.deepEqual(held(pad(XBOX, 'standard', 17, [0, 0, 0, 0], 0, 7, 12)), [0, 7, 12]);
  assert.deepEqual(read(pad(XBOX, 'standard', 17, [0.1, 0.2, 0.3, 0.4])).right, [0.3, 0.4]);
});

test('an unknown controller on Android is in the standard order without saying so', () => {
  assert.deepEqual(held(pad('GameSir-G8', '', 17, [0, 0, 0, 0], 0, 7, 9, 13), true), [0, 7, 9, 13]);
  assert.deepEqual(read(pad('GameSir-G8', '', 16, [0, 0, 0.5, -0.5]), true).right, [0.5, -0.5]);
});

test('an 8BitDo outside Xbox mode: the same places, whichever way round the letters are printed', () => {
  // Shoulders, triggers, select, start and sticks
  assert.deepEqual(held(pad(ULTIMATE, '', 16, REST, 0, 3, 6, 7, 8, 9, 10, 11, 13, 14)), [0, 2, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(held(pad(PRO2, '', 16, REST, 0)), [1]);
  assert.deepEqual(held(pad(PRO2, '', 16, REST, 1, 4)), [0, 2]);
  assert.deepEqual(held(pad(PRO2, '', 16, REST, 0), false, true), [0]);
});

test('the direction pad as an axis', () => {
  const seen = watchAxes(pad(ULTIMATE, '', 16, REST));
  const at = (v: number) => readPad(pad(ULTIMATE, '', 16, [...REST.slice(0, 9), v]), seen, false, false).buttons.flatMap((b, i) => (b ? [i] : []));
  const step = (n: number) => -1 + (n * 2) / 7;
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((n) => at(step(n))), [[12], [12, 15], [15], [13, 15], [13], [13, 14], [14], [12, 14]]);
  assert.deepEqual(at(9 / 7), []);
  // Before it has ever been touched
  assert.deepEqual(held(pad(ULTIMATE, '', 16, Array(10).fill(0))), []);
});

test('the right stick is found by moving it', () => {
  const at = (axes: number[]) => pad(ULTIMATE, '', 16, axes);
  const seen = watchAxes(at(REST));
  for (const v of [-1, 1]) watchAxes(at([0, 0, 0, v, v, 0, 0, 0, 0, 9 / 7]), seen);
  assert.deepEqual(readPad(at([0, 0, 0, 0.5, -0.5, 0, 0, 0, 0, 9 / 7]), seen, false, false).right, [0.5, -0.5]);
  assert.deepEqual(read(at([0, 0, 0.5, 0, 0, -0.5, 0, 0, 0, 9 / 7])).right, [0.5, -0.5]);
});

test('names on the buttons', () => {
  assert.deepEqual([XBOX, PRO2, ULTIMATE, 'GameSir-G8', 'DualSense Wireless Controller', 'Pro Controller (Vendor: 057e Product: 2009)', 'USB Gamepad'].map(printedOn),
    ['xbox', 'nintendo', 'xbox', 'xbox', 'playstation', 'nintendo', 'plain']);
});

test('a stick has a slack middle and reaches full before its edge', () => {
  assert.deepEqual(trim([0.1, 0.05], 0.15), [0, 0, 0]);
  assert.deepEqual(trim([0, 0.97], 0.15), [0, 1, 1]);
  const [x, y] = trim([0.4, 0.4], 0.15);
  assert.ok(x > 0 && Math.abs(x - y) < 1e-9);
  // Running counts as flat out a little before that, and still slowly when pushed halfway
  const [rx, ry, far] = runStick([0.6, -0.62]);
  assert.ok(far === 1 && Math.abs(Math.hypot(rx, ry) - 1) < 1e-9 && ry < 0);
  assert.ok(runStick([0, 0.5])[2] < 0.5);
});
