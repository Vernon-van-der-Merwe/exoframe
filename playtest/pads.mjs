// Walks onto launch pads, rides them, and flies the Kestrel up high:  node playtest/pads.mjs [map] [folder for screenshots]
import { open, ready, serve, wait } from './lib.mjs';

const [map = 'tower', shots] = process.argv.slice(2);
const site = await serve();
const p = await open();
const check = (ok, what) => (console.log(ok ? 'ok  ' : 'FAIL', what), ok || (process.exitCode = 1));
const shot = async (name) => shots && (await p.screenshot({ path: `${shots}/${map}-${name}.png` }));
try {
  await p.goto(`${site.url}?dev&offline&kills=500`);
  await ready(p);
  await p.selectOption('#map', map);
  await p.selectOption('#bots', '1');
  await wait(600);
  await p.click('#go');
  await wait(1500);
  const pads = await p.evaluate(async () => (await import('/src/world.ts')).current.pads);
  for (const [i, pad] of pads.entries()) {
    if (i % 2) continue;
    // Start beside the pad, on the side away from where it leads, and walk
    const from = await p.evaluate(async (pad) => {
      const { boxes } = await import('/src/world.ts');
      const a = Math.atan2(pad.at[0] - pad.to[0], pad.at[2] - pad.to[2]);
      for (let k = 0; k < 16; k++) {
        const way = a + ((k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI) / 8;
        const [x, y, z] = [pad.at[0] + Math.sin(way) * 2.4, pad.at[1], pad.at[2] + Math.cos(way) * 2.4];
        if (boxes.some((b) => x + 0.5 > b.min.x && x - 0.5 < b.max.x && z + 0.5 > b.min.z && z - 0.5 < b.max.z && y + 1.9 > b.min.y && y + 0.01 < b.max.y)) continue;
        if (y && !boxes.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && Math.abs(b.max.y - y) < 0.01)) continue;
        exo.me.pos.set(x, y, z);
        exo.me.vel.set(0, 0, 0);
        Object.assign(exo.me, { yaw: way, pitch: 0, hp: 100, protT: 99 });
        return true;
      }
    }, pad);
    if (!check(from, `pad ${pad.at} can be walked onto`)) continue;
    await p.keyboard.down('KeyW');
    const flight = p.evaluate(
      () =>
        new Promise((done) => {
          let top = 0;
          let up = false;
          const t = performance.now();
          const look = () => {
            const { pos, vel, grounded } = exo.me;
            top = Math.max(top, pos.y);
            if (vel.y > 8) up = true;
            if ((up && grounded) || performance.now() - t > 5000) done({ up, top, at: pos.toArray() });
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
    // Walk until it throws, however slow this computer is
    await p.waitForFunction(() => exo.me.vel.y > 8, null, { timeout: 1500 }).catch(() => {});
    await p.keyboard.up('KeyW');
    await wait(500);
    if (i < 4) await shot(`pad-${i / 2}`);
    const r = await flight;
    const off = Math.hypot(...r.at.map((v, k) => v - pad.to[k]));
    check(r.up && off < 2.5, `pad ${pad.at} -> ${pad.to}: ${off.toFixed(1)} m off, top ${r.top.toFixed(1)} m`);
  }

  await p.evaluate(async () => {
    Object.assign(exo.me, { charge: 100, hp: 100, dead: false });
    const { current } = await import('/src/world.ts');
    const { mechFits } = await import('/src/nav.ts');
    // Somewhere in the open near there, since some arenas have a cellar in that place
    const spot = new exo.me.pos.constructor(current.half * 0.4, 0, current.half * 0.42);
    const open = current.places.filter((q) => q[1] === 0).map((q) => spot.clone().set(...q)).filter(mechFits).sort((a, b) => a.distanceTo(spot) - b.distanceTo(spot));
    exo.me.pos.copy(open[0]);
    Object.assign(exo.me, { yaw: 0.8, pitch: -0.05, energy: 100, protT: 99 });
  });
  await p.keyboard.press('Digit1');
  await wait(1500);
  await p.keyboard.press('Space');
  await wait(80);
  await p.keyboard.down('Space');
  await wait(2600);
  await p.keyboard.down('KeyW');
  await p.keyboard.down('ShiftLeft');
  await wait(700);
  await shot('kestrel');
  const { y, energy } = await p.evaluate(() => ({ y: exo.me.pos.y, energy: exo.me.energy }));
  check(y > 15, `the Kestrel climbs to ${y.toFixed(0)} m with ${energy.toFixed(0)} energy left`);
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
