/**
 * A round in progress: four fighters, what they do to each other and to the building, and what that sounds like. Every
 * screen runs one. The host's also decides: it moves the clock, the vaults, takedowns and alarms, and what bots do. Pure, so
 * hundreds of rounds can be played without a screen.
 */
import * as THREE from 'three';
import { rayBox, rayWorld } from '../world.ts';
import { clear, Light, type Smoke } from './light.ts';
import { heist } from './map.ts';
import { facing, inDuct, letGo, newMover, place, ride, sideOf, stepGuard, stepSpy, type Mover, type Want } from './move.ts';
import { GADGETS, GUARD, GUN, LOUD, ROUND, SCAN, SMASH, TAKEDOWN, TRAP, VAULT, type Gadget } from './numbers.ts';
import {
  active, canGrab, end, exitsOpen, exposure, guardsOf, handsFull, isDown, lookDir, newFighter, newGait, newRound, sideOf as sideOfSeat, spiesOf, stepNoise, tallOf, tickRound, wound,
  botSeat, type Fighter, type Noise, type NoiseKind, type Round,
} from './rules.ts';

export type P3 = [number, number, number];
/** What somebody does that the others have to know. `s` is their seat. */
export type Act =
  | { k: 'shot'; s: number; a: P3; b: P3; hit: number }
  | { k: 'dart'; s: number; a: P3; b: P3; lamp: number; trap: number }
  | { k: 'throw'; s: number; what: 'noise' | 'smoke'; a: P3; v: P3 }
  | { k: 'trap'; s: number; a: P3 }
  | { k: 'untrap'; s: number; id: number }
  | { k: 'scan'; s: number; a: P3 }
  | { k: 'smash'; s: number; a: P3; locker: number }
  | { k: 'grab'; s: number; on: number; /** where the spy was */ a: P3 }
  | { k: 'reload'; s: number }
  | { k: 'locker'; s: number; a: P3 };

/** Things that happen in a round, for sounds, lines on screen and effects. `n` is a seat, a vault or a lamp. */
export type News = 'round' | 'go' | 'end' | 'alarm' | 'opened' | 'exits' | 'trapped' | 'lamp' | 'hurt' | 'out' | 'last' | 'grabbed' | 'freed' | 'down' | 'back' | 'extra';

/** Something thrown: flies, comes to rest, then does what it does. */
export interface Thrown {
  what: 'noise' | 'smoke';
  by: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  t: number;
  rests: boolean;
  beeps: number;
}
/** What a guard's tools show for a moment: someone was here. */
export interface Mark {
  at: THREE.Vector3;
  t: number;
  how: 'scan' | 'smash';
}
export interface Kit {
  mag: number;
  wait: number;
  reload: number;
  scan: number;
  trap: number;
  smash: number;
  /** what is left of a gadget just used here, until the host has counted it too */
  left: Partial<Record<Gadget, { n: number; t: number }>>;
}
const newKit = (): Kit => ({ mag: GUN.mag, wait: 0, reload: 0, scan: 4, trap: 0, smash: 0, left: {} });
/** How long the host's word on a gadget may take. */
const WORD = 3;
/** A vault counts as being worked on for this long after the last bit, so that a hitch in the connection is no end of it. */
const PAUSE = 0.35;

const v3 = (p: ArrayLike<number>) => new THREE.Vector3(p[0], p[1], p[2]);
const arr = (p: THREE.Vector3): P3 => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
const dir = new THREE.Vector3();
const eye = new THREE.Vector3();
const a = new THREE.Vector3();

