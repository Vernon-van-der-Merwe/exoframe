import * as THREE from 'three';
import { CALLABLE, PIERCER, PROJ, SIZES, SLUG, SUITS, SUIT_ORDER, type SuitId, type Weapon } from './suits.ts';
import { GRAVITY, current, fitNear, groundWithin, inCore, pickSpawn, rayWorld, roomAt } from './world.ts';
import { controls, newBody, settle, shove, stepBody, suitUp, type Body, type Controls } from './body.ts';
import { MOVES } from './moves.ts';
import { canFire, gunOf, newArms, PAUSE, rearm, refill, roundsIn, spend, startReload, stopReload, SWAP, swap, tickReload, type Arms } from './ammo.ts';
import { findPath, lookFrom, mechFits, mechOutside, pathToSky } from './nav.ts';
import { charge, CHARGE, chargeRate, FIELD, fields, FORTIFY, groundBelow, heal, HEALTH, heavyAt, isBehind, isHead, pelletDir, reward, shotHarm, soak, SPOT, worth, type Harm } from './rules.ts';
import type { MapDef } from './maps/kit.ts';

/** Computer-controlled fighters. They run on the room host only and play by the same rules as people. */

export interface Actor {
  id: string;
  pos: THREE.Vector3;
  dead: boolean;
  protected: boolean;
  cloaked: boolean;
  suit: SuitId;
  /** which way it faces, and how much of its armour is left, 0 to 1 */
  yaw: number;
  armor01: number;
}

/** What bots need from the game around them. */
export interface BotWorld {
  /** everyone in the arena, bots included */
  actors(): Actor[];
  /** first thing a shot hits; `id` is set when that is a fighter */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number, skip: string): { t: number; id?: string };
  hurt(id: string, harm: Harm, from: string): void;
  shot(o: THREE.Vector3, ends: THREE.Vector3[], w: Weapon, by: string): void;
  launch(o: THREE.Vector3, d: THREE.Vector3, kind: number, owner: string): void;
  /** a Bastion landing at `p` after falling at speed `fell` */
  slam(p: THREE.Vector3, fell: number, by: string): void;
  /** sets off heavy ground at `p` */
  field(p: THREE.Vector3, owner: string): void;
  suitFx(p: THREE.Vector3, kind: 'drop' | 'break', color: number): void;
  /** a bot's suit was broken */
  broke(by: string, victim: string, suit: SuitId): void;
  killed(killer: string, victim: string): void;
}

export const LEVELS = ['Easy', 'Normal', 'Hard'];
/**
 * Reaction time (s), aim error (radians), turn speed (radians/s) and rest between bursts (s). `late` is how old their picture
 * of a moving target is (s): they allow for where it was heading, so a dash or a sudden turn throws them off as it does people.
 * `lead` is how well they aim slow shots ahead of someone, 0 to 1. `wait` is how long they leave a full suit uncalled (s),
 * so that someone new often has the only one.
 */
export const SKILL = [
  { react: 0.9, err: 0.065, turn: 3.5, rest: 1, late: 0.17, lead: 0.3, wait: 7 },
  { react: 0.5, err: 0.045, turn: 6, rest: 0.6, late: 0.12, lead: 0.7, wait: 0 },
  { react: 0.25, err: 0.025, turn: 10, rest: 0.3, late: 0.06, lead: 1, wait: 0 },
];

const ROSTER: [string, number][] = [
  ['Rivet', 0xff5d73],
  ['Gasket', 0xffd166],
  ['Sprocket', 0x3ddc84],
  ['Piston', 0xff8fd8],
  ['Solder', 0x8ecbff],
];

/** On foot against people: closer, and closer still indoors, where a step to the side is a step out of the fight. */
const CLOSE = { outside: 11, inside: 7 };
/** On foot with less health than this they run. */
const FLEE = 27;

/** Distance each character likes to fight at. */
const RANGE: Record<SuitId, number> = { marine: 14, kestrel: 9, bastion: 16, wraith: 6, gyre: 8 };

/** Shared with the room: enough to draw a bot, and to take it over if the host leaves. */
export interface BotState {
  id: string;
  name: string;
  color: number;
  /** same layout as a player's position packet */
  s: number[];
  k: number;
  d: number;
  hp: number;
  armor: number;
  charge: number;
}

interface Bot extends Body, Arms {
  id: string;
  name: string;
  color: number;
  /** the keys it is pressing */
  keys: Controls;
  yaw: number;
  pitch: number;
  hp: number;
  charge: number;
  k: number;
  d: number;
  dead: boolean;
  respawnAt: number;
  protT: number;
  hurtAt: number;
  attacker: string;
  path: THREE.Vector3[];
  repathAt: number;
  goal: THREE.Vector3;
  goalUntil: number;
  target: string;
  /** who it saw last, and when */
  foe: string;
  /** the part of its target it can see, as a share of the height */
  aimPart: number;
  sawAt: number;
  thinkAt: number;
  reactAt: number;
  lastSeen: THREE.Vector3;
  huntUntil: number;
  strafe: number;
  strafeAt: number;
  peekAt: number;
  burstEnd: number;
  restEnd: number;
  /** running for cover from a suit, and when it next looks for some */
  hiding: boolean;
  coverAt: number;
  nextShot: number;
  cd2: number;
  cdE: number;
  fortT: number;
  cloakT: number;
  salvo: number;
  salvoNext: number;
  errYaw: number;
  errPitch: number;
  errAt: number;
  suitAt: number;
  /** in a suit: on the ground or on the way there, going up, hovering to shoot, flying somewhere, or coming down on someone */
  flight: 'down' | 'climb' | 'hover' | 'travel' | 'slam';
  flyTo: number;
  flyAt: number;
  /** where it goes first to get out from under something */
  via: THREE.Vector3;
  viaUntil: number;
  /** in a suit: its goal cannot be reached on foot */
  shut: boolean;
  /** when it next slides or dashes, and when it jumps out of that slide */
  burstAt: number;
  hopAt: number;
  stuckAt: number;
  stuckPos: THREE.Vector3;
}

const UP = new THREE.Vector3(0, 1, 0);
const DIRS = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 4), 0, Math.sin((i * Math.PI) / 4)));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (cur: number, to: number, step: number) =>
  Math.abs(to - cur) <= step ? to : cur + Math.sign(to - cur) * step;

