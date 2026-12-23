// Someone's page crashes in a match, and they come back at once: with their score and the rounds they won, and without
// their old self standing there. Someone else with the same name gets none of it:  node playtest/back.mjs [real|quiet]
// With `real` it goes through the real room server, started on this computer. With `quiet` only this: the host stops without
// a word just as they come back, and nobody loses the round to someone who does not know it yet.
import { createRoom, open, ready, serve, wait } from './lib.mjs';
import { startServer } from './real-server.mjs';
import { service } from './rooms.mjs';

const real = process.argv.includes('real');
const [server, site] = await Promise.all([real && startServer(), serve()]);
const small = { width: 480, height: 270, real };
const check = (ok, what) => (console.log(ok ? 'ok    ' : 'FAILED', what), ok || (process.exitCode = 1));
const until = async (what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await what()) return true;
  return false;
};
const [ben, first, other] = await Promise.all([open(small), open(small), open(small)]);
const pages = [ben, first, other];
let ann = first;
/** Loads the game before it is needed, so that coming back takes no longer than for a player. */
const warm = async (p) => (await p.goto(`${site.url}?dev&kills=2&seconds=900`), await p.waitForSelector('[data-do=friends]', { state: 'visible', timeout: 24000 }), p);
const visit = (p, link) => p.evaluate((link) => void (location.hash = link.split('#')[1]), link);
const tab = async () => (pages.push(await open({ ...small, beside: ann })), warm(pages.at(-1)));
const id = (p) => p.evaluate(() => exo.me.id);
/** Everyone as a page shows them: name, kills, deaths and rounds won. */
const rows = (p) => p.evaluate(() => exo.standings().map((s) => `${s.name} ${s.k}/${s.d} ${exo.match().wins[s.id] ?? 0}`).sort().join(', ')).catch(() => '');
const same = async (want, what, ...on) => {
  const right = await until(async () => (await Promise.all(on.map(rows))).every((r) => r === want));
  check(right, `${what}: ${want}${right ? '' : `, not ${(await Promise.all(on.map(rows))).join(' and ')}`}`);
};
const enter = async (p, name) => {
  await ready(p);
  if (name) await p.fill('#name', name);
  await p.click('#go');
};
/** Kills `p` for whoever has this id, as soon as they are alive. */
const kill = async (p, by) => {
  await until(() => p.evaluate(() => !exo.me.dead));
  await p.evaluate((by) => ((exo.me.protT = 0), exo.applyDamage({ foot: 999, suit: 999 }, by)), by);
};
/** Stops everything in a page. */
const freeze = async (p) => {
  const wire = await p.context().newCDPSession(p);
  await wire.send('Debugger.enable');
  const stopped = new Promise((r) => wire.once('Debugger.paused', r));
  await wire.send('Debugger.pause');
  await stopped;
};
const crash = async (p) => {
  const wire = await p.context().newCDPSession(p);
  const gone = new Promise((r) => p.once('crash', r));
  wire.send('Page.crash').catch(() => {});
  await gone;
};
async function quiet() {
  // Over direct connections the onlooker would notice first
  service.direct = 'none';
  await ben.goto(`${site.url}?dev&kills=50&seconds=900`);
  await createRoom(ben);
  await ben.selectOption('#bots', '2');
  const link = ben.url();
  // Someone who only looks on from the room screen knows the round too
  await other.goto(link);
  await ready(other);
  await first.goto(link);
  await Promise.all([enter(first, 'Ann'), enter(ben, 'Ben')]);
  await until(() => first.evaluate(() => exo.match().phase === 'play' && exo.me.round === exo.match().n));
  await first.evaluate(async () => ((exo.me.kills = 7), (await import('/src/net.ts')).share()));
  await until(() => ben.evaluate(() => exo.standings().some((s) => s.k === 7)));
  const round = await ben.evaluate(() => (exo.S.match = { ...exo.S.match, n: 5 }).n);
  await until(() => first.evaluate(() => exo.me.round === 5));
  await first.evaluate(async () => ((exo.me.kills = 7), (await import('/src/net.ts')).share()));
  await until(() => other.evaluate(() => exo.match().n === 5));
  await freeze(ben);
  await first.reload();
  await enter(first);
  await until(() => first.evaluate(() => !exo.standings().some((s) => s.name === 'Ben') && exo.match().n > 0 && exo.me.round === exo.match().n), 30000);
  await wait(1000);
  const [n, k] = await first.evaluate(() => [exo.match().n, exo.me.kills]);
  check(n === round && k === 7, `the round goes on, and Ann has her score: round ${n}, ${k} kills`);
}

