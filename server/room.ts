/**
 * One room, as the server sees it: who is in it, who hosts, and passing messages between people who have no direct
 * connection. It keeps nothing about anyone beyond a random id, and knows nothing about the game. Pure, so the
 * playtests and unit tests run the same code as the live server (worker.ts).
 *
 * From a player: `{ say: [[ids, item], ...] }`, `{ miss: id }` when someone went quiet, or `{}` to be heard at all. During a
 * match also `{ doubt: id }` when nothing comes from the host, or from a host who wonders whether they still are, and `{ rest: true }` from a host whose page goes to sleep.
 * To a player: `{ hi, host, people, ice }` on entering, `{ in }`, `{ out, host, left }`, `{ from, say: [item, ...] }`,
 * `{ host }` every few seconds to be answered with `{}`, and when someone else hosts from now on, and `{ awake: true }` to a host in doubt, who answers at once.
 * `in` also comes for someone who was cut off and is back, and `left` says that someone went on purpose. Ids in `people` are in the order they came.
 */
export const SIZE = 8;

/** Closing with this code means: do not try again by yourself. The reason says why. */
export const REFUSED = 4000;
export type Refusal = 'full' | 'taken' | 'version' | 'spent' | 'idle' | 'flood' | 'denied';

/** Milliseconds of silence before someone counts as gone, and how much of it is left once their connection broke. */
const SILENCE = 14000;
const RETURN = 4000;
const PING = 6000;
/** How long a host in doubt has to answer before someone else hosts. */
const DOUBT = 600;
/** A forgotten tab must not use up the day's allowance: alone in a room, and any room at all. */
const ALONE = 2 * 3600e3;
const LONGEST = 12 * 3600e3;

/** What one player may send: a longest message, and for messages and bytes how many a second and how many saved up. */
const LONGEST_MESSAGE = 32768;
const MESSAGES = { rate: 60, most: 240 };
const BYTES = { rate: 150e3, most: 500e3 };

export interface Wire {
  send(text: string): void;
  close(code: number, reason: string): void;
}

interface Person {
  id: string;
  /** only the page that came in as this person knows it, so nobody else can take their place */
  key: string;
  wire?: Wire;
  /** a page that went to sleep as the host: not to host again until something comes from it */
  asleep?: boolean;
  heard: number;
  counted: number;
  messages: number;
  bytes: number;
}

export class Room {
  people = new Map<string, Person>();
  host = '';
  /** the version of the game everyone in here has: that of whoever came first */
  build = '';
  now: () => number;
  since: number;
  /** when there last were two people */
  shared: number;
  pinged = 0;
  /** when the host was last asked whether they are awake */
  asked = 0;
  /** messages that came in, for whoever keeps count */
  messages = 0;

  constructor(now: () => number = Date.now) {
    this.now = now;
    this.since = this.shared = now();
  }

  /** Lets someone in, or back in after being cut off. `fresh` asks for a room nobody is in. Gives back what to call from then on. */
  enter(wire: Wire, id: string, key: string, fresh = false, ice?: unknown, build = '') {
    const refuse = (why: Refusal) => void wire.close(REFUSED, why);
    let p = this.people.get(id);
    if (!/^\w{8,40}$/.test(id) || !/^\w{8,40}$/.test(key) || (p && p.key !== key)) return refuse('denied');
    if (!p && fresh && this.people.size) return refuse('taken');
    // Two versions of the game would not agree on what happens
    if (!p && this.people.size && build !== this.build) return refuse('version');
    if (!p && this.people.size >= SIZE) {
      const cut = [...this.people.values()].find((q) => !q.wire);
      if (!cut) return refuse('full');
      this.remove(cut);
    }
    if (!this.people.size) this.build = build;
    const now = this.now();
    // An older connection of the same page: it broke without the server noticing
    p?.wire?.close(1000, 'replaced');
    p ??= { id, key, heard: now, counted: now, messages: MESSAGES.most, bytes: BYTES.most };
    Object.assign(p, { wire, heard: now });
    this.people.set(id, p);
    this.host ||= id;
    if (this.people.size > 1) this.shared = now;
    this.tell(p, { hi: id, host: this.host, people: [...this.people.keys()], ice });
    this.others(p, { in: id });
    const person = p;
    return {
      hear: (text: string) => void (person.wire === wire && this.hear(person, text)),
      /** The connection is gone: `left` when they closed it themselves. */
      lost: (left: boolean) => {
        if (person.wire !== wire) return;
        person.wire = undefined;
        if (left) this.remove(person, undefined, true);
        else person.heard = Math.min(person.heard, this.now() - SILENCE + RETURN);
      },
    };
  }

