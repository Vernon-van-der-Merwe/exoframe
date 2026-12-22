import * as THREE from 'three';
import { insertCoin, onPlayerJoin, myPlayer, RPC, getRoomCode, isHost, getState, setState, type PlayerState } from 'playroomkit';
import { SUITS, SUIT_ORDER, CALLABLE, KIT_INFO, HITBOX, PROJ, SLUG, type SuitId, type Weapon } from './suits';
import { buildArena, moveAndCollide, rayWorld, rayBox, contact, inCore, pickSpawn, GRAVITY } from './world';
import { DEFAULT_RULES, newMatch, stepMatch, type Match, type Rules } from './match';
import { buildAvatar, disposeAvatar, setFlames, setGhost, makeShield, makeViewGun, addOutline } from './models';
import { Bots, LEVELS, type Actor, type BotState } from './bots';
import { Fx } from './fx';
import './style.css';

// ---------------------------------------------------------------- scene

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMappingExposure = 1.35;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0d14);
scene.fog = new THREE.Fog(0x0a0d14, 70, 190);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 400);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xa9c6ff, 0x2a2436, 2.4));
const sun = new THREE.DirectionalLight(0xfff0dd, 2.8);
sun.position.set(30, 60, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -60;
sun.shadow.camera.right = sun.shadow.camera.top = 60;
sun.shadow.camera.far = 160;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x8fb0ff, 1.1);
fill.position.set(-25, 30, -35);
scene.add(fill);

buildArena(scene);
const fx = new Fx(scene);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------------------------------------------------------------- sound

const settings = { sens: 1, vol: 1, bots: 2, level: 1 };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('exoframe') ?? '{}'));
} catch {
  // Storage blocked or unreadable: keep the defaults
}

let actx: AudioContext | undefined;
/** Plays a synth sound. With `at`, it gets quieter the further away that point is. */
function blip(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.04, slide = 0, at?: THREE.Vector3) {
  vol *= settings.vol;
  if (at) vol /= 1 + at.distanceTo(me.pos) / 15;
  if (!actx || vol <= 0.0001) return;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, actx.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), actx.currentTime + dur);
  g.gain.setValueAtTime(vol, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
  o.connect(g).connect(actx.destination);
  o.start();
  o.stop(actx.currentTime + dur);
}

// ---------------------------------------------------------------- state

const me = {
  id: 'solo',
  name: 'You',
  color: 0x4cc9f0,
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  suit: 'marine' as SuitId,
  hp: 100,
  armor: 0,
  energy: 100,
  charge: 0,
  grounded: false,
  jumps: 0,
  dashT: 0,
  slideT: 0,
  slideDir: new THREE.Vector3(),
  wallT: 0,
  wallGrace: 0,
  wallN: new THREE.Vector3(),
  /** cooldowns for the secondary (right mouse) and the ability (E) */
  cd2: 0,
  cdE: 0,
  fortT: 0,
  cloakT: 0,
  overT: 0,
  salvo: 0,
  salvoNext: 0,
  ads: false,
  /** how long X has been held to eject from the suit */
  ejectT: 0,
  thrusting: false,
  nextShot: 0,
  dead: false,
  respawnAt: 0,
  /** false until the first Deploy click: not in the arena yet, cannot be hit */
  deployed: false,
  /** seconds of spawn protection left; firing ends it */
  protT: 0,
  hurtAt: -99,
  /** round these kills and deaths belong to */
  round: 0,
  /** round this player asked a rematch for */
  ready: 0,
  kills: 0,
  deaths: 0,
};

let match: Match = newMatch();

/** Another fighter in the room: a person, or a bot run by the host. */
interface Remote {
  bot: boolean;
  /** latest position packet */
  packet: () => number[] | undefined;
  shared: () => Shared | undefined;
  name: string;
  color: number;
  holder: THREE.Group;
  avatar: THREE.Group;
  shield: THREE.Mesh;
  suit: SuitId;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  dead: boolean;
  seen: boolean;
  protected: boolean;
  cloaked: boolean;
}

interface Drone {
  base: THREE.Vector3;
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  hp: number;
  respawnAt: number;
  phase: number;
}

interface Rocket {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dir: THREE.Vector3;
  /** whether this client works out the damage */
  auth: boolean;
  ownerId: string;
  life: number;
  kind: number;
}

const remotes = new Map<string, Remote>();
const rockets: Rocket[] = [];
let online = false;
/** true once connecting has finished, online or not */
let session = false;
let locked = false;
let now = 0;

const myHolder = new THREE.Group();
let myAvatar = buildAvatar('marine', me.color);
myHolder.add(myAvatar);
scene.add(myHolder);
const myShield = makeShield();
myHolder.add(myShield);

// First-person weapon, shown while on foot
const viewGun = makeViewGun();
camera.add(viewGun);
scene.add(camera);
let gunKick = 0;

function swapAvatar(holder: THREE.Group, old: THREE.Group, suit: SuitId, tint: number) {
  holder.remove(old);
  disposeAvatar(old);
  const next = buildAvatar(suit, tint);
  holder.add(next);
  return next;
}

// Practice drones, only shown while nobody else is in the room
const drones: Drone[] = [
  [0, 12, 0],
  [18, 3, 10],
  [-18, 4, -10],
  [10, 6, -24],
  [-10, 2.5, 24],
  [30, 10, -28],
].map(([x, y, z], i) => {
  const mesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.7, 0),
    new THREE.MeshStandardMaterial({ color: 0x30363f, emissive: 0xff4d4d, emissiveIntensity: 0.9, flatShading: true }),
  );
  mesh.castShadow = true;
  scene.add(mesh);
  const base = new THREE.Vector3(x, y, z);
  return { base, pos: base.clone(), mesh, hp: 50, respawnAt: 0, phase: i * 1.7 };
});

// ---------------------------------------------------------------- hud

const $ = (id: string) => document.getElementById(id)!;
const el = {
  start: $('start'),
  go: $('go') as HTMLButtonElement,
  hit: $('hitmark'),
  toast: $('toast'),
  room: $('room'),
  score: $('score'),
  feed: $('feed'),
  suitname: $('suitname'),
  weapon: $('weapon'),
  armor: $('armor'),
  hp: $('hp'),
  energy: $('energy'),
  charge: $('charge'),
  chargeLabel: $('chargelabel'),
  sk2: $('sk2'),
  skE: $('skE'),
  info: $('info'),
  cross: $('crosshair'),
  suits: $('suits'),
  cards: $('cards'),
  dead: $('dead'),
  deadBy: $('deadby'),
  match: $('match'),
  results: $('results'),
  hurt: $('hurt'),
  hurtDir: $('hurtdir'),
  invite: $('invite') as HTMLButtonElement,
  sens: $('sens') as HTMLInputElement,
  vol: $('vol') as HTMLInputElement,
  bots: $('bots') as HTMLSelectElement,
  level: $('level') as HTMLSelectElement,
  botHint: $('bothint'),
};

