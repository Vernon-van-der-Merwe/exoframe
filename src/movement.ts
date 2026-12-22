/** How the local player moves, on foot and in suits. */
import * as THREE from 'three';
import { SUITS } from './suits.ts';
import { moveAndCollide, contact, inCore, GRAVITY } from './world.ts';
import { me, moveToward, S } from './state.ts';
import { fx } from './scene.ts';
import { input, keys } from './input.ts';
import { coreContested, addCharge, respawn } from './combat.ts';
import { fwd, right, flat } from './view.ts';
import { play } from './sound.ts';

export const wish = new THREE.Vector3();

export function updateMe(dt: number) {
  const def = SUITS[me.suit];
  const sy = Math.sin(me.yaw);
  const cy = Math.cos(me.yaw);
  const cp = Math.cos(me.pitch);
  fwd.set(-sy * cp, Math.sin(me.pitch), -cy * cp);
  flat.set(-sy, 0, -cy);
  right.set(cy, 0, -sy);
  me.thrusting = false;
  const isMarine = me.suit === 'marine';

  if (me.dead) {
    if (S.now >= me.respawnAt) respawn();
    return;
  }

  me.protT -= dt;
  if (S.now - me.hurtAt > 5) me.hp = Math.min(100, me.hp + 15 * dt);

  const f = S.locked ? (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) : 0;
  const s = S.locked ? (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) : 0;
  wish.set(0, 0, 0).addScaledVector(flat, f).addScaledVector(right, s);
  if (wish.lengthSq() > 0) wish.normalize();
  const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const space = keys.has('Space');

  if (me.dashT > 0) {
    me.dashT -= dt;
    me.vel.y = 0;
    me.thrusting = true;
  } else if (me.slideT > 0) {
    // Marine slide: a burst of speed that bleeds off; jumping out of it keeps the momentum
    me.slideT -= dt;
    const sp = 8 + 10 * Math.max(0, me.slideT / 0.75);
    me.vel.x = me.slideDir.x * sp;
    me.vel.z = me.slideDir.z * sp;
    me.vel.y -= GRAVITY * dt;
    if (input.jumpPressed && me.grounded) {
      me.vel.y = def.jump;
      me.jumps = 1;
      me.slideT = 0;
    }
  } else {
    let speed = def.speed * (me.overT > 0 ? 1.3 : 1);
    if (shift && def.sprint) {
      if (me.suit === 'kestrel' && !me.grounded) {
        if (me.energy > 0) {
          speed *= def.sprint;
          me.energy -= 16 * dt;
          me.thrusting = true;
        }
      } else if (me.grounded) {
        speed *= def.sprint;
      }
    }
    const moving = wish.lengthSq() > 0;
    const accel = me.grounded ? 70 : moving ? def.airAccel : def.airAccel * 0.25;
    me.vel.x = moveToward(me.vel.x, wish.x * speed, accel * dt);
    me.vel.z = moveToward(me.vel.z, wish.z * speed, accel * dt);

    me.vel.y -= GRAVITY * dt;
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
      } else if ((me.suit === 'wraith' || isMarine) && me.jumps < 2) {
        me.vel.y = def.jump;
        me.jumps = 2;
        fx.airJump(me.pos, def.color);
        play('airJump');
      }
    }
    if (space && def.lift && !me.grounded && me.energy > 0) {
      if (me.vel.y < def.liftMax) me.vel.y = Math.min(def.liftMax, me.vel.y + def.lift * dt);
      me.energy -= def.liftCost * dt;
      me.thrusting = true;
    }
    // Shooting in mid-air hovers, paid for with flight energy so the Kestrel has to land eventually
    if (me.suit === 'kestrel' && input.firing && !me.grounded && !me.thrusting && me.vel.y < -1.5 && me.energy > 0) {
      me.vel.y = -1.5;
      me.energy -= 14 * dt;
    }
    // Suits with thrusters fall gently
    if (def.lift && me.vel.y < -9) me.vel.y = -9;

    if (input.dashPressed && me.suit === 'wraith' && me.energy >= 34) {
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
    } else if (me.wallT > 0 && me.vel.y < -1.5) {
      // Wall run: cling for a moment instead of dropping
      me.vel.y = -1.5;
      me.wallT -= dt;
    }
  }

  if (me.grounded) me.energy += me.thrusting ? 0 : def.regen * dt;
  else if (!me.thrusting && !(def.lift && input.firing)) me.energy += def.regen * (def.lift ? 0.12 : 0.3) * dt;
  me.energy = me.overT > 0 ? 100 : Math.max(0, Math.min(100, me.energy));
  if (isMarine) addCharge((inCore(me.pos) && !coreContested() ? 9 : 1) * dt);
}
