/**
 * The last seconds of the fight as this screen received them, and how to look back at a kill in them. Everything has a
 * fixed size, so it never grows. Pure: replay.ts draws it.
 */
import * as THREE from 'three';
import { MOVES, type Move } from './moves.ts';
import { rayWorld } from './world.ts';
import { HITBOX, PIERCER, PROJ, SIZES, SLIDE_HEIGHT, SLUG, SUIT_ORDER, SUITS, type SuitId } from './suits.ts';

/** Seconds of movement kept for everyone, at most this many times a second. */
export const SECONDS = 8;
const RATE = 40;
const SAMPLES = SECONDS * RATE;
/** Numbers in a position packet, see `packet` in net.ts. */
const WIDE = 14;
/** Eight people and bots, and a few who came or went in the last seconds. */
const TRACKS = 10;
const EVENTS = 640;
/** Room for where a shot left from and nine pellets. */
const NUMBERS = 30;

interface Track {
  id: string;
  name: string;
  color: number;
  /** how many samples were ever written; the newest is at (count - 1) % SAMPLES */
  count: number;
  t: Float64Array;
  s: Float32Array;
}

export type EventKind = 'shot' | 'launch' | 'blast' | 'slam' | 'field' | 'drop' | 'break';

/** Something that happened. The objects are reused, so do not hold on to one while recording. */
export interface TapeEvent {
  kind: EventKind;
  t: number;
  by: string;
  /** weapon name */
  what: string;
  /** projectile kind, a colour, or how far a landing reaches */
  n: number;
  /** how many of `v` are used: a point, then a direction or more points */
  size: number;
  v: Float32Array;
}

/** What a fighter was doing at one moment. */
export interface Look {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  suit: SuitId;
  dead: boolean;
  thrusting: boolean;
  grounded: boolean;
  slideT: number;
  overT: number;
  shielded: boolean;
  protected: boolean;
  cloaked: boolean;
  move: Move;
  suitT: number;
  armor01: number;
  reloadT: number;
  held: number;
  /** health left; -1 when an older version of the game did not say */
  hp: number;
}

export const newLook = (): Look => ({
  pos: new THREE.Vector3(), yaw: 0, pitch: 0, suit: 'marine', dead: false, thrusting: false, grounded: true, slideT: 0, overT: 0,
  shielded: false, protected: false, cloaked: false, move: 'none', suitT: 1, armor01: 0, reloadT: 1, held: 0, hp: 100,
});

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const ease = (k: number) => ((k = clamp(k, 0, 1)), k * k * (3 - 2 * k));
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Moments around the one asked for and how much each counts. Evens out positions and turns that came in steps. */
const TAPS: [dt: number, w: number][] = [[-0.075, 1], [-0.05, 2], [-0.025, 3], [0, 4], [0.025, 3], [0.05, 2], [0.075, 1]];

export class Tape {
  tracks: Track[] = Array.from({ length: TRACKS }, () => ({ id: '', name: '', color: 0, count: 0, t: new Float64Array(SAMPLES), s: new Float32Array(SAMPLES * WIDE) }));
  private events: TapeEvent[] = Array.from({ length: EVENTS }, () => ({ kind: 'shot' as EventKind, t: -1, by: '', what: '', n: 0, size: 0, v: new Float32Array(NUMBERS) }));
  private written = 0;
  /** nothing before this belongs to the same round on the same map */
  since = 0;

  /** Bytes it takes up, however long the game lasts. */
  get bytes() {
    return this.tracks.reduce((n, k) => n + k.t.byteLength + k.s.byteLength, 0) + this.events.reduce((n, e) => n + e.v.byteLength, 0);
  }

  track = (id: string) => this.tracks.find((k) => k.id === id && k.count > 0);

  /** The newest moment anything is known about. */
  get until() {
    return this.tracks.reduce((t, k) => Math.max(t, newest(k)), this.since);
  }

  /** Whether enough time has passed since someone was last noted, so that a packet is not made for nothing. */
  due(id: string, now: number) {
    const k = this.track(id);
    return !k || now - newest(k) >= 1 / RATE - 0.002;
  }