CALLABLE.forEach((id, i) => {
  const def = SUITS[id];
  const card = document.createElement('div');
  card.className = 'card';
  card.style.setProperty('--c', '#' + def.color.toString(16).padStart(6, '0'));
  const kbd = document.createElement('kbd');
  kbd.textContent = String(i + 1);
  const b = document.createElement('b');
  b.textContent = def.name.toUpperCase();
  card.append(kbd, b, document.createTextNode(def.role));
  el.cards.append(card);
});

/** Info panel (hold F1): the current character's weapons and abilities with a line on each. */
function showInfo(on: boolean) {
  el.info.classList.toggle('on', on);
  if (!on) return;
  const def = SUITS[me.suit];
  const title = document.createElement('h2');
  title.textContent = def.name.toUpperCase();
  title.style.color = '#' + def.color.toString(16).padStart(6, '0');
  const role = document.createElement('div');
  role.className = 'role';
  role.textContent = def.armor ? def.role + ' · ' + def.armor + ' armor' : def.role + ' · 100 health, no armor';
  el.info.replaceChildren(title, role);
  for (const k of KIT_INFO[me.suit]) {
    const row = document.createElement('div');
    row.className = 'entry';
    const key = document.createElement('kbd');
    key.textContent = k.key;
    const body = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = k.name;
    body.append(name, span(k.desc));
    row.append(key, body);
    el.info.append(row);
  }
}

/** Flying suits cannot use weapons while their thrusters are firing; drifting or falling in the air is fine. */
function weaponsLocked() {
  return match.phase === 'end' || SUITS[me.suit].lift > 0 && me.thrusting;
}

let toastTimer = 0;
function toast(text: string) {
  el.toast.textContent = text;
  el.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove('on'), 1800);
}

let hitTimer = 0;
function hitmarker() {
  el.hit.classList.add('on');
  clearTimeout(hitTimer);
  hitTimer = window.setTimeout(() => el.hit.classList.remove('on'), 60);
  blip(1400, 0.05, 'triangle', 0.05);
}

function feed(text: string) {
  const row = document.createElement('div');
  row.textContent = text;
  el.feed.prepend(row);
  setTimeout(() => row.remove(), 6000);
  while (el.feed.children.length > 5) el.feed.lastChild!.remove();
}

function nameOf(id: string) {
  return id === me.id ? me.name : (remotes.get(id)?.name ?? 'Someone');
}

/** What each player shares about their round. */
interface Shared {
  n: number;
  k: number;
  d: number;
  ready: number;
  deployed: boolean;
}

/** Everyone's numbers for the current round, best first. Numbers left over from an earlier round count as zero. */
function standings() {
  const row = (id: string, name: string, s: Shared | undefined, mine: boolean, bot = false) => ({
    id,
    name,
    mine,
    bot,
    k: s && s.n === match.n ? s.k : 0,
    d: s && s.n === match.n ? s.d : 0,
    ready: !!s && s.ready === match.n,
    deployed: !!s?.deployed,
  });
  const rows = [row(me.id, me.name, myShared(), true)];
  for (const [id, r] of remotes) rows.push(row(id, r.name, r.shared(), false, r.bot));
  return rows.sort((a, b) => b.k - a.k);
}

function myShared(): Shared {
  return { n: me.round, k: me.kills, d: me.deaths, ready: me.ready, deployed: me.deployed };
}

function drawMatch() {
  const small = (big: string, text: string) => el.match.replaceChildren(document.createTextNode(big), span(text));
  if (match.phase === 'play') {
    const s = Math.ceil(match.left);
    if (s > 0) small(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, `FIRST TO ${rules.kills}`);
    else small('NEXT KILL WINS', 'TIED AT TIME UP');
  } else if (match.phase === 'warmup') {
    small('WARM-UP', online ? 'add bots, or wait for a second player' : 'add bots to start a match');
  } else {
    el.match.replaceChildren();
  }

  el.results.classList.toggle('on', match.phase === 'end');
  if (match.phase !== 'end') return;
  el.toast.classList.remove('on');
  const rows = standings();
  const title = document.createElement('h2');
  title.textContent = match.win === me.id ? 'YOU WIN' : `${nameOf(match.win)} WINS`;
  const line = (cls: string, ...cells: string[]) => {
    const d = document.createElement('div');
    d.className = 'line ' + cls;
    d.append(...cells.map(span));
    return d;
  };
  const inGame = rows.filter((r) => r.deployed);
  const people = inGame.filter((r) => !r.bot);
  const foot = document.createElement('p');
  const mine = me.ready === match.n ? 'Waiting for the others' : 'Press R for a rematch';
  foot.textContent = `${mine} · ${people.filter((r) => r.ready).length}/${people.length} ready · next round in ${Math.ceil(match.left)}s`;
  el.results.replaceChildren(
    title,
    line('head', 'PILOT', 'K / D', 'ROUNDS WON'),
    ...inGame.map((r) => line(r.mine ? 'me' : '', r.name, `${r.k} / ${r.d}`, String(match.wins[r.id] ?? 0))),
    foot,
  );
}

