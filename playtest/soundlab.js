// Runs inside the test browser for sound.mjs: renders sounds and mixes without playing them, and measures the result.
import { choose, inspect, play, start, updateSound } from '/src/sound.ts';
import { allTakes, makeAll } from '/src/sound/bank.ts';
import { RECIPES } from '/src/sound/recipes.ts';
import { loudness, RATE } from '/src/sound/synth.ts';
import { me, MOMENTS, reset, S, SCENES, settings, v3, wall } from '/playtest/stage.js';

const dB = (x) => (x > 1e-6 ? 20 * Math.log10(x) : -120);
const round = (n) => Math.round(n * 10) / 10;
const peakOf = (d) => {
  let p = 0;
  for (const x of d) if (x > p) p = x;
  else if (-x > p) p = -x;
  return p;
};

/** Size of each frequency bin over one window (plain FFT, Hann window). */
function spectrum(data, from, size) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (data[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= size; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < size; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k);
        const s = Math.sin(a * k);
        const x = re[i + k + len / 2] * c - im[i + k + len / 2] * s;
        const y = re[i + k + len / 2] * s + im[i + k + len / 2] * c;
        re[i + k + len / 2] = re[i + k] - x;
        im[i + k + len / 2] = im[i + k] - y;
        re[i + k] += x;
        im[i + k] += y;
      }
  }
  return Float64Array.from({ length: size / 2 }, (_, i) => Math.hypot(re[i], im[i]) / size);
}

/** Energy in 12 bands from 40 Hz to 16 kHz, over three stretches of the sound: its fingerprint. */
function fingerprint(data, rate = RATE) {
  const print = [];
  for (const [from, to] of [[0, 0.03], [0.03, 0.12], [0.12, 0.6]]) {
    const size = 2048;
    const bands = new Float64Array(12);
    for (let at = from * rate; at < Math.min(to * rate, data.length); at += size / 2) {
      const s = spectrum(data, Math.round(at), size);
      s.forEach((x, i) => {
        const f = (i * rate) / size;
        if (f >= 40 && f < 16000) bands[Math.floor((Math.log(f / 40) / Math.log(400)) * 12)] += x * x;
      });
    }
    print.push(...bands.map((b) => 10 * Math.log10(b + 1e-9)));
  }
  return print;
}

export async function table() {
  const t = performance.now();
  let beat = t;
  let stall = 0;
  const timer = setInterval(() => {
    stall = Math.max(stall, performance.now() - beat);
    beat = performance.now();
  }, 4);
  await makeAll();
  clearInterval(timer);
  const took = performance.now() - t;
  const rows = Object.keys(RECIPES).map((id) => {
    const takes = allTakes(id).map((b) => b.getChannelData(0));
    const d = takes[0];
    let sum = 0;
    let weight = 0;
    let low = 0;
    for (let at = 0; at < d.length; at += 2048)
      spectrum(d, at, 4096).forEach((x, i) => {
        const f = (i * RATE) / 4096;
        weight += x * x;
        sum += x * x * f;
        if (f < 200) low += x * x;
      });
    const top = peakOf(d);
    let end = d.length;
    while (end > 0 && Math.abs(d[end - 1]) < top * 0.01) end--;
    return {
      id, takes: takes.length, group: RECIPES[id].group, want: RECIPES[id].loud,
      loud: round(Math.min(...takes.map((x) => loudness(x)))), peak: round(dB(Math.max(...takes.map(peakOf)))),
      seconds: +(end / RATE).toFixed(2), centre: Math.round(sum / weight), low: Math.round((low / weight) * 100),
      start: round(dB(Math.abs(d[0]))), bad: takes.some((x) => x.some((y) => !Number.isFinite(y))),
      edge: RECIPES[id].loop ? round(dB(Math.abs(d[0] - d[d.length - 1]) / top)) : round(dB(Math.abs(d[d.length - 1]))),
    };
  });
  const bytes = Object.keys(RECIPES).flatMap(allTakes).reduce((n, b) => n + b.length * 4, 0);
  return { rows, took: Math.round(took), stall: Math.round(stall), megabytes: round(bytes / 1e6) };
}