  /** To be called about once a second. */
  tick() {
    const now = this.now();
    for (const p of [...this.people.values()]) if (now - p.heard > SILENCE) this.remove(p);
    if (this.people.size > 1) this.shared = now;
    if (now - this.shared > ALONE || now - this.since > LONGEST) this.close('idle');
    if (now - this.pinged < PING) return;
    this.pinged = now;
    for (const p of this.people.values()) this.tell(p, { host: this.host });
  }

  /** Turns everyone out. */
  close(why: Refusal) {
    for (const p of [...this.people.values()]) this.remove(p, why);
  }

  private hear(p: Person, text: string) {
    this.messages++;
    const now = this.now();
    const since = (now - p.counted) / 1000;
    p.counted = p.heard = now;
    p.asleep = false;
    p.messages = Math.min(MESSAGES.most, p.messages + since * MESSAGES.rate) - 1;
    p.bytes = Math.min(BYTES.most, p.bytes + since * BYTES.rate) - text.length;
    if (p.messages < 0 || p.bytes < 0 || text.length > LONGEST_MESSAGE) return this.remove(p, 'flood');
    const mail = new Map<string, unknown[]>();
    try {
      const { say, miss, doubt, rest } = JSON.parse(text);
      if (doubt && doubt !== this.host) this.tell(p, { host: this.host });
      else if (doubt && doubt !== p.id) this.question(p);
      if (rest && p.id === this.host) this.hostedBy([...this.people.values()].find((q) => q !== p && q.wire && !q.asleep));
      const quiet = this.people.get(miss);
      // Someone who is still there answers this in time
      if (quiet?.wire && now - quiet.heard > 1000) {
        quiet.heard = Math.min(quiet.heard, now - SILENCE + RETURN);
        this.tell(quiet, { host: this.host });
      }
      for (const [ids, item] of say ?? []) {
        for (const id of new Set<string>(ids)) if (id !== p.id && this.people.has(id)) mail.set(id, [...(mail.get(id) ?? []), item]);
      }
    } catch {
      return this.remove(p, 'denied');
    }
    for (const [id, say] of mail) this.tell(this.people.get(id)!, { from: p.id, say });
  }

  /** Someone hears nothing from the host. When the host does not answer here either, whoever noticed takes over: they are awake. */
  private question(p: Person) {
    const host = this.people.get(this.host)!;
    const now = this.now();
    const answered = host.heard >= this.asked || now - this.asked > 5000;
    if (host.wire && answered) {
      this.asked = now;
      this.tell(host, { awake: true });
    } else if (!host.wire || now - this.asked >= DOUBT) this.hostedBy(p);
  }

  private hostedBy(p?: Person) {
    if (!p) return;
    this.people.get(this.host)!.asleep = true;
    this.host = p.id;
    for (const q of [...this.people.values()]) this.tell(q, { host: p.id });
  }

  private remove(p: Person, why?: Refusal, left = !!why) {
    this.people.delete(p.id);
    if (why) p.wire?.close(REFUSED, why);
    // Closed without a refusal, the page tries to come back by itself
    else p.wire?.close(1011, 'silent');
    p.wire = undefined;
    if (this.host === p.id) this.host = ([...this.people.values()].find((q) => q.wire && !q.asleep) ?? this.people.values().next().value)?.id ?? '';
    this.others(p, { out: p.id, host: this.host, left });
  }

  private tell(p: Person, message: unknown) {
    try {
      p.wire?.send(JSON.stringify(message));
    } catch {
      // Already closing; being silent takes them out
    }
  }

  private others(p: Person, message: unknown) {
    for (const q of [...this.people.values()]) if (q !== p) this.tell(q, message);
  }
}