  /** Notes where someone is. Call every frame: it skips what says nothing new. */
  sample(id: string, name: string, color: number, now: number, packet: ArrayLike<number>) {
    let k = this.track(id);
    if (!k) {
      // Whoever has been quiet the longest makes room
      k = this.tracks.reduce((a, b) => (newest(b) < newest(a) ? b : a));
      k.count = 0;
      Object.assign(k, { id, name, color });
    }
    const last = (k.count - 1) % SAMPLES;
    const gap = k.count ? now - k.t[last] : 9;
    if (gap < 1 / RATE - 0.002) return;
    // Someone standing still is noted now and then, so that a later move does not look as if it began long ago
    if (gap < 0.1) {
      let same = true;
      for (let i = 0; i < WIDE && same; i++) same = i === 7 || Math.fround(packet[i] ?? -1) === k.s[last * WIDE + i];
      if (same) return;
    }
    const at = k.count++ % SAMPLES;
    k.t[at] = now;
    for (let i = 0; i < WIDE; i++) k.s[at * WIDE + i] = packet[i] ?? -1;
  }

  event(kind: EventKind, now: number, by: string, points: THREE.Vector3[], what = '', n = 0) {
    const e = this.events[this.written++ % EVENTS];
    e.kind = kind;
    e.t = now;
    e.by = by;
    e.what = what;
    e.n = n;
    e.size = Math.min(NUMBERS, points.length * 3);
    for (let i = 0; i < e.size; i++) e.v[i] = points[(i / 3) | 0].getComponent(i % 3);
  }

  /** What happened after `from`, up to and including `to`, oldest first. */
  between(from: number, to: number): TapeEvent[] {
    const list: TapeEvent[] = [];
    for (let i = Math.max(0, this.written - EVENTS); i < this.written; i++) {
      const e = this.events[i % EVENTS];
      if (e.t > from && e.t <= to) list.push(e);
    }
    return list;
  }

  /** Makes this an exact copy of another one. */
  copy(o: Tape) {
    this.tracks.forEach((k, i) => {
      const { id, name, color, count, t, s } = o.tracks[i];
      Object.assign(k, { id, name, color, count });
      k.t.set(t);
      k.s.set(s);
    });
    this.events.forEach((e, i) => {
      const { v, ...rest } = o.events[i];
      Object.assign(e, rest);
      e.v.set(v);
    });
    this.written = o.written;
    this.since = o.since;
  }

  /** Forgets everything, for another map or a new round. */
  clear(now = 0) {
    for (const k of this.tracks) k.count = 0;
    this.written = 0;
    this.since = now;
  }

