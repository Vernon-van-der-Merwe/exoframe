import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS } from '../src/maps/index.ts';
import { kit, turned, type MapDef } from '../src/maps/kit.ts';
import { moveArm, newArm } from '../src/arm.ts';
import { controls, newBody, stepBody, type Body, type Controls } from '../src/body.ts';
import { findPath, mechFits } from '../src/nav.ts';
import { beside, newRound, within } from '../src/round.ts';
import { FOOT, SIZES, SUITS, type SuitId } from '../src/suits.ts';
import { boxes, holds, loadMap, moveAndCollide, over, rayWorld, roomAt, wallBeside } from '../src/world.ts';

const TAU = Math.PI * 2;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
let seed = 7;
const rnd = (a = 0, b = 1) => a + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a);

let made = 0;
/** An empty arena with only what `build` puts in it. */
function yard(build: (k: ReturnType<typeof kit>) => void, more: Partial<MapDef> = {}) {
  const k = kit();
  build(k);
  const id = `round${made++}`;
  MAPS.push({ ...MAPS[0], id, half: 60, ceiling: 60, boxes: k.boxes, pads: [], spawns: MAPS[0].spawns.map(() => [0, 0]), ...more } as MapDef);
  loadMap(id);
}
function body(suit: SuitId, x: number, y: number, z: number) {
  const b = newBody();
  Object.assign(b, { suit, armor: SUITS[suit].armor });
  b.pos.set(x, y, z);
  return b;
}
function play(b: Body, fps: number, seconds: number, keys: (c: Controls, t: number) => void, each?: (t: number) => void) {
  const c = controls();
  const seen: string[] = [];
  for (let i = 0; i < seconds * fps; i++) {
    c.jump = c.burst = false;
    keys(c, i / fps);
    stepBody(b, c, 1 / fps);
    seen.push(...b.moments);
    each?.(i / fps);
  }
  return seen;
}
const stuck = (p: THREE.Vector3, half: number, height: number) => boxes.some((b) => p.y + height > b.min.y + 0.01 && p.y < b.max.y - 0.01 && over(b, p.x, p.z, half - 0.01));

const SLICES = [
  { x: 3, z: -2, r0: 0, r1: 4, a0: 0, a1: TAU },
  { x: 0, z: 0, r0: 5, r1: 6, a0: 0, a1: TAU },
  { x: 1, z: 1, r0: 4, r1: 7, a0: 0.4, a1: 1.3 },
  { x: 0, z: 2, r0: 3, r1: 8, a0: -1, a1: 3.6 },
  { x: -2, z: 0, r0: 0, r1: 6, a0: 2, a1: 2 + Math.PI },
];

test('how far a round wall is and which way it faces', () => {
  for (const s of SLICES) {
    const r = newRound(s);
    // Points along its whole edge, to compare with the slow way
    const edge: [number, number][] = [];
    for (let i = 0; i <= 4000; i++) {
      const a = s.a0 + ((s.a1 - s.a0) * i) / 4000;
      edge.push([s.x + Math.cos(a) * s.r1, s.z + Math.sin(a) * s.r1]);
      if (s.r0) edge.push([s.x + Math.cos(a) * s.r0, s.z + Math.sin(a) * s.r0]);
    }
    if (!r.full) for (let i = 0; i <= 2000; i++) for (const a of [s.a0, s.a1]) {
      const d = s.r0 + ((s.r1 - s.r0) * i) / 2000;
      edge.push([s.x + Math.cos(a) * d, s.z + Math.sin(a) * d]);
    }
    for (let i = 0; i < 300; i++) {
      const [x, z] = [s.x + rnd(-11, 11), s.z + rnd(-11, 11)];
      const { gap, nx, nz } = beside(r, x, z);
      const far = Math.min(...edge.map(([a, b]) => Math.hypot(a - x, b - z)));
      assert.ok(Math.abs(Math.abs(gap) - far) < 0.01, `${JSON.stringify(s)} at ${x}, ${z}: ${gap} is not ${far}`);
      assert.equal(gap <= 0, within(r, x, z));
      assert.ok(Math.abs(Math.hypot(nx, nz) - 1) < 1e-9);
      const on = beside(r, x - nx * gap, z - nz * gap).gap;
      assert.ok(Math.abs(on) < 1e-6, `the wall is not where it says: ${on} off`);
    }
  }
});

