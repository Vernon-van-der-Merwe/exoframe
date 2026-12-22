/** All sound and music. The game names a moment, this decides what is heard. Everything is made in code, see src/sound/. */
import type * as THREE from 'three';
import { PROJ } from './suits.ts';
import { me, rules, settings, standings, S } from './state.ts';
import { makeAll } from './sound/bank.ts';
import { Mixer, type Ear } from './sound/mixer.ts';
import { bulk, landForce, slideVoice, updateMine, updateOthers, weaponPitch } from './sound/motion.ts';
import { levelFor, Music, type Level } from './sound/music.ts';
import { RECIPES } from './sound/recipes.ts';

/** Every moment in the game that can make a sound. */
export type SoundName =
  | 'shot' | 'lastRounds' | 'dry' | 'reload' | 'swap' | 'launch' | 'explode' | 'hit' | 'hurt' | 'kill' | 'death' | 'droneDown'
  | 'suitDrop' | 'suitBreak' | 'ability' | 'jump' | 'airJump' | 'wallKick' | 'land' | 'slide' | 'dash' | 'pad' | 'wallRun' | 'climb' | 'takeoff' | 'cut' | 'spent' | 'slam' | 'refused'
  | 'lock' | 'shed'
  | 'round' | 'win' | 'lose' | 'click' | 'hover';

export interface SoundOptions {
  /** where it happens; left out for the player's own sounds */
  at?: THREE.Vector3;
  /** which weapon (by name), projectile kind or suit */
  kind?: string | number;
  /** part of a replay, heard from its camera */
  past?: boolean;
}

/** While a replay runs: where it is heard from, and how fast it goes. The fight meanwhile is turned well down. */
let replay: (Ear & { speed: number }) | undefined;
export const hearReplay = (from?: typeof replay) => void (replay = from);

let mixer: Mixer | undefined;
let music: Music | undefined;
/** clock time until which a context that is still waking up may be played into */
let waking = 0;
/** how busy the last few seconds were, 0 to 1; drives the music */
let heat = 0;
let theme = -1;
let final = false;
let checked = 0;
/** set from the listening page to hold one level of music */
let forced: Level | undefined;

/** Browsers only allow sound after a click, so Deploy calls this. So does the first click or key anywhere. */
export function unlockAudio() {
  try {
    if (!mixer) start(new AudioContext({ latencyHint: 'interactive' }));
    const ctx = mixer!.ctx as AudioContext;
    if (ctx.state !== 'running' && !document.hidden) {
      waking = performance.now() + 400;
      ctx.resume().catch(() => {});
    }
  } catch {
    // No sound on this device: the game carries on in silence
  }
}

/** The browser is still waiting for a click, a key or a tap. Buttons on a controller do not count. */
export const silent = () => !!mixer && mixer.ctx instanceof AudioContext && mixer.ctx.state !== 'running';

/** Builds the mixer on any audio context. Tests pass an offline one. */
export function start(ctx: BaseAudioContext, seed?: number) {
  makeAll().catch(() => {});
  mixer = new Mixer(ctx);
  music = new Music(ctx, mixer.music, seed);
  recent.length = 0;
  heat = checked = 0;
}

// iPhones only count the finger being lifted, and stop the sound for a call until the next one
for (const e of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(e, unlockAudio, { capture: true, passive: true });
// A hidden page draws no frames, so nothing would update the sound: pause it instead
document.addEventListener('visibilitychange', () => {
  const ctx = mixer?.ctx;
  if (!ctx || !(ctx instanceof AudioContext)) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else unlockAudio();
});

/** Sounds started while the page's audio sleeps would all burst out when it wakes. */
const awake = () => mixer && (!(mixer.ctx instanceof AudioContext) || mixer.ctx.state === 'running' || performance.now() < waking);

/** 0 is silent and 2 is double; anything odd left in saved settings counts as normal. */
const slider = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 1);

/** The same moment again within this many seconds is one sound: a shotgun hitting with nine pellets is one hit. */
const GAP: Partial<Record<SoundName, number>> = { hit: 0.04, hurt: 0.06, hover: 0.04, ability: 0.3, dash: 0.15, suitDrop: 0.1, suitBreak: 0.1, lock: 0.02 };
const recent: { key: string; at?: THREE.Vector3; t: number }[] = [];

function repeated(name: SoundName, kind: SoundOptions['kind'], at?: THREE.Vector3) {
  const gap = GAP[name];
  if (!gap) return false;
  const t = mixer!.ctx.currentTime;
  const key = `${name}:${kind ?? ''}`;
  while (recent.length && t - recent[0].t > 0.5) recent.shift();
  if (recent.some((r) => r.key === key && t - r.t < gap && (at && r.at ? r.at.distanceTo(at) < 5 : at === r.at))) return true;
  recent.push({ key, at: at?.clone(), t });
  return false;
}

