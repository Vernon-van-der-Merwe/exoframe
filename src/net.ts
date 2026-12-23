/** What players tell each other. How it gets there is in online.ts. */
import { SUITS, SUIT_ORDER, weaponNamed, type SuitId } from './suits.ts';
import { MOVES } from './moves.ts';
import { call, getState, joinRoom, myId, onCall, setMine, type Person } from './online.ts';
import { me, type Shared, myShared, arr, vec, remotes, S } from './state.ts';
import { fx } from './scene.ts';
import { el } from './dom.ts';
import { hosting, bots } from './session.ts';
import { removeFighter, addFighter, renameFighter } from './fighters.ts';
import { spawnRocket, applyDamage, onBroke, onKill, showSlam } from './combat.ts';
import { suitFx, dropField } from './skills.ts';
import { shotBy } from './bodies.ts';
import { showMySuit } from './view.ts';
import { play } from './sound.ts';
import { smooth } from './smooth.ts';
import { keepScore } from './profile.ts';

export function send(name: string, data: unknown) {
  if (S.online) call(name, data);
}

/** Shares this player's round numbers with the room. */
export function share() {
  if (!S.online) return;
  setMine('p', myShared());
  keepScore();
}

/** Name and colour, picked on the room screen. */
interface Who {
  name: string;
  color: number;
  /** when they came in */
  at: number;
}

export let joinedAt = 0;

/** Everyone else in the room, whether or not they have entered the arena yet. */
const people = new Map<string, Person>();

export const COLORS = [0x4cc9f0, 0xff6b6b, 0xffd166, 0x3ddc84, 0xb48cff, 0xff8a3d, 0xf27bd0, 0xd7dee8];

const whoOf = (p: Person) => p.getState('who') as Who | undefined;

const sharedBy = (p: Person) => p.getState('p') as Shared | undefined;

/** A value somebody else shares, by its name. */
export const personSays = (id: string, name: string) => people.get(id)?.getState(name);

export function roster() {
  const host = (getState('setup') as { host?: string } | undefined)?.host;
  const row = (id: string, who: Who | undefined, deployed: boolean) => ({
    id,
    name: who?.name || 'Joining…',
    color: who?.color ?? 0x8090a8,
    at: who?.at ?? Infinity,
    mine: id === me.id,
    host: id === host,
    deployed,
  });
  return [row(me.id, { name: me.name, color: me.color, at: joinedAt }, me.deployed), ...[...people].map(([id, p]) => row(id, whoOf(p), !!sharedBy(p)?.deployed))];
}

/** Changes this player's name or colour for everyone. Only before entering the arena: others build your model then. */
export function setWho(name: string, color: number) {
  me.name = name;
  if (me.color !== color) {
    me.color = color;
    showMySuit();
  }
  tellWho();
}

function tellWho() {
  if (S.online) setMine('who', { name: me.name, color: me.color, at: joinedAt } satisfies Who);
}

/** Puts people into the game once they enter the arena, when their name and colour are settled. */
function admitPeople() {
  for (const [id, p] of people) {
    if (!sharedBy(p)?.deployed) continue;
    // Name and colour come separately and can be late, or old for a moment
    const who = whoOf(p);
    if (!who) continue;
    if (remotes.has(id)) {
      renameFighter(id, who.name || 'Pilot', who.color);
      continue;
    }
    addFighter(id, who.name || 'Pilot', who.color, false, smooth(() => p.getState('s') as number[] | undefined, () => S.now), () => sharedBy(p));
  }
}

/** Starts a game with no network. */
export function connectSolo() {
  S.session = true;
  el.room.textContent = 'SOLO';
}

/**
 * Opens a room, or joins the one with this code, and gives back its code, which is then in the address too (#r=RCODE).
 * Fails with 'timeout' or the server's reason. `onGone` gets the reason when this player is thrown out later on.
 */
export async function connect(roomCode: string | undefined, onGone: (why: string) => void) {
  const code = await joinRoom(
    roomCode,
    (p) => {
      people.set(p.id, p);
      p.onQuit = () => {
        people.delete(p.id);
        removeFighter(p.id);
      };
    },
    (why) => {
      S.online = false;
      onGone(why);
    },
  );
  history.replaceState(null, '', `#r=R${code}`);
  joinedAt = Date.now();
  me.id = myId;
  S.online = true;
  setWho(me.name, me.color);
  share();

  onCall('shot', (d: { o: number[]; e: number[][]; c: number; w?: string; by?: string }, sender) => {
    const o = vec(d.o);
    fx.shot(o, d.e.map(vec), d.c, weaponNamed(d.w)?.casing);
    play('shot', { kind: d.w, at: o });
    shotBy(d.by ?? sender.id, o, d.e.map(vec), d.w);
  });
  onCall('rocket', (d: { o: number[]; d: number[]; k?: number; by?: string }, sender) => {
    const o = vec(d.o);
    spawnRocket(o, vec(d.d), false, d.by ?? sender.id, d.k ?? 0);
    play('launch', { kind: d.k ?? 0, at: o.clone() });
  });
  onCall('hit', (d: { t: string; d: number; a: number; by?: string; b?: number; v?: number[] }, sender) => {
    const from = d.by ?? sender.id;
    const harm = { foot: d.d, suit: d.a, back: !!d.b, push: d.v && vec(d.v) };
    if (d.t === me.id) applyDamage(harm, from);
    else if (hosting()) bots.damage(d.t, harm, from);
  });
  onCall('slam', (d: { p: number[]; by: string; r: number }) => showSlam(vec(d.p), d.by, d.r));
  onCall('field', (d: { p: number[]; by: string }) => dropField(vec(d.p), d.by, vec(d.p)));
  onCall('kill', (d: { k: string; v: string }) => onKill(d.k, d.v));
  onCall('broke', (d: { k: string; v: string; s: SuitId }) => onBroke(d.k, d.v, d.s));
  onCall('suitfx', (d: { p: number[]; k: string; c: number }) => suitFx(vec(d.p), d.k, d.c));

  el.room.textContent = `ROOM ${code}`;
  S.session = true;
  setInterval(admitPeople, 200);
  return code;
}

export let lastSend = 0;

/** What others need to draw this player. The record for replays keeps the same numbers, see tape.ts. */
export const packet = () => [
  ...arr(me.pos),
  +me.yaw.toFixed(2),
  +me.pitch.toFixed(2),
  SUIT_ORDER.indexOf(me.suit),
  (me.dead ? 1 : 0) | (me.thrusting ? 2 : 0) | (me.fortT > 0 || me.protT > 0 ? 4 : 0) | (me.cloakT > 0 ? 8 : 0) | (me.protT > 0 ? 16 : 0) | (me.grounded ? 32 : 0) | (me.slideT > 0 ? 64 : 0) | (me.overT > 0 ? 128 : 0),
  // Changes every second, so someone standing still is sent again too
  Math.floor(S.now),
  MOVES.indexOf(me.move),
  +me.suitT.toFixed(2),
  +(me.armor / (SUITS[me.suit].armor || 1)).toFixed(2),
  +me.reloadT.toFixed(2),
  me.held,
  // Only for replays
  Math.round(me.hp),
];

export function sync() {
  if (!S.online || !me.deployed || S.now - lastSend < 0.05) return;
  lastSend = S.now;
  setMine('s', packet(), false);
}
