// Whether anything crawls, flickers or slides while the camera and fighters move:  node playtest/moving.mjs folder [tower|kiln]
// Moves the camera by a hair at a time and measures how much of the picture jumps by more than that explains. The last picture of each kind shows in red where it flickers
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, wait } from './lib.mjs';

const [folder = 'shots', map = 'tower'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const AT = { tower: [40, 1.62, 44, 0.18], kiln: [-16, 1.62, 28, -0.35] }[map];
const site = await serve();
const p = await open({ width: 1280, height: 720 });
try {
  const time = await clock(p);
  await p.addInitScript(() => (localStorage.exoframe = '{"graphics":"high"}'));
  await p.goto(`${site.url}?dev&offline`);
  await ready(p);
  await p.selectOption('#map', map);
  await wait(900);
  await time.hold();
  await p.evaluate(async () => (window.G = await import('/playtest/gallery.js')));
  for (const [name, turn, walk, run] of [['turning', 0.0006, 0, 0], ['walking', 0, 0.003, 0], ['fighters running', 0, 0, 1], ['still', 0, 0, 0]]) {
    const r = await p.evaluate(async ([[x, y, z, yaw], turn, walk, run, tower]) => {
      G.clear?.();
      if (tower && run) G.add('kestrel', [36, 0, 30], 1.2, { vel: [4, 0, 0] }), G.add('marine', [37.5, 0, 36], 1.2, { vel: [3, 0, 0] });
      const c = new OffscreenCanvas(1280, 720), g = c.getContext('2d', { willReadFrequently: true });
      const pics = [], shots = [];
      for (let i = 0; i < 12; i++) {
        if (run) G.step(1 / 60);
        const url = await G.snap({ at: [x - Math.sin(yaw) * walk * i, y, z - Math.cos(yaw) * walk * i], yaw: yaw + turn * i, pitch: 0, fov: 82 });
        const im = new Image();
        im.src = url;
        await im.decode();
        g.drawImage(im, 0, 0, 1280, 720);
        const d = g.getImageData(0, 0, 1280, 720).data, l = new Float32Array(1280 * 720);
        for (let k = 0; k < l.length; k++) l[k] = d[k * 4] * 0.3 + d[k * 4 + 1] * 0.59 + d[k * 4 + 2] * 0.11;
        pics.push(l);
        if (i % 4 === 0) shots.push(url);
      }
      // Something that moves changes once and stays so. What flickers goes back: up, down, up again
      let flips = 0, change = 0;
      const where = g.getImageData(0, 0, 1280, 720);
      for (let i = 2; i < pics.length; i++)
        for (let k = 0; k < pics[0].length; k++) {
          const a = pics[i - 1][k] - pics[i - 2][k], b = pics[i][k] - pics[i - 1][k];
          change += Math.abs(b);
          if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 14) {
            flips++;
            where.data.set([255, 0, 0], k * 4);
          }
        }
      g.putImageData(where, 0, 0);
      const blob = await c.convertToBlob();
      shots.push(await new Promise((r) => Object.assign(new FileReader(), { onload: (e) => r(e.target.result) }).readAsDataURL(blob)));
      const n = (pics.length - 2) * pics[0].length;
      return { flips: (flips / n) * 1e4, change: change / n, shots };
    }, [AT, turn, walk, run, map === 'tower']);
    console.log(`${map} ${name}: ${r.flips.toFixed(1)} of 10,000 points flicker, mean change ${r.change.toFixed(2)}`);
    r.shots.forEach((s, i) => writeFileSync(`${folder}/${name.replace(' ', '-')}-${i}.png`, Buffer.from(s.split(',')[1], 'base64')));
  }
  console.log('errors', p.errors.length, p.errors[0] ?? '');
} catch (e) {
  console.log('FAILED', e.message.slice(0, 400));
  process.exitCode = 1;
}
await p.quit();
await site.close();
process.exit();
