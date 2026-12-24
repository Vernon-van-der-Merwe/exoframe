/** Rounds, sides, seats, seeing and hearing. The same for people and bots. Pure: the host steps it, everybody reads it. */
import * as THREE from 'three';
import { beamAt, clear, parts, smoked, type Light, type Smoke, type Torch } from './light.ts';
import { floorOf } from './map.ts';
import { GADGETS, GUARD, GUN, LOUD, ROUND, SEEN, SPY, TAKEDOWN, VAULT, type Gadget } from './numbers.ts';

export type Side = 'spy' | 'guard';
/** What a spy is doing with their hands: on foot, flat on a wall, up a pipe, under a beam, in a locker, on a guard's back, or on the way between two of these. */
export type How = 'foot' | 'climb' | 'hang' | 'hide' | 'hold' | 'over' | 'wall';

/** One of the four places in a match: 0 and 1 are one team, 2 and 3 the other. Bots sit where nobody does. */
export interface Seat {
  id: string;
  name: string;
  bot: boolean;
  color: number;
  hp: number;
  /** spies: shot, out until the next round */
  out: boolean;
  /** guards: their power cell was torn out. Seconds until they are back, or null while standing */
  back: number | null;
  gear: Record<Gadget, number>;
}
export interface Trap {
  id: number;
  at: [number, number, number];
  /** who put it down, and seconds until it works */
  by: number;
  arm: number;
}
export type Why = 'away' | 'sweep' | 'caught' | 'time';
export interface Round {
  n: number;
  phase: 'ready' | 'play' | 'end';
  left: number;
  /** a vault is being opened: the clock runs slower, and does not run out */
  slow: boolean;
  seats: Seat[];
  wins: [number, number];
  /** the team that sneaks this round, and which corner it starts in */
  spies: 0 | 1;
  corner: number;
  /** 0 to 1 */
  vaults: number[];
  /** lamps that are out */
  dark: number[];
  traps: Trap[];
  /** how many alarms went off so far, and where the last one was */
  trips: { n: number; at: [number, number, number] };
  /** a takedown under way: which seat has which guard, and for how long already */
  grab?: { by: number; on: number; t: number; hp: number };
  won?: 0 | 1;
  why?: Why;
  /** the seat that did it */
  by?: number;
}

export const teamOf = (seat: number) => (seat >> 1) as 0 | 1;
export const sideOf = (r: Pick<Round, 'spies'>, seat: number): Side => (teamOf(seat) === r.spies ? 'spy' : 'guard');
export const spiesOf = (r: Pick<Round, 'spies'>) => (r.spies ? [2, 3] : [0, 1]);
export const guardsOf = (r: Pick<Round, 'spies'>) => (r.spies ? [0, 1] : [2, 3]);
export const isDown = (r: Round, seat: number) => r.seats[seat].back !== null;
/** Taking part right now: not shot, not lying about without a power cell. */
export const active = (r: Round, seat: number) => !r.seats[seat].out && !isDown(r, seat);
export const opened = (r: Round) => r.vaults.filter((v) => v >= 1).length;
export const exitsOpen = (r: Round) => opened(r) >= VAULT.need;

const fresh = (s: Seat): Seat => ({ ...s, hp: SPY.hp, out: false, back: null, gear: { dart: GADGETS.dart.uses, noise: GADGETS.noise.uses, smoke: GADGETS.smoke.uses }});
export const newSeat = (id: string, name: string, bot: boolean, color: number): Seat => fresh({ id, name, bot, color } as Seat);

export const newRound = (seats: Seat[], n = 1, spies: 0 | 1 = 0, wins: [number, number] = [0, 0], corner = 0): Round => ({
  n, phase: 'ready', left: ROUND.ready, slow: false, seats: seats.map(fresh), wins, spies, corner, vaults: [0, 0, 0], dark: [], traps: [], trips: { n: 0, at: [0, 0, 0] },
});

/** The match is decided: the next round starts it all over. */
export const matchOver = (r: Round) => r.phase === 'end' && Math.max(...r.wins) >= ROUND.first;

const nextRound = (r: Round, luck: number) =>
  newRound(r.seats, r.n + 1, r.spies ? 0 : 1, matchOver(r) ? [0, 0] : r.wins, Math.floor(luck * 4));

export function end(r: Round, side: Side, why: Why, by?: number) {
  if (r.phase !== 'play') return;
  const team = (side === 'spy' ? r.spies : 1 - r.spies) as 0 | 1;
  r.wins[team]++;
  Object.assign(r, { phase: 'end', left: ROUND.end, won: team, why, by, grab: undefined, slow: false });
}