/** How far apart weapons are, next to how far apart two takes of the same weapon are. */
export function apart(ids) {
  const far = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length);
  const prints = ids.map((id) => allTakes(id).map((b) => fingerprint(b.getChannelData(0))));
  const same = prints.map((p, i) => (p[1] ? { id: ids[i], d: round(far(p[0], p[1])) } : null)).filter(Boolean);
  const pairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push({ pair: `${ids[i]} / ${ids[j]}`, d: round(far(prints[i][0], prints[j][0])) });
  return { same, pairs: pairs.sort((a, b) => a.d - b.d) };
}

/** Plays a scene through the whole mixer into memory, one game frame at a time. */
export async function render(seconds, { scene, level = 0, vol = 1, music = 0.6, seed = 3, setup, fps = 60 } = {}) {
  await makeAll();
  reset();
  Object.assign(settings, { vol, music });
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, seconds * rate, rate);
  start(ctx, seed);
  inspect.forceMusic(level === 'auto' ? undefined : level);
  if (level === 'auto') S.match = { n: 1, phase: 'play', left: 400, win: '', wins: {} };
  setup?.();
  const step = scene ? (typeof scene === 'string' ? SCENES[scene]() : scene) : () => {};
  const log = { duck: 1, voices: 0, loops: 0, js: 0, frames: 0, worst: 0, levels: new Set() };
  const tick = (t) => {
    S.now = t;
    const a = performance.now();
    step(t, 1 / fps);
    updateSound(1 / fps);
    const took = performance.now() - a;
    log.js += took;
    log.worst = Math.max(log.worst, took);
    log.frames++;
    log.voices = Math.max(log.voices, inspect.mixer.voices.length);
    log.loops = Math.max(log.loops, inspect.mixer.loopCount);
    log.duck = Math.min(log.duck, inspect.mixer.duck.gain.value);
    log.levels.add(inspect.music.level);
  };
  tick(0);
  const book = (n) => {
    const t = n / fps;
    if (t >= seconds - 0.01) return;
    ctx.suspend(t).then(() => {
      tick(t);
      book(n + 1);
      ctx.resume();
    });
  };
  book(1);
  const began = performance.now();
  const buffer = await ctx.startRendering();
  const took = performance.now() - began;
  const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const mean = Float32Array.from(l, (x, i) => (x + r[i]) / 2);
  return { l, r, mean, rate, log, took, seconds, refused: inspect.mixer.refused, cut: inspect.mixer.cut };
}

/** Average loudness over the whole stretch. */
const average = (d, rate) => {
  let sum = 0;
  let n = 0;
  for (let at = 0; at + rate * 0.4 < d.length; at += rate * 0.4) {
    // The loudest 80 ms in each 0.4 s, averaged by energy
    sum += 10 ** (loudness(d.subarray(at, at + rate * 0.4), rate) / 10);
    n++;
  }
  return 10 * Math.log10(sum / n);
};

const sum = (x) => ({
  peak: round(dB(Math.max(peakOf(x.l), peakOf(x.r)))),
  average: round(average(x.mean, x.rate)),
  loudest: round(loudness(x.mean, x.rate)),
  over: [x.l, x.r].reduce((n, d) => n + d.reduce((m, v) => m + (Math.abs(v) >= 0.999), 0), 0),
  voices: x.log.voices,
  loops: x.log.loops,
  refused: x.refused,
  cut: x.cut,
  'ms/frame': Math.round((x.log.js / x.log.frames) * 1000) / 1000,
  'audio thread %': Math.round((x.took / 10 / x.seconds) * 10) / 10,
  'music held back': `${round(dB(x.log.duck))} dB`,
  levels: [...x.log.levels],
});

