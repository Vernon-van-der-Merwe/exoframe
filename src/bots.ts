import * as THREE from 'three';
import { CALLABLE, GAUNTLETS, PROJ, SLUG, SUIT_UP, SUITS, SUIT_ORDER, type SuitId, type Weapon } from './suits.ts';
import { GRAVITY, current, inCore, launch, moveAndCollide, padAt, pickSpawn, rayWorld, STEP_UP } from './world.ts';
import { MOVES } from './moves.ts';
import { findPath } from './nav.ts';
import { FIELD, fields, groundBelow, heavyAt, pelletDir } from './rules.ts';

/** Computer-controlled fighters. They run on the room host only and play by the same rules as people. */

export interface Actor {
  id: string;
  pos: THREE.Vector3;
  dead: boolean;
  protected: boolean;
  cloaked: boolean;
}

/** What bots need from the game around them. */
export interface BotWorld {
  /** everyone in the arena, bots included */
  actors(): Actor[];
  /** first thing a shot hits; `id` is set when that is a fighter */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number, skip: string): { t: number; id?: string };
  hurt(id: string, dmg: number, from: string): void;
  shot(o: THREE.Vector3, ends: THREE.Vector3[], w: Weapon, by: string): void;
  launch(o: THREE.Vector3, d: THREE.Vector3, kind: number, owner: string): void;
  /** sets off heavy ground at `p` */
  field(p: THREE.Vector3, owner: string): void;
  suitFx(p: THREE.Vector3, kind: 'drop' | 'break', color: number): void;
  killed(killer: string, victim: string): void;
}

export const LEVELS = ['Easy', 'Normal', 'Hard'];
/** Reaction time (s), aim error (radians), turn speed (radians/s) and rest between bursts (s). */
const SKILL = [
  { react: 0.9, err: 0.1, turn: 3.5, rest: 1 },
  { react: 0.5, err: 0.06, turn: 6, rest: 0.6 },
  { react: 0.25, err: 0.03, turn: 10, rest: 0.3 },
];

const ROSTER: [string, number][] = [
  ['Rivet', 0xff5d73],
  ['Gasket', 0xffd166],
  ['Sprocket', 0x3ddc84],
  ['Piston', 0xff8fd8],
  ['Solder', 0x8ecbff],
];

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

interface Bot {
  id: string;
  name: string;
  color: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  suit: SuitId;
  /** how much of the suit is on, 0 to 1 */
  suitT: number;
  hp: number;
  armor: number;
  charge: number;
  energy: number;
  k: number;
  d: number;
  dead: boolean;
  respawnAt: number;
  protT: number;
  hurtAt: number;
  attacker: string;
  grounded: boolean;
  thrusting: boolean;
  path: THREE.Vector3[];
  repathAt: number;
  goal: THREE.Vector3;
  goalUntil: number;
  target: string;
  thinkAt: number;
  reactAt: number;
  lastSeen: THREE.Vector3;
  huntUntil: number;
  strafe: number;
  strafeAt: number;
  burstEnd: number;
  restEnd: number;
  nextShot: number;
  cd2: number;
  cdE: number;
  fortT: number;
  cloakT: number;
  overT: number;
  /** seconds left of being thrown by a blast */
  thrown: number;
  /** seconds left of flying off a launch pad */
  ride: number;
  salvo: number;
  salvoNext: number;
  errYaw: number;
  errPitch: number;
  errAt: number;
  suitAt: number;
  /** Kestrel: on the ground, going up, hovering to shoot, or flying somewhere */
  flight: 'down' | 'climb' | 'hover' | 'travel';
  flyTo: number;
  flyAt: number;
  stuckAt: number;
  stuckPos: THREE.Vector3;
}

const UP = new THREE.Vector3(0, 1, 0);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (cur: number, to: number, step: number) =>
  Math.abs(to - cur) <= step ? to : cur + Math.sign(to - cur) * step;

