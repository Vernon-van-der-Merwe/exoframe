/**
 * Telling the others in the room. The host shares the round and the bots, everybody shares where they are and what they do.
 * Values reach people who come later, and what the next host needs is all in them.
 */
import { S, me } from '../state.ts';
import { call, getState, isHost, onCall, setMine, setState, watchHost } from '../online.ts';
import { personSays, roster } from '../net.ts';
import { smooth } from '../smooth.ts';
import { HEIST } from '../mode.ts';
import { bots, game, seat, take } from './play.ts';
import { onPick, picked } from './setup.ts';
import { newRound, seat as reseat, botSeat, STUNTS, type How, type Round } from './rules.ts';
import type { Act } from './game.ts';

/** Room values: what the host picked, the round, and where bots are. A person's own: where they are. */
const ROUND = 'hr';
const BOTS = 'hb';
const SPOT = 'hp';
interface Setup {
  level: number;
  together: boolean;
}

const HOWS: How[] = ['foot', 'climb', 'hang', 'hide', 'hold', 'over'];
const two = (v: number) => +v.toFixed(2);
/** Where somebody is. The last but one changes every second, so that someone standing still is sent too. */
const packet = (i: number) => {
  const f = game.fighters[i];
  return [two(f.pos.x), two(f.pos.y), two(f.pos.z), two(f.look), two(f.pitch), two(f.yaw), HOWS.indexOf(f.how), f.on, (f.low ? 1 : 0) | (f.torch ? 2 : 0), game.kits[i].reload > 0 ? 1 : 0, Math.floor(S.now), STUNTS.indexOf(f.stunt)];
};

let lastSpot = 0;
let lastBots = 0;
let lastRound = 0;
let told = '';
let seen: unknown;
let hosted = false;
/** since when the round waits for people still on the room screen */
let waiting = 0;
/** Seconds the first round waits for them. */
const PATIENCE = 25;

/** The steady path of whoever sits in each seat. */
const paths = [0, 1, 2, 3].map((i) => {
  let id = '';
  let path: ReturnType<typeof smooth> = () => undefined;
  return () => {
    const s = game.round.seats[i];
    const now = s.bot ? 'bots' : s.id;
    if (now !== id) {
      id = now;
      path = s.bot ? smooth(() => (getState(BOTS) as number[][] | undefined)?.[i], () => S.now) : smooth(() => personSays(s.id, SPOT) as number[] | undefined, () => S.now);
    }
    return path();
  };
});

/** What counts as news in a round and has to arrive at once and for sure. */
const gist = (r: Round) => JSON.stringify([r.n, r.phase, r.wins, r.spies, r.vaults.map((v) => v >= 1), r.dark.length, r.traps.map((t) => t.id), r.trips.n, r.grab?.by, r.won, r.seats.map((s) => [s.id, s.name, s.color, s.hp, s.out, s.back, s.gear])]);

/** Takes over the round as the room has it. */
function follow() {
  const r = getState(ROUND) as Round | undefined;
  if (!r || r === seen) return;
  seen = r;
  game.round = structuredClone(r);
  if (r.grab && typeof r.grab !== 'object') game.round.grab = undefined;
}

function sit() {
  if (hosted) {
    const people = roster().filter((p) => p.deployed).sort((a, b) => a.at - b.at).map(({ id, name, color }) => ({ id, name, color }));
    const next = reseat(game.round.seats, people, picked.together);
    game.round.seats = next;
  }
  const mine = me.deployed ? game.round.seats.findIndex((s) => s.id === me.id) : -1;
  if (mine !== seat) take(mine);
  game.round.seats.forEach((s, i) => i !== seat && game.own(i, hosted && s.bot));
}

export const room = {
  hosting: () => !S.online || isHost(),

  /** Before each step: who is where. */
  before(dt: number) {
    if (!S.online) return;
    const host = isHost();
    if (host && !hosted) {
      // Carries on with the round and the bots as they stand
      follow();
      seen = undefined;
      const spots = getState(BOTS) as number[][] | undefined;
      game.round.seats.forEach((s, i) => {
        const p = spots?.[i];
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
    game.hold = !inside || (game.round.n === 1 && game.round.phase === 'ready' && inside < Math.min(4, all.length) && waiting < PATIENCE);

    const ease = 1 - Math.exp(-16 * dt);
    game.fighters.forEach((f, i) => {
      if (game.movers[i]) return;
      const p = paths[i]();
      if (!p) return;
      const far = Math.hypot(p[0] - f.pos.x, p[1] - f.pos.y, p[2] - f.pos.z) > 6;
      const was = f.pos.clone();
      const k = far ? 1 : ease;
      f.pos.set(f.pos.x + (p[0] - f.pos.x) * k, f.pos.y + (p[1] - f.pos.y) * k, f.pos.z + (p[2] - f.pos.z) * k);
      if (far) f.vel.set(0, 0, 0);
      else f.vel.lerp(was.subVectors(f.pos, was).divideScalar(Math.max(dt, 1e-3)), 1 - Math.exp(-14 * dt));
      const turn = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
      f.look = turn(f.look, p[3]);
      f.pitch += (p[4] - f.pitch) * k;
      f.yaw = turn(f.yaw, p[5]);
      Object.assign(f, { how: HOWS[p[6]] ?? 'foot', on: p[7], low: !!(p[8] & 1), torch: !!(p[8] & 2), stunt: STUNTS[p[11]] ?? 'none' });
    });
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
    const setup = getState(HEIST) as Setup | undefined;
    if (isHost()) {
      if (!setup) setState(HEIST, { level: picked.level, together: picked.together } satisfies Setup, true);
      else if (!hosted) Object.assign(picked, { level: setup.level, together: setup.together });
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
    if (S.online && isHost()) setState(HEIST, { level: picked.level, together: picked.together } satisfies Setup, true);
  };
  game.send = (act) => S.online && call('ha', act);
  onCall('ha', (act: Act) => game.apply(act));
  if (!S.online) return;
  // Came in by a link: the round is already there, or about to be
  game.round = newRound([0, 1, 2, 3].map(botSeat), 1, 0, [0, 0], Math.floor(Math.random() * 4));
  follow();
}
