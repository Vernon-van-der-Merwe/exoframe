export type SuitId = 'marine' | 'kestrel' | 'bastion' | 'wraith' | 'gyre';

export interface Weapon {
  name: string;
  damage: number;
  /** shots per second */
  rate: number;
  spread: number;
  pellets: number;
  range: number;
  color: number;
  /** lays the pellets out in a level line this wide (radians each side) */
  fan?: number;
}

export interface Skill {
  name: string;
  /** cooldown in seconds */
  cd: number;
}

export interface SuitDef {
  id: SuitId;
  name: string;
  role: string;
  color: number;
  /** suit armor; 0 means no suit (the marine fights on raw health) */
  armor: number;
  speed: number;
  /** speed multiplier while holding Shift (0 = no sprint) */
  sprint: number;
  jump: number;
  airAccel: number;
  /** upward acceleration while holding Space in the air (0 = cannot fly) */
  lift: number;
  /** max climb speed while lifting */
  liftMax: number;
  /** energy per second spent while lifting */
  liftCost: number;
  /** energy per second regained on the ground */
  regen: number;
  weapon: Weapon;
  /** right mouse button; cd 0 means it is a hold action with no cooldown */
  secondary: Skill;
  /** E key */
  ability: Skill;
  /** third-person camera offset: right, back, up */
  camera: [number, number, number];
}

/** A suit's place here is what goes over the network: only ever add to the end. */
export const SUIT_ORDER: SuitId[] = ['marine', 'kestrel', 'bastion', 'wraith', 'gyre'];
export const CALLABLE: SuitId[] = ['kestrel', 'bastion', 'wraith', 'gyre'];

export const SUITS: Record<SuitId, SuitDef> = {
  marine: {
    id: 'marine',
    name: 'Marine',
    role: 'On foot',
    color: 0x6b7a5a,
    armor: 0,
    speed: 8.5,
    sprint: 1.5,
    jump: 9,
    airAccel: 34,
    lift: 0,
    liftMax: 0,
    liftCost: 0,
    regen: 0,
    weapon: { name: 'Carbine', damage: 6, rate: 8, spread: 0.014, pellets: 1, range: 160, color: 0xffe08a },
    secondary: { name: 'Aim', cd: 0 },
    ability: { name: 'Frag grenade', cd: 8 },
    camera: [1.15, 4.2, 0.6],
  },
  kestrel: {
    id: 'kestrel',
    name: 'Kestrel',
    role: 'Flight suit',
    color: 0x35b8ff,
    armor: 120,
    speed: 9,
    sprint: 1.8,
    jump: 9,
    airAccel: 45,
    lift: 46,
    liftMax: 10,
    liftCost: 13,
    regen: 40,
    weapon: { name: 'Pulse repeater', damage: 7, rate: 11, spread: 0.016, pellets: 1, range: 180, color: 0x7fe3ff },
    secondary: { name: 'Missile salvo', cd: 7 },
    ability: { name: 'Overdrive', cd: 14 },
    camera: [1.15, 4.2, 0.6],
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    role: 'Heavy armor',
    color: 0xff8a3d,
    armor: 260,
    speed: 5.6,
    sprint: 1.25,
    jump: 6.5,
    airAccel: 14,
    lift: 34,
    liftMax: 4,
    liftCost: 38,
    regen: 30,
    weapon: { name: 'Autocannon', damage: 13, rate: 5.5, spread: 0.02, pellets: 1, range: 150, color: 0xffa040 },
    secondary: { name: 'Siege rocket', cd: 5 },
    ability: { name: 'Fortify', cd: 12 },
    camera: [1.6, 5, 0.9],
  },
  wraith: {
    id: 'wraith',
    name: 'Wraith',
    role: 'Dash striker',
    color: 0xb06bff,
    armor: 110,
    speed: 11,
    sprint: 0,
    jump: 9.5,
    airAccel: 40,
    lift: 0,
    liftMax: 0,
    liftCost: 0,
    regen: 28,
    weapon: { name: 'Scattergun', damage: 7, rate: 1.4, spread: 0.055, pellets: 9, range: 45, color: 0xd9a8ff },
    secondary: { name: 'Slug shot', cd: 3.5 },
    ability: { name: 'Cloak', cd: 14 },
    camera: [1.15, 4.2, 0.6],
  },
  gyre: {
    id: 'gyre',
    name: 'Gyre',
    role: 'Gravity control',
    color: 0xa8e03a,
    armor: 170,
    speed: 7.5,
    sprint: 1.4,
    jump: 8,
    airAccel: 26,
    lift: 0,
    liftMax: 0,
    liftCost: 0,
    regen: 30,
    weapon: { name: 'Shear cutter', damage: 8, rate: 2.4, spread: 0.006, pellets: 5, range: 70, color: 0xd4ff6a, fan: 0.07 },
    secondary: { name: 'Lift charge', cd: 6 },
    ability: { name: 'Dead weight', cd: 16 },
    camera: [1.45, 4.7, 0.8],
  },
};

/** Seconds a called suit takes to fly in and lock on. Its wearer moves as on foot until then, and armour arrives with the pieces. */
export const SUIT_UP = 1.2;
/** How far along that is, 0 to 1, when the hands are in the suit's gauntlets and its gun takes over. */
export const GAUNTLETS = 0.5;

/** Wraith's secondary. */
export const SLUG: Weapon = { name: 'Slug', damage: 45, rate: 1, spread: 0, pellets: 1, range: 220, color: 0xffffff };

export interface Projectile {
  speed: number;
  gravity: number;
  damage: number;
  splash: number;
  size: number;
  color: number;
  /** throws whoever it catches away from the blast at this speed */
  push?: number;
}

