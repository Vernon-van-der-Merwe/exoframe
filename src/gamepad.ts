/**
 * Playing with a controller, on a computer or clamped round a phone, and going through the menus with it. Feeds the same
 * `input` and `keys` as the mouse and keyboard. Buttons are known by where they sit: see gamepad-map.ts.
 */
import { turnPace } from './aim.ts';
import { roundsIn } from './ammo.ts';
import { weaponsLocked } from './combat.ts';
import { el } from './dom.ts';
import { inOrder, NAMES, printedOn, readPad, runStick, trim, watchAxes, type Pressed, type Printed, type Seen } from './gamepad-map.ts';
import { showInfo, span, toast } from './hud.ts';
import { input, keys } from './input.ts';
import { back, say } from './menu.ts';
import { share } from './net.ts';
import { skip } from './replay.ts';
import { stage } from './scene.ts';
import { callSuit } from './skills.ts';
import { silent, unlockAudio } from './sound.ts';
import { me, S, saveSettings, settings } from './state.ts';
import { CALLABLE, SUITS } from './suits.ts';
import { stopPlay, use } from './touch.ts';

// ---- which button does what

/** What a button can do, what the settings call it, and the place of the usual button. */
export const ACTIONS: [id: string, label: string, place: number][] = [
  ['fire', 'Fire', 7],
  ['alt', 'Aim, second weapon', 6],
  ['jump', 'Jump, take off, rise', 0],
  ['burst', 'Slide, dash', 1],
  ['burst2', 'Slide, dash (also)', 4],
  ['ability', 'Ability', 5],
  ['reload', 'Reload, rematch', 2],
  ['swap', 'Swap gun, scrap suit (hold)', 3],
  ['sprint', 'Sprint, fly fast', 10],
  ...CALLABLE.map((id, i): [string, string, number] => [id, `Call ${SUITS[id].name}`, [12, 15, 13, 14][i]]),
  ['info', 'What your weapons do (hold)', 8],
  ['pause', 'Pause', 9],
];

const place = (action: string) => settings.padKeys[action] ?? ACTIONS.find(([a]) => a === action)![2];

/** Gives an action another button. One already in use swaps over. */
function rebind(action: string, to: number) {
  const other = ACTIONS.find(([a]) => a !== action && place(a) === to)?.[0];
  if (other) settings.padKeys[other] = place(action);
  settings.padKeys[action] = to;
  saveSettings();
}

let printed: Printed = 'plain';
const names = () => NAMES[settings.padNames === 'auto' ? printed : (settings.padNames as Printed)] ?? NAMES.plain;

/** What stands on the button that does this. */
export const buttonFor = (action: string) => names()[place(action)] ?? `Button ${place(action)}`;

// ---- the controller in use

const android = /Android/.test(navigator.userAgent);
/** By the browser's own number for each controller. */
const seen = new Map<number, Seen>();
/** The controller that was used last. */
let active = -1;
let pad: Gamepad | undefined;
let now: Pressed | undefined;
/** Buttons held since before they could mean anything here, such as the one that started the game. Ignored until let go. */
const stale = new Set<number>();
let was: boolean[] = [];
let scene = '';

const HELD = 0.35;
const isDown = (i: number) => !!now && now.buttons[i] > HELD && !stale.has(i);
const pressed = (i: number) => isDown(i) && !was[i];

/** The one being used: of several, the one with something pressed. Anything else that plugs in, like pedals, is left out. */
function look() {
  const all = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p?.connected && p.buttons.length >= 8 && p.axes.length >= 2);
  for (const index of seen.keys()) if (!all.some((p) => p.index === index)) seen.delete(index);
  let busy = false;
  // A window in the background gets nothing, whatever is pressed
  const here = document.hasFocus();
  let found: [Gamepad, Pressed] | undefined;
  for (const p of all) {
    const past = watchAxes(p, seen.get(p.index));
    seen.set(p.index, past);
    const read = readPad(p, past, android, settings.padSwap);
    // A stick counts once it has really moved: some report a corner until they are touched
    const sticks = [read.left, read.right].some(([x, y]) => Math.hypot(x, y) > 0.5) && past.high.some((v, i) => v - past.low[i] > 0.3);
    const using = here && (sticks || read.buttons.some((v) => v > HELD));
    if (p.index === active ? !busy : using && !busy) found = [p, read];
    if (using) busy = true;
  }
  if (found) {
    if (found[0].index !== active) printed = printedOn(found[0].id);
    active = found[0].index;
  }
  pad = found?.[0];
  now = here ? found?.[1] : undefined;
  return busy;
}

