// What moving looks like through the camera, and keys held through a pause:  node playtest/feel.mjs [folder for screenshots]
import { escape, open, ready, serve, wait } from './lib.mjs';

const shots = process.argv[2];
const site = await serve();
const p = await open();
const check = (ok, what) => (console.log(ok ? 'ok  ' : 'FAIL', what), ok || (process.exitCode = 1));
const shot = async (name) => shots && (await p.screenshot({ path: `${shots}/${name}.png` }));
const keys = p.keyboard;
const place = (x, y, z, yaw, pitch = 0, more = {}) =>
  p.evaluate(([x, y, z, yaw, pitch, more]) => {
    exo.me.pos.set(x, y, z);
    exo.me.vel.set(0, 0, 0);
    Object.assign(exo.me, { yaw, pitch, hp: 100, energy: 100, protT: 999 }, more);
    window.log = [];
  }, [x, y, z, yaw, pitch, more]);
/** The least and most of each thing since the last \`place\`, from \`after\` seconds on, and the biggest change in a sixtieth of a second. */
const seen = (after = 0) =>
  p.evaluate((after) => {
    const l = window.log.filter((f) => f.t > window.log[0].t + after);
    const out = {};
    for (const k of ['fov', 'roll', 'high', 'back', 'speed']) {
      const v = l.map((f) => f[k]);
      out[k] = [Math.min(...v), Math.max(...v), Math.max(0, ...v.slice(1).map((x, i) => (Math.abs(x - v[i]) / Math.max(1 / 60, l[i + 1].t - l[i].t)) / 60))];
    }
    return out;
  }, after);
const n = (v) => v.toFixed(2);
/** Back in control after a pause. Browsers give the mouse back only after about a second. */
const resume = async () => {
  await p.click('[data-do=resume]');
  await p.waitForFunction(() => exo.S.locked && !exo.S.paused, null, { timeout: 5000 });
};
const motion = (k) => p.evaluate(async (k) => void ((await import('/src/state.ts')).settings.motion = k), k);
try {
  await p.goto(`${site.url}?dev&offline&kills=500`);
  await ready(p);
  await p.selectOption('#map', 'tower');
  await p.selectOption('#bots', '0');
  await wait(400);
  await p.click('#go');
  await wait(1200);
  await p.evaluate(async () => {
    const [{ camera }, { S }] = await Promise.all([import('/src/scene.ts'), import('/src/state.ts')]);
    window.log = [];
    const see = () => {
      const m = exo.me;
      window.log.push({ t: S.now, fov: camera.fov, roll: camera.rotation.z, high: camera.position.y - m.pos.y, back: camera.position.distanceTo(m.pos), speed: Math.hypot(m.vel.x, m.vel.z) });
      requestAnimationFrame(see);
    };
    see();
  });

  // ---- hopping along at a sprint, with and without camera motion
  await keys.down('ShiftLeft');
  await keys.down('KeyW');
  for (const k of [1, 0]) {
    await motion(k);
    await place(82, 0, -78, Math.PI);
    await wait(900);
    for (let i = 0; i < 4; i++) (await keys.press('Space')), await wait(800);
    const r = await seen(1.2);
    const [least, most] = r.fov;
    check(most - least < (k ? 2.5 : 0.05), `hopping at ${n(r.speed[1])} m/s with motion at ${k}: view ${n(least)} to ${n(most)} degrees, rolls ${n(r.roll[0])} to ${n(r.roll[1])}`);
    if (!k) check(Math.max(-r.roll[0], r.roll[1]) < 0.002, 'and stays level without camera motion');
  }
  await motion(1);

  // ---- a pause with the running keys held down all the while
  await place(82, 0, -78, Math.PI);
  await wait(500);
  await escape(p);
  await wait(400);
  await resume();
  await place(82, 0, -78, Math.PI);
  await wait(700);
  const after = await seen();
  check(after.speed[1] > 11, `runs on after a pause without letting go of a key: ${n(after.speed[1])} m/s`);
  await keys.up('KeyW');
  await escape(p);
  await wait(300);
  await keys.up('ShiftLeft');
  await resume();
  await place(82, 0, -78, Math.PI);
  await wait(500);
  check((await seen()).speed[1] < 0.1, 'and stands still when they were let go of meanwhile');

  // ---- a suit past the legs of a sign and down to its last energy
  await place(-14, 0, 34, -Math.PI / 2 - 0.35, 0, { charge: 100 });
  await keys.press('Digit1');
  await wait(1600);
  await place(44, 1, 40, 0, 0, { airT: 1 });
  await keys.down('ShiftLeft');
  await keys.down('KeyW');
  await keys.press('Space');
  await wait(1300);
  let r = await seen(0.3);
  await shot('past-the-sign');
  check(r.back[2] < 1.2, `flying at ${n(r.speed[1])} m/s the camera stays ${n(r.back[0])} to ${n(r.back[1])} m away, ${n(r.back[2])} m at most in one frame`);
  await place(-14, 30, 60, -Math.PI / 2, 0, { energy: 30 });
  await wait(700);
  await shot('low-energy');
  const bar = await p.evaluate(() => [document.querySelector('#fuel').className, exo.me.energy, exo.me.flying]);
  check(bar[2] && bar[0].includes('on'), `the last energy shows by the crosshair: ${bar}`);
  await wait(3600);
  const dry = await p.evaluate(() => [exo.me.flying, exo.me.dry || exo.me.grounded, getComputedStyle(document.querySelector('#fuel')).opacity]);
  check(!dry[0] && dry[1] && +dry[2] < 0.2, `then the thrusters stay out with the key still held: ${dry}`);

  // ---- the view glides back into the eyes when the suit goes
  await place(-14, 0, 34, -Math.PI / 2 - 0.35);
  await wait(900);
  await p.evaluate(() => (window.log = []));
  await keys.down('KeyX');
  await p.waitForFunction(() => exo.me.suit === 'marine', null, { timeout: 5000 });
  await wait(600);
  await keys.up('KeyX');
  r = await seen();
  check(r.back[1] > 5 && r.back[0] < 2 && r.back[2] < 1.5, `losing a suit the view comes in from ${n(r.back[1])} to ${n(r.back[0])} m, ${n(r.back[2])} m at most in a sixtieth of a second`);
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