/** Explosive projectiles, by kind: 0 siege rocket, 1 micro missile, 2 frag grenade, 3 lift charge. */
export const PROJ: Projectile[] = [
  { speed: 60, gravity: 0, damage: 60, splash: 5.5, size: 1, color: 0xffc27a },
  { speed: 75, gravity: 0, damage: 22, splash: 2.8, size: 0.55, color: 0xffc27a },
  { speed: 27, gravity: 20, damage: 45, splash: 4.5, size: 0.7, color: 0xffc27a },
  { speed: 36, gravity: 14, damage: 24, splash: 6, size: 0.9, color: 0xd4ff6a, push: 12 },
];

/** How much of its height a sliding marine keeps. */
export const SLIDE_HEIGHT = 0.7;

/** What shots can hit: half-width and height, matched to each model's bulk. */
export const HITBOX: Record<SuitId, [number, number]> = {
  marine: [0.45, 1.85],
  kestrel: [0.55, 2],
  bastion: [0.85, 2.2],
  wraith: [0.5, 1.95],
  gyre: [0.65, 2.15],
};

export interface KitEntry {
  key: string;
  name: string;
  desc: string;
}

/** What the info panel (hold F1) shows for each character. */
export const KIT_INFO: Record<SuitId, KitEntry[]> = {
  marine: [
    { key: 'Left click', name: 'Carbine', desc: 'Light automatic rifle. Weak against suits, so pick your fights.' },
    { key: 'Right click', name: 'Aim', desc: 'Hold to zoom in and tighten your spread.' },
    { key: 'E', name: 'Frag grenade', desc: 'Lobbed explosive that goes off on impact. 8s cooldown.' },
    { key: 'Space', name: 'Parkour', desc: 'Double jump, kick off walls, and climb any ledge you run at.' },
    { key: 'Shift / C', name: 'Sprint and slide', desc: 'Sprint, then slide for a burst of speed. Jump out of a slide to keep it.' },
    { key: 'Passive', name: 'Recover', desc: 'Health comes back after 5 seconds without being hit, in or out of a suit.' },
    { key: '1 to 4', name: 'Call a suit', desc: 'Available when the charge bar is full. Kills fill it, and so does holding the power core.' },
  ],
  kestrel: [
    { key: 'Left click', name: 'Pulse repeater', desc: 'Fast, accurate energy rifle. Cannot fire while flying; shooting in the air makes you hover, which burns energy.' },
    { key: 'Right click', name: 'Missile salvo', desc: 'Four unguided missiles with splash damage. Cannot fire while flying. 7s cooldown.' },
    { key: 'E', name: 'Overdrive', desc: 'Unlimited flight energy and extra speed for 4s. 14s cooldown.' },
    { key: 'Space', name: 'Flight', desc: 'Hold in the air to climb. Drains energy, which refills on the ground. Weapons are locked while you fly.' },
    { key: 'Shift', name: 'Afterburner', desc: 'Hold while airborne for a big speed boost at an energy cost.' },
    { key: 'Hold X', name: 'Scrap suit', desc: 'Eject on foot and get back up to half the charge, based on armor left.' },
  ],
  bastion: [
    { key: 'Left click', name: 'Autocannon', desc: 'Heavy automatic cannon. Hits hard, slightly inaccurate.' },
    { key: 'Right click', name: 'Siege rocket', desc: 'Big rocket with a wide blast. Hurts you too if you are close. 5s cooldown.' },
    { key: 'E', name: 'Fortify', desc: 'Energy bubble that cuts all damage you take by 60% for 4s. 12s cooldown.' },
    { key: 'Space', name: 'Hover', desc: 'Hold in the air for a slow, short climb. Burns energy quickly. Weapons are locked while you hold it.' },
    { key: 'Hold X', name: 'Scrap suit', desc: 'Eject on foot and get back up to half the charge, based on armor left.' },
  ],
  wraith: [
    { key: 'Left click', name: 'Scattergun', desc: 'Nine-pellet shotgun. Deadly up close, useless at range.' },
    { key: 'Right click', name: 'Slug shot', desc: 'One precise long-range round. Breaks your cloak. 3.5s cooldown.' },
    { key: 'E', name: 'Cloak', desc: 'Invisible to other players for 5s or until you fire. 14s cooldown.' },
    { key: 'Shift', name: 'Dash', desc: 'Instant burst in the direction you are moving. Costs a third of your energy.' },
    { key: 'Space', name: 'Double jump', desc: 'Jump again in mid-air.' },
    { key: 'Hold X', name: 'Scrap suit', desc: 'Eject on foot and get back up to half the charge, based on armor left.' },
  ],
  gyre: [
    { key: 'Left click', name: 'Shear cutter', desc: 'Fires a wide, flat line of five bolts. One shot can hit several people standing side by side.' },
    { key: 'Right click', name: 'Lift charge', desc: 'Throws everyone near the blast up and away, you included. Good for clearing the core. 6s cooldown.' },
    { key: 'E', name: 'Dead weight', desc: 'Heavy ground around you for 6s. Everyone else in it is slowed and cannot fly, dash or double jump, and rockets drop. 16s cooldown.' },
    { key: 'Space', name: 'Float', desc: 'Hold in the air to come down slowly. Uses energy. You can still shoot.' },
    { key: 'Shift', name: 'Sprint', desc: 'Hold to run.' },
    { key: 'Hold X', name: 'Scrap suit', desc: 'Eject on foot and get back up to half the charge, based on armor left.' },
  ],
};
