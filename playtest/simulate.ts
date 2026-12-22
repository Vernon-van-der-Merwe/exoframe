/** Plays bots against each other with no graphics or network. Used by the tests and by balance.mjs. */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Bots, type BotWorld } from '../src/bots.ts';
import { HITBOX, PROJ, SIZES, SUITS, SUIT_ORDER, type SuitId } from '../src/suits.ts';
import { addField, blast, FIELD, fields, heavyAt, slamAt, tickFields, worth, type Harm } from '../src/rules.ts';
import { current, inCore, rayBox, rayWorld } from '../src/world.ts';

/** What one gun or blast did: shots, hits, damage to people and to armour, people killed and suits broken. */
interface Used {
  shots: number;
  hits: number;
  foot: number;
  suit: number;
  kills: number;
  broke: number;
}

/** Hits with no pause of 4 seconds between them: how long they took, and how many people they came from. */
interface Fight {
  seconds: number;
  by: number;
}

/** What happened when, for questions that sums cannot answer. */
export interface Log {
  arms: Record<string, Used>;
  /** suits that were broken: how long they were worn, the fight that ended them, people killed from inside, and the share of damage from people on foot */
  broken: (Fight & { suit: SuitId; worn: number; kills: number; how: string; onFoot: number })[];
  /** people killed on foot */
  deaths: (Fight & { how: string; bySuit: boolean; calling: boolean })[];
  /** when each fighter got their first suit, and seconds from losing one to calling the next */
  first: number[];
  gaps: number[];
  /** respawns: enemies in sight, the nearest one, and seconds until the first hit */
  spawns: { seen: number; near: number; safe: number }[];
  /** when someone had 15 kills, or 0, and how often the lead changed until then */
  won: number;
  leads: number;
}

const BLASTS = ['Siege rocket', 'Micro missile', 'Frag grenade', 'Lift charge'];

