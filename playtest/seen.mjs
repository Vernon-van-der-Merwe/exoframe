// Two people: one flies, one watches. Measures how evenly and how far behind the flyer is seen, and that shots at what is
// seen count:  node playtest/seen.mjs [folder for screenshots]
import { createRoom, open, ready, serve, wait } from './lib.mjs';

const shots = process.argv[2];
const site = await serve();
const [a, b] = await Promise.all([open(), open()]);
const check = (ok, what) => (console.log(ok ? 'ok  ' : 'FAIL', what), ok || (process.exitCode = 1));
/** Samples positions for a while. Both pages share a clock, so the two lists can be compared. */
const track = (page, other, ms) =>
  page.evaluate(
    async ([other, ms]) => {
      const list = [];
      for (const end = performance.now() + ms; performance.now() < end; await new Promise(requestAnimationFrame)) {
        const p = other ? [...exo.remotes.values()][0]?.pos : exo.me.pos;
        if (p) list.push({ t: performance.timeOrigin + performance.now(), x: p.x, y: p.y, z: p.z });
      }
      return list;
    },
    [other, ms],
  );
const speeds = (l, by = 6) => l.slice(by).map((p, i) => (Math.hypot(p.x - l[i].x, p.y - l[i].y, p.z - l[i].z) / (p.t - l[i].t)) * 1000);
const spread = (v) => {
  const s = [...v].sort((p, q) => p - q);
  return [s[Math.floor(s.length * 0.05)], s[Math.floor(s.length * 0.95)]].map((n) => n.toFixed(1)).join(' to ');
};
const stand = (page, x, y, z, yaw, pitch = 0) =>
  page.evaluate(([x, y, z, yaw, pitch]) => (exo.me.pos.set(x, y, z), exo.me.vel.set(0, 0, 0), Object.assign(exo.me, { yaw, pitch, hp: 100, energy: 100, protT: 0 })), [x, y, z, yaw, pitch]);
try {
  await a.goto(`${site.url}?dev&kills=50&seconds=200`);
  await createRoom(a);
  await b.goto(a.url());
  await Promise.all([ready(a), ready(b)]);
  await a.selectOption('#bots', '0');
  await a.click('#go');
  await b.click('#go');
  await wait(2500);
  // Along a wall on foot
  await stand(b, 74, 0, 23, 0);
  for (const [name, setUp, keys] of [
    ['a wall run', async () => (await stand(a, 80.8, 0, -18, Math.PI - 0.2), await a.keyboard.down('ShiftLeft'), await a.keyboard.down('KeyW'), await wait(300), await a.keyboard.press('Space')), []],
    ['the Kestrel flying', async () => {
      await stand(a, -42.3, 0, -40, Math.PI, 0.3);
      await a.evaluate(() => (exo.me.charge = 100));
      await a.keyboard.press('Digit1');
      await wait(1500);
      await stand(a, -42.3, 0, -60, Math.PI, 0.3);
      await a.keyboard.down('ShiftLeft');
      await a.keyboard.down('KeyW');
      await a.keyboard.press('Space');
      await wait(700);
      await a.evaluate(() => (exo.me.pitch = 0));
    }, []],
  ]) {
    await setUp();
    const [real, seen] = await Promise.all([track(a, false, 1500), track(b, true, 1500)]);
    await a.keyboard.up('ShiftLeft');
    await a.keyboard.up('KeyW');
    const top = Math.max(...speeds(real));
    // How long ago the flyer was where it is seen now
    const lags = seen.slice(20, -5).map((s) => {
      let best = Infinity;
      let ago = 0;
      for (const r of real) {
        const d = Math.hypot(r.x - s.x, r.y - s.y, r.z - s.z);
        if (d < best) (best = d), (ago = s.t - r.t);
      }
      return { ago, best };
    }).sort((p, q) => p.ago - q.ago);
    const mid = lags[Math.floor(lags.length / 2)];
    check(mid.ago < 350 && mid.best < 1, `${name}: ${top.toFixed(1)} m/s. It moves at ${spread(speeds(real))} m/s, and is seen at ${spread(speeds(seen))} m/s, ${Math.round(mid.ago)} ms late and ${mid.best.toFixed(2)} m off its path`);
    if (shots) await b.screenshot({ path: `${shots}/seen-${name.split(' ')[1]}.png` });
  }
  // Shots at a flyer crossing in front, aimed at where it is seen
  await stand(b, -35, 0, 20, Math.PI / 2);
  const each = await b.evaluate(async () => (await import('/src/suits.ts')).SUITS.marine.weapon.vsSuit);
  await a.evaluate(() => (exo.me.armor = 150));
  await b.evaluate(() => {
    const aim = () => {
      const r = [...exo.remotes.values()][0];
      if (!r) return;
      const eye = { x: exo.me.pos.x, y: exo.me.pos.y + 1.6, z: exo.me.pos.z };
      const [x, y, z] = [r.pos.x - eye.x, r.pos.y + 1.5 - eye.y, r.pos.z - eye.z];
      Object.assign(exo.me, { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) });
      requestAnimationFrame(aim);
    };
    aim();
  });
  await stand(a, -42.3, 6, -20, Math.PI, 0);
  await a.keyboard.down('ShiftLeft');
  await a.keyboard.down('KeyW');
  await a.keyboard.press('Space');
  await b.mouse.down();
  await wait(1300);
  await b.mouse.up();
  await wait(300);
  const hits = (150 - (await a.evaluate(() => exo.me.armor))) / each;
  const fired = 32 - (await b.evaluate(() => exo.me.ammo.Carbine));
  check(fired > 4 && hits >= fired * 0.7, `${hits} of ${fired} shots at the flyer as seen count`);
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of [a, b]) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await a.quit();
await b.quit();
await site.close();
