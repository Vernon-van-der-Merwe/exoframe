// Does holding the middle win? Bot matches, with kills and deaths by where people were, no browser:
//   node playtest/ground.mjs [runs] [bots] [hold] [map ...]
// "Middle" is within 20 m of the core and not below its floor. Alike everywhere, each place gets about as many kills as deaths.
// With "hold" one bot never leaves the middle, on foot or in a suit, whatever happens: a person who sits there on purpose.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { simulate } from './simulate.ts';
import { current, loadMap } from '../src/world.ts';
import { mechFits } from '../src/nav.ts';
import { Vector3 } from 'three';

const cell = () => ({ time: 0, kills: 0, deaths: 0, suitTime: 0, suitKills: 0, footTime: 0, footKills: 0 });
if (!isMainThread) {
  const { runs, count, map, hold } = workerData;
  loadMap(map);
  const c = current.core;
  const place = {}, high = {}, holders = [], sitter = { kills: 0, deaths: 0, all: 0, first: 0 };
  const middle = (p) => Math.hypot(p.x - c.x, p.z - c.z) < 20 && p.y > c.floor - 1;
  const posts = [...current.places, ...current.core.spots].map((p) => new Vector3(...p)).filter((p) => middle(p) && mechFits(p));
  for (let i = 0; i < runs; i++) {
    const was = new Map(), held = new Map();
    const { bots } = simulate(count, 480, 1, (bots) => {
      const h = bots.list[0];
      if (hold && !bots.held) {
        bots.held = true;
        const usual = bots.chooseGoal.bind(bots);
        bots.chooseGoal = (b, target, hurt) => {
          if (b !== h) return usual(b, target, hurt);
          if (bots.now < b.goalUntil && middle(b.goal)) return;
          b.goal.copy(posts[Math.floor(Math.random() * posts.length)]);
          b.goalUntil = bots.now + 5;
          b.repathAt = 0;
        };
      }
      for (const b of bots.list) {
        const w = was.get(b.id) ?? { k: 0, dead: false, zone: 'middle', band: '0', suit: 'marine' };
        if (!b.dead) {
          w.zone = middle(b.pos) ? 'middle' : 'elsewhere';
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
    const h = bots.list[0];
    sitter.kills += h.k;
    sitter.deaths += h.d;
    sitter.all += bots.list.reduce((n, b) => n + b.k, 0);
    sitter.first += bots.list.every((b) => b.k <= h.k) ? 1 : 0;
    holders.push(bots.list.filter((b) => b.k > best.k).length);
  }
  parentPort.postMessage({ place, high, holders, sitter });
} else {
  const [runs = 16, count = 5] = process.argv.slice(2, 4).map(Number);
  const hold = process.argv.includes('hold');
  const maps = process.argv.slice(4).filter((a) => a !== 'hold');
  for (const map of maps.length ? maps : ['tower', 'kiln', 'highbloom']) {
    const all = { place: {}, high: {}, holders: [], sitter: { kills: 0, deaths: 0, all: 0, first: 0 } };
    await Promise.all(Array.from({ length: 4 }, () => new Promise((done, fail) =>
      new Worker(new URL(import.meta.url), { workerData: { runs: Math.ceil(runs / 4), count, map, hold } }).on('error', fail).on('message', (m) => {
        for (const k of ['place', 'high']) for (const z in m[k]) { const to = (all[k][z] ??= cell()); for (const n in to) to[n] += m[k][z][n]; }
        for (const n in m.sitter) all.sitter[n] += m.sitter[n];
        all.holders.push(...m.holders);
        done();
      }))));
    const total = Object.values(all.place).reduce((n, z) => n + z.time, 0);
    const show = (name, z) => console.log(`  ${name.padEnd(10)} ${Math.round((z.time / total) * 100)}% of the time, ${(z.kills / z.deaths).toFixed(2)} kills a death, per minute: suits ${((z.suitKills / z.suitTime) * 60).toFixed(2)}, on foot ${((z.footKills / z.footTime) * 60).toFixed(2)}, deaths ${((z.deaths / z.time) * 60).toFixed(2)}`);
    console.log(`${map}, ${all.holders.length} matches, ${count} bots. Longest in the middle came first in ${Math.round((all.holders.filter((n) => !n).length / all.holders.length) * 100)}% (by chance ${Math.round(100 / count)}%)`);
    const s = all.sitter, n = all.holders.length;
    if (hold) console.log(`  The one who never leaves it: ${(s.kills / n).toFixed(1)} kills and ${(s.deaths / n).toFixed(1)} deaths a match, the others ${((s.all - s.kills) / n / (count - 1)).toFixed(1)} kills; first in ${Math.round((s.first / n) * 100)}%`);
    for (const z of ['middle', 'elsewhere']) if (all.place[z]) show(z, all.place[z]);
    for (const h of Object.keys(all.high).map(Number).sort((a, b) => a - b)) if (all.high[h].time / total > 0.01) show(`from ${h} m`, all.high[h]);
  }
}
