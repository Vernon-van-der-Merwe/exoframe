// The arena without suits: nobody can call one, the core gives health, the screen says so, and everything is back to normal
// in the next arena. Alone, by touch and in a room:  node playtest/foot.mjs [solo|touch|room] [folder]
import { createRoom, escape, open, ready, serve, state, wait } from './lib.mjs';

const only = ['solo', 'touch', 'room'].find((n) => process.argv.includes(n));
const folder = process.argv.slice(2).find((a) => a !== only);
const site = await serve();
const pages = [];
const page = async (o = { width: 1280, height: 720 }) => (pages.push(await open(o)), pages.at(-1));
let n = 0;
const shot = async (p, name) => folder && (await p.screenshot({ path: `${folder}/foot-${String(n++).padStart(2, '0')}-${name}.png` }));
const ok = (is, what, more = '') => {
  if (!is) throw new Error(`${what} ${more}`);
  console.log(`  ${what}`);
};
const until = async (what, test, ms = 9000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await test()) return console.log(`  ${what}`);
  throw new Error(`timed out: ${what}`);
};
const map = (p) => p.evaluate(async () => (await import('/src/world.ts')).current.id);
const text = (p, id) => p.evaluate((id) => document.getElementById(id).innerText, id);
const seen = (p, sel) => p.isVisible(sel);
/** Puts someone in the core, with this much health, and sees that they stay there. */
const inCore = (p, hp, spot = 0) =>
  p.evaluate(async ([hp, spot]) => {
    const { current } = await import('/src/world.ts');
    exo.me.pos.set(...current.core.spots[spot]);
    exo.me.vel.set(0, 0, 0);
    Object.assign(exo.me, { hp, hurtAt: exo.S.now });
  }, [hp, spot]);
const start = async (p) => {
  await p.click('#go');
  await until('in play', async () => !(await state(p)).dead && ['play', 'warmup'].includes((await state(p)).phase));
};
const pick = async (p, to) => {
  if (!(await p.isVisible('#map'))) {
    await escape(p);
    await p.click('[data-do=match]');
  }
  await p.selectOption('#map', to);
};

async function solo() {
  console.log('alone');
  const p = await page();
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#bots', '0');
  await p.selectOption('#map', 'seedhall');
  await until('the match setup says it is on foot', async () => /on foot/i.test(await text(p, 'bothint')));
  await shot(p, 'setup');
  await start(p);
  await wait(400);
  ok((await p.evaluate(() => exo.me.charge)) === 0, 'no charge');
  await p.evaluate(() => (exo.me.charge = 100));
  await p.keyboard.press('Digit1');
  await wait(300);
  ok((await state(p)).suit === 'marine', 'a full charge and the key call nothing');
  ok(/NO SUITS/.test(await text(p, 'toast')), 'and the screen says why');
  await p.keyboard.press('KeyQ');
  ok((await p.evaluate(() => exo.me.held)) === 0, 'the gun against suits stays away');
  ok(!(await seen(p, '#cards')) && !(await seen(p, '#swap')), 'no suits and no second gun on the screen');
  await p.evaluate(() => (exo.me.charge = 0));
  await wait(2600);
  ok(/Stand in the core/.test(await text(p, 'tip')), 'a tip says what the core is for');
  await shot(p, 'start');
  await inCore(p, 40);
  await wait(1000);
  const { hp } = await state(p);
  ok(hp > 48 && hp < 70, 'the core heals at once', hp);
  await p.evaluate(() => (exo.me.hp = 120));
  await wait(300);
  await shot(p, 'core');
  await wait(2600);
  ok((await state(p)).hp === 150, 'and up to 150');
  await p.evaluate(() => exo.me.pos.set(20, 0, 8));
  await wait(6000);
  ok((await state(p)).hp === 150, 'which stays outside');
  await p.keyboard.down('F1');
  await wait(200);
  ok(!/Piercer|Call a suit|Shelter/.test(await text(p, 'info')), 'the weapons panel says nothing of suits');
  await shot(p, 'info');
  await p.keyboard.up('F1');
  await escape(p);
  await p.click('[data-do=help]:visible');
  await wait(200);
  ok(!(await seen(p, '#suitlist')) && /on foot only/.test(await text(p, 'footidea')), 'how to play is about this arena');
  await shot(p, 'help');
  await p.keyboard.press('Escape');
  console.log('to an arena with suits and back');
  await pick(p, 'tower');
  await p.click('#go');
  await until('in Tower', async () => (await map(p)) === 'tower' && !(await state(p)).dead);
  ok((await state(p)).hp <= 100, 'extra health is gone');
  await p.evaluate(() => (exo.me.charge = 100));
  await wait(200);
  ok(await seen(p, '#cards'), 'suits are on the screen');
  await p.evaluate(() => exo.me.pos.set(34, 0, -10));
  await p.keyboard.press('Digit2');
  await until('in a suit', async () => (await state(p)).suit === 'bastion');
  await wait(1500);
  await pick(p, 'seedhall');
  await p.click('#go');
  await until('back in the valley', async () => (await map(p)) === 'seedhall' && !(await state(p)).dead);
  ok((await state(p)).suit === 'marine' && (await p.evaluate(() => exo.me.charge)) === 0, 'the suit came off');
  await shot(p, 'back');
}

