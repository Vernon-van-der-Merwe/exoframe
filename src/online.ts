/**
 * Rooms of our own. The room server (server/room.ts) says who is in the room and who hosts. Everything else goes
 * straight from player to player. Between two people who have no direct connection, a third one who reaches both passes
 * it on, and only if there is none it goes through the server.
 *
 * An item is `[kind, count, name, value]`, where count grows with everything a player sends:
 * 'say' a message, 'mine' a value of the sender's own, 'room' a value for the whole room, from the host,
 * 'link' what two browsers need to find each other, 'pass' something to pass on to others, 'by' something passed on.
 *
 * The server counts every message and has only so many a day. So what goes through it is collected for a moment and sent
 * together, each item with its time, and the page that gets it plays it back at the pace it happened: late, but smooth.
 */
import { ROOMS } from './address.ts';
import { BUILD } from './install.ts';
import { findNotes, leaveNote } from './notes.ts';

type Kind = 'say' | 'mine' | 'room' | 'link' | 'pass' | 'by';
type Item = [kind: Kind, count: number, name: string, value: unknown, at?: number];
type Values = Map<string, { from: string; count: number; value: unknown }>;

/** The server's close code for "do not come back by yourself", see server/room.ts. */
const REFUSED = 4000;
/** Without a sign of life for this long, a direct connection or the server counts as gone. In ms. */
const LINK_SILENCE = 2500;
const SERVER_SILENCE = 15000;
/** How long the server may take to let this page in. */
const ANSWER = 8000;
/** With no server and nobody reachable for this long, the room is given up. */
const GIVE_UP = 30000;
/** How long a message is worth sending again another way. */
const FRESH = 4000;
/**
 * At most one message to the server in this time. Three hours with a friend whom nobody reaches directly have to fit into
 * the day's allowance (server/allowance.ts): that is one message from them and one to them each time.
 */
const BUNDLE = 480;
/** The same for finding each other and for letting someone in, which are soon over. */
const HURRY = 100;
/** Of positions, one in this time is enough. */
const STEP = 90;
/** How much later than usual a bundle may come without anyone noticing. */
const SPARE = 80;

const word = (n: number, letters = 'abcdefghijklmnopqrstuvwxyz0123456789') => Array.from(crypto.getRandomValues(new Uint32Array(n)), (r) => letters[r % letters.length]).join('');
/** This page, to the others, and the proof to the server that it is this page. Whoever comes back to a room gets their old ones again, see `comeBack`. */
export let myId = word(12);
let key = word(24);

let room = '';
let host = '';
/** Starts with the time, so that someone who comes back counts on above where they stopped. */
let count = Date.now();
const people = new Map<string, Person>();
/** Everyone's id in the order they came, this page's too. The first one hosts when the server cannot say. */
let order: string[] = [];
const mine: Values = new Map();
const shared: Values = new Map();
let recent: { at: number; item: Item }[] = [];
const heard = new Map<string, (data: never, from: Person) => void>();
let joined: (p: Person) => void = () => {};
let gone: (why: string) => void = () => {};
/** Set while getting in for the first time. */
let entering: { ok: () => void; no: (why: string) => void } | undefined;

/** Keeps a value unless a newer one from the same player is there: two ways to get here can overtake each other. */
function keep(into: Values, from: string, [, count, name, value]: Item) {
  const old = into.get(name);
  if (!old || old.from !== from || old.count < count) into.set(name, { from, count, value });
}

/** Someone else in the room. */
export class Person {
  id: string;
  values: Values = new Map();
  /** room values from someone the server has not named as the host yet, and when they came */
  claims: { at: number; item: Item }[] = [];
  onQuit: () => void = () => {};
  link?: Link;
  linked = false;
  linkedAt = performance.now();
  tries = 0;
  nextTry = 0;
  /** counts of the messages that came lately, since each can come twice */
  seen = new Set<number>();
  /** the shortest time anything took from them through the server, going by their clock and this one, and when that was worked out */
  lag = Infinity;
  laggedAt = 0;
  /** when anything last came from them, whichever way */
  tookAt = performance.now();
  /** when the server lost them, though they may still be there and come back */
  missing = 0;

  constructor(id: string) {
    this.id = id;
  }

  getState = (name: string) => this.values.get(name)?.value;

