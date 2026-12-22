/** Original music, composed as it plays: a theme is made up for each round and its parts come and go with the action. */
import { note, RECIPES } from './recipes.ts';
import { take } from './bank.ts';
import { random } from './synth.ts';

/** 0 menu, 1 quiet, 2 skirmish, 3 heavy fighting, 4 the final stretch. */
export type Level = 0 | 1 | 2 | 3 | 4;

export interface Scene {
  menu: boolean;
  phase: 'warmup' | 'play' | 'end';
  /** how busy the last few seconds were, 0 to 1 */
  heat: number;
  /** how far through the round, 0 to 1 */
  progress: number;
  /** the last minute, or the next kill could win */
  final: boolean;
}

/** How much music the moment calls for. */
export function levelFor({ menu, phase, heat, progress, final }: Scene): Level {
  if (menu || phase === 'end') return 0;
  if (phase === 'warmup') return heat > 0.3 ? 2 : 1;
  if (final) return 4;
  // The same amount of action counts for more as the round goes on
  const h = heat * (1 + 0.5 * progress);
  return h > 0.5 ? 3 : h > 0.16 ? 2 : 1;
}

const SCALE = [0, 2, 3, 5, 7, 8, 10];
/** Semitones above D for a step of the minor scale, which may run past one octave either way. */
const degree = (d: number) => SCALE[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

// Four chords each, as steps of the scale
const PROGRESSIONS = [[0, 5, 2, 6], [0, 3, 5, 6], [0, 2, 5, 3], [0, 6, 5, 6], [5, 6, 0, 0], [0, 0, 3, 5]];
// Where a theme's notes start, in sixteenths over two bars
const RHYTHMS = [[0, 3, 6, 12, 16, 22], [0, 6, 10, 16, 19, 22, 28], [0, 4, 6, 14, 16, 24], [2, 6, 8, 16, 18, 22, 24]];
const ARPS = [[0, 2, 4, 7, 4, 2], [0, 4, 2, 7], [7, 4, 2, 0, 2, 4], [0, 4, 7, 9, 7, 4, 2, 4]];
const BASS: Record<Level, number[]> = {
  0: [],
  1: [0, 6, 12],
  2: [0, 3, 6, 8, 11, 14],
  3: [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15],
  4: [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15],
};
const TEMPO: Record<Level, number> = { 0: 92, 1: 112, 2: 112, 3: 112, 4: 122 };
/** Evens out the levels, so busier music is fuller rather than just louder. */
const TRIM: Record<Level, number> = { 0: 1.35, 1: 0.95, 2: 0.8, 3: 0.68, 4: 0.72 };
const AHEAD = 0.28;

export class Music {
  private ctx: BaseAudioContext;
  /** everything passes through here */
  private mix: GainNode;
  private pads: GainNode;
  private echoIn: GainNode;
  private delay: DelayNode;
  private rnd: () => number;
  /** time of the next sixteenth, and its number since the current phrase began */
  private next = 0;
  private step = 0;
  private chords = PROGRESSIONS[0];
  private rhythm = RHYTHMS[0];
  private tune: number[] = [];
  private arp = ARPS[0];
  /** bars in a row that called for less than is playing */
  private calm = 0;
  level: Level = 0;
  /** semitones the whole piece is raised by; the final stretch lifts it */
  key = 0;

  constructor(ctx: BaseAudioContext, out: GainNode, seed = Math.random() * 1e9) {
    this.ctx = ctx;
    this.rnd = random(seed);
    this.pads = ctx.createGain();
    this.mix = ctx.createGain();
    this.mix.gain.value = TRIM[0];
    this.mix.connect(out);
    this.pads.connect(this.mix);
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = 0.4;
    const again = ctx.createGain();
    again.gain.value = 0.38;
    const soften = ctx.createBiquadFilter();
    soften.frequency.value = 2200;
    this.echoIn = ctx.createGain();
    this.echoIn.gain.value = 0.42;
    this.echoIn.connect(this.delay).connect(soften);
    soften.connect(again).connect(this.delay);
    soften.connect(this.mix);
    this.compose();
  }

  /** Makes up new chords, and a new tune over them unless told to keep the old one. */
  compose(tune = true) {
    const pick = <T>(list: T[]) => list[Math.floor(this.rnd() * list.length)];
    this.chords = pick(PROGRESSIONS);
    this.arp = pick(ARPS);
    if (!tune) return;
    this.rhythm = pick(RHYTHMS);
    // A tune that moves mostly by step, turns back when it strays, and starts and ends on the chord
    let at = pick([4, 7, 9]);
    this.tune = this.rhythm.map((_, i) => {
      if (i) at += pick([-2, -1, -1, 1, 1, 2]) + (at > 10 ? -2 : at < 3 ? 2 : 0);
      if (i === 0 || i === this.rhythm.length - 1) at = [0, 2, 4, 7, 9, 11].reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
      return at;
    });
  }

  /** Called every frame. Books notes a little ahead, so a slow frame does not make the music stumble. */
  update(want: Level, audible: boolean) {
    const now = this.ctx.currentTime;
    // Fallen behind after a stall: carry on from here rather than playing the missed notes at once
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + AHEAD) {
      if (this.step % 16 === 0) this.bar(want, audible);
      if (audible) this.sixteenth(this.next, this.step);
      this.next += 15 / TEMPO[this.level];
      this.step++;
    }
  }

  /** Changes happen on the bar line. Stepping up is immediate; stepping down waits four bars, so it never flickers. */
  private bar(want: Level, audible: boolean) {
    const was = this.level;
    this.calm = want < was ? this.calm + 1 : 0;
    if (want > was || (want === 0 && was) || this.calm >= 4) {
      this.level = want;
      this.calm = 0;
      this.mix.gain.setTargetAtTime(TRIM[want], this.next, 0.08);
      if ((want === 0) !== (was === 0) || (want === 4) !== (was === 4)) {
        this.step = 0;
        this.key = want === 4 ? 3 : 0;
        this.delay.delayTime.setValueAtTime((15 / TEMPO[want]) * 3, this.next);
      }
      if (audible && want > was && want >= 2) this.hit('crash', this.next, 1);
    }
    const bars = this.step / 16;
    // The tune stays long enough to be recognised, over chords that move on sooner
    if (bars && bars % 16 === 0) this.compose(bars % 32 === 0);
    if (audible && bars % this.chordBars === 0) this.pad(this.next);
    // Lead into the next eight bars
    if (audible && this.level >= 3 && bars % 8 === 7) this.hit('riser', this.next, 0.8);
    if (audible && this.level >= 3 && bars % 8 === 0) this.hit('crash', this.next, 0.8);
  }

  private get chordBars() {
    return this.level === 4 ? 1 : 2;
  }

  private chordAt(step: number) {
    return this.chords[Math.floor(step / 16 / this.chordBars) % 4];
  }

  private sixteenth(t: number, step: number) {
    const L = this.level;
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const chord = this.chordAt(step);
    const fill = L >= 3 && bar % 8 === 7 && s >= 10;
    const beat = 60 / TEMPO[L];

    // Drums
    if (L === 1 && (s === 0 || (s === 10 && bar % 2))) this.hit('kick', t, 0.7);
    if (L === 2 && (s === 0 || s === 7 || s === 10)) this.hit('kick', t, s ? 0.75 : 0.95);
    if (L >= 3 && s % 4 === 0) this.hit('kick', t, 1);
    if (L === 2 && s === 8) this.hit('snare', t, 0.7);
    if (L >= 3 && (s === 4 || s === 12)) this.hit('snare', t, 0.9);
    if (fill) this.hit('tom', t, 0.5 + (s - 10) * 0.08, 7 - (s - 10) * 2);
    if (L === 1 && s % 8 === 4) this.hit('hat', t, 0.6);
    if (L === 2 && s % 2 === 0) this.hit('hat', t, s % 4 ? 0.9 : 0.55);
    if (L >= 3) this.hit('hat', t, [0.6, 0.35, 0.9, 0.4][s % 4]);
    if (L >= 3 && s % 8 === 6) this.hit('openHat', t, L === 4 ? 0.9 : 0.6);
    if (L >= 3 && s % 4 === 0) {
      // The chords breathe around the kick
      this.pads.gain.setValueAtTime(0.55, t);
      this.pads.gain.linearRampToValueAtTime(1, t + beat * 0.6);
    } else if (L < 3 && s === 0) this.pads.gain.setValueAtTime(1, t);

    // Bass: the chord's root, jumping an octave on some offbeats
    if (BASS[L].includes(s)) {
      const root = degree(chord) > 7 ? degree(chord) - 12 : degree(chord);
      const up = L >= 3 && (s === 6 || s === 14) ? 12 : 0;
      this.play('bass', t, L === 1 ? 0.8 : s % 4 === 0 ? 1 : 0.72, root + up);
    }

    // Running notes over the chord
    if (L >= 2 && (L > 2 || s % 2 === 0)) {
      const n = this.arp[(L === 2 ? step / 2 : step) % this.arp.length];
      this.play('pluck', t, (L === 2 ? 0.75 : 0.6) * (s % 4 ? 0.75 : 1), degree(chord + n), 0.3 * Math.sin(step * 0.7), true);
    }

    // The theme: a slow bell when calm, the lead at the end. Each pair of bars answers the last.
    const slow = L === 0 ? 2 : 1;
    if ((L === 0 || L === 1 || L === 4 || (L === 3 && bar % 8 >= 4)) && step % slow === 0) {
      const at = this.rhythm.indexOf((step / slow) % 32);
      const phrase = Math.floor(step / slow / 32) % 4;
      const rest = L < 2 && phrase === 3;
      if (at >= 0 && !rest) {
        const last = at === this.rhythm.length - 1;
        const n = this.tune[at] + (last && phrase % 2 ? -2 : 0);
        // Long notes settle onto the chord underneath
        const d = at === 0 || last ? this.settle(n, chord) : n;
        if (L >= 3) this.play('lead', t, L === 4 ? 0.95 : 0.6, degree(d) > 14 ? degree(d) - 12 : degree(d), 0, true);
        else this.play('bell', t, L ? 0.45 : 0.85, degree(d) - 12, 0.25 * Math.sin(at * 2.1), true);
      }
    }
  }

  private settle(d: number, chord: number) {
    for (const off of [0, -1, 1]) if ([0, 2, 4].includes((((d + off - chord) % 7) + 7) % 7)) return d + off;
    return d;
  }

  /** A slow chord from a handful of soft oscillators, opening up with the level. */
  private pad(t: number) {
    const L = this.level;
    const long = (this.chordBars * 240) / TEMPO[L];
    const chord = this.chordAt(this.step);
    const filter = this.ctx.createBiquadFilter();
    const top = [620, 560, 750, 1200, 1700][L];
    filter.frequency.setValueAtTime(top * 0.6, t);
    filter.frequency.linearRampToValueAtTime(top, t + long * 0.5);
    filter.frequency.linearRampToValueAtTime(top * 0.6, t + long);
    const env = this.ctx.createGain();
    const g = [0.021, 0.015, 0.014, 0.014, 0.017][L];
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(g, t + (L === 4 ? 0.05 : L ? 0.4 : 1.1));
    env.gain.setValueAtTime(g, t + long - 0.05);
    env.gain.linearRampToValueAtTime(0, t + long + (L ? 0.35 : 1.4));
    filter.connect(env).connect(this.pads);
    const end = t + long + (L ? 0.4 : 1.5);
    // Kept in one octave whatever the chord, so the voices move as little as possible
    for (const n of [0, 2, 4, 8]) {
      const semis = ((((degree(chord + n) + 5) % 12) + 12) % 12) - 5;
      for (const cents of [-0.06, 0.06]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = note(semis - 12 + this.key + cents);
        o.connect(filter);
        o.start(t);
        o.stop(end);
      }
    }
  }

  private hit(name: string, t: number, gain: number, semis = 0) {
    this.play(name, t, gain, semis - this.key);
  }

  private play(name: string, t: number, gain: number, semis: number, pan = 0, echo = false) {
    const id = `music:${name}`;
    const buffer = RECIPES[id] && take(id);
    if (!buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 2 ** ((semis + this.key) / 12);
    const amp = this.ctx.createGain();
    amp.gain.value = gain;
    let node: AudioNode = src.connect(amp);
    if (pan) {
      const side = this.ctx.createStereoPanner();
      side.pan.value = pan;
      node = node.connect(side);
    }
    node.connect(this.mix);
    if (echo) node.connect(this.echoIn);
    src.start(t);
  }
}