function drawScore() {
  const rows = standings();
  el.score.replaceChildren();
  const head = document.createElement('div');
  head.className = 'row head';
  head.append(span('PILOT'), span('K / D'));
  el.score.append(head);
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'row' + (r.mine ? ' me' : '');
    const name = span(r.name);
    if (r.bot) {
      const tag = document.createElement('small');
      tag.textContent = ' BOT';
      tag.style.opacity = '.5';
      name.append(tag);
    }
    row.append(name, span(`${r.k} / ${r.d}`));
    el.score.append(row);
  }
}
function span(text: string) {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

function drawHud() {
  const def = SUITS[me.suit];
  const suited = me.suit !== 'marine';
  el.suitname.textContent = def.name.toUpperCase();
  el.suitname.style.color = suited ? '#' + def.color.toString(16).padStart(6, '0') : '';
  el.weapon.textContent = def.weapon.name;
  const skill = (node: HTMLElement, name: string, cd: number) => {
    node.textContent = cd > 0 ? `${name} ${Math.ceil(cd)}s` : name;
    node.parentElement!.classList.toggle('cool', cd > 0);
  };
  skill(el.sk2, def.secondary.name, me.cd2);
  skill(el.skE, def.ability.name, me.cdE);
  el.armor.style.width = (suited ? (me.armor / def.armor) * 100 : 0) + '%';
  el.hp.style.width = me.hp + '%';
  el.energy.style.width = (suited ? me.energy : 0) + '%';
  el.charge.style.width = me.charge + '%';
  el.chargeLabel.textContent = suited
    ? me.ejectT > 0
      ? 'EJECTING…'
      : 'SUIT ACTIVE · hold X to scrap it and earn another'
    : me.charge >= 100
      ? 'SUIT READY · press 1, 2 or 3'
      : inCore(me.pos) && !me.dead
        ? coreContested()
          ? 'CORE CONTESTED · clear them out'
          : `CORE CHARGING YOUR SUIT · ${Math.floor(me.charge)}%`
      : `SUIT CHARGE ${Math.floor(me.charge)}% · get kills or hold the core`;
  el.suits.classList.toggle('ready', !suited && me.charge >= 100);
  el.suits.classList.toggle('suited', suited);
  el.dead.classList.toggle('on', me.dead && me.deployed && match.phase !== 'end');
  // Red edges flash on each hit and stay faintly on at low health
  const since = now - me.hurtAt;
  const low = me.dead ? 0 : Math.max(0, 0.5 - me.hp / 100);
  el.hurt.style.opacity = String(Math.max(low, 0.75 * (1 - since / 0.4)));
  el.hurtDir.style.opacity = String(Math.max(0, 1 - since / 0.9));
  el.cross.classList.toggle('locked', weaponsLocked());
}

// ---------------------------------------------------------------- input

const keys = new Set<string>();
let jumpPressed = false;
let dashPressed = false;
let slidePressed = false;
let altHeld = false;
let altPressed = false;
let abilityPressed = false;
let firing = false;

addEventListener('keydown', (e) => {
  // Leave typing alone while the lobby or start screen is up
  if (!locked) return;
  if (e.code === 'Space' || e.code === 'Tab' || e.code === 'F1') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') jumpPressed = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') dashPressed = true;
  if (e.code === 'KeyC') slidePressed = true;
  if (e.code === 'KeyE') abilityPressed = true;
  if (e.code === 'KeyR' && match.phase === 'end') {
    me.ready = match.n;
    share();
  }
  if (e.code === 'F1') showInfo(true);
  const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
  if (n >= 0 && locked) callSuit(CALLABLE[n]);
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'F1') showInfo(false);
});
addEventListener('blur', () => {
  keys.clear();
  firing = false;
});
addEventListener('mousedown', (e) => {
  if (e.button === 0 && locked) firing = true;
  if (e.button === 2 && locked) {
    altHeld = true;
    altPressed = true;
  }
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) firing = false;
  if (e.button === 2) altHeld = false;
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (!locked) return;
  const sens = (me.ads ? 0.0012 : 0.0022) * settings.sens;
  me.yaw -= e.movementX * sens;
  me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - e.movementY * sens));
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  el.start.classList.toggle('hidden', locked);
  if (locked && !me.deployed) {
    me.deployed = true;
    el.go.textContent = 'RESUME';
    respawn();
    share();
  }
  if (!locked) {
    showInfo(false);
    firing = false;
    altHeld = false;
    keys.clear();
  }
});
el.go.addEventListener('click', () => {
  actx ??= new AudioContext();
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
for (const key of ['sens', 'vol'] as const) {
  el[key].value = String(settings[key]);
  el[key].addEventListener('input', () => {
    settings[key] = Number(el[key].value);
    saveSettings();
  });
}
function saveSettings() {
  try {
    localStorage.setItem('exoframe', JSON.stringify(settings));
  } catch {
    // Storage blocked: the setting still applies until the page closes
  }
}

// ---------------------------------------------------------------- net

function send(name: string, data: unknown) {
  if (online) RPC.call(name, data, RPC.Mode.OTHERS).catch(() => {});
}

/** Shares this player's round numbers with the room. */
function share() {
  if (online) myPlayer().setState('p', myShared(), true);
}

// ?dev also allows a shorter match, for example ?dev&kills=2&seconds=60
const query = new URLSearchParams(location.search);
const dev = query.has('dev');
const rules: Rules = {
  ...DEFAULT_RULES,
  ...(dev && Number(query.get('kills')) > 0 ? { kills: Number(query.get('kills')) } : {}),
  ...(dev && Number(query.get('seconds')) > 0 ? { seconds: Number(query.get('seconds')) } : {}),
};

/** One client runs the match and the bots: the room's host, or this one when offline. */
const hosting = () => session && (!online || isHost());

interface BotSetup {
  count: number;
  level: number;
}
let botStates: BotState[] = [];
let lastBotSend = 0;

const bots = new Bots({
  actors: () => {
    const list: Actor[] = [...remotes].filter(([, r]) => r.seen).map(([id, r]) => ({ id, pos: r.pos, dead: r.dead, protected: r.protected, cloaked: r.cloaked }));
    if (me.deployed) list.push({ id: me.id, pos: me.pos, dead: me.dead, protected: me.protT > 0, cloaked: me.cloakT > 0 });
    return list;
  },
  ray: (o, d, max, skip) => {
    const hit = castRay(o, d, max, skip, true);
    return { t: hit.t, id: hit.kind === 'me' ? me.id : hit.id };
  },
  hurt: (id, dmg, from) => hurt(id, dmg, from),
  shot: (o, ends, w) => {
    for (const e of ends) fx.tracer(o, e, w.color);
    blip(300, 0.05, 'square', 0.03, -150, o);
    send('shot', { o: arr(o), e: ends.map(arr), c: w.color });
  },
  launch: (o, d, kind, owner) => {
    spawnRocket(o.clone(), d, true, owner, kind);
    send('rocket', { o: arr(o), d: arr(d), k: kind, by: owner });
  },
  suitFx: (p, kind, color) => {
    suitFx(p, kind, color);
    send('suitfx', { p: arr(p), k: kind, c: color });
  },
  killed: (killer, victim) => {
    send('kill', { k: killer, v: victim });
    onKill(killer, victim);
  },
});

let ranBots = false;
/** On becoming the host, carries on with the last host's bots where they stood, before anything overwrites them. */
function takeOverBots() {
  if (!ranBots && botStates.length) bots.adopt(botStates);
  ranBots = true;
}

/** Keeps the right number of bots in the room and shows the setting to everyone. */
function tickBots() {
  const host = hosting();
  const shared = online ? (getState('setup') as BotSetup | undefined) : undefined;
  const setup = shared ?? { count: settings.bots, level: settings.level };
  if (host && online && !shared) setState('setup', setup, true);
  el.bots.disabled = el.level.disabled = !host;
  el.botHint.textContent = host ? '' : 'set by the room host';
  if (document.activeElement !== el.bots) el.bots.value = String(setup.count);
  if (document.activeElement !== el.level) el.level.value = String(setup.level);
  if (!host) return;
  takeOverBots();
  const people = [...remotes.values()].filter((r) => !r.bot);
  const playing = me.deployed || people.some((r) => r.shared()?.deployed);
  bots.level = setup.level;
  bots.setCount(playing ? Math.min(setup.count, 7 - people.length) : 0);
}

/** Runs the bots on the host, and mirrors them as fighters on every client. */
function updateBots(dt: number) {
  if (!session) return;
  if (hosting()) {
    takeOverBots();
    bots.fighting = match.phase !== 'end';
    bots.update(dt);
    botStates = bots.states();
    if (online && now - lastBotSend >= 0.05) {
      lastBotSend = now;
      setState('bots', botStates, false);
    }
  } else {
    ranBots = false;
    bots.list = [];
    botStates = (getState('bots') as BotState[] | undefined) ?? [];
  }
  for (const b of botStates) {
    if (remotes.has(b.id)) continue;
    const find = () => botStates.find((x) => x.id === b.id);
    addFighter(b.id, b.name, b.color, true, () => find()?.s, () => {
      const s = find();
      return s && { n: match.n, k: s.k, d: s.d, ready: match.n, deployed: true };
    });
  }
  for (const [id, r] of remotes) if (r.bot && !botStates.some((b) => b.id === id)) removeFighter(id);
}

for (let i = 0; i <= 5; i++) el.bots.add(new Option(i ? String(i) : 'None', String(i)));
LEVELS.forEach((name, i) => el.level.add(new Option(name, String(i))));
el.bots.value = String(settings.bots);
el.level.value = String(settings.level);
for (const box of [el.bots, el.level]) {
  box.addEventListener('change', () => {
    if (!hosting()) return;
    settings.bots = Number(el.bots.value);
    settings.level = Number(el.level.value);
    saveSettings();
    if (online) setState('setup', { count: settings.bots, level: settings.level }, true);
    box.blur();
  });
}

let lastTick = performance.now();
/** The host runs the match and shares it; everyone else follows. Runs on a timer so it survives a hidden tab. */
function tickMatch() {
  const t = performance.now();
  const dt = (t - lastTick) / 1000;
  lastTick = t;
  if (!session) return;
  tickBots();
  if (hosting()) {
    const players = standings().filter((r) => r.deployed).map((r) => ({ id: r.id, kills: r.k, ready: r.ready }));
    const next = stepMatch(match, players, dt, rules);
    const changed = next.phase !== match.phase || next.n !== match.n || Math.ceil(next.left) !== Math.ceil(match.left);
    match = next;
    if (changed && online) setState('match', match, true);
  } else {
    match = (getState('match') as Match | undefined) ?? match;
  }
  if (match.phase === 'play' && match.n !== me.round) startRound();
}

function startRound() {
  if (hosting()) bots.reset();
  me.round = match.n;
  me.kills = me.deaths = 0;
  loseSuit(false);
  me.charge = dev ? 100 : 0;
  if (me.deployed) {
    respawn();
    toast(`ROUND ${match.n} · FIRST TO ${rules.kills}`);
    blip(440, 0.4, 'triangle', 0.07, 440);
  }
  share();
}

const arr = (v: THREE.Vector3) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
const vec = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

function addRemote(state: PlayerState) {
  const profile = state.getProfile();
  addFighter(
    state.id,
    profile.name || 'Pilot',
    profile.color?.hex ?? 0xff6b6b,
    false,
    () => state.getState('s') as number[] | undefined,
    () => state.getState('p') as Shared | undefined,
  );
  state.onQuit(() => removeFighter(state.id));
}

function removeFighter(id: string) {
  const r = remotes.get(id);
  if (!r) return;
  scene.remove(r.holder);
  disposeAvatar(r.avatar);
  remotes.delete(id);
  feed(`${r.name} left`);
}

function addFighter(id: string, name: string, color: number, bot: boolean, packet: Remote['packet'], shared: Remote['shared']) {
  const holder = new THREE.Group();
  const avatar = buildAvatar('marine', color);
  addOutline(avatar, color);
  holder.add(avatar);
  const shield = makeShield();
  holder.add(shield);
  holder.visible = false;
  scene.add(holder);
  remotes.set(id, {
    bot,
    packet,
    shared,
    name,
    color,
    holder,
    avatar,
    shield,
    suit: 'marine',
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    yaw: 0,
    targetYaw: 0,
    dead: true,
    seen: false,
    protected: false,
    cloaked: false,
  });
  feed(`${name} joined`);
}

async function connect() {
  try {
    await insertCoin({ maxPlayersPerRoom: 8 });
    const mine = myPlayer();
    me.id = mine.id;
    const profile = mine.getProfile();
    me.name = profile.name || 'You';
    me.color = profile.color?.hex ?? me.color;
    myAvatar = swapAvatar(myHolder, myAvatar, me.suit, me.color);
    online = true;
    el.invite.hidden = false;
    share();

    onPlayerJoin((p) => {
      if (p.id !== me.id) addRemote(p);
    });

    RPC.register('shot', async (d: { o: number[]; e: number[][]; c: number }) => {
      const o = vec(d.o);
      for (const e of d.e) fx.tracer(o, vec(e), d.c);
      blip(300, 0.05, 'square', 0.03, -150, o);
    });
    RPC.register('rocket', async (d: { o: number[]; d: number[]; k?: number; by?: string }, sender) => {
      spawnRocket(vec(d.o), vec(d.d), false, d.by ?? sender.id, d.k ?? 0);
    });
    RPC.register('hit', async (d: { t: string; d: number; by?: string }, sender) => {
      const from = d.by ?? sender.id;
      if (d.t === me.id) applyDamage(d.d, from);
      else if (hosting()) bots.damage(d.t, d.d, from);
    });
    RPC.register('kill', async (d: { k: string; v: string }) => onKill(d.k, d.v));
    RPC.register('suitfx', async (d: { p: number[]; k: string; c: number }) => suitFx(vec(d.p), d.k, d.c));

    const code = getRoomCode();
    el.room.textContent = code ? `ROOM ${code} · share this page's link to invite` : '';
  } catch (err) {
    console.warn('Multiplayer unavailable, playing solo', err);
    el.room.textContent = 'OFFLINE · solo practice';
  }
  session = true;
  lastTick = performance.now();
  el.go.textContent = "DEPLOY";
  el.start.classList.remove("hidden");
  el.go.disabled = false;
}

// ---------------------------------------------------------------- combat

type HitKind = 'none' | 'world' | 'player' | 'drone' | 'me';
interface Hit {
  t: number;
  kind: HitKind;
  id?: string;
  drone?: Drone;
}

function dronesActive() {
  return match.phase === 'warmup';
}

/** Nearest thing along a ray: arena, other players, drones and (optionally) the local player. */
function castRay(o: THREE.Vector3, d: THREE.Vector3, max: number, skipId?: string, includeMe = false): Hit {
  const hit: Hit = { t: max, kind: 'none' };
  const w = rayWorld(o, d);
  if (w < hit.t) {
    hit.t = w;
    hit.kind = 'world';
  }
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen || id === skipId) continue;
    const p = r.pos;
    const [w2, h] = HITBOX[r.suit];
    const t = rayBox(o, d, p.x - w2, p.y, p.z - w2, p.x + w2, p.y + h, p.z + w2);
    if (t < hit.t) {
      hit.t = t;
      hit.kind = 'player';
      hit.id = id;
    }
  }
  if (dronesActive()) {
    for (const dr of drones) {
      if (dr.respawnAt) continue;
      const p = dr.pos;
      const t = rayBox(o, d, p.x - 0.8, p.y - 0.8, p.z - 0.8, p.x + 0.8, p.y + 0.8, p.z + 0.8);
      if (t < hit.t) {
        hit.t = t;
        hit.kind = 'drone';
        hit.drone = dr;
      }
    }
  }
  if (includeMe && !me.dead) {
    const p = me.pos;
    const [w2, h] = HITBOX[me.suit];
    const t = rayBox(o, d, p.x - w2, p.y, p.z - w2, p.x + w2, p.y + h, p.z + w2);
    if (t < hit.t) {
      hit.t = t;
      hit.kind = 'me';
    }
  }
  return hit;
}

