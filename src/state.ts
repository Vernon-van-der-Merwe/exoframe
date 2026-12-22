/** Shared game state: the local player, everyone else, settings and the round. */
import * as THREE from 'three';
import { type SuitId } from './suits.ts';
import { type Move } from './moves.ts';
import { newBody } from './body.ts';
import { newArms } from './ammo.ts';
import { DEFAULT_RULES, newMatch, type Rules } from './match.ts';

export const DEFAULTS = {
  /** mouse sensitivity, and a multiplier on top of it while aiming */
  sens: 1,
  aimSens: 1,
  invertY: false,
  /** the same for turning by touch, and slower turning near an enemy by touch and with a controller */
  touchSens: 1,
  /** size of the touch buttons */
  touchSize: 1,
  aimHelp: true,
  /** the same for a controller */
  padSens: 1,
  padAimSens: 1,
  vibrate: true,
  /** what stands on its buttons, and whether A and B, and X and Y, change places */
  padNames: 'auto',
  padSwap: false,
  /** changed buttons: the action, and the place of its button in gamepad-map.ts */
  padKeys: {} as Record<string, number>,
  /** rebound keys: the action's usual key code, and the one the player chose */
  keys: {} as Record<string, string>,
  vol: 1,
  music: 0.6,
  /** field of view on foot; suits sit a little tighter */
  fov: 82,
  graphics: 'auto' as 'auto' | 'low' | 'high',
  /** what automatic graphics came down to, see pace.ts; below 0 before the first visit */
  tier: -1,
  bots: 3,
  level: 1,
  map: 'tower',
  /** name and colour shown to others online */
  name: '',
  color: 0,
  /** how much the camera leans, dips, shakes and widens with movement, 0 to 1. Starts low where the system asks for less motion */
  motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.2 : 1,
  /** show a replay after dying */
  replays: true,
  /** what Continue goes back to: '' before the first game, 'solo', or a room code */
  last: '',
  /** show how to install it on an iPhone, until told to stop */
  installHint: true,
};

/** Probably a phone or tablet. Only decides how much to draw at first, and what the menu looks like before anything is touched. */
export const handheld = matchMedia('(hover: none) and (pointer: coarse)').matches;

export const settings = { ...DEFAULTS, keys: {} as Record<string, string>, padKeys: {} as Record<string, number> };

/** Puts saved values over the defaults in `into`, skipping any of the wrong type. */
export function restore(key: string, into: Record<string, unknown>) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    for (const k of Object.keys(into)) if (saved?.[k] != null && typeof saved[k] === typeof into[k]) into[k] = saved[k];
  } catch {
    // Storage blocked or unreadable: keep the defaults
  }
}
restore('exoframe', settings);
for (const [action, code] of Object.entries(settings.keys)) if (typeof code !== 'string') delete settings.keys[action];
for (const [action, place] of Object.entries(settings.padKeys)) if (!Number.isInteger(place)) delete settings.padKeys[action];

export const me = {
  ...newBody(),
  ...newArms(),
  id: 'solo',
  name: 'You',
  color: 0x4cc9f0,
  yaw: 0,
  pitch: 0,
  hp: 100,
  charge: 0,
  /** cooldowns for the secondary (right mouse) and the ability (E) */
  cd2: 0,
  cdE: 0,
  fortT: 0,
  cloakT: 0,
  salvo: 0,
  salvoNext: 0,
  ads: false,
  /** how long X has been held to eject from the suit */
  ejectT: 0,
  nextShot: 0,
  dead: false,
  respawnAt: 0,
  /** false until the first Deploy click: not in the arena yet, cannot be hit */
  deployed: false,
  /** seconds of spawn protection left; firing ends it */
  protT: 0,
  hurtAt: -99,
  /** round these kills and deaths belong to */
  round: 0,
  /** round this player asked a rematch for */
  ready: 0,
  kills: 0,
  deaths: 0,
};