function lost() {
  active = -1;
  if (!S.gamepad) return;
  const playing = S.locked;
  use(S.touch ? 'touch' : 'mouse');
  if (playing) stopPlay();
  if (me.deployed) say('The controller is gone. Connect it again, or carry on without it.');
}

// ---- playing

let sprinting = false;
let firing = false;
let aiming = false;
/** Until when a pull still counts as wanting the second weapon, for one that comes while flying fast. */
let altUntil = 0;
const mine = new Set<string>();

function hold(next: Set<string>) {
  for (const k of mine) if (!next.has(k)) (keys.delete(k), mine.delete(k));
  for (const k of next) if (!mine.has(k)) (keys.add(k), mine.add(k));
}

/** Lets go of everything it holds, and of nothing that the keyboard or a finger holds. */
function letGo() {
  hold(new Set());
  if (firing) input.firing = false;
  if (aiming) input.altHeld = false;
  firing = aiming = sprinting = false;
  altUntil = 0;
  input.moveX = input.moveY = 0;
}

/** Radians a second with the stick all the way over, to the side and up. */
const TURN = 3.9;
const NOD = 2.5;

function play(dt: number) {
  const [mx, my, far] = runStick(now!.left);
  const [lx, ly] = trim(now!.right, 0.12, 1.9);
  const down = (action: string) => isDown(place(action));
  const hit = (action: string) => pressed(place(action));
  const foot = me.suit === 'marine';
  const air = !!SUITS[me.suit].fly && !me.grounded;

  const k = dt * settings.padSens * (me.ads ? 0.45 * settings.padAimSens : 1) * (lx || ly ? turnPace() : 1);
  me.yaw -= lx * TURN * k;
  me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - ly * NOD * k * (settings.invertY ? -1 : 1)));

  input.moveX = mx;
  input.moveY = -my;

  const fire = down('fire');
  if (hit('fire')) input.firePressed = true;
  if (fire !== firing) input.firing = firing = fire;
  const aim = foot && down('alt');
  if (aim !== aiming) input.altHeld = aiming = aim;
  if (hit('alt')) altUntil = S.now + 0.4;
  if (S.now < altUntil && !weaponsLocked()) {
    input.altPressed = true;
    altUntil = 0;
  }

  if (hit('sprint')) sprinting = !sprinting;
  if (far < 0.3) sprinting = false;
  const next = new Set<string>();
  // Flying flat out locks the weapons, so in the air the stick alone does not do it, and shooting comes first
  if (air ? sprinting && !fire && S.now > altUntil : sprinting || far > 0.92) next.add('ShiftLeft');
  if (down('jump')) next.add('Space');
  if (down('burst') || down('burst2')) next.add('KeyC');
  if (down('swap') && !foot) next.add('KeyX');
  hold(next);

  if (stage.on && (hit('jump') || hit('burst'))) return skip();
  if (hit('jump')) input.jumpPressed = true;
  if (hit('burst') || hit('burst2')) input.burstPressed = true;
  if (hit('ability')) input.abilityPressed = true;
  if (hit('swap') && foot) input.swapPressed = true;
  if (hit('reload')) {
    if (S.match.phase !== 'end') input.reloadPressed = true;
    else {
      me.ready = S.match.n;
      share();
    }
  }
  for (const id of CALLABLE) if (hit(id)) callSuit(id);
  if (hit('info')) showInfo(true);
  else if (was[place('info')] && !down('info')) showInfo(false);
  if (hit('pause')) stopPlay();
}

// ---- shaking

function shake(strong: number, weak: number, ms: number) {
  if (!settings.vibrate) return;
  try {
    pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch(() => {});
  } catch {
    // This one cannot
  }
}

let hurtAt = me.hurtAt;
let rounds = 0;
let gun = '';
function feel() {
  const left = roundsIn(me);
  const which = `${me.suit} ${me.held}`;
  const heavy = me.suit === 'marine' ? 0 : 0.2;
  if (me.hurtAt !== hurtAt) shake(0.7, 0.5, 150);
  else if (which === gun && left < rounds && !me.dead) shake(0.12 + heavy, 0.35 + heavy, 60);
  else if (!S.paused && me.moments.some((m) => m === 'land' || m === 'slam')) shake(Math.min(1, me.fell / 30), 0.1, 110);
  [hurtAt, rounds, gun] = [me.hurtAt, left, which];
}