try {
  if (process.argv.includes('quiet')) {
    await quiet();
    throw 'done';
  }
  await first.goto(`${site.url}?dev&kills=2&seconds=900`);
  await createRoom(first);
  const link = first.url();
  await first.selectOption('#bots', '0');
  await ben.goto(link);
  await Promise.all([enter(first, 'Ann'), enter(ben, 'Ben')]);
  await until(() => ben.evaluate(() => exo.match().phase === 'play' && exo.remotes.size === 1));
  for (let i = 0; i < 2; i++) await kill(ben, await id(first));
  await same('Ann 2/0 1, Ben 0/2 0', 'Ann wins a round', first, ben);
  await first.evaluate(() => (exo.S.match = { ...exo.S.match, phase: 'warmup' }));
  await until(() => ben.evaluate(() => exo.match().phase === 'play' && exo.me.round === 2));
  await kill(ben, await id(first));
  await same('Ann 1/0 1, Ben 0/1 0', 'and leads the next', first, ben);

  // She hosts, and the browser goes down. She opens the link again in a new one, and someone else called Ann comes too
  let next = (await Promise.all([tab(), warm(other)]))[0];
  await crash(ann);
  const down = Date.now();
  ann = next;
  await Promise.all([visit(ann, link).then(() => wait(500)).then(() => enter(ann)), visit(other, link).then(() => wait(500)).then(() => enter(other, 'Ann'))]);
  console.log(`      both are in ${((Date.now() - down) / 1000).toFixed(1)} s after the crash`);
  await same('Ann 0/0 0, Ann 1/0 1, Ben 0/1 0', 'after a crash as the host, each has their own', ann, other, ben);
  check((await rows(ann)) !== '' && (await ann.evaluate(() => exo.me.kills)) === 1, 'and the first Ann is the one with the score');
  await kill(ann, await id(ben));
  await same('Ann 0/0 0, Ann 1/1 1, Ben 1/1 0', 'the fight goes on', ann, other, ben);

  next = await tab();
  await crash(ann);
  ann = next;
  await visit(ann, link);
  await wait(500);
  await enter(ann);
  await same('Ann 0/0 0, Ann 1/1 1, Ben 1/1 0', 'after a crash as a guest', ann, other, ben);
  await ann.reload();
  await enter(ann);
  await same('Ann 0/0 0, Ann 1/1 1, Ben 1/1 0', 'after loading the page again', ann, other, ben);

  // Two tabs in one browser are two people
  const second = await tab();
  await visit(second, link);
  await wait(500);
  await enter(second, 'Tab');
  await same('Ann 0/0 0, Ann 1/1 1, Ben 1/1 0, Tab 0/0 0', 'a second tab beside hers is someone else', ann, second, ben);
  await second.close();
  await ann.reload();
  await enter(ann, 'Ann');
  await same('Ann 0/0 0, Ann 1/1 1, Ben 1/1 0', 'and her own tab still knows who she is', ann, other, ben);

  // The kill feed goes by who someone is, not by their name
  const [one, two] = [await id(ann), await id(other)];
  await ann.evaluate(async () => {
    const { callSuit } = await import('/src/skills.ts');
    const { current } = await import('/src/world.ts');
    const { mechFits } = await import('/src/nav.ts');
    exo.me.pos.copy(current.places.map((p) => exo.me.pos.clone().set(...p)).find((p) => p.y === 0 && mechFits(p)));
    Object.assign(exo.me, { charge: 100, protT: 60, dead: false });
    callSuit('bastion');
  });
  await until(() => ben.evaluate((id) => exo.remotes.get(id)?.suit === 'bastion', one));
  const line = (p, by, to) => p.evaluate(async ([by, to]) => {
    const [{ onKill }, { icon }] = await Promise.all([import('/src/combat.ts'), import('/src/icons.ts')]);
    onKill(by, to);
    const row = document.querySelector('#feed div');
    const drawn = row.querySelector('svg')?.innerHTML;
    return `${['marine', 'bastion'].find((s) => icon(s).innerHTML === drawn)} ${row.className}`;
  }, [by, to]);
  const lines = [await line(ben, one, two), await line(ben, two, one), await line(other, one, two)];
  check(lines.join() === 'bastion kill,marine kill,bastion kill lost', `two called Ann have an icon each in the kill feed: ${lines.join(', ')}`);

  await Promise.all([ben, ann, other].map((p) => p.evaluate(() => void (exo.S.match = { ...exo.S.match, phase: 'end', left: 20, win: '' }))));
  await until(() => ben.isVisible('#results .line.me'));
  const table = (await ben.$$eval('#results .line:not(.head)', (l) => l.map((n) => [...n.children].map((c) => c.textContent).join(' ')))).sort().join(', ');
  check(table === 'Ann 0 / 0 0, Ann 1 / 1 1, Ben 1 / 1 0', `and the results show it: ${table}`);
} catch (e) {
  if (e !== 'done') check(false, e.stack);
}
for (const p of pages) if (p.errors.length) check(false, `PAGE ERRORS ${[...new Set(p.errors)]}`);
await Promise.all(pages.map((p) => p.quit()));
await site.close();
if (server) await server.close();
process.exit();
