/**
 * Playing by touch: a stick under the left thumb, looking with the right one, and buttons that also turn the view when
 * dragged. Feeds the same `input` and `keys` as the mouse and keyboard, so the rules of the game know nothing about it.
 */
import * as THREE from 'three';
import { gunOf, roundsIn } from './ammo.ts';
import { weaponsLocked } from './combat.ts';
import { showInfo } from './hud.ts';
import { captured, control, input, keys } from './input.ts';
import { asApp } from './install.ts';
import { share } from './net.ts';
import { skip } from './replay.ts';
import { stage } from './scene.ts';
import { callSuit } from './skills.ts';
import { handheld, me, remotes, S, settings } from './state.ts';
import { CALLABLE, PIERCER, SIZES, SUITS } from './suits.ts';
import { camPos, fwd } from './view.ts';
import { rayWorld } from './world.ts';

const layer = document.getElementById('touch')!;
const stick = document.getElementById('stick')!;
const turnNote = document.getElementById('turn')!;

// ---- touch or mouse: whichever was used last

let settling = 0;
function use(touch: boolean) {
  if (S.touch === touch) return;
  S.touch = touch;
  letGo();
  clearTimeout(settling);
  // The menu changes size with this, so not between a tap landing and its click
  settling = window.setTimeout(dress, S.locked ? 0 : 350);
}
const dress = () => document.body.classList.toggle('touch', S.touch);

S.touch = handheld;
dress();

addEventListener('pointerdown', (e) => use(e.pointerType !== 'mouse'), true);
addEventListener(
  'pointermove',
  // A nudged mouse on the desk does not end a game being played by touch; clicking does
  (e) => e.pointerType === 'mouse' && (e.movementX || e.movementY) && (!wanted || captured()) && use(false),
  true,
);
addEventListener('keydown', (e) => (!wanted || captured()) && !(e.target as Element).matches?.('input[type=text]') && use(false), true);

// ---- in and out of play

/** The player wants to be playing by touch. Held sideways, they are. */
let wanted = false;
const upright = matchMedia('(orientation: portrait)');

function settle() {
  const turned = wanted && upright.matches;
  document.body.classList.toggle('turn', turned);
  if (!wanted || S.locked !== turned) return;
  letGo();
  control(!turned);
}
upright.addEventListener('change', settle);

export function startTouch() {
  wanted = true;
  dress();
  // The back button then means the menu, not leaving the page
  if (/Android/.test(navigator.userAgent) && !history.state?.play) history.pushState({ play: true }, '');
  if (!asApp() && !document.fullscreenElement) {
    document.documentElement
      .requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => {});
  }
  settle();
}

export function stopTouch() {
  wanted = false;
  letGo();
  document.body.classList.remove('turn');
  if (captured()) document.exitPointerLock();
  else if (S.locked) control(false);
}

const away = () => wanted && stopTouch();
turnNote.addEventListener('click', away);
addEventListener('popstate', away);
addEventListener('pagehide', away);
document.addEventListener('fullscreenchange', () => !document.fullscreenElement && away());
document.addEventListener('visibilitychange', () => document.hidden && away());
document.addEventListener('pointerlockchange', () => {
  if (!captured()) return;
  // The mouse took over
  wanted = false;
  dress();
});

// ---- buttons

interface Button {
  id: string;
  label: () => string;
  /** whether it can be used now */
  show: () => boolean;
  down?: () => void;
  /** a key it holds down */
  key?: string;
  /** seconds until it works again */
  wait?: () => number;
  on?: () => boolean;
  /** a number under the label */
  count?: () => number;
  color?: number;
}

/** Aiming stays on until the next tap, so the thumb is free to fire. */
let aiming = false;
/** Until when a tap still counts as holding fire, and as wanting the second weapon. */
let fireUntil = 0;
let altUntil = 0;

const alive = () => !me.dead && S.match.phase !== 'end';
const onFoot = () => me.suit === 'marine';
const inAir = () => !!SUITS[me.suit].fly && !me.grounded;

