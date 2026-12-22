/**
 * What a fighter is doing right now, beyond walking and standing. Movement sets it, the room shares it, animation shows it.
 * Sent as a place in this list, so add new ones at the end. Sliding is `slideT` and putting on a suit is `suitT`: both can
 * happen together with one of these.
 */
export const MOVES = [
  'none',
  /** on foot: running along a wall on this side, body tilted away from it, legs striding against it. Up to 2 s */
  'wallLeft', 'wallRight',
  /** on foot: pulling up a wall towards its edge, facing it. Up to 0.3 s, then `mantle` */
  'climb',
  /** in a suit, on the ground or in the air: a short burst any way, seldom the way it faces. 0.15 to 0.25 s */
  'dash',
  /** in a suit: flying flat out where it looks, head first and banking into turns */
  'cruise',
  /** in a suit: hanging in the air on its thrusters, upright, free to shoot. Also while rising and drifting about slowly */
  'hover',
  /** Gyre out of flight: its own gravity lets it sink slowly, limbs loose */
  'float',
  /** flying off a launch pad */
  'ride',
  /** in a suit: leaving the ground or catching itself in mid-air, thrusters flaring. 0.3 s */
  'takeoff',
  /** in a suit: thrusters eased off but still fast, carried by its speed. Free to shoot */
  'glide',
  /** in a suit: `cruise` pointed steeply down, gaining speed */
  'dive',
  /** in a suit: flaring to a stop in the air, feet forward */
  'brake',
  /** in a suit: thrusters cut on purpose, dropping feet first */
  'drop',
  /** Bastion: just hit the ground hard enough to shake it. 0.4 s */
  'slam',
  /** Bastion on the ground: running with its full weight, shoulder first, slow to turn */
  'charge',
  /** Gyre on the ground: skating over the floor without steps, leaning into turns */
  'drift',
  /** on foot, and Wraith: just pushed off a wall. 0.25 s */
  'wallKick',
  /** on foot: the second jump. 0.3 s */
  'doubleJump',
  /** on foot: jumped out of a slide, long and low. 0.3 s */
  'slideJump',
  /** on foot: the last of a climb, over the edge and back to running. 0.2 s */
  'mantle',
] as const;

export type Move = (typeof MOVES)[number];