/** Someone else is standing in the core. */
function coreContested() {
  return [...remotes.values()].some((r) => r.seen && !r.dead && inCore(r.pos));
}

function addCharge(amount: number) {
  if (me.suit === 'marine') me.charge = Math.min(100, me.charge + amount);
}

/** Delivers damage to whoever owns the target: this player, a bot run here, or another client. */
function hurt(id: string, dmg: number, from: string) {
  if (id === me.id) applyDamage(dmg, from);
  else if (hosting() && remotes.get(id)?.bot) bots.damage(id, dmg, from);
  else send('hit', { t: id, d: dmg, by: from });
}

function damagePlayer(id: string, dmg: number) {
  if (match.phase === 'end' || remotes.get(id)?.protected) return;
  hurt(id, dmg, me.id);
  hitmarker();
  addCharge(dmg * 0.15);
}

function damageDrone(dr: Drone, dmg: number) {
  if (dr.respawnAt) return;
  dr.hp -= dmg;
  hitmarker();
  if (dr.hp <= 0) {
    dr.respawnAt = now + 3;
    dr.mesh.visible = false;
    fx.burst(dr.pos, 0xff6b4d, 2.5);
    blip(160, 0.3, 'sawtooth', 0.06, -110);
    addCharge(25);
  }
}

