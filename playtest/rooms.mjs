/**
 * A stand-in for Playroom's room service, so tests open no real rooms: the real one allows few players a day on the live
 * site. It answers the page's WebSocket inside this process and behaves as the real service was seen to on 22 December 2026:
 * everything sent comes back to everyone about 0.3 s later, and the host's full copy of the room is also kept for people
 * who join. The real one is slower at times, and sometimes leaves a guest out of those copies; this one never does.
 */

/**
 * What the service does. Tests change `mode`: 'up', 'down' (turns everyone away), 'silent' (never answers) or 'quota'
 * (allowance used up). `delay` is the time each way in ms, `hostLate` how much later it says who the host is.
 */
export const service = { mode: 'up', opened: 0, delay: 150, hostLate: 0 };

const rooms = new Map();

/** Cuts everyone off, as when the service restarts. Playroom connects again after a second. */
export function dropAll() {
  for (const room of rooms.values()) {
    for (const { ws, gone } of [...room.people.values()]) {
      gone();
      ws.close({ code: 1011 });
    }
  }
}

/** Cuts one person off, by their id in the game. They come back by themselves after a second or two. */
export function drop(id) {
  for (const room of rooms.values()) {
    const who = room.people.get(id);
    if (!who) continue;
    who.gone();
    who.ws.close({ code: 1011 });
  }
}

/** Answers every room connection this page makes. */
export async function standIn(page) {
  // Playwright does not say that a socket is gone when its page is closed or loads again
  const open = new Set();
  const leave = () => {
    for (const gone of open) gone();
    open.clear();
  };
  page.on('close', leave);
  page.on('request', (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && leave());
  page.on('domcontentloaded', () => page.url() === 'about:blank' && leave());
  await page.routeWebSocket(/^wss:\/\/ws\.joinplayroom\.com\/api\/room\//, (ws) => {
    const gone = connect(ws);
    if (gone) open.add(gone);
  });
}

/** Lets a connection into its room, and gives back what to do when it is gone. */
function connect(ws) {
  const url = new URL(ws.url());
  const [, , , code, , id] = url.pathname.split('/');
  service.opened++;
  const refuse = (code, reason) => void ws.close({ code, reason });
  if (service.mode === 'silent') return;
  if (service.mode === 'down') return refuse(1011);
  if (service.mode === 'quota') return refuse(4997, 'QUOTA_EXCEEDED');
  if (!rooms.has(code)) rooms.set(code, { people: new Map(), host: '', sync: undefined, since: Date.now() });
  const room = rooms.get(code);
  if (!room.people.has(id) && room.people.size >= Number(url.searchParams.get('maxPlayersPerRoom') ?? Infinity)) return refuse(4444, 'ROOM_LIMIT_EXCEEDED');

  const profile = Object.fromEntries([...url.searchParams].filter(([k]) => k.startsWith('profile_')).map(([k, v]) => [k.slice(8), v]));
  const later = (to, message) => setTimeout(() => room.people.get(to.id) === to && to.ws.send(JSON.stringify(message)), service.delay);
  const everyone = (message) => [...room.people.values()].forEach((to) => later(to, { ...message, t: Date.now() }));
  const me = { id, ws };
  room.people.set(id, me);

  later(me, { spectators: {} });
  later(me, { newId: id, profile, bootDate: room.since });
  if (room.sync) {
    room.sync.sync.__players[id] ??= { profile };
    later(me, room.sync);
  }
  everyone({ joined: id, profile });
  if (!room.host) {
    room.host = id;
    setTimeout(() => everyone({ hostUpdate: room.host }), service.hostLate);
  }

  ws.onMessage((text) => {
    // On its way to the service
    setTimeout(() => {
      if (room.people.get(id) !== me) return;
      const message = JSON.parse(text);
      if (message.sync) {
        if (id !== room.host) return;
        room.sync = structuredClone(message);
        everyone({ ...message, id });
      } else if (message.beat) {
        if (message.syncO && room.sync && message.syncO !== room.sync.o) later(me, room.sync);
      } else everyone({ ...message, id });
    }, service.delay);
  });

  const gone = () => {
    if (room.people.get(id) !== me) return;
    room.people.delete(id);
    if (room.sync) delete room.sync.sync.__players[id];
    if (!room.people.size) return rooms.delete(code);
    if (room.host === id) everyone({ hostUpdate: (room.host = room.people.keys().next().value) });
    everyone({ quit: id });
  };
  me.gone = gone;
  ws.onClose(gone);
  return gone;
}