async function touch() {
  console.log('by touch');
  const p = await page({ width: 844, height: 390, touch: true });
  await p.goto(`${site.url}?dev&offline&kills=50`);
  await ready(p);
  await p.selectOption('#bots', '0');
  await p.selectOption('#map', 'seedhall');
  await p.tap('#go');
  await until('in play', async () => !(await state(p)).dead && ['play', 'warmup'].includes((await state(p)).phase));
  await p.evaluate(() => (exo.me.charge = 100));
  await wait(500);
  ok(await seen(p, '[data-touch=fire]'), 'there are buttons');
  for (const id of ['kestrel', 'bastion', 'swap', 'scrap']) ok(!(await seen(p, `[data-touch=${id}]`)), `none for ${id}`);
  await inCore(p, 110);
  await wait(500);
  await shot(p, 'touch');
}

async function room() {
  console.log('in a room');
  const [a, b, c] = [await page(), await page(), await page()];
  await a.goto(`${site.url}?dev&kills=50&seconds=300`);
  await createRoom(a);
  await b.goto(a.url());
  await ready(b);
  await a.selectOption('#bots', '2');
  await a.selectOption('#map', 'tower');
  await wait(800);
  await a.click('#go');
  await b.click('#go');
  await until('both play in Tower', async () => (await state(a)).phase === 'play' && (await state(b)).phase === 'play' && !(await state(b)).dead);
  await b.evaluate(() => { exo.me.pos.set(34, 0, -10); exo.me.charge = 100; });
  await b.keyboard.press('Digit1');
  await until('the guest wears a suit', async () => (await state(b)).suit === 'kestrel');
  await pick(a, 'seedhall');
  await until('both in the valley', async () => (await map(a)) === 'seedhall' && (await map(b)) === 'seedhall');
  await until('nobody wears a suit, on either screen', async () => {
    for (const q of [a, b]) if (await q.evaluate(() => exo.me.suit !== 'marine' || [...exo.remotes.values()].some((r) => r.suit !== 'marine'))) return false;
    return true;
  });
  await a.click('#go');
  await c.goto(a.url());
  await ready(c);
  ok(/on foot/i.test(await text(c, 'bothint')), 'someone who joins late is told');
  await c.click('#go');
  await until('and plays', async () => (await map(c)) === 'seedhall' && !(await state(c)).dead);
  // Two in the core: neither gets anything
  await a.evaluate(() => exo.bots.setCount(0));
  for (const [q, spot] of [[a, 0], [b, 1]]) await inCore(q, 100, spot);
  await until('two people in the core keep it from each other', async () => /contested/i.test(await text(b, 'chargelabel')));
  await a.quit();
  await wait(4000);
  await b.evaluate(() => (exo.me.charge = 100));
  await b.keyboard.press('Digit1');
  await wait(300);
  ok((await state(b)).suit === 'marine' && (await map(b)) === 'seedhall', 'still so with the next host');
}

try {
  if (!only || only === 'solo') await solo();
  if (!only || only === 'touch') await touch();
  if (!only || only === 'room') await room();
  console.log('ok');
} catch (e) {
  console.log('FAILED', e.message);
  if (pages.length) await shot(pages.at(-1), 'failed').catch(() => {});
  process.exitCode = 1;
}
for (const p of pages) if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await Promise.all(pages.map((p) => p.quit()));
await site.close();
