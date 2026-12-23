// How heavy the arenas are to draw, side by side:  node playtest/weigh.mjs [step ...] [map ...]
// Steps are 0 (high) to 4, and p2 or p5 on a pretend phone, drawn by this computer's card. Run it alone, or others slow it down.
import { open, ready, serve, wait } from './lib.mjs';

const args = process.argv.slice(2);
const steps = args.filter((a) => /^p?\d$/.test(a));
const maps = args.filter((a) => !/^p?\d$/.test(a));
const site = await serve();
for (const step of steps.length ? steps : ['0', '2', 'p2', 'p5']) {
  const phone = step[0] === 'p', tier = Number(step.at(-1));
  const p = await open(phone ? { touch: true, width: 844, height: 390 } : { width: 1920, height: 1080 });
  try {
    await p.addInitScript((tier) => (localStorage.exoframe = JSON.stringify({ graphics: 'auto', tier: tier + 1 })), tier);
    await p.goto(`${site.url}?dev&offline`);
    await ready(p);
    for (const map of maps.length ? maps : ['tower', 'kiln', 'highbloom', 'seedhall']) {
      const from = Date.now();
      await p.selectOption('#map', map);
      const switched = Date.now() - from;
      await wait(1200);
      const r = await p.evaluate(async () => {
        const { render, camera: cam, renderer } = await import('/src/scene.ts');
        const { current } = await import('/src/world.ts');
        const gl = renderer.getContext(), px = new Uint8Array(4);
        const done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        // Many pictures in one go: the game would wait for the card between them
        gl.getSyncParameter = () => gl.SIGNALED;
        const { settings } = await import('/src/state.ts');
        const before = settings.tier;
        const list = [], calls = [], tris = [];
        renderer.info.autoReset = false;
        const spots = current.places.filter((_, i) => i % 3 === 0);
        cam.fov = 82;
        cam.updateProjectionMatrix();
        for (const [x, y, z] of spots) for (let k = 0; k < 3; k++) {
          cam.position.set(x, y + 1.62, z);
          cam.rotation.set(0.05, Math.atan2(x, z) + (k * Math.PI * 2) / 3, 0, 'YXZ');
          render(), done();
          renderer.info.reset();
          render(), done();
          calls.push(renderer.info.render.calls), tris.push(renderer.info.render.triangles);
          const t = performance.now();
          for (let i = 0; i < 5; i++) render();
          done();
          list.push((performance.now() - t) / 5);
        }
        renderer.info.autoReset = true;
        const at = (l, q) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * q)];
        return { ms: +at(list, 0.5).toFixed(2), worst: +at(list, 0.95).toFixed(2), calls: at(calls, 0.5), triangles: `${Math.round(at(tris, 0.5) / 1000)}k`, most: `${Math.round(at(tris, 1) / 1000)}k`, textures: renderer.info.memory.textures, ...(settings.tier === before ? {} : { step: settings.tier }) };
      });
      console.log(step.padEnd(3), map.padEnd(10), JSON.stringify({ ...r, switched }));
    }
    if (p.errors.length) console.log('PAGE ERRORS', [...new Set(p.errors)].slice(0, 3));
  } catch (e) {
    console.log('FAILED', step, e.message.slice(0, 300));
    process.exitCode = 1;
  }
  await p.quit();
}
await site.close();
process.exit();
