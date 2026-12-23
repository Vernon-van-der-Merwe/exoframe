/**
 * Pictures of the spy and the guard in the game's own look: node playtest/heist-figures.mjs folder [what,what ...] [json options]
 * what: any motion below, or: sides (both from four sides), far (both at 5 and 15 m), dark (a spy as a guard sees them),
 * gun (the guard's own view), spies, guards, all. cost prints triangles and the time posing takes.
 * options: angle in degrees (0 face, 90 right-hand side, 180 back), light 0 to 1, distance, up, at (seconds), torch
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, serve, wait } from './lib.mjs';

const [folder = 'shots', only = 'sides', options = '{}'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const site = await serve();
const p = await open();
const time = await clock(p);
p.on('console', (m) => /error|warn/i.test(m.type()) && !/404|willReadFrequently/.test(m.text()) && p.errors.push(m.text().slice(0, 400)));
const save = (name, data) => writeFileSync(`${folder}/${name}.png`, Buffer.from(data.split(',')[1], 'base64'));

try {
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
  await p.click('[data-do=heist]');
  await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
  await p.click('#go');
  await wait(1500);
  await time.hold();
  await wait(100);
  await p.evaluate(async () => (window.H = (await import('/playtest/heist-figures.js')).default));
  const o = JSON.parse(options);
  const { M, guards } = await p.evaluate(() => ({ M: H.names, guards: H.guards }));
  const list = only.split(',').flatMap((n) => (n === 'spies' ? M.filter((x) => !guards.includes(x)) : n === 'guards' ? guards : n === 'all' ? ['sides', 'far', 'dark', 'gun', 'cost', ...M] : [n]));
  for (const n of list) {
    if (n === 'cost') console.log(await p.evaluate(() => H.cost()));
    else if (n === 'dark') {
      const [png, rows] = await p.evaluate((o) => H.dark(o), o);
      save('dark', png);
      console.table(rows);
    } else if (M.includes(n)) save(n, await p.evaluate(([n, o]) => H.strip(n, o), [n, o]));
    else save(n, await p.evaluate(([n, o]) => H[n](o), [n, o]));
  }
} catch (e) {
  console.log('FAILED', e.message.slice(0, 600));
  process.exitCode = 1;
}
if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)].join('\n')), (process.exitCode = 1);
await p.quit();
await site.close();
process.exit();