export class Game {
  round: Round = newRound([0, 1, 2, 3].map(botSeat));
  /** decides for everybody */
  host = true;
  fighters: Fighter[] = [0, 1, 2, 3].map(newFighter);
  /** fighters moved on this computer: the player's own, and bots on the host's */
  movers: (Mover | undefined)[] = [];
  kits: Kit[] = [0, 1, 2, 3].map(newKit);
  light = new Light(heist.lamps);
  clouds: (Smoke & { t: number })[] = [];
  thrown: Thrown[] = [];
  marks: Mark[] = [];
  /** scanners about to go off */
  scans: { s: number; at: THREE.Vector3; t: number }[] = [];
  /** seconds since each fighter last moved fast enough for a scanner */
  quiet = [9, 9, 9, 9];
  time = 0;
  /** the clock stands still, as long as people are still coming in */
  hold = false;
  /** seconds for which each vault still counts as being worked on, for the alarm */
  busy = [0, 0, 0];
  /** seconds for which some vault still counts as being opened, for the clock */
  private opening = 0;
  /** where everybody was lately, the newest last, for what others saw a moment ago */
  private trail: { t: number; at: THREE.Vector3 }[][] = [[], [], [], []];

  onNoise?: (n: Noise) => void;
  onNews?: (k: News, n: number) => void;
  /** what to show of something somebody did */
  effect?: (act: Act) => void;
  /** tells the others */
  send?: (act: Act) => void;

  private gaits = [0, 1, 2, 3].map(newGait);
  private was = { n: 0, corner: 0, phase: '', vaults: [0, 0, 0], told: [false, false, false], dark: 0, trips: 0, hp: [0, 0, 0, 0], out: [false, false, false, false], down: [false, false, false, false], grab: -1, extra: false };
  private nextTrap = 1;

  spy = (seat: number) => sideOfSeat(this.round, seat) === 'spy';
  active = (seat: number) => active(this.round, seat);

  /** Takes charge of moving somebody here, or gives them up. */
  own(seat: number, yes: boolean) {
    if (yes === !!this.movers[seat]) return;
    if (!yes) return void (this.movers[seat] = undefined);
    const old = this.fighters[seat];
    const m = newMover(seat);
    m.f.pos.copy(old.pos);
    Object.assign(m.f, { yaw: old.yaw, look: old.look, pitch: old.pitch, low: old.low, how: old.how, on: old.on, torch: old.torch });
    // Halfway into a locker or over a wall: on their feet at the closest place with room for them
    if (old.how === 'over' || old.how === 'hold') letGo(m);
    if (old.how === 'wall') facing(m);
    this.movers[seat] = m;
    this.fighters[seat] = m.f;
  }

  noise(kind: NoiseKind, at: THREE.Vector3, loud: number, by = -1) {
    this.onNoise?.({ kind, at: at.clone(), loud, by });
  }

  // ---- doing things. Each returns whether it happened

  private act(act: Act) {
    this.send?.(act);
    this.apply(act);
    return true;
  }
  eye(seat: number, out = eye) {
    const f = this.fighters[seat];
    return out.copy(f.pos).setY(f.pos.y + (this.spy(seat) ? (f.low ? 0.6 : 1.55) : GUARD.eye));
  }