/** Another fighter in the room: a person, or a bot run by the host. */
export interface Remote {
  bot: boolean;
  /** latest position packet */
  packet: () => number[] | undefined;
  shared: () => Shared | undefined;
  name: string;
  color: number;
  holder: THREE.Group;
  avatar: THREE.Group;
  shield: THREE.Mesh;
  suit: SuitId;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  pitch: number;
  thrusting: boolean;
  grounded: boolean;
  /** above 0 while sliding */
  slideT: number;
  move: Move;
  /** how much of the suit is on, 0 to 1, and how much armour is left, 0 to 1 */
  suitT: number;
  armor01: number;
  /** how far along a reload is, 0 to 1, where it stays; and on foot, 1 while the piercer is in hand */
  reloadT: number;
  held: number;
  /** above 0 while Overdrive is on */
  overT: number;
  dead: boolean;
  seen: boolean;
  protected: boolean;
  cloaked: boolean;
  /** cloaked, but seen from this player's Kestrel */
  spotted: boolean;
  /** the last number in their packet, which changes every second, and when it last did */
  beat: number;
  heardAt: number;
}

export interface Drone {
  base: THREE.Vector3;
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  hp: number;
  respawnAt: number;
  phase: number;
}

export interface Rocket {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dir: THREE.Vector3;
  /** whether this client works out the damage */
  auth: boolean;
  ownerId: string;
  life: number;
  kind: number;
}

export const remotes = new Map<string, Remote>();

export const rockets: Rocket[] = [];

/** Everyone's names, kept when they leave: what they did is still talked about. */
export const names = new Map<string, string>();

export function nameOf(id: string) {
  return id === me.id ? me.name : (names.get(id) ?? 'Someone');
}

/** What each player shares about their round. */
export interface Shared {
  n: number;
  k: number;
  d: number;
  ready: number;
  deployed: boolean;
}

/** Everyone's numbers for the current round, best first. Numbers left over from an earlier round count as zero. */
export function standings() {
  const row = (id: string, name: string, s: Shared | undefined, mine: boolean, bot = false) => ({
    id,
    name,
    mine,
    bot,
    k: s && s.n === S.match.n ? s.k : 0,
    d: s && s.n === S.match.n ? s.d : 0,
    ready: !!s && s.ready === S.match.n,
    deployed: !!s?.deployed,
  });
  const rows = [row(me.id, me.name, myShared(), true)];
  for (const [id, r] of remotes) rows.push(row(id, r.name, r.shared(), false, r.bot));
  return rows.sort((a, b) => b.k - a.k);
}

export function myShared(): Shared {
  return { n: me.round, k: me.kills, d: me.deaths, ready: me.ready, deployed: me.deployed };
}

export function saveSettings() {
  try {
    localStorage.setItem('exoframe', JSON.stringify(settings));
  } catch {
    // Storage blocked: the setting still applies until the page closes
  }
}

// ?dev also allows a shorter match, for example ?dev&kills=2&seconds=60
export const query = new URLSearchParams(location.search);

export const dev = query.has('dev');

export const rules: Rules = {
  ...DEFAULT_RULES,
  ...(dev && Number(query.get('kills')) > 0 ? { kills: Number(query.get('kills')) } : {}),
  ...(dev && Number(query.get('seconds')) > 0 ? { seconds: Number(query.get('seconds')) } : {}),
};

export const arr = (v: THREE.Vector3) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];

export const vec = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

export function moveToward(cur: number, target: number, maxDelta: number) {
  const d = target - cur;
  return Math.abs(d) <= maxDelta ? target : cur + Math.sign(d) * maxDelta;
}

/** Shared values that change as the game runs. */
export const S = {
  /** seconds since the page opened, updated each frame */
  now: 0,
  match: newMatch(),
  online: false,
  /** true once connecting has finished, online or not */
  session: false,
  /** the player is in control: the mouse is captured, or they are playing by touch or with a controller */
  locked: false,
  /** touch was used last, not the mouse or keyboard. Stays on while a controller is used with a phone */
  touch: false,
  /** a controller was used last */
  gamepad: false,
  /** the solo game is standing still behind the pause menu */
  paused: false,
};
