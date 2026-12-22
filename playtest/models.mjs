// Pictures of every character in every motion:  node playtest/models.mjs <folder> [motion,motion] [json options]
//   options: only, at, angle, pitch, distance, boxes, net. `node playtest/models.mjs measure` prints foot sliding and cost
import { mkdirSync } from 'node:fs';
import { open, serve } from './lib.mjs';

const [folder = 'shots', motions, options = '{}'] = process.argv.slice(2);
const measure = folder === 'measure';
if (!measure) mkdirSync(folder, { recursive: true });
const site = await serve();
const p = await open({ width: 1920, height: 1080 });
p.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && p.errors.push(m.text().slice(0, 600)));
await p.goto(`${site.url}playtest/models.html`);
await p.waitForFunction(() => window.strip, null, { timeout: 15000 }).catch(() => (process.exitCode = 1));
if (!p.errors.length && measure) {
  const out = [];
  for (const suit of ['marine', 'kestrel', 'bastion', 'wraith', 'gyre'])
    for (const motion of ['walk', 'run', 'strafe', 'back', 'startstop', 'turn'])
      for (const o of [{ fps: 60 }, { fps: 30 }, { fps: 144 }, { fps: 60, net: true }]) out.push({ ...(await p.evaluate(([s, m, o]) => slide(s, m, o), [suit, motion, o])), fps: o.fps, net: !!o.net });
  console.table(out);
  console.log('posing eight fighters, ms a frame:', await p.evaluate(() => cost()));
} else if (!p.errors.length) {
  for (const motion of motions ? motions.split(',') : await p.evaluate(() => MOTIONS)) {
    const o = JSON.parse(options);
    const rows = await p.evaluate(([a, b]) => strip(a, b), [motion, o]);
    console.log(JSON.stringify(rows));
    await p.screenshot({ path: `${folder}/${motion}${o.only ? '-' + o.only : ''}.png`, clip: { x: 0, y: 0, width: rows.width, height: rows.height } });
  }
}
if (p.errors.length) {
  console.log('PAGE ERRORS', [...new Set(p.errors)]);
  process.exitCode = 1;
}
await p.quit();
await site.close();
