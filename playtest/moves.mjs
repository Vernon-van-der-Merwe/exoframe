// Performs every move with real key presses and measures it:  node playtest/moves.mjs [folder for screenshots]
import { open, ready, serve, wait } from './lib.mjs';

const shots = process.argv[2];
const site = await serve();
const p = await open();
const check = (ok, what) => (console.log(ok ? 'ok  ' : 'FAIL', what), ok || (process.exitCode = 1));
const shot = async (name) => shots && (await p.screenshot({ path: `${shots}/${name}.png` }));
const keys = p.keyboard;
const place = (x, y, z, yaw, pitch = 0) =>
  p.evaluate(([x, y, z, yaw, pitch]) => {
    exo.me.pos.set(x, y, z);
    exo.me.vel.set(0, 0, 0);
    Object.assign(exo.me, { yaw, pitch, hp: 100, energy: 100, protT: 99, cd2: 0, cdE: 0 });
    window.log = [];
  }, [x, y, z, yaw, pitch]);
const look = (yaw, pitch = 0) => p.evaluate(([yaw, pitch]) => Object.assign(exo.me, { yaw, pitch }), [yaw, pitch]);
/** What happened since the last `place`: moves in the order they were first seen, top speed, height and distance. */
const result = () =>
  p.evaluate(() => {
    const l = window.log;
    return {
      moves: [...new Set(l.map((f) => f.move))],
      speed: Math.max(...l.map((f) => f.speed)),
      top: Math.max(...l.map((f) => f.y)),
      far: Math.hypot(l.at(-1).x - l[0].x, l.at(-1).z - l[0].z),
      end: l.at(-1),
    };
  });
const n = (v) => v.toFixed(1);
try {
  await p.goto(`${site.url}?dev&offline&kills=500`);
  await ready(p);
  await p.selectOption('#map', 'tower');
  await p.selectOption('#bots', '0');
  await wait(600);
  await p.click('#go');
  await wait(1200);
  await p.evaluate(() => {
    window.log = [];
    const see = () => {
      const { pos, vel, move, slideT, flying, energy } = exo.me;
      window.log.push({ move: slideT > 0 && move === 'none' ? 'slide' : move, speed: vel.length(), x: pos.x, y: pos.y, z: pos.z, flying, energy });
      requestAnimationFrame(see);
    };
    see();
  });

  // ---- on foot, in the lane behind the terraces
  await place(82, 0, -30, Math.PI);
  await keys.down('ShiftLeft');
  await keys.down('KeyW');
  await wait(700);
  await keys.press('KeyC');
  await wait(180);
  await keys.press('Space');
  await wait(500);
  let r = await result();
  check(r.moves.includes('slide') && r.moves.includes('slideJump') && r.speed > 15, `slide and slide jump: ${n(r.speed)} m/s, ${r.moves}`);
  await wait(500);
  await place(80.8, 0, -18, Math.PI - 0.2);
  await wait(300);
  await keys.press('Space');
  await wait(550);
  await shot('wall-run');
  await wait(250);
  await keys.press('Space');
  await look(Math.PI + 0.2);
  await wait(120);
  await shot('wall-kick');
  await wait(550);
  await shot('wall-two');
  await keys.press('Space');
  await wait(200);
  await keys.press('Space');
  await wait(300);
  r = await result();
  check(['wallRight', 'wallKick', 'wallLeft', 'doubleJump'].every((m) => r.moves.includes(m)), `wall run, kick to the wall across, kick and double jump: ${n(r.speed)} m/s over ${n(r.far)} m, ${r.moves}`);
  await keys.up('ShiftLeft');
  await place(28, 0, 33.5, 0);
  await wait(200);
  await keys.press('Space');
  await wait(1100);
  r = await result();
  check(r.moves.includes('climb') && r.end.y > 2.9, `climbs onto a 3.4 m roof: ${n(r.end.y)} m, ${r.moves}`);
  await keys.up('KeyW');

  // ---- suits: take off from a sprint, fly, stop, dash, drop
  for (const [i, name] of ['kestrel', 'bastion', 'wraith', 'gyre'].entries()) {
    await place(-14, 0, 34, -Math.PI / 2 - 0.35);
    await p.evaluate(() => (exo.me.charge = 100));
    await keys.press(`Digit${i + 1}`);
    await wait(500);
    await shot(`${name}-calling`);
    await wait(1000);
    check((await p.evaluate(() => exo.me.suit)) === name, `${name} called`);
    await place(-42.3, 0, -30, Math.PI, 0.45);
    await keys.down('ShiftLeft');
    await keys.down('KeyW');
    await wait(300);
    await keys.press('Space');
    await wait(1300);
    await look(Math.PI, 0);
    await wait(500);
    await shot(`${name}-cruise`);
    r = await result();
    check(r.moves.includes('cruise') && r.top > 5, `${name} sprints into the air: ${n(r.speed)} m/s, ${n(r.top)} m up, ${r.moves}`);
    await keys.up('ShiftLeft');
    await keys.up('KeyW');
    // The Gyre drifts on before it hangs still
    await wait(name === 'gyre' ? 2300 : 1300);
    r = await result();
    await shot(`${name}-hover`);
    check(r.end.move === 'hover' && r.end.speed < 1.5, `${name} stops into a hover: ${n(r.end.speed)} m/s, ${n(r.end.energy)} energy left`);
    // Over open ground: on a slow computer it flies on for longer and may stop just above a roof, with nothing left to drop
    await p.evaluate(() => {
      window.log = [];
      exo.me.pos.set(-42.3, 7, -6);
      Object.assign(exo.me, { energy: 80, flying: true, grounded: false });
    });
    await keys.down('KeyA');
    await wait(60);
    await keys.press('KeyC');
    await wait(400);
    await keys.up('KeyA');
    r = await result();
    check(r.moves.includes('dash'), `${name} dashes at ${n(r.speed)} m/s, ${n(r.far)} m, ${r.moves}`);
    await wait(500);
    await keys.press('KeyC');
    await wait(1800);
    r = await result();
    check(r.moves.includes('drop') && !r.end.flying, `${name} cuts out and lands, ${r.moves}`);
    await keys.down('KeyX');
    await wait(1000);
    await keys.up('KeyX');
  }
  // ---- no room: inside a bunker
  await place(26, 0, 26, 0);
  await p.evaluate(() => (exo.me.charge = 100));
  await keys.press('Digit2');
  await wait(300);
  const inside = await p.evaluate(() => ({ suit: exo.me.suit, charge: exo.me.charge, text: document.querySelector('#toast').textContent }));
  check(inside.suit === 'marine' && inside.charge === 100, `no suit indoors, charge kept: ${inside.text}`);
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
