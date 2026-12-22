/** A small synthesiser for building sounds out of layers, and the loudness meter that sets their level. */

/** Sample rate every sound is made at. */
export const RATE = 44100;

/** Repeatable random numbers, so a sound comes out the same every time it is made. */
export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Layer {
  /** start, in seconds */
  t?: number;
  /** how long it takes to die away once the attack is over */
  d: number;
  /** level */
  g?: number;
  /** attack time */
  a?: number;
  /** time held at full level before dying away */
  hold?: number;
}

interface Noise extends Layer {
  /** filter frequency, sliding to `f2` */
  f: number;
  f2?: number;
  q?: number;
  type?: BiquadFilterType;
}

interface Tone extends Layer {
  /** pitch, sliding to `f2` over `slide` seconds */
  f: number;
  f2?: number;
  slide?: number;
  wave?: OscillatorType;
  /** frequency modulation: speed relative to the pitch, and depth relative to the pitch */
  fm?: [ratio: number, depth: number];
  /** low-pass filter, sliding to `lp2` */
  lp?: number;
  lp2?: number;
}

let hiss: AudioBuffer | undefined;
function whiteNoise(ctx: BaseAudioContext) {
  if (hiss) return hiss;
  hiss = ctx.createBuffer(1, RATE * 3, RATE);
  const data = hiss.getChannelData(0);
  const rnd = random(77);
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
  return hiss;
}

/** Soft saturation: adds weight and keeps peaks in check. */
export function curve(drive: number) {
  const c = new Float32Array(1025);
  for (let i = 0; i < c.length; i++) c[i] = Math.tanh((i / 512 - 1) * drive) / Math.tanh(drive);
  return c;
}

export class Kit {
  private ctx: BaseAudioContext;
  private out: AudioNode;
  /** random number from 0 to 1 */
  rnd: () => number;

  constructor(ctx: BaseAudioContext, out: AudioNode, rnd: () => number) {
    this.ctx = ctx;
    this.out = out;
    this.rnd = rnd;
  }

  /** A number within `amount` (a fraction) of `n`. */
  near(n: number, amount = 0.06) {
    return n * (1 + (this.rnd() * 2 - 1) * amount);
  }

  private shape({ t = 0, d, g = 1, a = 0.001, hold = 0 }: Layer) {
    const env = this.ctx.createGain();
    const peak = t + a + hold;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(g, t + a);
    env.gain.setValueAtTime(g, peak);
    env.gain.exponentialRampToValueAtTime(g * 0.005, peak + d);
    env.gain.linearRampToValueAtTime(0, peak + d + 0.004);
    env.connect(this.out);
    return { env, start: t, peak, end: peak + d + 0.005 };
  }

  noise(o: Noise) {
    const { env, start, end } = this.shape(o);
    const src = this.ctx.createBufferSource();
    src.buffer = whiteNoise(this.ctx);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = o.type ?? 'lowpass';
    filter.Q.value = o.q ?? 0.7;
    filter.frequency.setValueAtTime(o.f, start);
    if (o.f2) filter.frequency.exponentialRampToValueAtTime(o.f2, end);
    src.connect(filter).connect(env);
    src.start(start, this.rnd() * 2.9);
    src.stop(end);
  }

  tone(o: Tone) {
    const { env, start, end } = this.shape(o);
    const osc = this.ctx.createOscillator();
    osc.type = o.wave ?? 'sine';
    const until = o.slide ? start + o.slide : end;
    osc.frequency.setValueAtTime(o.f, start);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, until);
    if (o.fm) {
      const mod = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      mod.frequency.setValueAtTime(o.f * o.fm[0], start);
      depth.gain.setValueAtTime(o.f * o.fm[1], start);
      depth.gain.exponentialRampToValueAtTime(o.f * o.fm[1] * 0.02 + 0.001, end);
      if (o.f2) mod.frequency.exponentialRampToValueAtTime(o.f2 * o.fm[0], until);
      mod.connect(depth).connect(osc.frequency);
      mod.start(start);
      mod.stop(end);
    }
    if (o.lp) {
      const filter = this.ctx.createBiquadFilter();
      filter.frequency.setValueAtTime(o.lp, start);
      if (o.lp2) filter.frequency.exponentialRampToValueAtTime(o.lp2, end);
      osc.connect(filter).connect(env);
    } else osc.connect(env);
    osc.start(start);
    osc.stop(end);
  }

  /** Struck metal: partials that do not line up, the high ones dying first. */
  clank(t: number, f: number, d: number, g: number) {
    [1, 1.52, 2.17, 2.74, 3.63, 5.1].forEach((r, i) =>
      this.tone({ t, f: this.near(f * r, 0.03), d: d / (1 + i * 0.35), g: g / (1 + i * 0.5) }),
    );
    this.noise({ t, d: 0.012, g: g * 1.2, type: 'highpass', f: 3500 });
  }

  /** Scattered small ticks, as from debris. */
  crackle(t: number, span: number, count: number, g: number, f: number) {
    for (let i = 0; i < count; i++) {
      const p = this.rnd();
      this.noise({ t: t + p * p * span, d: 0.012 + this.rnd() * 0.03, g: g * (1 - p * 0.7), type: 'bandpass', f: this.near(f, 0.6), q: 3 });
    }
  }
}

/** Loudest 80 ms of a sound as the ear judges it, in dB (K-weighting, as used by broadcast loudness meters). */
export function loudness(data: Float32Array, rate = RATE) {
  const shelfK = Math.tan((Math.PI * 1681.97) / rate);
  const vh = 10 ** (3.99984 / 20);
  const vb = vh ** 0.4996667;
  const a0 = 1 + shelfK / 0.7071752 + shelfK * shelfK;
  const b = [(vh + (vb * shelfK) / 0.7071752 + shelfK * shelfK) / a0, (2 * (shelfK * shelfK - vh)) / a0, (vh - (vb * shelfK) / 0.7071752 + shelfK * shelfK) / a0];
  const a = [(2 * (shelfK * shelfK - 1)) / a0, (1 - shelfK / 0.7071752 + shelfK * shelfK) / a0];
  const hpK = Math.tan((Math.PI * 38.13547) / rate);
  const h0 = 1 + hpK / 0.5003270 + hpK * hpK;
  const h = [(2 * (hpK * hpK - 1)) / h0, (1 - hpK / 0.5003270 + hpK * hpK) / h0];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  const hop = Math.round(rate * 0.02);
  const sums: number[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    const z = y - 2 * y1 + y2 - h[0] * z1 - h[1] * z2;
    x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
    sum += z * z;
    if (i % hop === hop - 1 || i === data.length - 1) {
      sums.push(sum);
      sum = 0;
    }
  }
  let best = 0;
  for (let i = 0; i < sums.length; i++) best = Math.max(best, sums[i] + (sums[i + 1] ?? 0) + (sums[i + 2] ?? 0) + (sums[i + 3] ?? 0));
  return 10 * Math.log10(best / (hop * 4) + 1e-12) - 0.691;
}