/** `each` is called after every step and ends it by returning true. */
export function simulate(count: number, seconds: number, level = 1, each?: (bots: Bots, now: number) => boolean) {
  const bySuit = Object.fromEntries(SUIT_ORDER.map((s) => [s, { kills: 0, damage: 0, seconds: 0, taken: 0, called: 0 }])) as Record<
    SuitId,
    { kills: number; damage: number; seconds: number; taken: number; called: number }
  >;
  const stats = {
    slams: 0,
    /** suits broken by someone in a suit and on foot, and the same while the other side had a suit up too */
    bySuits: 0, byFoot: 0, answered: 0, answeredBySuits: 0,
    /** seconds lived, and in a suit; kills by whoever made the last one too; round margins */
    lived: 0, suited: 0, again: 0, back: 0, hitsOnSuits: 0, kills: 0, selfKills: 0, suits: 0, core: 0, fields: 0, stuck: 0, moving: 0, maxStep: 0 };
  const log: Log = { arms: {}, broken: [], deaths: [], first: [], gaps: [], spawns: [], won: 0, leads: 0 };
  const used = (name: string) => (log.arms[name] ??= { shots: 0, hits: 0, foot: 0, suit: 0, kills: 0, broke: 0 });
  const rockets: { p: THREE.Vector3; v: THREE.Vector3; kind: number; owner: string; suit: SuitId; life: number }[] = [];
  const find = (id: string) => bots.list.find((b) => b.id === id);
  const actors = () => bots.list.map((b) => ({ id: b.id, pos: b.pos, dead: b.dead, protected: b.protT > 0, cloaked: b.cloakT > 0, suit: b.suit, yaw: b.yaw, armor01: b.armor / (SUITS[b.suit].armor || 1) }));
  const ray: BotWorld['ray'] = (o, d, max, skip) => {
    let t = Math.min(max, rayWorld(o, d));
    let id: string | undefined;
    for (const b of bots.list) {
      if (b.dead || b.id === skip) continue;
      const [w, h] = HITBOX[b.suit];
      const p = b.pos;
      const hit = rayBox(o, d, p.x - w, p.y, p.z - w, p.x + w, p.y + h, p.z + w);
      if (hit < t) [t, id] = [hit, b.id];
    }
    return { t, id };
  };
  let now = 0;
  let last = '';
  let leader = '';
  /** the gun, blast or landing that is doing the damage */
  let gun = '';
  /** what the one who is hitting was in when they fired */
  let firedIn: SuitId | undefined;
  /** Each fighter's suit or life on foot as it goes. */
  const lives = new Map<string, { hits: { t: number; from: string; dmg: number; suited: boolean }[]; kills: number; since: number; lost: number; spawn?: Log['spawns'][0]; spawned: number }>();
  const life = (id: string) => lives.get(id) ?? lives.set(id, { hits: [], kills: 0, since: 0, lost: -1, spawned: 0 }).get(id)!;
  const lastFight = (id: string): Fight => {
    const { hits } = life(id);
    let i = hits.length;
    while (i > 0 && (hits[i]?.t ?? now) - hits[i - 1].t < 4) i--;
    const part = hits.slice(i);
    return { seconds: part.length ? now - part[0].t : 0, by: new Set(part.map((h) => h.from)).size };
  };
  const hurt = (id: string, harm: Harm, from: string, suit = find(from)?.suit) => {
    const victim = find(id);
    firedIn = suit;
    if (victim && !victim.dead && victim.protT <= 0 && id !== from) {
      const dmg = worth(harm, victim.suit, victim.suitT);
      if (victim.suit !== 'marine') {
        stats.hitsOnSuits++;
        if (harm.back) stats.back++;
      }
      bySuit[victim.suit].taken += dmg;
      if (suit) bySuit[suit].damage += dmg;
      const u = used(gun);
      u.hits++;
      u[victim.suit !== 'marine' && victim.suitT >= 1 ? 'suit' : 'foot'] += dmg;
      const l = life(id);
      l.hits.push({ t: now, from, dmg, suited: suit !== 'marine' });
      if (l.spawn && l.spawn.safe < 0) l.spawn.safe = now - l.spawned;
    }
    bots.damage(id, harm, from);
  };
  const bots: Bots = new Bots({
    actors,
    ray,
    hurt: (id, harm, from) => hurt(id, harm, from),
    field: (p, owner) => {
      stats.fields++;
      addField(p, owner);
    },
    slam: (p, fell, by) => {
      stats.slams++;
      gun = 'Slam';
      used(gun).shots++;
      for (const b of bots.list) {
        const hit = b.id !== by && slamAt(fell, p, b.pos);
        if (hit) hurt(b.id, hit, by, 'bastion');
      }
    },
    shot: (_o, _ends, w) => {
      gun = w.name;
      used(gun).shots++;
    },
    launch: (o, d, kind, owner) => {
      used(BLASTS[kind]).shots++;
      rockets.push({ p: o.clone(), v: d.clone().multiplyScalar(PROJ[kind].speed), kind, owner, suit: find(owner)!.suit, life: 4 });
    },
    suitFx: (p, kind) => {
      if (kind !== 'drop') return;
      stats.suits++;
      const b = bots.list.find((x) => x.pos === p);
      if (!b) return;
      bySuit[b.suit].called++;
      const l = life(b.id);
      if (l.lost < 0) log.first.push(now);
      else log.gaps.push(now - l.lost);
      Object.assign(l, { hits: [], kills: 0, since: now });
    },
    broke: (by, victim, suit) => {
      const l = life(victim);
      const all = l.hits.reduce((n, h) => n + h.dmg, 0) || 1;
      log.broken.push({ ...lastFight(victim), suit, worn: now - l.since, kills: l.kills, how: gun, onFoot: l.hits.reduce((n, h) => n + (h.suited ? 0 : h.dmg), 0) / all });
      Object.assign(l, { hits: [], lost: now });
      if (by === victim) return;
      used(gun).broke++;
      const suited = firedIn !== 'marine';
      const both = bots.list.some((b) => b.id !== victim && !b.dead && b.suit !== 'marine');
      stats[suited ? 'bySuits' : 'byFoot']++;
      if (both) stats.answered++;
      if (both && suited) stats.answeredBySuits++;
      bots.broke(by);
    },
    killed: (k, victim) => {
      if (k !== victim) log.deaths.push({ ...lastFight(victim), how: gun, bySuit: firedIn !== 'marine', calling: find(victim)!.suit !== 'marine' });
      life(victim).hits = [];
      if (k === victim) return void stats.selfKills++;
      stats.kills++;
      if (last === k) stats.again++;
      last = k;
      used(gun).kills++;
      life(k).kills++;
      bots.credit(k);
      bySuit[firedIn ?? 'marine'].kills++;
      const [first, second] = [...bots.list].sort((a, b) => b.k - a.k);
      if (log.won || (second && first.k === second.k)) return;
      if (leader && leader !== first.id) log.leads++;
      leader = first.id;
      if (first.k >= 15) log.won = now;
    },
  });
  fields.length = 0;
  bots.level = level;
  bots.setCount(count);
  const dt = 1 / 60;
  const mark = new Map(bots.list.map((b) => [b.id, b.pos.clone()]));
  for (let i = 0; i < seconds * 60; i++) {
    const t = performance.now();
    now = i * dt;
    tickFields(dt);
    const down = bots.list.filter((b) => b.dead);
    bots.update(dt);
    stats.maxStep = Math.max(stats.maxStep, performance.now() - t);
    for (const b of down) {
      if (b.dead) continue;
      const others = bots.list.filter((x) => x !== b && !x.dead);
      const eye = b.pos.clone().setY(b.pos.y + 1.6);
      const spawn = {
        seen: others.filter((x) => {
          const way = x.pos.clone().setY(x.pos.y + SIZES[x.suit].height * 0.8).sub(eye);
          return rayWorld(eye, way.clone().normalize()) > way.length();
        }).length,
        near: Math.min(...others.map((x) => x.pos.distanceTo(b.pos))),
        safe: -1,
      };
      log.spawns.push(spawn);
      Object.assign(life(b.id), { spawn, spawned: now });
    }
    for (let r = rockets.length - 1; r >= 0; r--) {
      const k = rockets[r];
      const P = PROJ[k.kind];
      k.v.y -= (P.gravity + (heavyAt(k.p, k.owner) ? FIELD.shellDrop : 0)) * dt;
      const step = k.v.length() * dt;
      const d = k.v.clone().normalize();
      const hit = ray(k.p, d, step, k.owner);
      k.p.addScaledVector(d, hit.t);
      if (hit.t >= step && (k.life -= dt) > 0) continue;
      gun = BLASTS[k.kind];
      for (const b of bots.list) {
        const hit = blast(k.kind, k.p, b.pos, b.id === k.owner, SIZES[b.suit].height);
        if (hit) hurt(b.id, hit, k.owner, k.suit);
      }
      rockets.splice(r, 1);
    }
    for (const b of bots.list) {
      assert.ok(Math.abs(b.pos.x) < current.half && Math.abs(b.pos.z) < current.half && Number.isFinite(b.pos.y), 'bot left the arena');
      if (b.suit === 'marine' && inCore(b.pos)) stats.core++;
      if (!b.dead) {
        bySuit[b.suit].seconds += dt;
        stats.lived += dt;
        if (b.suit !== 'marine') stats.suited += dt;
      }
    }
    if (each?.(bots, now)) break;
    if (i % 180 === 179) {
      for (const b of bots.list) {
        if (!b.dead && !b.target && b.path.length) {
          stats.moving++;
          if (mark.get(b.id)!.distanceTo(b.pos) < 1) stats.stuck++;
        }
        mark.set(b.id, b.pos.clone());
      }
    }
  }
  return { ...stats, core: Math.round(stats.core / 60), log, bySuit, bots };
}
