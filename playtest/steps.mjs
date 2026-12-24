// The same scene on several graphics steps, and on a phone:  node playtest/steps.mjs folder [tower|kiln|highbloom]
import { mkdirSync } from 'node:fs';
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const [folder = 'shots', map = 'tower'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
/** Where to stand, which way to look, and who stands where. */
const SCENE = {
  tower: { at: [40, 1.62, 44], yaw: 0.18, cast: [['kestrel', 34, 24], ['bastion', 41, 28], ['wraith', 33, 31], ['gyre', 30, 18], ['marine', 37.5, 36]] },
  kiln: { at: [-16, 1.62, 28], yaw: -0.35, cast: [] },
  highbloom: { at: [30, 1.62, 66], yaw: 0.5, cast: [] },
};
const site = await serve();
const shots = [];
for (const [name, tier, o] of [['high', 0, {}], ['low', 2, {}], ['lowest on a computer', 4, {}], ['phone', 2, { touch: true, width: 844, height: 390 }], ['lowest on a phone', 5, { touch: true, width: 844, height: 390 }]]) {
  const p = await open({ width: 1280, height: 720, ...o });
  try {
    const time = await clock(p);
    // Automatic graphics start one step above where they were
    await p.addInitScript((tier) => (localStorage.exoframe = JSON.stringify({ graphics: 'auto', tier: tier + 1 })), tier);
    await p.goto(`${site.url}?dev&offline`);
    await ready(p);
    await p.selectOption('#map', map);
    await wait(900);
    await time.hold();
    const drawn = await p.evaluate(async ([{ at, yaw, cast }, tier]) => {
      const G = await import('/playtest/gallery.js');
      const W = await import('/src/world.ts');
      const { TIERS } = await import('/src/pace.ts');
      const { renderer } = await import('/src/scene.ts');
      // Without places of their own they stand in front of the camera, wherever the ground is free
      const spots = cast.length ? cast : ['kestrel', 'bastion', 'wraith', 'gyre', 'marine'].map((suit, i) => {
        for (let far = 14 + i * 2; far > 4; far--) {
          const a = yaw + 0.5 - i * 0.25;
          const p = G.v(at[0] - Math.sin(a) * far, 1, at[2] - Math.cos(a) * far);
          if (W.rayWorld(G.v(at[0], 1, at[2]), p.clone().sub(G.v(at[0], 1, at[2])).normalize()) > far + 1.5) return [suit, p.x, p.z];
        }
      }).filter(Boolean);
      for (const [suit, x, z] of spots) G.add(suit, [x, 0, z], Math.atan2(x - at[0], z - at[2]) + 0.4);
      G.fx.explosion(G.v(spots[0][1] + 2, 1, spots[0][2] - 6), 5.5, 0);
      G.step(0.12);
      window.shot = await G.snap({ at, yaw, pitch: 0.05, fov: 72 });
      return { asked: TIERS[tier], ratio: +renderer.getPixelRatio().toFixed(2), shadows: renderer.shadowMap.enabled };
    }, [SCENE[map], tier]);
    console.log(name, JSON.stringify(drawn), 'errors', p.errors.length, p.errors[0] ?? '');
    shots.push([name, Buffer.from((await p.evaluate(() => window.shot)).split(',')[1], 'base64')]);
  } catch (e) {
    console.log('FAILED', name, e.message.slice(0, 300));
    process.exitCode = 1;
  }
  if (shots.length === 5) await sheet(p, shots, `${folder}/steps-${map}.png`, 2, 960);
  await p.quit();
}
await site.close();
process.exit();
