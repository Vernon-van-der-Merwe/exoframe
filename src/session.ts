/** Match flow, bots and room setup, run by the host. */
import type * as THREE from 'three';
import { loadMap, current } from './world.ts';
import { MAPS } from './maps/index.ts';
import { stepMatch, type Match } from './match.ts';
import { Bots, LEVELS, type Actor, type BotState } from './bots.ts';
import { isHost, getState, restHost, setState, watchHost } from './online.ts';
import { DEFAULTS, handheld, settings, me, remotes, rockets, standings, saveSettings, dev, rules, arr, S } from './state.ts';
import { scene, showArena, fx } from './scene.ts';
import { toast } from './hud.ts';
import { el } from './dom.ts';
import { send, share } from './net.ts';
import { smooth } from './smooth.ts';
import { placeDrones, removeFighter, addFighter } from './fighters.ts';
import { castRay, hurt, slam, spawnRocket, onBroke, onKill, respawn } from './combat.ts';
import { suitFx, loseSuit, dropField } from './skills.ts';
import { clearBodies, shotBy } from './bodies.ts';
import { play } from './sound.ts';
import { fields } from './rules.ts';
import { SUITS } from './suits.ts';
import { keptScore } from './profile.ts';
import { HEIST, invited, mode, startHeist } from './mode.ts';

/** One client runs the match and the bots: the room's host, or this one when offline. */
export const hosting = () => S.session && (!S.online || isHost());

export interface BotSetup {
  map: string;
  count: number;
  level: number;
  /** who picked this, so guests can see whose choice it is */
  host?: string;
}

export let botStates: BotState[] = [];

export let lastBotSend = 0;

export const bots = new Bots({
  actors: () => {
    const list: Actor[] = [...remotes].filter(([, r]) => r.seen).map(([id, r]) => ({ id, pos: r.pos, dead: r.dead, protected: r.protected, cloaked: r.cloaked, suit: r.suit, yaw: r.yaw, armor01: r.armor01 }));
    if (me.deployed) list.push({ id: me.id, pos: me.pos, dead: me.dead, protected: me.protT > 0, cloaked: me.cloakT > 0, suit: me.suit, yaw: me.yaw, armor01: me.armor / (SUITS[me.suit].armor || 1) });
    return list;
  },
  ray: (o, d, max, skip) => {
    const hit = castRay(o, d, max, skip, true);
    return { t: hit.t, id: hit.kind === 'me' ? me.id : hit.id };
  },
  hurt: (id, harm, from) => hurt(id, harm, from),
  shot: (o, ends, w, by) => {
    fx.shot(o, ends, w.color, w.casing);
    play('shot', { kind: w.name, at: o });
    send('shot', { o: arr(o), e: ends.map(arr), c: w.color, w: w.name, by });
    shotBy(by, o, ends, w.name);
  },
  slam: (p, fell, by) => slam(p, fell, by),
  field: (p, owner) => {
    dropField(p, owner, p);
    send('field', { p: arr(p), by: owner });
  },
  launch: (o, d, kind, owner) => {
    spawnRocket(o.clone(), d, true, owner, kind);
    play('launch', { kind, at: o });
    send('rocket', { o: arr(o), d: arr(d), k: kind, by: owner });
  },
  suitFx: (p, kind, color) => {
    suitFx(p, kind, color);
    send('suitfx', { p: arr(p), k: kind, c: color });
  },
  broke: (by, victim, suit) => {
    send('broke', { k: by, v: victim, s: suit });
    onBroke(by, victim, suit);
  },
  killed: (killer, victim) => {
    died = true;
    send('kill', { k: killer, v: victim });
    onKill(killer, victim);
  },
});

export let ranBots = false;
/** A bot just died. The next host must know that as surely as the kill, or someone could kill it again. */
let died = false;

/** Seconds a round waits for someone to come back when only one player is left in it, and how long it has. Enough to open the browser again. */
const PATIENCE = 20;
let waited = 0;

