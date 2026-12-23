// How easy fighters are to spot: every suit at 5, 30 and 70 m in front of whatever is there.  node playtest/spot.mjs folder [map]
// Each view is taken with and without them. The numbers say how much a fighter differs from what is behind, on average over
// the points they change (20 is plain to see, 40 is strong), and how many points that is.
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, sheet, wait } from './lib.mjs';

const [folder = 'shots', only] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
/** Where to stand, and how far away they are. The kiln shows its ground from 70 m only to someone on a roof. */
const EYES = {
  tower: [[[2, 1.6, 50], [5, 30, 70]], [[58, 1.6, -44], [5, 30, 70]]],
  kiln: [[[-16, 1.6, 28], [5, 30]], [[32, 1.6, -44], [5, 30]], [[28, 31.6, -36], [70]]],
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
        const { data, found } = await p.evaluate(async ([eye, far]) => {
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
            if (clear) seen.push({ a, at });
          }
          // The widest view holds the most of them
          let best = [];
          for (const s of seen) {
            const near = seen.filter((o) => ((o.a - s.a + 540) % 360) - 180 >= 0 && (o.a - s.a + 360) % 360 < 66);
            if (near.length > best.length) best = near;
          }
          const suits = ['kestrel', 'bastion', 'wraith', 'gyre', 'marine'];
          const mid = best[best.length >> 1]?.a ?? 0;
          const put = (suit, i) => {
            const s = best[Math.floor(((i + 0.5) / 5) * best.length)];
            if (!s) return;
            const f = G.add(suit, [s.at.x, 0, s.at.z], (s.a * Math.PI) / 180 + Math.PI + (i - 2) * 0.5, { own: true });
            f.avatar.traverse((m) => m.isMesh && !m.material.transparent && m.layers.enable(1));
          };
          suits.forEach(put);
          if (best.length < 2) throw new Error(`no open ground ${far} m from ${eye}`);
          const view = { at: eye, yaw: (mid * Math.PI) / 180, pitch: Math.atan2(1.6 - eye[1], far), fov: 60, clip: far > 5 ? [320, 270, 1280, 540] : [0, 135, 1920, 810] };
          const data = await G.snap(view);
          G.clear();
          const empty = await G.snap(view);
          const again = await G.snap(view);
          const dots = async (url) => {
            const img = new Image();
            img.src = url;
            await img.decode();
            const c = document.createElement('canvas');
            [c.width, c.height] = [img.width, img.height];
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(img, 0, 0);
            return g.getImageData(0, 0, c.width, c.height);
          };
          const [b, e] = [await dots(empty), await dots(again)];
          // Colours as the eye tells them apart
          const line = Array.from({ length: 256 }, (_, i) => ((i / 255 + 0.055) / 1.055) ** 2.4);
          const lab = (d, i) => {
            const [r, g, b] = [line[d[i]], line[d[i + 1]], line[d[i + 2]]];
            const [l, m, s] = [Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), Math.cbrt(0.0883 * r + 0.2817 * g + 0.6299 * b)];
            return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
          };
          // One at a time, so none is taken for another
          const found = [];
          for (const [k, suit] of suits.entries()) {
            G.clear();
            put(suit, k);
            const a = await dots(await G.snap(view));
            let [sum, n] = [0, 0];
            for (let i = 0; i < a.data.length; i += 4) {
              // Not what moves by itself
              if (Math.abs(b.data[i] - e.data[i]) + Math.abs(b.data[i + 1] - e.data[i + 1]) + Math.abs(b.data[i + 2] - e.data[i + 2]) > 9) continue;
              const [p, q] = [lab(a.data, i), lab(b.data, i)];
              const off = 100 * Math.hypot(p[0] - q[0], 2 * (p[1] - q[1]), 2 * (p[2] - q[2]));
              if (off < 6) continue;
              sum += off;
              n++;
            }
            found.push(`${suit} ${(sum / Math.max(1, n)).toFixed(0)} (${n})`);
          }
          return { data, found: found.join('  ') };
        }, [eye, far]);
        console.log(`${map} ${n + 1}, ${far} m:  ${found}`);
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