  fire(seat: number, yaw: number, pitch: number, luck = Math.random) {
    const kit = this.kits[seat];
    const f = this.fighters[seat];
    if (this.round.phase !== 'play' || !this.active(seat) || kit.wait > 0 || kit.reload > 0) return false;
    if (!kit.mag) return this.reload(seat);
    kit.mag--;
    kit.wait = 1 / GUN.rate;
    const wide = Math.hypot(f.vel.x, f.vel.z) > GUARD.walk * 1.1 ? GUN.hasty : GUN.spread;
    const [r, t] = [Math.sqrt(luck()) * wide, luck() * Math.PI * 2];
    lookDir({ yaw: yaw + Math.cos(t) * r, pitch: pitch + Math.sin(t) * r }, dir);
    const from = this.eye(seat, a);
    let far = Math.min(GUN.range, rayWorld(from, dir));
    let hit = -1;
    for (const s of spiesOf(this.round)) {
      const g = this.fighters[s];
      if (!this.active(s) || g.how === 'hide') continue;
      const d = rayBox(from, dir, g.pos.x - 0.4, g.pos.y, g.pos.z - 0.4, g.pos.x + 0.4, g.pos.y + tallOf(g) + 0.05, g.pos.z + 0.4);
      if (d < far) (far = d), (hit = s);
    }
    return this.act({ k: 'shot', s: seat, a: arr(from), b: arr(from.clone().addScaledVector(dir, far)), hit });
  }
  reload(seat: number) {
    const kit = this.kits[seat];
    if (kit.reload > 0 || kit.mag >= GUN.mag || !this.active(seat)) return false;
    kit.reload = GUN.reload;
    return this.act({ k: 'reload', s: seat });
  }
  scan(seat: number) {
    if (this.round.phase !== 'play' || this.kits[seat].scan > 0 || !this.active(seat)) return false;
    this.kits[seat].scan = SCAN.rest;
    return this.act({ k: 'scan', s: seat, a: arr(this.fighters[seat].pos) });
  }
  trap(seat: number) {
    if (this.round.phase !== 'play' || this.kits[seat].trap > 0 || !this.active(seat)) return false;
    this.kits[seat].trap = TRAP.rest;
    return this.act({ k: 'trap', s: seat, a: arr(this.fighters[seat].pos) });
  }
  smash(seat: number) {
    const f = this.fighters[seat];
    if (this.round.phase !== 'play' || this.kits[seat].smash > 0 || !this.active(seat)) return false;
    this.kits[seat].smash = SMASH.rest;
    return this.act({ k: 'smash', s: seat, a: arr(f.pos), locker: this.lockerAhead(f) });
  }
  /** The locker a guard stands in front of. */
  lockerAhead(f: Fighter) {
    return heist.lockers.findIndex(({ at: [x, y, z] }) => {
      const away = Math.hypot(x - f.pos.x, z - f.pos.z);
      return Math.abs(y - f.pos.y) < 1 && away < SMASH.reach && -Math.sin(f.yaw) * (x - f.pos.x) - Math.cos(f.yaw) * (z - f.pos.z) > away * 0.5;
    });
  }
  /** Whom a spy could take down right now, or -1. */
  victim(seat: number) {
    if (this.round.phase !== 'play' || this.round.grab || !this.active(seat)) return -1;
    return guardsOf(this.round).find((g) => this.active(g) && canGrab(this.fighters[seat], this.fighters[g])) ?? -1;
  }
  grab(seat: number) {
    const on = this.victim(seat);
    return on >= 0 && this.act({ k: 'grab', s: seat, on, a: arr(this.fighters[seat].pos) });
  }
  /** The alarm of a guard within a spy's reach, which can be switched off by creeping up to it. */
  trapNear(p: THREE.Vector3) {
    return this.round.traps.find((t) => Math.hypot(t.at[0] - p.x, t.at[2] - p.z) < 1.5 && Math.abs(t.at[1] - p.y) < 1);
  }
  untrap(seat: number) {
    const t = this.trapNear(this.fighters[seat].pos);
    return !!t && this.active(seat) && this.act({ k: 'untrap', s: seat, id: t.id });
  }

