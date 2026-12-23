export type SuitId = 'marine' | 'kestrel' | 'bastion' | 'wraith' | 'gyre';

export interface Weapon {
  name: string;
  /** per pellet, to someone on foot and to a suit's armour */
  damage: number;
  vsSuit: number;
  /** shots per second */
  rate: number;
  spread: number;
  pellets: number;
  range: number;
  color: number;
  /** shots in a magazine, and seconds to change it */
  mag: number;
  reload: number;
  /** size of the empty case each shot throws out; energy weapons have none */
  casing?: number;
  /** what a hit on the head of someone on foot counts for, times the damage; precise guns only */
  head?: number;
  /** lays the pellets out in a level line this wide (radians each side) */
  fan?: number;
}

export interface Skill {
  name: string;
  /** cooldown in seconds */
  cd: number;
}

/** How a character gathers and loses speed over the ground and while falling, in m/s². */
export interface Grip {
  /** when a direction is held, and when none is */
  accel: number;
  brake: number;
  /** speed lost while going faster than it can run */
  bleed: number;
  /** the same three in the air */
  air: number;
  airBrake: number;
  airBleed: number;
}

/** How a suit flies. Speeds in m/s, the rest in m/s² unless it says otherwise. */
export interface Flight {
  /** level speed flat out, and the most a dive can reach */
  cruise: number;
  dive: number;
  /** how hard it pulls away, and how hard it can turn */
  thrust: number;
  turn: number;
  /** what diving gives and climbing costs */
  pull: number;
  /** speed lost per radian turned flat out */
  scrub: number;
  /** speed when hovering about, and when rising */
  hover: number;
  rise: number;
  /** stopping into a hover: along the ground, and up or down */
  brake: number;
  steady: number;
  /** speed lost while gliding on after easing off */
  glide: number;
  /** how much of a fall lighting the thrusters stops at once, in m/s */
  catch: number;
  /** energy per second flying flat out on the level, and hovering */
  burn: number;
  idle: number;
  dash: { speed: number; seconds: number; cost: number; rest: number };
  /** share of a dash's cost paid next to a wall, for suits that work off walls */
  wallDash?: number;
  /** out of flight: how heavy it is, as a share of normal, and its fastest fall */
  weight: number;
  fall: number;
}

export interface SuitDef {
  id: SuitId;
  name: string;
  role: string;
  color: number;
  /** suit armor; 0 means no suit (the marine fights on raw health) */
  armor: number;
  speed: number;
  /** speed multiplier while holding Shift on the ground */
  sprint: number;
  jump: number;
  grip: Grip;
  /** energy per second regained on the ground */
  regen: number;
  /** how it flies; the marine cannot */
  fly?: Flight;
  weapon: Weapon;
  /** right mouse button; cd 0 means it is a hold action with no cooldown */
  secondary: Skill;
  /** E key */
  ability: Skill;
  /** third-person camera offset: right, back, up */
  camera: [number, number, number];
}

/** How much room someone takes up: half-width, height, and the highest step walked up without jumping, in metres. */
export interface Size {
  half: number;
  height: number;
  step: number;
}

const PERSON: Size = { half: 0.4, height: 1.8, step: 0.55 };
const MECH: Size = { half: 0.75, height: 3, step: 1.25 };

/**
 * The one table of sizes: collision, hitboxes, path finding, camera and models all read it. Mechs are too tall for doors
 * made for people, which are at most 3 m wide and 2.8 m high, so indoors is safe from them.
 */