  take(item: Item) {
    const [kind, count, name, value] = item;
    this.tookAt = performance.now();
    if (kind === 'mine') keep(this.values, this.id, item);
    else if (kind === 'room') {
      if (host === this.id) keep(shared, this.id, item);
      else this.claims = [...this.claims.filter((c) => c.item[2] !== name || c.item[1] > count), { at: this.tookAt, item }];
      if (host === this.id) entering?.ok();
    } else if (kind === 'say' || kind === 'pass') {
      if (this.seen.has(count)) return;
      this.seen.add(count);
      if (this.seen.size > 1000) this.seen.delete(this.seen.values().next().value!);
      if (kind === 'say') heard.get(name)?.(value as never, this);
      else passOn(this, value as Pass);
    } else if (kind === 'link') signal(this, name, value as Signal);
    else if (kind === 'by' && ['say', 'mine', 'room'].includes((value as Item)[0])) people.get(name)?.take(value as Item);
  }
}

/** Takes what someone sent through the server. What has a time waits until as long after it as everything else of theirs. */
function unpack(p: Person, items: Item[]) {
  const now = performance.now();
  // It may have become slower for good, so the shortest time does not count forever
  p.lag += (now - p.laggedAt) / 100;
  p.laggedAt = now;
  for (const [, , , , at] of items) if (at !== undefined) p.lag = Math.min(p.lag, now - at);
  for (const item of items) {
    const wait = item[4] === undefined ? 0 : item[4] + p.lag + BUNDLE + SPARE - now;
    if (wait > 0) setTimeout(() => p.take(item), wait);
    else p.take(item);
  }
}

// ---- direct connections

interface Signal {
  sdp?: RTCSessionDescriptionInit;
  ice?: RTCIceCandidateInit;
}