export async function mixes() {
  const out = {};
  for (let level = 0; level < 5; level++) out[`music ${level}`] = sum(await render(18, { level, music: 0.6, vol: 0, fps: 20 }));
  out['fight, no music'] = sum(await render(14, { scene: 'Eight fighters at once', music: 0 }));
  out['fight, all'] = sum(await render(20, { scene: 'Eight fighters at once', level: 'auto' }));
  out['fight, both sliders at 2'] = sum(await render(10, { scene: 'Eight fighters at once', level: 4, vol: 2, music: 2 }));
  out['both sliders at 0'] = sum(await render(4, { scene: 'Eight fighters at once', level: 3, vol: 0, music: 0 }));
  for (const name of Object.keys(SCENES).filter((n) => /^(A|You|Someone|Low)/.test(n))) out[name] = sum(await render(name.includes('core') ? 12 : name.includes('weapon') ? 12.5 : 5, { scene: name, music: 0, fps: 20 }));
  return out;
}

/** Runs something a moment in, once the mixer has faded up. */
const once = (fn) => {
  let done;
  return (t) => {
    if (t < 0.2 || done) return;
    done = true;
    fn();
  };
};

/** One sound heard from different places. */
export async function places() {
  const at = async (label, pos, behindWall) => {
    const x = await render(1.2, { music: 0, setup: () => wall(behindWall), scene: once(() => play('shot', { kind: 'Autocannon', at: pos })) });
    let hi = 0;
    let all = 0;
    spectrum(x.mean, 0, 16384).forEach((v, i) => ((all += v * v), (i * 48000) / 16384 > 1500 && (hi += v * v)));
    return { label, loud: round(loudness(x.mean, 48000)), leftMinusRight: round(loudness(x.l, 48000) - loudness(x.r, 48000)), above1500: `${round(dB(Math.sqrt(hi / all)))} dB` };
  };
  return [
    await at('ahead 8 m', v3(0, 1, -8)), await at('left 8 m', v3(-8, 1, 0)), await at('right 8 m', v3(8, 1, 0)), await at('behind 8 m', v3(0, 1, 8)),
    await at('ahead 30 m', v3(0, 1, -30)), await at('ahead 70 m', v3(0, 1, -70)), await at('ahead 8 m, wall between', v3(0, 1, -8), true),
  ];
}

/** Loudest and typical level of each band, over 80 ms at a time. */
function bandLevels(d, rate) {
  const frames = [];
  for (let at = 0; at + 4096 <= d.length; at += 4096) {
    const bands = new Float64Array(16);
    spectrum(d, at, 4096).forEach((x, i) => {
      const f = (i * rate) / 4096;
      if (f >= 40 && f < 16000) bands[Math.floor((Math.log(f / 40) / Math.log(400)) * 16)] += x * x;
    });
    frames.push(bands);
  }
  return frames;
}

/** Whether the sounds that matter can be picked out while seven others fight: dB above the fight's usual level. */
export async function clarity() {
  const fight = await render(12, { scene: 'Eight fighters at once', level: 3 });
  const usual = Array.from({ length: 16 }, (_, b) => {
    const list = bandLevels(fight.mean, 48000).map((f) => f[b]).sort((x, y) => x - y);
    return list[list.length >> 1];
  });
  const out = {};
  const cues = {
    hit: ['hit'], kill: ['kill'], hurt: ['hurt'], 'own carbine': ['shot', { kind: 'Carbine' }],
    'grenade blast at 15 m': ['explode', { kind: 2, at: v3(15, 0, 0) }],
  };
  for (const [name, [what, o]] of Object.entries(cues)) {
    const x = await render(0.8, { music: 0, scene: once(() => play(what, o)) });
    const best = usual.map((u, b) => 10 * Math.log10(Math.max(...bandLevels(x.mean, 48000).map((f) => f[b])) / u));
    out[name] = round(Math.max(...best));
  }
  for (const [name, id, at] of [['footstep at 6 m', 'step:0', v3(6, 0, 0)], ['heavy step at 12 m', 'step:2', v3(12, 0, 0)]]) {
    const x = await render(0.8, { music: 0, scene: once(() => inspect.mixer.play(id, { at })) });
    out[name] = round(Math.max(...usual.map((u, b) => 10 * Math.log10(Math.max(...bandLevels(x.mean, 48000).map((f) => f[b])) / u))));
  }
  return out;
}