const BUTTONS: Button[] = [
  { id: 'fire', label: () => 'Fire', count: () => roundsIn(me), show: alive, down: () => ((input.firePressed = true), (fireUntil = S.now + 0.06)) },
  {
    id: 'alt',
    label: () => SUITS[me.suit].secondary.name,
    show: () => alive() && me.suitT >= 1,
    down: () => (onFoot() ? (aiming = !aiming) : (altUntil = S.now + 0.4)),
    wait: () => me.cd2,
    on: () => aiming,
  },
  { id: 'jump', label: () => (inAir() ? 'Rise' : 'Jump'), show: alive, down: () => (input.jumpPressed = true), key: 'Space' },
  { id: 'burst', label: () => (onFoot() ? 'Slide' : 'Dash'), show: alive, down: () => (input.burstPressed = true) },
  { id: 'ability', label: () => SUITS[me.suit].ability.name, show: () => alive() && me.suitT >= 1, down: () => (input.abilityPressed = true), wait: () => me.cdE },
  { id: 'reload', label: () => 'Reload', show: () => alive() && me.suitT >= 1 && me.reloadT >= 1 && roundsIn(me) < gunOf(me).mag, down: () => (input.reloadPressed = true) },
  { id: 'swap', label: () => (me.held ? SUITS.marine.weapon.name : PIERCER.name), show: () => alive() && onFoot(), down: () => (input.swapPressed = true) },
  ...CALLABLE.map((id) => ({ id, label: () => SUITS[id].name, show: () => alive() && onFoot() && me.charge >= 100, down: () => callSuit(id), color: SUITS[id].color })),
  { id: 'scrap', label: () => 'Hold to scrap', show: () => alive() && !onFoot() && me.suitT >= 1, key: 'KeyX' },
  {
    id: 'rematch',
    label: () => 'Rematch',
    show: () => S.match.phase === 'end' && me.ready !== S.match.n,
    down: () => {
      me.ready = S.match.n;
      share();
    },
  },
  { id: 'skip', label: () => 'Skip', show: () => !!stage.on, down: skip },
  // Lies over the name in the corner
  { id: 'about', label: () => '', show: alive, down: () => showInfo(!document.getElementById('info')!.classList.contains('on')) },
  { id: 'pause', label: () => '', show: () => true, down: stopTouch },
];

const nodes = new Map<Button, HTMLElement>();
const rows = { suits: document.createElement('div'), thumb: layer };
rows.suits.id = 'suitrow';
layer.append(rows.suits);
for (const b of BUTTONS) {
  const node = document.createElement('button');
  node.type = 'button';
  node.tabIndex = -1;
  node.dataset.touch = b.id;
  node.hidden = true;
  if (b.color !== undefined) node.style.setProperty('--c', '#' + b.color.toString(16).padStart(6, '0'));
  (b.color !== undefined || b.id === 'scrap' ? rows.suits : rows.thumb).append(node);
  nodes.set(b, node);
}

/** The button under a finger, or just beside it. */
function buttonAt(x: number, y: number) {
  let near = 10;
  let found: Button | undefined;
  for (const [b, node] of nodes) {
    if (node.hidden) continue;
    const r = node.getBoundingClientRect();
    const off = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2);
    const gap = Math.abs(r.width - r.height) < 2 ? off - r.width / 2 : Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (gap < near) [near, found] = [gap, b];
  }
  return found;
}

// ---- fingers

interface Finger {
  x: number;
  y: number;
  /** the button it went down on, until it is lifted or the button goes away */
  button?: Button;
  /** where the stick is centred, for the finger that moves the player */
  from?: { x: number; y: number };
}
const fingers = new Map<number, Finger>();

/** How far the stick goes, in page pixels. Pushed all the way, it sprints. */
const REACH = 52;
let full = false;

function letGo() {
  fingers.clear();
  fireUntil = altUntil = 0;
  if (aiming) input.altHeld = false;
  aiming = false;
  hold();
}

/** Works out what is held from the fingers that are down now, so nothing can stay stuck. */
const mine = new Set<string>();
let firing = false;
function hold() {
  let x = 0;
  let y = 0;
  full = false;
  const now = new Set<string>();
  let fire = S.now < fireUntil;
  let shown = false;
  for (const f of fingers.values()) {
    if (f.button?.key) now.add(f.button.key);
    if (f.button?.id === 'fire') fire = true;
    if (!f.from) continue;
    const dx = f.x - f.from.x;
    const dy = f.y - f.from.y;
    const far = Math.hypot(dx, dy);
    const push = Math.max(0, Math.min(1, (far / REACH - 0.15) / 0.55));
    if (push) [x, y] = [(dx / far) * push, (-dy / far) * push];
    full = far > REACH * 0.95;
    const k = Math.min(1, REACH / (far || 1));
    stick.style.translate = `${f.from.x}px ${f.from.y}px`;
    (stick.firstElementChild as HTMLElement).style.translate = `${dx * k}px ${dy * k}px`;
    shown = true;
  }
  stick.classList.toggle('on', shown);
  stick.classList.toggle('full', full);
  if (!shown) stick.style.translate = (stick.firstElementChild as HTMLElement).style.translate = '';
  input.moveX = x;
  input.moveY = y;
  // In the air this means flying flat out where the player looks, which takes both hands. Shooting comes first
  if (full && (!inAir() || (y > 0.5 && !fire && S.now > altUntil))) now.add('ShiftLeft');
  for (const k of mine) if (!now.has(k)) (keys.delete(k), mine.delete(k));
  for (const k of now) if (!mine.has(k)) (keys.add(k), mine.add(k));
  if (fire !== firing) input.firing = firing = fire;
}