  private spend(seat: number, what: Gadget) {
    const kit = this.kits[seat];
    const last = kit.left[what];
    const n = Math.min(this.round.seats[seat].gear[what], last && this.time - last.t < WORD ? last.n : Infinity);
    if (this.round.phase !== 'play' || !this.active(seat) || kit.wait > 0 || n <= 0 || handsFull(this.fighters[seat])) return false;
    kit.wait = 0.6;
    kit.left[what] = { n: n - 1, t: this.time };
    return true;
  }
  /** What a dart from here would put out: the lamp or alarm closest to where it points. */
  aimed(from: THREE.Vector3, way: THREE.Vector3) {
    const far = Math.min(GADGETS.dart.range, rayWorld(from, way));
    let [lamp, trap, least] = [-1, -1, 0.6];
    const near = (p: ArrayLike<number>) => {
      a.set(p[0], p[1], p[2]).sub(from);
      const along = a.dot(way);
      if (along < 0.3 || along > far + 0.7) return Infinity;
      const off = Math.sqrt(Math.max(0, a.lengthSq() - along * along)) - along * 0.012;
      return off < least && clear(from, a.set(p[0], p[1], p[2])) ? off : Infinity;
    };
    heist.lamps.forEach((l, i) => {
      const d = this.light.out.has(i) ? Infinity : near(l.at);
      if (d < least) (least = d), (lamp = i);
    });
    for (const t of this.round.traps) {
      const d = near([t.at[0], t.at[1] + 0.15, t.at[2]]);
      if (d < least) (least = d), (lamp = -1), (trap = t.id);
    }
    return { lamp, trap, far };
  }
  dart(seat: number, from: THREE.Vector3, way: THREE.Vector3) {
    if (!this.spend(seat, 'dart')) return false;
    const { lamp, trap, far } = this.aimed(from, way);
    const at = lamp >= 0 ? v3(heist.lamps[lamp].at) : from.clone().addScaledVector(way, far);
    return this.act({ k: 'dart', s: seat, a: arr(this.eye(seat)), b: arr(at), lamp, trap });
  }
  throw(seat: number, what: 'noise' | 'smoke', way: THREE.Vector3) {
    if (!this.spend(seat, what)) return false;
    const v = way.clone().multiplyScalar(GADGETS[what].speed);
    v.y += 2.5;
    return this.act({ k: 'throw', s: seat, what, a: arr(this.eye(seat)), v: arr(v) });
  }

  // ---- what somebody did, here or elsewhere

  apply(act: Act) {
    this.effect?.(act);
    const r = this.round;
    const { s } = act;
    const seat = r.seats[s];
    const host = this.host && r.phase === 'play';
    switch (act.k) {
      case 'shot':
        this.noise('shot', v3(act.a), LOUD.shot, s);
        if (host && act.hit >= 0) wound(r, act.hit, s);
        break;
      case 'reload':
        this.noise('reload', this.fighters[s].pos, LOUD.reload, s);
        break;
      case 'dart':
        this.noise('dart', v3(act.a), LOUD.dart, s);
        if (act.lamp >= 0) this.noise('glass', v3(act.b), LOUD.glass);
        if (host) {
          seat.gear.dart = Math.max(0, seat.gear.dart - 1);
          if (act.lamp >= 0 && !r.dark.includes(act.lamp)) r.dark.push(act.lamp);
          r.traps = r.traps.filter((t) => t.id !== act.trap);
        }
        break;
      case 'throw':
        this.thrown.push({ what: act.what, by: s, p: v3(act.a), v: v3(act.v), t: 0, rests: false, beeps: 0 });
        if (host) seat.gear[act.what] = Math.max(0, seat.gear[act.what] - 1);
        break;
      case 'trap':
        this.noise('trap', v3(act.a), 6, s);
        if (host) {
          const mine = r.traps.filter((t) => t.by === s);
          if (mine.length >= TRAP.most) r.traps.splice(r.traps.indexOf(mine[0]), 1);
          this.nextTrap = Math.max(this.nextTrap, ...r.traps.map((t) => t.id + 1));
          r.traps.push({ id: this.nextTrap++, at: act.a, by: s, arm: TRAP.arm });
        }
        break;
      case 'untrap':
        if (host) r.traps = r.traps.filter((t) => t.id !== act.id);
        break;
      case 'scan':
        this.noise('scan', v3(act.a), LOUD.scan, s);
        this.scans.push({ s, at: v3(act.a), t: SCAN.wait });
        break;
      case 'smash': {
        this.noise('smash', v3(act.a), LOUD.smash, s);
        const from = v3(act.a);
        for (const q of spiesOf(r)) {
          const f = this.fighters[q];
          if (!this.active(q)) continue;
          if (f.how === 'hide' && f.on === act.locker) {
            const m = this.movers[q];
            if (m) {
              // Out on the side that was banged on, and dazed
              const [x, , z] = heist.lockers[act.locker].at;
              const out = sideOf(act.locker, Math.atan2(-(from.x - x), -(from.z - z)));
              letGo(m);
              place(m, out, m.f.yaw);
              m.daze = SMASH.daze;
            }
          } else if (inDuct(f.pos) && Math.hypot(f.pos.x - from.x, f.pos.z - from.z) < SMASH.duct && Math.abs(f.pos.y - from.y) < 5) this.marks.push({ at: f.pos.clone(), t: SCAN.shown, how: 'smash' });
        }
        break;
      }
      case 'grab':
        this.noise('takedown', this.fighters[act.on].pos, LOUD.takedown * 0.6, s);
        if (host && !r.grab && this.active(s) && this.active(act.on) && (this.movers[s] ? canGrab(this.fighters[s], this.fighters[act.on], 1.6) : this.saw(v3(act.a), act.on))) r.grab = { by: s, on: act.on, t: 0, hp: seat.hp };
        break;
      case 'locker':
        this.noise('locker', v3(act.a), LOUD.locker, s);
        break;
    }
  }