  /** The newest sample of a track no later than `t`, or its oldest one. */
  private find(k: Track, t: number) {
    let lo = Math.max(0, k.count - SAMPLES);
    let hi = k.count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (k.t[mid % SAMPLES] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Reads how someone was at time `t` into `out`. False when nothing is known about them then. */
  look(id: string, t: number, out: Look): boolean {
    const k = this.track(id);
    if (!k) return false;
    const i = this.find(k, t);
    const a = i % SAMPLES;
    if (k.t[a] > t + 0.12 || t - k.t[a] > 0.6) return false;
    const { s } = k;
    const p = a * WIDE;
    const flags = s[p + 6];
    out.suit = SUIT_ORDER[s[p + 5]] ?? 'marine';
    out.dead = (flags & 1) > 0;
    out.thrusting = (flags & 2) > 0;
    out.shielded = (flags & 4) > 0;
    out.cloaked = (flags & 8) > 0;
    out.protected = (flags & 16) > 0;
    out.grounded = (flags & 32) > 0;
    out.slideT = flags & 64 ? 1 : 0;
    out.overT = flags & 128 ? 1 : 0;
    out.move = MOVES[s[p + 8]] ?? 'none';
    out.armor01 = s[p + 10];
    out.held = s[p + 12];
    out.hp = s[p + 13];
    // How far along something is runs on between samples, unless it started again
    const b = i + 1 < k.count ? (i + 1) % SAMPLES : a;
    const f = b === a ? 0 : clamp((t - k.t[a]) / (k.t[b] - k.t[a]), 0, 1);
    const run = (n: number) => (s[b * WIDE + n] > s[p + n] ? lerp(s[p + n], s[b * WIDE + n], f) : s[p + n]);
    out.suitT = run(9);
    out.reloadT = run(11);

    let x = 0, y = 0, z = 0, yaw = 0, pitch = 0, all = 0;
    this.place(k, t, MID);
    for (const [dt, w] of TAPS) {
      this.place(k, t + dt, TAP);
      // Not across a respawn: only what is part of the same movement counts
      if (TAP[5] !== MID[5] || Math.hypot(TAP[0] - MID[0], TAP[1] - MID[1], TAP[2] - MID[2]) > 6) continue;
      x += TAP[0] * w;
      y += TAP[1] * w;
      z += TAP[2] * w;
      yaw += turn(MID[3], TAP[3]) * w;
      pitch += TAP[4] * w;
      all += w;
    }
    out.pos.set(x / all, y / all, z / all);
    out.yaw = MID[3] + yaw / all;
    out.pitch = pitch / all;
    return true;
  }

  /** Place, view and whether they are dead at `t`, straight from one sample to the next. */
  private place(k: Track, t: number, out: number[]) {
    const i = this.find(k, t);
    const a = i % SAMPLES;
    const b = i + 1 < k.count ? (i + 1) % SAMPLES : a;
    const { s } = k;
    const p = a * WIDE;
    const q = b * WIDE;
    out[5] = s[p + 6] & 1;
    // A long gap means the page was asleep, and far apart means they started somewhere else
    const cut = a === b || k.t[b] - k.t[a] > 0.4 || (s[q + 6] & 1) !== out[5] || Math.hypot(s[q] - s[p], s[p + 1] - s[q + 1], s[q + 2] - s[p + 2]) > 6;
    const f = cut ? 0 : clamp((t - k.t[a]) / (k.t[b] - k.t[a]), 0, 1);
    for (let n = 0; n < 3; n++) out[n] = lerp(s[p + n], s[q + n], f);
    out[3] = s[p + 3] + turn(s[p + 3], s[q + 3]) * f;
    out[4] = lerp(s[p + 4], s[q + 4], f);
  }

  /** Since when someone had been alive without a break at time `t`, as far back as is known. */
  aliveSince(id: string, t: number) {
    const k = this.track(id);
    if (!k) return this.since;
    let i = this.find(k, t);
    const oldest = Math.max(0, k.count - SAMPLES);
    // Dead at that very moment: look at the life before
    while (i > oldest && k.s[(i % SAMPLES) * WIDE + 6] & 1) i--;
    for (; i > oldest; i--) {
      const a = (i - 1) % SAMPLES;
      if (k.s[a * WIDE + 6] & 1 || k.t[i % SAMPLES] - k.t[a] > 0.4) break;
    }
    return Math.max(this.since, k.t[i % SAMPLES]);
  }
}

const newest = (k: Track) => (k.count ? k.t[(k.count - 1) % SAMPLES] : -1);
const MID = [0, 0, 0, 0, 0, 0];
const TAP = [0, 0, 0, 0, 0, 0];

// ---- things in flight

export interface Flight {
  by: string;
  kind: number;
  t0: number;
  o: THREE.Vector3;
  d: THREE.Vector3;
  /** when and where it went off; Infinity while that is not known */
  t1: number;
  p: THREE.Vector3;
}

/** Where a projectile is at time `t`. It bends towards the spot where it was seen to go off. */
export function flightAt(f: Flight, t: number, out = new THREE.Vector3()) {
  const P = PROJ[f.kind] ?? PROJ[0];
  const at = (s: number, v: THREE.Vector3) => v.copy(f.o).addScaledVector(f.d, P.speed * s).setY(f.o.y + f.d.y * P.speed * s - (P.gravity * s * s) / 2);
  const s = Math.max(0, Math.min(t, f.t1) - f.t0);
  at(s, out);
  if (f.t1 === Infinity) return out;
  const all = f.t1 - f.t0;
  return out.addScaledVector(at(all, OFF).sub(f.p), all > 0 ? -s / all : -1);
}
const OFF = new THREE.Vector3();

const point = (e: TapeEvent, i = 0) => new THREE.Vector3(e.v[i * 3], e.v[i * 3 + 1], e.v[i * 3 + 2]);

/** Everything thrown or launched in a stretch of tape, each with the blast it ended in. */
export function flightsIn(tape: Tape, from: number, to: number): Flight[] {
  const list: Flight[] = [];
  for (const e of tape.between(from, to)) {
    if (e.kind === 'launch') list.push({ by: e.by, kind: e.n, t0: e.t, o: point(e), d: point(e, 1), t1: Infinity, p: new THREE.Vector3() });
    if (e.kind !== 'blast') continue;
    const p = point(e);
    const open = list.filter((f) => f.t1 === Infinity && f.by === e.by && f.kind === e.n);
    const best = open.sort((a, b) => flightAt(a, e.t).distanceTo(p) - flightAt(b, e.t).distanceTo(p))[0];
    if (best) Object.assign(best, { t1: e.t, p });
  }
  return list;
}

// ---- the kill

export interface Moment {
  killer: string;
  victim: string;
  /** when the last hit landed */
  t: number;
  how: 'shot' | 'blast' | 'slam' | 'unknown';
  /** the gun, or the name of whatever went off */
  weapon: string;
  /** what it hit: a spot on the body, or the middle of the blast */
  p: THREE.Vector3;
  /** how far behind the killer's screen showed everyone else, in seconds */
  late: number;
  flight?: Flight;
}

/** Names for what the killer card says went off, by projectile kind. */
const BLASTS = [SUITS.bastion.secondary.name, SUITS.kestrel.secondary.name, SUITS.marine.ability.name, SUITS.gyre.secondary.name];

/** How far a spot is from someone's body, and the way there. */
function offBody(p: THREE.Vector3, w: Look, out = GAP) {
  const [half, tall] = HITBOX[w.suit];
  const top = tall * (w.slideT > 0 ? SLIDE_HEIGHT : 1);
  return out.set(
    p.x - clamp(p.x, w.pos.x - half, w.pos.x + half),
    p.y - clamp(p.y, w.pos.y, w.pos.y + top),
    p.z - clamp(p.z, w.pos.z - half, w.pos.z + half),
  );
}
const GAP = new THREE.Vector3();

/** The delay, up to `most`, at which a body was where a shot found it. Small ones win when several fit. */
function delayFor(tape: Tape, id: string, t: number, p: THREE.Vector3, most: number): [late: number, off: number] {
  const w = newLook();
  let best: [number, number] = [0, Infinity];
  let least = Infinity;
  for (let late = 0; late <= most; late += 0.0125) {
    if (!tape.look(id, t - late, w)) break;
    const off = offBody(p, w).length();
    const score = off + late * 0.4;
    if (score < least) [least, best] = [score, [late, off]];
  }
  return best;
}

/**
 * Finds what killed someone: the last thing the killer did that reached them. Nothing says which it was, and shots and
 * kills travel separately, so it is worked out from who was where. `died` is when this screen heard of it.
 */
export function pickMoment(tape: Tape, killer: string, victim: string, died: number): Moment {
  const none: Moment = { killer, victim, t: died, how: 'unknown', weapon: '', p: new THREE.Vector3(), late: 0 };
  const w = newLook();
  if (tape.look(victim, died, w)) none.p.copy(w.pos).setY(w.pos.y + 1);
  let best = none;
  let least = Infinity;
  const offer = (m: Moment, off: number) => {
    // The nearest in time, and of things at once the one that hit best
    const score = Math.abs(m.t - died) + off * 0.6;
    if (score < least) [least, best] = [score, m];
  };
  const flights = flightsIn(tape, died - 5, died + 0.6);
  for (const e of tape.between(died - 0.7, died + 0.5)) {
    if (e.by !== killer) continue;
    if (e.kind === 'shot' && killer !== victim) {
      for (let i = 1; i < e.size / 3; i++) {
        const p = point(e, i);
        const [late, off] = delayFor(tape, victim, e.t, p, 0.8);
        if (off < 0.5) offer({ ...none, t: e.t, how: 'shot', weapon: e.what, p, late }, off);
      }
    } else if (e.kind === 'blast' || e.kind === 'slam') {
      const p = point(e);
      const [late, off] = delayFor(tape, victim, e.t, p, killer === victim ? 0 : 0.6);
      const reach = e.kind === 'slam' ? 7 : (PROJ[e.n] ?? PROJ[0]).splash * 1.1;
      if (off > reach) continue;
      const flight = e.kind === 'blast' ? flights.find((f) => f.t1 === e.t && f.by === e.by && f.p.distanceTo(p) < 0.01) : undefined;
      offer({ ...none, t: e.t, how: e.kind, weapon: e.kind === 'slam' ? 'Ground slam' : (BLASTS[e.n] ?? ''), p, late, flight }, off * 0.05);
    }
  }
  if (best !== none || killer === victim) return best;
  // On the killer's screen it hit, on this one it flew past: it goes off where it came closest
  for (const f of flights) {
    if (f.by !== killer) continue;
    let near = Infinity;
    let when = 0;
    for (let t = Math.max(f.t0, died - 0.6); t <= Math.min(f.t1, died + 0.3); t += 0.01) {
      if (!tape.look(victim, t, w)) continue;
      const off = offBody(flightAt(f, t, OFF2), w).length();
      if (off < near) [near, when] = [off, t];
    }
    if (near > (PROJ[f.kind] ?? PROJ[0]).splash) continue;
    const p = flightAt(f, when);
    offer({ ...none, t: when, how: 'blast', weapon: BLASTS[f.kind] ?? '', p, flight: { ...f, t1: when, p } }, near * 0.05);
  }
  return best;
}
const OFF2 = new THREE.Vector3();

// ---- the camera

/** How far the view has pulled out of the helmet: 0 in first person, 1 behind the suit. It starts once the helmet has closed. */
export const pulledOut = (suit: SuitId, suitT: number) => (suit === 'marine' ? 0 : ease((suitT - 0.72) / 0.28));

const FWD = new THREE.Vector3();
const SIDE = new THREE.Vector3();
const ARM = new THREE.Vector3();

/** Where someone's camera is when they stand like this and look that way: their eyes, or over the shoulder of their suit. */
export function eyeOf(w: Look, eye: number, yaw: number, pitch: number, out = new THREE.Vector3()) {
  const far = pulledOut(w.suit, w.suitT);
  out.copy(w.pos).y += lerp(eye, SIZES[w.suit].height * 0.86, far);
  if (!far) return out;
  const cp = Math.cos(pitch);
  FWD.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  SIDE.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const [side, back, up] = SUITS[w.suit].camera;
  ARM.copy(SIDE).multiplyScalar(side).addScaledVector(FWD, -back).y += up;
  const len = ARM.length() * far;
  ARM.normalize();
  return out.addScaledVector(ARM, Math.max(Math.min(0.4, len), Math.min(len, rayWorld(out, ARM) - 0.25)));
}

export interface Aim {
  yaw: number;
  pitch: number;
}

/** The view that puts the crosshair on `p`. The camera moves as it turns, so this closes in on it. */
export function aimAt(w: Look, eye: number, p: THREE.Vector3, from: Aim = w): Aim {
  const a = { yaw: from.yaw, pitch: from.pitch };
  for (let i = 0; i < 6; i++) {
    const d = GAP.copy(p).sub(eyeOf(w, eye, a.yaw, a.pitch, OFF));
    a.yaw = Math.atan2(-d.x, -d.z);
    a.pitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -1.5, 1.5);
  }
  return a;
}

/** Where the crosshair was when something was fired: along the middle of the shot, as far as it went. */
function target(e: TapeEvent) {
  const o = point(e);
  if (e.kind === 'launch') {
    // Lobbed ones leave a little above the crosshair, see `launch` in combat.ts
    const d = point(e, 1);
    d.y -= e.n === 2 ? 0.18 : e.n === 3 ? 0.08 : 0;
    return o.addScaledVector(d.normalize(), 25);
  }
  const n = e.size / 3 - 1;
  const way = new THREE.Vector3();
  let far = 0;
  for (let i = 1; i <= n; i++) {
    const d = point(e, i).sub(o);
    far += d.length() / n;
    way.add(d.normalize());
  }
  return o.addScaledVector(way.normalize(), far);
}

export type View = 'killer' | 'chase' | 'outside';

/** A kill ready to be shown. Ask it where everyone is at any moment between `start` and `end`. */
export class Clip {
  tape: Tape;
  m: Moment;
  start: number;
  end: number;
  flights: Flight[];
  /** blasts of things nobody was seen to launch */
  loose: TapeEvent[];
  /** how the last part is shown, and from when: a grenade is followed when its thrower had turned away */
  last: View = 'killer';
  cut = Infinity;
  /** the killer at the moment of the hit */
  killer = newLook();
  private fixes: { t: number; yaw: number; pitch: number }[] = [];
  private exact: Aim = { yaw: 0, pitch: 0 };
  /** how far the view was off that spot at the hit. Afterwards it stays on the victim, so that the fall is seen */
  private held?: Aim;
  /** the spot under the crosshair at the hit: a body is narrower than the box around it, so further in than the shot */
  private inside = new THREE.Vector3();
  private shift = new THREE.Vector3();
  private spot = new THREE.Vector3();
  private middle = new THREE.Vector3();
  private w = newLook();

