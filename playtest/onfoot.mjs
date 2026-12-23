// Bot matches with no suits, on any arena, no browser. Compares an arena made for people on foot with the others:
//   node playtest/onfoot.mjs [runs] [bots] [map ...]
// For each: when someone has 15 kills, kills a match, seconds from a start to the first hit and from a start to the end, where
// people start in sight of others, kills for every death by height, and what the core gives.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { simulate } from './simulate.ts';
import { MAPS } from '../src/maps/index.ts';
import { inCore, loadMap } from '../src/world.ts';

if (!isMainThread) {
  const { runs, count, map } = workerData;
  MAPS.find((m) => m.id === map).onFoot = true;
  loadMap(map);
  const out = { won: [], kills: [], leads: [], fights: [], lives: [], safe: [], seen: [], core: 0, lived: 0, sight: 0, strong: [0, 0], range: [], high: {} };
  for (let i = 0; i < runs; i++) {
    const was = new Map();
    const { bots, log, kills } = simulate(count, 480, 1, (bots, now) => {
      for (const b of bots.list) {
        const w = was.get(b.id) ?? { k: 0, dead: false, band: 0, born: now, hp: 100 };
        const at = (y) => (out.high[y] ??= { time: 0, kills: 0, deaths: 0 });
        if (!b.dead) {
          if (w.dead) w.born = now;
          w.band = Math.floor((b.pos.y + 0.6) / 5) * 5;
          w.hp = b.hp;
          at(w.band).time += 1 / 60;
          out.lived += 1 / 60;
          if (inCore(b.pos)) out.core += 1 / 60;
          if (b.target) out.sight += 1 / 60;
        }
        if (b.k > w.k) {
          at(w.band).kills += b.k - w.k;
          out.strong[b.hp > 100 ? 1 : 0]++;
          const victim = bots.list.find((x) => x.id === b.target) ?? bots.list.find((x) => x.dead && !was.get(x.id)?.dead);
          if (victim) out.range.push(b.pos.distanceTo(victim.pos));
        }
        if (b.dead && !w.dead) (at(w.band).deaths++, out.lives.push(now - w.born));
        Object.assign(w, { k: b.k, dead: b.dead });
        was.set(b.id, w);
      }
      return false;
    });
    out.won.push(log.won / 60 || 9);
    out.kills.push(kills);
    out.leads.push(log.leads);
    out.fights.push(...log.deaths.map((d) => d.seconds));
    out.safe.push(...log.spawns.filter((s) => s.safe >= 0).map((s) => s.safe));
    out.seen.push(...log.spawns.map((s) => s.seen));
    void bots;
  }
  parentPort.postMessage(out);
} else {
  const [runs = 16, count = 5] = process.argv.slice(2, 4).map(Number);
  const maps = process.argv.slice(4);
  for (const map of maps.length ? maps : MAPS.map((m) => m.id)) {
    const all = {};
    const add = (to, from) => { for (const k in from) to[k] = Array.isArray(from[k]) && k !== 'strong' ? (to[k] ?? []).concat(from[k]) : typeof from[k] === 'object' ? add(to[k] ?? (k === 'strong' ? [0, 0] : {}), from[k]) : (to[k] ?? 0) + from[k]; return to; };
    await Promise.all(Array.from({ length: 4 }, () => new Promise((done, fail) => new Worker(new URL(import.meta.url), { workerData: { runs: Math.ceil(runs / 4), count, map } }).on('error', fail).on('message', (m) => (add(all, m), done())))));
    const mid = (list, k = 0.5) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * k)]?.toFixed(1);
    const pct = (a, b) => Math.round((a / b) * 100) + '%';
    console.log(`${map}, ${all.won.length} matches, ${count} people on foot`);
    console.log(`  15 kills after ${mid(all.won)} min (${mid(all.won, 0.1)} to ${mid(all.won, 0.9)}), ${mid(all.kills)} kills a match, the lead changed ${mid(all.leads)} times`);
    console.log(`  first hit ${mid(all.safe)} s after a start (a tenth within ${mid(all.safe, 0.1)}), a life lasts ${mid(all.lives)} s, the fight that ends it ${mid(all.fights)} s at ${mid(all.range)} m (${mid(all.range, 0.1)} to ${mid(all.range, 0.9)}), someone in sight ${pct(all.sight, all.lived)} of the time, starts in view of an enemy ${pct(all.seen.filter(Boolean).length, all.seen.length)}`);
    console.log(`  in the core ${pct(all.core, all.lived)} of the time, kills with more than 100 health ${pct(all.strong[1], all.strong[0] + all.strong[1])}`);
    console.log('  ' + Object.keys(all.high).map(Number).sort((a, b) => a - b).filter((h) => all.high[h].time / all.lived > 0.01).map((h) => { const z = all.high[h]; return `from ${h} m: ${pct(z.time, all.lived)} of the time, ${(z.kills / z.deaths).toFixed(2)} kills a death`; }).join(' | '));
  }
}
