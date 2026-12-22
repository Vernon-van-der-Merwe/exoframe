/** Match rules. Kept free of rendering and networking: the room's host steps this and shares the result. */

export interface Rules {
  /** kills needed to win a round */
  kills: number;
  /** round length in seconds */
  seconds: number;
  /** how long the results stay up before the next round starts on its own */
  results: number;
}

export const DEFAULT_RULES: Rules = { kills: 15, seconds: 480, results: 25 };

export interface Match {
  /** round number; a change tells every client to reset */
  n: number;
  phase: 'warmup' | 'play' | 'end';
  /** seconds left in the current phase */
  left: number;
  /** id of the last round's winner */
  win: string;
  /** rounds won this session, by player id */
  wins: Record<string, number>;
}

/** One deployed player, with their numbers for the current round. */
export interface Entry {
  id: string;
  kills: number;
  ready: boolean;
}

export const newMatch = (): Match => ({ n: 0, phase: 'warmup', left: 0, win: '', wins: {} });

export function stepMatch(m: Match, players: Entry[], dt: number, rules: Rules): Match {
  const start = (): Match => ({ ...m, n: m.n + 1, phase: 'play', left: rules.seconds, win: '' });
  const enough = players.length >= 2;

  if (m.phase === 'warmup') return enough ? start() : m;

  const left = Math.max(0, m.left - dt);
  if (m.phase === 'end') {
    if (left > 0 && !(enough && players.every((p) => p.ready))) return { ...m, left };
    return enough ? start() : { ...m, phase: 'warmup', left: 0 };
  }

  if (!enough) return { ...m, phase: 'warmup', left: 0 };
  const [first, second] = [...players].sort((a, b) => b.kills - a.kills);
  // A tie never ends a round: at time up it becomes "next kill wins"
  if (first.kills > second.kills && (left === 0 || first.kills >= rules.kills)) {
    return {
      ...m,
      phase: 'end',
      left: rules.results,
      win: first.id,
      wins: { ...m.wins, [first.id]: (m.wins[first.id] ?? 0) + 1 },
    };
  }
  return { ...m, left };
}
