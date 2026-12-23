/** Main menu, room screen, pause menu and settings. Leaving a game reloads the page, which stops everything in it. */
import * as THREE from 'three';
import { CALLABLE, SUITS, type SuitId } from './suits.ts';
import { DEFAULTS, dev, handheld, me, query, rules, S, saveSettings, settings } from './state.ts';
import { el } from './dom.ts';
import { span } from './hud.ts';
import { ACTIONS, keyFor, keyName, rebind, takeMouse } from './input.ts';
import { COLORS, connect, connectSolo, joinedAt, roster, setWho, share } from './net.ts';
import { hosting } from './session.ts';
import { respawn } from './combat.ts';
import { current } from './world.ts';
import { MAPS } from './maps/index.ts';
import { HEALTH } from './rules.ts';
import { applyQuality, camera, noCard, scene } from './scene.ts';
import { profileLine, watchProfile } from './profile.ts';
import { play, unlockAudio } from './sound.ts';
import { buildAvatar, disposeAvatar } from './models.ts';
import { animateAvatar, type Mover } from './animate.ts';
import { dotEdge, icon } from './icons.ts';
import { BUILD, install, newest, offer, outdated } from './install.ts';
import { startPlay } from './touch.ts';
import { buttonFor, drawPad } from './gamepad.ts';

type Screen = 'main' | 'friends' | 'busy' | 'setup' | 'settings' | 'help' | 'pause';

/** The open screens, the visible one last. Empty while playing. */
let trail: Screen[] = [];

// The menu's dark side ends in printed dots
el.menu.style.setProperty('--dots', dotEdge(324, 9, 'rgba(8,11,17,.94)'));

const sections = [...el.menu.querySelectorAll<HTMLElement>('section')];
const visible = () => sections.find((s) => !s.hidden)!;

function show(...next: Screen[]) {
  // Coming back to a screen puts the highlight where it was
  const last = visible().contains(document.activeElement) ? (document.activeElement as HTMLElement) : undefined;
  if (last && trail.length) returnTo.set(trail[trail.length - 1], last);
  trail = next;
  const screen = trail[trail.length - 1];
  document.body.classList.toggle('in-menu', !!screen);
  say('');
  stopRebinding();
  if (!screen) return (document.activeElement as HTMLElement | null)?.blur();
  for (const s of sections) s.hidden = s.dataset.screen !== screen;
  refresh();
  const first = returnTo.get(screen) ?? visible().querySelector<HTMLElement>('.item:not([hidden]), .plate, [role=tab][aria-selected=true]');
  (screen === 'setup' ? el.go : first)?.focus({ preventScroll: true });
}
const returnTo = new Map<Screen, HTMLElement>();

export function back() {
  if (trail.length < 2) return;
  // In a room, or halfway into one, going back means leaving it
  if (!me.deployed && (S.online || trail.includes('busy'))) return toMainMenu();
  const from = trail[trail.length - 1];
  show(...trail.slice(0, -1));
  returnTo.delete(from);
}

let noteTimer = 0;
/** A line at the bottom of the menu. */
export function say(text: string, seconds = 0) {
  clearTimeout(noteTimer);
  el.note.textContent = text;
  if (seconds) noteTimer = window.setTimeout(() => (el.note.textContent = ''), seconds * 1000);
}

// ---- getting into a game

let entering = false;
/** Start, Enter the arena and Resume all end here: the game goes on once the mouse is captured. */
async function enter() {
  if (entering) return;
  unlockAudio();
  if (S.touch || S.gamepad) return startPlay();
  entering = true;
  const slow = setTimeout(() => say('Taking the mouse back…'), 250);
  const ok = await takeMouse();
  clearTimeout(slow);
  entering = false;
  if (!ok) say('requestPointerLock' in document.body ? 'The browser did not hand over the mouse. Click the button again.' : 'This browser cannot use a mouse here. Tap the button with a finger.');
}

/** The mouse has been captured, or touch play has begun: the player is in control. */
export function enterArena() {
  S.paused = false;
  show();
  if (me.deployed) return;
  clearCrew();
  document.body.classList.remove('fresh');
  me.deployed = true;
  settings.last = S.online ? roomCode : 'solo';
  saveSettings();
  respawn();
  share();
}

