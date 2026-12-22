import type * as THREE from 'three';
import { me, settings } from './state.ts';

/** Every moment in the game that can make a sound. */
export type SoundName =
  | 'shot' | 'launch' | 'explode' | 'hit' | 'hurt' | 'kill' | 'death' | 'droneDown'
  | 'suitDrop' | 'suitBreak' | 'ability' | 'jump' | 'airJump' | 'wallKick' | 'land' | 'slide' | 'dash'
  | 'round' | 'win' | 'lose';

export interface SoundOptions {
  /** where it happens; left out for the player's own sounds */
  at?: THREE.Vector3;
  /** which weapon (by name), projectile kind or suit */
  kind?: string | number;
}

type Blip = [freq: number, dur: number, type: OscillatorType, vol: number, slide: number];
const BLIPS: Partial<Record<SoundName, Blip>> = {
  shot: [420, 0.06, 'square', 0.035, -200],
  launch: [150, 0.25, 'sawtooth', 0.06, -60],
  explode: [90, 0.45, 'sawtooth', 0.09, -55],
  hit: [1400, 0.05, 'triangle', 0.05, 0],
  hurt: [130, 0.12, 'sawtooth', 0.07, -70],
  kill: [660, 0.25, 'triangle', 0.07, 500],
  droneDown: [160, 0.3, 'sawtooth', 0.06, -110],
  suitDrop: [220, 0.5, 'sine', 0.07, 600],
  suitBreak: [200, 0.4, 'sawtooth', 0.07, -150],
  ability: [300, 0.4, 'sine', 0.06, 600],
  wallKick: [520, 0.08, 'triangle', 0.04, 300],
  slide: [240, 0.25, 'sawtooth', 0.03, -120],
  dash: [500, 0.15, 'sine', 0.05, 700],
  round: [440, 0.4, 'triangle', 0.07, 440],
};

let actx: AudioContext | undefined;
/** Browsers only allow sound after a click, so Deploy calls this. */
export function unlockAudio() {
  actx ??= new AudioContext();
}

export function play(name: SoundName, { at }: SoundOptions = {}) {
  const b = BLIPS[name];
  if (!actx || !b) return;
  const [freq, dur, type, base, slide] = b;
  const vol = (base * settings.vol) / (at ? 1 + at.distanceTo(me.pos) / 15 : 1);
  if (vol <= 0.0001) return;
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

/** Called every frame, for footsteps, thrusters, music and anything else continuous. */
export function updateSound(_dt: number) {}
