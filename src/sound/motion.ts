/** Sounds worked out from what fighters are doing: footsteps, landings, thrusters, cloaks, the core and a failing heartbeat. */
import * as THREE from 'three';
import { SUITS, SLUG, type SuitId } from '../suits.ts';
import { current, inCore, rayWorld } from '../world.ts';
import { me, remotes, rockets, S } from '../state.ts';
import type { Mixer } from './mixer.ts';

/** 0 on foot, 1 light suit, 2 heavy suit. */
export const bulk = (suit: SuitId) => {
  const armor = SUITS[suit]?.armor ?? 0;
  return armor >= 200 ? 2 : armor > 0 ? 1 : 0;
};

/** Metres covered per step at a given speed. */
export const stride = (suit: SuitId, speed: number) => (bulk(suit) === 2 ? 2.7 : bulk(suit) === 1 ? 2.2 + speed * 0.09 : 1.3 + speed * 0.14);

/** What a fighter's movement looked like last frame. */
interface Track {
  pos: THREE.Vector3;
  walked: number;
  /** smoothed climb speed; the hardest fall since last on the ground */
  climb: number;
  fall: number;
  dashing: boolean;
  cloaked: boolean;
  shielded: boolean;
}

const FLAT_OUT = new Set(['cruise', 'dive']);
const tracks = new Map<string, Track>();
const DOWN = new THREE.Vector3(0, -1, 0);
const probe = new THREE.Vector3();

const onGround = (p: THREE.Vector3) => rayWorld(probe.copy(p).setY(p.y + 0.4), DOWN) < 0.75;

/** `cue` plays a named moment from the game's own list, with its usual rules. */
export type Cue = (name: 'ability' | 'dash', o: { at: THREE.Vector3; kind: SuitId }) => void;

export function updateOthers(mix: Mixer, dt: number, cue: Cue) {
  for (const id of tracks.keys()) if (!remotes.has(id)) tracks.delete(id);
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen) {
      tracks.delete(id);
      continue;
    }
    const p = r.pos;
    const flags = r.packet()?.[6] ?? 0;
    const thrusting = (flags & 2) === 2;
    // A shield without spawn protection is an ability
    const shielded = r.shield.visible && !r.protected;
    let t = tracks.get(id);
    if (!t || t.pos.distanceToSquared(p) > 25) {
      t = { pos: p.clone(), walked: 0, climb: 0, fall: 0, dashing: false, cloaked: r.cloaked, shielded };
      tracks.set(id, t);
    }
    const size = bulk(r.suit);
    const quiet = r.cloaked ? 0.3 : 1;
    const moved = Math.hypot(p.x - t.pos.x, p.z - t.pos.z);
    const speed = dt > 0 ? moved / dt : 0;
    if (dt > 0) t.climb += ((p.y - t.pos.y) / dt - t.climb) * Math.min(1, dt * 20);
    t.pos.copy(p);

    if (t.climb < t.fall) t.fall = t.climb;
    if (t.fall < -4 && t.climb > -1.5 && !thrusting) {
      if (onGround(p)) mix.play(`land:${size}`, { at: p, gain: quiet * Math.min(1.2, 0.5 - t.fall / 22), rate: vary(0.05) });
      t.fall = 0;
    } else if (t.climb > 0) t.fall = 0;

    if (speed > 1.5 && Math.abs(t.climb) < 2.5 && !thrusting) {
      t.walked += moved;
      if (t.walked >= stride(r.suit, speed)) {
        t.walked = 0;
        if (onGround(p)) mix.play(`step:${size}`, { at: p, gain: quiet, rate: vary(0.07) });
      }
    }

    if (thrusting) jet(mix, id + ' jet', r.suit, r.suit === 'wraith' ? 0.3 : 0.95, p, FLAT_OUT.has(r.move) ? 1 : 0);
    if (r.move === 'dash' && !t.dashing) cue('dash', { at: p, kind: r.suit });
    if (r.cloaked && !t.cloaked) cue('ability', { at: p, kind: r.suit });
    if (shielded && !t.shielded) cue('ability', { at: p, kind: r.suit });
    // A cloak hums, but only within a few metres
    const near = p.distanceTo(me.pos);
    if (r.cloaked && near < 13) mix.loop(id + ' cloak', 'loop:cloak', 0.75 * (1 - near / 13), { at: p, rate: 1 });
    t.dashing = r.move === 'dash';
    t.cloaked = r.cloaked;
    t.shielded = shielded;
  }
  for (const r of rockets) {
    // Lobbed ones have no engine
    if (r.kind >= 2 || r.life > 3.95) continue;
    mix.loop(r, 'loop:jet', r.kind === 1 ? 0.35 : 0.8, { at: r.pos, rate: r.kind === 1 ? 1.9 : 1.25 });
  }
}

