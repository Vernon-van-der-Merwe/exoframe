// Shoots rays from where people stand at what is drawn and at what is solid, without a browser, and tells where the two differ:
//   node playtest/drawn.mjs [map] [rays]
// Only for arenas with `built`. Holes are solid but not drawn there; ghosts are drawn but let everything through.
import * as THREE from 'three';
import { Build } from '../src/parts/build.ts';
import { boxes, current, loadMap, rayBox, rayWorld } from '../src/world.ts';

const [map = 'highbloom', count = '6000'] = process.argv.slice(2);
loadMap(map);
const b = new Build();
// Leaves out little things, so that what is left without a shadow is flat things: the walls themselves
b.sparse = true;
// The leaves of trees let shots through in every arena
b.crown = () => {};
current.built.draw(b);
// Only what is a surface: leaves on cards and little things on walls do not count
const tris = [...b.parts.solid, ...b.parts.small].filter(Boolean).flatMap(({ pos, idx }) => {
  const out = [];
  for (let i = 0; i < idx.length; i += 3) out.push([idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3].flatMap((k) => [pos[k], pos[k + 1], pos[k + 2]]));
  return out;
});
const T = Float64Array.from(tris.flat()), n = tris.length;
/** Nearest drawn surface that faces the ray, or Infinity. */
function rayDrawn(o, d) {
  let best = Infinity;
  for (let i = 0; i < n * 9; i += 9) {
    const ax = T[i], ay = T[i + 1], az = T[i + 2], ux = T[i + 3] - ax, uy = T[i + 4] - ay, uz = T[i + 5] - az, vx = T[i + 6] - ax, vy = T[i + 7] - ay, vz = T[i + 8] - az;
    const px = d.y * vz - d.z * vy, py = d.z * vx - d.x * vz, pz = d.x * vy - d.y * vx, det = ux * px + uy * py + uz * pz;
    if (det < 1e-9) continue;
    const sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det;
    if (t > 0.02 && t < best) best = t;
  }
  return best;
}
/** Metres from a point to the nearest drawn surface, and to the nearest solid. */
const tri = new THREE.Triangle(), on = new THREE.Vector3();
function toDrawn(p) {
  let best = p.y;
  for (let i = 0; i < n * 9; i += 9) {
    let far = 0;
    for (let k = 0; k < 3; k++) { const c = p.getComponent(k), l = Math.min(T[i + k], T[i + k + 3], T[i + k + 6]), h = Math.max(T[i + k], T[i + k + 3], T[i + k + 6]); far = Math.max(far, l - c, c - h); }
    if (far >= best) continue;
    tri.a.fromArray(T, i), tri.b.fromArray(T, i + 3), tri.c.fromArray(T, i + 6);
    best = Math.min(best, tri.closestPointToPoint(p, on).distanceTo(p));
  }
  return best;
}
const toSolid = (p) => boxes.reduce((best, q) => Math.min(best, Math.hypot(...['x', 'y', 'z'].map((k) => Math.max(0, q.min[k] - p[k], p[k] - q.max[k])))), p.y);
const off = { hole: [], ghost: [] };
let seed = 11;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const eyes = [...current.places, ...current.spawns.map(([x, z, y = 0]) => [x, y, z])].map(([x, y, z]) => new THREE.Vector3(x, y + 1.6, z));
const holes = new Map(), ghosts = [];
let hits = 0, lost = 0, through = 0, near = 0;
for (let i = 0; i < Number(count); i++) {
  const o = eyes[i % eyes.length], a = chance() * Math.PI * 2, h = chance() * 1.4 - 0.7;
  const d = new THREE.Vector3(Math.cos(a) * Math.cos(h), Math.sin(h), Math.sin(a) * Math.cos(h));
  const solid = rayWorld(o, d), drawn = Math.min(rayDrawn(o, d), d.y < 0 ? -o.y / d.y : Infinity);
  if (solid === Infinity && drawn === Infinity) continue;
  hits++;
  if (drawn > solid + 0.25) {
    lost++;
    const box = boxes.find((q) => Math.abs(rayBox(o, d, q.min.x, q.min.y, q.min.z, q.max.x, q.max.y, q.max.z) - solid) < 1e-6);
    const at = o.clone().addScaledVector(d, solid), key = box ? `${box.color.toString(16)} ${box.min.toArray().map((v) => +v.toFixed(1))} to ${box.max.toArray().map((v) => +v.toFixed(1))}` : 'floor';
    off.hole.push(toDrawn(at));
    const e = holes.get(key) ?? { n: 0, far: 0, at: at.toArray().map((v) => +v.toFixed(1)).join() };
    e.n++, (e.far = Math.max(e.far, Math.min(99, drawn - solid)));
    holes.set(key, e);
  } else if (drawn < solid - 0.25) {
    through++;
    const spot = o.clone().addScaledVector(d, drawn);
    off.ghost.push(toSolid(spot));
    const at = spot.toArray().map((v) => +v.toFixed(1));
    if (Math.abs(at[0]) < current.half && Math.abs(at[2]) < current.half) near++, ghosts.push(at.map(Math.round).join());
  }
}
console.log(`${map}: ${n} triangles, ${hits} rays that hit something. Solid but not drawn: ${((lost / hits) * 100).toFixed(1)}%. Drawn but not solid: ${((through / hits) * 100).toFixed(1)}%, inside the arena ${((near / hits) * 100).toFixed(1)}%`);
console.log([...holes].sort((p, q) => q[1].n - p[1].n).slice(0, 30).map(([k, e]) => `${String(e.n).padStart(4)}  hole up to ${e.far.toFixed(1)} m  ${k}  e.g. ${e.at}`).join('\n'));
const cm = (l, q) => Math.round((l.sort((a, b) => a - b)[Math.floor((l.length - 1) * q)] ?? 0) * 100);
for (const [k, l] of Object.entries(off)) console.log(`${k}s are ${cm(l, 0.5)} cm off as a rule, a tenth more than ${cm(l, 0.9)} cm, at most ${cm(l, 1)}. More than 25 cm: ${((l.filter((c) => c > 0.25).length / hits) * 100).toFixed(2)}% of all rays`);
const often = {};
for (const g of ghosts) often[g] = (often[g] ?? 0) + 1;
console.log('ghosts', Object.entries(often).sort((p, q) => q[1] - p[1]).slice(0, 24).map(([k, c]) => `${c}x ${k}`).join(' | '));
