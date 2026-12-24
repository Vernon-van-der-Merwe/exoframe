// Pictures of an empty arena, from above and at eye height:  node playtest/look.mjs map folder [x,y,z,yaw,pitch ...]
// Yaw is in degrees: 0 looks along -z, 90 along -x. With no spots given, it looks around from the map's own places.
import { open, ready, serve, wait } from './lib.mjs';

const [map = 'tower', folder = '.', ...spots] = process.argv.slice(2);
const site = await serve();
const p = await open();
try {
  await p.goto(`${site.url}?dev&offline`);
  await ready(p);
  await p.selectOption('#map', map);
  await wait(600);
  const views = await p.evaluate(async (spots) => {
    const { current } = await import('/src/world.ts');
    const eye = (x, y, z, yaw, pitch) => ({ name: [x, y, z].join('_'), at: [x, y + 1.62, z], yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180, fov: 82 });
    const h = current.half;
    return [
      { name: 'overhead', at: [0, h * 2.7, 0], yaw: 0, pitch: -Math.PI / 2, fov: 45 },
      { name: 'corner', at: [h * 1.25, h * 1.25, h * 1.25], yaw: Math.PI / 4, pitch: -0.72, fov: 55 },
      ...(spots.length ? spots.map((s) => eye(...s.split(',').map(Number))) : current.places.map(([x, y, z]) => eye(x, y, z, (Math.atan2(x, z) * 180) / Math.PI, 0))),
    ];
  }, spots);
  for (const v of views) {
    const data = await p.evaluate(async (v) => {
      const { render, renderer, camera: cam, canvas } = await import('/src/scene.ts');
      // While the graphics card is behind, render() draws nothing and the canvas would be read empty
      for (let tries = 0; tries < 200; tries++) {
        cam.position.set(...v.at);
        cam.rotation.set(v.pitch, v.yaw, 0, 'YXZ');
        cam.fov = v.fov;
        cam.updateProjectionMatrix();
        const before = renderer.info.render.frame;
        render();
        if (renderer.info.render.frame > before) return canvas.toDataURL('image/png');
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error('nothing was drawn');
    }, v);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${folder}/${map}-${v.name}.png`, Buffer.from(data.split(',')[1], 'base64'));
  }
  console.log(views.map((v) => `${folder}/${map}-${v.name}.png`).join('\n'));
} catch (e) {
  console.log('FAILED', e.message);
  process.exitCode = 1;
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