/** The clock and everything that ends a round. `opening` is whether a spy is at work on a vault, which time does not cut short. Returns the round to go on with, which is another one when the next begins. */
export function tickRound(r: Round, dt: number, luck = Math.random(), opening = false): Round {
  r.left = Math.max(0, r.left - dt * (r.slow ? ROUND.slow : 1));
  if (r.phase === 'ready') {
    if (!r.left) Object.assign(r, { phase: 'play', left: ROUND.seconds });
    return r;
  }
  if (r.phase === 'end') return r.left ? r : nextRound(r, luck);
  for (const s of r.seats) if (s.back !== null && (s.back -= dt) <= 0) s.back = null;
  const spies = spiesOf(r);
  if (spies.every((s) => r.seats[s].out)) end(r, 'guard', 'caught', r.by);
  else if (ROUND.sweep && guardsOf(r).every((s) => isDown(r, s))) end(r, 'spy', 'sweep', r.by);
  else if (!r.left && !opening) end(r, 'guard', 'time');
  return r;
}

/** A guard's shot landed. */
export function wound(r: Round, seat: number, by: number, amount = GUN.damage) {
  const s = r.seats[seat];
  if (r.phase !== 'play' || s.out || sideOf(r, seat) !== 'spy') return;
  s.hp = Math.max(0, s.hp - amount);
  if (!s.hp) (s.out = true), (r.by = by);
}

// ---- who sits where

export interface Person {
  id: string;
  name: string;
  color: number;
  /** the seat they had when they left this room */
  had?: number;
}
const BOT_NAMES = ['Moss', 'Fern', 'Basalt', 'Sorrel'];
const BOT_COLORS = [0x8fd18a, 0x62c7c0, 0xd9a35a, 0xc98bd6];
export const botSeat = (i: number) => newSeat(`bot${i}`, BOT_NAMES[i], true, BOT_COLORS[i]);
/**
 * Gives everybody in the room a seat, in the order they came, and puts bots where nobody sits. Someone new takes over a bot
 * as it stands, also in the middle of a round, and whoever comes back gets their old seat if a bot has it. `together`
 * puts friends in one team; otherwise they are split up.
 */
export function seat(seats: Seat[], people: Person[], together: boolean): Seat[] {
  const next = seats.map((s, i) => {
    const p = people.find((q) => q.id === s.id);
    // Their bot goes on where they left
    return p ? { ...s, name: p.name, color: p.color } : s.bot ? s : { ...s, ...pick(botSeat(i)) };
  });
  for (const p of people) {
    if (next.some((s) => s.id === p.id)) continue;
    const free = next.map((s, i) => (s.bot ? i : -1)).filter((i) => i >= 0);
    if (!free.length) break;
    const mates = (i: number) => next.filter((s, k) => !s.bot && teamOf(k) === teamOf(i)).length;
    const idle = (i: number) => Number(next[i].out || next[i].back !== null);
    const i = free.includes(p.had!) ? p.had! : free.sort((a, b) => (together ? mates(b) - mates(a) : mates(a) - mates(b)) || idle(a) - idle(b) || a - b)[0];
    next[i] = { ...next[i], id: p.id, name: p.name, color: p.color, bot: false };
  }
  return next;
}
const pick = ({ id, name, bot, color }: Seat) => ({ id, name, bot, color });

// ---- being seen

/** What a spy's body is doing, for the picture only: move.ts sets it, figures.ts shows it. Sent as a place in this list. */
export const STUNTS = ['none', 'wallLeft', 'wallRight', 'wallKick', 'climb', 'mantle', 'vault', 'roll', 'leap', 'zip', 'balance', 'slide'] as const;
export type Stunt = (typeof STUNTS)[number];

/** What everybody knows about someone in the building. */
export interface Fighter {
  seat: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** which way the body faces, and which way they look, which for a spy is not the same */
  yaw: number;
  look: number;
  pitch: number;
  low: boolean;
  how: How;
  /** the locker they are in, or the pipe or beam they are on */
  on: number;
  torch: boolean;
  stunt: Stunt;
  /** how plain they are to see, 0 to 1 */
  shown: number;
}
export const newFighter = (seat: number): Fighter => ({ seat, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, look: 0, pitch: 0, low: false, how: 'foot', on: -1, torch: true, stunt: 'none', shown: 0 });

const beamFrom = new THREE.Vector3();
const beamDir = new THREE.Vector3();
export const lookDir = (f: Pick<Fighter, 'yaw' | 'pitch'>, out = new THREE.Vector3()) =>
  out.set(-Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), -Math.cos(f.yaw) * Math.cos(f.pitch));
