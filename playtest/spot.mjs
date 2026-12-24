// How easy fighters are to spot: every suit at 5, 30 and 70 m in front of whatever is there.  node playtest/spot.mjs folder [map]
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const [folder = 'shots', only] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
/** Where to stand, and how far away they are. The kiln shows its ground from 70 m only to someone on a roof. */
const EYES = {
  tower: [[[2, 1.6, 50], [5, 30, 70]], [[58, 1.6, -44], [5, 30, 70]]],
  kiln: [[[-16, 1.6, 28], [5, 30]], [[32, 1.6, -44], [5, 30]], [[28, 31.6, -36], [70]]],
  highbloom: [[[22, 1.6, 38], [5, 30]], [[-47, 1.6, 41], [5, 30]], [[48, 29.3, 7.4], [55]]],
};
const site = await serve();
const p = await open({ width: 1920, height: 1080 });
const time = await clock(p);
await p.addInitScript(() => (localStorage.exoframe ??= '{"graphics":"high"}'));
try {
  for (const map of only ? [only] : Object.keys(EYES)) {
    await p.goto(`${site.url}?dev&offline`);
    await ready(p);
    await p.selectOption('#map', map);
    await wait(900);
    await time.hold();
    await p.evaluate(async () => {
      window.G = await import('/playtest/gallery.js');
      window.W = await import('/src/world.ts');
    });
    const shots = [];
    for (const [n, [eye, fars]] of EYES[map].entries()) {
      for (const far of fars) {
        const data = await p.evaluate(async ([eye, far]) => {
          G.clear();
          const from = G.v(...eye);
          // Everywhere on open ground at this distance with a clear view of the whole body
          const seen = [];
          for (let a = 0; a < 360; a += 1) {
            const yaw = (a * Math.PI) / 180;
            const at = G.v(eye[0] - Math.sin(yaw) * far, 0, eye[2] - Math.cos(yaw) * far);
            const clear = [0.4, 2.6].every((y) => [-1.4, 1.4].every((side) => {
              const d = at.clone().add(G.v(Math.cos(yaw) * side, y, -Math.sin(yaw) * side)).sub(from);
              const len = d.length();
              return W.rayWorld(from, d.normalize()) > len + 0.8;
            }));
            if (clear && Math.max(Math.abs(at.x), Math.abs(at.z)) < W.current.half - 2) seen.push({ a, at });
          }
          // The widest view holds the most of them
          let best = [];
          for (const s of seen) {
            const near = seen.filter((o) => ((o.a - s.a + 540) % 360) - 180 >= 0 && (o.a - s.a + 360) % 360 < 66);
            if (near.length > best.length) best = near;
          }
          const suits = ['kestrel', 'bastion', 'wraith', 'gyre', 'marine'];
          const mid = best[best.length >> 1]?.a ?? 0;
          suits.forEach((suit, i) => {
            const s = best[Math.floor(((i + 0.5) / 5) * best.length)];
            if (!s) return;
            const f = G.add(suit, [s.at.x, 0, s.at.z], (s.a * Math.PI) / 180 + Math.PI + (i - 2) * 0.5, { own: true });
            f.avatar.traverse((m) => m.isMesh && !m.material.transparent && m.layers.enable(1));
          });
          if (best.length < 2) throw new Error(`no open ground ${far} m from ${eye}`);
          return G.snap({ at: eye, yaw: (mid * Math.PI) / 180, pitch: Math.atan2(1.6 - eye[1], far), fov: 60, clip: far > 5 ? [320, 270, 1280, 540] : [0, 135, 1920, 810] });
        }, [eye, far]);
        const png = Buffer.from(data.split(',')[1], 'base64');
        writeFileSync(`${folder}/spot-${map}-${n + 1}-${far}.png`, png);
        shots.push([`${map} ${far} m`, png]);
      }
    }
    await sheet(p, shots, `${folder}/spot-${map}.png`, 2, 960);
  }
  console.log('errors', p.errors.length, p.errors[0] ?? '');
} catch (e) {
  console.log('FAILED', e.message.slice(0, 400));
  process.exitCode = 1;
}
await p.quit();
await site.close();
process.exit();
