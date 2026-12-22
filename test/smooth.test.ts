import test from 'node:test';
import assert from 'node:assert/strict';
import { smooth } from '../src/smooth.ts';

/** Someone moving as `path` says, sent 20 times a second with uneven delays, as a 60 fps screen shows them. */
function watch(path: (t: number) => number, seconds: number) {
  let t = 0;
  let sent: number[] | undefined;
  const read = smooth(() => sent, () => t);
  const mail: { due: number; s: number[] }[] = [];
  const shown: { t: number; x: number }[] = [];
  let x = 0;
  for (let i = 0; i < seconds * 60; i++) {
    t = i / 60;
    if (i % 3 === 0) mail.push({ due: t + 0.04 + ((i * 7) % 5) * 0.004, s: [path(t), 0, 0, 0, 0, 0, 0, Math.floor(t)] });
    while (mail.length && mail[0].due <= t) sent = mail.shift()!.s;
    const target = read();
    if (!target) continue;
    x = Math.abs(target[0] - x) > 20 ? target[0] : x + (target[0] - x) * (1 - Math.exp(-16 / 60));
    shown.push({ t, x });
  }
  return shown;
}

test('a fast flyer is seen moving evenly, close behind where it is', () => {
  const shown = watch((t) => t * 40, 3).filter((f) => f.t > 1);
  const steps = shown.slice(1).map((f, i) => (f.x - shown[i].x) * 60);
  assert.ok(Math.min(...steps) > 28 && Math.max(...steps) < 52, `${Math.min(...steps).toFixed(1)} to ${Math.max(...steps).toFixed(1)} m/s`);
  const behind = Math.max(...shown.map((f) => f.t * 40 - f.x));
  assert.ok(behind < 40 * 0.16, `${behind.toFixed(1)} m behind`);
});

test('stopping does not overshoot, and a respawn does not slide across the arena', () => {
  const stop = watch((t) => Math.min(t, 1.5) * 40, 3);
  assert.ok(Math.max(...stop.map((f) => f.x)) < 60.8, `${Math.max(...stop.map((f) => f.x))}`);
  assert.ok(Math.abs(stop.at(-1)!.x - 60) < 0.05);
  const gone = watch((t) => (t < 1 ? 0 : 80), 2);
  assert.ok(gone.every((f) => f.x < 1 || f.x > 79));
});
