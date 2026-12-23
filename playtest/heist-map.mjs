/**
 * Checks the building of the spies and guards mode without a browser: every room can be reached, by two ways, what ways
 * lead to each vault, and that nobody sees two vaults at once. node playtest/heist-map.mjs [plan]
 */
import * as THREE from 'three';
import { heist, roomAt } from '../src/heist/map.ts';
import { loadMap, rayWorld } from '../src/world.ts';
import { buildNav, findWay, nodeAt } from '../src/heist/nav.ts';

loadMap(heist);
const spy = buildNav('spy');
const guard = buildNav('guard');
console.log('places', spy.nodes.length, 'for spies,', guard.nodes.length, 'for guards,', heist.boxes.length, 'boxes');

function reach(nav, from, shut = () => false, back = false) {
  const seen = new Set([from]);
  const list = [from];
  let edges = nav.nodes.map((n) => n.edges.map((e) => e.to));
  if (back) {
    const turned = nav.nodes.map(() => []);
    edges.forEach((l, i) => l.forEach((j) => turned[j].push(i)));
    edges = turned;
  }
  for (const i of list) for (const j of edges[i]) if (!seen.has(j) && !shut(nav.nodes[j], nav.nodes[i])) seen.add(j), list.push(j);
  return seen;
}
const at = (p) => ({ x: p[0], y: p[1], z: p[2] });
const name = (n) => roomAt(n.x, n.y, n.z);
const post = nodeAt(guard, at(heist.posts[0]));
const gSeen = reach(guard, post);
const sSeen = reach(spy, nodeAt(spy, at(heist.starts[0][0])));
const sBack = reach(spy, nodeAt(spy, at(heist.starts[0][0])), undefined, true);
let bad = 0;
const fail = (...a) => (bad++, console.log('!!', ...a));

for (const r of [...heist.rooms, { name: 'Roof' }, { name: 'Grounds' }]) {
  const inside = (nav) => nav.nodes.map((n, i) => i).filter((i) => { const n = nav.nodes[i]; return r.at ? n.x > r.at[0] && n.x < r.at[1] && n.z > r.at[4] && n.z < r.at[5] && n.y >= r.at[2] - .1 && n.y < r.at[2] + .3 && name(n) === r.name : name(n) === r.name && n.y < 10.2; });
  const g = inside(guard);
  const s = inside(spy);
  const ok = g.filter((i) => gSeen.has(i)).length;
  const okS = s.filter((i) => sSeen.has(i) && sBack.has(i)).length;
  // Ways in: groups of openings, neighbours counted once
  const ways = (nav, list) => {
    const set = new Set(list);
    const doors = [];
    nav.nodes.forEach((n, i) => { if (!set.has(i)) for (const e of n.edges) if (set.has(e.to)) doors.push([n.x, n.y, n.z, e.go]); });
    const groups = [];
    for (const d of doors) {
      const near = groups.filter((q) => q.some((o) => Math.hypot(o[0] - d[0], o[2] - d[2]) < 1.8 && Math.abs(o[1] - d[1]) < 1.2));
      const all = [d, ...near.flat()];
      for (const q of near) groups.splice(groups.indexOf(q), 1);
      groups.push(all);
    }
    return groups.length;
  };
  console.log(`${r.name.padEnd(14)} y${r.at?.[2] ?? ''}  guards ${ok}/${g.length} by ${ways(guard, g.filter((i) => gSeen.has(i)))} ways   spies ${okS}/${s.length} by ${ways(spy, s)} ways`);
  if (!ok) fail('guards cannot get into', r.name);
  if (ways(guard, g.filter((i) => gSeen.has(i))) < 2) fail('one way only for guards into', r.name);
  if (!okS) fail('spies cannot get into', r.name);
}
for (const [what, list, nav, seen] of [['post', heist.posts, guard, gSeen], ['start', heist.starts.flat(), spy, sSeen], ['exit', heist.exits.map((e) => e.at), spy, sSeen], ['stop', heist.pipes.flatMap((p) => [p.at, ...p.stops]), spy, sSeen], ['locker', heist.lockers.flatMap((l) => l.sides), spy, sSeen]])
  for (const p of list) { const i = nodeAt(nav, at(p), 1); const n = nav.nodes[i]; if (!n || !seen.has(i) || Math.hypot(n.x - p[0], n.z - p[2]) > .6 || Math.abs(n.y - p[1]) > .2) fail(what, p, n ? [n.x, n.y, n.z, seen.has(i)] : ''); }

// Nobody sees two vaults at once
const eye = new THREE.Vector3(), to = new THREE.Vector3(), d = new THREE.Vector3();
let two = 0;
const sees = heist.vaults.map(() => 0);
for (const i of gSeen) {
  const n = guard.nodes[i];
  let k = 0;
  heist.vaults.forEach((v, vi) => {
    eye.set(n.x, n.y + 2.2, n.z);
    // the vault itself or somebody next to it
    const seen = [[0, 1.6, 0], [1.1, 1, 0], [-1.1, 1, 0], [0, 1, 1.1], [0, 1, -1.1]].some(([x, y, z]) => { to.set(v.at[0] + x, v.at[1] + y, v.at[2] + z); d.subVectors(to, eye); const l = d.length(); return rayWorld(eye, d.divideScalar(l)) > l - .1; });
    if (seen) k++, sees[vi]++;
  });
  if (k > 1) two++, console.log('  sees two:', n.x, n.y, n.z, name(n));
}
console.log('places from which each vault is seen', sees, 'two at once', two);
if (two) fail('two vaults in one look');
for (const v of heist.vaults) {
  const from = nodeAt(guard, at(heist.vaults[0].at)), i = nodeAt(guard, at(v.at));
  const way = findWay(guard, from, [i]);
  console.log('walk from', heist.vaults[0].room, 'to', v.room, way?.length, 'm');
}
if (process.argv[2] === 'plan') for (const y of [0, 3.85, 5, 8.85, 10]) {
  console.log('level', y);
  for (let z = -24; z <= 24; z++) {
    let s = String(z).padStart(4) + ' ';
    for (let x = -24; x <= 24; x++) {
      const has = (nav, seen) => (nav.find.get((z + 64) * 128 + x + 64) ?? []).some((i) => Math.abs(nav.nodes[i].y - y) < .7 && seen.has(i));
      s += has(guard, gSeen) ? '.' : has(spy, sSeen) ? 's' : (nav => (nav.find.get((z + 64) * 128 + x + 64) ?? []).some((i) => Math.abs(nav.nodes[i].y - y) < .7))(spy) ? '?' : '#';
    }
    console.log(s);
  }
}
console.log(bad ? `${bad} faults` : 'all well');
process.exitCode = bad ? 1 : 0;
