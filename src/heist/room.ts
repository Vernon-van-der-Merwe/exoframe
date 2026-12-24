/**
 * Telling the others in the room. The host shares the round and the bots, everybody shares where they are and what they do.
 * Values reach people who come later, and what the next host needs is all in them.
 */
import * as THREE from 'three';
import { S, me, restore } from '../state.ts';
import { call, getState, isHost, onCall, roomNow, setMine, setState, watchHost } from '../online.ts';
import { personSays, roster } from '../net.ts';
import { smooth } from '../smooth.ts';
import { HEIST } from '../mode.ts';
import { begun, bots, game, seat, take } from './play.ts';
import { onPick, picked } from './setup.ts';
import { newRound, seat as reseat, botSeat, STUNTS, type How, type Round } from './rules.ts';
import { newMover, ride } from './move.ts';
import { LOUD } from './numbers.ts';
import type { Act } from './game.ts';

/** Room values: what the host picked, the round, and where bots are. A person's own: where they are, and the seat they had. */
const ROUND = 'hr';
const BOTS = 'hb';
const SPOT = 'hp';
const HAD = 'hs';
interface Setup {
  level: number;
  together: boolean;
}

const HOWS: How[] = ['foot', 'climb', 'hang', 'hide', 'hold', 'over', 'wall'];
const two = (v: number) => +v.toFixed(2);
/**
 * Where somebody is. The time in it changes every second, so that someone standing still is sent too. The last three are how
 * fast they go: worked out from positions, a landing would be too soft to hear and a slow walk too uneven. Grows only at its end.
 */
const packet = (i: number) => {
  const f = game.fighters[i];
  return [two(f.pos.x), two(f.pos.y), two(f.pos.z), two(f.look), two(f.pitch), two(f.yaw), HOWS.indexOf(f.how), f.on, (f.low ? 1 : 0) | (f.torch ? 2 : 0), game.kits[i].reload > 0 ? 1 : 0, Math.floor(S.now), STUNTS.indexOf(f.stunt), two(f.vel.x), two(f.vel.y), two(f.vel.z)];
};

let lastSpot = 0;
let lastBots = 0;
let lastRound = 0;
let told = '';
let seen: unknown;
let hosted = false;
/** how long the round has waited for people still on the room screen */
let waiting = 0;
/** Seconds the first round waits for them. */
const PATIENCE = 25;
/** the host picked other teams while people were playing */
let mixed = false;

/** The seat this player had in a room, for when they leave or lose it and come back. */
const KEPT = 'exoframe-heist-seat';
let had = -1;
let asked = false;
function keepSeat() {
  had = seat;
  setMine(HAD, had);
  try {
    localStorage.setItem(KEPT, JSON.stringify({ room: roomNow(), seat }));
  } catch {
    // Storage blocked: they get any free seat
  }
}
/** Tells the others which seat it was, before going in. */
function askSeat() {
  asked = true;
  const note = { room: '', seat: -1 };
  restore(KEPT, note);
  if (note.room !== roomNow()) return;
  had = note.seat;
  setMine(HAD, had);
}

/** Seconds for which a place has not changed, by seat. Someone nothing is heard from stands still, and makes no steps. */
const stood = [0, 0, 0, 0];
const STALE = 0.4;
/** Whoever sits on a guard's back is drawn there, whatever way their place and the guard's took to get here. */
const rider = newMover(0);
const was = new THREE.Vector3();

/** Where the host says a bot is. Nothing for a seat a person has, or had until a moment ago. */
const botSpot = (i: number) => {
  const p = (getState(BOTS) as number[][] | undefined)?.[i];
  return p?.length ? p : undefined;
};