const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const flat = new THREE.Vector3();
const camPos = new THREE.Vector3();
const pivot = new THREE.Vector3();
const aim = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

/** Works out where the crosshair points (`aim`) and where shots leave from (`muzzle`). Returns the shot direction. */
function takeAim(): THREE.Vector3 {
  if (me.suit === 'marine') {
    // First person: the camera is the eye
    const sight = castRay(camPos, fwd, 300);
    aim.copy(camPos).addScaledVector(fwd, sight.t);
    muzzle.copy(camPos).addScaledVector(right, 0.2).addScaledVector(fwd, 0.5);
    muzzle.y -= 0.16;
    if (sight.t < 1.2) return fwd.clone();
  } else {
    // Third person: ignore anything between the camera and the suit
    const skip = Math.max(0, tmp.subVectors(pivot, camPos).dot(fwd));
    tmp.copy(camPos).addScaledVector(fwd, skip);
    const sight = castRay(tmp, fwd, 300);
    aim.copy(tmp).addScaledVector(fwd, sight.t);
    muzzle.copy(me.pos).addScaledVector(right, 0.35).addScaledVector(flat, 0.6);
    muzzle.y += 1.4;
  }
  return tmp2.subVectors(aim, muzzle).normalize().clone();
}

function fire(w: Weapon, spreadMul = 1) {
  me.protT = 0;
  const base = takeAim();
  const spread = w.spread * spreadMul;
  const ends: number[][] = [];
  const dealt = new Map<string, number>();
  for (let i = 0; i < w.pellets; i++) {
    const d = base.clone();
    d.x += (Math.random() - 0.5) * 2 * spread;
    d.y += (Math.random() - 0.5) * 2 * spread;
    d.z += (Math.random() - 0.5) * 2 * spread;
    d.normalize();
    const hit = castRay(muzzle, d, w.range);
    const end = muzzle.clone().addScaledVector(d, hit.t);
    fx.tracer(muzzle, end, w.color);
    ends.push(arr(end));
    if (hit.kind === 'player') dealt.set(hit.id!, (dealt.get(hit.id!) ?? 0) + w.damage);
    else if (hit.kind === 'drone') damageDrone(hit.drone!, w.damage);
  }
  for (const [id, dmg] of dealt) damagePlayer(id, dmg);
  send('shot', { o: arr(muzzle), e: ends, c: w.color });
  gunKick = 0.08;
  blip(w.pellets > 1 ? 150 : 420, w.pellets > 1 ? 0.16 : 0.06, 'square', 0.035, -200);
}