/** Spots on the loaded map. */
const spots = (list: [number, number, number][]) => list.map((p) => new THREE.Vector3(...p));
/** Where bots go on the loaded map: everywhere, and split into where mechs can and cannot stand. */
const spot = new THREE.Vector3();
let sorted: { map: MapDef; all: THREE.Vector3[]; core: THREE.Vector3[]; indoors: THREE.Vector3[]; outdoors: THREE.Vector3[]; perches: THREE.Vector3[] } | undefined;
function goals() {
  if (sorted?.map === current) return sorted;
  const all = spots(current.places);
  return (sorted = {
    map: current, all, core: spots(current.core.spots),
    indoors: all.filter((p) => !mechFits(p) && !mechOutside(p)), outdoors: all.filter(mechFits), perches: spots(current.perches).filter(mechFits),
  });
}
/** Where bots look for someone: the middle, the head and the legs, as shares of the height. */
const PARTS = [0.6, 0.92, 0.25];
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export class Bots {
  list: Bot[] = [];
  level = 1;
  /** false between rounds: bots wander but hold fire */
  fighting = true;
  private world: BotWorld;
  private now = 0;
  /** where everyone was over the last half second, oldest first */
  private seen = new Map<string, { t: number; p: THREE.Vector3 }[]>();

  constructor(world: BotWorld) {
    this.world = world;
  }

  setCount(n: number) {
    while (this.list.length > n) this.list.pop();
    for (const [name, color] of ROSTER) {
      if (this.list.length >= n) break;
      const id = 'bot-' + name.toLowerCase();
      if (this.list.some((b) => b.id === id)) continue;
      const bot = this.make(id, name, color);
      this.list.push(bot);
      this.spawn(bot);
    }
  }

  /** Takes over the bots of a host that left. */
  adopt(states: BotState[]) {
    this.list = states.map((st) => {
      const b = this.make(st.id, st.name, st.color);
      b.pos.set(st.s[0], st.s[1], st.s[2]);
      b.yaw = st.s[3];
      b.suit = SUIT_ORDER[st.s[5]] ?? 'marine';
      b.dead = (st.s[6] & 1) === 1;
      b.respawnAt = this.now + 2;
      b.suitT = st.s[9] ?? 1;
      b.held = st.s[12] ?? 0;
      Object.assign(b, { k: st.k, d: st.d, hp: st.hp, armor: st.armor, charge: st.charge });
      // The last host may have gone just as the arena changed
      if (current.onFoot && b.suit !== 'marine') this.toFoot(b);
      if (current.onFoot) b.charge = 0;
      return b;
    });
  }

  states(): BotState[] {
    const r = (v: number) => +v.toFixed(2);
    return this.list.map((b) => ({
      id: b.id,
      name: b.name,
      color: b.color,
      s: [
        r(b.pos.x),
        r(b.pos.y),
        r(b.pos.z),
        r(b.yaw),
        r(b.pitch),
        SUIT_ORDER.indexOf(b.suit),
        (b.dead ? 1 : 0) |
          (b.thrusting ? 2 : 0) |
          (b.fortT > 0 || b.protT > 0 ? 4 : 0) |
          (b.cloakT > 0 ? 8 : 0) |
          (b.protT > 0 ? 16 : 0) |
          (b.grounded ? 32 : 0) |
          (b.slideT > 0 ? 64 : 0) |
          (b.overT > 0 ? 128 : 0),
        // People count seconds here, to show they are still connected
        0,
        MOVES.indexOf(b.move),
        r(b.suitT),
        r(b.armor / (SUITS[b.suit].armor || 1)),
        r(b.reloadT),
        b.held,
        Math.round(b.hp),
      ],
      k: b.k,
      d: b.d,
      hp: Math.round(b.hp),
      armor: b.armor,
      charge: Math.round(b.charge),
    }));
  }

  reset() {
    for (const b of this.list) {
      b.k = b.d = b.charge = 0;
      this.spawn(b);
    }
  }

  /** Counts a kill made by a bot. */
  credit(id: string) {
    const b = this.list.find((x) => x.id === id);
    if (!b) return;
    b.k++;
    reward(b, 'kill');
  }

  /** Counts a suit broken by a bot. */
  broke(id: string) {
    const b = this.list.find((x) => x.id === id);
    if (b) reward(b, 'broke');
  }

  damage(id: string, harm: Harm, from: string) {
    const b = this.list.find((x) => x.id === id);
    if (!b || b.dead || b.protT > 0 || !this.fighting) return;
    if (harm.push) shove(b, harm.push, b.fortT > 0 ? FORTIFY.push : 1);
    const cut = b.fortT > 0 ? FORTIFY.damage : 1;
    b.hurtAt = this.now;
    if (from !== id) {
      b.attacker = from;
      // Being shot at from out of sight makes a bot look that way
      const a = this.world.actors().find((x) => x.id === from);
      if (a && !b.target) {
        b.lastSeen.copy(a.pos);
        b.huntUntil = this.now + 5;
        b.repathAt = 0;
      }
    }
    if (b.suit === 'bastion' && b.suitT >= 1 && b.cdE <= 0 && b.armor < SUITS.bastion.armor * 0.75) {
      b.fortT = 4;
      b.cdE = SUITS.bastion.ability.cd;
    }
    const suit = b.suit;
    const end = soak(b, harm, cut);
    if (end === 'broke') {
      this.world.suitFx(b.pos, 'break', SUITS[suit].color);
      this.toFoot(b);
      b.vel.y = 7;
      this.world.broke(from, id, suit);
    }
    if (end !== 'died') return;
    b.dead = true;
    b.hp = 0;
    b.d++;
    b.respawnAt = this.now + 3;
    this.world.killed(from, id);
  }

  update(dt: number) {
    this.now += dt;
    for (const a of this.world.actors()) {
      const list = this.seen.get(a.id) ?? this.seen.set(a.id, []).get(a.id)!;
      // Nobody moves this fast: they started again somewhere else
      if (list.length && list.at(-1)!.p.distanceTo(a.pos) > 4) list.length = 0;
      list.push({ t: this.now, p: a.pos.clone() });
      while (list[0].t < this.now - 0.5) list.shift();
    }
    for (const b of this.list) {
      if (b.dead) {
        if (this.now >= b.respawnAt) this.spawn(b);
        continue;
      }
      this.step(b, dt);
    }
  }

  /** Where someone seems to be, for a bot that sees them `late` seconds late, and how fast they seem to go. */
  private track(a: Actor, late: number): [at: THREE.Vector3, speed: THREE.Vector3] {
    const list = this.seen.get(a.id) ?? [];
    let i = list.length - 1;
    while (i > 0 && list[i].t > this.now - late) i--;
    let j = i;
    while (j > 0 && list[j].t > list[i].t - 0.1) j--;
    const speed = new THREE.Vector3();
    if (i < 1 || j === i) return [a.pos.clone(), speed];
    speed.subVectors(list[i].p, list[j].p).divideScalar(list[i].t - list[j].t);
    return [list[i].p.clone().addScaledVector(speed, this.now - list[i].t), speed];
  }

  private make(id: string, name: string, color: number): Bot {
    const v = () => new THREE.Vector3();
    return {
      ...newBody(),
      ...newArms(),
      id, name, color, keys: controls(),
      goal: v(), lastSeen: v(), via: v(), viaUntil: 0, shut: false, stuckPos: v(),
      yaw: 0, pitch: 0, hp: 100, charge: 0, k: 0, d: 0,
      dead: false, respawnAt: 0, protT: 0, hurtAt: -99, attacker: '',
      path: [], repathAt: 0, goalUntil: 0, target: '', foe: '', sawAt: -9, aimPart: 0.6, thinkAt: 0, reactAt: 0, huntUntil: 0,
      strafe: 1, strafeAt: 0, peekAt: 0, burstEnd: 0, restEnd: 0, hiding: false, coverAt: 0, nextShot: 0, cd2: 0, cdE: 0, fortT: 0, cloakT: 0,
      salvo: 0, salvoNext: 0, errYaw: 0, errPitch: 0, errAt: 0, suitAt: 0, flight: 'down', flyTo: 0, flyAt: 0, burstAt: 0, hopAt: 0, stuckAt: 0,
    };
  }

  private spawn(b: Bot) {
    this.toFoot(b);
    const others = this.world.actors().filter((a) => a.id !== b.id && !a.dead);
    const spot = pickSpawn(others.map((a) => a.pos));
    const [x, z, y = 0] = spot;
    b.pos.set(x, y, z);
    b.vel.set(0, 0, 0);
    b.yaw = lookFrom(spot);
    b.pitch = 0;
    b.hp = 100;
    b.protT = 2;
    b.dead = false;
    b.target = b.attacker = '';
    b.goalUntil = b.huntUntil = 0;
  }

  private toFoot(b: Bot) {
    b.suit = 'marine';
    b.suitT = 1;
    settle(b);
    rearm(b);
    b.armor = b.fortT = b.cloakT = b.overT = b.salvo = b.cd2 = 0;
    b.flight = 'down';
    b.cdE = rand(1, 5);
    b.path = [];
    b.suitAt = 0;
  }

  /** Whether the core still has something for this bot on foot. */
  private needs(b: Bot) {
    return current.onFoot ? b.hp < HEALTH.most : b.charge < 100;
  }

  private step(b: Bot, dt: number) {
    const now = this.now;
    const skill = SKILL[this.level];
    const def = SUITS[b.suit];
    const actors = this.world.actors();
    for (const t of ['protT', 'cd2', 'cdE', 'fortT', 'cloakT', 'overT'] as const) b[t] -= dt;
    const alone = b.suit === 'marine' && inCore(b.pos) && !actors.some((a) => a.id !== b.id && !a.dead && a.suit === 'marine' && inCore(a.pos));
    heal(b, now - b.hurtAt, alone, dt);
    if (b.suit === 'marine') {
      const enemies = actors.filter((a) => a.id !== b.id);
      charge(b, chargeRate(alone, enemies.filter((a) => !a.dead && a.suit !== 'marine').length, enemies.length) * dt);
      if (b.charge >= 100) {
        b.suitAt ||= now + rand(0.3, 2) + skill.wait * rand(0.6, 1.4);
        if (now >= b.suitAt) this.callSuit(b);
      }
    }

    suitUp(b, dt);
    tickReload(b, dt);
    const size = SIZES[b.suit];
    const heavy = heavyAt(b.pos, b.id);
    const eye = b.pos.clone().setY(b.pos.y + size.height * 0.83);
    if (now >= b.thinkAt) {
      b.thinkAt = now + 0.2;
      this.look(b, eye, actors);
    }
    const target = actors.find((a) => a.id === b.target);
    // An empty gun, or one worth filling up while nobody is about
    const rounds = roundsIn(b) / gunOf(b).mag;
    if (now >= b.nextShot && (rounds <= 0 || (!target && rounds < 0.6))) startReload(b);
    // The piercer for suits, the carbine for people and for armour that is nearly gone
    const mech = this.mechNear(b, target, actors);
    if (b.suit === 'marine') {
      const to = mech && (mech.armor01 > 0.1 || roundsIn(b, PIERCER) > 0) ? 1 : 0;
      if ((target || !mech) && swap(b, to)) b.nextShot = Math.max(b.nextShot, now + SWAP);
    }
    // On foot against a suit: shoot, then out of sight until the gun is ready again
    // unless it is on its way to the core or holding it, where it reloads on the move, or it would never get there
    const bound = now < b.goalUntil && inCore(b.goal);
    const hiding = !!mech && b.suit === 'marine' && b.charge < 100 && (b.hp < 60 || (!bound && (b.reloadT < 0.85 || roundsIn(b) <= 0)));
    if (b.hiding !== hiding) b.goalUntil = b.repathAt = b.coverAt = 0;
    b.hiding = hiding;

    // ---- aim
    let aimed = false;
    let dist = Infinity;
    let elevation = 0;
    const [there, going] = target ? this.track(target, skill.late) : [b.pos, b.vel];
    if (target) {
      const dx = there.x - eye.x;
      const dy = there.y + SIZES[target.suit].height * b.aimPart - eye.y;
      const dz = there.z - eye.z;
      const flat = Math.hypot(dx, dz);
      dist = Math.hypot(flat, dy);
      if (now >= b.errAt) {
        b.errAt = now + rand(0.25, 0.6);
        b.errYaw = rand(-skill.err, skill.err);
        b.errPitch = rand(-skill.err, skill.err) * 0.6;
      }
      elevation = Math.atan2(dy, flat);
      const off = wrap(Math.atan2(-dx, -dz) + b.errYaw - b.yaw);
      b.yaw = wrap(b.yaw + toward(0, off, skill.turn * dt));
      b.pitch = toward(b.pitch, elevation + b.errPitch, skill.turn * dt);
      aimed = Math.abs(off) < 0.12;
    }

    // ---- move
    const wish = new THREE.Vector3();
    let hop = 0;
    const c = b.keys;
    c.up = c.jump = c.fast = c.burst = false;
    c.hop = undefined;
    const flying = b.flight !== 'down';
    const hurt = b.hiding || (b.suit === 'marine' && b.hp < FLEE);
    // A Gyre with its field ready wants to be on top of people
    const want = b.suit === 'gyre' && b.cdE <= 0 ? 5 : b.suit === 'marine' && target?.suit === 'marine' ? (mechOutside(b.pos) ? CLOSE.outside : CLOSE.inside) : RANGE[b.suit];
    if (target && !hurt && (dist < want * 1.3 || flying)) {
      if (now >= b.strafeAt) {
        b.strafeAt = now + rand(0.4, 1.3);
        b.strafe = Math.random() < 0.5 ? -1 : 1;
        // Round to a suit's weak spot more often than not
        const back = this.behind(target, want);
        if (target.suit !== 'marine' && Math.random() < 0.75)
          b.strafe = Math.sign((target.pos.x - b.pos.x) * (back.z - b.pos.z) - (target.pos.z - b.pos.z) * (back.x - b.pos.x)) || 1;
        if (b.suit === 'marine' && Math.random() < 0.35) hop = 9;
      }
      const dx = (target.pos.x - b.pos.x) / (dist || 1);
      const dz = (target.pos.z - b.pos.z) / (dist || 1);
      const push = dist < want * 0.6 ? -0.7 : dist > want ? 0.7 : 0;
      wish.set(-dz * b.strafe + dx * push, 0, dx * b.strafe + dz * push).normalize();
      // Unseen, it goes round to the back
      if (b.cloakT > 0) {
        wish.copy(this.behind(target, 4.5)).sub(b.pos).setY(0);
        if (wish.lengthSq() > 1) wish.normalize();
      }
      // Turn back before a strafe goes behind a wall
      else if (b.suit !== 'marine' && b.grounded && now >= b.peekAt) {
        b.peekAt = now + 0.25;
        const there = eye.clone().addScaledVector(wish, 2.2);
        const way = target.pos.clone().setY(target.pos.y + SIZES[target.suit].height * 0.6).sub(there);
        const far = way.length();
        if (rayWorld(there, way.divideScalar(far)) < far) b.strafe *= -1;
      }
      // Get off someone else's heavy ground; stay on your own and let them come
      const mine = fields.find((f) => f.owner === b.id);
      if (heavy) wish.multiplyScalar(0.4).add(b.pos.clone().sub(heavy.p).setY(0).normalize()).normalize();
      else if (mine && Math.hypot(mine.p.x - b.pos.x, mine.p.z - b.pos.z) > FIELD.radius * 0.5) wish.multiplyScalar(0.4).add(mine.p.clone().sub(b.pos).setY(0).normalize()).normalize();
      b.path = [];
    } else {
      this.chooseGoal(b, target, hurt);
      if (now >= b.repathAt && b.ride <= 0 && b.flight !== 'travel') {
        b.repathAt = now + rand(0.9, 1.5);
        b.path = findPath(b.pos, b.goal, b.suit);
        // A way that ends short of the goal, under a roof: out to where it can take off
        b.shut = b.suit !== 'marine' && !!b.path.length && b.path.at(-1)!.distanceTo(b.goal) > 4;
        if (b.shut && rayWorld(b.pos.clone().setY(b.pos.y + size.height), UP) < 8) b.path = pathToSky(b.pos);
        // The first point is where the bot already stands
        if (b.path.length > 1) b.path.shift();
      }
      // Whatever it ran or was thrown past is done with
      const gap = (p: THREE.Vector3) => Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
      for (let i = Math.min(8, b.path.length - 1); i > 0; i--) {
        if (gap(b.path[i]) >= gap(b.path[0]) || !this.straight(b, b.path[i])) continue;
        b.path.splice(0, i);
        break;
      }
      while (b.path.length) {
        const [p, after] = b.path;
        const [px, pz] = [b.pos.x - p.x, b.pos.z - p.z];
        const near = Math.hypot(px, pz);
        // Reached, or run past at speed on the way to the one after it
        const passed = after && near < 1.6 && Math.abs(p.y - b.pos.y) < 0.6 && px * (after.x - p.x) + pz * (after.z - p.z) > 0;
        if (!passed && (near > 0.45 || p.y > b.pos.y + 0.5)) break;
        b.path.shift();
      }
      let next = b.path[0];
      if (next) {
        // At speed it steers for a point further on, when nothing is in between, and so rounds corners instead of braking
        for (const on of b.path.slice(1, 1 + Math.floor(Math.hypot(b.vel.x, b.vel.z) / 4))) {
          if (!this.straight(b, on)) break;
          next = on;
        }
        wish.set(next.x - b.pos.x, 0, next.z - b.pos.z);
        const near = wish.length();
        const rise = next.y - b.pos.y;
        if (rise > size.step && near < 1.3 + size.half) hop = Math.sqrt(2 * GRAVITY * (rise + 0.5));
        if (near > 0.01) wish.divideScalar(near);
        // Too fast for this corner
        const speed = Math.hypot(b.vel.x, b.vel.z);
        if (b.suit === 'marine' && b.grounded && speed > 7 && b.vel.x * wish.x + b.vel.z * wish.z < speed * 0.4) wish.multiplyScalar(0.6);
        if (!target || b.hiding) b.yaw = wrap(b.yaw + toward(0, wrap(Math.atan2(-wish.x, -wish.z) - b.yaw), 6 * dt));
      }
      if (!target) b.pitch = toward(b.pitch, 0, 3 * dt);
      if (now >= b.stuckAt) {
        if (next && b.flight === 'down' && b.stuckPos.distanceTo(b.pos) < 0.5) {
          hop = 9;
          b.repathAt = 0;
          b.goalUntil = 0;
        }
        b.stuckAt = now + 1.2;
        b.stuckPos.copy(b.pos);
      }
    }

    const wasRiding = b.ride > 0;
    if (b.suit === 'marine' || b.suitT < 1) this.legs(b, wish, !!target && !hurt);
    else {
      c.fast = !target;
      this.fly(b, wish, target, dist, !!heavy);
    }
    c.wish.copy(wish);
    if (hop && b.grounded) {
      c.jump = true;
      c.hop = Math.max(hop, def.jump * 0.7);
    }
    // Nobody presses anything on the way off a pad, or it would end there
    if (b.ride > 0) c.up = c.jump = c.fast = c.burst = false;
    stepBody(b, c, dt);
    if (wasRiding && b.ride <= 0) b.repathAt = 0;
    if (b.moments.includes('pad')) b.flight = 'down';
    if (b.moments.includes('slam')) this.world.slam(b.pos, b.fell, b.id);

    // ---- shoot
    if (!this.fighting || b.move === 'cruise' || b.move === 'dive') return;
    const muzzle = b.pos.clone().setY(b.pos.y + size.height * 0.76);
    const aim = (extra = 0) => {
      const p = b.pitch + extra;
      return new THREE.Vector3(-Math.sin(b.yaw) * Math.cos(p), Math.sin(p), -Math.cos(b.yaw) * Math.cos(p));
    };
    // From above, blasts are best aimed at the ground someone stands on
    const atFeet = target ? Math.atan2(target.pos.y + 0.1 - eye.y, Math.hypot(target.pos.x - eye.x, target.pos.z - eye.z)) - elevation : 0;
    /** Aimed ahead of someone who is moving, for what takes a while to get there. */
    const ahead = (kind: number, extra = 0) => {
      const d = aim(extra);
      if (!target) return d;
      const wait = (dist / PROJ[kind].speed) * skill.lead;
      return d.multiplyScalar(dist).add(spot.copy(going).setY(target.pos.y > 0.5 ? going.y : 0).multiplyScalar(wait)).normalize();
    };
    if (b.salvo > 0 && now >= b.salvoNext) {
      b.salvo--;
      b.salvoNext = now + 0.11;
      this.world.launch(muzzle, this.scatter(ahead(1, b.grounded ? 0 : atFeet), 0.035), 1, b.id);
    }
    if (!target || !aimed || now < b.reactAt) return;
    if (b.suitT < 1) return this.burst(b, muzzle, aim(), gunOf(b), dist, skill.rest);

    if (b.suit === 'wraith' && b.cdE <= 0 && dist > 14) {
      b.cloakT = 5;
      b.cdE = def.ability.cd;
    }
    // Stay hidden while closing in, and until the weak spot shows
    if (b.cloakT > 0 && (dist > 8 || (b.cloakT > 0.8 && target.suit !== 'marine' && !isBehind(target.yaw, target.pos, b.pos)))) return;
    // Best with the gun nearly empty, since it fills it
    if (b.suit === 'kestrel' && b.cdE <= 0 && roundsIn(b) < gunOf(b).mag * 0.3) this.overdrive(b);

    if (b.suit === 'gyre' && b.cdE <= 0) {
      // Worth it for two people, or for one who is right here
      const near = actors.filter((a) => a.id !== b.id && !a.dead && !a.cloaked && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < FIELD.radius && Math.abs(a.pos.y - b.pos.y) < 9);
      if (near.length > 1 || dist < FIELD.radius - 1) {
        b.cdE = def.ability.cd;
        this.world.field(groundBelow(b.pos), b.id);
      }
    }
    if (b.suit === 'marine' && !b.held && b.cdE <= 0 && dist > 7 && dist < 24) {
      b.cdE = def.ability.cd + rand(0, 6);
      stopReload(b);
      b.protT = 0;
      // Lob: aim high enough for the grenade to drop onto the target
      const lift = 0.5 * Math.asin(Math.min(1, (PROJ[2].gravity * dist) / PROJ[2].speed ** 2));
      this.world.launch(muzzle, ahead(2, lift), 2, b.id);
      return;
    }
    if (b.cd2 <= 0 && b.suit !== 'marine' && dist > 6 && !(b.suit === 'gyre' && dist > 26)) {
      b.cd2 = def.secondary.cd + rand(0, 3);
      stopReload(b);
      if (b.suit === 'kestrel') b.salvo = 4;
      else if (b.suit === 'bastion') this.world.launch(muzzle, ahead(0, b.grounded ? 0 : atFeet), 0, b.id);
      else if (b.suit === 'wraith') this.shoot(b, muzzle, aim(), SLUG);
      else this.world.launch(muzzle, ahead(3, atFeet + 0.5 * Math.asin((PROJ[3].gravity * dist) / PROJ[3].speed ** 2)), 3, b.id);
      return;
    }
    this.burst(b, muzzle, aim(), gunOf(b), dist, skill.rest);
  }

  /** Fires the weapon in bursts, with a rest after each. */
  private burst(b: Bot, muzzle: THREE.Vector3, dir: THREE.Vector3, w: Weapon, dist: number, rest: number) {
    const now = this.now;
    if (dist > w.range * 0.6) return;
    if (w.mag > 1 && now >= b.burstEnd) {
      if (now < b.restEnd) return;
      b.burstEnd = now + rand(0.5, 1.2);
      b.restEnd = b.burstEnd + rest * rand(0.6, 1.4);
    }
    if (now < b.nextShot || !canFire(b)) return;
    b.nextShot = now + 1 / w.rate + (spend(b) ? 0 : PAUSE);
    this.shoot(b, muzzle, dir, w);
  }

  /** Whether it can go straight to this point on the same floor. */
  private straight(b: Bot, to: THREE.Vector3) {
    if (Math.abs(to.y - b.pos.y) > 0.1) return false;
    return [0.25, 0.5, 0.75].every((k) => roomAt(spot.lerpVectors(b.pos, to, k).setY(to.y + 0.02), SIZES[b.suit]) && groundWithin(spot, 0.3));
  }

  /** On foot: sprints when nobody is near, slides and jumps out of it on the straights, and slides to dodge. */
  private legs(b: Bot, wish: THREE.Vector3, fighting: boolean) {
    const now = this.now;
    const c = b.keys;
    c.fast = !fighting;
    if (b.hopAt && now >= b.hopAt) {
      b.hopAt = 0;
      c.jump = b.slideT > 0;
    }
    if (now < b.burstAt || !b.grounded || wish.lengthSq() < 0.5) return;
    b.burstAt = now + rand(1.5, 5) + (this.level === 0 ? 3 : 0);
    if (fighting) c.burst = now - b.hurtAt < 1;
    else {
      // Only where the way ahead is straight, level and long
      const far = b.path[14];
      const [dx, dz] = far ? [far.x - b.pos.x, far.z - b.pos.z] : [0, 0];
      const len = Math.hypot(dx, dz);
      if (!far || Math.abs(far.y - b.pos.y) > 0.3 || len < 13 || (dx * wish.x + dz * wish.z) / len < 0.95) return;
      c.burst = true;
      b.hopAt = now + rand(0.15, 0.4);
    }
  }

  /**
   * In a suit, by the same energy as people: up out of a jump, hover while shooting, up again if there is energy left,
   * and down to recharge. With nobody in sight, across the arena to wherever it is going.
   */
  private fly(b: Bot, wish: THREE.Vector3, target: Actor | undefined, dist: number, heavy: boolean) {
    const now = this.now;
    const c = b.keys;
    if (!target) return this.travel(b, wish, heavy);
    if (b.flight === 'travel') {
      b.flight = 'hover';
      b.flyTo = b.pos.y;
    }
    if (heavy || (b.grounded && b.flight !== 'climb')) b.flight = 'down';
    const flat = Math.hypot(target.pos.x - b.pos.x, target.pos.z - b.pos.z);
    // Sideways out of the line of fire, or for a Wraith, in close
    if (now >= b.burstAt && b.energy > 45 && b.suitT >= 1) {
      const dodge = now - b.hurtAt < 0.6;
      const lunge = b.suit === 'wraith' && dist > 9 && dist < 40;
      if (dodge || lunge) {
        b.burstAt = now + rand(1.2, 3) + (2 - this.level) * 0.8;
        if (lunge) wish.set(target.pos.x - b.pos.x, 0, target.pos.z - b.pos.z).normalize();
        c.burst = wish.lengthSq() > 0.5;
      }
    }
    if (b.flight === 'down') {
      if (b.flying) return this.drop(b, wish);
      if (!b.grounded || heavy || now < b.flyAt || b.energy < 85 || dist > 60) return;
      // No room to climb under a roof
      if (rayWorld(b.pos.clone().setY(b.pos.y + SIZES[b.suit].height), UP) < 6) return;
      b.flight = 'climb';
      b.flyTo = Math.min(current.ceiling - 4, Math.max(target.pos.y, b.pos.y) + (b.suit === 'bastion' ? rand(9, 13) : rand(4, 11)));
      c.jump = true;
    }
    if (b.flight === 'climb') {
      c.up = true;
      if (b.pos.y >= b.flyTo || (b.vel.y <= 0 && b.flying && b.airT > 1)) b.flight = 'hover';
    } else if (b.flight === 'hover') {
      if (!b.flying || b.energy < 12) {
        b.flight = 'down';
        b.flyAt = now + rand(0.5, 2);
      } else if (b.suit === 'bastion' && target.pos.y < b.pos.y - 6 && flat < 11 && now >= b.burstAt) b.flight = 'slam';
      else if (b.pos.y < b.flyTo - 4 && b.energy > 45) b.flight = 'climb';
    } else if (b.flight === 'slam') {
      // Feet first onto whoever is below
      if (!b.flying || b.pos.y < target.pos.y + 1) b.flight = 'down';
      c.fast = true;
      c.look.copy(target.pos).sub(b.pos).normalize();
      b.burstAt = now + rand(4, 8);
    }
  }

  private overdrive(b: Bot) {
    b.overT = 4;
    b.cdE = SUITS.kestrel.ability.cd;
    refill(b);
  }

  /** Cuts the thrusters. Holding a direction would make it a dash. */
  private drop(b: Bot, wish: THREE.Vector3) {
    wish.set(0, 0, 0);
    b.keys.fast = false;
    b.keys.burst = true;
  }

  /** Flies when the goal is far or high up: up over whatever is in the way, across flat out, and down onto it. */
  private travel(b: Bot, wish: THREE.Vector3, heavy: boolean) {
    const now = this.now;
    const c = b.keys;
    const f = SUITS[b.suit].fly!;
    const way = new THREE.Vector3(b.goal.x - b.pos.x, 0, b.goal.z - b.pos.z);
    const far = way.length();
    if (far > 0.01) way.divideScalar(far);
    const tall = SIZES[b.suit].height;
    if (b.flight !== 'travel') {
      b.flight = 'down';
      if (b.flying) return this.drop(b, wish);
      if (heavy || b.ride > 0 || !b.grounded || now < b.flyAt || b.energy < 90) return;
      if (!b.shut && far < 25 && b.goal.y - b.pos.y < 4) return;
      if (rayWorld(b.pos.clone().setY(b.pos.y + tall), UP) < 8) {
        b.flyAt = now + 0.3;
        return;
      }
      b.flight = 'travel';
      b.flyTo = Math.min(current.ceiling - 4, Math.max(b.goal.y + 3, b.pos.y + 8));
      c.jump = true;
      return;
    }
    if (b.grounded || heavy || (b.airT > 1 && !b.flying && !b.cut)) {
      // Landed or worn out: look around before the next flight
      b.flight = 'down';
      b.flyAt = now + rand(1, 3);
      return;
    }
    c.fast = false;
    b.yaw = wrap(b.yaw + toward(0, wrap(Math.atan2(-way.x, -way.z) - b.yaw), 0.1));
    const speed = Math.hypot(b.vel.x, b.vel.z);
    const over = b.pos.y - b.goal.y;
    if (far < 4 && over > 0.3) {
      // Coming down on it
      wish.copy(way).multiplyScalar(Math.min(0.9, far / 4));
      if (b.flying && far < 2 && speed < 5) this.drop(b, wish);
      return;
    }
    // Look ahead at head height and just under the feet, on both sides of the body
    const half = SIZES[b.suit].half;
    let ahead = Infinity;
    for (const h of [tall * 0.8, -0.5])
      for (const s of [half, -half]) ahead = Math.min(ahead, rayWorld(new THREE.Vector3(b.pos.x - way.z * s, Math.max(0.1, b.pos.y + h), b.pos.z + way.x * s), way));
    const stop = (speed * speed) / (2 * f.turn) + 3;
    const blocked = ahead < Math.min(12 + stop, far);
    if (blocked) b.flyTo = Math.min(current.ceiling - 4, Math.max(b.flyTo, b.pos.y + 3));
    const low = b.pos.y < b.flyTo - 0.3;
    if (low) c.up = true;
    const head = b.pos.clone().setY(b.pos.y + tall);
    if (low && b.vel.y < 1 && rayWorld(head, UP) < 1.5) {
      // Under something: out sideways to the nearest open air
      const out = [2, 4, 7, 11].flatMap((r) => DIRS.map((d) => ({ r, d }))).find(({ r, d }) => rayWorld(head.clone().setY(head.y - 0.5), d) > r + half && rayWorld(head.clone().addScaledVector(d, r), UP) > b.flyTo - b.pos.y);
      if (out) b.via.copy(b.pos).addScaledVector(out.d, out.r + half);
      b.viaUntil = now + 1.5;
    }
    if (now < b.viaUntil) {
      wish.copy(b.via).sub(b.pos).setY(0).clampLength(0, 0.95);
      return;
    }
    if (blocked) {
      // Too close to climb over from here: back off a little
      if (ahead < half + 1.5) wish.copy(way).multiplyScalar(-0.5);
      else wish.copy(way).multiplyScalar(Math.min(0.9, Math.max(0.05, (ahead - half - 2) / 14)));
    } else if (far > stop + 5 && b.flying && b.pos.y > b.flyTo - 4) {
      c.fast = true;
      wish.copy(way);
      c.look.copy(way).setY(Math.max(-0.25, Math.min(0.5, (b.flyTo - b.pos.y) / 8))).normalize();
      c.up = false;
    } else wish.copy(way).multiplyScalar(Math.min(0.95, Math.max(0.1, far / (f.hover * 1.2))));
  }

  /** Picks the most pressing enemy in sight. */
  private look(b: Bot, eye: THREE.Vector3, actors: Actor[]) {
    let best = '';
    let bestScore = Infinity;
    const d = new THREE.Vector3();
    for (const a of actors) {
      if (!this.fighting || a.id === b.id || a.dead || a.protected) continue;
      const dist = d.copy(a.pos).setY(a.pos.y + SIZES[a.suit].height * 0.6).distanceTo(eye);
      if (dist > 75 || (a.cloaked && dist > (b.suit === 'kestrel' ? SPOT : 6))) continue;
      const part = PARTS.find((h) => {
        d.copy(a.pos).setY(a.pos.y + SIZES[a.suit].height * h).sub(eye);
        const far = d.length();
        return rayWorld(eye, d.divideScalar(far || 1)) >= far;
      });
      if (!part) continue;
      // Suits look for suits, unless someone on foot is a good deal nearer
      const equal = b.suit !== 'marine' && a.suit !== 'marine' ? 6 : 0;
      const open = a.suit !== 'marine' && isBehind(a.yaw, a.pos, b.pos) ? 12 : 0;
      const score = dist - equal - open - (a.id === b.target ? 8 : 0) - (a.id === b.attacker ? 10 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = a.id;
        b.aimPart = part;
      }
    }
    // Someone who was only out of sight for a moment is no surprise
    const known = best === b.foe && this.now - b.sawAt < 2.5;
    if (best && best !== b.target) b.reactAt = this.now + SKILL[this.level].react * rand(0.7, 1.3) * (known ? 0.25 : 1);
    b.target = best;
    if (best) {
      b.foe = best;
      b.sawAt = this.now;
      b.lastSeen.copy(actors.find((a) => a.id === best)!.pos);
      b.huntUntil = this.now + 6;
    } else if (b.suit !== 'marine') {
      // Suits hear each other through a wall or two
      const near = actors.find((a) => this.fighting && a.id !== b.id && !a.dead && !a.cloaked && a.suit !== 'marine' && a.pos.distanceTo(b.pos) < 30);
      if (near) {
        b.lastSeen.copy(near.pos);
        b.huntUntil = this.now + 2;
      }
    }
  }

  /** The suit a bot on foot is dealing with: the one it sees, or one that shot at it or was seen a moment ago. */
  private mechNear(b: Bot, target: Actor | undefined, actors: Actor[]) {
    if (target) return target.suit === 'marine' ? undefined : target;
    if (this.now >= b.huntUntil) return;
    return actors.filter((a) => a.id !== b.id && !a.dead && a.suit !== 'marine' && a.pos.distanceTo(b.lastSeen) < 12)[0];
  }

  /** A spot this far behind someone. */
  private behind(a: Actor, far: number) {
    return new THREE.Vector3(a.pos.x + Math.sin(a.yaw) * far, a.pos.y, a.pos.z + Math.cos(a.yaw) * far);
  }

  /** The nearest place to stand that `from` cannot see, within a short run. */
  private cover(b: Bot, from: THREE.Vector3) {
    const eye = from.clone().setY(from.y + 2.5);
    for (const r of [3, 6, 9, 13]) {
      const turn = rand(0, 1);
      for (let i = 0; i < 10; i++) {
        const a = ((i + turn) / 10) * Math.PI * 2;
        const p = new THREE.Vector3(b.pos.x + Math.cos(a) * r, b.pos.y, b.pos.z + Math.sin(a) * r);
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) > current.half - 1 || !roomAt(p) || !groundWithin(p, 0.6)) continue;
        const way = p.clone().setY(p.y + 1.1).sub(eye);
        const far = way.length();
        if (rayWorld(eye, way.divideScalar(far)) < far - 0.3) return p;
      }
    }
  }

  private chooseGoal(b: Bot, target: Actor | undefined, hurt: boolean) {
    if (b.hiding && this.now >= b.coverAt) {
      b.coverAt = this.now + 1;
      const spot = this.cover(b, target?.pos ?? b.lastSeen);
      // Stay where it is when that works
      const seen = !!target;
      if (spot && (seen || this.now >= b.goalUntil)) {
        b.goal.copy(seen ? spot : b.pos);
        b.goalUntil = this.now + 3;
        b.repathAt = 0;
        return;
      }
    }
    if (hurt && this.now < b.huntUntil) {
      if (this.now < b.goalUntil) return;
      // Mechs cannot follow indoors, so the nearest way in is the best way out. From people, the place furthest from them
      const mech = this.world.actors().some((a) => a.suit !== 'marine' && (a.id === b.target || a.id === b.attacker));
      const inside = goals().indoors;
      const score = (p: THREE.Vector3) => (mech && inside.length ? p.distanceTo(b.pos) - p.distanceTo(b.lastSeen) * 0.5 : -p.distanceTo(b.lastSeen));
      b.goal.copy((mech && inside.length ? inside : goals().all).reduce((x, y) => (score(y) < score(x) ? y : x)));
      b.goalUntil = this.now + 4;
      b.repathAt = 0;
      return;
    }
    // On the way to the core or holding it: keep at it while shooting, or nobody would ever get there
    // Nor would a full charge be used by someone chasing people through a building
    if (b.suit === 'marine' && this.now < b.goalUntil && (this.needs(b) ? inCore(b.goal) : !current.onFoot && mechFits(b.goal))) return;
    if (target || this.now < b.huntUntil) {
      b.goal.copy(target && target.suit !== 'marine' ? this.behind(target, RANGE[b.suit] * 0.6) : target ? target.pos : b.lastSeen);
      b.goalUntil = 0;
      if (!target && b.goal.distanceTo(b.pos) < 2) b.huntUntil = 0;
      return;
    }
    const arrived = Math.hypot(b.goal.x - b.pos.x, b.goal.z - b.pos.z) < 1.5;
    const holding = arrived && b.suit === 'marine' && inCore(b.pos) && this.needs(b);
    if (this.now < b.goalUntil && (!arrived || holding)) return;
    const { all, core, indoors, outdoors, perches } = goals();
    // Suits are seen and heard from far off, so they go looking for each other
    const others = this.world.actors().filter((a) => a.id !== b.id && !a.dead && !a.cloaked && a.suit !== 'marine');
    if (b.suit !== 'marine' && others.length && outdoors.length && Math.random() < 0.8) {
      const near = others.reduce((x, y) => (y.pos.distanceTo(b.pos) < x.pos.distanceTo(b.pos) ? y : x)).pos;
      b.goal.copy(outdoors.reduce((x, y) => (y.distanceTo(near) < x.distanceTo(near) ? y : x)));
      b.goalUntil = this.now + 4;
      b.repathAt = 0;
      return;
    }
    // With nearly everyone else in a suit, one of its own comes soon: wait for it indoors, not out in the open core
    const enemies = this.world.actors().filter((a) => a.id !== b.id);
    const shy = b.suit === 'marine' && b.charge < 100 && indoors.length > 0 && enemies.filter((a) => a.suit !== 'marine').length > enemies.length * 0.7;
    if (shy) b.goal.copy([pick(indoors), pick(indoors), pick(indoors)].reduce((x, y) => (y.distanceTo(b.pos) < x.distanceTo(b.pos) ? y : x)));
    else b.goal.copy(pick(b.suit === 'marine' ? (Math.random() < (current.onFoot && !this.needs(b) ? 0 : 0.75) ? core : all) : b.suit !== 'bastion' && perches.length && Math.random() < 0.4 ? perches : outdoors));
    b.goalUntil = this.now + 14;
    b.repathAt = 0;
  }

  private callSuit(b: Bot) {
    const id = pick(CALLABLE);
    const spot = fitNear(b.pos, SIZES[id]);
    if (!spot || !mechOutside(spot)) {
      // Not in here: go outside and try again
      b.suitAt = this.now + 0.5;
      if (this.now >= b.goalUntil || inCore(b.goal)) {
        b.goal.copy(pick(goals().outdoors));
        b.goalUntil = this.now + 8;
        b.repathAt = 0;
      }
      return;
    }
    b.pos.copy(spot);
    b.hiding = false;
    b.suit = id;
    b.suitT = b.armor = 0;
    stopReload(b);
    b.charge = 0;
    b.suitAt = 0;
    b.energy = 100;
    b.cd2 = rand(0.5, 2);
    b.cdE = rand(0, 3);
    this.world.suitFx(b.pos, 'drop', SUITS[id].color);
  }

  private scatter(d: THREE.Vector3, spread: number) {
    d.x += rand(-spread, spread);
    d.y += rand(-spread, spread);
    d.z += rand(-spread, spread);
    return d.normalize();
  }

  private shoot(b: Bot, muzzle: THREE.Vector3, dir: THREE.Vector3, w: Weapon) {
    b.protT = b.cloakT = 0;
    const ends: THREE.Vector3[] = [];
    const actors = this.world.actors();
    const dealt = new Map<string, [pellets: number, heads: number]>();
    for (let i = 0; i < w.pellets; i++) {
      const d = pelletDir(dir, w, i);
      const hit = this.world.ray(muzzle, d, w.range, b.id);
      ends.push(muzzle.clone().addScaledVector(d, hit.t));
      const a = hit.id && actors.find((x) => x.id === hit.id);
      if (!a) continue;
      const [pellets, heads] = dealt.get(a.id) ?? [0, 0];
      dealt.set(a.id, [pellets + 1, heads + (isHead(a, ends[i].y) ? 1 : 0)]);
    }
    this.world.shot(muzzle, ends, w, b.id);
    for (const [id, [pellets, heads]] of dealt) {
      const a = actors.find((x) => x.id === id)!;
      const harm = shotHarm(w, pellets, isBehind(a.yaw, a.pos, b.pos), heads);
      charge(b, worth(harm, a.suit, 1) * CHARGE.damage);
      this.world.hurt(id, harm, b.id);
    }
  }
}