/** The steady path of whoever sits in each seat. */
const paths = [0, 1, 2, 3].map((i) => {
  let id = '';
  let path: ReturnType<typeof smooth> = () => undefined;
  return () => {
    const s = game.round.seats[i];
    const now = s.bot ? 'bots' : s.id;
    if (now !== id) {
      id = now;
      path = s.bot ? smooth(() => botSpot(i), () => S.now) : smooth(() => personSays(s.id, SPOT) as number[] | undefined, () => S.now);
    }
    return path();
  };
});

/** What counts as news in a round and has to arrive at once and for sure. */
const gist = (r: Round) => JSON.stringify([r.n, r.phase, r.slow, r.wins, r.spies, r.vaults.map((v) => v >= 1), r.dark.length, r.traps.map((t) => t.id), r.trips.n, r.grab?.by, r.won, r.seats.map((s) => [s.id, s.name, s.color, s.hp, s.out, s.back !== null, s.gear])]);

/** Takes over the round as the room has it. */
function follow() {
  const r = getState(ROUND) as Round | undefined;
  if (!r || r === seen) return;
  seen = r;
  game.round = structuredClone(r);
}

function sit() {
  if (hosted) {
    const people = roster().filter((p) => p.deployed).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).map(({ id, name, color, mine }) => ({ id, name, color, had: mine ? had : (personSays(id, HAD) as number | undefined) }));
    const fresh = mix(people.length);
    game.round.seats = reseat(game.round.seats, fresh ? people.map((p) => ({ ...p, had: undefined })) : people, picked.together);
  }
  const mine = me.deployed ? game.round.seats.findIndex((s) => s.id === me.id) : -1;
  if (mine !== seat) {
    take(mine);
    if (mine >= 0) keepSeat();
  }
  game.round.seats.forEach((s, i) => i !== seat && game.own(i, hosted && s.bot));
}

/**
 * Other teams were picked. Nobody changes sides in the middle of a round, and the wins belong to the old teams, so this
 * starts a new match as soon as a round is over. Returns whether it did: then everybody needs a seat.
 */
function mix(people: number) {
  const r = game.round;
  if (!people) mixed = false;
  if (!mixed) return false;
  // Its last moment, or before the first round began
  const first = r.n === 1 && r.phase === 'ready';
  if (!first && !(r.phase === 'end' && r.left < 0.1)) return false;
  mixed = false;
  game.round = newRound([0, 1, 2, 3].map(botSeat), first ? 1 : r.n + 1, first ? r.spies : r.spies ? 0 : 1, [0, 0], (r.corner + 1) % 4);
  return true;
}