const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

/** Light suits whistle, heavy ones rumble. */
function jet(mix: Mixer, key: string, suit: SuitId, gain: number, at?: THREE.Vector3, push = 0) {
  const heavy = bulk(suit) === 2;
  mix.loop(key, 'loop:jet', gain, { at, rate: (heavy ? 0.62 : 1.15) * (1 + push * 0.25), cutoff: heavy ? 1700 : 5200 + push * 5000 });
}

let walked = 0;
let left = false;
let sinceBeat = 0;
let wasCharge = 100;
let fallSpeed = 0;
let slide: ReturnType<Mixer['play']>;

/** How hard the player's last landing was, from 0.5 to 1.2. */
export const landForce = () => Math.min(1.2, 0.45 - fallSpeed / 22);
export const slideVoice = (v: ReturnType<Mixer['play']>) => (slide = v);

export function updateMine(mix: Mixer, dt: number) {
  const alive = me.deployed && !me.dead;
  const size = bulk(me.suit);
  const speed = Math.hypot(me.vel.x, me.vel.z);

  if (slide && me.slideT <= 0) {
    mix.stop(slide, 0.12);
    slide = undefined;
  }
  if (alive && me.grounded && speed > 1.5 && me.slideT <= 0 && me.dashT <= 0) {
    walked += speed * dt;
    if (walked >= stride(me.suit, speed)) {
      walked = 0;
      left = !left;
      mix.play(`step:${size}`, { gain: 0.22, rate: vary(0.05) * (left ? 1.02 : 0.98), pan: left ? -0.12 : 0.12 });
    }
    // Standing still or landing starts on a fresh foot
  } else walked = me.grounded ? 1 : stride(me.suit, speed) * 0.7;
  fallSpeed = me.vel.y;

  if (alive && me.thrusting) jet(mix, 'my jet', me.suit, me.suit === 'wraith' ? 0.16 : size === 2 ? 0.5 : 0.4, undefined, FLAT_OUT.has(me.move) ? 1 : 0);
  if (alive && me.cloakT > 0) mix.loop('my cloak', 'loop:cloak', 0.4, {});
  // Still air, rising to a rush at speed
  const rush = alive ? Math.min(1, Math.max(0, Math.hypot(speed, me.vel.y) - 9) / 16) : 0;
  if (me.deployed) mix.loop('air', 'loop:air', 0.09 + rush * 0.5, { rate: 0.85 + rush * 0.7 });

  // The core hums where it stands. Holding it lifts the pitch as the charge fills; an intruder makes it stutter.
  const c = current.core;
  mix.loop('core', 'loop:core', 0.4, { at: probeCore.set(c.x, c.floor + 1, c.z) });
  const charging = alive && me.suit === 'marine' && me.charge < 100 && inCore(me.pos);
  if (charging) {
    const contested = [...remotes.values()].some((r) => r.seen && !r.dead && inCore(r.pos));
    const on = !contested || S.now % 0.3 < 0.14;
    mix.loop('charge', 'loop:charge', on ? 0.6 : 0.05, { rate: contested ? 0.7 : 0.75 + me.charge / 133 });
  }
  if (alive && me.charge >= 100 && wasCharge < 100) mix.play('ready');
  wasCharge = me.charge;

  // Heartbeat below 35 health, faster and louder as it drops
  if (alive && me.suit === 'marine' && me.hp < 35) {
    const danger = 1 - me.hp / 35;
    sinceBeat += dt;
    if (sinceBeat > 0.95 - 0.45 * danger) {
      sinceBeat = 0;
      mix.play('heartbeat', { gain: 0.6 + 0.6 * danger });
    }
  } else sinceBeat = 1;
}
const probeCore = new THREE.Vector3();

/** Picks the sound for a weapon, by name. Weapons without their own voice share one, pitched by how hard they hit. */
export function weaponPitch(name: string) {
  const w = [...Object.values(SUITS).map((s) => s.weapon), SLUG].find((x) => x.name === name);
  const punch = w ? w.damage * w.pellets : 10;
  return Math.min(1.35, Math.max(0.65, (12 / punch) ** 0.28));
}
