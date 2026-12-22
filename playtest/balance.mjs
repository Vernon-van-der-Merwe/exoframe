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
  const all = { rounds: [] };
  for (let i = 0; i < runs; i++) {
    const { bySuit, bots, ...stats } = simulate(count, 480, level);
    add(sum, bySuit);
    for (const k in stats) all[k] = (all[k] ?? 0) + stats[k];
    const [first, second] = bots.list.map((b) => b.k).sort((a, b) => b - a);
    all.rounds.push([first, second]);
  }
  parentPort.postMessage([sum, all]);
} else {
  const [runs = 24, count = 5, level = 1] = process.argv.slice(2, 5).map(Number);
  const map = process.argv[5] ?? 'tower';
  const threads = Math.min(4, runs);
  const share = Math.ceil(runs / threads);
  const sum = zero();
  const all = { rounds: [] };
  await Promise.all(
    Array.from({ length: threads }, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { runs: share, count, level, map } });
      return new Promise((done, fail) => worker.on('error', fail).on('message', ([part, stats]) => {
        add(sum, part);
        for (const k in stats) all[k] = k === 'rounds' ? all[k].concat(stats[k]) : (all[k] ?? 0) + stats[k];
        done();
      }));
    }),
  );
  const matches = share * threads;
  console.log(`${matches} matches of 8 minutes on ${map}, ${count} bots, difficulty ${level}`);
  const per = (list, what) => {
    const s = list.map((x) => sum[x]).reduce((a, b) => ({ [what]: a[what] + b[what], seconds: a.seconds + b.seconds }));
    return (s[what] / s.seconds) * 60;
  };
  const suits = SUIT_ORDER.slice(1);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
  const breaks = all.bySuits + all.byFoot;
  console.log(`a suit kills ${(per(suits, 'kills') / per(['marine'], 'kills')).toFixed(2)} times as fast as someone on foot`);
  console.log(`suits broken by people on foot: ${pct(all.byFoot, breaks)} of ${breaks}. With another suit out, by suits: ${pct(all.answeredBySuits, all.answered)}`);
  console.log(`time spent in a suit: ${pct(all.suited, all.lived)}, hits on suits from behind: ${pct(all.back, all.hitsOnSuits)}, kills by whoever got the last one: ${pct(all.again, all.kills)}`);
  console.log(`winner ${(all.rounds.reduce((n, [a]) => n + a, 0) / matches).toFixed(1)} kills, second ${(all.rounds.reduce((n, [, b]) => n + b, 0) / matches).toFixed(1)}`);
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
