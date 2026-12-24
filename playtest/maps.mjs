// Switches arenas before and during a round, alone and in a room:  node playtest/maps.mjs [solo|room] [arena]
import { createRoom, escape, open, ready, serve, state, wait } from './lib.mjs';

const only = process.argv[2];
/** The arena it goes to and from the Tower. */
const OTHER = process.argv[3] ?? 'kiln';
const site = await serve();
const pages = [];
const page = async () => (pages.push(await open({ width: 960, height: 540 })), pages.at(-1));

/** What this page has loaded, and whether everyone it can see stands somewhere sensible. */
const look = (p) =>
  p.evaluate(async () => {
    const { current, boxes, PR, PH } = await import('/src/world.ts');
    const bad = [];
    const check = (name, q) => {
      if (Math.abs(q.x) > current.half || Math.abs(q.z) > current.half) bad.push(`${name} is outside`);
      if (boxes.some((b) => q.x + PR > b.min.x + 0.05 && q.x - PR < b.max.x - 0.05 && q.z + PR > b.min.z + 0.05 && q.z - PR < b.max.z - 0.05 && q.y + PH > b.min.y + 0.1 && q.y < b.max.y - 0.1)) bad.push(`${name} is inside a wall`);
    };
    // Before entering this is the camera of the menu
    if (!exo.me.dead) check('me', exo.me.pos);
    for (const r of exo.remotes.values()) if (!r.dead) check(r.name, r.target);
    const { drones } = await import('/src/fighters.ts');
    return { map: current.id, menu: document.getElementById('map').value, round: exo.match().n, phase: exo.match().phase, drones: drones.length === current.drones.length, rockets: exo.rockets.length, bad };
  });

const until = async (what, test, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await test()) return;
  throw new Error(`timed out: ${what}`);
};
/** Waits until a page has settled on a map with nobody in a wall. */
const on = async (p, who, map) => {
  let v;
  await until(`${who} on ${map}, last seen`, async () => ((v = await look(p)), v.map === map && v.menu === map && v.drones && !v.bad.length)).catch((e) => {
    throw new Error(`${e.message} ${JSON.stringify(v)}`);
  });
  console.log(`  ${who} on ${map}, round ${v.round} ${v.phase}`);
  return v;
};
/** Picks a map the way a person would: through the pause menu when a game is on. */
const pick = async (p, map) => {
  if (!(await p.isVisible('#map'))) {
    await escape(p);
    await p.click('[data-do=match]');
  }
  await p.selectOption('#map', map);
};
const same = (a, b, what) => {
  if (a !== b) throw new Error(`${what}: ${a} is not ${b}`);
};
const step = (s) => console.log(s);

async function solo() {
  const p = await page();
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  step('alone, before deploying');
  await p.selectOption('#bots', '4');
  await pick(p, OTHER);
  await on(p, 'player', OTHER);
  await pick(p, 'tower');
  await on(p, 'player', 'tower');
  await pick(p, OTHER);
  await on(p, 'player', OTHER);
  if (!(await state(p)).dead) throw new Error('in play before deploying');
  await p.click('#go');
  await until('a round', async () => (await look(p)).phase === 'play');
  await wait(3000);
  step('alone, during a round, in a suit with rockets in the air');
  await p.keyboard.press('Digit2');
  await wait(200);
  await p.mouse.click(400, 300, { button: 'right' });
  const before = (await on(p, 'player', OTHER)).round;
  // The menu holds a solo game still, so the new arena loads when play goes on
  await pick(p, 'tower');
  await p.click('#go');
  await on(p, 'player', 'tower');
  const s = await state(p);
  same(s.suit, 'marine', 'suit after the switch');
  same(s.dead, false, 'dead after the switch');
  await until('a new round once the game goes on', async () => ((v) => v.phase === 'play' && v.round === before + 1)(await look(p)));
  await wait(2500);
  step('alone, while dead');
  await p.evaluate(() => exo.applyDamage({ foot: 500, suit: 500 }, 'bot-rivet'));
  await p.evaluate(() => exo.applyDamage({ foot: 500, suit: 500 }, 'bot-rivet'));
  await pick(p, OTHER);
  await p.click('#go');
  await on(p, 'player', OTHER);
  same((await state(p)).dead, false, 'dead after the switch');
  step('alone, quick changes of mind');
  for (const m of ['tower', OTHER, 'tower', OTHER]) await pick(p, m);
  await p.click('#go');
  await on(p, 'player', OTHER);
  step('alone, while the results are up');
  await p.evaluate(() => (exo.S.match = { ...exo.S.match, phase: 'end', left: 20 }));
  const ended = (await look(p)).round;
  await pick(p, 'tower');
  await p.click('#go');
  await on(p, 'player', 'tower');
  await until('the next round', async () => ((v) => v.phase === 'play' && v.round === ended + 1)(await look(p)));
  await pick(p, OTHER);
  await p.reload();
  await ready(p);
  step('alone, choice remembered after a reload');
  await on(p, 'player', OTHER);
}

async function room() {
  const [a, b, c] = [await page(), await page(), await page()];
  await a.goto(`${site.url}?dev&kills=50&seconds=300`);
  await createRoom(a);
  await b.goto(a.url());
  await wait(1500);
  await Promise.all([ready(a), ready(b)]);
  step('in a room, before deploying');
  await a.selectOption('#bots', '3');
  await pick(a, OTHER);
  await Promise.all([on(a, 'host', OTHER), on(b, 'guest', OTHER)]);
  same(await b.evaluate(() => document.getElementById('map').disabled), true, 'only the host picks');
  await a.click('#go');
  await b.click('#go');
  await until('a round for both', async () => (await look(a)).phase === 'play' && (await look(b)).phase === 'play');
  await wait(2500);
  step('in a room, during a round');
  const before = (await look(a)).round;
  await pick(a, 'tower');
  await Promise.all([on(a, 'host', 'tower'), on(b, 'guest', 'tower')]);
  await until('both in the new round', async () => (await look(a)).round === before + 1 && (await look(b)).round === before + 1);
  await wait(1500);
  await pick(a, OTHER);
  await Promise.all([on(a, 'host', OTHER), on(b, 'guest', OTHER)]);
  await until('both in the new round', async () => (await look(a)).round === before + 2 && (await look(b)).round === before + 2);
  await a.click('#go');
  step('someone joins after the switch');
  await c.goto(a.url());
  await ready(c);
  await on(c, 'late guest', OTHER);
  await c.click('#go');
  await wait(2000);
  const [ra, rc] = [await on(a, 'host', OTHER), await on(c, 'late guest', OTHER)];
  same(rc.round, ra.round, 'round of the late guest');
  same((await state(c)).dead, false, 'late guest in play');
  step('the host leaves');
  await a.quit();
  await wait(5000);
  await Promise.all([on(b, 'guest', OTHER), on(c, 'late guest', OTHER)]);
  const next = (await b.evaluate(() => !document.getElementById('map').disabled)) ? b : c;
  await pick(next, 'tower');
  await Promise.all([on(b, 'guest', 'tower'), on(c, 'late guest', 'tower')]);
}

try {
  if (only !== 'room') await solo();
  if (only !== 'solo') await room();
  console.log('ok');
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
for (const p of pages) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await Promise.all(pages.map((p) => p.quit()));
await site.close();