  constructor(tape: Tape, m: Moment, lead: number, tail: number) {
    this.tape = tape;
    this.m = m;
    const own = m.killer === m.victim;
    this.end = Math.max(m.t, Math.min(m.t + tail, tape.until));
    // A throw is part of the story. Never from before the killer or the victim got there
    const fired = m.flight?.t0 ?? m.t;
    this.start = Math.max(Math.min(m.t - lead, Math.max(m.t - lead - 1.2, fired - 0.7)), tape.aliveSince(m.killer, fired) + 0.08, tape.aliveSince(m.victim, m.t - 0.05) + 0.08);
    this.start = Math.min(this.start, m.t - 0.4);
    this.flights = flightsIn(tape, this.start - 4, this.end);
    this.loose = tape.between(this.start, this.end).filter((e) => e.kind === 'blast' && !this.flights.some((f) => f.t1 === e.t && f.by === e.by && f.kind === e.n));
    if (m.flight) {
      const i = this.flights.findIndex((f) => f.t0 === m.flight!.t0 && f.by === m.killer && f.kind === m.flight!.kind && f.o.distanceTo(m.flight!.o) < 0.01);
      if (i >= 0) this.flights[i] = m.flight;
    }

    const v = newLook();
    this.inside.copy(m.p);
    if (tape.look(m.victim, m.t - m.late, v)) {
      // The spot that was hit lies on the body, a little inside its edge
      if (m.how === 'shot') offBody(m.p, v, this.shift);
      const [half, tall] = HITBOX[v.suit];
      const top = tall * (v.slideT > 0 ? SLIDE_HEIGHT : 1);
      v.pos.add(this.shift);
      this.inside.set(clamp(m.p.x, v.pos.x - half * 0.35, v.pos.x + half * 0.35), clamp(m.p.y, v.pos.y + top * 0.2, v.pos.y + top * 0.9), clamp(m.p.z, v.pos.z - half * 0.35, v.pos.z + half * 0.35));
      this.middle.copy(v.pos).y += SIZES[v.suit].height * 0.55;
    } else this.middle.copy(m.p);

    const w = this.w;
    const known = !own && tape.look(m.killer, m.t, this.killer);
    if (!known) {
      this.last = m.flight && !own ? 'chase' : 'outside';
      this.cut = this.last === 'chase' ? m.flight!.t0 : -Infinity;
    } else {
      for (const e of tape.between(this.start - 0.4, this.end)) {
        if (e.by !== m.killer || (e.kind !== 'shot' && e.kind !== 'launch') || !tape.look(m.killer, e.t, w)) continue;
        const a = aimAt(w, this.eye(e.t), target(e));
        this.fixes.push({ t: e.t, yaw: turn(w.yaw, a.yaw), pitch: a.pitch - w.pitch });
      }
      if (m.how === 'shot') {
        this.aim(m.t, w);
        const a = aimAt(w, this.eye(m.t), this.inside);
        this.exact = { yaw: turn(w.yaw, a.yaw), pitch: a.pitch - w.pitch };
      } else if (this.killer.dead || !this.inView(m.t)) {
        this.last = m.flight ? 'chase' : 'outside';
        this.cut = m.flight ? m.flight.t0 + 0.1 : m.t - 0.55;
      }
    }
    if (known && this.last === 'killer' && this.aim(m.t, w)) {
      const a = aimAt(w, this.eye(m.t), this.inside);
      this.held = { yaw: turn(a.yaw, w.yaw), pitch: w.pitch - a.pitch };
    }
    if (this.last === 'outside') this.spot.copy(this.vantage());
  }