/** The player let go of the game, by Escape, the pause button or in any other way. */
export function openPause() {
  if (!me.deployed || trail.length) return;
  S.paused = !S.online;
  show('pause');
}

function startSolo() {
  if (!S.session) connectSolo();
  enter();
}

let roomCode = '';

/** How often to try a room before saying it does not work. */
const TRIES = 3;

async function openRoom(code?: string, attempt = 1) {
  el.busyTitle.textContent = code ? `Joining room ${code}` : 'Creating a room';
  el.busyText.textContent = attempt > 1 ? `The room service did not answer. Trying again, ${attempt} of ${TRIES}…` : 'One moment…';
  el.retry.hidden = true;
  show('main', 'busy');
  setWho(settings.name || `Pilot ${10 + Math.floor(Math.random() * 90)}`, COLORS[settings.color] ?? COLORS[0]);
  const slow = setTimeout(() => (el.busyText.textContent = 'The room service is slow right now. Still trying…'), 4000);
  try {
    if (code && code.length !== 4) throw new Error('code');
    if (!navigator.onLine) throw new Error('offline');
    // Everyone in a room should have the same version
    if (await outdated()) return leaveTo(code ?? 'new');
    roomCode = await connect(code, thrownOut);
    show('main', 'setup');
    // On a phone that would put the keyboard over the room
    if (!settings.name && !S.touch && !S.gamepad) el.name.select();
  } catch (err) {
    const why = (err as Error).message;
    if (why !== 'timeout' || attempt >= TRIES) return roomFailed(code, why);
    await new Promise((r) => setTimeout(r, 1500));
    // Unless they went back in the meantime
    if (trail.includes('busy')) openRoom(code, attempt + 1);
  } finally {
    clearTimeout(slow);
  }
}

/** Title and text for each reason a room did not open. */
const FAILURES: Record<string, [string, string]> = {
  code: ['That link is not complete', 'A room code has 4 letters or numbers. Ask for the link again, or type in the code.'],
  old: ['The game was updated', 'Reload to join this room.'],
  version: ['This room has another version', 'The host has to reload the page, and so does everyone else in the room. Then try again. If that does not help, open the link they sent you.'],
  full: ['That room is full', 'A room holds 8 people. Ask them to make space, or create your own.'],
  spent: ['No rooms left today', 'Our rooms are free up to so many hours of play a day, and today is used up. Nothing is wrong on your side. It starts again at midnight UTC. You can play solo now.'],
  idle: ['The room was closed', 'It had been open for hours. Try again opens it anew.'],
  flood: ['Too much at once', 'The room service got too many messages from here. Wait a minute and try again.'],
  offline: ['You are offline', 'Connect to the internet and try again. Playing solo works without it.'],
  timeout: ['No answer', `The room service did not answer after ${TRIES} tries. Wait a minute and try again. Playing solo works without it.`],
};

/** Out of the room for good. Loading the page again stops the game; it then says why. */
function thrownOut(why: string) {
  note(OUT, `${roomCode} ${why}`);
  location.reload();
}

async function roomFailed(code?: string, why = 'timeout') {
  show('main', 'busy');
  // Whose version is the old one?
  if (why === 'version' && (await newest()) !== BUILD) why = 'old';
  if (!trail.includes('busy')) return;
  [el.busyTitle.textContent, el.busyText.textContent] = FAILURES[why] ?? FAILURES.timeout;
  el.retry.textContent = why === 'old' ? 'Reload' : 'Try again';
  el.retry.hidden = false;
  el.retry.onclick = () => leaveTo(code ?? 'new');
  el.retry.focus();
}