test('shots meet round walls where they are, from any side', () => {
  yard((k) => SLICES.forEach((s, i) => k.arc(s.x + (i - 2) * 20, s.z, s.r0, s.r1, i, i + 3, s.a0, s.a1)));
  let hits = 0;
  for (let i = 0; i < 3000; i++) {
    const o = v(rnd(-52, 52), rnd(0.2, 9), rnd(-14, 14));
    const d = i % 9 ? v(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)).normalize() : i % 2 ? v(0, -1, 0) : v(1, 0, 0);
    if (boxes.some((b) => holds(b, o))) continue;
    const got = rayWorld(o, d);
    const p = v(0, 0, 0);
    // Nothing solid before it, and something right behind it
    for (let t = 0.02; t < Math.min(got, 40) - 0.02; t += 0.04) assert.ok(!boxes.some((b) => holds(b, p.copy(o).addScaledVector(d, t))), `went through something at ${t.toFixed(2)} of ${got.toFixed(2)}`);
    if (got === Infinity) continue;
    p.copy(o).addScaledVector(d, got);
    if (p.y < 1e-6) continue;
    hits++;
    assert.ok(boxes.some((b) => p.y > b.min.y - 1e-6 && p.y < b.max.y + 1e-6 && Math.abs(beside(b.round!, p.x, p.z).gap) < 1e-6) || boxes.some((b) => within(b.round!, p.x, p.z) && Math.min(Math.abs(p.y - b.min.y), Math.abs(p.y - b.max.y)) < 1e-6), 'stopped at nothing');
  }
  assert.ok(hits > 200, String(hits));
});

test('nobody gets into or through a round wall, however fast and at whatever frame rate', () => {
  yard((k) => {
    k.arc(0, 0, 20, 20.3, 0, 8);
    k.arc(0, 0, 0, 4, 0, 6);
    k.arc(0, 0, 10, 13, 0, 3, 0.3, 1.2);
    k.arc(0, 0, 9, 9.3, 2.5, 5, 2, 4.5);
    // Straight walls that end in the curve, which leaves tight corners
    k.block(12, 21, -1, 1, 0, 5);
    k.block(-6, -3, -3, 3, 0, 2);
    k.block(-16, -14, -21, -8, 0, 9);
  });
  for (let i = 0; i < 240; i++) {
    const size = [SIZES.marine, SIZES.kestrel, SIZES.bastion][i % 3];
    const p = v(0, 0, 0);
    do p.set(rnd(-18, 18), 0, rnd(-18, 18));
    while (!roomAt(p, size) || Math.hypot(p.x, p.z) > 18);
    const vel = v(0, 0, 0);
    let a = rnd(0, TAU);
    for (let k = 0; k < 120; k++) {
      if (k % 30 === 0) a += rnd(-2, 2);
      vel.set(Math.cos(a) * 52, k % 20 < 6 ? 12 : -40, Math.sin(a) * 52);
      moveAndCollide(p, vel, i % 2 ? 1 / 30 : 1 / 120, size);
      if (p.y > 7.9) break;
      assert.ok(!stuck(p, size.half, size.height), `ended up inside something at ${p.toArray()}`);
      assert.ok(Math.hypot(p.x, p.z) < 20, `got out at ${p.toArray()}`);
    }
  }
});

test('walking against a curve slides along it without catching', () => {
  yard((k) => (k.arc(0, 0, 0, 4, 0, 6), k.arc(0, 0, 14, 16, 0, 6)));
  for (const suit of ['marine', 'bastion'] as SuitId[]) for (const [r, way] of [[4 + SIZES[suit].half + 0.01, -1], [14 - SIZES[suit].half - 0.01, 1]]) {
    const b = body(suit, r, 0, 0);
    let slowest = Infinity;
    // Always leaning a little into the wall
    play(b, 60, 4, (c) => {
      const a = Math.atan2(b.pos.z, b.pos.x);
      c.wish.set(-Math.sin(a) + Math.cos(a) * way * 0.4, 0, Math.cos(a) + Math.sin(a) * way * 0.4).normalize();
    }, (t) => t > 0.7 && (slowest = Math.min(slowest, Math.hypot(b.vel.x, b.vel.z))));
    assert.ok(slowest > SUITS[suit].speed * 0.85, `${suit} at ${r}: ${slowest}`);
    assert.ok(Math.abs(Math.hypot(b.pos.x, b.pos.z) - r) < 0.05, 'stays at the wall');
  }
});