  /**
   * Whether somebody on another screen can have had this guard in reach from `from`. What the spy saw counts, as with shots:
   * the guard was there a moment ago. Not when that is long past, or the guard would be caught from across the room.
   */
  private saw(from: THREE.Vector3, guard: number) {
    if (this.fighters[guard].pos.distanceTo(from) > TAKEDOWN.gone) return false;
    const near = (p: THREE.Vector3) => Math.hypot(p.x - from.x, p.z - from.z) < TAKEDOWN.reach * 1.6 && from.y - p.y > -1.6 && from.y - p.y < 4.6;
    return near(this.fighters[guard].pos) || this.trail[guard].some((q) => near(q.at));
  }

  // ---- time

  /** Moves someone of ours. */
  move(seat: number, w: Want, dt: number) {
    const m = this.movers[seat];
    if (!m) return;
    const r = this.round;
    const { grab } = r;
    if (r.phase === 'ready' || !this.active(seat)) {
      m.f.vel.set(0, 0, 0);
      if (r.phase !== 'ready' && this.spy(seat) === false) stepGuard(m, { ...w, wish: a.set(0, 0, 0) }, dt);
      return;
    }
    if (this.spy(seat)) {
      if (grab?.by === seat) return ride(m, this.fighters[grab.on]);
      if (m.f.how === 'hold') letGo(m, Math.sin(m.f.yaw) * 3, Math.cos(m.f.yaw) * 3);
      const was = m.f.how;
      stepSpy(m, w, dt);
      const to = m.over?.then;
      if ((to === 'hide' && was !== 'over') || (was === 'hide' && m.f.how === 'over')) this.act({ k: 'locker', s: seat, a: arr(m.f.pos) });
    } else stepGuard(m, w, dt, grab?.on === seat ? 0.55 : 1);
  }