/** Accepts a code, or a whole invite link, whose address ends in #r=R and the code. */
function readCode(text: string) {
  const code = /[#&]r=R(\w+)/.exec(text)?.[1] ?? text;
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Notes to the next load of the page in this tab: a room code, or 'new'
/** open this room */
const JOIN = 'exoframe-join';
/** thrown out of this room, and why */
const OUT = 'exoframe-out';

/** Leaves a note, or picks one up when no text is given. */
function note(key: string, text?: string) {
  try {
    const old = sessionStorage.getItem(key) ?? '';
    if (text) sessionStorage.setItem(key, text);
    else sessionStorage.removeItem(key);
    return old;
  } catch {
    // Storage blocked: the next load opens on the main menu
    return '';
  }
}

/** Reloads the page: into a room, or to the main menu. */
function leaveTo(room?: string) {
  note(JOIN, room);
  const rest = location.search.slice(1).split('&').filter((part) => part && !part.startsWith('offline'));
  history.replaceState(null, '', location.pathname + (rest.length ? '?' + rest.join('&') : ''));
  location.reload();
}

const toMainMenu = () => leaveTo();

function drawColors() {
  el.colors.replaceChildren(
    ...COLORS.map((color, i) => {
      const b = row('button') as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', `Colour ${i + 1}`);
      b.style.background = hex(color);
      b.addEventListener('click', () => {
        settings.color = i;
        saveSettings();
        setWho(me.name, color);
        refresh();
      });
      return b;
    }),
  );
}

/** Decides what the page opens on. */
export function startMenu() {
  document.body.classList.remove('loading');
  drawColors();
  const [left, why] = note(OUT).split(' ');
  const join = location.hash.includes('r=R') ? readCode(location.hash) : note(JOIN);
  if (left) roomFailed(left, why);
  else if (join) openRoom(join === 'new' ? undefined : join);
  // ?dev&offline opens on the solo setup, for quick tests
  else if (dev && query.has('offline')) show('main', 'setup');
  else {
    show('main');
    renew();
  }
}

/** Loads the page again when a newer version is live. Only on the main menu, where nothing is lost by it. */
async function renew() {
  const idle = () => trail.length && !S.session && !trail.includes('busy');
  if (idle() && (await outdated()) && idle()) toMainMenu();
}
// An installed app can sit in the background for days
document.addEventListener('visibilitychange', () => !document.hidden && renew());

// An invite link pasted into the address bar of an open game only changes the part after #
addEventListener('hashchange', () => {
  const code = location.hash.includes('r=R') ? readCode(location.hash) : '';
  if (code && code !== roomCode && !trail.includes('busy')) leaveTo(code);
});

// ---- what each screen says

const row = (tag: string, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
};

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');

/** Brings the visible screen up to date. */
function refresh() {
  const screen = trail[trail.length - 1];
  if (screen === 'main') {
    const { last, bots } = settings;
    el.continue.hidden = !last;
    el.continueWhat.textContent =
      last === 'solo'
        ? ['Solo', el.map.selectedOptions[0]?.text, bots === 1 ? '1 bot' : bots ? `${bots} bots` : 'no bots', el.level.selectedOptions[0]?.text].join(' · ')
        : `Room ${last}`;
    el.record.textContent = profileLine();
    el.nocard.hidden = !noCard();
    el.install.hidden = offer() !== 'ask';
    el.installHint.hidden = offer() !== 'hint' || !settings.installHint;
  }
  if (screen === 'pause') {
    el.pauseTitle.textContent = S.online ? 'Menu' : 'Paused';
    el.pauseText.textContent = S.online ? 'The match carries on, and you can still be hit.' : 'The round waits until you are back.';
    el.pauseInvite.hidden = !S.online;
  }
  if (screen === 'friends') el.paste.hidden = !S.touch || !navigator.clipboard?.readText;
  if (screen === 'setup') drawSetup();
  el.pauseInvite.textContent = el.roomInvite.textContent = sharing() ? 'Send invite link' : 'Copy invite link';
}

function drawSetup() {
  el.setupTitle.textContent = me.deployed ? 'Match setup' : S.online ? `Room ${roomCode}` : 'Play solo';
  el.go.textContent = me.deployed ? 'Resume' : S.online ? 'Enter the arena' : 'Start';
  el.setupBack.textContent = S.online && !me.deployed ? 'Leave room' : 'Back';
  el.who.hidden = !S.online || me.deployed;
  el.people.hidden = !S.online;
  el.people.closest('section')!.classList.toggle('slim', !S.online);
  const people = S.online ? roster() : [];
  const host = people.find((p) => p.host);
  el.botHint.textContent = !S.session
    ? `First to ${rules.kills} kills wins. After ${Math.round(rules.seconds / 60)} minutes, the most kills wins.`
    : !hosting()
      ? `${host?.name ?? 'The host'} picks the map and bots.`
      : me.deployed
        ? S.online ? 'You are the host. A new map starts a new round for everyone.' : 'Changes start when you resume. A new map starts a new round.'
        : S.online ? 'You are the host, so everyone plays what you pick.' : '';
  if (MAPS.find((m) => m.id === el.map.value)?.onFoot) el.botHint.prepend(row('b', 'On foot only. Nobody can call a suit in this arena. '));
  if (!S.online) return;

  // Two people cannot share a colour: the one who came last moves to a free one
  const taken = new Set(people.filter((p) => !p.mine).map((p) => p.color));
  if (!me.deployed && people.some((p) => !p.mine && p.color === me.color && (p.deployed || p.at < joinedAt))) {
    setWho(me.name, COLORS.find((c) => !taken.has(c)) ?? me.color);
  }
  if (document.activeElement !== el.name) el.name.value = me.name;
  for (const [i, b] of [...el.colors.children].entries()) {
    (b as HTMLButtonElement).disabled = taken.has(COLORS[i]);
    b.setAttribute('aria-checked', String(COLORS[i] === me.color));
  }
  el.peopleCount.textContent = `In this room: ${people.length} of 8`;
  el.roster.replaceChildren(
    ...people.map((p) => {
      const dot = row('i');
      dot.style.background = hex(p.mine ? me.color : p.color);
      const tags = [p.mine && 'you', p.host && 'host', p.deployed ? 'in the arena' : 'getting ready'].filter(Boolean).join(' · ');
      return row('li', dot, span(p.name), row('small', tags));
    }),
  );
}

// ---- the view beside the menu: the suits on a roof, with the city behind them

interface Stage {
  /** where the camera stands, and the spot it swings around */
  eye: [number, number, number];
  around: [number, number, number];
  /** who stands where, which way they look in degrees, and whether they hang in the air */
  crew: [suit: SuitId, x: number, y: number, z: number, yaw: number, air?: 'hover' | 'float'][];
}

const STAGES: Record<string, Stage> = {
  tower: {
    eye: [80.2, 22.9, 1.6],
    around: [73.6, 24.4, -2.6],
    crew: [['bastion', 73.4, 22, -2, 235], ['kestrel', 71.2, 25.8, -4.7, 245, 'hover'], ['wraith', 75.6, 22, -3.7, 215], ['gyre', 69.4, 23.7, -0.9, 262, 'float']],
  },
  kiln: {
    eye: [30.8, 15.9, 51.4],
    around: [28.4, 17.4, 44.9],
    crew: [['bastion', 28.2, 15, 45.2, 195], ['kestrel', 28.8, 18.5, 42.1, 200, 'hover'], ['wraith', 30.4, 15, 45.2, 178], ['gyre', 25.2, 16.7, 43.9, 218, 'float']],
  },
  highbloom: {
    eye: [40.4, 18.9, 2.2],
    around: [33, 20.6, -0.8],
    crew: [['bastion', 33.4, 18, 0.4, 250], ['kestrel', 30.6, 21.6, -2.6, 255, 'hover'], ['wraith', 35.4, 18, -1.5, 240], ['gyre', 30.6, 19.6, 3, 262, 'float']],
  },
};
/** The colour each one's lamps have. */
const TRIM: Record<string, number> = { kestrel: 0xffd166, bastion: 0x3ddc84, wraith: 0xff5d73, gyre: 0xff8fd8 };

let crew: { holder: THREE.Group; avatar: THREE.Group; who: Mover; base: number }[] = [];
/** The map they stand on. */
let crewOn = '';

function clearCrew() {
  for (const c of crew.splice(0)) {
    scene.remove(c.holder);
    disposeAvatar(c.avatar);
  }
  crewOn = '';
  camera.zoom = 1;
  camera.updateProjectionMatrix();
}

function placeCrew(stage: Stage) {
  clearCrew();
  crewOn = current.id;
  // A small phone starts sooner without them, and its menu covers the view anyway
  if (handheld && innerHeight <= 560) return;
  crew = stage.crew.map(([suit, x, y, z, yaw, air]) => {
    const avatar = buildAvatar(suit, TRIM[suit]);
    const holder = new THREE.Group();
    holder.add(avatar);
    scene.add(holder);
    const who: Mover = { pos: new THREE.Vector3(x, y, z), yaw: (yaw * Math.PI) / 180, pitch: 0, thrusting: air === 'hover', grounded: !air, slideT: 0, move: air ?? 'none', suitT: 1 };
    avatar.rotation.y = who.yaw;
    return { holder, avatar, who, base: y };
  });
}

/** Puts the camera in front of them, and them in the part of the window the menu leaves free. */
function showCrew(stage: Stage) {
  if (crewOn !== current.id) placeCrew(stage);
  crew.forEach((c, i) => {
    if (!c.who.grounded) c.who.pos.y = c.base + Math.sin(S.now * 0.9 + i * 2) * 0.12;
    c.holder.position.copy(c.who.pos);
    animateAvatar(c.avatar, c.who, S.now, { armour: 1 });
  });
  const [ex, ey, ez] = stage.eye;
  const [x, y, z] = stage.around;
  const swing = Math.sin(S.now * 0.12) * 0.09 * settings.motion;
  const cos = Math.cos(swing);
  const sin = Math.sin(swing);
  const dx = (ex - x) * cos + (ez - z) * sin;
  const dz = (ez - z) * cos - (ex - x) * sin;
  // The camera sits at the eyes of whoever stands here, see view.ts
  me.pos.set(x + dx, ey - 1.62, z + dz);
  // The same picture whatever field of view is set, smaller where the menu leaves little room
  const menu = innerWidth * 0.06 + 480;
  const free = Math.max(innerWidth * 0.4, innerWidth - menu);
  const tall = Math.tan((25 * Math.PI) / 180) / Math.min(1, free / innerHeight / 1.35);
  const zoom = Math.tan((camera.fov * Math.PI) / 360) / tall;
  if (Math.abs(camera.zoom - zoom) > 0.001) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  const off = (1 - free / innerWidth) * tall * camera.aspect;
  me.yaw = Math.atan2(dx, dz) + Math.atan(off);
  me.pitch = Math.atan2(y - ey, Math.hypot(dx, dz));
}

let angle = 0.6;
/** Runs every frame: keeps the profile, and shows the suits until the player is in the arena. */
export function updateMenu(dt: number) {
  watchProfile();
  if (me.deployed) return;
  const stage = STAGES[current.id];
  if (stage) return showCrew(stage);
  if (crewOn) clearCrew();
  // A map without a stage: circles the arena
  angle += dt * 0.035;
  // Above every roof, so the view never passes through a building
  const from = current.half * 0.85;
  const height = current.ceiling - 6;
  me.pos.set(Math.sin(angle) * from, height, Math.cos(angle) * from);
  // Aim left of the middle, so the middle of the arena shows beside the menu
  me.yaw = angle + 0.3;
  me.pitch = -Math.atan2(height - 5, from);
}

setInterval(() => {
  if (trail.length) refresh();
}, 250);

// ---- buttons

const confirmLeave = () => {
  if (el.leave.dataset.sure) return toMainMenu();
  el.leave.dataset.sure = '1';
  el.leave.textContent = 'Press again to leave';
  setTimeout(() => {
    delete el.leave.dataset.sure;
    el.leave.textContent = 'Leave to main menu';
  }, 3000);
};

/** Phones have a share sheet of their own, with friends in it. */
const sharing = () => S.touch && !!navigator.share;

async function copyInvite() {
  try {
    if (sharing()) return await navigator.share({ title: 'EXOFRAME', text: `Join my room: ${roomCode}`, url: location.href });
  } catch (e) {
    // Closed without sending it
    if ((e as Error).name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(location.href);
    say('Invite link copied. Send it to a friend.', 4);
  } catch {
    say(`Copying is blocked here. Send the address of this page, or the code ${roomCode}.`, 8);
  }
}

/** Takes a code or a whole invite link from the clipboard, and goes straight in. */
async function paste() {
  try {
    el.code.value = (await navigator.clipboard.readText()).trim().slice(0, 300);
    join();
  } catch {
    say('Hold a finger on the box to paste.', 4);
  }
}

const DO: Record<string, () => void> = {
  paste,
  install,
  nohint: () => {
    settings.installHint = false;
    saveSettings();
    refresh();
  },
  continue: () => (settings.last === 'solo' ? startSolo() : openRoom(settings.last)),
  solo: () => show(...trail, 'setup'),
  friends: () => show(...trail, 'friends'),
  create: () => openRoom(),
  settings: () => (showTab(tab), show(...trail, 'settings')),
  help: () => (drawHelp(), show(...trail, 'help')),
  match: () => show(...trail, 'setup'),
  resume: enter,
  invite: copyInvite,
  leave: confirmLeave,
  menu: toMainMenu,
  back,
  reset: resetTab,
};

el.menu.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  unlockAudio();
  play('click');
  DO[b.dataset.do ?? '']?.();
});

el.go.addEventListener('click', () => (S.online ? enter() : startSolo()));

el.joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  join();
});