  /** Whether the killer's own view shows the victim at `t`, near enough to the middle and not behind a wall. */
  private inView(t: number) {
    const w = this.w;
    this.aim(t, w);
    const from = eyeOf(w, this.eye(t), w.yaw, w.pitch);
    const d = this.middle.clone().sub(from);
    const far = d.length();
    const cp = Math.cos(w.pitch);
    FWD.set(-Math.sin(w.yaw) * cp, Math.sin(w.pitch), -Math.cos(w.yaw) * cp);
    return d.angleTo(FWD) < 0.36 && rayWorld(from, d.divideScalar(far)) > far - 0.6;
  }

  /** A clear place to watch from, a few metres off and to one side, with the killer in view too when there is one. */
  private vantage() {
    const other = this.m.killer === this.m.victim ? undefined : this.killer.pos.clone().setY(this.killer.pos.y + 1.5);
    const spot = this.middle.clone().setY(this.middle.y + 3);
    let most = -Infinity;
    const d = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      const a = (i / 12) * Math.PI * 2 + (i < 12 ? 0 : 0.26);
      d.set(Math.cos(a), i < 12 ? 0.36 : 0.75, Math.sin(a)).normalize();
      const room = Math.min(8, rayWorld(this.middle, d) - 0.4);
      const p = this.middle.clone().addScaledVector(d, room);
      let score = room + (i < 12 ? 0.5 : 0);
      if (other) {
        const way = p.clone().sub(other);
        const far = way.length();
        if (rayWorld(other, way.divideScalar(far)) < far - 0.2) score -= 4;
        // From the side, so neither hides the other
        score -= Math.abs(way.dot(OFF.copy(this.middle).sub(other).setY(0).normalize())) * 1.5;
      }
      if (score > most) [most] = [score, spot.copy(p)];
    }
    return spot;
  }

