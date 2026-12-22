// One against one with no graphics: every suit against every suit, and against someone on foot, in the open and near a building.
//   node playtest/duels.mjs [fights each] [difficulty] [map] [number=value ...]      numbers as in balance.mjs
//   ABILITIES=off leaves out the abilities, to see what they are worth
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import * as THREE from 'three';
import { simulate } from './simulate.ts';
import { change } from './change.mjs';
import { SUIT_ORDER, SUITS } from '../src/suits.ts';
import { current, loadMap, rayWorld } from '../src/world.ts';
import { mechFits, mechOutside } from '../src/nav.ts';

const suits = SUIT_ORDER.slice(1);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** One fight. Returns who lasted longer (0, 1 or -1), after how many seconds, and what was left of them, 0 to 1. */
function fight(kinds, level, near) {
  const open = current.places.map((p) => new THREE.Vector3(...p)).filter((p) => mechFits(p) && mechOutside(p));
  const inside = current.places.map((p) => new THREE.Vector3(...p)).filter((p) => !mechOutside(p));
  const sees = (a, b) => {
    const way = b.clone().sub(a);
    const far = way.length();
    return rayWorld(a.clone().setY(a.y + 2), way.divideScalar(far)) > far;
  };
  let a, b;
  for (let i = 0; i < 400 && !b; i++) {
    a = pick(open);
    b = pick(open.filter((p) => p !== a && p.distanceTo(a) > 14 && p.distanceTo(a) < 45 && sees(a, p) && (!near || inside.some((q) => q.distanceTo(p) < 15))));
  }
  let end = [-1, 60, 0];
  let begun = false;
  simulate(2, 61, level, (bots, now) => {
    const [x, y] = bots.list;
    if (!begun) {
      begun = true;
      [x, y].forEach((f, i) => {
        const suit = kinds[i];
        f.pos.copy([a, b][i]);
        Object.assign(f, { suit, suitT: 1, armor: SUITS[suit].armor, energy: 100, hp: 100, protT: 0, cdE: 0, cd2: 0, held: 0 });
        f.yaw = Math.atan2(f.pos.x - [b, a][i].x, f.pos.z - [b, a][i].z);
      });
      return false;
    }
    for (const f of [x, y]) {
      f.charge = 0;
      if (process.env.ABILITIES === 'off' && f.suit !== 'marine') f.cdE = 9;
    }
    const lost = [x, y].map((f, i) => f.dead || f.suit !== kinds[i]);
    if (!lost[0] && !lost[1]) return false;
    const won = lost[0] ? (lost[1] ? -1 : 1) : 0;
    const f = [x, y][won];
    end = [won, now, f ? (f.suit === 'marine' ? f.hp / 100 : f.armor / SUITS[f.suit].armor) : 0];
    return true;
  });
  return end;
}

if (!isMainThread) {
  const { pairs, runs, level, map, changes } = workerData;
  changes.forEach(change);
  loadMap(map);
  parentPort.postMessage(pairs.map(([a, b, near]) => ({ a, b, near, all: Array.from({ length: runs }, () => fight([a, b], level, near)) })));
} else {
  const [runs = 60, level = 1] = process.argv.slice(2, 4).map(Number);
  const map = process.argv[4] ?? 'tower';
  const changes = process.argv.slice(5);
  const pairs = [];
  suits.forEach((a, i) => suits.forEach((b, j) => j > i && pairs.push([a, b, false])));
  for (const s of suits) pairs.push([s, 'marine', false], [s, 'marine', true]);
  const threads = 4;
  const done = (
    await Promise.all(
      Array.from({ length: threads }, (_, i) => new Promise((ok, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: { pairs: pairs.filter((_, n) => n % threads === i), runs, level, map, changes } });
        w.on('message', ok).on('error', fail);
      })),
    )
  ).flat();
  const mid = (list) => +([...list].sort((x, y) => x - y)[list.length >> 1] ?? 0).toFixed(1);
  const row = ({ all }) => {
    const over = all.filter(([w]) => w >= 0);
    const wins = over.filter(([w]) => w === 0);
    return { wins: Math.round((wins.length / (over.length || 1)) * 100) + '%', seconds: mid(over.map((f) => f[1])), 'left when it wins': Math.round(mid(wins.map((f) => f[2] * 100))) + '%', 'no end in 60 s': all.length - over.length };
  };
  console.log(`${runs} fights each on ${map}, difficulty ${level} ${changes.join(' ')} ${process.env.ABILITIES === 'off' ? 'without abilities' : ''}`);
  const table = {};
  for (const [a, b, near] of pairs) table[`${a} against ${b === 'marine' ? (near ? 'someone near a building' : 'someone in the open') : b}`] = row(done.find((d) => d.a === a && d.b === b && d.near === near));
  console.table(table);
}
