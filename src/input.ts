/** Keyboard and mouse while playing, and which key does what. Fingers are in touch.ts and feed the same things. */
import { CALLABLE } from './suits.ts';
import { settings, me, saveSettings, S } from './state.ts';
import { canvas } from './scene.ts';
import { showInfo } from './hud.ts';
import { share } from './net.ts';
import { callSuit } from './skills.ts';
import { enterArena, openPause } from './menu.ts';

/** What the player is pressing. The `Pressed` flags are consumed by whoever acts on them. */
export const input = {
  jumpPressed: false,
  /** the slide and dash key */
  burstPressed: false,
  altHeld: false,
  altPressed: false,
  abilityPressed: false,
  firing: false,
  /** the trigger being pulled; `firing` lasts while it is held */
  firePressed: false,
  reloadPressed: false,
  swapPressed: false,
  /** the touch stick: right and forward, from -1 to 1 */
  moveX: 0,
  moveY: 0,
};

/** Held keys, by their usual code: with jump moved to F, holding F puts 'Space' in here. */
export const keys = new Set<string>();

/** Keys that are really down, also while a menu is up, so that running on after a pause needs no second press. */
const down = new Set<string>();
const RUNNING = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'];

/** Keys the player can change, by their usual code. */
export const ACTIONS: [code: string, label: string][] = [
  ['KeyW', 'Forward'],
  ['KeyS', 'Back'],
  ['KeyA', 'Left'],
  ['KeyD', 'Right'],
  ['Space', 'Jump, take off, rise'],
  ['ShiftLeft', 'Sprint, fly fast'],
  ['KeyC', 'Slide, dash'],
  ['KeyR', 'Reload'],
  ['KeyQ', 'Swap gun on foot'],
  ['KeyE', 'Ability'],
  ['KeyX', 'Scrap suit (hold)'],
  ['F1', 'Suit info (hold)'],
];

/** The key that does an action now. */
export const keyFor = (action: string) => settings.keys[action] ?? action;

// A key saved before an action existed can be that action's usual one. The newcomer gets the key that was left free
for (const [action] of ACTIONS) {
  if (settings.keys[action]) continue;
  const other = (key: string) => ACTIONS.find(([a]) => a !== action && keyFor(a) === key)?.[0];
  let key = action;
  for (let a = other(key); a; a = other(key)) key = a;
  if (key !== action) settings.keys[action] = key;
}

export function keyName(code: string) {
  const arrows: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  return arrows[code] ?? code.replace(/^Key|(?<=^Shift)(Left|Right)$/g, '').replace(/^Numpad/, 'Num ');
}

/** Gives an action a new key. A key already in use swaps over. Returns what is wrong with the key, if anything. */
export function rebind(action: string, code: string) {
  if (/^(Control|Alt|Meta|F([2-9]|1\d))/.test(code)) return 'The browser needs that key. Try another.';
  if (/^Digit/.test(code)) return 'That key is taken: 1 to 9 call suits.';
  const other = ACTIONS.find(([a]) => a !== action && keyFor(a) === code)?.[0];
  const old = keyFor(action);
  if (other) settings.keys[other] = old;
  settings.keys[action] = code;
  saveSettings();
}

/** What a pressed key stands for, as a usual code. */
function meaning(code: string) {
  const action = ACTIONS.find(([a]) => keyFor(a) === code)?.[0];
  if (action) return action;
  if (code === 'ShiftRight' && keyFor('ShiftLeft') === 'ShiftLeft') return 'ShiftLeft';
  // Its action has moved to another key
  return settings.keys[code] ? '' : code;
}

addEventListener('keydown', (e) => {
  if (e.isTrusted) down.add(e.code);
  // Leave typing alone while a menu is up
  if (!S.locked) return;
  // With the mouse captured, the browser itself takes Escape
  if (e.code === 'Escape' && !captured()) return control(false);
  const code = meaning(e.code);
  if (e.code === 'Tab' || (ACTIONS.some(([a]) => a === code) && !e.ctrlKey && !e.metaKey)) e.preventDefault();
  keys.add(code);
  if (e.repeat) return;
  if (code === 'Space') input.jumpPressed = true;
  if (code === 'KeyC') input.burstPressed = true;
  if (code === 'KeyE') input.abilityPressed = true;
  if (code === 'KeyQ') input.swapPressed = true;
  if (code === 'KeyR' && S.match.phase !== 'end') input.reloadPressed = true;
  else if (code === 'KeyR') {
    me.ready = S.match.n;
    share();
  }
  if (code === 'F1') showInfo(true);
  const n = code.startsWith('Digit') ? Number(code.slice(5)) - 1 : -1;
  if (CALLABLE[n]) callSuit(CALLABLE[n]);
});

addEventListener('keyup', (e) => {
  down.delete(e.code);
  const code = meaning(e.code);
  keys.delete(code);
  if (code === 'F1') showInfo(false);
});

addEventListener('blur', () => {
  keys.clear();
  down.clear();
  input.firing = false;
});

addEventListener('mousedown', (e) => {
  if (!S.locked) return;
  // A click while playing by touch: the player has picked up the mouse
  if (!captured()) return void takeMouse();
  if (e.button === 0) input.firing = input.firePressed = true;
  if (e.button === 2) {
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
  if (!S.locked || !captured()) return;
  const sens = (me.ads ? 0.0012 * settings.aimSens : 0.0022) * settings.sens;
  me.yaw -= e.movementX * sens;
  me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - e.movementY * sens * (settings.invertY ? -1 : 1)));
});

export const captured = () => document.pointerLockElement === canvas;

/** Gives the player control, or takes it away, which opens the pause menu. */
export function control(on: boolean) {
  S.locked = on;
  if (on) {
    for (const code of down) if (RUNNING.includes(meaning(code))) keys.add(meaning(code));
    return enterArena();
  }
  showInfo(false);
  input.firing = false;
  input.altHeld = false;
  keys.clear();
  openPause();
}

document.addEventListener('pointerlockchange', () => control(captured()));

/**
 * Ask for the mouse's own movement, without the speed-up the system adds for pointing. Not every system can,
 * and in Firefox on Windows it makes fast mice jump (bug 2055058).
 */
let raw = !navigator.userAgent.includes('Firefox');

function askForMouse() {
  return new Promise<boolean>((done) => {
    const settle = () => {
      document.removeEventListener('pointerlockchange', settle);
      document.removeEventListener('pointerlockerror', settle);
      clearTimeout(timer);
      done(captured());
    };
    const timer = setTimeout(settle, 1000);
    document.addEventListener('pointerlockchange', settle);
    document.addEventListener('pointerlockerror', settle);
    // Some browsers answer with a promise, others only with the events
    Promise.resolve(canvas.requestPointerLock(raw ? { unadjustedMovement: true } : undefined)).catch((e) => {
      if (e?.name === 'NotSupportedError') raw = false;
      settle();
    });
  });
}

/** Captures the mouse. Browsers refuse for about a second after Escape gave it back, so this keeps asking. */
export async function takeMouse() {
  // Phones and tablets have no such thing, even with a mouse connected
  if (!canvas.requestPointerLock) return false;
  for (const until = performance.now() + 3000; performance.now() < until; ) {
    if (await askForMouse()) return true;
    await new Promise((r) => setTimeout(r, 120));
  }
  return false;
}
