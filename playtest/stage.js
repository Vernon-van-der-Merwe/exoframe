// Pretend fighters and situations, so sounds can be heard and measured without playing a round.
// Used by sounds.html (to listen) and sound.mjs (to measure).
import * as THREE from 'three';
import { me, remotes, rockets, S, settings } from '/src/state.ts';
import { loadMap } from '/src/world.ts';
import { MAPS } from '/src/maps/index.ts';
import { play, updateSound } from '/src/sound.ts';
import { SLUG, SUITS } from '/src/suits.ts';

export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// The core is kept out of the way unless a scene asks for it
const core = { x: 500, z: 500, half: 3, floor: 0, top: 6, spots: [] };
MAPS.push({ ...MAPS[0], id: 'stage', boxes: [], pads: [], core });

/** An empty arena with the player in the middle, facing north (-z). */
export function reset() {
  wall(false);
  remotes.clear();
  rockets.length = 0;
  Object.assign(me, { dead: false, deployed: true, suit: 'marine', hp: 100, armor: 0, charge: 0, yaw: 0, grounded: true, thrusting: false, cloakT: 0, slideT: 0, dashT: 0, flying: false, suitT: 1, move: 'none' });
  me.pos.set(0, 0, 0);
  me.vel.set(0, 0, 0);
  S.locked = true;
  Object.assign(core, { x: 500, z: 500, half: 3, floor: 0, top: 6 });
}

export function wall(on) {
  MAPS.at(-1).boxes = on ? [{ min: [-60, 0, -5], max: [60, 12, -4], color: 0, glow: 0 }] : [];
  loadMap('stage');
}

export function fighter(id, suit) {
  const r = { bot: true, name: id, suit, pos: v3(0, 0, 0), dead: false, seen: true, protected: false, cloaked: false, thrusting: false, shield: { visible: false }, shared: () => undefined };
  r.packet = () => [r.pos.x, r.pos.y, r.pos.z, 0, 0, 0, (r.thrusting ? 2 : 0) | (r.cloaked ? 8 : 0)];
  remotes.set(id, r);
  return r;
}

/** Walks a circle around the player that drifts closer and further. */
const circle = (r, t, speed, near, far) => {
  const d = near + (far - near) * (0.5 + 0.5 * Math.cos(t * 0.35));
  r.walk = (r.walk ?? 0) + (speed / d) * (t - (r.last ?? t));
  r.last = t;
  r.pos.set(Math.sin(r.walk) * d, r.pos.y, -Math.cos(r.walk) * d);
};

const walker = (suit, near, far, more) => () => {
  const r = fighter('walker', suit);
  Object.assign(r, more);
  return (t) => circle(r, t, SUITS[suit].speed, near, far);
};

/** Each scene is set up once and then called every frame with the time. */
export const SCENES = {
  'Someone on foot circles you': walker('marine', 4, 26),
  'A Kestrel walks around you': walker('kestrel', 4, 28),
  'A Bastion walks around you': walker('bastion', 5, 32),
  'A cloaked Wraith creeps around you': walker('wraith', 2.5, 14, { cloaked: true }),
  'A Kestrel flies around you': () => {
    const r = fighter('walker', 'kestrel');
    r.pos.y = 9;
    r.thrusting = true;
    return (t) => {
      circle(r, t, 14, 8, 40);
      r.thrusting = t % 4 < 3;
    };
  },
  'You run on foot': () => (me.vel.set(0, 0, -8.5), () => {}),
  'You sprint on foot': () => (me.vel.set(0, 0, -12.7), () => {}),
  'You walk in a Kestrel': () => (Object.assign(me, { suit: 'kestrel' }), me.vel.set(0, 0, -9), () => {}),
  'You walk in a Bastion': () => (Object.assign(me, { suit: 'bastion' }), me.vel.set(0, 0, -5.6), () => {}),
  'You fly a Kestrel': () => (Object.assign(me, { suit: 'kestrel', grounded: false }), (t) => {
    me.thrusting = t % 3 < 2.3;
    me.vel.set(0, 3, t % 6 > 3 ? -16 : -8);
  }),
  'You hover in a Bastion': () => (Object.assign(me, { suit: 'bastion', grounded: false }), (t) => (me.thrusting = t % 3 < 2)),
  'You are cloaked': () => (Object.assign(me, { suit: 'wraith', cloakT: 99 }), () => {}),
  'Low health': () => (t) => (me.hp = Math.max(4, 34 - (t % 12) * 2.8)),
  'You hold the core (contested at the end)': () => {
    Object.assign(core, { x: 0, z: 0 });
    const r = fighter('rival', 'marine');
    return (t) => {
      const c = t % 16;
      me.charge = Math.min(100, c * 9);
      r.pos.set(c > 6 && c < 9 ? 2 : 90, 0, 0);
    };
  },
  'You fire each weapon in turn': () => {
    const guns = [...Object.values(SUITS).map((s) => s.weapon), SLUG];
    let next = 0;
    return (t) => {
      const w = guns[Math.floor(t / 2.5) % guns.length];
      if (t >= next && t % 2.5 < 2) ((next = t + 1 / w.rate), play('shot', { kind: w.name }));
    };
  },
  'Eight fighters at once': () => battle(),
  'Seven fighters while you hold fire': () => battle(false),
};

