import test from 'node:test';
import assert from 'node:assert/strict';
import { add, CAP, spent } from '../server/allowance.ts';
import { Room, SIZE } from '../server/room.ts';
import { RoomObject } from '../server/worker.ts';

/** A room with a clock of its own, and people whose mail is kept. */
function setUp() {
  let t = 0;
  const room = new Room(() => t);
  const come = (id: string, { key = id, fresh = false, build = '' } = {}) => {
    const mail: Record<string, unknown>[] = [];
    const p = { id, mail, closed: '', visit: undefined as ReturnType<Room['enter']>, say: (to: string[], item: unknown) => p.visit!.hear(JSON.stringify({ say: [[to, item]] })) };
    p.visit = room.enter({ send: (text) => mail.push(JSON.parse(text)), close: (_, why) => (p.closed = why) }, id, key, fresh, undefined, build);
    return p;
  };
  /** Time goes by while these people answer the server. */
  const pass = (seconds: number, ...awake: ReturnType<typeof come>[]) => {
    for (let i = 0; i < seconds; i++) {
      t += 1000;
      for (const p of awake) p.visit!.hear('{}');
      room.tick();
    }
  };
  return { room, come, pass };
}
const [ANN, BEN, CAT] = ['ann_12345678', 'ben_12345678', 'cat_12345678'];

test('everyone learns who is there, who comes, who leaves and who hosts then', () => {
  const { come } = setUp();
  const a = come(ANN);
  const b = come(BEN);
  assert.deepEqual([a.mail[0].host, a.mail[0].people], [ANN, [ANN]]);
  assert.deepEqual([b.mail[0].host, b.mail[0].people], [ANN, [ANN, BEN]]);
  assert.deepEqual(a.mail[1], { in: BEN });
  a.visit!.lost(true);
  assert.deepEqual(b.mail.at(-1), { out: ANN, host: BEN, left: true });
});

test('someone back after a crash can say goodbye for their old self, and nobody else can', () => {
  const { come } = setUp();
  come(ANN);
  const b = come(BEN);
  const before = b.mail.length;
  // The key is what counts, and with no old self there nobody hears of it
  assert.equal(come(ANN, { key: 'someone_else', fresh: true }).closed, 'denied');
  assert.equal(come(CAT, { fresh: true }).closed, 'taken');
  assert.equal(b.mail.length, before);
  come(ANN, { fresh: true }).visit!.lost(true);
  assert.deepEqual(b.mail.slice(before), [{ in: ANN }, { out: ANN, host: BEN, left: true }]);
  assert.deepEqual(come(ANN).mail[0].people, [BEN, ANN]);
});

test('messages go only to those named', () => {
  const { come } = setUp();
  const [a, b, c] = [come(ANN), come(BEN), come(CAT)];
  a.say([BEN, 'nobody_here'], ['say', 1, 'hit', 5]);
  assert.deepEqual(b.mail.at(-1), { from: ANN, say: [['say', 1, 'hit', 5]] });
  assert.ok(!c.mail.some((m) => m.from));
});

test('someone cut off keeps their place for a moment, and nobody else can take it', () => {
  const { come, pass, room } = setUp();
  const [a, b] = [come(ANN), come(BEN)];
  a.visit!.lost(false);
  pass(3, b);
  assert.equal(come(ANN, { key: 'someone_else' }).closed, 'denied');
  const back = come(ANN);
  assert.equal(back.mail[0].host, ANN);
  assert.ok(!b.mail.some((m) => m.out));
  back.visit!.lost(false);
  pass(5, b);
  assert.ok(b.mail.some((m) => m.out === ANN && m.host === BEN));
  assert.equal(room.people.size, 1);
});

test('someone who falls silent is taken out', () => {
  const { come, pass } = setUp();
  const [a, b] = [come(ANN), come(BEN)];
  pass(16, b);
  assert.equal(a.closed, 'silent');
  assert.ok(b.mail.some((m) => m.out === ANN && m.host === BEN));
});

test('someone the others miss is looked for: still there or taken out soon', () => {
  const { come, pass } = setUp();
  const [a, b] = [come(ANN), come(BEN)];
  pass(2, b);
  b.visit!.hear(JSON.stringify({ miss: ANN }));
  assert.deepEqual(a.mail.at(-1), { host: a.id });
  pass(1, a, b);
  pass(5, b);
  assert.equal(a.closed, '');
  b.visit!.hear(JSON.stringify({ miss: ANN }));
  pass(5, b);
  assert.equal(a.closed, 'silent');
});

test('the day has an allowance, and the next day a new one', () => {
  const noon = Date.UTC(2026, 11, 22, 12);
  let used = add(undefined, noon, CAP.messages - 1, 100);
  assert.equal(spent(used), false);
  used = add(used, noon + 1000, 1, 0);
  assert.equal(spent(used), true);
  assert.deepEqual(add(used, noon + 12 * 3600e3, 5, 6), { day: '2026-12-23', messages: 5, seconds: 6 });
  assert.equal(spent(add(undefined, noon, 0, CAP.seconds)), true);
});