/** Fires an explosive projectile of the given kind at the crosshair. */
function launch(kind: number, spread = 0) {
  me.protT = 0;
  const d = takeAim();
  if (spread) {
    d.x += (Math.random() - 0.5) * 2 * spread;
    d.y += (Math.random() - 0.5) * 2 * spread;
    d.z += (Math.random() - 0.5) * 2 * spread;
    d.normalize();
  }
  if (kind === 2) d.setY(d.y + 0.18).normalize();
  spawnRocket(muzzle.clone(), d, true, me.id, kind);
  send('rocket', { o: arr(muzzle), d: [+d.x.toFixed(3), +d.y.toFixed(3), +d.z.toFixed(3)], k: kind });
  gunKick = 0.12;
  blip(kind === 0 ? 110 : 190, kind === 0 ? 0.35 : 0.18, 'sawtooth', 0.06, -60);
}

const UPV = new THREE.Vector3(0, 1, 0);
const rocketGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.7, 8);
function spawnRocket(pos: THREE.Vector3, dir: THREE.Vector3, auth: boolean, ownerId: string, kind: number) {
  const P = PROJ[kind] ?? PROJ[0];
  const mesh = new THREE.Mesh(rocketGeo, new THREE.MeshBasicMaterial({ color: 0xffc27a }));
  mesh.scale.setScalar(P.size);
  mesh.quaternion.setFromUnitVectors(UPV, dir);
  mesh.position.copy(pos);
  scene.add(mesh);
  rockets.push({ mesh, pos, vel: dir.clone().multiplyScalar(P.speed), dir: dir.clone(), auth, ownerId, life: 4, kind });
}

function explode(p: THREE.Vector3, auth: boolean, kind: number, owner: string) {
  const P = PROJ[kind] ?? PROJ[0];
  const radius = P.splash;
  fx.burst(p, 0xffa040, radius);
  blip(90, 0.3 + radius * 0.03, 'sawtooth', 0.09, -55, p);
  if (!auth) return;
  const byMe = owner === me.id;
  const falloff = (dist: number) => Math.round(P.damage * (1 - 0.6 * (dist / radius)));
  for (const [id, r] of remotes) {
    if (r.dead || !r.seen) continue;
    const dist = tmp.copy(r.pos).setY(r.pos.y + 0.9).distanceTo(p);
    if (dist >= radius) continue;
    if (byMe) damagePlayer(id, falloff(dist));
    else hurt(id, Math.round(falloff(dist) * (id === owner ? 0.4 : 1)), owner);
  }
  if (dronesActive()) {
    for (const dr of drones) {
      const dist = dr.pos.distanceTo(p);
      if (dist < radius) damageDrone(dr, falloff(dist));
    }
  }
  const self = tmp.copy(me.pos).setY(me.pos.y + 0.9).distanceTo(p);
  if (self < radius) applyDamage(Math.round(falloff(self) * (byMe ? 0.4 : 1)), owner);
}

function updateRockets(dt: number) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.vel.y -= PROJ[r.kind].gravity * dt;
    const speed = r.vel.length();
    r.dir.copy(r.vel).divideScalar(speed);
    const step = speed * dt;
    const hit = castRay(r.pos, r.dir, step, r.ownerId, r.ownerId !== me.id);
    r.life -= dt;
    if (hit.kind !== 'none' || r.life <= 0) {
      r.pos.addScaledVector(r.dir, Math.max(0, hit.t - 0.05));
      explode(r.pos, r.auth, r.kind, r.ownerId);
      scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
      rockets.splice(i, 1);
    } else {
      r.pos.addScaledVector(r.dir, step);
      r.mesh.position.copy(r.pos);
      r.mesh.quaternion.setFromUnitVectors(UPV, r.dir);
    }
  }
}

/** Secondary fire (right mouse) and ability (E), per suit. */
function updateSkills(dt: number) {
  me.cd2 -= dt;
  me.cdE -= dt;
  me.fortT -= dt;
  me.cloakT -= dt;
  me.overT -= dt;
  const def = SUITS[me.suit];
  const active = locked && !me.dead;
  me.ads = active && me.suit === 'marine' && altHeld;

  if (active && altPressed && me.cd2 <= 0 && def.secondary.cd > 0 && !weaponsLocked()) {
    me.cd2 = def.secondary.cd;
    if (me.suit === 'kestrel') {
      me.salvo = 4;
      me.salvoNext = now;
    } else if (me.suit === 'bastion') {
      launch(0);
    } else if (me.suit === 'wraith') {
      me.cloakT = 0;
      fire(SLUG);
    }
  }
  if (active && abilityPressed && me.cdE <= 0) {
    me.cdE = def.ability.cd;
    if (me.suit === 'marine') {
      launch(2);
    } else if (me.suit === 'kestrel') {
      me.overT = 4;
      me.energy = 100;
      blip(300, 0.4, 'sine', 0.06, 900);
    } else if (me.suit === 'bastion') {
      me.fortT = 4;
      blip(140, 0.4, 'square', 0.05, 80);
    } else {
      me.cloakT = 5;
      blip(900, 0.3, 'sine', 0.04, -700);
    }
  }
  if (me.salvo > 0 && now >= me.salvoNext) {
    if (active && me.suit === 'kestrel' && !weaponsLocked()) launch(1, 0.035);
    me.salvo--;
    me.salvoNext = now + 0.11;
  }
  altPressed = false;
  abilityPressed = false;

  // Hold X to scrap the suit: you eject on foot and get back part of the charge for the armor that was left
  if (active && me.suit !== 'marine' && keys.has('KeyX')) {
    me.ejectT += dt;
    if (me.ejectT >= 0.7) {
      const left = Math.max(0, me.armor / def.armor);
      loseSuit(true);
      me.charge = Math.round(left * 50);
      me.ejectT = 0;
      toast('SUIT SCRAPPED');
    }
  } else {
    me.ejectT = 0;
  }
}

function suitFx(p: THREE.Vector3, kind: string, color: number) {
  if (kind === 'drop') {
    fx.beam(p, color);
    blip(220, 0.5, 'sine', 0.07, 600);
  } else {
    fx.burst(tmp.copy(p).setY(p.y + 1), color, 3.5);
    blip(200, 0.4, 'sawtooth', 0.07, -150);
  }
}