for (const [what, r, out] of [['the inside of a ring', 20, -1], ['the outside of a house', 3.6, 1], ['the outside of a tower', 1.7, 1]] as const)
  test(`a wall run follows ${what}`, () => {
    yard((k) => (out > 0 ? k.arc(0, 0, 0, r, 0, 12) : k.arc(0, 0, r, r + 1, 0, 12)));
    const far: number[] = [];
    for (const fps of [30, 60, 144]) {
      const b = body('marine', r + out * 0.5, 0, 0);
      b.vel.set(0, 0, 12);
      let round = 0;
      let last = 0;
      let on = 0;
      const seen = play(b, fps, 3, (c, t) => {
        const a = Math.atan2(b.pos.z, b.pos.x);
        c.fast = true;
        c.jump = t === 0;
        // Looks along the wall, as someone who steers does
        c.wish.set(-Math.sin(a) - Math.cos(a) * out * 0.35, 0, Math.cos(a) - Math.sin(a) * out * 0.35).normalize();
      }, () => {
        if (b.wallT <= 0) return void (last = 0);
        const a = Math.atan2(b.pos.z, b.pos.x);
        if (last) round += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
        last = a;
        on += 1 / fps;
        assert.ok(Math.abs(Math.hypot(b.pos.x, b.pos.z) - r - out * 0.4) < 0.15, `${(Math.hypot(b.pos.x, b.pos.z) - r).toFixed(2)} m from the wall, ${b.wallT.toFixed(2)} s left at ${fps}`);
        assert.ok(b.vel.length() < FOOT.wall.speed + 4, `${b.vel.length()} m/s`);
      });
      assert.equal(seen.filter((m) => m === 'wallRun').length, 1);
      assert.ok(on > FOOT.wall.seconds * 0.6, `only ${on.toFixed(2)} s at ${fps} frames a second`);
      far.push(round * r);
    }
    assert.ok(Math.max(...far) / Math.min(...far) < 1.12, `depends on the frame rate: ${far}`);
    assert.ok(far[0] > 12, String(far));
  });

test('a curve is no ladder: running on the same one again needs the ground in between', () => {
  yard((k) => k.arc(0, 0, 20, 21, 0, 40));
  const b = body('marine', 19.5, 0, 0);
  b.vel.set(0, 0, 12);
  let top = 0;
  play(b, 60, 8, (c, t) => {
    const a = Math.atan2(b.pos.z, b.pos.x);
    c.fast = true;
    c.jump = Math.round(t * 60) % 25 === 0;
    c.wish.set(-Math.sin(a) + Math.cos(a) * 0.35, 0, Math.cos(a) + Math.sin(a) * 0.35).normalize();
  }, () => (top = Math.max(top, b.pos.y)));
  assert.ok(top < 9, String(top));
});

test('edges of round things are climbed, and round steps walked up and down', () => {
  yard((k) => {
    k.arc(0, 0, 0, 4, 0, 2.3);
    for (let i = 0; i < 8; i++) k.arc(0, 0, 20 + i * 0.8, 40, 0, (i + 1) * 0.5, 1, 1.4);
    k.arc(0, 0, 26.4, 40, 0, 4.5, 0, TAU);
  });
  const b = body('marine', 5, 0, 0);
  const seen = play(b, 60, 1.2, (c, t) => (c.wish.set(-1, 0, 0), (c.jump = t === 0)));
  assert.ok(seen.includes('climb') && b.pos.y === 2.3, `${seen} ${b.pos.y}`);
  for (const suit of ['marine', 'bastion'] as SuitId[]) {
    const s = body(suit, Math.cos(1.2) * 18, 0, Math.sin(1.2) * 18);
    let air = 0;
    const go = (way: number) => (c: Controls) => void c.wish.set(Math.cos(1.2) * way, 0, Math.sin(1.2) * way);
    play(s, 60, 1.6, go(1), () => (air += s.grounded ? 0 : 1));
    assert.ok(s.pos.y === 4.5 && air < 2, `${suit} got to ${s.pos.y}, ${air} times off the ground`);
    air = 0;
    play(s, 60, 3, go(-1), () => (air += s.grounded ? 0 : 1));
    assert.ok(s.pos.y === 0 && air < 2, `${suit} came down to ${s.pos.y}, ${air} times off the ground`);
  }
});

