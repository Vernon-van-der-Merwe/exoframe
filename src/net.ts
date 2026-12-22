/** Playroom connection and messages between players. */
import { SUITS, SUIT_ORDER, weaponNamed, type SuitId } from './suits.ts';
import { MOVES } from './moves.ts';
import { insertCoin, onDisconnect, onPlayerJoin, myPlayer, RPC, getRoomCode, getState, setState, type PlayerState } from 'playroomkit';
import { me, type Shared, myShared, arr, vec, remotes, S } from './state.ts';
import { fx } from './scene.ts';
import { el } from './dom.ts';
import { hosting, bots, shareSetup } from './session.ts';
import { removeFighter, addFighter, renameFighter } from './fighters.ts';
import { spawnRocket, applyDamage, onBroke, onKill, showSlam } from './combat.ts';
import { suitFx, dropField } from './skills.ts';
import { shotBy } from './bodies.ts';
import { showMySuit } from './view.ts';
import { play } from './sound.ts';
import { smooth } from './smooth.ts';

export function send(name: string, data: unknown) {
  if (S.online) RPC.call(name, data, RPC.Mode.OTHERS).catch(() => {});
}

/**
 * Shares this player's round numbers with the room. Playroom only sends a value that differs from the last one, so
 * anything meant to be repeated carries the time.
 */
export function share() {
  if (S.online) myPlayer().setState('p', { ...myShared(), t: Date.now() }, true);
}

/** Name and colour, picked on the room screen. */
interface Who {
  name: string;
  color: number;
  /** when they came in */
  at: number;
}

export let joinedAt = 0;

/** Everyone in the room, this player included, whether or not they have entered the arena yet. */
const people = new Map<string, PlayerState>();

export const COLORS = [0x4cc9f0, 0xff6b6b, 0xffd166, 0x3ddc84, 0xb48cff, 0xff8a3d, 0xf27bd0, 0xd7dee8];

const whoOf = (p: PlayerState) => (p.id === me.id ? { name: me.name, color: me.color, at: joinedAt } : (p.getState('who') as Who | undefined));

const sharedBy = (p: PlayerState) => p.getState('p') as Shared | undefined;

export function roster() {
  const host = (getState('setup') as { host?: string } | undefined)?.host;
  return [...people.values()].map((p) => ({
    id: p.id,
    name: whoOf(p)?.name || 'Joining…',
    color: whoOf(p)?.color ?? 0x8090a8,
    at: whoOf(p)?.at ?? Infinity,
    mine: p.id === me.id,
    host: p.id === host,
    deployed: p.id === me.id ? me.deployed : !!sharedBy(p)?.deployed,
  }));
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
  if (S.online) myPlayer().setState('who', { name: me.name, color: me.color, at: joinedAt, t: Date.now() } satisfies Who & { t: number }, true);
}

/** Puts people into the game once they enter the arena, when their name and colour are settled. */
function admitPeople() {
  for (const [id, p] of people) {
    if (id === me.id || !sharedBy(p)?.deployed) continue;
    // Name and colour come separately and can be late, or old for a moment. They are repeated, so wait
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

/** The game's id at Playroom, once it has one. Without it, Playroom counts players per web address and lets few in each day. */
const GAME_ID = '';

/**
 * Opens a room, or joins the one with this code, and gives back its code. A code in the address (#r=RCODE) wins.
 * Fails with 'timeout', or with Playroom's own reason: ROOM_LIMIT_EXCEEDED, or QUOTA_EXCEEDED when the day's players are used up.
 */
export async function connect(roomCode?: string) {
  // Playroom gives no answer at all when its server cannot be reached
  await Promise.race([
    insertCoin({ maxPlayersPerRoom: 8, skipLobby: true, roomCode, gameId: GAME_ID || undefined }),
    new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000)),
  ]);
  joinedAt = Date.now();
  me.id = myPlayer().id;
  S.online = true;
  setWho(me.name, me.color);
  share();
  // Until it is known who the host is: a choice made sooner would be lost
  el.bots.disabled = el.level.disabled = el.map.disabled = true;
  // Thrown out for good. Playroom reloads for most reasons but only shows a notice for some; loading again rejoins, or says why not
  onDisconnect(() => {
    S.online = false;
    location.reload();
  });

  onPlayerJoin((p) => {
    people.set(p.id, p);
    p.onQuit(() => {
      people.delete(p.id);
      removeFighter(p.id);
    });
  });

  RPC.register('shot', async (d: { o: number[]; e: number[][]; c: number; w?: string; by?: string }, sender) => {
    const o = vec(d.o);
    fx.shot(o, d.e.map(vec), d.c, weaponNamed(d.w)?.casing);
    play('shot', { kind: d.w, at: o });
    shotBy(d.by ?? sender.id, o, d.e.map(vec), d.w);
  });
  RPC.register('rocket', async (d: { o: number[]; d: number[]; k?: number; by?: string }, sender) => {
    const o = vec(d.o);
    spawnRocket(o, vec(d.d), false, d.by ?? sender.id, d.k ?? 0);
    play('launch', { kind: d.k ?? 0, at: o.clone() });
  });
  RPC.register('hit', async (d: { t: string; d: number; a: number; by?: string; b?: number; v?: number[] }, sender) => {
    const from = d.by ?? sender.id;
    const harm = { foot: d.d, suit: d.a, back: !!d.b, push: d.v && vec(d.v) };
    if (d.t === me.id) applyDamage(harm, from);
    else if (hosting()) bots.damage(d.t, harm, from);
  });
  RPC.register('slam', async (d: { p: number[]; by: string }) => showSlam(vec(d.p), d.by));
  RPC.register('field', async (d: { p: number[]; by: string }) => dropField(vec(d.p), d.by, vec(d.p)));
  RPC.register('kill', async (d: { k: string; v: string }) => onKill(d.k, d.v));
  RPC.register('broke', async (d: { k: string; v: string; s: SuitId }) => onBroke(d.k, d.v, d.s));
  RPC.register('suitfx', async (d: { p: number[]; k: string; c: number }) => suitFx(vec(d.p), d.k, d.c));

  const code = getRoomCode() ?? '';
  el.room.textContent = `ROOM ${code}`;
  S.session = true;
  setInterval(admitPeople, 200);
  // The room service has slow spells and can drop a change, so what others must know is repeated
  setInterval(() => {
    tellWho();
    share();
    if (!hosting()) return;
    shareSetup();
    setState('match', { ...S.match, t: Date.now() }, true);
  }, 2000);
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
  myPlayer().setState('s', packet(), false);
}
