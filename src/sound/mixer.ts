/** Where every sound meets: buses, placing sounds around the player, the voice limit and the final limiter. */
import * as THREE from 'three';
import { rayWorld } from '../world.ts';
import { me } from '../state.ts';
import { random, RATE } from './synth.ts';
import { take } from './bank.ts';
import { RECIPES, type Group } from './recipes.ts';

/** How each group carries: full volume within `near` metres, silent at `far`. `max` voices at once, `rank` decides who gives way. */
const GROUPS: Record<Group, { near: number; far: number; max: number; rank: number }> = {
  shot: { near: 9, far: 130, max: 9, rank: 2 },
  boom: { near: 16, far: 170, max: 6, rank: 4 },
  step: { near: 6, far: 36, max: 6, rank: 2.5 },
  body: { near: 7, far: 55, max: 5, rank: 2 },
  alert: { near: 10, far: 100, max: 6, rank: 9 },
  ui: { near: 10, far: 100, max: 4, rank: 9 },
  loop: { near: 7, far: 60, max: 8, rank: 1 },
  music: { near: 1, far: 1, max: 1, rank: 1 },
};
/** One-off sounds playing at once, whoever makes them. */
export const MAX_VOICES = 26;
const MAX_LOOPS = 8;
const OPEN = 18000;

export interface Place {
  gain: number;
  pan: number;
  cutoff: number;
}

/** Who hears it: the player, or the camera of a replay. */
export interface Ear {
  pos: THREE.Vector3;
  yaw: number;
}

const ear = new THREE.Vector3();
const dir = new THREE.Vector3();

/** How much the arena is in the way: 0 clear, 0.5 behind something low, 1 behind a wall. */
function blocked(at: THREE.Vector3, who: Ear = me) {
  ear.copy(who.pos);
  ear.y += 1.5;
  for (const lift of [0.3, 2.6]) {
    dir.copy(at).sub(ear);
    dir.y += lift;
    const d = dir.length();
    if (d < 1.2 || rayWorld(ear, dir.divideScalar(d)) > d - 0.4) return lift > 1 ? 0.5 : 0;
  }
  return 1;
}

/** Works out how something sounds from where the player stands and faces. */
export function place(at: THREE.Vector3, group: Group, wall = blocked(at), who: Ear = me): Place {
  const { near, far } = GROUPS[group];
  const dx = at.x - who.pos.x;
  const dy = at.y - who.pos.y;
  const dz = at.z - who.pos.z;
  const flat = Math.hypot(dx, dz);
  const d = Math.hypot(flat, dy);
  const side = Math.cos(who.yaw) * dx - Math.sin(who.yaw) * dz;
  const ahead = -Math.sin(who.yaw) * dx - Math.cos(who.yaw) * dz;
  // Sounds almost on top of the player have no clear side
  const sure = Math.min(1, flat / 2.5);
  const behind = flat > 0.01 ? Math.max(0, -ahead / flat) * sure : 0;
  const fade = Math.max(0, 1 - d / far);
  return {
    gain: (near / Math.max(near, d)) * Math.sqrt(fade) * (1 - 0.5 * wall) * (1 - 0.15 * behind),
    pan: flat > 0.01 ? (side / flat) * sure * 0.85 : 0,
    // Walls, distance and being behind the player all take off the top end
    cutoff: Math.max(280, OPEN * Math.exp(-d / 30) * (1 - 0.82 * behind) * (wall === 1 ? 0.05 : wall ? 0.22 : 1)),
  };
}

interface Voice {
  id: string;
  group: Group;
  src: AudioBufferSourceNode;
  gain: GainNode;
  pan?: StereoPannerNode;
  at?: THREE.Vector3;
  ear?: Ear;
  level: number;
  wall: number;
  began: number;
  ends: number;
}

interface Loop {
  src: AudioBufferSourceNode;
  gain: GainNode;
  filter: BiquadFilterNode;
  pan: StereoPannerNode;
  at?: THREE.Vector3;
  wall: number;
  checked: number;
}

interface LoopWish {
  key: unknown;
  id: string;
  gain: number;
  at?: THREE.Vector3;
  rate: number;
  cutoff: number;
  heard: number;
}

