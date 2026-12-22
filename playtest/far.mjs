// Four people, one of whom nobody can reach directly, as on some mobile networks: what that costs, and how it looks.
//   node playtest/far.mjs [seconds] [people]
// The way to the server is slow, uneven and loses packets, and so are the direct connections of the others.
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { service } from './rooms.mjs';

const [seconds = 25, players = 4] = process.argv.slice(2).map(Number);
Object.assign(service, { net: { delay: 105, jitter: 20, loss: 0.02 }, direct: { delay: 40, jitter: 20, loss: 0.02 } });
const site = await serve();
const pages = await Promise.all(Array.from({ length: players }, () => open({ width: 320, height: 180 })));
const [a, b] = pages;
const far = pages.at(-1);
const check = (ok, what) => (console.log(ok ? 'ok    ' : 'FAILED', what), ok || (process.exitCode = 1));
const until = async (what, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await what()) return true;
  return false;
};
const id = (p) => p.evaluate(() => exo.me.id);
const routes = (p) => p.evaluate(async () => Object.values((await import('/src/online.ts')).routes()).join());

/** Someone runs in a circle at an even speed: how late and how evenly another screen shows it. */
async function watch(from, to) {
  const who = await id(from);
  await to.evaluate((who) => {
    window.shown = [];
    const step = () => {
      const r = exo.remotes.get(who);
      if (r) shown.push([Date.now(), r.pos.x, r.pos.z]);
      window.watching = requestAnimationFrame(step);
    };
    step();
  }, who);
  const start = await from.evaluate((ms) => {
    const start = Date.now();
    const run = () => {
      const t = (Date.now() - start) / 1000;
      Object.assign(exo.me, { hp: 100, dead: false, protT: 1 });
      // 12 metres a second, round a circle of 10 metres, high above the ground
      exo.me.pos.set(10 * Math.cos(1.2 * t), 40, 10 * Math.sin(1.2 * t));
      exo.me.vel.set(0, 0, 0);
      if (t * 1000 < ms) requestAnimationFrame(run);
    };
    run();
    return start;
  }, seconds * 1000);
  return async () => {
    const shown = (await to.evaluate(() => (cancelAnimationFrame(watching), shown))).filter(([t]) => t > start + 4000 && t < start + seconds * 1000);
    let last;
    let turned = 0;
    // The angle says when they were there
    const late = shown.map(([t, x, z]) => {
      const at = Math.atan2(z, x);
      if (last !== undefined) turned += Math.atan2(Math.sin(at - last), Math.cos(at - last));
      else turned = at;
      last = at;
      return [t, (t - start) / 1000 - turned / 1.2];
    });
    // Whole turns that came before the watching began
    const whole = (2 * Math.PI) / 1.2;
    const times = late.map(([, d]) => ((d % whole) + whole) % whole).sort((p, q) => p - q);
    const speeds = [];
    for (let i = 0, j = 0; j < shown.length; j++) {
      if (shown[j][0] - shown[i][0] < 100) continue;
      speeds.push(Math.hypot(shown[j][1] - shown[i][1], shown[j][2] - shown[i][2]) / ((shown[j][0] - shown[i][0]) / 1000));
      i = j;
    }
    speeds.sort((p, q) => p - q);
    const gaps = shown.slice(1).map(([t], i) => t - shown[i][0]).sort((p, q) => p - q);
    const at = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
    return `${Math.round(at(times, 0.5) * 1000)} ms late, ${Math.round(at(times, 0.05) * 1000)} to ${Math.round(at(times, 0.95) * 1000)}; at 12 m/s it shows ${at(speeds, 0.05).toFixed(1)} to ${at(speeds, 0.95).toFixed(1)} (90% of the time), ${speeds[0].toFixed(1)} to ${speeds.at(-1).toFixed(1)} at worst (${Math.round((shown.length * 1000) / (shown.at(-1)[0] - shown[0][0]))} pictures a second, ${gaps.at(-1)} ms the longest)`;
  };
}

try {
  await a.goto(`${site.url}?dev&kills=500&seconds=900`);
  await createRoom(a);
  for (const p of pages.slice(1, -1)) await p.goto(a.url()).then(() => ready(p));
  const near = await Promise.all(pages.slice(0, -1).map(id));
  // Whoever comes now can reach nobody
  service.apart = (p, q) => !near.includes(p) || !near.includes(q);
  await far.goto(a.url());
  await ready(far);
  await a.selectOption('#bots', '3');
  for (const p of pages) await p.click('#go');
  const want = Array(players - 1).fill('server').join();
  check(await until(async () => (await routes(far)) === want && (await Promise.all(pages.slice(0, -1).map(routes))).every((r) => r.split(',').filter((w) => w === 'straight').length === players - 2)), `${players} people, one of them reached only through the server`);
  await wait(3000);
  const ids = await Promise.all(pages.map(id));

  await far.evaluate(async () => {
    const { onCall } = await import('/src/online.ts');
    window.late = [];
    onCall('mark', (at) => late.push(Date.now() - at));
  });
  const read = [await watch(b, far), await watch(far, a)];
  Object.assign(service, { messages: 0, bytes: 0, by: {} });
  const start = Date.now();
  // Everyone else shoots all the time
  for (const p of pages.slice(0, -1)) await p.evaluate(async (ms) => {
    const { send } = await import('/src/net.ts');
    const every = setInterval(() => {
      const { x, y, z } = exo.me.pos;
      send('shot', { o: [x, y, z], e: [[x + 20, y, z]], c: 0xffffff, w: 'Rifle' });
      send('mark', Date.now());
    }, 120);
    setTimeout(() => clearInterval(every), ms);
  }, seconds * 1000);
  await wait(seconds * 1000 - (Date.now() - start));
  const took = (Date.now() - start) / 1000;
  const { messages, bytes, by } = service;
  await wait(1500);
  const rate = messages / took;
  console.log(`      the far one sees another   ${await read[0]()}`);
  console.log(`      another sees the far one   ${await read[1]()}`);
  const late = (await far.evaluate(() => late)).sort((p, q) => p - q);
  console.log(`      messages to the far one    ${late[late.length >> 1]} ms typical, ${late[Math.floor(late.length * 0.95)]} ms for the slowest 5%, ${late.length} came`);
  console.log(`      through the server         ${rate.toFixed(2)} messages in a second, ${(bytes / took / 1024).toFixed(1)} KB, counted by the room itself: ${pages.map((_, i) => by[ids[i]] ?? 0).join(', ')} from each, the far one last`);
  check(rate * 3 * 3600 < 60000, `three hours of this take ${Math.round(rate * 3 * 3600)} messages, of 60000 a day`);
} catch (e) {
  check(false, e.stack);
}
for (const p of pages) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await Promise.all(pages.map((p) => p.quit()));
await site.close();
process.exit();