/** Spots on the loaded map. */
const spots = (list: [number, number, number][]) => list.map((p) => new THREE.Vector3(...p));
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export class Bots {
  list: Bot[] = [];
  level = 1;
  /** false between rounds: bots wander but hold fire */
  fighting = true;
  private world: BotWorld;
  private now = 0;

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
      Object.assign(b, { k: st.k, d: st.d, hp: st.hp, armor: st.armor, charge: st.charge });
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
          (b.overT > 0 ? 128 : 0),
        // People count seconds here, to show they are still connected
        0,
        MOVES.indexOf(b.ride > 0 ? 'ride' : 'none'),
        r(b.suitT),
        r(b.armor / (SUITS[b.suit].armor || 1)),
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
    this.addCharge(b, 35);
  }

  damage(id: string, dmg: number, from: string, push?: THREE.Vector3) {
    const b = this.list.find((x) => x.id === id);
    if (!b || b.dead || b.protT > 0 || !this.fighting) return;
    if (push) {
      const mul = b.fortT > 0 ? 0.4 : 1;
      b.vel.set(b.vel.x + push.x * mul, Math.max(0, b.vel.y) + push.y * mul, b.vel.z + push.z * mul);
      b.grounded = false;
      b.thrown = 0.45;
      b.ride = 0;
    }
    if (b.fortT > 0) dmg = Math.round(dmg * 0.4);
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
    if (b.suit === 'bastion' && b.cdE <= 0 && b.armor < SUITS.bastion.armor * 0.75) {
      b.fortT = 4;
      b.cdE = SUITS.bastion.ability.cd;
    }
    if (b.suitT < 1) {
      // Half in a suit: what the pieces so far do not stop goes through
      const stopped = Math.min(b.armor, dmg);
      b.armor -= stopped;
      dmg -= stopped;
    } else if (b.suit !== 'marine') {
      b.armor -= dmg;
      if (b.armor <= 0) {
        this.world.suitFx(b.pos, 'break', SUITS[b.suit].color);
        this.toFoot(b);
        b.vel.y = 7;
      }
      return;
    }
    b.hp -= dmg;
    if (b.hp > 0) return;
    b.dead = true;
    b.hp = 0;
    b.d++;
    b.respawnAt = this.now + 3;
    this.world.killed(from, id);
  }

  update(dt: number) {
    this.now += dt;
    for (const b of this.list) {
      if (b.dead) {
        if (this.now >= b.respawnAt) this.spawn(b);
        continue;
      }
      this.step(b, dt);
    }
  }

  private make(id: string, name: string, color: number): Bot {
    const v = () => new THREE.Vector3();
    return {
      id, name, color,
      pos: v(), vel: v(), goal: v(), lastSeen: v(), stuckPos: v(),
      yaw: 0, pitch: 0, suit: 'marine', suitT: 1, hp: 100, armor: 0, charge: 0, energy: 100, k: 0, d: 0,
      dead: false, respawnAt: 0, protT: 0, hurtAt: -99, attacker: '', grounded: false, thrusting: false,
      path: [], repathAt: 0, goalUntil: 0, target: '', thinkAt: 0, reactAt: 0, huntUntil: 0,
      strafe: 1, strafeAt: 0, burstEnd: 0, restEnd: 0, nextShot: 0, cd2: 0, cdE: 0, fortT: 0, cloakT: 0, overT: 0, thrown: 0, ride: 0,
      salvo: 0, salvoNext: 0, errYaw: 0, errPitch: 0, errAt: 0, suitAt: 0, flight: 'down', flyTo: 0, flyAt: 0, stuckAt: 0,
    };
  }

  private spawn(b: Bot) {
    this.toFoot(b);
    const others = this.world.actors().filter((a) => a.id !== b.id && !a.dead);
    const [x, z] = pickSpawn(others.map((a) => a.pos));
    b.pos.set(x, 0, z);
    b.vel.set(0, 0, 0);
    b.yaw = Math.atan2(x, z);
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
    b.ride = b.armor = b.fortT = b.cloakT = b.overT = b.salvo = b.cd2 = 0;
    b.flight = 'down';
    b.cdE = rand(1, 5);
    b.path = [];
    b.suitAt = 0;
  }

  private addCharge(b: Bot, amount: number) {
    if (b.suit === 'marine') b.charge = Math.min(100, b.charge + amount);
  }

  private step(b: Bot, dt: number) {
    const now = this.now;
    const skill = SKILL[this.level];
    const def = SUITS[b.suit];
    const actors = this.world.actors();
    for (const t of ['protT', 'cd2', 'cdE', 'fortT', 'cloakT', 'overT', 'thrown', 'ride'] as const) b[t] -= dt;
    if (now - b.hurtAt > 5) b.hp = Math.min(100, b.hp + 15 * dt);
    if (b.suit === 'marine') {
      const alone = inCore(b.pos) && !actors.some((a) => a.id !== b.id && !a.dead && inCore(a.pos));
      this.addCharge(b, (alone ? 9 : 1) * dt);
      if (b.charge >= 100) {
        b.suitAt ||= now + rand(0.3, 2);
        if (now >= b.suitAt) this.callSuit(b);
      }
    }

    if (b.suitT < 1) {
      const on = Math.min(dt / SUIT_UP, 1 - b.suitT);
      b.suitT += on;
      b.armor += def.armor * on;
      if (b.suitT > 0.9999) b.suitT = 1;
    }

    const heavy = heavyAt(b.pos, b.id);
    const eye = b.pos.clone().setY(b.pos.y + 1.5);
    if (now >= b.thinkAt) {
      b.thinkAt = now + 0.2;
      this.look(b, eye, actors);
    }
    const target = actors.find((a) => a.id === b.target);

    // ---- aim
    let aimed = false;
    let dist = Infinity;
    let elevation = 0;
    if (target) {
      const dx = target.pos.x - eye.x;
      const dy = target.pos.y + 1.1 - eye.y;
      const dz = target.pos.z - eye.z;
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
    const flying = b.flight !== 'down';
    const hurt = b.suit === 'marine' && b.hp < 35;
    const want = RANGE[b.suit];
    if (target && !hurt && (dist < want * 1.3 || flying)) {
      if (now >= b.strafeAt) {
        b.strafeAt = now + rand(0.4, 1.3);
        b.strafe = Math.random() < 0.5 ? -1 : 1;
        if (b.suit === 'marine' && Math.random() < 0.35) hop = 9;
      }
      const dx = (target.pos.x - b.pos.x) / (dist || 1);
      const dz = (target.pos.z - b.pos.z) / (dist || 1);
      const push = dist < want * 0.6 ? -0.7 : dist > want ? 0.7 : 0;
      wish.set(-dz * b.strafe + dx * push, 0, dx * b.strafe + dz * push).normalize();
      // Get off someone else's heavy ground; stay on your own and let them come
      const mine = fields.find((f) => f.owner === b.id);
      if (heavy) wish.multiplyScalar(0.4).add(b.pos.clone().sub(heavy.p).setY(0).normalize()).normalize();
      else if (mine && Math.hypot(mine.p.x - b.pos.x, mine.p.z - b.pos.z) > FIELD.radius * 0.5) wish.multiplyScalar(0.4).add(mine.p.clone().sub(b.pos).setY(0).normalize()).normalize();
      b.path = [];
    } else {
      this.chooseGoal(b, target, hurt);
      if (now >= b.repathAt && b.ride <= 0) {
        b.repathAt = now + rand(0.9, 1.5);
        b.path = findPath(b.pos, b.goal);
        // The first point is where the bot already stands
        if (b.path.length > 1) b.path.shift();
      }
      while (b.path.length) {
        const p = b.path[0];
        if (Math.hypot(p.x - b.pos.x, p.z - b.pos.z) > 0.45 || p.y > b.pos.y + 0.5) break;
        b.path.shift();
      }
      const next = b.path[0];
      if (next) {
        wish.set(next.x - b.pos.x, 0, next.z - b.pos.z);
        const near = wish.length();
        const rise = next.y - b.pos.y;
        if (rise > STEP_UP && near < 1.7) hop = Math.sqrt(2 * GRAVITY * (rise + 0.5));
        if (near > 0.01) wish.divideScalar(near);
        if (!target) b.yaw = wrap(b.yaw + toward(0, wrap(Math.atan2(-wish.x, -wish.z) - b.yaw), 6 * dt));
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

    const running = !target && def.sprint > 0 && b.suit !== 'kestrel';
    b.thrusting = false;
    let boost = 1;
    if (b.suit === 'kestrel') {
      if (target && b.flight === 'travel') {
        b.flight = 'hover';
        b.flyTo = b.pos.y;
      }
      if (target) this.fly(b, target, dist, !!heavy, dt);
      else boost = this.travel(b, wish, !!heavy, dt) ? def.sprint : 1;
      if (target && b.thrusting) boost = def.sprint;
    }
    const speed = def.speed * (running ? def.sprint : boost) * (b.overT > 0 ? 1.3 : 1) * (heavy ? FIELD.speed : 1);
    const accel = b.ride > 0 ? 0 : (b.grounded ? 70 : def.airAccel) * (b.thrown > 0 ? 0.2 : 1) * dt;
    b.vel.x = toward(b.vel.x, wish.x * speed, accel);
    b.vel.z = toward(b.vel.z, wish.z * speed, accel);
    if (b.flight === 'climb' || (b.flight === 'travel' && b.thrusting && b.pos.y < b.flyTo)) b.vel.y = Math.min(def.liftMax, b.vel.y + (def.lift - GRAVITY) * dt);
    else b.vel.y -= GRAVITY * (heavy && b.ride <= 0 ? FIELD.gravity : 1) * dt;
    if (hop && b.grounded) b.vel.y = hop;

    if (b.flight === 'hover') b.vel.y = Math.max(b.vel.y, -1.5);
    if (def.lift && !heavy && b.ride <= 0) b.vel.y = Math.max(b.vel.y, -9);
    b.grounded = moveAndCollide(b.pos, b.vel, dt);
    if (b.grounded) {
      if (b.ride > 0) b.repathAt = 0;
      b.ride = 0;
      const pad = padAt(b.pos);
      if (pad) {
        b.ride = launch(pad, b.pos, b.vel, dt);
        b.grounded = false;
        b.flight = 'down';
      }
    }

    // ---- shoot
    if (!this.fighting || b.thrusting) return;
    const muzzle = b.pos.clone().setY(b.pos.y + 1.4);
    const aim = (extra = 0) => {
      const p = b.pitch + extra;
      return new THREE.Vector3(-Math.sin(b.yaw) * Math.cos(p), Math.sin(p), -Math.cos(b.yaw) * Math.cos(p));
    };
    // From above, blasts are best aimed at the ground someone stands on
    const atFeet = target ? Math.atan2(target.pos.y + 0.1 - eye.y, Math.hypot(target.pos.x - eye.x, target.pos.z - eye.z)) - elevation : 0;
    if (b.salvo > 0 && now >= b.salvoNext) {
      b.salvo--;
      b.salvoNext = now + 0.11;
      this.world.launch(muzzle, this.scatter(aim(b.grounded ? 0 : atFeet), 0.035), 1, b.id);
    }
    if (!target || !aimed || now < b.reactAt) return;
    if (b.suitT < 1) return this.burst(b, muzzle, aim(), b.suitT < GAUNTLETS ? SUITS.marine.weapon : def.weapon, dist, skill.rest);

    if (b.suit === 'wraith' && b.cdE <= 0 && dist > 14) {
      b.cloakT = 5;
      b.cdE = def.ability.cd;
    }
    // Stay hidden while closing in
    if (b.cloakT > 0 && dist > 8) return;

    if (b.suit === 'gyre' && b.cdE <= 0) {
      // Worth it for two people, or for one who is right here
      const near = actors.filter((a) => a.id !== b.id && !a.dead && !a.cloaked && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < FIELD.radius && Math.abs(a.pos.y - b.pos.y) < 9);
      if (near.length > 1 || dist < FIELD.radius - 1) {
        b.cdE = def.ability.cd;
        this.world.field(groundBelow(b.pos), b.id);
      }
    }
    if (b.suit === 'marine' && b.cdE <= 0 && dist > 7 && dist < 24) {
      b.cdE = def.ability.cd + rand(0, 6);
      b.protT = 0;
      // Lob: aim high enough for the grenade to drop onto the target
      const lift = 0.5 * Math.asin(Math.min(1, (PROJ[2].gravity * dist) / PROJ[2].speed ** 2));
      this.world.launch(muzzle, aim(lift), 2, b.id);
      return;
    }
    if (b.cd2 <= 0 && b.suit !== 'marine' && dist > 6 && !(b.suit === 'gyre' && dist > 26)) {
      b.cd2 = def.secondary.cd + rand(0, 3);
      if (b.suit === 'kestrel') b.salvo = 4;
      else if (b.suit === 'bastion') this.world.launch(muzzle, aim(), 0, b.id);
      else if (b.suit === 'wraith') this.shoot(b, muzzle, aim(), SLUG);
      else this.world.launch(muzzle, aim(atFeet + 0.5 * Math.asin((PROJ[3].gravity * dist) / PROJ[3].speed ** 2)), 3, b.id);
      return;
    }
    this.burst(b, muzzle, aim(), def.weapon, dist, skill.rest);
  }

  /** Fires the weapon in bursts, with a rest after each. */
  private burst(b: Bot, muzzle: THREE.Vector3, dir: THREE.Vector3, w: Weapon, dist: number, rest: number) {
    const now = this.now;
    if (dist > w.range * 0.6) return;
    if (now >= b.burstEnd) {
      if (now < b.restEnd) return;
      b.burstEnd = now + rand(0.5, 1.2);
      b.restEnd = b.burstEnd + rest * rand(0.6, 1.4);
    }
    if (now < b.nextShot) return;
    b.nextShot = now + 1 / w.rate;
    this.shoot(b, muzzle, dir, w);
  }

  /**
   * Kestrel bots fly by the same energy rules as people: climb hard with the afterburner on, hover while shooting,
   * climb again if there is energy left, and come down to recharge.
   */
  private fly(b: Bot, target: Actor | undefined, dist: number, heavy: boolean, dt: number) {
    const now = this.now;
    if (b.grounded && b.flight !== 'climb') b.flight = 'down';
    if (heavy || (b.energy <= 0 && b.overT <= 0)) b.flight = 'down';
    if (b.flight === 'down') {
      if (b.grounded) b.energy = Math.min(100, b.energy + SUITS.kestrel.regen * dt);
      if (!b.grounded || heavy || !target || now < b.flyAt || b.energy < 80 || dist > 45) return;
      // No room to climb under a roof
      if (rayWorld(b.pos.clone().setY(b.pos.y + 1.8), UP) < 6) return;
      b.flight = 'climb';
      b.flyTo = Math.max(target.pos.y, b.pos.y) + rand(4, 11);
      if (b.cdE <= 0) {
        b.overT = 4;
        b.energy = 100;
        b.cdE = SUITS.kestrel.ability.cd;
      }
    }
    if (b.flight === 'climb') {
      b.thrusting = true;
      b.energy -= (SUITS.kestrel.liftCost + 16) * dt;
      if (b.pos.y >= b.flyTo || (b.vel.y <= 0 && !b.grounded)) b.flight = 'hover';
    } else {
      b.energy -= 14 * dt;
      if (!target) b.flight = 'down';
      else if (b.pos.y < b.flyTo - 4 && b.energy > 45) b.flight = 'climb';
    }
    if (b.overT > 0) b.energy = 100;
    if (b.flight === 'down') b.flyAt = now + rand(0.5, 2);
  }

  /**
   * Kestrel bots with nobody in sight fly to where they are going when it is far or high up: up over whatever is in the
   * way, across with the afterburner, and down onto it. Returns whether the afterburner is on.
   */
  private travel(b: Bot, wish: THREE.Vector3, heavy: boolean, dt: number): boolean {
    const now = this.now;
    if (b.grounded) b.energy = Math.min(100, b.energy + SUITS.kestrel.regen * dt);
    const way = new THREE.Vector3(b.goal.x - b.pos.x, 0, b.goal.z - b.pos.z);
    const far = way.length();
    if (far > 0.01) way.divideScalar(far);
    if (b.flight !== 'travel') {
      b.flight = 'down';
      if (heavy || b.ride > 0 || !b.grounded || now < b.flyAt || b.energy < 90) return false;
      if (far < 20 && b.goal.y - b.pos.y < 4) return false;
      if (rayWorld(b.pos.clone().setY(b.pos.y + 1.8), UP) < 8) {
        b.flyAt = now + 0.3;
        return false;
      }
      b.flight = 'travel';
      b.flyTo = Math.min(current.ceiling - 2, Math.max(b.goal.y + 2.5, b.pos.y + 7));
    }
    else if (b.grounded) {
      // Landed: look around before the next flight
      b.flight = 'down';
      b.flyAt = now + rand(1, 3);
      return false;
    }
    const under = b.vel.y <= 0 && !b.grounded && rayWorld(b.pos.clone().setY(b.pos.y + 1.8), UP) < 0.5;
    if (heavy || b.energy <= 0 || under) {
      b.flight = 'down';
      b.flyAt = now + rand(1, 3);
      return false;
    }
    b.yaw = wrap(b.yaw + toward(0, wrap(Math.atan2(-way.x, -way.z) - b.yaw), 6 * dt));
    if (far < 5 && b.pos.y > b.goal.y + 0.3) {
      // Coming down on it
      wish.copy(way).multiplyScalar(far / 5);
      return false;
    }
    // Look ahead at chest height and just under the feet
    const ahead = Math.min(...[0.9, -0.4].map((h) => rayWorld(b.pos.clone().setY(Math.max(0.1, b.pos.y + h)), way)));
    const blocked = ahead < Math.min(10, far);
    if (blocked) b.flyTo = Math.min(current.ceiling - 2, Math.max(b.flyTo, b.pos.y + 2));
    wish.copy(way);
    // Get above the landing spot before reaching it, and back out from under it
    const climb = b.flyTo - b.pos.y;
    const early = climb > 4 && far < climb * 1.4 + 8;
    if (early && far < 9) wish.negate();
    else if (early || (ahead < 2.5 && blocked)) wish.set(0, 0, 0);
    else if (far < 5) wish.multiplyScalar(far / 5);
    const boost = far > 8 && !blocked && !early && b.energy > 20;
    if (b.pos.y < b.flyTo) {
      b.thrusting = true;
      b.energy -= SUITS.kestrel.liftCost * dt;
    }
    if (boost) {
      b.thrusting = true;
      b.energy -= 16 * dt;
    }
    return boost;
  }

  /** Picks the most pressing enemy in sight. */
  private look(b: Bot, eye: THREE.Vector3, actors: Actor[]) {
    let best = '';
    let bestScore = Infinity;
    const d = new THREE.Vector3();
    for (const a of actors) {
      if (!this.fighting || a.id === b.id || a.dead || a.protected) continue;
      d.copy(a.pos).setY(a.pos.y + 1.1).sub(eye);
      const dist = d.length();
      if (dist > 75 || (a.cloaked && dist > 6)) continue;
      if (rayWorld(eye, d.divideScalar(dist || 1)) < dist) continue;
      const score = dist - (a.id === b.target ? 8 : 0) - (a.id === b.attacker ? 10 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = a.id;
      }
    }
    if (best && best !== b.target) b.reactAt = this.now + SKILL[this.level].react * rand(0.7, 1.3);
    b.target = best;
    if (best) {
      b.lastSeen.copy(actors.find((a) => a.id === best)!.pos);
      b.huntUntil = this.now + 6;
    }
  }

  private chooseGoal(b: Bot, target: Actor | undefined, hurt: boolean) {
    if (hurt && this.now < b.huntUntil) {
      if (this.now < b.goalUntil) return;
      // Break away towards the hideout furthest from the threat
      const away = spots(current.places).reduce((x, y) => (y.distanceTo(b.lastSeen) > x.distanceTo(b.lastSeen) ? y : x));
      b.goal.copy(away);
      b.goalUntil = this.now + 4;
      b.repathAt = 0;
      return;
    }
    // On the way to the core or holding it: keep at it while shooting, or nobody would ever get there
    if (b.suit === 'marine' && b.charge < 100 && this.now < b.goalUntil && inCore(b.goal)) return;
    if (target || this.now < b.huntUntil) {
      b.goal.copy(target ? target.pos : b.lastSeen);
      b.goalUntil = 0;
      if (!target && b.goal.distanceTo(b.pos) < 2) b.huntUntil = 0;
      return;
    }
    const arrived = Math.hypot(b.goal.x - b.pos.x, b.goal.z - b.pos.z) < 1.5;
    const holding = arrived && b.suit === 'marine' && inCore(b.pos) && b.charge < 100;
    if (this.now < b.goalUntil && (!arrived || holding)) return;
    const list = b.suit === 'marine' && Math.random() < 0.75 ? current.core.spots : b.suit === 'kestrel' && Math.random() < 0.5 ? current.perches : current.places;
    b.goal.copy(pick(spots(list)));
    b.goalUntil = this.now + 14;
    b.repathAt = 0;
  }

  private callSuit(b: Bot) {
    const id = pick(CALLABLE);
    b.suit = id;
    b.suitT = b.armor = 0;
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
    const dealt = new Map<string, number>();
    for (let i = 0; i < w.pellets; i++) {
      const d = pelletDir(dir, w, i);
      const hit = this.world.ray(muzzle, d, w.range, b.id);
      ends.push(muzzle.clone().addScaledVector(d, hit.t));
      if (hit.id) dealt.set(hit.id, (dealt.get(hit.id) ?? 0) + w.damage);
    }
    this.world.shot(muzzle, ends, w, b.id);
    for (const [id, dmg] of dealt) {
      this.addCharge(b, dmg * 0.15);
      this.world.hurt(id, dmg, b.id);
    }
  }
}
