// Measures every sound and the whole mix without playing them:  node playtest/sound.mjs [folder for pictures]
// To listen instead, run:  npx vite --open /playtest/sounds.html
import { writeFileSync } from 'node:fs';
import { open, serve } from './lib.mjs';

const [, , shots] = process.argv;
const site = await serve();
const p = await open();
const problems = [];
const check = (ok, text) => ok || problems.push(text);
const lab = (fn, ...args) => p.evaluate(async ([f, a]) => (await import('/playtest/soundlab.js'))[f](...a), [fn, args]);
const picture = (name, url) => shots && writeFileSync(`${shots}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
try {
  await p.goto(`${site.url}playtest/sounds.html?measure`);
  const { rows, took, stall, megabytes } = await lab('table');
  console.log(`${rows.length} sounds made in ${took} ms, page held up for at most ${stall} ms, ${megabytes} MB`);
  console.table(Object.fromEntries(rows.map(({ id, takes, loud, peak, seconds, centre, low }) => [id, { takes, loud, peak, seconds, centre, low }])));
  for (const r of rows) {
    check(!r.bad, `${r.id} has broken samples`);
    check(r.peak <= 0, `${r.id} clips`);
    check(Math.abs(r.loud - r.want) < 1.5, `${r.id} is ${r.loud} dB, wanted ${r.want}`);
    check(r.group === 'loop' ? r.edge < -12 : r.edge < -50, `${r.id} ends with a click`);
  }
  check(!(await lab('unmatched')).length, `no sound for: ${await lab('unmatched')}`);

  const { same, pairs } = await lab('apart', rows.map((r) => r.id).filter((id) => /^(shot|launch):/.test(id)));
  console.log('difference between takes of one weapon', JSON.stringify(same));
  console.log('closest pairs of weapons', JSON.stringify(pairs.slice(0, 6)));
  const guns = pairs.filter((x) => !x.pair.includes('default'));
  check(guns[0].d > Math.max(...same.map((s) => s.d)), `${guns[0].pair} sound too alike`);

  console.log('limiter, dB in and out', JSON.stringify(await lab('limiter')));
  console.table(await lab('places'));
  console.log('how far each cue stands out of a full fight, in its best band', JSON.stringify(await lab('clarity')));
  const mixes = await lab('mixes');
  console.table(mixes);
  for (const [name, m] of Object.entries(mixes)) {
    check(m.over === 0 && m.peak < -0.1, `${name} clips`);
    check(m.voices <= 26, `${name} uses ${m.voices} voices`);
  }
  check(mixes['both sliders at 0'].peak < -80, 'sliders at 0 are not silent');

  if (shots) {
    picture('weapons', await lab('sheet', ['shot', 'boom']));
    picture('others', await lab('sheet', ['step', 'body', 'alert', 'ui']));
    picture('loops-and-instruments', await lab('sheet', ['loop', 'music']));
    picture('music', await lab('strips', [0, 1, 2, 3, 4].map((level) => [`music level ${level}`, 18, { level, music: 1, vol: 0 }])));
    picture('fight', await lab('strips', [
      ['eight fighters, no music', 12, { scene: 'Eight fighters at once', music: 0 }],
      ['eight fighters and music', 12, { scene: 'Eight fighters at once', level: 'auto' }],
      ['each weapon in turn', 12.5, { scene: 'You fire each weapon in turn', music: 0 }],
    ]));
  }
} catch (e) {
  problems.push(e.message);
}
problems.push(...new Set(p.errors));
await p.quit();

console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
process.exitCode = problems.length ? 1 : 0;
await site.close();
