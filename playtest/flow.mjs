// Lets thousands of pretend people and suits loose on an arena, without a browser, and counts where they get stuck:
//   node playtest/flow.mjs [tower|kiln] [runs]
import * as THREE from 'three';
import { controls, newBody, stepBody } from '../src/body.ts';
import { CALLABLE, SIZES, SUITS } from '../src/suits.ts';
import { boxesNear, current, loadMap, roomAt } from '../src/world.ts';

const [map = 'tower', count = '3000'] = process.argv.slice(2);
loadMap(map);
let seed = 7;
/** The same chances every time, so that two versions can be compared. */
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const STEP = 1 / 60;
const flat = (b) => Math.hypot(b.vel.x, b.vel.z);

/** Why someone stopped dead: the shape of what is right in front of them. */
function why(b, vx, vz) {
  const { half, height } = SIZES[b.suit];
  const [dx, dz] = Math.abs(vx) > Math.abs(vz) ? [Math.sign(vx), 0] : [0, Math.sign(vz)];
  const [x, y, z] = [b.pos.x + dx * 0.15, b.pos.y + 0.01, b.pos.z + dz * 0.15];
  const hit = boxesNear(b.pos).filter((k) => x + half > k.min.x && x - half < k.max.x && y + height > k.min.y && y < k.max.y && z + half > k.min.z && z - half < k.max.z);
  if (!hit.length) return 'something else';
  const caught = Math.max(...hit.map((k) => (dx ? Math.min(b.pos.z + half - k.min.z, k.max.z - b.pos.z + half) : Math.min(b.pos.x + half - k.min.x, k.max.x - b.pos.x + half))));
  if (caught < half * 0.55) return 'a corner';
  const top = Math.max(...hit.map((k) => k.max.y)) - b.pos.y;
  return top < 1 && !b.grounded ? 'an edge at their feet' : top < 2.4 ? 'something low' : 'a wall';
}

function start(suit, y) {
  for (;;) {
    const p = new THREE.Vector3((chance() * 2 - 1) * (current.half - 3), y, (chance() * 2 - 1) * (current.half - 3));
    if (roomAt(p, SIZES[suit])) return Object.assign(newBody(), { suit, pos: p, grounded: y === 0, armor: SUITS[suit].armor });
  }
}

function letLoose(suit, runs) {
  const stops = {};
  const sum = { seconds: 0, metres: 0, slow: 0, inside: 0 };
  for (let n = 0; n < runs; n++) {
    const flying = suit !== 'marine';
    const b = start(suit, flying ? 1 + chance() * 25 : 0);
    const c = controls();
    let yaw = chance() * Math.PI * 2;
    let pitch = 0;
    b.flying = flying;
    for (let i = 0; i < 240 && b.ride <= 0; i++) {
      if (i % 60 === 0) (yaw += chance() * 2 - 1), (pitch = chance() - 0.5);
      c.wish.set(Math.sin(yaw), 0, -Math.cos(yaw));
      c.look.set(c.wish.x * Math.cos(pitch), Math.sin(pitch), c.wish.z * Math.cos(pitch));
      c.fast = !flying || i % 180 < 130;
      c.up = flying && !c.fast;
      c.jump = (b.grounded && (flying || i % 45 === n % 45)) || (b.wallT > 0 && b.wallT < 1.2);
      c.burst = !flying && n % 3 === 0 && i % 90 === n % 90;
      if (flying) b.energy = 100;
      const [v, vx, vz] = [flat(b), b.vel.x, b.vel.z];
      const from = b.pos.clone();
      stepBody(b, c, STEP);
      sum.seconds += STEP;
      sum.metres += b.pos.distanceTo(from);
      if (!roomAt(b.pos, SIZES[suit])) sum.inside++;
      const slow = (flying ? b.vel.length() : flat(b)) < 3 && b.climbT <= 0;
      if (slow) sum.slow += STEP;
      if (v < 8 || flat(b) > 3 || b.climbT > 0 || b.moments.includes('slam')) continue;
      const what = why(b, vx, vz);
      stops[what] = (stops[what] ?? 0) + 1;
      yaw += 1.8 + chance();
    }
  }
  const per = Object.fromEntries(Object.entries(stops).sort().map(([k, v]) => [`stops at ${k}`, +((v / sum.metres) * 1000).toFixed(2)]));
  return { 'mean m/s': +(sum.metres / sum.seconds).toFixed(1), 'slow %': +((sum.slow / sum.seconds) * 100).toFixed(1), 'inside walls': sum.inside, ...per };
}

console.log(`${map}, stops per kilometre`);
console.table(Object.fromEntries(['marine', ...CALLABLE].map((s) => [s, letLoose(s, s === 'marine' ? +count : Math.ceil(+count / 6))])));