test('a full room, a taken code, and a place freed by someone who was cut off', () => {
  const { come } = setUp();
  const all = Array.from({ length: SIZE }, (_, i) => come(`player_${i}`));
  assert.equal(come(ANN, { fresh: true }).closed, 'taken');
  assert.equal(come(ANN).closed, 'full');
  all[3].visit!.lost(false);
  assert.equal(come(ANN).closed, '');
});

test('floods, giant messages and nonsense end the connection', () => {
  const { come, pass } = setUp();
  const [a, b, c] = [come(ANN), come(BEN), come(CAT)];
  for (let i = 0; i < 300; i++) a.visit!.hear('{}');
  assert.equal(a.closed, 'flood');
  b.visit!.hear(`"${'x'.repeat(40000)}"`);
  assert.equal(b.closed, 'flood');
  c.visit!.hear('{"say":5}');
  assert.equal(c.closed, 'denied');
  // A busy player on a bad connection is no flood
  const d = come(ANN);
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j < 25; j++) d.visit!.hear(JSON.stringify({ say: [[[BEN], 'x'.repeat(2500)]] }));
    pass(1, d);
  }
  assert.equal(d.closed, '');
});

test('forgotten rooms close', () => {
  const { come, pass } = setUp();
  const a = come(ANN);
  pass(2 * 3600 + 2, a);
  assert.equal(a.closed, 'idle');
});

test('a counter that fails once does not end a match, one that stays silent does, and nothing goes uncounted', async () => {
  let answer: () => Promise<Response>;
  const counted: number[] = [];
  const meter = { idFromName: () => 'all', get: () => ({ fetch: (_: string, { body }: { body: string }) => (counted.push(JSON.parse(body).messages), answer()) }) };
  const object = new RoomObject({} as never, { METER: meter } as never);
  const closed: string[] = [];
  object.room.enter({ send() {}, close: (_: number, why: string) => closed.push(why) }, 'annannann', 'keykeykey');
  const fails = async () => { throw new Error('Network connection lost.'); };

  object.room.messages = 100;
  answer = fails;
  await object.report();
  assert.deepEqual([closed, object.room.messages], [[], 100]);
  answer = async () => new Response('left');
  await object.report();
  assert.deepEqual([closed, object.room.messages, counted], [[], 0, [101, 101]]);

  answer = fails;
  for (let i = 0; i < 4; i++) await object.report();
  assert.deepEqual(closed, ['spent']);
});

test('everyone in a room has the same version of the game, and an empty room takes any', () => {
  const { room, come } = setUp();
  const a = come('annannann', { build: 'old' });
  assert.equal(come('benbenben', { build: 'new' }).closed, 'version');
  assert.equal(come('casCasCas').closed, 'version');
  assert.equal(come('dandandan', { build: 'old' }).closed, '');
  assert.equal(a.mail.filter((m) => m.in).length, 1);
  a.visit!.lost(false);
  assert.equal(come('annannann', { build: 'old' }).closed, '');
  for (const p of [...room.people.values()]) come(p.id, { build: 'old' }).visit!.lost(true);
  assert.equal(room.people.size, 0);
  assert.equal(come('benbenben', { build: 'new' }).closed, '');
});

test('a host who stops answering is replaced soon, by whoever noticed, and comes back as one of the others', () => {
  const { room, come, pass } = setUp();
  const [a, b, c] = ['annannann', 'benbenben', 'casCasCas'].map((id) => come(id));
  pass(3, a, b, c);
  const doubt = (p: typeof b) => p.visit!.hear(JSON.stringify({ doubt: a.id }));
  // One who answers stays the host, however often someone else cannot hear them
  for (let i = 0; i < 5; i++) {
    doubt(c);
    assert.deepEqual(a.mail.at(-1), { awake: true });
    a.visit!.hear('{}');
    pass(1, b, c);
  }
  assert.equal(room.host, a.id);
  doubt(c);
  pass(1, b, c);
  doubt(c);
  assert.equal(room.host, c.id);
  for (const p of [a, b, c]) assert.equal(p.mail.filter((m) => m.host === c.id && !m.hi).length, 1);
  assert.ok(room.people.has(a.id));
  a.visit!.hear('{}');
  assert.equal(room.host, c.id);
  // Awake again, and unsure whether they missed something
  doubt(a);
  assert.deepEqual(a.mail.at(-1), { host: c.id });
  assert.equal(room.host, c.id);
});

test('a host whose page goes to sleep passes it on at once, never to someone asleep, and keeps it when alone', () => {
  const { room, come } = setUp();
  const rest = (p: { visit: ReturnType<Room['enter']> }) => p.visit!.hear('{"rest":true}');
  const a = come('annannann');
  rest(a);
  assert.equal(room.host, a.id);
  const b = come('benbenben');
  rest(a);
  assert.equal(room.host, b.id);
  // Ann still sleeps
  rest(b);
  assert.equal(room.host, b.id);
  a.visit!.hear('{}');
  rest(b);
  assert.equal(room.host, a.id);
  // Only the host can pass it on
  rest(b);
  assert.equal(room.host, a.id);
});