  step(dt: number) {
    this.time += dt;
    this.fighters.forEach((f, i) => {
      const trail = this.trail[i];
      if (!trail.length || this.time - trail[trail.length - 1].t > 0.09) trail.push({ t: this.time, at: f.pos.clone() });
      while (trail.length && this.time - trail[0].t > TAKEDOWN.late) trail.shift();
    });
    if (this.host) this.decide(this.hold ? 0 : dt);
    else {
      // The next word from the host sets this right
      const { round: r } = this;
      if (!this.hold) r.left = Math.max(0, r.left - dt * (r.slow ? ROUND.slow : 1));
      for (const s of r.seats) if (s.back) s.back = Math.max(0.01, s.back - dt);
      // Whoever hosts next goes on with it
      this.opening = r.slow ? PAUSE : 0;
      for (const t of r.traps) t.arm -= dt;
    }
    this.notice(dt);
    const { round: r } = this;
    for (const k of this.kits) {
      if (k.reload > 0 && (k.reload -= dt) <= 0) k.mag = GUN.mag;
      k.wait -= dt;
      k.scan -= dt;
      k.trap -= dt;
      k.smash -= dt;
    }
    this.fighters.forEach((f, i) => {
      if (!this.active(i) || r.phase !== 'play') return;
      this.quiet[i] = f.how !== 'hide' && f.vel.length() > SCAN.still ? 0 : this.quiet[i] + dt;
      const spy = this.spy(i);
      const n = stepNoise(f, spy ? 'spy' : 'guard', this.gaits[i], spy && inDuct(f.pos), dt);
      if (n && n.loud > 0) this.noise(n.kind, f.pos, n.loud, i);
    });
    const torches = guardsOf(r).filter((g) => this.active(g)).map((g) => this.fighters[g]);
    for (const s of spiesOf(r)) this.fighters[s].shown = r.seats[s].out ? 0 : exposure(this.fighters[s], this.light, torches, this.clouds);

    for (const s of this.scans) {
      if ((s.t -= dt) > 0) continue;
      const seen = (p: THREE.Vector3) => p.distanceTo(s.at) < SCAN.reach && this.marks.push({ at: p.clone(), t: SCAN.shown, how: 'scan' });
      for (const q of spiesOf(r)) if (this.active(q) && this.quiet[q] < SCAN.recent) seen(this.fighters[q].pos);
      // A scanner cannot tell a noise maker from a person
      for (const t of this.thrown) if (t.what === 'noise') seen(t.p);
    }
    this.scans = this.scans.filter((s) => s.t > 0);
    this.marks = this.marks.filter((m) => (m.t -= dt) > 0);
    this.clouds = this.clouds.filter((c) => (c.t -= dt) > 0);
    for (const c of this.clouds) c.r = GADGETS.smoke.radius * Math.min(1, (GADGETS.smoke.seconds - c.t) * 2.5, c.t * 1.2);
    this.fly(dt);
  }

  private fly(dt: number) {
    for (const t of this.thrown) {
      t.t += dt;
      if (!t.rests) {
        for (let left = dt; left > 1e-6 && !t.rests; left -= 1 / 60) {
          const h = Math.min(left, 1 / 60);
          t.v.y -= 18 * h;
          const speed = t.v.length();
          const hit = rayWorld(t.p, dir.copy(t.v).divideScalar(speed || 1));
          if (hit > speed * h + 0.08) {
            t.p.addScaledVector(t.v, h);
            continue;
          }
          t.p.addScaledVector(dir, Math.max(0, hit - 0.08));
          // Which way the thing it hit faces: the way that is blocked by itself
          const blocked = (x: number, y: number, z: number) => rayWorld(t.p, a.set(x, y, z)) < 0.12;
          if (t.v.y < 0 && blocked(0, -1, 0)) {
            t.v.set(t.v.x * 0.5, t.v.y * -0.3, t.v.z * 0.5);
            if (t.v.y < 1) t.rests = true;
          } else if (t.v.y > 0 && blocked(0, 1, 0)) t.v.y *= -0.3;
          else {
            if (blocked(Math.sign(t.v.x), 0, 0)) t.v.x *= -0.4;
            if (blocked(0, 0, Math.sign(t.v.z))) t.v.z *= -0.4;
          }
        }
        if (t.t > 3) t.rests = true;
        if (t.rests) {
          t.t = 0;
          if (t.what === 'smoke') {
            this.clouds.push({ p: t.p.clone().setY(t.p.y + 1), r: 0.1, t: GADGETS.smoke.seconds });
            this.noise('smoke', t.p, LOUD.smoke);
          }
        }
      } else if (t.what === 'noise' && t.t > 0.4 + t.beeps * GADGETS.noise.every) {
        t.beeps++;
        this.noise('decoy', t.p, LOUD.decoy);
      }
    }
    this.thrown = this.thrown.filter((t) => !t.rests || (t.what === 'noise' && t.beeps < GADGETS.noise.beeps));
  }

