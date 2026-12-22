/** Plays bots against each other with no graphics or network. Used by the tests and by balance.mjs. */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Bots, type BotWorld } from '../src/bots.ts';
import { HITBOX, PROJ, SIZES, SUITS, SUIT_ORDER, type SuitId } from '../src/suits.ts';
import { addField, blast, FIELD, fields, heavyAt, slamAt, tickFields, worth, type Harm } from '../src/rules.ts';
import { current, inCore, rayBox, rayWorld } from '../src/world.ts';

export function simulate(count: number, seconds: number, level = 1) {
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
  let last = '';
  /** what the one who is hitting was in when they fired */
  let firedIn: SuitId | undefined;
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
    }
    bots.damage(id, harm, from);
  };
  const bots = new Bots({
    actors,
    ray,
    hurt: (id, harm, from) => hurt(id, harm, from),
    field: (p, owner) => {
      stats.fields++;
      addField(p, owner);
    },
    slam: (p, fell, by) => {
      stats.slams++;
      for (const b of bots.list) {
        const hit = b.id !== by && slamAt(fell, p, b.pos);
        if (hit) hurt(b.id, hit, by, 'bastion');
      }
    },
    shot: () => {},
    launch: (o, d, kind, owner) =>
      rockets.push({ p: o.clone(), v: d.clone().multiplyScalar(PROJ[kind].speed), kind, owner, suit: find(owner)!.suit, life: 4 }),
    suitFx: (p, kind) => {
      if (kind !== 'drop') return;
      stats.suits++;
      const b = bots.list.find((x) => x.pos === p);
      if (b) bySuit[b.suit].called++;
    },
    broke: (by, victim) => {
      if (by === victim) return;
      const suit = firedIn !== 'marine';
      const both = bots.list.some((b) => b.id !== victim && !b.dead && b.suit !== 'marine');
      stats[suit ? 'bySuits' : 'byFoot']++;
      if (both) stats.answered++;
      if (both && suit) stats.answeredBySuits++;
      bots.broke(by);
    },
    killed: (k, victim) => {
      if (k === victim) return void stats.selfKills++;
      stats.kills++;
      if (last === k) stats.again++;
      last = k;
      bots.credit(k);
      bySuit[firedIn ?? 'marine'].kills++;
    },
  });
  fields.length = 0;
  bots.level = level;
  bots.setCount(count);
  const dt = 1 / 60;
  const mark = new Map(bots.list.map((b) => [b.id, b.pos.clone()]));
  for (let i = 0; i < seconds * 60; i++) {
    const t = performance.now();
    tickFields(dt);
    bots.update(dt);
    stats.maxStep = Math.max(stats.maxStep, performance.now() - t);
    for (let r = rockets.length - 1; r >= 0; r--) {
      const k = rockets[r];
      const P = PROJ[k.kind];
      k.v.y -= (P.gravity + (heavyAt(k.p, k.owner) ? FIELD.shellDrop : 0)) * dt;
      const step = k.v.length() * dt;
      const d = k.v.clone().normalize();
      const hit = ray(k.p, d, step, k.owner);
      k.p.addScaledVector(d, hit.t);
      if (hit.t >= step && (k.life -= dt) > 0) continue;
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
  return { ...stats, core: Math.round(stats.core / 60), bySuit, bots };
}