export const SIZES: Record<SuitId, Size> = {
  marine: PERSON,
  kestrel: MECH,
  bastion: { half: 0.95, height: 3.4, step: 1.25 },
  wraith: MECH,
  gyre: MECH,
};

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
    grip: { accel: 62, brake: 48, bleed: 9, air: 34, airBrake: 5, airBleed: 0.8 },
    regen: 0,
    weapon: { name: 'Carbine', damage: 5, vsSuit: 3, rate: 8, spread: 0.014, pellets: 1, range: 160, color: 0xffe08a, mag: 32, reload: 1.5, casing: 0.05, head: 1.6 },
    secondary: { name: 'Aim', cd: 0 },
    ability: { name: 'Frag grenade', cd: 8 },
    camera: [1.15, 4.2, 0.6],
  },
  kestrel: {
    id: 'kestrel',
    name: 'Kestrel',
    role: 'Flight suit',
    color: 0x35b8ff,
    armor: 450,
    speed: 9,
    sprint: 1.35,
    jump: 9,
    grip: { accel: 48, brake: 36, bleed: 12, air: 26, airBrake: 6, airBleed: 2 },
    regen: 36,
    fly: {
      cruise: 27, dive: 40, thrust: 26, turn: 46, pull: 17, scrub: 2, hover: 11, rise: 10, brake: 30, steady: 42, glide: 3.5, catch: 14,
      burn: 10, idle: 9, dash: { speed: 28, seconds: 0.2, cost: 22, rest: 0.8 }, weight: 0.8, fall: 14,
    },
    weapon: { name: 'Pulse repeater', damage: 8, vsSuit: 9, rate: 11, spread: 0.016, pellets: 1, range: 180, color: 0x7fe3ff, mag: 44, reload: 1.7 },
    secondary: { name: 'Missile salvo', cd: 7 },
    ability: { name: 'Overdrive', cd: 14 },
    camera: [1.9, 6.6, 0.9],
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    role: 'Heavy armor',
    color: 0xff8a3d,
    armor: 530,
    speed: 5.8,
    sprint: 1.6,
    jump: 7,
    grip: { accel: 13, brake: 13, bleed: 5, air: 7, airBrake: 2, airBleed: 1 },
    regen: 30,
    fly: {
      cruise: 20, dive: 38, thrust: 17, turn: 17, pull: 20, scrub: 3, hover: 6.5, rise: 8, brake: 13, steady: 24, glide: 3, catch: 9,
      burn: 19, idle: 17, dash: { speed: 19, seconds: 0.24, cost: 30, rest: 1.3 }, weight: 1.15, fall: 26,
    },
    weapon: { name: 'Autocannon', damage: 14, vsSuit: 15, rate: 5.5, spread: 0.02, pellets: 1, range: 150, color: 0xffa040, mag: 30, reload: 2.4, casing: 0.13 },
    secondary: { name: 'Siege rocket', cd: 5 },
    ability: { name: 'Fortify', cd: 12 },
    camera: [2.4, 7.6, 1.2],
  },
  wraith: {
    id: 'wraith',
    name: 'Wraith',
    role: 'Dash striker',
    color: 0xb06bff,
    armor: 380,
    speed: 10.5,
    sprint: 1.25,
    jump: 9.5,
    grip: { accel: 70, brake: 60, bleed: 14, air: 38, airBrake: 8, airBleed: 2 },
    regen: 30,
    fly: {
      cruise: 21, dive: 29, thrust: 42, turn: 60, pull: 12, scrub: 1, hover: 10, rise: 9, brake: 46, steady: 55, glide: 9, catch: 18,
      burn: 20, idle: 15, dash: { speed: 34, seconds: 0.16, cost: 20, rest: 0.18 }, wallDash: 0.35, weight: 0.9, fall: 16,
    },
    weapon: { name: 'Scattergun', damage: 5, vsSuit: 7, rate: 1.4, spread: 0.055, pellets: 9, range: 45, color: 0xd9a8ff, mag: 6, reload: 1.8, casing: 0.11 },
    secondary: { name: 'Slug shot', cd: 3.5 },
    ability: { name: 'Cloak', cd: 14 },
    camera: [1.9, 6.6, 0.9],
  },
  gyre: {
    id: 'gyre',
    name: 'Gyre',
    role: 'Gravity control',
    color: 0xa8e03a,
    armor: 500,
    speed: 7.5,
    sprint: 1.55,
    jump: 8.5,
    grip: { accel: 24, brake: 11, bleed: 3.5, air: 15, airBrake: 2, airBleed: 0.8 },
    regen: 30,
    fly: {
      cruise: 18, dive: 27, thrust: 12, turn: 19, pull: 9, scrub: 0.5, hover: 9, rise: 7, brake: 8, steady: 18, glide: 1.2, catch: 10,
      burn: 10, idle: 4.5, dash: { speed: 22, seconds: 0.24, cost: 22, rest: 0.9 }, weight: 0.38, fall: 4.5,
    },
    weapon: { name: 'Shear cutter', damage: 9, vsSuit: 10, rate: 2.4, spread: 0.006, pellets: 5, range: 70, color: 0xd4ff6a, fan: 0.07, mag: 10, reload: 1.6 },
    secondary: { name: 'Lift charge', cd: 6 },
    ability: { name: 'Dead weight', cd: 16 },
    camera: [2, 6.9, 1],
  },
};

/** On foot. Speeds in m/s, the rest in seconds or m/s² unless it says otherwise. */
export const FOOT = {
  /** a jump this long after leaving an edge still counts, and so does a key pressed this long before landing */
  late: 0.12,
  early: 0.15,
  /** the most speed chaining moves can build */
  top: 22,
  slide: { push: 4.5, top: 19, seconds: 1.3, rest: 1.3, drag: 6, turn: 16, end: 6.5 },
  /** `min` starts a run, `speed` is what it builds to; `out`, `kick` and `gain` are the push off: away, up and along, and
   *  `aside` how much further away for someone who wants that. `length` is how much wall there has to be ahead, in metres */
  wall: { min: 5, speed: 16, accel: 20, bleed: 0.4, seconds: 2, rise: 3, gravity: 3.6, gap: 0.22, out: 7, kick: 8.4, gain: 2, aside: 5, length: 1.6 },
  /** the highest edge that can be reached, in metres above the feet, and the speed up to it. Up to `lip` it takes no climbing */
  climb: { reach: 2.4, speed: 9, lip: 0.55 },
};

