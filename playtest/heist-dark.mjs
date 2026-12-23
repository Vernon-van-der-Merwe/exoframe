/**
 * How well a guard can make out a spy, measured on the finished picture, on every graphics step and a phone:
 * node playtest/heist-dark.mjs folder. It takes the same picture with and without the spy and compares them, so a spy who is
 * really hidden gives no difference, however bright somebody's screen is turned up.
 */
import { mkdirSync } from 'node:fs';
import { clock, open, serve, sheet, wait } from './lib.mjs';

const folder = process.argv[2] ?? 'shots';
mkdirSync(folder, { recursive: true });
/** The spy crouches here; the guard stands some metres away and looks at them. */
const CASES = [
  ['dark', { at: [-15, 0, -14], from: [-8.5, 0, -14.5], torch: false }],
  ['dark, by the torch', { at: [-15, 0, -14], from: [-8.5, 0, -14.5], torch: true }],
  ['under a lamp', { at: [-9, 0, -12], from: [-4, 0, -10], torch: false, tall: true }],
];
const STEPS = [['high', 0, {}], ['step 1', 1, {}], ['step 2', 2, {}], ['step 3', 3, {}], ['step 4', 4, {}], ['phone', 5, { touch: true, width: 844, height: 390 }]];
const site = await serve();
const shots = [];
let bad = 0;
const order = (name) => STEPS.findIndex(([s]) => name.startsWith(`${s}:`));
async function measure([step, tier, o]) {
  const p = await open({ width: 1280, height: 720, ...o });
  const time = await clock(p);
  await p.addInitScript((tier) => (localStorage.exoframe = JSON.stringify({ graphics: 'auto', tier })), tier);
  await p.goto(`${site.url}?dev`);
  await p.waitForSelector('[data-do=heist]', { state: 'visible', timeout: 30000 });
  await p.evaluate(() => document.querySelector('[data-do=heist]').click());
  await p.waitForFunction(() => window.heist && document.querySelector('#heistsetup')?.offsetParent, null, { timeout: 30000 });
  await p.evaluate(() => document.querySelector('#go').click());
  await wait(1200);
  await time.hold();
  let begun = false;
  for (const [name, c] of CASES) {
    const pictures = [];
    let shown = 0;
    // First with the spy, then twice without, in the same moment: what changes by itself does not count
    for (const there of [true, false, false]) {
      const light = await p.evaluate(async ([c, there]) => {
        const { game, take } = heist;
        const rules = await import('/src/heist/rules.ts');
        Object.assign(game.round, { phase: 'play', left: 150 });
        game.move = () => {};
        game.step = () => {};
        take(2);
        const [s, x, g, y] = game.fighters;
        for (const f of [s, x, g, y]) f.pos.set(60, 0, 60), f.vel.set(0, 0, 0), (f.stunt = 'none');
        g.pos.set(...c.from);
        g.torch = c.torch;
        g.yaw = g.look = Math.atan2(c.from[0] - c.at[0], c.from[2] - c.at[2]);
        g.pitch = -0.2;
        if (there) s.pos.set(...c.at);
        Object.assign(s, { low: !c.tall, how: 'foot', yaw: 2, look: 2 });
        s.shown = there ? rules.exposure(s, game.light, [g], []) : 0;
        exo.me.yaw = g.yaw;
        exo.me.pitch = g.pitch;
        return s.shown;
      }, [c, there]);
      if (there) shown = light;
      // Until "Go" is gone from the middle, too
      if (there) await time.run(begun ? 700 : 3500), (begun = true);
      // A slow card may be a picture behind: wait until nothing changes any more
      let now = '';
      for (let i = 0, last = '-'; i < 8 && now !== last; i++) {
        last = now;
        await time.run(1);
        await wait(80);
        now = (await p.screenshot()).toString('base64');
      }
      pictures.push(now);
    }
    const [still, seen] = await p.evaluate(async (list) => {
      const read = async (b) => {
        const i = new Image();
        i.src = `data:image/png;base64,${b}`;
        await i.decode();
        const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d');
        c.drawImage(i, 0, 0);
        // The middle, where the spy is, without the lines on screen, the sight and the gun
        return c.getImageData(i.width * 0.3, i.height * 0.3, i.width * 0.3, i.height * 0.45).data;
      };
      const [a, b, c] = await Promise.all(list.map(read));
      const off = (p, q) => {
        let n = 0;
        let most = 0;
        for (let i = 0; i < p.length; i += 4) {
          const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
          most = Math.max(most, d);
          if (d > 6) n++;
        }
        return { share: +((n / (p.length / 4)) * 100).toFixed(2), most };
      };
      return [off(b, c), off(a, b)];
    }, pictures);
    const hidden = name === 'dark';
    const ok = hidden ? seen.share <= still.share + 0.05 : seen.share > 1;
    if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'BAD ', step.padEnd(7), name.padEnd(20), `light on them ${shown.toFixed(2)}, picture changed by ${seen.share}% (up to ${seen.most} of 255), by itself ${still.share}% (${still.most})`);
    shots.push([`${step}: ${name}`, Buffer.from(pictures[0], 'base64')]);
  }
  if (p.errors.length) bad++, console.log('BAD  errors', p.errors[0]);
  return p;
}
// Two at a time
for (let i = 0; i < STEPS.length; i += 2) {
  const pages = await Promise.all(STEPS.slice(i, i + 2).map(measure));
  shots.sort((p, q) => order(p[0]) - order(q[0]));
  if (i + 2 >= STEPS.length) await sheet(pages[0], shots, `${folder}/dark.png`, 3, 640);
  for (const p of pages) await p.quit();
}
console.log(bad ? `${bad} bad` : 'all well');
await site.close();
process.exit(bad ? 1 : 0);
