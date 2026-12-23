/** A small record of this browser's play: rounds won, kills and suits called. It never leaves the machine. */
import { SUITS, type SuitId } from './suits.ts';
import { findNotes, leaveNote } from './notes.ts';
import { roomNow } from './online.ts';
import { me, restore, S } from './state.ts';

const KEY = 'exoframe-profile';

const profile = { wins: 0, kills: 0, suits: {} as Partial<Record<SuitId, number>> };

restore(KEY, profile);

let kills = 0;
let suit: SuitId = 'marine';
let phase = 'warmup';

/** Watches the player each frame and adds up what happened. */
export function watchProfile() {
  const now = S.match.phase;
  if (me.kills === kills && me.suit === suit && now === phase) return;
  // A new round takes the kills back to zero
  profile.kills += Math.max(0, me.kills - kills);
  if (me.suit !== suit && me.suit !== 'marine') profile.suits[me.suit] = (profile.suits[me.suit] ?? 0) + 1;
  if (phase === 'play' && now === 'end' && S.match.win === me.id) profile.wins++;
  kills = me.kills;
  suit = me.suit;
  phase = now;
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    // Storage blocked: the numbers last until the page closes
  }
}

/** One quiet line for the main menu, or nothing before the first game. */
export function profileLine() {
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (profile.wins || profile.kills) parts.push(`${count(profile.wins, 'round')} won`, count(profile.kills, 'kill'));
  const best = (Object.entries(profile.suits) as [SuitId, number][]).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (best && SUITS[best]) parts.push(`Favourite suit: ${SUITS[best].name}`);
  return parts.join(' · ');
}

const SCORE = 'exoframe-score';

interface Score {
  room: string;
  /** who they were in that room. Someone who comes back is the same one again, and nobody else is, see online.ts */
  id: string;
  /** the round, and how much of it was left */
  n: number;
  left: number;
  at: number;
  k: number;
  d: number;
}

/** Notes this player's score, for when they leave the room or lose it, and come back within the round. */
export function keepScore() {
  if (S.match.phase !== 'play' || me.round !== S.match.n || !(me.kills || me.deaths)) return;
  leaveNote(SCORE, { room: roomNow(), id: me.id, n: me.round, left: S.match.left, at: Date.now(), k: me.kills, d: me.deaths } satisfies Score);
}

/** The score this player left the running round with, if they did. */
export function keptScore() {
  if (!S.online) return;
  for (const { room, id, n, left = 0, at = 0, k, d } of findNotes<Score>(SCORE)) {
    // The clock only runs down, so more time left means another round
    if (room !== roomNow() || id !== me.id || n !== S.match.n || S.match.left > left || Date.now() - at > 1800e3) continue;
    if (typeof k !== 'number' || typeof d !== 'number') continue;
    // Those kills are in the record already
    kills = k;
    return { k, d };
  }
}
