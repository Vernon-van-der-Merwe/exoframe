// Sound in a real fight against five bots: how many voices, how loud, and what it costs per frame.  node playtest/soundfight.mjs [map]
import { autoaim, open, ready, serve, wait } from './lib.mjs';

const [, , map = 'tower'] = process.argv;
const site = await serve();
const p = await open();
await p.addInitScript(() => {
  // Times everything the game does each frame
  const real = window.requestAnimationFrame.bind(window);
  window.frames_ = [];
  window.requestAnimationFrame = (fn) => real((t) => {
    const a = performance.now();
    fn(t);
    window.frames_.push([t, performance.now() - a]);
  });
});
try {
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#map', map);
  await p.selectOption('#bots', '5');
  await p.click('#go');
  await wait(2000);
  await autoaim(p);
  await p.keyboard.down('KeyW');
  await p.mouse.down();
  const result = await p.evaluate(async () => {
    const { inspect } = await import('/src/sound.ts');
    const { settings } = await import('/src/state.ts');
    // Which sounds the fight really used, by how often
    const played = {};
    const play = inspect.mixer.play.bind(inspect.mixer);
    inspect.mixer.play = (id, o) => {
      const voice = play(id, o);
      const key = id + (o?.at ? ' (others)' : '');
      if (voice) played[key] = (played[key] ?? 0) + 1;
      return voice;
    };
    const probe = inspect.mixer.ctx.createAnalyser();
    probe.fftSize = 8192;
    inspect.mixer.out.connect(probe);
    const data = new Float32Array(8192);
    const seen = { voices: 0, loops: 0, peak: 0, levels: new Set(), heat: 0 };
    const cost = { on: [], off: [] };
    const gaps = { on: [], off: [] };
    // Swap between sound on and off every two seconds, so both see the same kind of fight
    for (let i = 0; i < 12; i++) {
      const key = i % 2 ? 'off' : 'on';
      Object.assign(settings, key === 'on' ? { vol: 1, music: 0.6 } : { vol: 0, music: 0 });
      await new Promise((r) => setTimeout(r, 150));
      frames_.length = 0;
      const end = performance.now() + 1850;
      while (performance.now() < end) {
        await new Promise((r) => setTimeout(r, 60));
        exo.me.hp = Math.max(exo.me.hp, 60);
        seen.voices = Math.max(seen.voices, inspect.mixer.voices.length);
        seen.loops = Math.max(seen.loops, inspect.mixer.loopCount);
        seen.heat = Math.max(seen.heat, inspect.heat);
        seen.levels.add(inspect.music.level);
        probe.getFloatTimeDomainData(data);
        for (const x of data) seen.peak = Math.max(seen.peak, Math.abs(x));
      }
      cost[key].push(...frames_.map((f) => f[1]));
      gaps[key].push(...frames_.slice(1).map((f, j) => f[0] - frames_[j][0]).filter((g) => g > 0));
    }
    const at = (list, q) => +list.sort((a, b) => a - b)[Math.floor(list.length * q)].toFixed(2);
    const { ctx, refused, cut } = inspect.mixer;
    return {
      audio: ctx.state, fighters: exo.remotes.size + 1, voices: seen.voices, loops: seen.loops, refused, cut,
      peakDb: +(20 * Math.log10(seen.peak)).toFixed(1), heat: +seen.heat.toFixed(2), musicLevels: [...seen.levels],
      played,
      msPerFrame: { on: [at(cost.on, 0.5), at(cost.on, 0.95)], off: [at(cost.off, 0.5), at(cost.off, 0.95)] },
      frameGap: { on: [at(gaps.on, 0.5), at(gaps.on, 0.95)], off: [at(gaps.off, 0.5), at(gaps.off, 0.95)] },
    };
  });
  console.log(result);
  if (result.audio !== 'running') throw new Error('audio never started');
  if (result.voices > 26 || result.peakDb > -0.1) throw new Error('too many voices, or clipping');
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
