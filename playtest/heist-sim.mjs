/**
 * Lets bots play the spies and guards mode without a picture and counts how rounds end.
 *   node playtest/heist-sim.mjs [rounds] [level 0-2] [NAME.key=value ...] [+ NAME.key=value ...] [-s] [-v] [-vv]
 * Every + starts another set of numbers to compare with. -s says where bots got stuck, -v and -vv tell one round as it goes.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import * as numbers from '../src/heist/numbers.ts';

const THREADS = 4;
const line = isMainThread ? process.argv.slice(2) : workerData.args;
const variants = line.join('\n').split('\n+\n').map((s) => s.split('\n'));
if (isMainThread && variants.length > 1) {
  const [first, ...more] = variants;
  const same = first.filter((a) => !a.includes('='));
  const began = Date.now();
  for (const v of [first, ...more.map((m) => [...same, ...m])]) await spread(v);
  console.log(`${Math.round((Date.now() - began) / 1000)} s`);
  process.exit();
}
const args = variants[0];
const loud = args.includes('-v');
const sets = args.filter((a) => a.includes('='));
const [rounds = 200, levels = '1'] = args.filter((a) => !a.includes('=') && !a.startsWith('-'));
for (const s of sets) {
  const [, path, value] = /^([\w.]+)=(.+)$/.exec(s);
  const keys = path.split('.');
  let at = numbers;
  for (const k of keys.slice(0, -1)) at = at[k];
  if (!(keys.at(-1) in at)) throw new Error(`no ${path}`);
  at[keys.at(-1)] = value === 'true' || value === 'false' ? value === 'true' : Number(value);
}

if (isMainThread && !loud) {
  await spread(args);
} else {
  const list = await play(isMainThread ? Number(rounds) : workerData.n, isMainThread ? 1 : workerData.seed);
  isMainThread ? report(list, args) : parentPort.postMessage(list);
}

/** Shares the rounds of one set of numbers out over the threads. */
async function spread(args) {
  const all = [];
  const n = Number(args.find((a) => /^\d+$/.test(a)) ?? 200);
  await Promise.all(Array.from({ length: THREADS }, (_, i) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { args, n: Math.ceil(n / THREADS), seed: i * 1000 + 1 } });
    w.on('message', (m) => all.push(...m));
    w.on('error', no);
    w.on('exit', ok);
  })));
  report(all, args);
}

function report(all, args) {
  const sets = args.filter((a) => a.includes('='));
  const share = (f) => `${Math.round((all.filter(f).length / all.length) * 100)}%`;
  const mean = (f) => (all.reduce((s, r) => s + f(r), 0) / all.length).toFixed(1);
  console.log(`${all.length} rounds, level ${args.filter((a) => /^\d+$/.test(a))[1] ?? 1} ${sets.join(' ')}`);
  console.log(`spies win ${share((r) => r.won === 'spy')}: away ${share((r) => r.why === 'away')}, both guards down ${share((r) => r.why === 'sweep')}`);
  console.log(`guards win ${share((r) => r.won === 'guard')}: both spies out ${share((r) => r.why === 'caught')}, time ${share((r) => r.why === 'time')}`);
  console.log(`a round: ${mean((r) => r.seconds)} s, vaults ${mean((r) => r.vaults)}, takedowns ${mean((r) => r.downs)}, stopped ${mean((r) => r.freed)}, spies out ${mean((r) => r.out)}, shots ${mean((r) => r.shots)}, hits ${mean((r) => r.hits)}, lamps out ${mean((r) => r.lamps)}, alarms tripped ${mean((r) => r.trips)}, stuck ${mean((r) => r.stuck)}`);
  const solo = all.filter((r) => r.last);
  console.log(`one spy left in ${share((r) => r.last)}, who still won ${solo.length ? Math.round((solo.filter((r) => r.won === 'spy').length / solo.length) * 100) : 0}%`);
  if (args.includes('-s')) {
    const where = all.flatMap((r) => r.stuckAt).reduce((o, r) => ((o[r] = (o[r] ?? 0) + 1), o), {});
    for (const [k, v] of Object.entries(where).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(v).padStart(5), k);
  }
  console.log('vaults opened first', JSON.stringify(all.reduce((o, r) => ((o[r.first] = (o[r.first] ?? 0) + 1), o), {})));
}

async function play(n, seed) {
  const { loadMap } = await import('../src/world.ts');
  const { heist } = await import('../src/heist/map.ts');
  const { Game } = await import('../src/heist/game.ts');
  const { HeistBots } = await import('../src/heist/bots.ts');
  const { newRound, botSeat, sideOf, opened } = await import('../src/heist/rules.ts');
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 48271) % 2147483647), s / 2147483647);
  Math.random = rnd;
  loadMap(heist);
  const list = [];
  for (let i = 0; i < n; i++) {
    const g = new Game();
    const bots = new HeistBots(g, rnd);
    // One level for both, or one each
    bots.level = Number(String(levels)[0]);
    [0, 1, 2, 3].forEach((k) => g.own(k, true));
    g.round = newRound([0, 1, 2, 3].map(botSeat), 1 + i, i % 2, [0, 0], Math.floor(rnd() * 4));
    const o = { downs: 0, freed: 0, out: 0, shots: 0, hits: 0, lamps: 0, trips: 0, stuck: 0, last: false, first: '-' };
    g.onNoise = (x) => { bots.hear(x); if (x.kind === 'shot') o.shots++; };
    g.onNews = (k, x) => {
      bots.news(k, x);
      if (k === 'down') o.downs++;
      if (k === 'freed') o.freed++;
      if (k === 'out') o.out++;
      if (k === 'hurt') o.hits++;
      if (k === 'lamp') o.lamps++;
      if (k === 'trapped') o.trips++;
      if (k === 'last') o.last = true;
      if (k === 'opened' && o.first === '-') o.first = heist.vaults[x].room;
      if (loud && k !== 'round') console.log(`${i} ${(210 - g.round.left).toFixed(0).padStart(4)} s  ${k} ${x} ${k === 'out' || k === 'down' ? g.fighters[x].pos.toArray().map((v) => v.toFixed(0)) + ' ' + sideOf(g.round, x) : ''}`);
    };
    const dt = 1 / 30;
    let t = 0;
    while (g.round.phase !== 'end') {
      for (let k = 0; k < 4; k++) {
        const w = bots.step(k, dt);
        g.move(k, w, dt);
      }
      g.step(dt);
      t += dt;
      if (loud && args.includes('-vv') && Math.floor(t) !== Math.floor(t - dt)) console.log(`   ${t.toFixed(0)}`, g.fighters.map((f, k) => `${sideOf(g.round, k)[0]} ${f.pos.toArray().map((v) => v.toFixed(1))} ${f.how} ${bots.brains[k].doing} ${bots.brains[k].path.length - bots.brains[k].at}`).join(' | '));
    }
    const r = g.round;
    list.push({ ...o, stuck: bots.stuck, stuckAt: bots.stuckAt, won: sideOf(r, r.won * 2), why: r.why, seconds: t - 5, vaults: opened(r) });
  }
  return list;
}
