// How long a mouse movement takes to be finished by the graphics card, at several loads:  node playtest/lag.mjs [url, or - for this code] [folder for pictures]
import { open, ready, serve, wait } from './lib.mjs';

const site = process.argv[2]?.startsWith('http') ? { url: process.argv[2], close() {} } : await serve();
for (const [name, width, height] of [['1080p', 1920, 1080], ['4K', 3840, 2160], ['8K, like a card 16 times slower', 7680, 4320]]) {
  const p = await open({ width, height });
  await p.addInitScript(() => {
    window.lag = [];
    window.shown = 0;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, o) {
      const gl = get.call(this, type, o);
      if (type === 'webgl2' && this.id === 'game') {
        window.gl = gl;
        // The game may leave a frame out while the card is busy
        for (const f of ['drawArrays', 'drawElements']) {
          const draw = gl[f].bind(gl);
          gl[f] = (...a) => ((window.drew = true), draw(...a));
        }
      }
      return gl;
    };
    const real = requestAnimationFrame.bind(window);
    // From the start of a frame, where the newest mouse position is known, until the card has finished drawing it
    const after = new MessageChannel();
    let began = 0;
    const watch = () => {
      real(watch);
      began = performance.now();
      after.port2.postMessage(0);
    };
    after.port1.onmessage = () => {
      if (!window.drew) return;
      window.drew = false;
      const from = began;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const look = () => (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? (gl.deleteSync(sync), lag.push(performance.now() - from)) : setTimeout(look, 1));
      look();
      shown++;
    };
    real(watch);
  });
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.click('#go');
  await wait(9000);
  await p.evaluate(() => ((lag.length = 0), (shown = 0)));
  await wait(4000);
  console.log(name.padEnd(34), await p.evaluate(() => {
    const s = [...lag].sort((a, b) => a - b);
    return { fps: shown / 4, delayMs: Math.round(s[s.length >> 1]), worst10pc: Math.round(s[Math.floor(s.length * 0.9)]), tier: JSON.parse(localStorage.exoframe ?? '{}').tier, pixels: gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight };
  }), p.errors.slice(0, 1));
  if (process.argv[3]) await p.screenshot({ path: `${process.argv[3]}/${width}.png` });
  await p.quit();
}
await site.close();