function join() {
  const code = readCode(el.code.value);
  if (code.length === 4) openRoom(code);
  else say('A room code has 4 letters or numbers.');
}

el.name.addEventListener('input', () => {
  settings.name = el.name.value.trim();
  saveSettings();
  if (settings.name) setWho(settings.name, me.color);
});

// One highlight for mouse and keyboard, except while typing or dragging. A menu opening under a still mouse
// also counts as a mouse event in browsers, and must not move the highlight.
el.menu.addEventListener('mousemove', (e) => {
  if (!e.movementX && !e.movementY) return;
  const b = (e.target as Element).closest<HTMLElement>('.item, .plate, .quiet');
  if (b && b !== document.activeElement && !document.activeElement?.matches('input, select')) b.focus({ preventScroll: true });
});
el.menu.addEventListener('focusin', () => play('hover'));

/** Moves a drop-down one step, like its arrow buttons do. */
function stepSelect(box: HTMLSelectElement, by: number) {
  const next = box.selectedIndex + by;
  if (box.disabled || next < 0 || next >= box.length) return;
  box.selectedIndex = next;
  box.dispatchEvent(new Event('change', { bubbles: true }));
}

for (const box of el.menu.querySelectorAll<HTMLSelectElement>('.pick select')) {
  for (const [by, text] of [[-1, '‹'], [1, '›']] as const) {
    const b = row('button', text) as HTMLButtonElement;
    b.type = 'button';
    b.tabIndex = -1;
    b.setAttribute('aria-hidden', 'true');
    b.addEventListener('click', () => stepSelect(box, by));
    box[by < 0 ? 'before' : 'after'](b);
  }
}

