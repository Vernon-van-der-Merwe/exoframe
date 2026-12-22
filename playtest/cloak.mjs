// How a cloaked Wraith looks to others, near and far, still and fast, and the red light on every suit's back:  node playtest/cloak.mjs folder [map]
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const [folder = 'shots', map = 'tower'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
/** Where to stand. Which way to look is found for every distance: over open ground. */
const FROM = { tower: [2, 1.6, 50], kiln: [-16, 1.6, 28] }[map];
const site = await serve();
const p = await open({ width: 1920, height: 1080 });
const time = await clock(p);
await p.addInitScript(() => (localStorage.exoframe ??= '{"graphics":"high"}'));
const png = (data) => Buffer.from(data.split(',')[1], 'base64');
let bad = 0;
const check = (ok, text) => (console.log(ok ? 'ok  ' : 'FAIL', text), (bad += ok ? 0 : 1));
try {
  await p.goto(`${site.url}?dev&offline`);
  await ready(p);
  await p.selectOption('#map', map);
  await wait(900);
  await time.hold();
  await p.evaluate(async () => {
    const [G, F, B, U, W, C] = await Promise.all(['/playtest/gallery.js', '/src/fighters.ts', '/src/bodies.ts', '/src/state.ts', '/src/world.ts', '/src/scene.ts'].map((m) => import(m)));
    const { SUIT_ORDER } = await import('/src/suits.ts');
    let beat = 0;
    const packet = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0];
    window.T = {
      G, W, packet,
      /** The way with the most room round someone `far` metres away, as [yaw, metres to spare]. The game's camera goes there too. */
      stand([x, y, z], far) {
        let best = [0, -99];
        for (let a = 0; a < 360; a += 3) {
          const yaw = (a * Math.PI) / 180;
          let room = 12;
          for (const side of [-2, -1, 0, 1, 2]) for (const up of [0.4, 2.8]) {
            const d = G.v(-Math.sin(yaw) * far + Math.cos(yaw) * side, up - y, -Math.cos(yaw) * far - Math.sin(yaw) * side);
            const len = d.length();
            // The floor may end the look just behind them
            const free = W.rayWorld(G.v(x, y, z), d.normalize());
            room = Math.min(room, free - len);
          }
          if (room > best[1]) best = [yaw, room];
        }
        C.camera.position.set(x, y, z);
        return best;
      },
      /** Someone else in the arena, by the same position packets as in a real game. */
      join(suit) {
        packet[5] = SUIT_ORDER.indexOf(suit);
        if (!U.remotes.has('x')) F.addFighter('x', 'Test', 0xff5d73, false, () => packet, () => undefined);
        return U.remotes.get('x');
      },
      go(secs, vel = [0, 0, 0]) {
        for (let i = 0; i < secs * 60; i++) {
          G.S.now += 1 / 60;
          packet[7] = ++beat;
          for (const k of [0, 1, 2]) packet[k] += vel[k] / 60;
          F.updateRemotes(1 / 60);
          B.updateBodies(1 / 60, G.S.now);
          G.fx.update(1 / 60);
        }
      },
      shimmer: () => G.scene.children.filter((o) => o.isSkinnedMesh && o.visible).map((o) => +o.material.uniforms.strength.value.toFixed(3)),
    };
  });
  const shots = [];
  for (const [far, speed, kestrel] of [[3, 0], [3, 12], [10, 0], [10, 14], [25, 18], [10, 14, true]]) {
    const r = await p.evaluate(async ([[x, y, z], far, speed, kestrel]) => {
      const { G, packet } = T;
      // A Kestrel close by is shown the suit itself, see-through
      Object.assign(G.me, { suit: kestrel ? 'kestrel' : 'marine', suitT: 1, dead: false });
      const [yaw, room] = T.stand([x, y, z], far);
      const spot = [x - Math.sin(yaw) * far, 0, z - Math.cos(yaw) * far];
      const side = [Math.cos(yaw) * speed, 0, -Math.sin(yaw) * speed];
      const r = T.join('wraith');
      packet[6] = 32;
      packet[3] = yaw + 2.4;
      G.me.pos.set(spot[0], 0, spot[2]);
      const secs = 0.8;
      spot.forEach((v, k) => (packet[k] = v - side[k] * (secs + 0.1)));
      T.go(0.1, side);
      const plain = T.shimmer();
      packet[6] = 32 | 8;
      T.go(0.8, side);
      const strength = T.shimmer();
      const shown = r.holder.visible;
      const data = await G.snap({ at: [x, y, z], yaw, pitch: far > 5 ? 0 : 0.02, fov: 70, clip: far > 20 ? [720, 405, 480, 270] : [480, 270, 960, 540] });
      packet[6] = 32;
      T.go(0.1, side);
      G.me.suit = 'marine';
      return { data, plain, strength, shown, room, back: r.holder.visible && r.avatar.parent === r.holder && r.avatar.visible, after: T.shimmer() };
    }, [FROM, far, speed, kestrel]);
    shots.push([`cloaked, ${far} m, ${speed ? speed + ' m/s' : 'standing still'}${kestrel ? ', for a Kestrel' : ''}`, png(r.data)]);
    check(r.room > 0.1, `open ground at ${far} m (${r.room.toFixed(1)} m to spare)`);
    if (kestrel) check(r.shown && !r.strength.length, 'a Kestrel sees the suit, without the shimmer');
    else check(!r.shown && r.strength.length === 1 && !r.plain.length, `${far} m at ${speed} m/s: only a shimmer, ${r.strength}`);
    check(r.back && !r.after.length, 'whole again afterwards');
  }
  await sheet(p, shots, `${folder}/cloak-${map}.png`, 2, 960);
  const backs = [];
  for (const [suit, far] of [['kestrel', 6], ['bastion', 6], ['wraith', 6], ['gyre', 6], ['bastion', 15], ['kestrel', 30]]) {
    backs.push([`${suit}, back, ${far} m`, png(await p.evaluate(async ([[x, y, z], suit, far]) => {
      const { G, packet } = T;
      const [yaw] = T.stand([x, y, z], far);
      T.join(suit);
      packet[6] = 32;
      packet[3] = yaw + 0.35;
      [x - Math.sin(yaw) * far, 0, z - Math.cos(yaw) * far].forEach((v, k) => (packet[k] = v));
      T.go(0.6);
      return G.snap({ at: [x, y, z], yaw, pitch: 0.05, fov: 70, clip: far > 10 ? [720, 405, 480, 270] : [480, 170, 960, 540] });
    }, [FROM, suit, far]))]);
  }
  await sheet(p, backs, `${folder}/backs-${map}.png`, 2, 960);
  check(!p.errors.length, `no errors ${p.errors[0] ?? ''}`);
} catch (e) {
  console.log('FAILED', e.message.slice(0, 600));
  bad++;
}
await p.quit();
await site.close();
process.exit(bad ? 1 : 0);