function battle(shooting = true) {
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const crew = ['marine', 'kestrel', 'bastion', 'wraith', 'marine', 'kestrel', 'bastion'].map((suit, i) => {
    const r = fighter('f' + i, suit);
    return Object.assign(r, { phase: i * 0.9, reach: 7 + i * 5, next: rnd(), burst: rnd() * 3 });
  });
  let mine = 0;
  let boom = 1;
  let kill = 6;
  return (t) => {
    for (const r of crew) {
      const a = r.phase + (t * SUITS[r.suit].speed) / r.reach;
      r.pos.set(Math.sin(a) * r.reach, 0, -Math.cos(a) * r.reach);
      const w = SUITS[r.suit].weapon;
      if ((t + r.burst) % 3 < 2 && t > r.next) {
        r.next = t + 1 / w.rate;
        play('shot', { kind: w.name, at: r.pos.clone().setY(1.4) });
        if (r.reach < 20 && rnd() < 0.12) play('hurt');
      }
    }
    me.yaw = Math.sin(t * 0.7) * 1.5;
    me.vel.set(0, 0, -8.5);
    if (shooting && t > mine && t % 4 < 2.6) {
      mine = t + 1 / 8;
      play('shot', { kind: 'Carbine' });
      if (rnd() < 0.4) play('hit');
    }
    if (t > boom) {
      boom = t + 0.8 + rnd() * 1.6;
      play('explode', { kind: Math.floor(rnd() * 3), at: v3((rnd() - 0.5) * 50, 0, (rnd() - 0.5) * 50) });
    }
    if (t > kill) {
      kill = t + 6;
      play('kill');
      play('death', { at: crew[0].pos });
    }
  };
}

/** Everything the game can ask for, as [label, name, kind]. */
export const MOMENTS = {
  Weapons: ['Carbine', 'Pulse repeater', 'Autocannon', 'Scattergun', 'Slug', 'Something new'].map((w) => [w, 'shot', w]),
  Projectiles: [
    ...['Siege rocket', 'Micro missile', 'Grenade', 'Something new'].flatMap((n, i) => [[`${n}: launch`, 'launch', i], [`${n}: blast`, 'explode', i]]),
    ['Drone destroyed', 'droneDown'],
  ],
  Fighting: [['You hit', 'hit'], ['You are hurt', 'hurt'], ['You got a kill', 'kill'], ['You die', 'death'], ['Someone else dies', 'death', undefined, true]],
  Suits: [
    ['Suit drops in', 'suitDrop'],
    ['Suit breaks', 'suitBreak'],
    ['Overdrive (Kestrel)', 'ability', 'kestrel'],
    ['Fortify (Bastion)', 'ability', 'bastion'],
    ['Cloak (Wraith)', 'ability', 'wraith'],
    ['Ability (a new suit)', 'ability', 'something new'],
  ],
  Moving: [['Jump', 'jump'], ['Air jump', 'airJump'], ['Wall kick', 'wallKick'], ['Land', 'land'], ['Slide', 'slide'], ['Dash', 'dash']],
  'Round and menu': [['Round starts', 'round'], ['You win', 'win'], ['You lose', 'lose'], ['Menu click', 'click'], ['Menu hover', 'hover']],
};

export { me, S, settings, play, updateSound };