addEventListener('keydown', (e) => {
  if (!trail.length) return;
  if (waiting) {
    e.preventDefault();
    if (e.repeat) return;
    const wrong = e.code === 'Escape' ? undefined : rebind(waiting, e.code);
    stopRebinding();
    say(wrong ?? '');
    return;
  }
  const at = document.activeElement as HTMLElement;
  // Escape in the name box only leaves the box, not the room
  if (e.code === 'Escape' && at === el.name) return el.go.focus();
  if (e.code === 'Escape' && !e.repeat) back();
  const down = Number(e.code === 'ArrowDown') - Number(e.code === 'ArrowUp');
  const side = Number(e.code === 'ArrowRight') - Number(e.code === 'ArrowLeft');
  if (down) {
    e.preventDefault();
    const all = [...visible().querySelectorAll<HTMLElement>('button, input, select')].filter(
      (n) => n.tabIndex >= 0 && n.offsetParent && !(n as HTMLButtonElement).disabled,
    );
    const i = all.indexOf(at);
    all[i < 0 ? 0 : (i + down + all.length) % all.length]?.focus({ preventScroll: true });
  } else if (side && at instanceof HTMLSelectElement) {
    e.preventDefault();
    stepSelect(at, side);
  } else if (side && at.matches('[role=tab], [role=radio]')) {
    const next = side > 0 ? at.nextElementSibling : at.previousElementSibling;
    (next as HTMLElement | null)?.focus();
    if (next?.matches('[role=tab]')) (next as HTMLElement).click();
  }
});