// ---- menus

const screen = () => el.menu.querySelector<HTMLElement>('section:not([hidden])')!;
const press = (code: string, at: Element = document.activeElement ?? document.body) => at.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));

/** Moves the highlight to the nearest thing in a direction, or round to the other end. */
function step(dx: number, dy: number) {
  const all = [...screen().querySelectorAll<HTMLElement>('button, input, select')].filter((n) => n.tabIndex >= 0 && n.offsetParent && !(n as HTMLButtonElement).disabled);
  const at = document.activeElement as HTMLElement;
  if (!all.length) return;
  const go = (n: HTMLElement) => {
    n.focus({ preventScroll: true });
    n.scrollIntoView({ block: 'nearest' });
  };
  if (!all.includes(at)) return go(all[0]);
  const a = at.getBoundingClientRect();
  let best: HTMLElement | undefined;
  let least = Infinity;
  for (const n of all) {
    const b = n.getBoundingClientRect();
    const on = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom;
    if (n === at || on < -4) continue;
    const aside = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    if (dx && aside) continue;
    const off = Math.abs(dx ? b.top + b.height / 2 - a.top - a.height / 2 : b.left - a.left);
    // Nothing straight above or below: the first in that row, which is where the main button is
    const cost = Math.max(0, on) + (aside ? 4 + b.left * 0.02 : off * 0.02);
    if (cost < least) [least, best] = [cost, n];
  }
  if (best) go(best);
  else if (dy) go(dy > 0 ? all[0] : all[all.length - 1]);
}

function side(by: number) {
  const at = document.activeElement;
  if (at instanceof HTMLSelectElement || at?.matches('[role=tab]')) press(by > 0 ? 'ArrowRight' : 'ArrowLeft');
  else if (at instanceof HTMLInputElement && at.type === 'range') {
    if (by > 0) at.stepUp();
    else at.stepDown();
    at.dispatchEvent(new Event('input', { bubbles: true }));
  } else step(by, 0);
}