function callSuit(id: SuitId) {
  if (me.dead || me.suit !== 'marine' || me.charge < 100) return;
  const def = SUITS[id];
  me.suit = id;
  me.armor = def.armor;
  me.energy = 100;
  me.charge = 0;
  me.cd2 = 0;
  me.cdE = 0;
  myAvatar = swapAvatar(myHolder, myAvatar, id, me.color);
  ghost = false;
  suitFx(me.pos, 'drop', def.color);
  send('suitfx', { p: arr(me.pos), k: 'drop', c: def.color });
  toast(`${def.name.toUpperCase()} ONLINE`);
}

function loseSuit(announce: boolean) {
  if (me.suit === 'marine') return;
  const color = SUITS[me.suit].color;
  me.suit = 'marine';
  me.armor = 0;
  me.dashT = 0;
  me.charge = 0;
  me.fortT = me.cloakT = me.overT = me.salvo = 0;
  me.cd2 = 0;
  me.cdE = 0;
  myAvatar = swapAvatar(myHolder, myAvatar, 'marine', me.color);
  ghost = false;
  if (announce) {
    suitFx(me.pos, 'break', color);
    send('suitfx', { p: arr(me.pos), k: 'break', c: color });
    me.vel.y = 7;
    toast("SUIT DESTROYED — YOU'RE ON FOOT");
  }
}

function applyDamage(dmg: number, from: string) {
  if (me.dead || me.protT > 0 || match.phase === 'end') return;
  me.hurtAt = now;
  blip(130, 0.12, 'sawtooth', 0.07, -70);
  const src = remotes.get(from);
  el.hurtDir.style.visibility = src ? 'visible' : 'hidden';
  if (src) {
    tmp.subVectors(src.pos, me.pos);
    const ahead = -Math.sin(me.yaw) * tmp.x - Math.cos(me.yaw) * tmp.z;
    const side = Math.cos(me.yaw) * tmp.x - Math.sin(me.yaw) * tmp.z;
    el.hurtDir.style.transform = `rotate(${Math.atan2(side, ahead)}rad)`;
  }
  if (me.fortT > 0) dmg = Math.round(dmg * 0.4);
  if (me.suit !== 'marine') {
    me.armor -= dmg;
    if (me.armor <= 0) loseSuit(true);
  } else {
    me.hp -= dmg;
    if (me.hp <= 0) die(from);
  }
}

function die(from: string) {
  me.dead = true;
  me.hp = 0;
  me.deaths++;
  me.respawnAt = now + 3;
  const killer = remotes.get(from);
  el.deadBy.textContent = killer
    ? `${killer.name} got you${killer.suit === 'marine' ? ' on foot' : ` in the ${SUITS[killer.suit].name}`} · redeploying…`
    : 'That one was on you · redeploying…';
  loseSuit(false);
  fx.burst(tmp.copy(me.pos).setY(me.pos.y + 1), 0xff4d4d, 2.5);
  share();
  send('kill', { k: from, v: me.id });
  onKill(from, me.id);
}

function onKill(killer: string, victim: string) {
  feed(killer === victim ? `${nameOf(victim)} blew themselves up` : `${nameOf(killer)} ▸ ${nameOf(victim)}`);
  if (killer !== victim && hosting()) bots.credit(killer);
  if (killer === me.id && victim !== me.id) {
    me.kills++;
    addCharge(35);
    share();
    toast(`YOU GOT ${nameOf(victim)}`);
    blip(660, 0.25, 'triangle', 0.07, 500);
  }
}

function respawn() {
  const enemies = [...remotes.values()].filter((r) => r.seen && !r.dead).map((r) => r.pos);
  const [x, z] = pickSpawn(enemies);
  me.pos.set(x, 0, z);
  me.vel.set(0, 0, 0);
  me.yaw = Math.atan2(x, z);
  me.pitch = 0;
  me.hp = 100;
  me.protT = 2;
  me.dead = false;
}

// ---------------------------------------------------------------- update

function moveToward(cur: number, target: number, maxDelta: number) {
  const d = target - cur;
  return Math.abs(d) <= maxDelta ? target : cur + Math.sign(d) * maxDelta;
}

const wish = new THREE.Vector3();

function updateMe(dt: number) {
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
    if (now >= me.respawnAt) respawn();
    return;
  }

  me.protT -= dt;
  if (now - me.hurtAt > 5) me.hp = Math.min(100, me.hp + 15 * dt);

  const f = locked ? (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) : 0;
  const s = locked ? (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) : 0;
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
    if (jumpPressed && me.grounded) {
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
    if (jumpPressed) {
      if (me.grounded) {
        me.vel.y = def.jump;
        me.jumps = 1;
      } else if (isMarine && me.wallGrace > 0) {
        // Wall kick: push off the wall and get the air jump back
        me.vel.x = me.wallN.x * 8 + wish.x * 4;
        me.vel.z = me.wallN.z * 8 + wish.z * 4;
        me.vel.y = 9.5;
        me.jumps = 1;
        me.wallGrace = 0;
        blip(520, 0.08, 'triangle', 0.04, 300);
      } else if ((me.suit === 'wraith' || isMarine) && me.jumps < 2) {
        me.vel.y = def.jump;
        me.jumps = 2;
        fx.burst(me.pos, def.color, 1.2);
      }
    }
    if (space && def.lift && !me.grounded && me.energy > 0) {
      if (me.vel.y < def.liftMax) me.vel.y = Math.min(def.liftMax, me.vel.y + def.lift * dt);
      me.energy -= def.liftCost * dt;
      me.thrusting = true;
    }
    // Shooting in mid-air hovers, paid for with flight energy so the Kestrel has to land eventually
    if (me.suit === 'kestrel' && firing && !me.grounded && !me.thrusting && me.vel.y < -1.5 && me.energy > 0) {
      me.vel.y = -1.5;
      me.energy -= 14 * dt;
    }
    // Suits with thrusters fall gently
    if (def.lift && me.vel.y < -9) me.vel.y = -9;

    if (dashPressed && me.suit === 'wraith' && me.energy >= 34) {
      const dir = moving ? wish : flat;
      me.vel.set(dir.x * 30, 0, dir.z * 30);
      me.dashT = 0.18;
      me.energy -= 34;
      blip(500, 0.15, 'sine', 0.05, 700);
    }
    if (slidePressed && isMarine && me.grounded && moving) {
      me.slideT = 0.75;
      me.slideDir.copy(wish);
      blip(240, 0.25, 'sawtooth', 0.03, -120);
    }
  }
  jumpPressed = false;
  dashPressed = false;
  slidePressed = false;

  me.grounded = moveAndCollide(me.pos, me.vel, dt);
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
  else if (!me.thrusting && !(def.lift && firing)) me.energy += def.regen * (def.lift ? 0.12 : 0.3) * dt;
  me.energy = me.overT > 0 ? 100 : Math.max(0, Math.min(100, me.energy));
  if (isMarine) addCharge((inCore(me.pos) && !coreContested() ? 9 : 1) * dt);
}