  /** How high the eyes are on foot: they drop into a slide and come back up. */
  private eye(t: number) {
    let n = 0;
    for (const dt of [0, 0.03, 0.06, 0.09]) n += this.tape.look(this.m.killer, t - dt, EYE) && EYE.slideT > 0 ? 0.95 : 1.62;
    return n / 4;
  }

  /** The killer at `t`, with the view brought in line with what they are known to have shot at. */
  private aim(t: number, out: Look) {
    if (!this.tape.look(this.m.killer, t, out)) return false;
    let yaw = 0;
    let pitch = 0;
    let all = 0.35;
    // Shots scatter, so several near each other are averaged; away from any, the view is as it was sent
    for (const f of this.fixes) {
      const k = Math.exp(-(((t - f.t) / 0.11) ** 2));
      yaw += f.yaw * k;
      pitch += f.pitch * k;
      all += k;
    }
    // The shot that counts is on the spot, exactly
    const k = t < this.m.t ? ease(1 - (this.m.t - t) / 0.3) : 1 - ease((t - this.m.t) / 0.8);
    out.yaw += yaw / all + this.exact.yaw * k;
    out.pitch = clamp(out.pitch + pitch / all + this.exact.pitch * k, -1.5, 1.5);
    if (this.held && t > this.m.t) {
      const a = aimAt(out, this.eye(t), this.inside);
      const yaw = a.yaw + this.held.yaw;
      const pitch = a.pitch + this.held.pitch;
      out.yaw = yaw + turn(yaw, out.yaw) * 0.15;
      out.pitch = lerp(pitch, out.pitch, 0.15);
    }
    return true;
  }

