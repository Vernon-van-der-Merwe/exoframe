// Bot matches with no graphics, to compare suits and guns and see how a match flows:
//   node playtest/balance.mjs [runs] [bots] [difficulty 0-2] [map] [short|line] [number=value ...]
// A number to try without editing files: PIERCER.vsSuit=80 SUITS.kestrel.armor=300 CHARGE.answer=6 PROJ.0.vsSuit=100 SKILL.1.err=0.05
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { simulate } from './simulate.ts';
import * as numbers from '../src/suits.ts';
import * as rules from '../src/rules.ts';
import { SKILL } from '../src/bots.ts';
import { loadMap } from '../src/world.ts';

const { SUIT_ORDER } = numbers;
const change = (text) => {
  const [where, value] = text.split('=');
  const path = where.split('.');
  const last = path.pop();
  const at = path.reduce((o, k) => o?.[k], { ...numbers, ...rules, SKILL });
  if (typeof at?.[last] !== 'number' || !Number.isFinite(+value)) throw new Error(`no number called ${where}`);
  at[last] = +value;
};

/** Adds one match, or one thread's matches, to a total: numbers are summed and lists joined, at any depth. */
const add = (to, from) => {
  for (const k in from) {
    if (Array.isArray(from[k])) to[k] = (to[k] ?? []).concat(from[k]);
    else if (typeof from[k] === 'object') to[k] = add(to[k] ?? {}, from[k]);
    else to[k] = (to[k] ?? 0) + from[k];
  }
  return to;
};