/** The torch sits on the shoulder, a little below the eyes, and points where they look. Good until the next call. */
export function torchOf(f: Fighter): Torch {
  const a = f.yaw;
  beamFrom.set(f.pos.x + Math.cos(a) * 0.35, f.pos.y + GUARD.eye - 0.25, f.pos.z - Math.sin(a) * 0.35);
  return { from: beamFrom, dir: lookDir(f, beamDir) };
}

const part = new THREE.Vector3();
const ramp = (x: number, a: number, b: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export const tallOf = (f: Pick<Fighter, 'low' | 'how'>) => (f.how === 'wall' ? SPY.wall.tall : f.low || f.how === 'hang' ? SPY.crouched : SPY.tall.height);

/** How plain a spy is to see, from the light on them, how they stand and how fast they go. A torch on them counts in full. */
export function exposure(f: Fighter, light: Light, torches: Fighter[], clouds: Smoke[], exact = false) {
  if (f.how === 'hide') return 0;
  let most = 0;
  let sum = 0;
  let beam = 0;
  const heights = parts(tallOf(f));
  for (const h of heights) {
    part.copy(f.pos).setY(f.pos.y + h);
    const e = exact ? light.at(part) : light.near(part);
    most = Math.max(most, e);
    sum += e;
    for (const g of torches) if (g.torch) beam = Math.max(beam, beamAt(torchOf(g), part, clouds));
  }
  const speed = f.vel.length();
  const stance = f.how === 'hang' ? SEEN.hanging : f.how === 'wall' ? SEEN.wall : f.low ? SEEN.low : SEEN.tall;
  const pace = speed < 0.4 ? SEEN.still : speed < (f.how === 'wall' ? SPY.wall.down : SPY.walk) * 1.15 ? SEEN.walk : SEEN.run;
  return Math.min(1, Math.max(((most + sum / heights.length) / 2) * stance * pace, beam));
}
/** How much of a spy a guard can make out at this distance, 0 to 1. Both what a guard's screen draws and what bots go by. */
export const plain = (shown: number, away: number) => Math.max(ramp(shown, SEEN.dark, SEEN.plain), 1 - ramp(away, SEEN.close * 0.7, SEEN.close * 1.5));

/** Half the width of a guard's view, as on a usual screen. */
export const VIEW = 0.8;
const eye = new THREE.Vector3();
/** What a guard makes of a spy right now: 0 when out of view, behind something or in the dark. */
export function sees(g: Fighter, s: Fighter, clouds: Smoke[], view = VIEW) {
  if (s.how === 'hide') return 0;
  eye.copy(g.pos).setY(g.pos.y + GUARD.eye);
  const dx = s.pos.x - g.pos.x;
  const dz = s.pos.z - g.pos.z;
  const away = Math.hypot(dx, dz);
  const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - g.yaw), Math.cos(Math.atan2(-dx, -dz) - g.yaw)));
  if (away > 0.8 && turn > view) return 0;
  // Up a wall they have to look up. Down at their feet everybody does without thinking
  if (Math.atan2(s.pos.y + tallOf(s) * 0.5 - eye.y, away) - g.pitch > GUARD.tall) return 0;
  const k = plain(s.shown, eye.distanceTo(part.copy(s.pos).setY(s.pos.y + tallOf(s) * 0.6)));
  if (k < 0.02) return 0;
  const heights = parts(tallOf(s));
  const open = heights.filter((h) => clear(eye, part.copy(s.pos).setY(s.pos.y + h)) && !smoked(eye, part, clouds)).length;
  return (k * open) / heights.length;
}

// ---- being heard

export type NoiseKind = 'step' | 'heavy' | 'rattle' | 'climb' | 'land' | 'shot' | 'smash' | 'decoy' | 'glass' | 'smoke' | 'vault' | 'takedown' | 'trap' | 'scan' | 'reload' | 'locker' | 'dart' | 'torch';
export interface Noise {
  at: THREE.Vector3;
  loud: number;
  kind: NoiseKind;
  /** the seat that made it, or -1 */
  by: number;
}
const ear = new THREE.Vector3();
const source = new THREE.Vector3();
/** How clearly someone standing at `feet` hears it, 0 to 1. Walls and floors take their share, open ways do not. */
export function heard(feet: THREE.Vector3, n: Pick<Noise, 'at' | 'loud'>) {
  ear.copy(feet).setY(feet.y + 1.4);
  source.copy(n.at).setY(n.at.y + 0.5);
  const d = ear.distanceTo(source);
  if (d >= n.loud) return 0;
  let reach = n.loud;
  if (!clear(ear, source)) reach *= LOUD.wall * (floorOf(feet.y) !== floorOf(n.at.y) ? LOUD.floor / LOUD.wall : 1);
  return Math.max(0, 1 - d / reach);
}