/** The recipe for a moment, and how fast to play it. */
export function choose(name: SoundName, kind?: string | number, mine = true): [id: string, rate: number] {
  const size = bulk(me.suit);
  switch (name) {
    case 'lastRounds':
      // Higher as they run out
      return [name, 1.5 - 0.08 * Number(kind)];
    case 'reload':
      return [`reload:${kind}`, mine && size === 2 ? 0.72 : mine && size === 1 ? 0.86 : 1];
    case 'jump':
      return [`jump:${Math.min(1, size)}`, size === 2 ? 0.75 : 1];
    case 'land':
      return [`land:${size}`, 1];
    case 'hit':
      return [kind ? 'hit:back' : 'hit', 1];
    case 'hurt':
      if (kind) return ['hurt:back', 1];
      return [me.suit === 'marine' ? 'hurt:body' : 'hurt:suit', size === 2 ? 0.8 : 1];
    case 'death':
      return [mine ? 'death:me' : 'death:other', 1];
  }
  const id = kind === undefined ? name : `${name}:${kind}`;
  if (RECIPES[id]) return [id, 1];
  if (name === 'shot') return ['shot:default', weaponPitch(String(kind))];
  if (name === 'explode') {
    // A new projectile sounds like the known one nearest its blast, slightly off its pitch
    const splash = PROJ[Number(kind)]?.splash ?? 4.5;
    return [splash > 5 ? 'explode:0' : splash < 3.5 ? 'explode:1' : 'explode:2', 1.12];
  }
  return [RECIPES[name] ? name : `${name}:default`, 1];
}

export function play(name: SoundName, { at, kind, past }: SoundOptions = {}) {
  if (!mixer || !awake() || !slider(settings.vol)) return;
  try {
    // A round won by others means nothing to someone still on the start screen
    if (!me.deployed && (name === 'win' || name === 'lose')) return;
    // Anything at the player's own position is theirs
    const mine = !at || at === me.pos;
    if (mine) at = undefined;
    if (repeated(name, kind, at)) return;
    const [id, base] = choose(name, kind, mine);
    if (name === 'win' || name === 'lose') mixer.hush(2.6);
    if (name === 'round') mixer.hush(1.2);
    const { group, tuned } = RECIPES[id];
    const loose = group === 'shot' || group === 'boom' || group === 'body' || name === 'hurt' ? 0.045 : 0;
    const rate = base * (tuned ? 2 ** (music!.key / 12) : 1 + (Math.random() * 2 - 1) * loose);
    const under = replay && !past && group !== 'ui' && group !== 'alert' ? 0.15 : 1;
    const gain = (name === 'land' ? landForce() : 1) * (loose ? 0.92 + Math.random() * 0.16 : 1) * under;
    const voice = mixer.play(id, { at, gain, rate: past ? rate * (0.45 + 0.55 * replay!.speed) : rate, ear: past ? replay : undefined });
    if (name === 'slide') slideVoice(voice);
    if (voice) stir(name, voice.level);
  } catch {
    // Never let a sound stop the game
  }
}

/** What each moment adds to the action, at full volume. */
const STIR: Partial<Record<SoundName, number>> = { shot: 0.022, launch: 0.05, explode: 0.09, hit: 0.03, hurt: 0.1, kill: 0.3, death: 0.12, suitDrop: 0.15, suitBreak: 0.15 };
function stir(name: SoundName, level: number) {
  heat = Math.min(1, heat + (STIR[name] ?? 0) * Math.min(1, level));
}

/** The last minute of a round, or the leader needs one more kill, or it is tied at time up. */
function lastStretch() {
  if (S.match.phase !== 'play') return false;
  return S.match.left <= Math.min(60, rules.seconds / 4) || (standings()[0]?.k ?? 0) >= rules.kills - 1;
}

/** Called every frame, for footsteps, thrusters, music and anything else continuous. */
export function updateSound(dt: number) {
  // Get everything made while the start screen is up
  if (!mixer || !awake()) return void (typeof OfflineAudioContext !== 'undefined' && makeAll().catch(() => {}));
  try {
    const { ctx } = mixer;
    const effects = slider(settings.vol);
    const loud = slider(settings.music);
    const menu = !S.locked;
    // A paused solo game keeps its music; thrusters, rockets and the core fall quiet
    if (effects && !S.paused && !replay) {
      updateOthers(mixer, dt, play);
      updateMine(mixer, dt);
    }
    heat *= Math.exp(-dt / 6);
    if (ctx.currentTime - checked > 0.5 || ctx.currentTime < checked) {
      checked = ctx.currentTime;
      final = lastStretch();
      if (S.match.n !== theme) {
        theme = S.match.n;
        music!.compose();
      }
    }
    const progress = 1 - Math.min(1, S.match.left / rules.seconds);
    music!.update(forced ?? levelFor({ menu, phase: S.match.phase, heat, progress, final }), loud > 0);
    mixer.update(dt, {
      effects,
      music: loud,
      // The fight goes on behind the menu, further away
      world: menu ? 0.3 : 1,
      musicCutoff: me.deployed && me.dead && S.match.phase === 'play' ? 420 : 18000,
    });
  } catch {
    // Never let a sound stop the game
  }
}

/** For the listening page and tests. */
export const inspect = {
  get mixer() {
    return mixer;
  },
  get music() {
    return music;
  },
  get heat() {
    return heat;
  },
  forceMusic(level?: Level) {
    forced = level;
  },
};