/** What the limiter does to a steady tone: how much louder comes out than went in. */
export async function limiter() {
  const out = [];
  for (const level of [0.02, 0.1, 0.25, 0.5, 1, 3]) {
    const ctx = new OfflineAudioContext(1, 48000, 48000);
    const { Mixer } = await import('/src/sound/mixer.ts');
    const m = new Mixer(ctx);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.value = level;
    m.music.gain.value = 1;
    o.connect(g).connect(m.music);
    o.start();
    const d = (await ctx.startRendering()).getChannelData(0).subarray(24000);
    out.push({ in: round(dB(level)), out: round(dB(peakOf(d))) });
  }
  return out;
}

const colour = (x) => {
  const v = Math.max(0, Math.min(1, x));
  return [Math.min(255, v * 420), Math.max(0, v * 380 - 120), Math.min(255, 60 + v * 160 - (v > 0.6 ? (v - 0.6) * 500 : 0))];
};

/** Waveform above, spectrogram (40 Hz to 16 kHz) below. */
function drawSound(g, x, y, w, h, data, rate, label, note) {
  g.fillStyle = '#111827';
  g.fillRect(x, y, w, h);
  const wave = h * 0.32;
  g.fillStyle = '#4cc9f0';
  for (let i = 0; i < w; i++) {
    const from = Math.floor((i / w) * data.length);
    const p = peakOf(data.subarray(from, Math.floor(((i + 1) / w) * data.length)));
    g.fillRect(x + i, y + wave / 2 - (p * wave) / 2, 1, Math.max(1, p * wave));
  }
  const rows = Math.floor(h - wave);
  const img = g.createImageData(w, rows);
  const size = data.length > rate * 5 ? 4096 : 1024;
  for (let i = 0; i < w; i++) {
    const s = spectrum(data, Math.max(0, Math.floor((i / w) * data.length - size / 2)), size);
    for (let j = 0; j < rows; j++) {
      const f = 40 * 400 ** (1 - j / rows);
      const c = colour((dB(s[Math.min(size / 2 - 1, Math.round((f * size) / rate))]) + 90) / 60);
      img.data.set([...c, 255], (j * w + i) * 4);
    }
  }
  g.putImageData(img, x, y + wave);
  g.fillStyle = '#fff';
  g.font = '12px sans-serif';
  g.fillText(label, x + 5, y + 14);
  g.fillStyle = '#9fb3cf';
  g.fillText(note, x + 5, y + 28);
}

export function sheet(group) {
  const ids = Object.keys(RECIPES).filter((id) => group.includes(RECIPES[id].group));
  const cols = 5;
  const [w, h] = [250, 170];
  const c = Object.assign(document.createElement('canvas'), { width: cols * (w + 8), height: Math.ceil(ids.length / cols) * (h + 8) });
  const g = c.getContext('2d');
  ids.forEach((id, i) => {
    const b = allTakes(id)[0];
    drawSound(g, (i % cols) * (w + 8), Math.floor(i / cols) * (h + 8), w, h, b.getChannelData(0), RATE, id, `${b.duration.toFixed(2)} s · ${RECIPES[id].loud} dB`);
  });
  return c.toDataURL();
}

export async function strips(list) {
  const c = Object.assign(document.createElement('canvas'), { width: 1300, height: list.length * 208 });
  const g = c.getContext('2d');
  for (const [i, [label, seconds, options]] of list.entries()) drawSound(g, 0, i * 208, 1300, 200, (await render(seconds, options)).mean, 48000, label, `${seconds} s`);
  return c.toDataURL();
}

/** Every moment the game can name finds a real recipe. */
export const unmatched = () =>
  Object.values(MOMENTS).flat().filter(([, name, kind]) => !RECIPES[choose(name, kind)[0]]).map(([label]) => label);

export { me };