function accept() {
  const at = document.activeElement as HTMLElement | null;
  if (!at || !screen().contains(at)) return step(0, 1);
  if (at instanceof HTMLSelectElement) {
    if (at.disabled) return;
    at.selectedIndex = (at.selectedIndex + 1) % at.length;
    at.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (at instanceof HTMLInputElement && at.type === 'text') say(S.touch ? 'Tap the box to type.' : 'Type it with the keyboard.');
  else if (at instanceof HTMLInputElement && at.type === 'range') return;
  else at.click();
}

let moveAt = 0;
let moving = '';
function browse(dt: number) {
  if (testing || waiting) return tryOut();
  const [x, y] = trim(now!.left, 0.5);
  const way = isDown(12) || y < -0.3 ? 'up' : isDown(13) || y > 0.3 ? 'down' : isDown(14) || x < -0.3 ? 'left' : isDown(15) || x > 0.3 ? 'right' : '';
  const t = performance.now();
  if (way && (way !== moving || t > moveAt)) {
    moveAt = t + (way !== moving ? 380 : document.activeElement?.matches('[type=range]') ? 45 : 110);
    if (way === 'up' || way === 'down') step(0, way === 'up' ? -1 : 1);
    else side(way === 'left' ? -1 : 1);
  }
  moving = way;
  el.menu.scrollTop += trim(now!.right, 0.2)[1] * dt * 900;
  const paused = screen().dataset.screen === 'pause';
  if (pressed(0)) accept();
  else if (pressed(1) || (paused && pressed(9))) {
    if (paused) el.menu.querySelector<HTMLElement>('[data-do=resume]')!.click();
    else if (el.keys.querySelector('.waiting')) press('Escape');
    else back();
  } else if (pressed(4) || pressed(5)) {
    const tab = screen().querySelector<HTMLElement>('[role=tab][aria-selected=true]');
    const next = (pressed(5) ? tab?.nextElementSibling : tab?.previousElementSibling) as HTMLElement | null | undefined;
    next?.focus();
    next?.click();
  }
}

// ---- the controller's page in the settings

/** The action waiting for its new button, and until when the page only shows what is pressed. */
let waiting = '';
let testing = 0;
const QUIET = 5000;

function tryOut() {
  const t = performance.now();
  if (waiting) {
    const i = now!.buttons.findIndex((_, i) => pressed(i));
    if (i >= 0) rebind(waiting, i);
    if (i >= 0 || t > testing) {
      const row = `[data-pad=${waiting}]`;
      waiting = '';
      testing = 0;
      say('');
      drawPad();
      el.padKeys.querySelector<HTMLElement>(row)?.focus();
    }
    return;
  }
  if (now!.buttons.some((v) => v > 0.1) || [now!.left, now!.right].some(([x, y]) => Math.hypot(x, y) > 0.3)) testing = t + QUIET;
  if (t > testing) endTest();
}

function endTest() {
  testing = 0;
  if (waiting) {
    waiting = '';
    drawPad();
  }
  say('');
}

el.padTest.addEventListener('click', () => {
  if (testing) return endTest();
  testing = performance.now() + QUIET;
  say('Press anything. This stops when nothing has been pressed for 5 seconds.');
});
el.padKeys.addEventListener('click', (e) => {
  const action = (e.target as HTMLElement).dataset.pad;
  if (!action) return;
  if (!pad) return say('Connect a controller first, and press a button on it.', 4);
  waiting = action;
  testing = performance.now() + QUIET;
  drawPad();
  say('Press the new button, or wait to keep the old one.');
});

const lights: HTMLElement[] = [];

/** The names on this page, after something about them changed. */
export function drawPad() {
  if (!lights.length) {
    for (let i = 0; i < 17; i++) lights.push(document.createElement('kbd'));
    el.padLights.append(...lights);
  }
  lights.forEach((n, i) => (n.textContent = names()[i]));
  el.padKeys.replaceChildren(
    ...ACTIONS.map(([action, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.pad = action;
      b.textContent = waiting === action ? 'Press' : buttonFor(action);
      b.classList.toggle('waiting', waiting === action);
      const row = document.createElement('label');
      row.append(span(label), b);
      return row;
    }),
  );
}

let drawn = '';
/** Shows what is pressed, as it is pressed. */
function light() {
  if (!el.padLights.offsetParent) {
    if (testing) endTest();
    return;
  }
  const which = `${pad?.index} ${printed}`;
  if (which !== drawn) {
    drawn = which;
    drawPad();
  }
  el.padName.textContent = pad ? pad.id : 'Connect a controller, then press a button on it.';
  lights.forEach((n, i) => n.classList.toggle('on', (now?.buttons[i] ?? 0) > HELD));
  for (const [node, at] of [[el.padLeft, now?.left], [el.padRight, now?.right]] as const) (node.firstElementChild as HTMLElement).style.translate = at ? `${at[0] * 16}px ${at[1] * 16}px` : '';
  if (!pad) return void (el.padRaw.textContent = '');
  const sent = pad.buttons.flatMap((b, i) => (b.pressed || b.value > 0.1 ? [i] : []));
  el.padRaw.textContent = `Sends: ${sent.length ? `button ${sent.join(', ')}` : 'no button'} · sticks ${pad.axes.map((v) => v.toFixed(1)).join(' ')} · ${pad.mapping === 'standard' ? 'standard order' : inOrder(pad, android) ? 'phone order' : 'its own order'}, ${pad.buttons.length} buttons`;
}

// ---- every frame

/** Once a frame, before anything moves. */
export function updateGamepad(dt: number) {
  const busy = look();
  if (active >= 0 && !pad) lost();
  if (busy && !S.gamepad) {
    // The press that wakes it does nothing else
    use('gamepad');
    now?.buttons.forEach((v, i) => v > HELD && stale.add(i));
    unlockAudio();
    if (!S.locked && silent()) say(S.touch ? 'Tap the screen once to turn the sound on.' : 'Press any key or click once to turn the sound on.', 6);
  }
  const place = !S.gamepad ? '' : S.locked ? 'play' : 'menu';
  if (place !== scene) {
    if (scene === 'play') letGo();
    now?.buttons.forEach((v, i) => v > HELD && stale.add(i));
    scene = place;
    moving = 'stale';
    if (place === 'play' && silent()) setTimeout(() => silent() && toast(S.touch ? 'Tap once for sound' : 'Press a key once for sound'), 600);
  }
  for (const i of stale) if (!now || now.buttons[i] <= HELD) stale.delete(i);
  if (now && scene === 'play') play(dt);
  else if (scene === 'play') letGo();
  else if (now && scene === 'menu') browse(dt);
  if (scene === 'play') feel();
  light();
  was = now ? now.buttons.map((_, i) => isDown(i)) : [];
}
