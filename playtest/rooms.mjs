/**
 * A room server inside the test, so tests need no other program: the same room as the real one (server/room.ts), behind
 * the page's WebSocket. It can also make the way to the server and between the players slow, uneven and lossy.
 */
import { createSocket } from 'node:dgram';
import { REFUSED, Room } from '../server/room.ts';

/**
 * What the server does. Tests change `mode`: 'up', 'down' (turns everyone away), 'silent' (never answers) or 'spent' (the
 * day's allowance is used up). `messages` counts what the server heard, and `by` the same for each player. `net` is the way to the server and `direct` the one between two players, each one way:
 * milliseconds, how much more at worst, and the share that gets lost. Without `direct` nothing is in between, and with
 * 'none' players cannot reach each other. `apart` says so for two players by their ids.
 */
export const service = { mode: 'up', opened: 0, messages: 0, bytes: 0, by: {}, net: { delay: 20, jitter: 0, loss: 0 }, direct: undefined, apart: () => false };

const rooms = new Map();
/** open connections by the player's id */
const open = new Map();
setInterval(() => {
  for (const [code, room] of rooms) if ((room.tick(), !room.people.size)) rooms.delete(code);
}, 1000).unref();

const cut = (c) => (c.lost(false), c.ws.close({ code: 1011 }));

/** Forgets every room and cuts everyone off, as when the server starts anew. */
export function dropAll() {
  rooms.clear();
  for (const c of [...open.values()]) cut(c);
}

/** Whether the server has a connection to this person. */
export const connected = (id) => open.has(id);

/** Cuts one person off from the server, by their id in the game. */
export function drop(id) {
  const c = open.get(id);
  if (c) cut(c);
}

const late = ({ delay, jitter }) => delay + Math.random() * jitter;

/** One direction of a connection to the server. Like the real thing it keeps the order, so one lost packet holds up all behind it. */
function line(deliver) {
  const mail = [];
  let free = 0;
  return (text) => {
    const { net } = service;
    const now = performance.now();
    free = Math.max(free, now + late(net) + (Math.random() < net.loss ? 200 + 2 * net.delay : 0));
    mail.push(text);
    setTimeout(() => deliver(mail.shift()), free - now);
  };
}

/** Answers every room connection this page makes. With `page.build` it passes for another version of the game. */
export async function standIn(page) {
  // Playwright does not say that a socket is gone when its page is closed or loads again
  const mine = new Set();
  const leave = () => {
    for (const c of mine) c.lost(true);
    mine.clear();
  };
  page.on('close', leave);
  // A crash says no goodbye. At worst the server is left with a connection from which nothing comes any more
  page.on('crash', () => mine.clear());
  page.on('request', (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && leave());
  page.on('domcontentloaded', () => page.url() === 'about:blank' && leave());
  await page.routeWebSocket(/:8787\/room\//, (ws) => {
    const c = connect(ws, page.build);
    if (c) mine.add(c);
  });
}

function connect(ws, build) {
  const url = new URL(ws.url());
  const code = url.pathname.split('/')[2];
  const id = url.searchParams.get('id');
  service.opened++;
  if (service.mode === 'silent') return;
  if (service.mode === 'down') return void ws.close({ code: 1011 });
  if (service.mode === 'spent') return void ws.close({ code: REFUSED, reason: 'spent' });
  if (!rooms.has(code)) rooms.set(code, new Room());
  const out = line((text) => {
    service.bytes += text.length;
    ws.send(text);
  });
  const visit = rooms.get(code).enter({ send: out, close: (code, reason) => ws.close({ code, reason }) }, id, url.searchParams.get('key'), url.searchParams.has('new'), undefined, build ?? url.searchParams.get('build') ?? '');
  if (!visit) return;
  const c = { ws, lost: (left) => (open.get(id) === c && open.delete(id), visit.lost(left)) };
  open.set(id, c);
  const up = line(async (text) => visit.hear(text));
  ws.onMessage((text) => {
    service.messages++;
    service.by[id] = (service.by[id] ?? 0) + 1;
    service.bytes += text.length;
    up(text.includes('candidate') ? JSON.stringify(detour(id, JSON.parse(text))) : text);
  });
  // Without a code the page may just have gone. `leave` finds that out some milliseconds later, and then it was a goodbye
  ws.onClose((code) => {
    if (!code) return void setTimeout(() => c.lost(false), 100);
    c.lost(code === 1000 || code === 1001);
    // Else the page never hears that its goodbye arrived
    ws.close({ code });
  });
  return c;
}

// ---- the way between two players

const CANDIDATE = /(candidate:\S+ \d+ (?:udp|tcp) \d+ )(\S+) (\d+)( typ host)/gi;

/** Changes the addresses browsers tell each other, so that what they send passes through here. */
function detour(from, message) {
  for (const part of message.say) part[1] = JSON.parse(change(JSON.stringify(part[1]), service.apart(from, part[0][0]) ? 'none' : service.direct));
  return message;
}

function change(text, direct) {
  if (!direct) return text;
  return text.replace(CANDIDATE, (_, start, ip, port, end) => {
    // Port 9 answers nobody
    const via = direct !== 'none' && / udp /i.test(start) && /^[\d.]+$/.test(ip) ? stand(ip, Number(port)) : 9;
    return `${start}${ip} ${via}${end}`;
  });
}

/** For every browser address one of ours, which takes what is meant for it. It arrives from the address that stands for the sender. */
const stands = new Map();
let nextPort = 42000 + Math.floor(Math.random() * 15000);
function stand(ip, port) {
  const key = `${ip}:${port}`;
  if (stands.has(key)) return stands.get(key).port;
  const socket = createSocket('udp4');
  const s = { port: nextPort++, socket };
  stands.set(key, s);
  socket.on('error', () => {});
  socket.bind(s.port);
  socket.unref();
  socket.on('message', (data, from) => {
    const { direct } = service;
    stand(from.address, from.port);
    const sender = stands.get(`${from.address}:${from.port}`);
    if (direct === 'none' || Math.random() < direct.loss) return;
    setTimeout(() => sender.socket.send(data, port, ip), late(direct));
  });
  return s.port;
}