export const room = {
  hosting: () => !S.online || isHost(),
  /** Who picks for the room, for the others to see. */
  picks: () => roster().find((p) => p.host)?.name ?? 'The host',

  /** A line for whoever is in, while nothing goes on for them. */
  note() {
    if (!S.online || !me.deployed) return '';
    const all = roster();
    if (game.hold) return `Waiting for the others: ${all.filter((p) => p.deployed).length} of ${Math.min(4, all.length)} are in`;
    return seat < 0 && game.round.seats.every((s) => !s.bot) ? 'All four places are taken. You get one when somebody leaves' : '';
  },

  /** Before each step: who is where. */
  before(dt: number) {
    if (!S.online) return;
    const host = isHost();
    if (host && !hosted) {
      // Carries on with the round and the bots as they stand
      follow();
      seen = undefined;
      game.round.seats.forEach((s, i) => {
        const p = botSpot(i);
        if (s.bot && p) game.fighters[i].pos.set(p[0], p[1], p[2]);
      });
      bots.reset();
    }
    hosted = game.host = host;
    if (!host) follow();
    sit();
    // Nobody starts without the others, for a while
    const all = roster();
    const inside = all.filter((p) => p.deployed).length;
    if (inside && inside < Math.min(4, all.length)) waiting += dt;
    const held = game.hold;
    game.hold = !inside || (game.round.n === 1 && game.round.phase === 'ready' && inside < Math.min(4, all.length) && waiting < PATIENCE);
    if (held && !game.hold && seat >= 0) begun();

    const ease = 1 - Math.exp(-16 * dt);
    game.fighters.forEach((f, i) => {
      if (game.movers[i]) return;
      const p = paths[i]();
      if (!p) return;
      const far = Math.hypot(p[0] - f.pos.x, p[1] - f.pos.y, p[2] - f.pos.z) > 6;
      was.copy(f.pos);
      const k = far ? 1 : ease;
      f.pos.set(f.pos.x + (p[0] - f.pos.x) * k, f.pos.y + (p[1] - f.pos.y) * k, f.pos.z + (p[2] - f.pos.z) * k);
      stood[i] = was.distanceTo(f.pos) > 0.002 ? 0 : stood[i] + dt;
      if (far || stood[i] > STALE) f.vel.set(0, 0, 0);
      else f.vel.set(p[12], p[13], p[14]);
      const turn = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
      f.look = turn(f.look, p[3]);
      f.pitch += (p[4] - f.pitch) * k;
      f.yaw = turn(f.yaw, p[5]);
      const torch = !!(p[8] & 2);
      if (torch !== f.torch && game.active(i) && !game.spy(i)) game.noise('torch', f.pos, LOUD.torch, i);
      Object.assign(f, { how: HOWS[p[6]] ?? 'foot', on: p[7], low: !!(p[8] & 1), torch, stunt: STUNTS[p[11]] ?? 'none' });
    });
    const { grab } = game.round;
    if (grab && !game.movers[grab.by]) {
      rider.f = game.fighters[grab.by];
      ride(rider, game.fighters[grab.on]);
    }
  },

  after(_dt: number) {
    if (!S.online) return;
    if (S.now - lastSpot >= 0.05 && seat >= 0) {
      lastSpot = S.now;
      setMine(SPOT, packet(seat), false);
    }
    if (!hosted) return;
    if (S.now - lastBots >= 0.05) {
      lastBots = S.now;
      setState(BOTS, game.round.seats.map((s, i) => (s.bot ? packet(i) : [])), false);
    }
    const now = gist(game.round);
    if (now !== told || S.now - lastRound > 0.25) {
      lastRound = S.now;
      setState(ROUND, structuredClone(game.round), now !== told);
      told = now;
    }
  },

  tick() {
    if (!S.online) return;
    if (!asked) askSeat();
    // Whoever opens the link when nobody is here gets this mode too
    if (!location.hash.endsWith(HEIST)) history.replaceState(null, '', `${location.hash}&${HEIST}`);
    const setup = getState(HEIST) as Setup | undefined;
    if (isHost()) {
      if (!setup) setState(HEIST, { level: picked.level, together: picked.together } satisfies Setup, true);
      else if (!hosted) Object.assign(picked, { level: setup.level, together: setup.together });
      // The room screen goes by this for who hosts. Comes after the value above, which says what is played, see rightMode()
      if ((getState('setup') as { host?: string } | undefined)?.host !== me.id) setState('setup', { host: me.id, map: '', count: 0, level: 0 }, true);
    } else {
      if (setup) Object.assign(picked, { level: setup.level, together: setup.together });
      if (me.deployed) watchHost();
    }
    bots.level = picked.level;
  },
};

export function startRoom() {
  onPick.then = () => {
    bots.level = picked.level;
    if (!S.online || !isHost()) return;
    const old = getState(HEIST) as Setup | undefined;
    if (old && old.together !== picked.together) mixed = !mixed;
    setState(HEIST, { level: picked.level, together: picked.together } satisfies Setup, true);
  };
  game.send = (act) => S.online && call('ha', act);
  onCall('ha', (act: Act) => game.apply(act));
  if (!S.online) return;
  // Came in by a link: the round is already there, or about to be
  game.round = newRound([0, 1, 2, 3].map(botSeat), 1, 0, [0, 0], Math.floor(Math.random() * 4));
  follow();
}
