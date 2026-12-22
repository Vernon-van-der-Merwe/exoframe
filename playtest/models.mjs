// Pictures of every character:  node playtest/models.mjs <folder> [pose,pose] [json options]
import { mkdirSync } from 'node:fs';
import { open, serve } from './lib.mjs';

const [folder = 'shots', poses, options = '{}'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const site = await serve();
const p = await open({ width: 1600, height: 640 });
await p.goto(`${site.url}playtest/models.html`);
await p.waitForFunction(() => window.show, null, { timeout: 15000 }).catch(() => (process.exitCode = 1));
if (!p.errors.length) {
  for (const pose of poses ? poses.split(',') : await p.evaluate(() => POSES)) {
    console.log(JSON.stringify(await p.evaluate(([a, b]) => show(a, b), [pose, JSON.parse(options)])));
    await p.screenshot({ path: `${folder}/${pose}.png` });
  }
}
if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)]);
await p.quit();
await site.close();
