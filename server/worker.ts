/** The room server on Cloudflare: one Durable Object for every room code, holding a Room (room.ts) in memory while people are in it. */
import { REFUSED, Room, type Refusal } from './room.ts';

interface Env {
  ROOMS: DurableObjectNamespace;
  /** how often one address may try to get in */
  KNOCKS: RateLimit;
  /** the game's own address; pages on localhost may connect too */
  SITE: string;
  /** optional, see README: Cloudflare's relay for people whose networks allow no direct connection */
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

/** Browsers do not say why a connection was refused, so it is opened and closed with the reason. */
function refuse(why: Refusal | 'error') {
  const [theirs, ours] = Object.values(new WebSocketPair());
  ours.accept();
  ours.close(why === 'error' ? 1011 : REFUSED, why);
  return new Response(null, { status: 101, webSocket: theirs });
}

export default {
  async fetch(request, env) {
    const code = /^\/room\/([A-Z0-9]{4})$/.exec(new URL(request.url).pathname)?.[1];
    if (!code || request.headers.get('Upgrade') !== 'websocket') return new Response('Exoframe rooms', { status: code ? 426 : 404 });
    const from = request.headers.get('Origin') ?? '';
    if (from !== env.SITE && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(from)) return new Response('Not from here', { status: 403 });
    const { success } = await env.KNOCKS.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' });
    if (!success) return refuse('flood');
    try {
      return await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    } catch (e) {
      // "Exceeded allowed volume of requests in Durable Objects free tier" and the like, until midnight UTC
      return refuse(/free tier/i.test(String(e)) ? 'spent' : 'error');
    }
  },
} satisfies ExportedHandler<Env>;

export class RoomObject implements DurableObject {
  room = new Room();
  timer?: ReturnType<typeof setInterval>;
  ice?: { servers: unknown; until: number };
  env: Env;

  constructor(_: DurableObjectState, env: Env) {
    this.env = env;
  }

  async fetch(request: Request) {
    const ask = new URL(request.url).searchParams;
    const ice = await this.relays();
    // An empty room starts anew, with its clocks at zero
    if (!this.room.people.size) this.room = new Room();
    const [theirs, ours] = Object.values(new WebSocketPair());
    ours.accept();
    const visit = this.room.enter(ours, ask.get('id') ?? '', ask.get('key') ?? '', ask.has('new'), ice);
    if (visit) {
      ours.addEventListener('message', (e) => visit.hear(typeof e.data === 'string' ? e.data : ''));
      // 1000 and 1001: the page said goodbye or was closed. Anything else is a connection that broke
      ours.addEventListener('close', (e) => (visit.lost(e.code === 1000 || e.code === 1001), this.rest()));
      ours.addEventListener('error', () => (visit.lost(false), this.rest()));
      this.timer ??= setInterval(() => (this.room.tick(), this.rest()), 1000);
    }
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** With nobody left, the timer stops and Cloudflare clears the room away. */
  rest() {
    if (this.room.people.size) return;
    clearInterval(this.timer ?? null);
    this.timer = undefined;
  }

  /** Addresses and a short-lived password for Cloudflare's relay, when the owner has set one up. */
  async relays() {
    const { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: token } = this.env;
    if (!id || !token) return;
    if (this.ice && Date.now() < this.ice.until) return this.ice.servers;
    try {
      const answer = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{"ttl":86400}',
        signal: AbortSignal.timeout(2000),
      });
      const { iceServers } = await answer.json<{ iceServers?: unknown }>();
      // Nobody stays longer than 12 hours, and the password lasts 24
      if (iceServers) this.ice = { servers: iceServers, until: Date.now() + 11 * 3600e3 };
      return iceServers;
    } catch {
      // Without it people still play, through the room server
    }
  }
}