/** Until then a new host leaves the round and the bots alone: a page that just loaded has not let the others in yet. */
let settled = 0;
/** since when this page has followed another host */
let followed = 0;

/**
 * On becoming the host, carries on with the room's map, round and bots as they stand, before anything overwrites them.
 * A host who reloads the page is made host again at once, before this page has seen any of them.
 */
export function takeOver() {
  if (ranBots) return;
  ranBots = true;
  if (S.online) {
    const map = (getState('setup') as BotSetup | undefined)?.map;
    if (map && map !== current.id) switchMap(map, false);
    S.match = (getState('match') as Match | undefined) ?? S.match;
    // Joining a round that is under way does not start it again
    if (!me.round) {
      me.round = S.match.n;
      takeScore();
    }
    if (!followed || performance.now() - followed < 1500) settled = performance.now() + 1500;
    followed = 0;
    botStates = (getState('bots') as BotState[] | undefined) ?? botStates;
  }
  if (botStates.length) bots.adopt(botStates);
}

/** Keeps the right number of bots in the room and shows the setting to everyone. */
export function tickBots() {
  const host = hosting();
  if (host) takeOver();
  const shared = S.online ? (getState('setup') as BotSetup | undefined) : undefined;
  const setup = shared ?? { count: settings.bots, level: settings.level, map: settings.map };
  if (host && S.online && shared?.host !== me.id) setState('setup', { ...setup, host: me.id }, true);
  el.bots.disabled = el.level.disabled = el.map.disabled = !host;
  if (document.activeElement !== el.bots) el.bots.value = String(setup.count);
  if (document.activeElement !== el.level) el.level.value = String(setup.level);
  if (document.activeElement !== el.map) el.map.value = setup.map;
  if (setup.map !== current.id) switchMap(setup.map);
  if (!host) return;
  const people = [...remotes.values()].filter((r) => !r.bot);
  const playing = me.deployed || people.some((r) => r.shared()?.deployed);
  bots.level = setup.level;
  if (performance.now() < settled) return;
  bots.setCount(playing ? Math.min(setup.count, 7 - people.length) : 0);
}

/** Runs the bots on the host, and mirrors them as fighters on every client. */
export function updateBots(dt: number) {
  if (!S.session) return;
  if (hosting()) {
    takeOver();
    bots.fighting = S.match.phase !== 'end';
    // The first frame after a hidden page is back has no length, and a speed worked out over that is not a number
    if (dt > 0) bots.update(dt);
    botStates = bots.states();
    if (S.online && (died || S.now - lastBotSend >= 0.05)) {
      lastBotSend = S.now;
      setState('bots', botStates, died);
      died = false;
    }
  } else {
    ranBots = false;
    followed ||= performance.now();
    bots.list = [];
    botStates = (getState('bots') as BotState[] | undefined) ?? [];
  }
  for (const b of botStates) {
    if (remotes.has(b.id)) continue;
    const find = () => botStates.find((x) => x.id === b.id);
    addFighter(b.id, b.name, b.color, true, smooth(() => find()?.s, () => S.now), () => {
      const s = find();
      return s && { n: S.match.n, k: s.k, d: s.d, ready: S.match.n, deployed: true };
    });
  }
  for (const [id, r] of remotes) if (r.bot && !botStates.some((b) => b.id === id)) removeFighter(id);
}

for (let i = 0; i <= 5; i++) el.bots.add(new Option(i ? String(i) : 'None', String(i)));

LEVELS.forEach((name, i) => el.level.add(new Option(name, String(i))));

for (const m of MAPS) el.map.add(new Option(m.name, m.id));
if (!MAPS.some((m) => m.id === settings.map)) settings.map = MAPS[0].id;
if (!LEVELS[settings.level]) settings.level = DEFAULTS.level;
if (![...el.bots.options].some((o) => o.value === String(settings.bots))) settings.bots = DEFAULTS.bots;
el.map.value = settings.map;

