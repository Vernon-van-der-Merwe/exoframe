/** How the local player moves: turns keys into what body.ts wants, and what happened into sounds and effects. */
import type * as THREE from 'three';
import { SUITS } from './suits.ts';
import { inCore } from './world.ts';
import { me, S } from './state.ts';
import { fx } from './scene.ts';
import { input, keys } from './input.ts';
import { coreContested, addCharge, enemySuits, respawn, slam } from './combat.ts';
import { chargeRate } from './rules.ts';
import { fwd, right, flat } from './view.ts';
import { play } from './sound.ts';
import { controls, shove, stepBody, type Moment } from './body.ts';

const c = controls();

/** Throws the local player, for blasts that push. */
export const pushMe = (v: THREE.Vector3, mul: number) => shove(me, v, mul);

const HEARD: Partial<Record<Moment, () => void>> = {
  jump: () => play('jump'),
  doubleJump: () => {
    fx.airJump(me.pos, SUITS[me.suit].color);
    play('airJump');
  },
  wallRun: () => play('wallRun'),
  wallKick: () => play('wallKick'),
  climb: () => play('climb'),
  slide: () => play('slide'),
  dash: () => play('dash', { kind: me.suit }),
  takeoff: () => play('takeoff', { kind: me.suit }),
  cut: () => play('cut'),
  spent: () => play('spent'),
  land: () => play('land'),
  slam: () => slam(me.pos, me.fell),
};

export function updateMe(dt: number) {
  const sy = Math.sin(me.yaw);
  const cy = Math.cos(me.yaw);
  const cp = Math.cos(me.pitch);
  fwd.set(-sy * cp, Math.sin(me.pitch), -cy * cp);
  flat.set(-sy, 0, -cy);
  right.set(cy, 0, -sy);

  c.jump = input.jumpPressed;
  c.burst = input.burstPressed;
  input.jumpPressed = input.burstPressed = false;
  if (me.dead) {
    me.rose = 0;
    me.thrusting = false;
    me.move = 'none';
    // Keys pressed now are not saved up for the respawn
    if (S.now >= me.respawnAt) respawn();
    return;
  }

  me.protT -= dt;
  if (S.now - me.hurtAt > 5) me.hp = Math.min(100, me.hp + 15 * dt);

  const held = (code: string) => (S.locked && keys.has(code) ? 1 : 0);
  c.wish.set(0, 0, 0).addScaledVector(flat, held('KeyW') - held('KeyS')).addScaledVector(right, held('KeyD') - held('KeyA'));
  if (c.wish.lengthSq() > 0) c.wish.normalize();
  c.wish.addScaledVector(flat, input.moveY).addScaledVector(right, input.moveX);
  c.look.copy(fwd);
  c.up = !!held('Space');
  c.fast = !!held('ShiftLeft');
  c.low = !!held('KeyC');
  stepBody(me, c, dt);
  for (const m of me.moments) HEARD[m]?.();
  if (me.suit === 'marine') addCharge(chargeRate(inCore(me.pos) && !coreContested(), ...enemySuits()) * dt);
}
