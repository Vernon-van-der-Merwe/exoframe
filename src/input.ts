/** Keyboard, mouse and the start screen controls. */
import { CALLABLE } from './suits.ts';
import { settings, me, saveSettings, S } from './state.ts';
import { canvas } from './scene.ts';
import { showInfo } from './hud.ts';
import { el } from './dom.ts';
import { share } from './net.ts';
import { respawn } from './combat.ts';
import { callSuit } from './skills.ts';
import { unlockAudio } from './sound.ts';

/** What the player is pressing. The `Pressed` flags are consumed by whoever acts on them. */
export const input = {
  jumpPressed: false,
  dashPressed: false,
  slidePressed: false,
  altHeld: false,
  altPressed: false,
  abilityPressed: false,
  firing: false,
};

export const keys = new Set<string>();

addEventListener('keydown', (e) => {
  // Leave typing alone while the lobby or start screen is up
  if (!S.locked) return;
  if (e.code === 'Space' || e.code === 'Tab' || e.code === 'F1') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') input.jumpPressed = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.dashPressed = true;
  if (e.code === 'KeyC') input.slidePressed = true;
  if (e.code === 'KeyE') input.abilityPressed = true;
  if (e.code === 'KeyR' && S.match.phase === 'end') {
    me.ready = S.match.n;
    share();
  }
  if (e.code === 'F1') showInfo(true);
  const n = e.code.startsWith('Digit') ? Number(e.code.slice(5)) - 1 : -1;
  if (CALLABLE[n]) callSuit(CALLABLE[n]);
});

addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'F1') showInfo(false);
});

addEventListener('blur', () => {
  keys.clear();
  input.firing = false;
});

addEventListener('mousedown', (e) => {
  if (e.button === 0 && S.locked) input.firing = true;
  if (e.button === 2 && S.locked) {
    input.altHeld = true;
    input.altPressed = true;
  }
});

addEventListener('mouseup', (e) => {
  if (e.button === 0) input.firing = false;
  if (e.button === 2) input.altHeld = false;
});

addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('mousemove', (e) => {
  if (!S.locked) return;
  const sens = (me.ads ? 0.0012 : 0.0022) * settings.sens;
  me.yaw -= e.movementX * sens;
  me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - e.movementY * sens));
});

document.addEventListener('pointerlockchange', () => {
  S.locked = document.pointerLockElement === canvas;
  el.start.classList.toggle('hidden', S.locked);
  if (S.locked && !me.deployed) {
    me.deployed = true;
    el.go.textContent = 'RESUME';
    respawn();
    share();
  }
  if (!S.locked) {
    showInfo(false);
    input.firing = false;
    input.altHeld = false;
    keys.clear();
  }
});

el.go.addEventListener('click', () => {
  unlockAudio();
  canvas.requestPointerLock();
});

el.invite.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    el.invite.textContent = 'LINK COPIED';
  } catch {
    el.invite.textContent = 'COPY THE ADDRESS BAR INSTEAD';
  }
  setTimeout(() => (el.invite.textContent = 'COPY INVITE LINK'), 2500);
});

for (const key of ['sens', 'vol', 'music'] as const) {
  el[key].value = String(settings[key]);
  el[key].addEventListener('input', () => {
    settings[key] = Number(el[key].value);
    saveSettings();
  });
}
