// Measures online play: how late one screen shows what happened on another, and how much is sent.
//   node playtest/online.mjs [players] [seconds] [clear|rough|server]
// clear: nothing in the way. rough: 80 ms there and back between players, uneven by up to 20 ms each way, and 2% lost.
// server: just as bad, 160 ms, and no direct connections, as when a network forbids them and the server is on another continent.
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { service } from './rooms.mjs';

const [players = 2, seconds = 20] = process.argv.slice(2, 4).map(Number);
const way = process.argv[4] ?? 'clear';
if (way !== 'clear') Object.assign(service, { net: { delay: 80, jitter: 20, loss: 0.02 }, direct: way === 'server' ? 'none' : { delay: 40, jitter: 20, loss: 0.02 } });
const site = await serve();
const pages = await Promise.all(Array.from({ length: players }, () => open({ width: 480, height: 270 })));
const [a, b] = pages;
for (const p of pages) await p.addInitScript(() => {
  window.links = [];
  window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(...args) {
      super(...args);
      links.push(this);
    }
  };
});
const spread = (list) => {
  const s = [...list].sort((p, q) => p - q);
  const at = (q) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * q))]);
  return `${at(0.5)} ms typical, ${at(0.95)} ms for the slowest 5%, ${at(1)} ms worst (${s.length} times)`;
};
try {
  await a.goto(`${site.url}?dev&kills=500&seconds=900`);
  await createRoom(a);
  for (const p of pages.slice(1)) await p.goto(a.url()).then(() => ready(p));
  await a.selectOption('#bots', String(Math.min(3, 8 - players)));
  for (const p of pages) await p.click('#go');
  await wait(4000);

  // Each move is a jump far enough to be shown at once, not smoothed
  console.log(`${players} players, ${way}:`, JSON.stringify(await a.evaluate(async () => Object.values((await import('/src/online.ts')).routes()))));
  const here = await a.evaluate(() => exo.me.id);
  await b.evaluate(async (id) => {
    const { fields } = await import('/src/rules.ts');
    window.told = [];
    window.moved = [];
    const push = fields.push;
    fields.push = function (...f) {
      told.push({ at: Date.now(), mark: f[0].p.y });
      return push.apply(this, f);
    };
    let last;
    const step = () => {
      const x = exo.remotes.get(id)?.pos.x;
      if (last !== undefined && Math.abs(x - last) > 20) moved.push(Date.now());
      last = x;
      requestAnimationFrame(step);
    };
    step();
  }, here);
  Object.assign(service, { messages: 0, bytes: 0 });
  const before = await sentDirect();
  const start = Date.now();
  const did = await a.evaluate(async (ms) => {
    const { send } = await import('/src/net.ts');
    const { current } = await import('/src/world.ts');
    const spots = current.places.filter((p) => p[1] === 0).sort((p, q) => p[0] - q[0]);
    const did = { told: [], moved: [] };
    const alive = setInterval(() => Object.assign(exo.me, { hp: 100, dead: false }), 50);
    let i = 0;
    for (const end = Date.now() + ms; Date.now() < end; i++) {
      if (i % 5 === 0) {
        exo.me.pos.set(...(i % 10 ? spots[0] : spots.at(-1)));
        exo.me.vel.set(0, 0, 0);
        did.moved.push(Date.now());
      }
      did.told.push(Date.now());
      send('field', { p: [500, 1000 + i, 500], by: exo.me.id });
      await new Promise((r) => setTimeout(r, 100));
    }
    clearInterval(alive);
    return did;
  }, seconds * 1000);
  const took = (Date.now() - start) / 1000;
  const direct = (await sentDirect()) - before;
  const [messages, bytes] = [service.messages, service.bytes];
  await wait(2500);
  const got = await b.evaluate(() => ({ told, moved }));
  const late = new Map();
  for (const { at, mark } of got.told) if (!late.has(mark)) late.set(mark, at - did.told[mark - 1000]);
  console.log(`moves    ${spread(got.moved.map((t) => t - Math.max(...did.moved.filter((d) => d <= t))))}`);
  console.log(`events   ${spread([...late.values()])}, ${did.told.length - late.size} lost, ${got.told.length - late.size} twice`);
  console.log(`through the server  ${(messages / took).toFixed(1)} messages in a second, ${(bytes / took / players / 1024).toFixed(1)} KB a second per player, both ways`);
  console.log(`straight            ${(direct / took / players / 1024).toFixed(1)} KB a second per player, sent`);
} catch (e) {
  console.log('FAILED', e.stack);
  process.exitCode = 1;
}
async function sentDirect() {
  let sum = 0;
  for (const p of pages) sum += await p.evaluate(async () => {
    let n = 0;
    for (const pc of window.links ?? []) for (const s of (await pc.getStats()).values()) if (s.type === 'transport') n += s.bytesSent;
    return n;
  });
  return sum;
}
for (const p of pages) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await Promise.all(pages.map((p) => p.quit()));
await site.close();