let eye = 1.62;
let ghost = false;

function updateCamera() {
  const fp = me.suit === 'marine';
  const fov = fp ? (me.ads ? 46 : 82) : 72;
  if (Math.abs(camera.fov - fov) > 0.1) {
    camera.fov += (fov - camera.fov) * 0.25;
    camera.updateProjectionMatrix();
  }

  let dist = 0;
  if (fp) {
    // On foot: first person, eye drops while sliding
    eye += ((me.slideT > 0 ? 0.95 : 1.62) - eye) * 0.3;
    camPos.copy(me.pos);
    camPos.y += eye;
    pivot.copy(camPos);
  } else {
    // In a suit: over the right shoulder, further out for the bulky suit, so it never covers the crosshair
    pivot.copy(me.pos);
    pivot.y += 1.55;
    const big = me.suit === 'bastion';
    tmp.copy(right).multiplyScalar(big ? 1.6 : 1.15).addScaledVector(fwd, big ? -5 : -4.2);
    tmp.y += big ? 0.9 : 0.6;
    const len = tmp.length();
    tmp.divideScalar(len);
    const blocked = rayWorld(pivot, tmp);
    dist = Math.max(0.4, Math.min(len, blocked - 0.25));
    camPos.copy(pivot).addScaledVector(tmp, dist);
  }
  camera.position.copy(camPos);
  camera.rotation.set(me.pitch, me.yaw, 0);

  myHolder.position.copy(me.pos);
  myHolder.rotation.y = me.yaw;
  myHolder.visible = !fp && !me.dead && dist > 1.2;
  myShield.visible = me.fortT > 0;
  setFlames(myAvatar, me.thrusting, now);
  const cloaked = me.cloakT > 0;
  if (cloaked !== ghost) {
    ghost = cloaked;
    setGhost(myAvatar, cloaked);
  }

  gunKick *= 0.8;
  viewGun.visible = fp && !me.dead;
  viewGun.position.set(me.ads ? 0 : 0.2, me.ads ? -0.1 : -0.17, -0.42 + gunKick);
}

function updateRemotes(dt: number) {
  const k = 1 - Math.exp(-16 * dt);
  for (const r of remotes.values()) {
    const s = r.packet();
    if (!s) {
      r.holder.visible = false;
      continue;
    }
    r.target.set(s[0], s[1], s[2]);
    r.targetYaw = s[3];
    const suit = SUIT_ORDER[s[5]] ?? 'marine';
    if (suit !== r.suit) {
      r.suit = suit;
      r.avatar = swapAvatar(r.holder, r.avatar, suit, r.color);
      addOutline(r.avatar, r.color);
    }
    const wasDead = r.dead;
    r.dead = (s[6] & 1) === 1;
    if (!r.seen || (wasDead && !r.dead) || r.pos.distanceToSquared(r.target) > 400) {
      r.pos.copy(r.target);
      r.yaw = r.targetYaw;
      r.seen = true;
    } else {
      r.pos.lerp(r.target, k);
      const dy = Math.atan2(Math.sin(r.targetYaw - r.yaw), Math.cos(r.targetYaw - r.yaw));
      r.yaw += dy * k;
    }
    if (!wasDead && r.dead) fx.burst(tmp.copy(r.pos).setY(r.pos.y + 1), 0xff4d4d, 2.5);
    // Cloaked players (flag 8) are not drawn at all
    r.holder.visible = !r.dead && !r.cloaked;
    r.shield.visible = (s[6] & 4) === 4;
    r.protected = (s[6] & 16) === 16;
    r.cloaked = (s[6] & 8) === 8;
    r.holder.position.copy(r.pos);
    r.avatar.rotation.y = r.yaw;
    setFlames(r.avatar, (s[6] & 2) === 2, now);
  }
}

function updateDrones() {
  const active = dronesActive();
  for (const dr of drones) {
    if (dr.respawnAt && now >= dr.respawnAt) {
      dr.respawnAt = 0;
      dr.hp = 50;
    }
    dr.pos.set(
      dr.base.x + Math.sin(now * 0.7 + dr.phase) * 3,
      dr.base.y + Math.sin(now * 1.3 + dr.phase) * 1,
      dr.base.z + Math.cos(now * 0.5 + dr.phase) * 3,
    );
    dr.mesh.position.copy(dr.pos);
    dr.mesh.rotation.y = now;
    dr.mesh.visible = active && !dr.respawnAt;
  }
}

let lastSend = 0;
let lastScore = 0;
function sync() {
  if (now - lastScore > 0.5) {
    lastScore = now;
    drawScore();
    drawMatch();
  }
  if (!online || now - lastSend < 0.05) return;
  lastSend = now;
  myPlayer().setState(
    's',
    [
      ...arr(me.pos),
      +me.yaw.toFixed(2),
      +me.pitch.toFixed(2),
      SUIT_ORDER.indexOf(me.suit),
      (me.dead ? 1 : 0) | (me.thrusting ? 2 : 0) | (me.fortT > 0 || me.protT > 0 ? 4 : 0) | (me.cloakT > 0 ? 8 : 0) | (me.protT > 0 ? 16 : 0),
    ],
    false,
  );
}

let last = performance.now();
function frame(t: number) {
  const dt = Math.min((t - last) / 1000, 1 / 30);
  last = t;
  now = t / 1000;

  updateMe(dt);
  updateCamera();
  if (firing && locked && !me.dead && !weaponsLocked() && now >= me.nextShot) {
    const w = SUITS[me.suit].weapon;
    me.nextShot = now + 1 / w.rate;
    me.cloakT = 0;
    fire(w, me.ads ? 0.3 : 1);
  }
  updateSkills(dt);
  updateBots(dt);
  updateRemotes(dt);
  updateDrones();
  updateRockets(dt);
  fx.update(dt);
  sync();
  drawHud();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Testing shortcut: add ?dev to the address to start with a full suit charge
if (dev) {
  me.charge = 100;
  Object.assign(window, { exo: { me, remotes, bots, rockets, standings, applyDamage, match: () => match } });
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