/** Radians per page pixel. */
const TURN = 0.0062;
let slow = 1;

function look(dx: number, dy: number) {
  const k = TURN * settings.touchSens * (me.ads ? 0.5 * settings.aimSens : 1) * slow;
  me.yaw -= dx * k;
  me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - dy * k * (settings.invertY ? -1 : 1)));
}

function onTouch(e: TouchEvent) {
  // Keeps the page still, and stops the browser from sending the same touch again as a mouse
  if (e.cancelable) e.preventDefault();
  for (const t of Array.from(e.changedTouches)) {
    const { identifier: id, clientX: x, clientY: y } = t;
    if (e.type === 'touchstart') {
      if (!S.locked) return;
      const button = buttonAt(x, y);
      const left = x < innerWidth * 0.45 && ![...fingers.values()].some((f) => f.from);
      fingers.set(id, { x, y, button, from: !button && left ? { x, y } : undefined });
      if (button?.id !== 'about') showInfo(false);
      button?.down?.();
    } else if (e.type === 'touchmove') {
      const f = fingers.get(id);
      if (!f) continue;
      if (!f.from) look(x - f.x, y - f.y);
      f.x = x;
      f.y = y;
      if (f.from) {
        // The stick comes along when the thumb goes far, so turning round never needs a long way back
        const far = Math.hypot(x - f.from.x, y - f.from.y);
        const over = far - REACH * 1.25;
        if (over > 0) {
          f.from.x += ((x - f.from.x) / far) * over;
          f.from.y += ((y - f.from.y) / far) * over;
        }
      }
    } else fingers.delete(id);
  }
  // A call or a system gesture can take fingers away without saying so
  const down = new Set(Array.from(e.touches, (t) => t.identifier));
  for (const id of fingers.keys()) if (!down.has(id)) fingers.delete(id);
  hold();
}
for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) layer.addEventListener(type, onTouch, { passive: false });
addEventListener('blur', () => S.touch && letGo());
// Pinching would zoom the page on iPhones, whatever the page says about it
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---- aim help

const to = new THREE.Vector3();
/** Radians around an enemy in which turning gets slower. */
const NEAR = 0.05;

/** Slows turning by up to half while the crosshair passes a visible enemy. It never turns the view itself. */
function drag() {
  let k = 1;
  if (!settings.aimHelp || !fingers.size || me.dead) return k;
  for (const r of remotes.values()) {
    if (r.dead || !r.seen || r.cloaked || r.protected) continue;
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

/** Once a frame, before anything moves. */
export function updateTouch() {
  if (!S.touch || !S.locked) return;
  if (!onFoot() || me.dead) aiming = false;
  slow = drag();
  layer.style.setProperty('--size', String(settings.touchSize));
  for (const [b, node] of nodes) {
    const show = b.show();
    if (node.hidden === show) node.hidden = !show;
    if (!show) {
      for (const f of fingers.values()) if (f.button === b) f.button = undefined;
      continue;
    }
    const wait = b.wait?.() ?? 0;
    const text = wait > 0 ? `${b.label()} ${Math.ceil(wait)}` : b.label();
    if (node.textContent !== text) node.textContent = text;
    node.classList.toggle('cool', wait > 0);
    if (b.count) {
      const n = String(b.count());
      if (node.dataset.n !== n) node.dataset.n = n;
      node.classList.toggle('few', b.count() <= gunOf(me).mag * 0.25 && gunOf(me).mag > 1);
    }
    node.classList.toggle('on', !!b.on?.() || [...fingers.values()].some((f) => f.button === b));
  }
  hold();
  if (input.altHeld !== aiming) input.altHeld = aiming;
  if (S.now < altUntil && !weaponsLocked()) {
    input.altPressed = true;
    altUntil = 0;
  }
}