// ---- takedowns

/** Whether a spy can reach a guard's power cell: from right behind, or from above. */
/** Climbing takes both hands: no gadgets. */
export const handsFull = (f: Fighter) => f.how === 'wall' || f.how === 'climb';

export function canGrab(spy: Fighter, guard: Fighter, slack = 1) {
  if (spy.how === 'hide' || spy.how === 'hold' || spy.how === 'over') return false;
  const dx = spy.pos.x - guard.pos.x;
  const dz = spy.pos.z - guard.pos.z;
  const away = Math.hypot(dx, dz);
  const up = spy.pos.y - guard.pos.y;
  if (up > TAKEDOWN.above && up < 4.2 && away < TAKEDOWN.aside * slack) return clear(ear.copy(spy.pos).setY(spy.pos.y + 0.4), source.copy(guard.pos).setY(guard.pos.y + 2.4));
  const behind = Math.sin(guard.yaw) * dx + Math.cos(guard.yaw) * dz > Math.cos((62 * Math.PI) / 180) * away;
  return Math.abs(up) < 1.2 && away < TAKEDOWN.reach * slack && (behind || away < 0.3) && clear(ear.copy(spy.pos).setY(spy.pos.y + 0.7), source.copy(guard.pos).setY(guard.pos.y + 1.2));
}

/** What somebody's ears remember of one fighter, to tell their next step. */
export interface Gait {
  gone: number;
  fall: number;
  left: boolean;
}
export const newGait = (): Gait => ({ gone: 0, fall: 0, left: false });
/**
 * The noise of moving: worked out from how someone moves, by everybody who has to hear it, so it is never sent. Returns
 * a noise at the moment of a step or a landing.
 */
export function stepNoise(f: Fighter, side: Side, g: Gait, duct: boolean, dt: number): { kind: NoiseKind; loud: number } | undefined {
  const speed = Math.hypot(f.vel.x, f.vel.z);
  const fell = g.fall;
  g.fall = f.how === 'foot' ? Math.min(0, f.vel.y) : 0;
  const guard = side === 'guard';
  const wall = f.stunt === 'wallLeft' || f.stunt === 'wallRight';
  if (f.how === 'foot' && fell < -6.5 && f.vel.y > fell * 0.3) {
    if (f.stunt === 'roll') return { kind: 'step', loud: LOUD.roll };
    const k = Math.min(1, (-fell - 6.5) / 9);
    const [low, high] = LOUD.land;
    return { kind: 'land', loud: guard ? LOUD.guardLand : (low + (high - low) * k) * (f.low ? 0.65 : 1) };
  }
  if (f.how === 'climb') g.gone += Math.abs(f.vel.y) * dt;
  else if (f.how === 'wall') g.gone += f.vel.length() * dt;
  else if (f.stunt === 'zip') g.gone += speed * dt * 0.5;
  else if (f.how === 'hang' || (f.how === 'foot' && (wall || (Math.abs(f.vel.y) < 2 && f.stunt !== 'leap')))) g.gone += speed * dt;
  const stride = guard ? 1.9 : f.how === 'foot' && !f.low ? 1.7 : 0.9;
  if (g.gone < stride) return;
  g.gone = 0;
  g.left = !g.left;
  if (guard) return { kind: 'heavy', loud: speed > (GUARD.walk + GUARD.run) / 2 ? LOUD.guardRun : LOUD.guardWalk };
  if (f.stunt === 'zip') return { kind: 'climb', loud: LOUD.zip };
  if (wall) return { kind: 'step', loud: LOUD.wallRun };
  if (f.stunt === 'roll') return;
  if (f.how === 'climb') return { kind: 'climb', loud: LOUD.climb };
  if (f.how === 'wall') return { kind: 'climb', loud: f.vel.length() > SPY.wall.down * 1.1 ? LOUD.scramble : LOUD.cling };
  if (f.how === 'hang') return { kind: 'climb', loud: LOUD.hang };
  if (duct) return { kind: 'rattle', loud: speed > SPY.crawl * 1.15 ? LOUD.crawl * 2.2 : speed > SPY.crawl * 0.6 ? LOUD.crawl : 0 };
  if (f.low) return speed > SPY.sneak * 1.5 ? { kind: 'step', loud: LOUD.slide } : undefined;
  return { kind: 'step', loud: speed > (SPY.walk + SPY.run) / 2 ? LOUD.run : LOUD.walk };
}
