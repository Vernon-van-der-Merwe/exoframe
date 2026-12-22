/** Starts the game and runs the frame loop. */
import { SUITS } from './suits.ts';
import { me, remotes, rockets, standings, dev, S } from './state.ts';
import { renderer, scene, camera, fx } from './scene.ts';
import { drawMatch, drawScore, drawHud } from './hud.ts';
import { el } from './dom.ts';
import { input } from './input.ts';
import { connect, sync } from './net.ts';
import { bots, updateBots, tickMatch } from './session.ts';
import { updateRemotes, updateDrones } from './fighters.ts';
import { weaponsLocked, fire, updateRockets, applyDamage, respawn } from './combat.ts';
import { updateSkills } from './skills.ts';
import { updateMe } from './movement.ts';
import { updateCamera } from './view.ts';
import { updateSound } from './sound.ts';
import './style.css';

let lastScore = 0;

let last = performance.now();

function frame(t: number) {
  const dt = Math.min((t - last) / 1000, 1 / 30);
  last = t;
  S.now = t / 1000;

  updateMe(dt);
  updateCamera();
  if (input.firing && S.locked && !me.dead && !weaponsLocked() && S.now >= me.nextShot) {
    const w = SUITS[me.suit].weapon;
    me.nextShot = S.now + 1 / w.rate;
    me.cloakT = 0;
    fire(w, me.ads ? 0.3 : 1);
  }
  updateSkills(dt);
  updateBots(dt);
  updateRemotes(dt);
  updateDrones();
  updateRockets(dt);
  fx.update(dt);
  updateSound(dt);
  if (S.now - lastScore > 0.5) {
    lastScore = S.now;
    drawScore();
    drawMatch();
  }
  sync();
  drawHud();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Testing shortcut: add ?dev to the address to start with a full suit charge
if (dev) {
  me.charge = 100;
  Object.assign(window, { exo: { me, S, remotes, bots, rockets, standings, applyDamage, match: () => S.match } });
}

el.go.disabled = true;

el.start.classList.add("hidden");

// Pick a spot to look out from, but stay out of play until Deploy
respawn();

me.dead = true;

me.respawnAt = Infinity;

requestAnimationFrame(frame);

setInterval(tickMatch, 250);

connect();