/** Fast values are sent once and may get lost. The rest is sent again until it arrives, and once more on the fast way, so a lost packet costs no time. */
class Link {
  pc = new RTCPeerConnection({ iceServers: ice });
  fast = this.pc.createDataChannel('fast', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
  sure = this.pc.createDataChannel('sure', { negotiated: true, id: 1, ordered: false });
  heard = 0;
  /** they say they hear this page too, and whom else they reach */
  both = false;
  reach: string[] = [];
  name: string;
  /** steps of setting up, one after the other */
  work = Promise.resolve();

  constructor(p: Person, name: string) {
    this.name = name;
    this.pc.onicecandidate = (e) => e.candidate && this.tell(p, { ice: e.candidate.toJSON() });
    this.fast.onmessage = this.sure.onmessage = (e) => {
      this.heard = performance.now();
      if (e.data[0] === '[') return p.take(JSON.parse(e.data));
      this.both = e.data[0] === '1';
      const [reach, hosting] = e.data.slice(1).split(' ');
      this.reach = reach.split(',');
      // The server may have made someone else the host while this page cannot hear it
      if (hosting && lostAt && !entering && hosting !== host && (hosting === myId || people.has(hosting))) setHost(hosting);
    };
  }

  get up() {
    return this.both && this.sure.readyState === 'open' && performance.now() - this.heard < LINK_SILENCE;
  }

  /** A sign of life: whether this page hears them, whom else it reaches, and who hosts if the server says so. */
  beat(reach: string) {
    if (this.fast.readyState === 'open') this.fast.send(`${performance.now() - this.heard < LINK_SILENCE ? 1 : 0}${reach} ${online() ? host : ''}`);
  }

  send(text: string, fast: boolean) {
    // Falling behind: newer positions are coming anyway
    if (!fast || this.fast.bufferedAmount < 50000) this.fast.send(text);
    if (!fast) this.sure.send(text);
  }

  tell(p: Person, s: Signal) {
    viaServer([p.id], ['link', ++count, this.name, s], false, true);
  }

  /** The next step of setting up. One that fails only means that this link never comes up, and another is tried later. */
  then(step: () => Promise<unknown>) {
    this.work = this.work.then(step).then(() => {}, () => {});
  }
}

let ice: RTCIceServer[] | undefined;
const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

function link(p: Person, name: string) {
  p.link?.pc.close();
  return (p.link = new Link(p, name));
}

/** Of any two people, the one whose id comes first sets up the connection, again and again with longer waits until it works. */
function callUp(p: Person) {
  p.nextTry = performance.now() + Math.min(300000, 10000 * 2 ** p.tries++);
  if (myId > p.id || typeof RTCPeerConnection === 'undefined') return;
  const l = link(p, word(6));
  l.then(async () => {
    await l.pc.setLocalDescription();
    l.tell(p, { sdp: l.pc.localDescription!.toJSON() });
  });
}

function signal(p: Person, name: string, s: Signal) {
  if (typeof RTCPeerConnection === 'undefined') return;
  if (s.sdp?.type === 'offer') link(p, name);
  const l = p.link;
  if (l?.name !== name) return;
  l.then(async () => {
    if (s.ice) return l.pc.addIceCandidate(s.ice);
    if (!s.sdp) return;
    await l.pc.setRemoteDescription(s.sdp);
    if (s.sdp.type !== 'offer') return;
    await l.pc.setLocalDescription();
    l.tell(p, { sdp: l.pc.localDescription!.toJSON() });
  });
}

/** How this page reaches each of the others right now. */
export const routes = () => Object.fromEntries([...people].map(([id, p]) => [id, p.link?.up ? 'straight' : people.get(helper(id))?.link?.reach.includes(id) ? 'friend' : 'server']));

// ---- passing on

type Pass = [to: string[], fast: boolean, item: Item];

/**
 * Who takes things to someone this page has no connection to: a friend who has one, or else the first one in the room
 * who can be reached. That is the same one for everybody, so the server gets one message with everything in it and not
 * one from each player. It can be this page itself.
 */
function helper(id: string) {
  const up = (o: string) => o !== id && !!people.get(o)?.link?.up;
  return order.find((o) => up(o) && people.get(o)!.link!.reach.includes(id)) ?? order.find((o) => o === myId || up(o)) ?? myId;
}

function around(ids: string[], item: Item, fast: boolean) {
  const by = new Map<string, string[]>();
  for (const id of ids) by.set(helper(id), [...(by.get(helper(id)) ?? []), id]);
  for (const [who, to] of by) {
    try {
      if (who === myId) throw 0;
      people.get(who)!.link!.send(JSON.stringify(['pass', ++count, '', [to, fast, item]]), fast);
    } catch {
      viaServer(to, item, fast);
    }
  }
}

function passOn(from: Person, [to, fast, item]: Pass) {
  const packed: Item = ['by', ++count, from.id, item];
  const text = JSON.stringify(packed);
  const rest = to.filter((id) => {
    try {
      const l = people.get(id)?.link;
      if (!l?.up) return true;
      l.send(text, fast);
    } catch {
      return true;
    }
  });
  if (rest.length) viaServer(rest, packed, fast);
}

// ---- the server

let ws: WebSocket | undefined;
let heardServer = 0;
/** since when there is no server, or 0 */
let lostAt = 0;
/** why the server does not want this page, while friends can still be reached without it */
let refusal = '';
let attempts = 0;
let retryAt = 0;
let outbox: { at: number; to: string[]; item: Item; fast: boolean; lasts: boolean }[] = [];
let flushedAt = 0;
let flushing = 0;
let flushAt = 0;

const online = () => !!ws && ws.readyState === WebSocket.OPEN && !lostAt;

const label = ([kind, , name, value]: Item) => (kind === 'by' ? `by ${name} ${(value as Item)[2]}` : `${kind} ${name}`);

function viaServer(to: string[], item: Item, fast = false, hurry = false) {
  const now = performance.now();
  const [kind] = item[0] === 'by' ? (item[3] as Item) : item;
  const lasts = !fast && (kind === 'mine' || kind === 'room');
  // Only a few steps of a fast value are worth sending, the latest always
  const [last, before] = fast ? outbox.filter((o) => o.fast && label(o.item) === label(item)).reverse() : [];
  if (before && last.at - before.at < STEP) outbox.splice(outbox.indexOf(last), 1);
  // Lasting values count at once. Moves and events belong together, so they keep their time
  outbox.push({ at: now, to, item: fast || kind === 'say' ? ([...item.slice(0, 4), Math.round(now)] as unknown as Item) : item, fast, lasts });
  sendBy(Math.max(now, flushedAt + (hurry ? HURRY : BUNDLE)));
}

function sendBy(at: number) {
  if (flushing && flushAt <= at) return;
  clearTimeout(flushing);
  flushAt = at;
  flushing = window.setTimeout(flush, at - performance.now());
}

function flush() {
  flushing = 0;
  const now = performance.now();
  // Lasting values are sent only once, so the newest of each waits as long as it has to: a page that stood still while it
  // built an arena would lose its player's name
  const newer = (o: (typeof outbox)[0], i: number) => outbox.some((n, k) => k > i && n.lasts && label(n.item) === label(o.item) && o.to.every((id) => n.to.includes(id)));
  outbox = outbox.filter((o, i) => now - o.at < FRESH || (o.lasts && !newer(o, i)));
  if (!outbox.length || !online()) return;
  if (ws!.bufferedAmount > 20000) {
    sendBy(now + BUNDLE);
    return;
  }
  flushedAt = now;
  // The server takes no message over 32 KB
  let size = 0;
  const part = outbox.splice(0, Math.max(1, outbox.findIndex((o) => (size += JSON.stringify(o.item).length + o.to.length * 15) > 25000) >>> 0));
  ws!.send(JSON.stringify({ say: part.map((o) => [o.to, o.item]) }));
  if (outbox.length) sendBy(now + HURRY);
}

function address(id: string, key: string, fresh: boolean) {
  const base = import.meta.env.DEV ? `http://${location.hostname}:8787` : ROOMS;
  return `${base.replace(/^http/, 'ws')}/room/${room}?id=${id}&key=${key}&build=${BUILD}${fresh ? '&new' : ''}`;
}

function dial(fresh: boolean) {
  heardServer = performance.now();
  lostAt ||= heardServer;
  const s = (ws = new WebSocket(address(myId, key, fresh)));
  s.onmessage = (e) => ws === s && hear(JSON.parse(e.data));
  s.onclose = (e) => ws === s && cut(e.code === REFUSED ? e.reason : '');
}

/** The server is gone, or has turned this page away for a reason. The game goes on as long as someone can be reached. */
function cut(why: string) {
  hangUp();
  if (entering) return entering.no(why || 'timeout');
  const now = performance.now();
  lostAt ||= now;
  const alone = ![...people.values()].some((p) => p.link?.up);
  refusal = why;
  if (why === 'flood' || why === 'denied' || why === 'idle' || (why && alone)) return leave(why);
  // The first time at once: a page out of sight has slow timers
  if (!attempts++) return dial(false);
  retryAt = now + (why ? 300000 : Math.min(10000, 500 * 2 ** attempts));
}

function hangUp() {
  const old = ws;
  ws = undefined;
  old?.close();
}

function leave(why: string) {
  clearInterval(timer);
  hangUp();
  for (const p of people.values()) p.link?.pc.close();
  gone(why);
}

interface FromServer {
  hi?: string;
  host?: string;
  people?: string[];
  ice?: RTCIceServer[];
  in?: string;
  out?: string;
  /** they said goodbye, so they are not coming back */
  left?: boolean;
  from?: string;
  say?: Item[];
  awake?: boolean;
}

function hear(m: FromServer) {
  heardServer = performance.now();
  if (m.from) {
    const p = people.get(m.from);
    if (p) unpack(p, m.say!);
  } else if (m.hi) {
    ice = m.ice ?? STUN;
    lostAt = attempts = retryAt = 0;
    refusal = '';
    order = m.people!;
    // After the server lost everyone, the others need a moment to come back too
    for (const p of people.values()) p.missing = order.includes(p.id) ? 0 : heardServer;
    for (const id of order) if (id !== myId) meet(id);
    setHost(m.host!);
    // Nothing was lost between those with a direct connection. The others may have missed something
    if (!entering) for (const p of people.values()) if (!p.link?.up) tellAll(p);
    if (host === myId || !people.size) entering?.ok();
  } else if (m.in) {
    if (!order.includes(m.in)) order.push(m.in);
    const p = meet(m.in);
    p.missing = 0;
    tellAll(p);
  } else if (m.out) {
    const p = people.get(m.out);
    // Only their way to the server broke
    if (p?.link?.up && !m.left) {
      p.missing = heardServer;
      order = order.filter((id) => id !== m.out);
    } else part(m.out);
    setHost(m.host!);
  } else {
    if (m.host && m.host !== host) setHost(m.host);
    if (!m.awake && heardServer - flushedAt < 1500) return;
    flushedAt = heardServer;
    ws!.send('{}');
  }
}

function setHost(id: string) {
  host = id;
  const p = people.get(id);
  // Older ones are from a host who slept through being replaced
  for (const c of p?.claims.splice(0) ?? []) if (performance.now() - c.at < 3000) p!.take(c.item);
}

function meet(id: string) {
  let p = people.get(id);
  if (!p) {
    people.set(id, (p = new Person(id)));
    if (!entering) joined(p);
  }
  if (!p.link?.up) {
    p.tries = 0;
    callUp(p);
  }
  return p;
}

function part(id: string) {
  const p = people.get(id);
  order = order.filter((o) => o !== id);
  if (!p) return;
  people.delete(id);
  p.link?.pc.close();
  p.onQuit();
}

/** Everything someone who just came in, or came back, has to know from this page. */
function tellAll(p: Person) {
  for (const [name, v] of mine) viaServer([p.id], ['mine', v.count, name, v.value], false, true);
  // With a new count: a new host goes on with what the last one counted
  if (host === myId) for (const [name, v] of shared) viaServer([p.id], ['room', ++count, name, v.value], false, true);
}

let timer = 0;
let tickedAt = 0;
/** Twice a second: is everyone still there, and is there still a way to each of them? */
function tick() {
  const now = performance.now();
  // This page was stopped for a while, and someone else may host by now
  if (tickedAt && now - tickedAt > 2000 && isHost() && online()) ws!.send(JSON.stringify({ doubt: myId }));
  tickedAt = now;
  if (retryAt && now > retryAt) {
    retryAt = 0;
    dial(false);
  } else if (ws && now - heardServer > (lostAt ? ANSWER : SERVER_SILENCE)) cut('');
  const reach = [...people.values()].filter((p) => p.link?.up).map((p) => p.id).join();
  for (const p of [...people.values()]) {
    p.link?.beat(reach);
    const up = !!p.link?.up;
    if (up) p.linkedAt = now;
    if (up && !p.linked) p.tries = 0;
    if (p.linked && !up) {
      // What was sent since the link went quiet may not have arrived
      for (const r of recent) if (now - r.at < FRESH) around([p.id], r.item, false);
      // They may be gone. The server finds out sooner when told to look
      if (online()) ws!.send(JSON.stringify({ miss: p.id }));
      p.nextTry = now + 3000;
    }
    p.linked = up;
    if (!up && now > p.nextTry && online()) callUp(p);
    // Without the server, someone who can no longer be reached has left as far as anyone can tell
    if ((p.missing && !up && now - p.missing > 6000) || (lostAt && p.link && !up && now - Math.max(lostAt, p.linkedAt) > 6000)) {
      part(p.id);
      if (!online() && host === p.id) setHost(order.find((id) => id === myId || people.has(id)) ?? myId);
    }
  }
  if (lostAt && (refusal ? !people.size : now - lostAt > GIVE_UP && ![...people.values()].some((p) => p.link?.up))) leave(refusal || 'timeout');
}

// ---- coming back

/** Who this browser last was in a room. Their score and the rounds they won are kept under that id. */
const SELF = 'exoframe-self';

/** Whom this page has claimed to be, and what gives that up. */
let claimed = '';
let letGo = () => {};
/** Makes this the only page that is `id`. False when another tab still is. However a page ends, also in a crash, the browser frees its lock. */
async function claim(id: string) {
  // The page before this one can take a moment to go
  for (let i = 0; i < 8 && claimed !== id && navigator.locks; i++) {
    if (i) await new Promise((r) => setTimeout(r, 100));
    await new Promise<void>((asked) => {
      const answer = (lock: Lock | null) => {
        asked();
        if (!lock) return;
        claimed = id;
        return new Promise<void>((done) => (letGo = () => ((claimed = ''), done())));
      };
      navigator.locks.request(`exoframe ${id}`, { ifAvailable: true }, answer).catch(() => asked());
    });
  }
  return claimed === id;
}

/**
 * After a crash the server and the others wait up to 14 seconds for this page's old self. This says goodbye for it, which
 * only works with its key. If it is not there any more, nobody hears of this. Gives back the server's reason if it refused.
 */
const farewell = (id: string, key: string) =>
  new Promise<string>((done) => {
    const s = new WebSocket(address(id, key, true));
    const late = setTimeout(() => (s.close(), done('')), 3000);
    s.onmessage = () => s.close(1000);
    s.onclose = (e) => (clearTimeout(late), done(e.code === REFUSED ? e.reason : ''));
  });

/** Someone who was in this room before goes on as who they were. */
async function comeBack() {
  for (const { room: where, id, key: proof } of findNotes<{ room: string; id: string; key: string }>(SELF)) {
    if (where !== room || typeof id !== 'string' || typeof proof !== 'string') continue;
    if (!(await claim(id))) continue;
    const why = await farewell(id, proof);
    // Taken only means that others are in the room. Denied: the id is someone else's now
    if (!why || why === 'taken') return void ([myId, key] = [id, proof]);
    letGo();
    if (why !== 'denied') throw new Error(why);
  }
}

// ---- what the game uses

/** For a hidden page, whose own timers may come once a minute: does what is due. */
export function pulse() {
  const now = performance.now();
  if (flushing && now >= flushAt) {
    clearTimeout(flushing);
    flush();
  }
  if (timer && now - tickedAt >= 500) tick();
}

/**
 * Opens a room, or joins the one with this code, and gives back its code. Fails with the server's reason (see Refusal in
 * server/room.ts), or 'timeout'. `onJoin` gets everyone who is there or comes in, `onGone` is called when this page is out for good.
 */
export async function joinRoom(code: string | undefined, onJoin: (p: Person) => void, onGone: (why: string) => void) {
  joined = onJoin;
  gone = onGone;
  if (code) {
    room = code;
    await comeBack();
  }
  for (;;) {
    // No vowels, so no words, and nothing that looks like something else
    order = [];
    room = code ?? word(4, 'BCDFGHJKMNPQRSTVWXYZ23456789');
    let wait = 0;
    try {
      await new Promise<void>((ok, no) => {
        entering = { ok, no: (why) => no(new Error(why)) };
        dial(!code);
        let waited = 0;
        wait = window.setInterval(() => {
          // In, and the host is about to tell what is going on in the room. One who cannot must not keep anyone out
          if (order.length && ++waited > 15) ok();
          else if (!order.length && performance.now() - heardServer > ANSWER) no(new Error('timeout'));
        }, 100);
      });
      break;
    } catch (e) {
      hangUp();
      if ((e as Error).message !== 'taken') throw e;
    } finally {
      clearInterval(wait);
      entering = undefined;
    }
  }
  claim(myId);
  leaveNote(SELF, { room, id: myId, key });
  for (const p of people.values()) joined(p);
  timer = window.setInterval(tick, 500);
  return room;
}

export const isHost = () => host === myId;

let doubts = 0;
let doubtAt = 0;
/**
 * To be called often while this page plays and someone else hosts. When nothing comes from them, as from a phone that
 * went to sleep, the server asks them, and without an answer this page hosts.
 */
export function watchHost() {
  const p = people.get(host);
  const now = performance.now();
  // Someone who has just come in and heard nothing yet would start the match afresh for everyone
  if (!p || !shared.size || now - Math.max(p.tookAt, p.link?.heard ?? 0) < 1000) return void (doubts = 0);
  if (!online() || now < doubtAt) return;
  // They answer the server, so it is the way between that is broken: no hurry then
  doubtAt = now + (++doubts > 4 ? 5000 : 650);
  ws!.send(JSON.stringify({ doubt: host }));
}

/** This page is about to stop, so someone else should host. */
export function restHost() {
  if (isHost() && online()) ws!.send('{"rest":true}');
}

/** The room's code. */
export const roomNow = () => room;

/** A value of the room, set by the host, or by this page a moment ago. */
export const getState = (name: string) => shared.get(name)?.value;

/** Shares a value with the whole room. Only for the host. Unreliable ones may get lost, so they should be sent all the time. */
export const setState = (name: string, value: unknown, reliable = true) => post(shared, 'room', name, value, reliable);

/** Shares a value of this player. */
export const setMine = (name: string, value: unknown, reliable = true) => post(mine, 'mine', name, value, reliable);

/** Sends a message to everyone else, and says what to do when one comes. */
export const call = (name: string, data: unknown) => send(['say', ++count, name, data], false);
export const onCall = <T>(name: string, then: (data: T, from: Person) => void) => void heard.set(name, then);

function post(into: Values, kind: Kind, name: string, value: unknown, reliable: boolean) {
  const item: Item = [kind, ++count, name, value];
  keep(into, myId, item);
  send(item, !reliable);
}

function send(item: Item, fast: boolean) {
  const now = performance.now();
  if (!fast) recent = [...recent.filter((r) => now - r.at < FRESH), { at: now, item }];
  const text = JSON.stringify(item);
  const rest: string[] = [];
  for (const p of people.values()) {
    try {
      if (!p.link?.up) throw 0;
      p.link.send(text, fast);
    } catch {
      rest.push(p.id);
    }
  }
  if (rest.length) around(rest, item, fast);
}

// Closing the page is a goodbye. Without it the others would see a statue for some seconds
addEventListener('pagehide', () => (ws?.close(1000), letGo()));
// Back from the browser's memory, long after that goodbye
addEventListener('pageshow', (e) => e.persisted && room && location.reload());
// A phone that wakes up, or changes from wifi to mobile data
for (const what of ['online', 'visibilitychange']) addEventListener(what, () => room && timer && !document.hidden && ((retryAt &&= 1), tick()));
