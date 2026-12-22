/** A small record of this browser's play: rounds won, kills and suits called. It never leaves the machine. */
import { SUITS, type SuitId } from './suits.ts';
import { me, S } from './state.ts';

const KEY = 'exoframe-profile';

const profile = { wins: 0, kills: 0, suits: {} as Partial<Record<SuitId, number>> };

try {
  Object.assign(profile, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
} catch {
  // Storage blocked or unreadable: start from nothing
}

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