// ---- settings

let tab = 'controls';

function showTab(name: string) {
  tab = name;
  for (const t of el.menu.querySelectorAll<HTMLElement>('[data-tab]')) {
    t.setAttribute('aria-selected', String(t.dataset.tab === name));
    t.tabIndex = t.dataset.tab === name ? 0 : -1;
  }
  for (const p of el.menu.querySelectorAll<HTMLElement>('[data-panel]')) p.hidden = p.dataset.panel !== name;
  drawSettings();
}

for (const t of el.menu.querySelectorAll<HTMLElement>('[data-tab]')) t.addEventListener('click', () => showTab(t.dataset.tab!));

const SLIDERS = ['sens', 'touchSens', 'touchSize', 'aimSens', 'vol', 'music', 'fov', 'motion', 'padSens', 'padAimSens'] as const;

const TABS: Record<string, (keyof typeof DEFAULTS)[]> = {
  controls: ['sens', 'touchSens', 'touchSize', 'aimSens', 'invertY', 'aimHelp', 'keys'],
  controller: ['padSens', 'padAimSens', 'vibrate', 'padNames', 'padSwap', 'padKeys'],
  sound: ['vol', 'music'],
  video: ['fov', 'motion', 'graphics', 'replays'],
};

function drawSettings() {
  for (const key of SLIDERS) {
    el[key].value = String(settings[key]);
    const { min, max } = el[key];
    el[key].style.setProperty('--at', `${((settings[key] - +min) / (+max - +min)) * 100}%`);
    const out = el[key].nextElementSibling as HTMLOutputElement;
    out.textContent = key === 'fov' ? `${settings.fov}°` : key === 'vol' || key === 'music' || key === 'motion' || key === 'touchSize' ? `${Math.round(settings[key] * 100)}%` : settings[key].toFixed(2);
  }
  el.invertY.checked = settings.invertY;
  el.aimHelp.checked = settings.aimHelp;
  el.vibrate.checked = settings.vibrate;
  el.padSwap.checked = settings.padSwap;
  el.padNames.value = settings.padNames;
  drawPad();
  el.graphics.value = settings.graphics;
  el.replays.checked = settings.replays;
  el.keys.replaceChildren(
    ...ACTIONS.map(([action, label]) => {
      const b = row('button', waiting === action ? 'Press a key' : keyName(keyFor(action))) as HTMLButtonElement;
      b.dataset.key = action;
      b.classList.toggle('waiting', waiting === action);
      return row('label', span(label), b);
    }),
  );
}

