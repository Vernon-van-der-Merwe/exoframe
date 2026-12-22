/** Makes every recipe into finished audio once, on the browser's audio thread, so playing one later costs almost nothing. */
import { curve, Kit, loudness, random, RATE } from './synth.ts';
import { RECIPES, type Recipe } from './recipes.ts';

/** Nothing is ever turned up past this peak to reach its loudness. */
const PEAK = 0.98;

const takes = new Map<string, AudioBuffer[]>();
const last = new Map<string, number>();
let started: Promise<void> | undefined;

/** Weapons and movement first, since those are needed first. */
const ORDER = ['shot', 'step', 'body', 'alert', 'ui', 'boom', 'music', 'loop'];

export function makeAll() {
  started ??= (async () => {
    const ids = Object.keys(RECIPES).sort((a, b) => ORDER.indexOf(RECIPES[a].group) - ORDER.indexOf(RECIPES[b].group));
    for (const id of ids) {
      const list: AudioBuffer[] = [];
      for (let i = 0; i < (RECIPES[id].takes ?? 1); i++) list.push(await make(RECIPES[id], i * 1009 + id.length * 31 + id.charCodeAt(id.length - 1)));
      takes.set(id, list);
    }
  })();
  return started;
}

async function make(r: Recipe, seed: number) {
  // Loops run longer than needed: the start settles the filters and is dropped, the end is blended over the join
  const settle = r.loop ? 0.25 : 0;
  const join = r.loop ? 0.25 : 0;
  const ctx = new OfflineAudioContext(1, Math.round((r.length + settle + join) * RATE), RATE);
  const mix = ctx.createGain();
  if (r.drive) {
    const dirt = ctx.createWaveShaper();
    dirt.curve = curve(r.drive);
    mix.gain.value = 0.6;
    mix.connect(dirt).connect(ctx.destination);
  } else mix.connect(ctx.destination);
  r.make(new Kit(ctx, mix, random(seed)));
  const raw = (await ctx.startRendering()).getChannelData(0);

  const n = Math.round(r.length * RATE);
  const out = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: RATE });
  const data = out.getChannelData(0);
  const skip = Math.round(settle * RATE);
  data.set(raw.subarray(skip, skip + n));
  const fade = Math.round(join * RATE);
  for (let i = 0; i < fade; i++) {
    const x = i / fade;
    const [up, down] = r.loop === 'noise' ? [Math.sqrt(x), Math.sqrt(1 - x)] : [x, 1 - x];
    data[i] = data[i] * up + raw[skip + n + i] * down;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(data[i]));
  const gain = Math.min(10 ** ((r.loud - loudness(data)) / 20), PEAK / (peak || 1));
  for (let i = 0; i < n; i++) data[i] *= gain;
  if (!r.loop) for (let i = 1; i <= 64; i++) data[n - i] *= (i - 1) / 64;
  return out;
}

/** A take of this sound, never the same one twice in a row. Undefined until it has been made. */
export function take(id: string): AudioBuffer | undefined {
  const list = takes.get(id);
  if (!list) return undefined;
  const before = last.get(id) ?? -1;
  let i = Math.floor(Math.random() * list.length);
  if (i === before) i = (i + 1) % list.length;
  last.set(id, i);
  return list[i];
}

export const allTakes = (id: string) => takes.get(id) ?? [];
