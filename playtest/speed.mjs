// How long one picture takes at 1080p and 4K, and how long loading takes, also with a phone's slow processor:
//   node playtest/speed.mjs [tower,kiln]
// Compare with another version by running the same file there. Run it with nothing else going on
import { open, ready, serve, wait } from './lib.mjs';

const maps = (process.argv[2] ?? 'tower,kiln').split(',');
const site = await serve();
const median = (l) => l.sort((a, b) => a - b)[l.length >> 1];
const AT = { tower: [40, 1.62, 44, 0.18], kiln: [-16, 1.62, 28, -0.35] };
try {
  for (const [name, width, height] of [['1080p', 1920, 1080], ['4K', 3840, 2160]]) {
    const p = await open({ width, height });
    await p.addInitScript(() => (localStorage.exoframe = '{"graphics":"high"}'));
    await p.goto(`${site.url}?dev&offline`);
    await ready(p);
    for (const map of maps) {
      await p.selectOption('#map', map);
      await wait(1500);
      const ms = await p.evaluate(async ([[x, y, z, yaw], tower]) => {
        const G = await import('/playtest/gallery.js');
        const { render, renderer } = await import('/src/scene.ts');
        // Nothing else draws while this measures
        window.requestAnimationFrame = () => 0;
        await new Promise((r) => setTimeout(r, 100));
        G.clear();
        if (tower) for (const [i, s] of ['kestrel', 'bastion', 'wraith', 'gyre', 'marine'].entries()) G.add(s, [31 + i * 2.6, 0, 26 + (i % 2) * 5], 0.3);
        const gl = renderer.getContext(), one = new Uint8Array(4), times = [];
        for (let i = 0; i < 160; i++) {
          const yawed = yaw + (i % 80) * 0.03;
          G.step(1 / 60);
          await G.aim({ at: [x, y, z], yaw: yawed, pitch: 0, fov: 82 });
          const was = renderer.info.render.frame, t = performance.now();
          for (let k = 0; k < 50 && renderer.info.render.frame === was; k++) render(), k && (await new Promise((r) => setTimeout(r, 1)));
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
          if (i > 30) times.push(performance.now() - t);
        }
        times.sort((a, b) => a - b);
        return [times[times.length >> 1], times[Math.floor(times.length * 0.95)], renderer.info.render.calls];
      }, [AT[map], map === 'tower']);
      console.log(`${name} ${map}: ${ms[0].toFixed(2)} ms a picture, slowest 5% over ${ms[1].toFixed(2)} ms`);
      await p.reload();
      await ready(p);
    }
    await p.quit();
  }
  for (const [name, o, slow] of [['computer', { width: 1280, height: 720 }, 1], ['phone, 4 times slower', { touch: true, width: 844, height: 390 }, 4]]) {
    const all = [];
    for (let i = 0; i < 4; i++) {
      const p = await open(o);
      const c = await p.context().newCDPSession(p);
      await c.send('Emulation.setCPUThrottlingRate', { rate: slow });
      const t = Date.now();
      await p.goto(`${site.url}?dev&offline`);
      await ready(p);
      // The first start also warms up the server
      if (i) all.push(Date.now() - t);
      await p.quit();
    }
    console.log(`loading on a ${name}: ${median(all)} ms (${all.join(', ')})`);
  }
} catch (e) {
  console.log('FAILED', e.message.slice(0, 400));
  process.exitCode = 1;
}
await site.close();
process.exit();