for (const key of SLIDERS) {
  el[key].addEventListener('input', () => {
    settings[key] = Number(el[key].value);
    saveSettings();
    drawSettings();
  });
}
// A click at the new volume, so it can be judged
el.vol.addEventListener('change', () => play('click'));

el.padNames.addEventListener('change', () => {
  settings.padNames = el.padNames.value;
  saveSettings();
  drawPad();
});

for (const key of ['invertY', 'aimHelp', 'replays', 'vibrate', 'padSwap'] as const) {
  el[key].addEventListener('change', () => {
    settings[key] = el[key].checked;
    saveSettings();
  });
}

el.graphics.addEventListener('change', () => {
  settings.graphics = el.graphics.value as typeof settings.graphics;
  saveSettings();
  applyQuality();
});

function resetTab() {
  for (const key of TABS[tab]) Object.assign(settings, { [key]: key === 'keys' || key === 'padKeys' ? {} : DEFAULTS[key] });
  saveSettings();
  drawSettings();
  if (tab === 'video') applyQuality();
}

/** The action waiting for its new key. */
let waiting = '';

el.keys.addEventListener('click', (e) => {
  const action = (e.target as HTMLElement).dataset.key;
  if (!action) return;
  waiting = action;
  drawSettings();
  say('Press the new key, or Escape to keep the old one.');
});

function stopRebinding() {
  if (!waiting) return;
  const action = waiting;
  waiting = '';
  drawSettings();
  el.keys.querySelector<HTMLElement>(`[data-key=${action}]`)?.focus();
}

// ---- how to play

