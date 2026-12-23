// Pictures of one of everything from src/parts, for judging a change to it:  node playtest/parts.mjs folder [x,y,z,yaw,pitch,fov ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, wait } from './lib.mjs';
const [folder = 'shots/parts', ...spots] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const site = await serve();
const p = await open({ width: 1920, height: 1080 });
p.on('console', (m) => { const t = m.text(); if (/ERROR|rror:/.test(t)) console.log(t.slice(0, 900)); });
const time = await clock(p);
await p.addInitScript(() => (localStorage.exoframe ??= '{"graphics":"high"}'));
try {
  await p.goto(`${site.url}?dev&offline`);
  await ready(p);
  await wait(400);
  await time.hold();
  console.log(await p.evaluate(async () => (window.Y = await import('/playtest/parts.ts')).yard()));
  const views = spots.length ? spots.map((s) => s.split(',').map(Number)) : [[-26, 3, 14, 0, 0, 60], [6, 3, 16, 0, 0, 60], [38, 3, 18, 0, 0, 60], [-42, 3, 32, 0, 0, 60], [-10, 3, 32, 0, 0, 60], [24, 3, 34, 0, 0, 60], [-50, 26, 60, -40, -22, 60]];
  for (const [i, [x, y, z, yaw, pitch, fov = 60]] of views.entries()) {
    const data = await p.evaluate(async ({ x, y, z, yaw, pitch, fov }) => {
      const { render, camera: c, canvas } = await import('/src/scene.ts');
      c.zoom = 1; c.position.set(x, y, z); c.rotation.set((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ'); c.fov = fov; c.updateProjectionMatrix(); render(); render();
      return canvas.toDataURL('image/png');
    }, { x, y, z, yaw, pitch, fov });
    writeFileSync(`${folder}/${i}.png`, Buffer.from(data.split(',')[1], 'base64'));
  }
  console.log(await p.evaluate(() => Y.drawn()));
} catch (e) { console.log('FAILED', e.message.slice(0, 1500)); process.exitCode = 1; }
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)].slice(0, 4).join('\n')), (process.exitCode = 1));
await p.quit(); await site.close();