export class Mixer {
  readonly ctx: BaseAudioContext;
  /** sounds in the arena, and the player's own */
  private world: GainNode;
  /** feedback and menu sounds, never quietened */
  private front: GainNode;
  private echo: GainNode;
  private fx: GainNode;
  /** connect music here */
  readonly music: GainNode;
  private tone: BiquadFilterNode;
  private duck: GainNode;
  /** final output, for meters */
  readonly out: AudioNode;
  voices: Voice[] = [];
  private loops = new Map<unknown, Loop>();
  private wishes: LoopWish[] = [];
  /** how loud the last moments have been, 0 and up; music steps back by this */
  private noise = 0;
  private hushed = 0;
  /** what each control was last told to move to, so unchanged ones are left alone */
  private aims = new WeakMap<AudioParam, number>();
  /** for tests: sounds turned away, and sounds cut short while still clearly audible */
  refused = 0;
  cut = 0;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const gain = (value: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    };
    // Limiter, then a soft ceiling for anything that gets past it
    const ceiling = ctx.createWaveShaper();
    const shape = new Float32Array(4097);
    for (let i = 0; i < shape.length; i++) {
      const x = (i / 2048 - 1) * 4;
      const a = Math.abs(x);
      shape[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17));
    }
    ceiling.curve = shape;
    ceiling.connect(ctx.destination);
    this.out = ceiling;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 5;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    // Compressors turn everything up by a fixed amount afterwards; 0.65 undoes it. The quarter fits the ceiling's range.
    limiter.connect(gain(0.25 * 0.65, ceiling));

    this.fx = gain(0, limiter);
    this.world = gain(1, this.fx);
    this.front = gain(1, this.fx);
    this.duck = gain(1, limiter);
    this.tone = ctx.createBiquadFilter();
    this.tone.frequency.value = OPEN;
    this.tone.connect(this.duck);
    this.music = gain(0, this.tone);

    // The arena's echo
    const room = ctx.createConvolver();
    const len = Math.round(RATE * 1.3);
    const buffer = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: ctx.sampleRate });
    const rnd = random(9);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / RATE;
        // Darker as it fades, with a few distinct bounces up front
        low += (rnd() * 2 - 1 - low) * (0.12 + 0.5 * Math.exp(-t * 5));
        data[i] = t < 0.012 ? 0 : low * Math.exp(-t * 5.2);
      }
      for (const t of [0.019, 0.031, 0.047]) data[Math.round((t + c * 0.004) * RATE)] += 0.5;
    }
    room.buffer = buffer;
    room.connect(gain(0.5, this.world));
    this.echo = gain(1, room);
  }

  /** Plays one sound. Returns the voice, or undefined when it would not be heard. */
  play(id: string, { at, gain = 1, rate = 1, cutoff = OPEN, pan = 0, ear }: { at?: THREE.Vector3; ear?: Ear; gain?: number; rate?: number; cutoff?: number; pan?: number } = {}): Voice | undefined {
    const recipe = RECIPES[id];
    const buffer = take(id);
    if (!recipe || !buffer) return;
    const { group } = recipe;
    const { max, rank } = GROUPS[group];
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.voices = this.voices.filter((v) => v.ends > now);

    const wall = at ? blocked(at, ear) : 0;
    const spot: Place = at ? place(at, group, wall, ear) : { gain: 1, pan, cutoff: OPEN };
    const same = this.voices.filter((v) => v.group === group && v.at);
    // A crowd of the same thing is turned down together, so eight rifles do not bury everything else
    const level = gain * spot.gain * (at ? 1 / Math.sqrt(1 + same.length * 0.3) : 1);
    if (level < 0.012) return;
    // Everything dies away, so a sound nearly over is the first to go
    const left = (v: Voice) => Math.exp((-5 * (now - v.began)) / (v.ends - v.began));
    const score = (v: Voice) => v.level * GROUPS[v.group].rank * (v.at ? 1 : 4) * left(v);
    const crowd = at && same.length >= max ? same : this.voices.length >= MAX_VOICES ? this.voices : undefined;
    if (crowd) {
      const weakest = crowd.reduce((a, b) => (score(b) < score(a) ? b : a));
      if (score(weakest) > level * rank * (at ? 1 : 4)) return void this.refused++;
      if (left(weakest) > 0.25) this.cut++;
      this.stop(weakest);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const amp = ctx.createGain();
    amp.gain.value = level;
    let node: AudioNode = src;
    cutoff = Math.min(cutoff, spot.cutoff);
    if (cutoff < 15000) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = cutoff;
      filter.Q.value = 0.5;
      node = node.connect(filter);
    }
    node = node.connect(amp);
    const front = group === 'ui' || group === 'alert';
    const voice: Voice = { id, group, src, gain: amp, at: at?.clone(), ear, level, wall, began: now, ends: now + buffer.duration / rate };
    if (at || pan) {
      voice.pan = ctx.createStereoPanner();
      voice.pan.pan.value = spot.pan;
      node = node.connect(voice.pan);
    }
    node.connect(front ? this.front : this.world);
    if (!front) {
      // Further away means more echo than direct sound
      const wet = ctx.createGain();
      wet.gain.value = at ? 0.3 + 0.5 * (1 - spot.gain) : 0.22;
      node.connect(wet).connect(this.echo);
    }
    src.start();
    this.voices.push(voice);
    if (group !== 'ui' && group !== 'step') this.noise = Math.min(1.6, this.noise + 10 ** ((recipe.loud + 14) / 20) * level * 0.45);
    return voice;
  }

  stop(v: Voice, fade = 0.02) {
    const now = this.ctx.currentTime;
    v.gain.gain.setTargetAtTime(0, now, fade / 3);
    v.src.stop(now + fade * 1.5);
    v.ends = now;
    this.voices = this.voices.filter((o) => o !== v);
  }

  /** Asks for a continuous sound this frame. It fades in when first asked for and out when no longer asked for. */
  loop(key: unknown, id: string, gain: number, { at, rate = 1, cutoff = OPEN }: { at?: THREE.Vector3; rate?: number; cutoff?: number } = {}) {
    const { near, far } = GROUPS.loop;
    const d = at ? at.distanceTo(me.pos) : 0;
    const heard = d > far ? 0 : gain * (near / Math.max(near, d)) * (this.loops.has(key) ? 1.3 : 1);
    if (heard > 0.004) this.wishes.push({ key, id, gain, at, rate, cutoff, heard });
  }

  /** Quietens the music for a moment, to leave room for a fanfare. */
  hush(seconds: number) {
    this.hushed = this.ctx.currentTime + seconds;
  }

  /** Called every frame after the frame's sounds and loops have been asked for. */
  update(dt: number, mix: { effects: number; music: number; world: number; musicCutoff: number }) {
    const now = this.ctx.currentTime;
    const ease = (p: AudioParam, value: number, time: number) => {
      const was = this.aims.get(p) ?? -1;
      if (Math.abs(value - was) <= Math.abs(was) * 0.004) return;
      this.aims.set(p, value);
      p.setTargetAtTime(value, now, time);
    };
    ease(this.fx.gain, mix.effects, 0.02);
    ease(this.music.gain, mix.music, 0.03);
    ease(this.world.gain, mix.world, 0.08);
    ease(this.tone.frequency, mix.musicCutoff, 0.15);
    this.noise *= Math.exp(-dt / 0.45);
    ease(this.duck.gain, now < this.hushed ? 0.12 : 1 / (1 + 1.1 * this.noise), 0.06);

    // Keep sounds in place while the player turns
    for (const v of this.voices) if (v.pan && v.at) ease(v.pan.pan, place(v.at, v.group, v.wall, v.ear).pan, 0.02);

    const wanted = this.wishes.sort((a, b) => b.heard - a.heard).slice(0, MAX_LOOPS);
    this.wishes = [];
    for (const w of wanted) this.keepLoop(w, now, ease);
    for (const [key, l] of this.loops) {
      if (wanted.some((w) => w.key === key)) continue;
      ease(l.gain.gain, 0, 0.05);
      l.src.stop(now + 0.35);
      this.loops.delete(key);
    }
  }

  private keepLoop(w: LoopWish, now: number, ease: (p: AudioParam, value: number, time: number) => void) {
    let l = this.loops.get(w.key);
    if (!l) {
      const buffer = take(w.id);
      if (!buffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      l = { src, filter: this.ctx.createBiquadFilter(), gain: this.ctx.createGain(), pan: this.ctx.createStereoPanner(), wall: 0, checked: -1 };
      l.gain.gain.value = 0;
      l.filter.Q.value = 0.5;
      src.connect(l.filter).connect(l.gain).connect(l.pan).connect(this.world);
      src.start(now, Math.random() * buffer.duration);
      this.loops.set(w.key, l);
    }
    if (w.at && now - l.checked > 0.12) {
      l.checked = now;
      l.wall = blocked(w.at);
    }
    const spot: Place = w.at ? place(w.at, 'loop', l.wall) : { gain: 1, pan: 0, cutoff: OPEN };
    ease(l.gain.gain, w.gain * spot.gain, 0.05);
    ease(l.pan.pan, spot.pan, 0.03);
    ease(l.filter.frequency, Math.min(w.cutoff, spot.cutoff), 0.05);
    ease(l.src.playbackRate, w.rate, 0.05);
  }

  get loopCount() {
    return this.loops.size;
  }
}
