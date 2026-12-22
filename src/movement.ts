/** How the local player moves, on foot and in suits. */
import * as THREE from 'three';
import { SUITS } from './suits.ts';
import { moveAndCollide, contact, inCore, launch, padAt, GRAVITY } from './world.ts';
import { me, moveToward, S } from './state.ts';
import { fx } from './scene.ts';
import { input, keys } from './input.ts';
import { coreContested, addCharge, respawn } from './combat.ts';
import { fwd, right, flat } from './view.ts';
import { play } from './sound.ts';
import { FIELD, heavyAt } from './rules.ts';

export const wish = new THREE.Vector3();

/** Seconds left of being thrown, during which you can barely steer. */
let thrown = 0;

/** Seconds left of flying off a launch pad. Nothing steers you until you land, or jump or dash out of it. */
let ride = 0;

/** Throws the local player, for blasts that push. */
export function pushMe(v: THREE.Vector3, mul: number) {
  me.vel.set(me.vel.x + v.x * mul, Math.max(0, me.vel.y) + v.y * mul, me.vel.z + v.z * mul);
  me.grounded = false;
  me.slideT = me.dashT = ride = 0;
  thrown = 0.45;
}

export function updateMe(dt: number) {
  const def = SUITS[me.suit];
  const sy = Math.sin(me.yaw);
  const cy = Math.cos(me.yaw);
  const cp = Math.cos(me.pitch);
  fwd.set(-sy * cp, Math.sin(me.pitch), -cy * cp);
  flat.set(-sy, 0, -cy);
  right.set(cy, 0, -sy);
  me.thrusting = false;
  me.move = 'none';
  const isMarine = me.suit === 'marine';
  const heavy = !!heavyAt(me.pos, me.id);
  const gravity = GRAVITY * (heavy ? FIELD.gravity : 1);
  let floating = false;

  if (me.dead) {
    ride = 0;
    // Keys pressed now are not saved up for the respawn
    input.jumpPressed = input.dashPressed = input.slidePressed = false;
    if (S.now >= me.respawnAt) respawn();
    return;
  }

  me.protT -= dt;
  thrown -= dt;
  ride -= dt;
  if (input.jumpPressed || input.dashPressed) ride = 0;
  if (S.now - me.hurtAt > 5) me.hp = Math.min(100, me.hp + 15 * dt);

  const f = S.locked ? (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) : 0;
  const s = S.locked ? (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) : 0;
  wish.set(0, 0, 0).addScaledVector(flat, f).addScaledVector(right, s);
  if (wish.lengthSq() > 0) wish.normalize();
  const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const space = keys.has('Space');

  if (ride > 0) {
    me.move = 'ride';
    me.vel.y -= GRAVITY * dt;
  } else if (me.dashT > 0) {
    me.dashT -= dt;
    me.vel.y = 0;
    me.thrusting = true;
    me.move = 'dash';
  } else if (me.slideT > 0) {
    // Marine slide: a burst of speed that bleeds off; jumping out of it keeps the momentum
    me.slideT -= dt;
    const sp = 8 + 10 * Math.max(0, me.slideT / 0.75);
    me.vel.x = me.slideDir.x * sp;
    me.vel.z = me.slideDir.z * sp;
    me.vel.y -= gravity * dt;
    if (input.jumpPressed && me.grounded) {
      me.vel.y = def.jump;
      me.jumps = 1;
      me.slideT = 0;
    }
  } else {
    let speed = def.speed * (me.overT > 0 ? 1.3 : 1) * (heavy ? FIELD.speed : 1);
    if (shift && def.sprint) {
      if (me.suit === 'kestrel' && !me.grounded) {
        if (me.energy > 0 && !heavy) {
          speed *= def.sprint;
          me.energy -= 16 * dt;
          me.thrusting = true;
          me.move = 'cruise';
        }
      } else if (me.grounded) {
        speed *= def.sprint;
      }
    }
    const moving = wish.lengthSq() > 0;
    const accel = (me.grounded ? 70 : moving ? def.airAccel : def.airAccel * 0.25) * (thrown > 0 ? 0.2 : 1);
    me.vel.x = moveToward(me.vel.x, wish.x * speed, accel * dt);
    me.vel.z = moveToward(me.vel.z, wish.z * speed, accel * dt);

    me.vel.y -= gravity * dt;
    if (input.jumpPressed) {
      if (me.grounded) {
        me.vel.y = def.jump;
        me.jumps = 1;
        play('jump');
      } else if (isMarine && me.wallGrace > 0) {
        // Wall kick: push off the wall and get the air jump back
        me.vel.x = me.wallN.x * 8 + wish.x * 4;
        me.vel.z = me.wallN.z * 8 + wish.z * 4;
        me.vel.y = 9.5;
        me.jumps = 1;
        me.wallGrace = 0;
        play('wallKick');
      } else if ((me.suit === 'wraith' || isMarine) && me.jumps < 2 && !heavy) {
        me.vel.y = def.jump;
        me.jumps = 2;
        fx.airJump(me.pos, def.color);
        play('airJump');
      }
    }
    if (space && def.lift && !me.grounded && me.energy > 0 && !heavy) {
      if (me.vel.y < def.liftMax) me.vel.y = Math.min(def.liftMax, me.vel.y + def.lift * dt);
      me.energy -= def.liftCost * dt;
      me.thrusting = true;
    }
    // Shooting in mid-air hovers, paid for with flight energy so the Kestrel has to land eventually
    if (me.suit === 'kestrel' && input.firing && !heavy && !me.grounded && !me.thrusting && me.vel.y < -1.5 && me.energy > 0) {
      me.vel.y = -1.5;
      me.energy -= 14 * dt;
      me.move = 'hover';
    }
    // The Gyre makes itself light: a slow way down that leaves its weapons free
    if (me.suit === 'gyre' && space && !me.grounded && me.vel.y < -2 && me.energy > 0) {
      me.vel.y = -2;
      me.energy -= 18 * dt;
      floating = true;
      me.move = 'float';
    }
    // Suits with thrusters fall gently
    if (def.lift && me.vel.y < -9 && !heavy) me.vel.y = -9;

    if (input.dashPressed && me.suit === 'wraith' && me.energy >= 34 && !heavy) {
      const dir = moving ? wish : flat;
      me.vel.set(dir.x * 30, 0, dir.z * 30);
      me.dashT = 0.18;
      me.energy -= 34;
      play('dash');
    }
    if (input.slidePressed && isMarine && me.grounded && moving) {
      me.slideT = 0.75;
      me.slideDir.copy(wish);
      play('slide');
    }
  }
  input.jumpPressed = false;
  input.dashPressed = false;
  input.slidePressed = false;

  const wasGrounded = me.grounded;
  const fall = me.vel.y;
  me.grounded = moveAndCollide(me.pos, me.vel, dt);
  if (me.grounded) ride = 0;
  const pad = me.grounded && padAt(me.pos);
  if (pad) {
    ride = launch(pad, me.pos, me.vel, dt);
    me.grounded = false;
    me.jumps = 1;
    me.slideT = me.dashT = 0;
  }
  if (me.grounded && !wasGrounded && fall < -4) play('land');
  me.wallGrace -= dt;
  if (me.grounded) {
    me.jumps = 0;
    me.wallT = 1.4;
  } else if (isMarine && contact.wall) {
    me.wallGrace = 0.2;
    me.wallN.set(contact.nx, 0, contact.nz);
    const reach = contact.top - me.pos.y;
    if (f > 0 && reach > 0 && reach < 2.4) {
      // Mantle: pull up onto a ledge that is within reach
      me.vel.y = Math.max(me.vel.y, 8);
      me.move = 'climb';
    } else if (me.wallT > 0 && me.vel.y < -1.5) {
      // Wall run: cling for a moment instead of dropping
      me.vel.y = -1.5;
      me.wallT -= dt;
      me.move = right.x * contact.nx + right.z * contact.nz < 0 ? 'wallRight' : 'wallLeft';
    }
  }

  if (me.grounded) me.energy += me.thrusting ? 0 : def.regen * dt;
  else if (!me.thrusting && !floating && !(def.lift && input.firing)) me.energy += def.regen * (def.lift ? 0.12 : 0.3) * dt;
  me.energy = me.overT > 0 ? 100 : Math.max(0, Math.min(100, me.energy));
  if (isMarine) addCharge((inCore(me.pos) && !coreContested() ? 9 : 1) * dt);
}