  /** What only the host works out. */
  private decide(dt: number) {
    const before = this.round;
    const r = (this.round = tickRound(before, dt, Math.random(), (this.opening -= dt) > 0));
    if (r.phase !== 'play') return;
    const spies = spiesOf(r);
    for (const t of r.traps) t.arm -= dt;

    const g = r.grab;
    if (g) {
      g.t += dt;
      const [s, on] = [this.fighters[g.by], this.fighters[g.on]];
      if (!this.active(g.by) || r.seats[g.by].hp < g.hp || s.pos.distanceTo(on.pos) > TAKEDOWN.apart) r.grab = undefined;
      else if (g.t >= TAKEDOWN.seconds) {
        r.grab = undefined;
        r.by = g.by;
        r.seats[g.on].back = GUARD.down;
      }
    }

    const enough = exitsOpen(r);
    let told = false;
    heist.vaults.forEach(({ at: [x, y, z] }, i) => {
      if (r.vaults[i] >= 1) return;
      const n = spies.filter((s) => {
        const f = this.fighters[s];
        return this.active(s) && f.how === 'foot' && Math.hypot(f.pos.x - x, f.pos.z - z) < VAULT.reach && Math.abs(f.pos.y - y) < 1 && f.vel.length() < VAULT.still;
      }).length;
      if (n) r.vaults[i] = Math.min(1, r.vaults[i] + ((n > 1 ? VAULT.two : 1) * dt) / VAULT.seconds);
      // Only what they still need, and only while it gets on
      if (n && !enough) (this.opening = PAUSE), (told ||= r.vaults[i] >= VAULT.alarm);
      if (r.vaults[i] >= 1) r.by = spies.find((s) => Math.hypot(this.fighters[s].pos.x - x, this.fighters[s].pos.z - z) < VAULT.reach);
    });

    if (!enough && exitsOpen(r)) (this.opening = 0), (r.left = Math.max(r.left, ROUND.getaway));
    // The clock would give a spy away before the guards are told. With no time left there is nothing to hide any more
    r.slow = this.opening > 0 && (told || r.slow || !r.left);

    for (const t of r.traps) {
      if (t.arm > 0) continue;
      const s = spies.find((q) => {
        const f = this.fighters[q];
        return this.active(q) && f.how === 'foot' && f.vel.length() > TRAP.still && Math.hypot(f.pos.x - t.at[0], f.pos.z - t.at[2]) < TRAP.reach && Math.abs(f.pos.y - t.at[1]) < 1.6 && clear(a.copy(f.pos).setY(f.pos.y + 0.4), eye.set(t.at[0], t.at[1] + 0.3, t.at[2]));
      });
      if (s === undefined) continue;
      r.traps = r.traps.filter((q) => q !== t);
      r.trips = { n: r.trips.n + 1, at: t.at };
      break;
    }

    if (exitsOpen(r))
      for (const s of spies) {
        const { pos } = this.fighters[s];
        if (this.active(s) && heist.exits.some(({ at: [x, y, z] }) => Math.hypot(pos.x - x, pos.z - z) < ROUND.exit && Math.abs(pos.y - y) < 1)) return end(r, 'spy', 'away', s);
      }
  }

