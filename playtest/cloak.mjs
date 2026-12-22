// How a cloaked Wraith looks to others, near and far, still and fast, and the red light on every suit's back:  node playtest/cloak.mjs folder [map]
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const [folder = 'shots', map = 'tower'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
/** Open ground, and which way to look over it. */
const FROM = { tower: [2, 1.6, 50, 10], kiln: [-16, 1.6, 28, -20] }[map];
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
    const [G, F, B, U, W] = await Promise.all(['/playtest/gallery.js', '/src/fighters.ts', '/src/bodies.ts', '/src/state.ts', '/src/world.ts'].map((m) => import(m)));
    const { SUIT_ORDER } = await import('/src/suits.ts');
    let beat = 0;
    const packet = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0];
    window.T = {
      G, W, packet,
      /** Someone else in the arena, by the same position packets as in a real game. */
      join(suit) {
        packet[5] = SUIT_ORDER.indexOf(suit);
        if (!U.remotes.has('x')) F.addFighter('x', 'Test', 0xff5d73, false, () => packet, () => undefined);
        return U.remotes.get('x');
      },
      go(secs, vel = [0, 0, 0], light) {
        for (let i = 0; i < secs * 60; i++) {
          G.S.now += 1 / 60;
          packet[7] = ++beat;
          for (const k of [0, 1, 2]) packet[k] += vel[k] / 60;
          F.updateRemotes(1 / 60);
          B.updateBodies(1 / 60, G.S.now);
          const r = U.remotes.get('x');
          if (light && r.holder.visible) G.fx.weakSpot(r.pos, r.yaw, G.SIZES[r.suit], 1 / 60);
          G.fx.update(1 / 60);
        }
      },
      shimmer: () => G.scene.children.filter((o) => o.isSkinnedMesh && o.visible).map((o) => +o.material.uniforms.strength.value.toFixed(3)),
    };
  });
  const shots = [];
  for (const [far, speed] of [[3, 0], [3, 12], [10, 0], [10, 14], [25, 0], [25, 18]]) {
    const r = await p.evaluate(async ([[x, y, z, deg], far, speed]) => {
      const { G, W, packet } = T;
      const yaw = (deg * Math.PI) / 180;
      const spot = [x - Math.sin(yaw) * far, 0, z - Math.cos(yaw) * far];
      const side = [Math.cos(yaw) * speed, 0, -Math.sin(yaw) * speed];
      const r = T.join('wraith');
      packet[6] = 32;
      packet[3] = yaw + 2.4;
      const secs = 0.8;
      spot.forEach((v, k) => (packet[k] = v - side[k] * (secs + 0.1)));
      T.go(0.1, side);
      const plain = T.shimmer();
      packet[6] = 32 | 8;
      T.go(0.8, side);
      const strength = T.shimmer();
      const shown = r.holder.visible;
      const clear = W.rayWorld(G.v(x, y, z), G.v(-Math.sin(yaw), 0, -Math.cos(yaw)));
      const data = await G.snap({ at: [x, y, z], yaw, pitch: far > 5 ? 0 : 0.02, fov: 70, clip: [480, 270, 960, 540] });
      packet[6] = 32;
      T.go(0.1, side);
      return { data, plain, strength, shown, clear, back: r.holder.visible && r.avatar.parent === r.holder && r.avatar.visible, after: T.shimmer() };
    }, [FROM, far, speed]);
    shots.push([`cloaked, ${far} m, ${speed ? speed + ' m/s' : 'standing still'}`, png(r.data)]);
    check(r.clear > far + 1, `open ground at ${far} m (${r.clear.toFixed(1)} m free)`);
    check(!r.shown && r.strength.length === 1 && !r.plain.length, `${far} m at ${speed} m/s: only a shimmer, ${r.strength}`);
    check(r.back && !r.after.length, 'whole again afterwards');
  }
  await sheet(p, shots, `${folder}/cloak-${map}.png`, 2, 960);
  const backs = [];
  for (const [suit, far] of [['kestrel', 6], ['bastion', 6], ['wraith', 6], ['gyre', 6], ['bastion', 15], ['kestrel', 30]]) {
    backs.push([`${suit}, back, ${far} m`, png(await p.evaluate(async ([[x, y, z, deg], suit, far]) => {
      const { G, packet } = T;
      const yaw = (deg * Math.PI) / 180;
      T.join(suit);
      packet[6] = 32;
      packet[3] = yaw + 0.35;
      [x - Math.sin(yaw) * far, 0, z - Math.cos(yaw) * far].forEach((v, k) => (packet[k] = v));
      T.go(0.6, [0, 0, 0], true);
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
