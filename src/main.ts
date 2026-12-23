/** Starts the game and runs the frame loop. */
import { me, remotes, rockets, standings, dev, S } from './state.ts';
import { render, fx } from './scene.ts';
import { drawMatch, drawScore, drawHud } from './hud.ts';
import { sync } from './net.ts';
import { startMenu, updateMenu } from './menu.ts';
import { pulse } from './online.ts';
import { bots, lastTick, updateBots, tickMatch } from './session.ts';
import { updateRemotes, updateDrones } from './fighters.ts';
import { updateBodies } from './bodies.ts';
import { updateGun, updateRockets, applyDamage, respawn } from './combat.ts';
import { updateTips } from './tips.ts';
import { updateSkills } from './skills.ts';
import { updatePads } from './pads.ts';
import { updateMe } from './movement.ts';
import { updateCamera } from './view.ts';
import { updateSound } from './sound.ts';
import { updateTouch } from './touch.ts';
import { updateGamepad } from './gamepad.ts';
import { updateReplay } from './replay.ts';
import { mode } from './mode.ts';
import './style.css';

let lastScore = 0;

let last = performance.now();

/** One step of the game. Skipped while a solo game is paused, so nothing in it moves or counts down. */
function step(dt: number) {
  if (mode.on) return mode.on.step(dt);
  updateMe(dt);
  updateMenu(dt);
  updateCamera();
  updateGun(dt);
  updateSkills(dt);
  updateBots(dt);
  updateRemotes(dt);
  updateBodies(dt, S.now);
  updateDrones();
  updatePads(dt);
  updateRockets(dt);
  updateReplay();
  updateTips();
  fx.update(dt);
}

function frame(t: number) {
  // Below zero for one frame after the page was hidden, see unseen()
  const gone = Math.max(0, t - last) / 1000;
  const dt = Math.min(gone, 1 / 30);
  updateTouch();
  updateGamepad(Math.min(gone, 0.1));
  if (!S.paused) {
    S.now += gone;
    step(dt);
  }
  last = t;
  updateSound(dt);
  if (!mode.on && S.now - lastScore > 0.5) {
    lastScore = S.now;
    drawScore();
    drawMatch();
  }
  if (mode.on) mode.on.draw();
  else {
    sync();
    drawHud();
  }

  render();
  requestAnimationFrame(frame);
}

/** Carries the game on while the page is hidden, in steps no longer than a slow frame's. */
function unseen() {
  if (!document.hidden || !S.online) return;
  const t = performance.now();
  for (let left = Math.min((t - last) / 1000, 0.25); left > 0; left -= 1 / 30) {
    const dt = Math.min(left, 1 / 30);
    S.now += dt;
    step(dt);
  }
  last = t;
  if (mode.on) mode.on.draw();
  else sync();
  if (t - lastTick >= 250) tickMatch();
  pulse();
}

// A hidden page draws no frames, but the others in the room still see and shoot this player, and may rely on this page
// for the bots. A worker's timer keeps its pace where the page's own timers are slowed down.
let ticker: Worker | undefined;
document.addEventListener('visibilitychange', () => {
  ticker?.terminate();
  ticker = undefined;
  if (!document.hidden) return;
  ticker = new Worker('data:text/javascript,setInterval(() => postMessage(0), 50)');
  ticker.onmessage = unseen;
});

// Testing shortcut: add ?dev to the address to start with a full suit charge
if (dev) {
  me.charge = 100;
  Object.assign(window, { exo: { me, S, remotes, bots, rockets, standings, applyDamage, match: () => S.match } });
}

// Stay out of play until the player enters the arena; the menu moves the view around it until then
respawn();

me.dead = true;

me.respawnAt = Infinity;

requestAnimationFrame(frame);

setInterval(tickMatch, 250);

startMenu();