  /** Finds out what changed in the round since last time, wherever that was decided. */
  private notice(dt: number) {
    const { round: r, was } = this;
    const tell = (k: News, n = 0) => this.onNews?.(k, n);
    if (was.n !== r.n || was.corner !== r.corner || (was.phase !== 'ready' && r.phase === 'ready')) this.begin();
    this.light.out = r.dark.length === was.dark ? this.light.out : new Set(r.dark);
    if (r.dark.length > was.dark) for (const l of r.dark.slice(was.dark)) tell('lamp', l);
    was.dark = r.dark.length;
    if (was.phase !== r.phase) {
      was.phase = r.phase;
      if (r.phase === 'play') tell('go');
      if (r.phase === 'end') tell('end');
    }
    // Time is up, and somebody is still at a vault
    const extra = r.phase === 'play' && r.left <= 0 && r.slow;
    if (extra && !was.extra) tell('extra');
    was.extra = extra;
    r.vaults.forEach((v, i) => {
      if (v > was.vaults[i]) this.busy[i] = 0.7;
      else this.busy[i] -= dt;
      if (v >= 1 && was.vaults[i] < 1) {
        this.noise('vault', v3(heist.vaults[i].at), LOUD.vault * 2);
        tell('opened', i);
        if (r.vaults.filter((q) => q >= 1).length === VAULT.need) tell('exits');
      } else if (v >= VAULT.alarm && v < 1 && this.busy[i] > 0 && !was.told[i]) (was.told[i] = true), tell('alarm', i);
      // Gone for a while: the next try is news again
      if (this.busy[i] < -6) was.told[i] = false;
      was.vaults[i] = v;
    });
    if (r.trips.n > was.trips) {
      this.noise('trap', v3(r.trips.at), LOUD.trap);
      tell('trapped', r.trips.n);
    }
    was.trips = r.trips.n;
    r.seats.forEach((s, i) => {
      if (s.hp < was.hp[i] && r.phase !== 'ready') {
        tell('hurt', i);
        // Nobody holds on to a wall with that
        const m = this.movers[i];
        if (m && ['wall', 'climb', 'hang'].includes(m.f.how)) letGo(m), (m.daze = 0.4), (m.rest = 0.9);
      }
      if (s.out && !was.out[i]) {
        tell('out', i);
        if (r.phase === 'play' && spiesOf(r).some((q) => !r.seats[q].out)) tell('last', spiesOf(r).find((q) => !r.seats[q].out));
      }
      const down = s.back !== null;
      if (down && !was.down[i]) {
        this.noise('takedown', this.fighters[i].pos, LOUD.takedown, r.by);
        tell('down', i);
      }
      if (!down && was.down[i] && r.phase === 'play') {
        const m = this.movers[i];
        // Back on the far side of the building
        const post = [...heist.posts].sort((p, q) => v3(q).distanceTo(this.fighters[i].pos) - v3(p).distanceTo(this.fighters[i].pos))[0];
        if (m) place(m, post, Math.atan2(post[0], post[2]));
        this.kits[i] = newKit();
        tell('back', i);
      }
      was.hp[i] = s.hp;
      was.out[i] = s.out;
      was.down[i] = down;
    });
    const on = r.grab?.on ?? -1;
    if (on !== was.grab) {
      if (on >= 0) tell('grabbed', on);
      else if (!isDown(r, was.grab)) tell('freed', was.grab);
      was.grab = on;
    }
  }

  /** Everybody to their places. */
  private begin() {
    const { round: r, was } = this;
    Object.assign(was, { n: r.n, corner: r.corner, phase: r.phase === 'ready' ? 'ready' : was.phase, vaults: [...r.vaults], told: [false, false, false], dark: 0, trips: r.trips.n, hp: r.seats.map((s) => s.hp), out: r.seats.map((s) => s.out), down: r.seats.map((s) => s.back !== null), grab: -1, extra: false });
    this.light.out = new Set();
    this.clouds = [];
    this.thrown = [];
    this.marks = [];
    this.scans = [];
    this.busy = [0, 0, 0];
    this.opening = 0;
    this.trail = [[], [], [], []];
    this.quiet = [9, 9, 9, 9];
    this.kits = this.kits.map(newKit);
    if (r.phase === 'ready') {
      spiesOf(r).forEach((s, i) => this.put(s, heist.starts[r.corner][i]));
      // Never the post next to where the spies come from
      const far = [...heist.posts].sort((p, q) => Math.hypot(q[0] - heist.starts[r.corner][0][0], q[2] - heist.starts[r.corner][0][2]) - Math.hypot(p[0] - heist.starts[r.corner][0][0], p[2] - heist.starts[r.corner][0][2]));
      guardsOf(r).forEach((s, i) => this.put(s, far[(i * 2 + (r.n >> 1)) % far.length]));
    }
    this.onNews?.('round', r.n);
  }
  private put(seat: number, at: ArrayLike<number>) {
    const m = this.movers[seat];
    if (m) place(m, at, Math.atan2(at[0], at[2]));
    else this.fighters[seat].pos.set(at[0], at[1], at[2]);
  }
}
