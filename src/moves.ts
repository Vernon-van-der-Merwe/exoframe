/**
 * What a fighter is doing right now, beyond walking and standing. Movement sets it, the room shares it, animation shows it.
 * Sent as a place in this list, so add new ones at the end. Sliding is not in here: that is `slideT`.
 */
export const MOVES = [
  'none',
  /** on foot: running along a wall on this side, body tilted away from it, legs striding against it. Up to 1.3 s */
  'wallLeft', 'wallRight',
  /** on foot: pulling up over a ledge, hands first, facing the wall. Up to 0.3 s */
  'climb',
  /**
   * Wraith dash, a 0.17 s burst; Kestrel flying flat out, body along the way it goes and banking into turns;
   * Kestrel holding still in the air to shoot, upright; Gyre made light, drifting up or down with loose limbs
   */
  'dash', 'boost', 'hover', 'float',
  /** flying off a launch pad */
  'ride',
  /** Kestrel: thrusters off but still fast, wings carrying it. Level body, arms free to shoot */
  'glide',
  /** Bastion: a 0.3 s thruster kick, flames down, body straight */
  'burn',
  /** Bastion: just came down hard, for 0.4 s. Knees deep, a fist or both feet driven into the floor */
  'stomp',
  /** Bastion: running with its full weight, shoulder first. Hard to push over and slow to turn */
  'charge',
  /** Wraith: hanging on to a wall it dashed into, for under half a second, coiled to spring off. Faces any way */
  'cling',
  /** Gyre: made heavy, dropping like a stone. Tucked in, feet first */
  'plunge',
  /** Gyre: skating over the floor without steps, leaning into turns. Feet still and apart */
  'drift',
  /** on foot and Wraith: just pushed off a wall, for 0.25 s, one leg stretched back at it */
  'kick',
] as const;

export type Move = (typeof MOVES)[number];