  /** How someone is at `t`, as the killer's screen had it. */
  look(id: string, t: number, out: Look): boolean {
    const { m } = this;
    if (id === m.killer && id !== m.victim) return this.aim(t, out);
    if (id !== m.victim) return this.tape.look(id, t - m.late, out);
    if (!this.tape.look(id, Math.min(t, m.t) - m.late, out)) return false;
    out.pos.addScaledVector(this.shift, ease(1 - (m.t - t) / 0.5));
    out.dead = t >= m.t;
    return true;
  }

  viewAt = (t: number): View => (t < this.cut ? 'killer' : this.last);

  /** Where to look from at `t`. */
  camera(t: number, at: THREE.Vector3, aim: Aim): View {
    const view = this.viewAt(t);
    const { flight, p } = this.m;
    if (view === 'killer') {
      this.aim(t, this.w);
      eyeOf(this.w, this.eye(t), (aim.yaw = this.w.yaw), (aim.pitch = this.w.pitch), at);
      return view;
    }
    const to = LOOK.copy(this.middle);
    if (view === 'chase') {
      // Along the path the projectile took, so never inside a wall, and it stops short of the blast
      const f = flight!;
      const short = 6 / PROJ[f.kind].speed;
      const back = Math.min(t - 0.17, f.t1 - short);
      flightAt(f, back, at);
      at.y += Math.min(0.45, rayWorld(at, UP) - 0.1);
      if (back < f.t0 && this.aim(Math.min(t, f.t0 + 0.17), this.w)) at.lerp(eyeOf(this.w, this.eye(t), this.w.yaw, this.w.pitch, OFF2), clamp((f.t0 - back) / 0.17, 0, 1));
      to.lerp(flightAt(f, t, OFF2), 1 - ease((t - f.t1 + 0.55) / 0.5));
      if (t < f.t1 && to.distanceTo(at) < 1) to.copy(p);
    } else at.copy(this.spot);
    const d = to.sub(at);
    aim.yaw = Math.atan2(-d.x, -d.z);
    aim.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    return view;
  }
}
const EYE = newLook();
const LOOK = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** How fast a clip runs at `t`. Slow motion starts just before the hit and lasts until the body gives way. */
export function pace(t: number, hit: number, slow: boolean) {
  if (!slow) return 1;
  const into = ease((t - (hit - 0.16)) / 0.1);
  const out = ease((t - (hit + 0.22)) / 0.2);
  return 1 - 0.82 * into * (1 - out);
}

/** Seconds a clip takes to watch from `t` on. */
export function lengthOf(c: Pick<Clip, 'm' | 'end'>, t: number, slow: boolean) {
  if (!slow) return Math.max(0, c.end - t);
  let n = 0;
  for (; t < c.end; t += 0.01) n += 0.01 / pace(t, c.m.t, true);
  return n;
}

/** The colour of a gun's shots, by name. */
export const GUNS = new Map([...Object.values(SUITS).map((s) => s.weapon), PIERCER, SLUG].map((w) => [w.name, w]));