test('flying at a curve goes along it, and the camera stays out of it', () => {
  yard((k) => (k.arc(0, 0, 25, 27, 0, 50), k.arc(0, 0, 0, 5, 0, 50)));
  const b = body('kestrel', 20, 10, 0);
  b.flying = true;
  b.vel.set(0, 0, 20);
  const arm = newArm();
  const at = v(0, 0, 0);
  const up = v(0, 1, 0);
  let slowest = Infinity;
  play(b, 60, 3, (c) => {
    const a = Math.atan2(b.pos.z, b.pos.x);
    c.fast = true;
    b.energy = 100;
    c.wish.set(-Math.sin(a) + Math.cos(a) * 0.5, 0, Math.cos(a) + Math.sin(a) * 0.5).normalize();
    c.look.copy(c.wish);
    const right = v(0, 0, 0).crossVectors(c.look, up);
    moveArm(arm, { pos: b.pos, vel: b.vel, size: SIZES.kestrel, turning: 0 }, b.pos.clone().setY(b.pos.y + 2.4), right, c.look, [1.5, 0.6, 6], 1 / 60, at);
    assert.ok(!boxes.some((q) => holds(q, at)), `camera inside at ${at.toArray()}`);
  }, (t) => t > 1 && (slowest = Math.min(slowest, b.vel.length())));
  assert.ok(slowest > SUITS.kestrel.fly!.hover, String(slowest));
});

test('bots find the way round a ring and out through its gap', () => {
  yard((k) => k.arc(0, 0, 15, 15.4, 0, 8, 0.2, TAU - 0.2), { spawns: MAPS[0].spawns.map(() => [30, 0]) as [number, number][] });
  const way = findPath(v(-10, 0, 0), v(-22, 0, 0));
  assert.ok(way.length > 30 && way[way.length - 1].distanceTo(v(-22, 0, 0)) < 1.5, `${way.length} steps`);
  for (const p of way) assert.ok(roomAt(p), `led into the wall at ${p.toArray()}`);
  assert.ok(way.some((p) => p.x > 12), 'through the gap');
  // Mechs fly over it instead
  for (const p of findPath(v(-10, 0, 0), v(-22, 0, 0), 'bastion')) assert.ok(roomAt(p, SIZES.bastion), `a mech is led into the wall at ${p.toArray()}`);
  assert.ok(mechFits(v(-10, 0, 0)) && !mechFits(v(-15.2, 4, 0)));
});

test('half a turn moves round walls with everything else', () => {
  const k = kit();
  for (const s of SLICES) k.arc(s.x, s.z, s.r0, s.r1, 0, 3, s.a0, s.a1);
  yard((q) => q.boxes.push(...k.boxes, ...turned(k.boxes)));
  for (let i = 0; i < 2000; i++) {
    const p = v(rnd(-12, 12), 1, rnd(-12, 12));
    assert.equal(boxes.some((b) => holds(b, p)), boxes.some((b) => holds(b, v(-p.x, 1, -p.z))));
  }
});

test('a wall in front of a body is found on a curve as on a straight wall', () => {
  yard((k) => (k.arc(0, 0, 10, 12, 0, 5), k.arc(0, 0, 10, 12, 5, 7)));
  for (let a = 0; a < TAU; a += 0.37) {
    const w = wallBeside(v(Math.cos(a) * 9.5, 0, Math.sin(a) * 9.5), 0.3)!;
    assert.ok(Math.abs(w.gap - 0.1) < 1e-9 && Math.abs(w.nx + Math.cos(a)) < 1e-9 && Math.abs(w.nz + Math.sin(a)) < 1e-9);
    assert.equal(w.top, 7, 'and goes on up through what stands on it');
  }
});

test('nobody runs along a post, round or not', () => {
  yard((k) => k.arc(0, 0, 0, 0.8, 0, 12));
  const b = body('marine', 1.25, 0, -1);
  b.vel.set(0, 0, 12);
  const seen = play(b, 60, 1, (c, t) => ((c.fast = true), (c.jump = t === 0), c.wish.set(-0.3, 0, 1).normalize()));
  assert.ok(!seen.includes('wallRun'), String(seen));
});
