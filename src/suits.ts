export type SuitId = 'marine' | 'kestrel' | 'bastion' | 'wraith';

export interface Weapon {
  name: string;
  damage: number;
  /** shots per second */
  rate: number;
  spread: number;
  pellets: number;
  range: number;
  color: number;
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
}

export const SUIT_ORDER: SuitId[] = ['marine', 'kestrel', 'bastion', 'wraith'];
export const CALLABLE: SuitId[] = ['kestrel', 'bastion', 'wraith'];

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
  },
};
