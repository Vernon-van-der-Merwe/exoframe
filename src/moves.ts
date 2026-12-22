/**
 * What a fighter is doing right now, beyond walking and standing. Movement sets it, the room shares it, animation shows it.
 * Sent as a place in this list, so add new ones at the end.
 */
export const MOVES = [
  'none',
  /** on foot: running along or clinging to a wall on this side */
  'wallLeft', 'wallRight',
  /** on foot: pulling up over a ledge */
  'climb',
  /** Wraith dash, Kestrel afterburner, Kestrel holding still in the air to shoot, Gyre drifting down */
  'dash', 'boost', 'hover', 'float',
  /** flying off a launch pad */
  'ride',
] as const;

export type Move = (typeof MOVES)[number];
