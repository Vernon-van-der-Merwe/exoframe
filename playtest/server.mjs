// Starts the real room server on this computer and talks to it without a browser:  node playtest/server.mjs [address]
// With the address of the live server it checks that one, as a page on localhost would.
import { wait } from './lib.mjs';
import { startServer } from './real-server.mjs';

const live = process.argv[2];
let server = live ? { url: live, close() {} } : await startServer(8791);
const check = (ok, what) => (console.log(ok ? 'ok    ' : 'FAILED', what), ok || (process.exitCode = 1));
const word = () => Math.random().toString(36).slice(2, 12).padEnd(10, 'x');
const code = Array.from({ length: 4 }, () => 'BCDFGHJKLM'[Math.floor(Math.random() * 10)]).join('');
/** Someone who knocks, and everything they are told. */
const come = async (room, { id = word(), key = word(), origin = 'http://localhost:5173', fresh = '' } = {}) => {
  const p = { id, key, mail: [], ws: new WebSocket(`${server.url.replace(/^http/, 'ws')}/room/${room}?id=${id}&key=${key}${fresh}`, { headers: { Origin: origin } }) };
  p.ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    p.mail.push({ ...m, at: performance.now() });
    if (Object.keys(m).join() === 'host') p.ws.send('{}');
  };
  p.ws.onclose = (e) => (p.closed = `${e.code} ${e.reason}`);
  p.ws.onerror = () => {};
  for (let i = 0; i < 100 && !p.closed && !p.mail.length; i++) await wait(50);
  return p;
};
try {
  check((await fetch(server.url)).status === 404, 'it answers');
  check((await come(code, { origin: 'https://example.com' })).closed?.startsWith('1006'), 'another website is turned away');
  const [a, b] = [await come(code, { fresh: '&new' }), await come(code)];
  check(a.mail[0].host === a.id && b.mail[0].people.length === 2, 'two people meet in a room, and the first one hosts');
  check((await come(code, { fresh: '&new' })).closed === '4000 taken', 'a code in use is not given out again');
  const took = [];
  for (let i = 0; i < 30; i++) {
    const t = performance.now();
    a.ws.send(JSON.stringify({ say: [[[b.id], ['say', i, 'x', 1]]] }));
    while (!b.mail.at(-1).say || b.mail.at(-1).say[0][1] !== i) await wait(1);
    took.push(b.mail.at(-1).at - t);
  }
  took.sort((p, q) => p - q);
  check(true, `a message through the server takes ${took[15].toFixed(0)} ms, ${took.at(-1).toFixed(0)} ms at worst`);
  a.ws.close(1000);
  await wait(1000);
  check(b.mail.some((m) => m.out === a.id && m.host === b.id), 'the first one leaves, and the other hosts');
  for (let i = 0; i < 400; i++) b.ws.send('{}');
  await wait(1500);
  check(b.closed === '4000 flood', `a flood is stopped: ${b.closed}`);
} catch (e) {
  check(false, e.stack);
}
await server.close();
if (!live) {
  // With an allowance of 500 messages
  server = await startServer(8792, '--var', 'MESSAGES_A_DAY:500');
  const [a, b] = [await come(code), await come(code)];
  for (let i = 0; i < 700 && !a.closed; i++) (a.ws.send('{}'), i > 200 && (await wait(15)));
  await wait(1500);
  check(a.closed === '4000 spent' && b.closed === '4000 spent', `the day's allowance is used up: everyone is told, ${a.closed}`);
  check((await come(code)).closed === '4000 spent' && (await come('BBBB')).closed === '4000 spent', 'and so is whoever comes after that');
  await server.close();
}
process.exit();