el.bots.value = String(settings.bots);

el.level.value = String(settings.level);

for (const box of [el.bots, el.level, el.map]) {
  box.addEventListener('change', () => {
    if (S.online && !isHost()) return;
    settings.bots = Number(el.bots.value);
    settings.level = Number(el.level.value);
    settings.map = el.map.value;
    saveSettings();
    if (S.online) setState('setup', { count: settings.bots, level: settings.level, map: settings.map, host: me.id }, true);
  });
}

/** A room can be playing the other mode: gets that going. */
export const rightMode = async () => !mode.on && S.online && (getState(HEIST) || (invited && !getState('setup'))) && startHeist();

export let lastTick = performance.now();

/** The host runs the match and shares it; everyone else follows. Runs on a timer so it survives a hidden tab. */
export function tickMatch() {
  const t = performance.now();
  const dt = (t - lastTick) / 1000;
  lastTick = t;
  rightMode();
  if (mode.on) return mode.on.tick();
  const before = S.match.phase;
  if (S.paused) return;
  if (!S.session) {
    // Solo setup, before the game starts: show the picked map behind the menu
    if (settings.map !== current.id) switchMap(settings.map);
    return;
  }
  tickBots();
  if (hosting()) {
    const players = standings().filter((r) => r.deployed).map((r) => ({ id: r.id, kills: r.k, ready: r.ready }));
    waited = S.online && S.match.phase === 'play' && players.length < 2 ? waited + dt : 0;
    const wait = t < settled || (waited > 0 && waited < PATIENCE);
    const next = wait ? S.match : stepMatch(S.match, players, dt, rules);
    const changed = next.phase !== S.match.phase || next.n !== S.match.n || Math.ceil(next.left) !== Math.ceil(S.match.left);
    S.match = next;
    if (changed && S.online) setState('match', S.match, true);
  } else {
    S.match = (getState('match') as Match | undefined) ?? S.match;
    if (me.deployed) watchHost();
  }
  if (before === 'play' && S.match.phase === 'end') play(S.match.win === me.id ? 'win' : 'lose');
  if (S.match.phase === 'play' && S.match.n !== me.round) startRound();
}

// A phone stops pages it does not show. Computers do not, and before a match the host may be sending the invite link in another app
document.addEventListener('visibilitychange', () => {
  if (document.hidden && handheld && S.online && [...remotes.values()].some((r) => !r.bot)) restHost();
});

/** Loads another arena. The host then starts a fresh round in it, unless the room was already playing there. */
function switchMap(id: string, restart = hosting()) {
  // A room can ask for a map this page does not have, when someone still has an older version open
  if (!MAPS.some((m) => m.id === id)) return;
  loadMap(id);
  showArena();
  placeDrones();
  for (const r of rockets.splice(0)) {
    scene.remove(r.mesh);
    (r.mesh.material as THREE.Material).dispose();
  }
  fields.length = 0;
  clearBodies();
  if (restart) {
    S.match = { ...S.match, phase: 'warmup', left: 0 };
    if (S.online) setState('match', S.match, true);
  }
  // Where everyone stood in the last arena says nothing about this one
  for (const r of remotes.values()) r.seen = false;
  bots.reset();
  respawn();
  if (!me.deployed) {
    me.dead = true;
    me.respawnAt = Infinity;
  }
}

/** Nothing yet, or what this player had when they left the round. */
function takeScore() {
  const kept = keptScore();
  me.kills = kept?.k ?? 0;
  me.deaths = kept?.d ?? 0;
  if (kept) share();
}

export function startRound() {
  if (hosting()) bots.reset();
  fields.length = 0;
  me.round = S.match.n;
  takeScore();
  loseSuit(false);
  me.charge = dev ? 100 : 0;
  if (me.deployed) {
    respawn();
    toast(`ROUND ${S.match.n} · FIRST TO ${rules.kills}`);
    play('round');
  }
  share();
}
