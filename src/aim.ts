/** Aim help for thumbs, on a touch screen or a controller. The mouse never uses it. */
import * as THREE from 'three';
import { me, remotes, settings } from './state.ts';
import { SIZES } from './suits.ts';
import { camPos, fwd } from './view.ts';
import { rayWorld } from './world.ts';

const to = new THREE.Vector3();
/** Radians around an enemy in which turning gets slower. */
const NEAR = 0.05;

/** How fast to turn: down to half while the crosshair passes a visible enemy. It never turns the view itself. */
export function turnPace() {
  let k = 1;
  if (!settings.aimHelp || me.dead) return k;
  for (const r of remotes.values()) {
    if (r.dead || !r.seen || (r.cloaked && !r.spotted) || r.protected) continue;
    const { height } = SIZES[r.suit];
    to.copy(r.pos).setY(r.pos.y + height * 0.55).sub(camPos);
    const far = to.length();
    if (far < 1 || far > 120) continue;
    to.divideScalar(far);
    const off = Math.acos(Math.min(1, to.dot(fwd))) - Math.atan((height * 0.4) / far);
    if (off > NEAR || rayWorld(camPos, to) < far - 0.6) continue;
    k = Math.min(k, 0.5 + 0.5 * Math.max(0, off / NEAR));
  }
  return k;
}
