// Does holding the middle win? Bot matches, with kills and deaths by where people were, no browser:
//   node playtest/ground.mjs [runs] [bots] [map ...]
// "Middle" is within 20 m of the core and not below its floor. Alike everywhere, each place gets about as many kills as deaths.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { simulate } from './simulate.ts';
import { current, loadMap } from '../src/world.ts';

const cell = () => ({ time: 0, kills: 0, deaths: 0, suitTime: 0, suitKills: 0, footTime: 0, footKills: 0 });
if (!isMainThread) {
  const { runs, count, map } = workerData;
  loadMap(map);
  const c = current.core;
  const place = {}, high = {}, holders = [];
  for (let i = 0; i < runs; i++) {
    const was = new Map(), held = new Map();
    const { bots } = simulate(count, 480, 1, (bots) => {
      for (const b of bots.list) {
        const w = was.get(b.id) ?? { k: 0, dead: false, zone: 'middle', band: '0', suit: 'marine' };
        if (!b.dead) {
          w.zone = Math.hypot(b.pos.x - c.x, b.pos.z - c.z) < 20 && b.pos.y > c.floor - 1 ? 'middle' : 'elsewhere';
          w.band = String(Math.floor((b.pos.y + 0.5) / 6) * 6);
          w.suit = b.suit;
          if (w.zone === 'middle') held.set(b.id, (held.get(b.id) ?? 0) + 1 / 60);
        }
        for (const [all, key] of [[place, w.zone], [high, w.band]]) {
          const z = (all[key] ??= cell());
          const what = w.suit === 'marine' ? 'foot' : 'suit';
          if (!b.dead) (z.time += 1 / 60), (z[what + 'Time'] += 1 / 60);
          if (b.k > w.k) (z.kills += b.k - w.k), (z[what + 'Kills'] += b.k - w.k);
          if (b.dead && !w.dead) z.deaths++;
        }
        w.k = b.k;
        w.dead = b.dead;
        was.set(b.id, w);
      }
      return false;
    });
    // Whoever was in the middle longest: how did they come out?
    const best = [...bots.list].sort((a, b) => (held.get(b.id) ?? 0) - (held.get(a.id) ?? 0))[0];
    holders.push(bots.list.filter((b) => b.k > best.k).length);
  }
  parentPort.postMessage({ place, high, holders });
} else {
  const [runs = 16, count = 5] = process.argv.slice(2, 4).map(Number);
  const maps = process.argv.slice(4);
  for (const map of maps.length ? maps : ['tower', 'kiln', 'highbloom']) {
    const all = { place: {}, high: {}, holders: [] };
    await Promise.all(Array.from({ length: 4 }, () => new Promise((done, fail) =>
      new Worker(new URL(import.meta.url), { workerData: { runs: Math.ceil(runs / 4), count, map } }).on('error', fail).on('message', (m) => {
        for (const k of ['place', 'high']) for (const z in m[k]) { const to = (all[k][z] ??= cell()); for (const n in to) to[n] += m[k][z][n]; }
        all.holders.push(...m.holders);
        done();
      }))));
    const total = Object.values(all.place).reduce((n, z) => n + z.time, 0);
    const show = (name, z) => console.log(`  ${name.padEnd(10)} ${Math.round((z.time / total) * 100)}% of the time, ${(z.kills / z.deaths).toFixed(2)} kills a death, per minute: suits ${((z.suitKills / z.suitTime) * 60).toFixed(2)}, on foot ${((z.footKills / z.footTime) * 60).toFixed(2)}, deaths ${((z.deaths / z.time) * 60).toFixed(2)}`);
    console.log(`${map}, ${all.holders.length} matches, ${count} bots. Longest in the middle came first in ${Math.round((all.holders.filter((n) => !n).length / all.holders.length) * 100)}% (by chance ${Math.round(100 / count)}%)`);
    for (const z of ['middle', 'elsewhere']) if (all.place[z]) show(z, all.place[z]);
    for (const h of Object.keys(all.high).map(Number).sort((a, b) => a - b)) if (all.high[h].time / total > 0.01) show(`from ${h} m`, all.high[h]);
  }
}
