/**
 * Lets pretend spies with random keys loose on the building, without a browser, and looks for what must not happen: somebody
 * inside a wall, through one, out of the grounds, or somewhere with no way on.  node playtest/heist-climb.mjs [minutes] [seed]
 */
import * as THREE from 'three';
import { heist, roomAt as nameOf } from '../src/heist/map.ts';
import { loadMap, rayWorld, roomAt } from '../src/world.ts';
import { newMover, newWant, place, stepSpy } from '../src/heist/move.ts';
import { buildNav, findWay, nodeAt } from '../src/heist/nav.ts';
import { SPY } from '../src/heist/numbers.ts';

const [minutes = 240, seed = 1] = process.argv.slice(2).map(Number);
let s = seed * 7919 + 13;
const rnd = () => ((s = (s * 48271) % 2147483647), s / 2147483647);
Math.random = rnd;
loadMap(heist);
const nav = buildNav('spy');
const goals = heist.exits.map((e) => nodeAt(nav, new THREE.Vector3(...e.at)));
const bad = {};
const note = (what, m, more = '') => {
  const k = `${what} ${m.f.how} ${m.f.stunt}`;
  bad[k] ??= { n: 0, where: [] };
  if (bad[k].n++ < 5) bad[k].where.push(`${m.f.pos.toArray().map((v) => v.toFixed(2))} ${more}`);
};
const count = { grabs: 0, onWall: 0, tops: 0, falls: 0, high: 0 };
const visited = new Map();
const lean = { ...SPY.low, half: 0.33, height: 0.7 };
const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
const dt = 1 / 40;
const checked = new Map();
let seconds = 0;
while (seconds < minutes * 60) {
  const m = newMover(0);
  const n = nav.nodes[Math.floor(rnd() * nav.nodes.length)];
  if (!n.edges.length) continue;
  place(m, [n.x, n.y + 0.01, n.z], rnd() * 6);
  const w = newWant();
  let left = 0;
  const was = m.f.pos.clone();
  let how = 'foot';
  for (let t = 0; t < 40; t += dt) {
    if ((left -= dt) <= 0) {
      left = 0.2 + rnd() * 1.6;
      // Mostly straight at things and up, as players do
      const yaw = rnd() < 0.7 ? Math.round(rnd() * 4) * (Math.PI / 2) + (rnd() - 0.5) * 0.5 : rnd() * 6.3;
      w.wish.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(rnd() < 0.1 ? 0 : 1);
      w.yaw = yaw;
      w.run = rnd() < 0.7;
      w.low = rnd() < 0.15;
      w.ahead = rnd() < 0.7 ? 1 : -1;
    }
    w.jump = rnd() < dt * 0.7;
    w.use = rnd() < dt * 0.15;
    w.slide = rnd() < dt * 0.1;
    stepSpy(m, w, dt);
    const { pos, vel } = m.f;
    if (![...pos.toArray(), ...vel.toArray()].every(Number.isFinite)) { note('no number', m); break; }
    if (Math.max(Math.abs(pos.x), Math.abs(pos.z)) > 25 || pos.y < -0.01 || pos.y > 16) note('out of the grounds', m);
    if (m.f.how !== 'hide' && m.f.how !== 'over' && !roomAt(pos, lean)) { note('inside something', m, was.toArray().map((v) => v.toFixed(2))); break; }
    // Lockers, bars and pipes are gone through on purpose
    if (how !== 'hide' && m.f.how !== 'hide' && !(m.over ? !m.over.by : how === 'over')) {
      a.copy(was).setY(was.y + 0.4), b.copy(pos).setY(pos.y + 0.4), d.subVectors(b, a);
      const far = d.length();
      if (far > 0.02 && rayWorld(a, d.divideScalar(far)) < far - 0.01) note('through something', m, was.toArray().map((v) => v.toFixed(2)));
      if (far > 1) note('a jump of more than a metre', m, was.toArray().map((v) => v.toFixed(2)));
    }
    if (m.f.how === 'wall') { count.onWall += dt; if (how !== 'wall') count.grabs++; count.high = Math.max(count.high, pos.y); }
    if (how === 'wall' && m.f.stunt === 'mantle') count.tops++;
    if (how === 'wall' && m.f.how === 'foot') count.falls++;
    how = m.f.how;
    was.copy(pos);
    visited.set(nameOf(pos.x, pos.y, pos.z), (visited.get(nameOf(pos.x, pos.y, pos.z)) ?? 0) + dt);
    seconds += dt;
  }
  // From wherever they are now somebody has to get on. In the air they come down first
  for (let t = 0; t < 4; t += dt) stepSpy(m, { ...newWant(), wish: w.wish.set(0, 0, 0), slide: m.f.how === 'wall' || m.f.how === 'hang', use: m.f.how === 'hide' || m.f.how === 'climb', low: false }, dt);
  const at = nodeAt(nav, m.f.pos);
  if (!checked.has(at)) checked.set(at, at >= 0 && !!findWay(nav, at, goals));
  if (!checked.get(at)) note('no way out from here', m);
}
const share = [...visited].sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${Math.round((v / seconds) * 100)}%`).join(', ');
console.log(`${Math.round(seconds / 60)} minutes:`, Object.entries(count).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
console.log(share);
for (const [k, { n, where }] of Object.entries(bad)) console.log(`!! ${n} x ${k}\n     ${where.join('\n     ')}`);
console.log(Object.keys(bad).length ? 'faults' : 'all well');
process.exitCode = Object.keys(bad).length ? 1 : 0;
