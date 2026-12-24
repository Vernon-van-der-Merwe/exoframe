/** What noises sound like. Uses the arena's sounds, picked and tuned for this building. */
import type * as THREE from 'three';
import { inspect } from '../sound.ts';
import type { News } from './game.ts';
import type { Noise, NoiseKind } from './rules.ts';

type Tone = [id: string, gain: number, rate: number, spread?: number];
const TONES: Record<NoiseKind, Tone[]> = {
  step: [['step:0', 1, 1, 0.08]],
  heavy: [['step:2', 1.5, 1.12, 0.06]],
  rattle: [['lock', 0.35, 0.62, 0.1], ['step:0', 0.5, 0.8, 0.1]],
  climb: [['climb', 0.45, 1.25, 0.1]],
  land: [['land:0', 1, 1, 0.05]],
  shot: [['shot:Slug', 1, 0.82, 0.03], ['shot:Autocannon', 0.7, 0.9, 0.03]],
  smash: [['land:2', 1.1, 1.3, 0.05], ['lock:big', 0.8, 0.6, 0.05]],
  decoy: [['dry', 1.6, 1.5], ['lastRounds', 1.4, 1.9]],
  glass: [['droneDown', 0.8, 1.9, 0.1]],
  smoke: [['takeoff', 0.8, 0.7]],
  vault: [['lock:big', 1.2, 0.8]],
  takedown: [['suitBreak', 1, 1.05]],
  trap: [['lastRounds', 1.6, 0.8], ['spent', 1.2, 1.2]],
  scan: [['ability:gyre', 0.9, 1.4]],
  reload: [['reload:out', 1, 0.85], ['reload:in', 1, 0.8]],
  locker: [['lock', 0.8, 0.7, 0.06]],
  dart: [['jump:0', 0.8, 1.8]],
  torch: [['click', 1, 1]],
};

function tone([id, gain, rate, spread = 0]: Tone, at: THREE.Vector3 | undefined, k: number) {
  inspect.mixer?.play(id, { at, gain: gain * k, rate: rate * (1 + (Math.random() * 2 - 1) * spread) });
}
/** `k` is how clearly it was heard, `mine` whether the player made it. */
export function sound(n: Noise, k: number, mine: boolean) {
  // Loudness follows the noise's own reach, not how far such sounds carry in the arena
  const own = Math.min(1, n.loud / 16);
  for (const t of TONES[n.kind]) tone(t, mine ? undefined : n.at, mine ? 0.35 + 0.5 * own : 0.25 + 1.3 * k);
}

const NEWS: Partial<Record<News, Tone[]>> = {
  go: [['round', 1, 1]],
  alarm: [['spent', 1, 1.4], ['lastRounds', 1, 1.1]],
  opened: [['kill', 1, 1]],
  exits: [['ready', 1, 1]],
  extra: [['music:riser', 1.2, 1.4], ['spent', 1, 1]],
  hurt: [['hurt:body', 1, 1]],
  last: [['music:riser', 1.4, 1.2], ['ready', 1, 0.7]],
  grabbed: [['hurt:suit', 1, 0.8]],
  freed: [['cut', 1, 1.2]],
  back: [['ready', 1, 1.2]],
};
export const chime = (k: News | 'win' | 'lose' | 'no' | 'hit') => {
  for (const t of k === 'win' || k === 'lose' ? ([[k, 1, 1]] as Tone[]) : k === 'no' ? ([['refused', 1, 1]] as Tone[]) : k === 'hit' ? ([['hit', 1, 0.9]] as Tone[]) : NEWS[k] ?? []) tone(t, undefined, 1);
};