if (!isMainThread) {
  const { runs, count, level, map, changes } = workerData;
  changes.forEach(change);
  loadMap(map);
  const all = {};
  for (let i = 0; i < runs; i++) {
    const { bots, log, ...stats } = simulate(count, 480, level);
    const [first, second] = bots.list.map((b) => b.k).sort((a, b) => b - a);
    const { won, ...rest } = log;
    add(all, { ...stats, ...rest, rounds: [[first, second]], won: [won] });
  }
  parentPort.postMessage(all);
} else {
  const [runs = 24, count = 5, level = 1] = process.argv.slice(2, 5).map(Number);
  const map = process.argv[5] ?? 'tower';
  const more = process.argv.slice(6);
  const short = more.includes('short');
  const changes = more.filter((a) => a.includes('='));
  changes.forEach(change);
  const threads = Math.min(4, runs);
  const share = Math.ceil(runs / threads);
  const all = {};
  await Promise.all(
    Array.from({ length: threads }, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { runs: share, count, level, map, changes } });
      return new Promise((done, fail) => worker.on('error', fail).on('message', (part) => (add(all, part), done())));
    }),
  );
  const sum = all.bySuit;
  const matches = share * threads;
  const r1 = (n) => +n.toFixed(1);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
  /** The middle value, and in brackets those a tenth and nine tenths of the way up. */
  const mid = (list) => {
    if (!list.length) return '-';
    const s = [...list].sort((a, b) => a - b);
    const at = (k) => r1(s[Math.floor((s.length - 1) * k)]);
    return `${at(0.5)} (${at(0.1)} to ${at(0.9)})`;
  };
  const per = (list, what) => (list.reduce((n, x) => n + sum[x][what], 0) / list.reduce((n, x) => n + sum[x].seconds, 0)) * 60;
  const suits = SUIT_ORDER.slice(1);
  const breaks = all.bySuits + all.byFoot;
  if (more.includes('line')) {
    // One row to compare many tries
    const half = (list) => r1([...list].sort((a, b) => a - b)[list.length >> 1] ?? 0);
    const { broken, deaths } = all;
    console.log(changes.join(' ') || 'as it is');
    console.log(
      `  x${(per(suits, 'kills') / per(['marine'], 'kills')).toFixed(2)} | suited ${pct(all.suited, all.lived)} worn ${half(broken.map((x) => x.worn))} fight ${half(broken.map((x) => x.seconds))} by ${r1(broken.reduce((n, x) => n + x.by, 0) / broken.length)}, foot ${pct(broken.reduce((n, x) => n + x.onFoot, 0), broken.length)}, killed someone ${pct(broken.filter((x) => x.kills).length, broken.length)} | first ${half(all.first)} next ${half(all.gaps)}, each ${r1(all.suits / matches / count)} | foot fights ${half(deaths.map((x) => x.seconds))} | kills ${r1(all.kills / matches)}, best ${r1(all.rounds.reduce((n, [a]) => n + a, 0) / matches)}, 15 at ${half(all.won.filter(Boolean).map((x) => x / 60))} | core ${r1(all.core / matches)} | per minute ${SUIT_ORDER.map((s) => `${s.slice(0, 1)} ${((sum[s].kills / sum[s].seconds) * 60).toFixed(2)}`).join(' ')} | worn ${suits.map((s) => `${s.slice(0, 1)} ${r1(sum[s].seconds / sum[s].called)}`).join(' ')}`,
    );
    process.exit();
  }
  console.log(`${matches} matches of 8 minutes on ${map}, ${count} bots, difficulty ${level}${changes.length ? `, with ${changes.join(' ')}` : ''}`);
  console.log(`a suit kills ${(per(suits, 'kills') / per(['marine'], 'kills')).toFixed(2)} times as fast as someone on foot`);
  console.log(`suits broken by people on foot: ${pct(all.byFoot, breaks)} of ${breaks}. With another suit out, by suits: ${pct(all.answeredBySuits, all.answered)}`);
  console.log(`time spent in a suit: ${pct(all.suited, all.lived)}, hits on suits from behind: ${pct(all.back, all.hitsOnSuits)}, kills by whoever got the last one: ${pct(all.again, all.kills)}`);
  const { broken, deaths, arms } = all;
  const share15 = all.won.filter(Boolean);
  const table = {
    'seconds a suit is worn': mid(broken.map((x) => x.worn)),
    'the fight that breaks a suit': mid(broken.map((x) => x.seconds)),
    'enemies in that fight': r1(broken.reduce((n, x) => n + x.by, 0) / broken.length),
    'share of armour shot off by people on foot': pct(broken.reduce((n, x) => n + x.onFoot, 0), broken.length),
    'the fight that kills someone on foot': mid(deaths.map((x) => x.seconds)),
    '  by someone on foot': mid(deaths.filter((x) => !x.bySuit).map((x) => x.seconds)),
    '  by a suit': mid(deaths.filter((x) => x.bySuit).map((x) => x.seconds)),
    'suits that got at least one kill': pct(broken.filter((x) => x.kills).length, broken.length),
    'seconds until the first suit': mid(all.first),
    'seconds from losing a suit to the next': mid(all.gaps),
    'suits each a match': r1(all.suits / matches / count),
    'minutes until 15 kills': `${mid(share15.map((x) => x / 60))}, reached in ${pct(share15.length, matches)}`,
    'lead changes on the way': r1(all.leads / matches),
    'winner and second after 8 minutes': all.rounds.reduce(([a, b], [x, y]) => [a + x / matches, b + y / matches], [0, 0]).map(r1).join(' and '),
    'seconds in the core': r1(all.core / matches),
    'respawns in sight of an enemy': pct(all.spawns.filter((x) => x.seen).length, all.spawns.length),
    'metres to the nearest enemy': mid(all.spawns.map((x) => x.near)),
    'hit within 4 s of a respawn': pct(all.spawns.filter((x) => x.safe >= 0 && x.safe < 4).length, all.spawns.length),
    'stuck': pct(all.stuck, all.moving),
  };
  const wide = Math.max(...Object.keys(table).map((k) => k.length)) + 2;
  for (const [k, v] of Object.entries(table)) console.log(k.padEnd(wide), v);
  if (!short) console.table(
    Object.fromEntries(
      Object.entries(arms).sort(([, a], [, b]) => b.foot + b.suit - a.foot - a.suit).map(([name, a]) => [
        name,
        { 'shots a match': r1(a.shots / matches), hit: pct(a.hits, a.shots), 'to people': Math.round(a.foot / matches), 'to suits': Math.round(a.suit / matches), 'kills a match': r1(a.kills / matches), 'suits broken': r1(a.broke / matches) },
      ]),
    ),
  );
  console.table(
    Object.fromEntries(
      SUIT_ORDER.map((s) => {
        const { kills, damage, seconds, taken, called } = sum[s];
        const minutes = seconds / 60;
        return [
          s,
          {
            'kills per match': r1(kills / matches),
            'kills per minute': +(kills / minutes).toFixed(2),
            'kills per suit': called ? +(kills / called).toFixed(2) : '',
            'damage per minute': Math.round(damage / minutes),
            'hit for per minute': Math.round(taken / minutes),
            'seconds per suit': called ? r1(seconds / called) : '',
            called,
          },
        ];
      }),
    ),
  );
}
