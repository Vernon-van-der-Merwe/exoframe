// Presses every button on the listening page, then checks the game survives without working audio:  node playtest/soundpage.mjs [folder for a picture]
import { open, ready, serve, wait } from './lib.mjs';

const [, , shots] = process.argv;
const site = await serve();
const problems = [];
const check = (ok, text) => ok || problems.push(text);

// The listening page: press everything once
const q = await open();
try {
  await q.goto(`${site.url}playtest/sounds.html`);
  await q.click('h1');
  await wait(1500);
  const buttons = await q.locator('#buttons button').all();
  for (const b of buttons) (await b.click(), await wait(25));
  await q.click('#map', { position: { x: 250, y: 100 } });
  await q.check('#wall');
  await wait(400);
  if (shots) await q.screenshot({ path: `${shots}/listening-page.png`, fullPage: true });
  const meter = await q.textContent('#meter');
  console.log(`listening page: ${buttons.length} buttons, ${meter}`);
  check(/Peak −?-?\d/.test(meter), 'the listening page is silent');
} catch (e) {
  problems.push(`listening page: ${e.message}`);
}
problems.push(...new Set(q.errors));
await q.quit();

// The game with no audio at all, with audio that refuses to start, and with damaged saved settings
const broken = {
  missing: () => {
    delete window.AudioContext;
    delete window.OfflineAudioContext;
  },
  refused: () => {
    window.AudioContext = class {
      constructor() {
        throw new Error('no audio device');
      }
    };
    localStorage.setItem('exoframe', '{"vol":"loud","music":null}');
  },
};
for (const [name, script] of Object.entries(broken)) {
  const page = await open();
  page.on('console', (m) => m.type() === 'error' && !/404|Failed to load/.test(m.text()) && problems.push(`audio ${name}: ${m.text()}`));
  try {
    await page.addInitScript(script);
    await page.goto(`${site.url}?dev&offline`);
    await ready(page);
    await page.evaluate(async () => {
      const { play, unlockAudio } = await import('/src/sound.ts');
      play('shot', { kind: 'Carbine' });
      unlockAudio();
      play('explode', { kind: 0, at: exo.me.pos.clone() });
    });
    await wait(500);
    const before = await page.evaluate(() => exo.S.now);
    await wait(300);
    check((await page.evaluate(() => exo.S.now)) > before, `the game stops with audio ${name}`);
    console.log(`audio ${name}: the game runs on`);
  } catch (e) {
    problems.push(`audio ${name}: ${e.message}`);
  }
  problems.push(...new Set(page.errors));
  await page.quit();
}

console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
process.exitCode = problems.length ? 1 : 0;
await site.close();