/** The Bastion's landing: how fast a fall has to be, and what it does at that speed and at twice it. */
export const SLAM = { from: 13, damage: [18, 50], vsSuit: [35, 110], radius: [4, 6.5], push: [6, 11] } as const;

/** Seconds a called suit takes to fly in and lock on. Its wearer moves as on foot until then, and armour arrives with the pieces. */
export const SUIT_UP = 1.2;
/** How far along that is, 0 to 1, when the hands are in the suit's gauntlets and its gun takes over. */
export const GAUNTLETS = 0.5;

/** The other gun carried on foot, against suits: one heavy dart, then a long reload. */
export const PIERCER: Weapon = { name: 'Piercer', damage: 15, vsSuit: 100, rate: 3, spread: 0.002, pellets: 1, range: 200, color: 0xff5ad1, mag: 1, reload: 1.9, casing: 0.12 };

/** Wraith's secondary. */
export const SLUG: Weapon = { name: 'Slug', damage: 32, vsSuit: 75, rate: 1, spread: 0, pellets: 1, range: 220, color: 0xffffff, mag: 1, reload: 0, head: 1.5 };

export const weaponNamed = (name?: string) => [...Object.values(SUITS).map((s) => s.weapon), PIERCER, SLUG].find((w) => w.name === name);

export interface Projectile {
  speed: number;
  gravity: number;
  /** at the middle of the blast, to someone on foot and to a suit's armour */
  damage: number;
  vsSuit: number;
  splash: number;
  size: number;
  color: number;
  /** throws whoever it catches away from the blast at this speed */
  push?: number;
  /** fired by a suit, so it does little to people indoors */
  heavy?: boolean;
}

/** Explosive projectiles, by kind: 0 siege rocket, 1 micro missile, 2 frag grenade, 3 lift charge. */
export const PROJ: Projectile[] = [
  { speed: 60, gravity: 0, damage: 55, vsSuit: 130, heavy: true, splash: 5.5, size: 1, color: 0xffc27a },
  { speed: 75, gravity: 0, damage: 20, vsSuit: 50, heavy: true, splash: 2.8, size: 0.55, color: 0xffc27a },
  { speed: 27, gravity: 20, damage: 45, vsSuit: 50, splash: 4.5, size: 0.7, color: 0xffc27a },
  { speed: 36, gravity: 14, damage: 20, vsSuit: 60, heavy: true, splash: 6, size: 0.9, color: 0xd4ff6a, push: 12 },
];

/** How much of its height a sliding marine keeps. */
export const SLIDE_HEIGHT = 0.7;

/** What shots can hit: half-width and height, a little more than the body itself. */
export const HITBOX = Object.fromEntries(Object.entries(SIZES).map(([id, { half, height }]) => [id, [half + 0.05, height + 0.05]])) as Record<SuitId, [number, number]>;

export interface KitEntry {
  key: string;
  name: string;
  desc: string;
}

/** What the info panel (hold F1) shows for each character. */
/** Every suit flies with the same keys. */
const FLIGHT: KitEntry[] = [
  { key: 'Space', name: 'Take off', desc: 'Jump, then press it again, or keep it held. Hold to rise, let go to hover. Flying uses energy, which comes back on the ground.' },
  { key: 'Shift', name: 'Fly fast', desc: 'Hold in the air to fly where you look. Diving adds speed, climbing costs it. Weapons work again when you let go.' },
];
const BACK: KitEntry = { key: 'Behind', name: 'Weak spot', desc: 'The glowing light on every suit. Shots from behind do half as much again, explosions do not. Keep yours turned away.' };
const SCRAP: KitEntry = { key: 'Hold X', name: 'Scrap suit', desc: 'Eject on foot. You keep what you saved for the next suit, and get up to half a charge for the armor left. Breaking suits saves the most.' };
const dash = (text: string): KitEntry => ({ key: 'C', name: 'Dash', desc: `${text} With no direction held, it cuts the thrusters and you drop.` });