function drawHelp() {
  // In a match without suits, nothing about them
  const foot = me.deployed && !!current.onFoot;
  el.idea.hidden = el.suitIdea.hidden = el.suitHead.hidden = el.suitList.hidden = foot;
  el.footIdea.textContent = `${foot ? 'This arena is' : `${MAPS.filter((m) => m.onFoot).map((m) => m.name).join(' and ')} is`} on foot only: nobody can call a suit. Stand alone in the core and your health rises at once, up to ${HEALTH.most}. It stays until it is shot off. Green pads launch you up and across.`;
  const names = CALLABLE.map((_, i) => i + 1);
  el.suitKeys.replaceChildren(...(S.gamepad ? ['press its button'] : S.touch ? ['tap its button'] : ['press ', row('b', `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`)]));
  el.goal.textContent = `First to ${rules.kills} kills wins the round.`;
  el.suitList.replaceChildren(
    ...CALLABLE.map((id) => {
      const name = row('b', SUITS[id].name);
      name.style.color = hex(SUITS[id].color);
      const mark = icon(id);
      mark.style.color = hex(SUITS[id].color);
      return row('li', mark, name, span(`${SUITS[id].role}, ${SUITS[id].armor} armor`));
    }),
  );
  const k = (code: string) => keyName(keyFor(code));
  const suits = (...list: [string, string][]) => (foot ? [] : list);
  const slide = foot ? 'Slide' : 'Slide on foot, dash in a suit';
  const jump = (rise: string) => `Jump twice, kick off walls${foot ? '' : `. In a suit: take off, ${rise}`}`;
  const aim = foot ? 'Aim' : 'Aim, or second weapon';
  const ability = foot ? 'Grenade' : 'Ability';
  const fingers: [string, string][] = [
    ['Left thumb', 'Move. Push all the way to sprint'],
    ['Right thumb', 'Look. You can also drag from any button'],
    ['Fire', 'Hold it, and drag to keep aiming'],
    ['Aim', 'Tap for on, tap again for off'],
    ['Jump', jump('hold to rise')],
    [foot ? 'Slide' : 'Slide, Dash', slide],
    ...suits(
      ['Flying', 'Stick forward all the way: fly fast where you look. Fire slows you down to shoot'],
      ['Suits', 'The buttons show up at full charge'],
      ['Scrap', 'Hold it to leave your suit for some charge'],
    ),
    ['Your name', 'Tap it, top left, for what your weapons do'],
    ['II', 'Menu, with everyone\'s score'],
  ];
  const b = buttonFor;
  const pad: [string, string][] = [
    ['Left stick', `Move. All the way sprints, and so does pressing it (${b('sprint')})`],
    ['Right stick', 'Look'],
    [b('fire'), 'Fire'],
    [b('alt'), aim],
    [b('jump'), jump('hold to rise')],
    [`${b('burst')} or ${b('burst2')}`, slide],
    [b('ability'), ability],
    [b('reload'), 'Reload'],
    ...suits(
      [b('swap'), 'Swap to the Piercer and back. In a suit, hold to scrap it'],
      [`${b('sprint')} in the air`, 'Fly fast where you look. Fire slows you down to shoot'],
      ['D-pad', CALLABLE.map((id) => `${b(id)} ${SUITS[id].name}`).join(', ')],
    ),
    [`Hold ${b('info')}`, 'What your weapons do'],
    [b('pause'), 'Pause'],
  ];
  const list: [string, string][] = S.gamepad ? pad : S.touch ? fingers : [
    [['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(k).join(' '), 'Move'],
    ['Left click', 'Fire'],
    ['Right click', aim],
    [k('KeyR'), 'Reload'],
    ...suits([k('KeyQ'), 'Swap to the Piercer and back, on foot']),
    [k('KeyE'), ability],
    [k('Space'), jump('rise')],
    [k('ShiftLeft'), foot ? 'Sprint' : 'Sprint. In the air, fly fast where you look'],
    [k('KeyC'), slide],
    ...suits([`Hold ${k('KeyX')}`, 'Scrap your suit for some charge']),
    [`Hold ${k('F1')}`, 'What your weapons do'],
    ['Esc', 'Menu'],
  ];
  el.keyList.replaceChildren(...list.flatMap(([key, what]) => [row('dt', row('kbd', key)), row('dd', what)]));
}

// ---- phones: the keyboard covers half the screen, so the menu shrinks to what is left and keeps the box being typed in there

const seen = window.visualViewport;
function makeRoom() {
  const typing = document.activeElement?.matches('input[type=text]') && !!seen && seen.height < innerHeight - 80;
  el.menu.classList.toggle('typing', !!typing);
  el.menu.style.height = typing ? `${seen!.height}px` : '';
  el.menu.style.top = typing ? `${seen!.offsetTop}px` : '';
  if (typing) document.activeElement!.scrollIntoView({ block: 'center' });
}
for (const type of ['resize', 'scroll']) seen?.addEventListener(type, makeRoom);
el.menu.addEventListener('focusin', makeRoom);
el.menu.addEventListener('focusout', makeRoom);
