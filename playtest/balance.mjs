// Bot matches with no graphics, to compare the suits:  node playtest/balance.mjs [runs] [bots] [difficulty 0-2] [map]
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { simulate } from './simulate.ts';
import { SUIT_ORDER } from '../src/suits.ts';
import { loadMap } from '../src/world.ts';

const zero = () => Object.fromEntries(SUIT_ORDER.map((s) => [s, { kills: 0, damage: 0, seconds: 0, taken: 0, called: 0 }]));
const add = (to, from) => {
  for (const s of SUIT_ORDER) for (const k in to[s]) to[s][k] += from[s][k];
};

if (!isMainThread) {
  const { runs, count, level, map } = workerData;
  loadMap(map);
  const sum = zero();
  for (let i = 0; i < runs; i++) add(sum, simulate(count, 480, level).bySuit);
  parentPort.postMessage(sum);
} else {
  const [runs = 24, count = 5, level = 1] = process.argv.slice(2, 5).map(Number);
  const map = process.argv[5] ?? 'tower';
  const threads = Math.min(4, runs);
  const share = Math.ceil(runs / threads);
  const sum = zero();
  await Promise.all(
    Array.from({ length: threads }, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { runs: share, count, level, map } });
      return new Promise((done, fail) => worker.on('error', fail).on('message', (part) => done(add(sum, part))));
    }),
  );
  const matches = share * threads;
  console.log(`${matches} matches of 8 minutes on ${map}, ${count} bots, difficulty ${level}`);
  console.table(
    Object.fromEntries(
      SUIT_ORDER.map((s) => {
        const { kills, damage, seconds, taken, called } = sum[s];
        const minutes = seconds / 60;
        return [
          s,
          {
            'kills per match': +(kills / matches).toFixed(1),
            'kills per minute': +(kills / minutes).toFixed(2),
            'kills per suit': called ? +(kills / called).toFixed(2) : '',
            'damage per minute': Math.round(damage / minutes),
            'hit for per minute': Math.round(taken / minutes),
            'seconds per suit': called ? +(seconds / called).toFixed(1) : '',
            called,
          },
        ];
      }),
    ),
  );
}