/** What the info panel (hold F1) shows for each character. */
export const KIT_INFO: Record<SuitId, KitEntry[]> = {
  marine: [
    { key: 'Left click', name: 'Carbine', desc: 'Light automatic rifle for people. Hits to the head do over half as much again. Weak against suits.' },
    { key: 'Q', name: 'Piercer', desc: 'One-shot gun that breaks a suit in four to six hits, or in three or four from behind, where the light glows.' },
    { key: 'R', name: 'Reload', desc: 'Works on the move. Swapping guns or throwing a grenade stops it.' },
    { key: 'Right click', name: 'Aim', desc: 'Hold to zoom in and tighten your spread.' },
    { key: 'E', name: 'Frag grenade', desc: 'Lobbed explosive that goes off on impact. 8s cooldown.' },
    { key: 'Space', name: 'Wall run', desc: 'Jump along a wall and hold forward to run on it. Jump again to kick off, faster than before. You also jump twice in the air.' },
    { key: 'Shift / C', name: 'Sprint and slide', desc: 'Slide for a push, then jump out of it to keep the speed. Stairs and drops make slides faster.' },
    { key: 'Forward', name: 'Climb', desc: 'Jump at a ledge and hold forward to pull yourself over.' },
    { key: 'Indoors', name: 'Shelter', desc: 'Suits do not fit in, and their explosives do little inside. Health comes back after 5 seconds without being hit.' },
    { key: '1 to 4', name: 'Call a suit', desc: 'Kills, broken suits and the core fill the charge bar. So does time, much faster while an enemy wears a suit.' },
  ],
  kestrel: [
    { key: 'Left click', name: 'Pulse repeater', desc: 'Fast, accurate energy rifle.' },
    { key: 'Right click', name: 'Missile salvo', desc: 'Four unguided missiles with splash damage. 7s cooldown.' },
    { key: 'E', name: 'Overdrive', desc: 'A full magazine at once, then unlimited energy and extra speed for 4s. 14s cooldown.' },
    ...FLIGHT,
    dash('A quick burst any way.'),
    { key: 'Passive', name: 'Long wings', desc: 'The fastest and longest flyer, best in dives and turns.' },
    { key: 'Passive', name: 'Sharp eyes', desc: 'You see cloaked suits within 12 m.' },
    BACK,
    SCRAP,
  ],
  bastion: [
    { key: 'Left click', name: 'Autocannon', desc: 'Heavy automatic cannon. Hits hard, slightly inaccurate.' },
    { key: 'Right click', name: 'Siege rocket', desc: 'Big rocket with a wide blast. Hurts you too if you are close. 5s cooldown.' },
    { key: 'E', name: 'Fortify', desc: 'Energy bubble that halves all damage you take for 4s. 12s cooldown.' },
    ...FLIGHT,
    dash('A heavy shove any way.'),
    { key: 'Passive', name: 'Ground slam', desc: 'Dive or drop from high up to hurt and throw everyone near your landing. Short flights, slow turns.' },
    BACK,
    SCRAP,
  ],
  wraith: [
    { key: 'Left click', name: 'Scattergun', desc: 'Nine-pellet shotgun. Deadly up close, useless at range.' },
    { key: 'Right click', name: 'Slug shot', desc: 'One precise long-range round. Breaks your cloak. 3.5s cooldown.' },
    { key: 'E', name: 'Cloak', desc: 'Only a faint shimmer is left of you for 5s or until you fire. A Kestrel within 12 m still sees you. 14s cooldown.' },
    ...FLIGHT,
    dash('Sharp, and ready again almost at once. Next to a wall it costs a third.'),
    { key: 'Passive', name: 'Wall kick', desc: 'Out of flight, jump at a wall to kick off it. Quiet in the air.' },
    BACK,
    SCRAP,
  ],
  gyre: [
    { key: 'Left click', name: 'Shear cutter', desc: 'Fires a wide, flat line of five bolts. One shot can hit several people standing side by side.' },
    { key: 'Right click', name: 'Lift charge', desc: 'Throws everyone near the blast up and away, you included. Good for clearing the core. 6s cooldown.' },
    { key: 'E', name: 'Dead weight', desc: 'Heavy ground around you for 6s. Everyone else in it is slowed and cannot fly, dash or double jump, and rockets drop. 16s cooldown.' },
    ...FLIGHT,
    dash('A smooth push any way.'),
    { key: 'Passive', name: 'Own gravity', desc: 'Hangs in the air longest, sinks slowly without energy, and skates over the ground when you sprint.' },
    BACK,
    SCRAP,
  ],
};

/** What it shows in an arena without suits: nothing there that is only about them. */
export const FOOT_INFO: KitEntry[] = [
  ...KIT_INFO.marine
    .filter((k) => !['Piercer', 'Shelter', 'Call a suit'].includes(k.name))
    .map((k) => (k.name === 'Carbine' ? { ...k, desc: 'Light automatic rifle. Hits to the head do over half as much again.' } : k.name === 'Reload' ? { ...k, desc: 'Works on the move. Throwing a grenade stops it.' } : k)),
  { key: 'Core', name: 'Extra health', desc: 'Stand alone in the core and your health rises at once, up to 150. Anywhere else it comes back to 100 after 5 seconds without being hit.' },
  { key: 'On foot', name: 'No suits here', desc: 'Nobody can call a suit in this arena.' },
];
