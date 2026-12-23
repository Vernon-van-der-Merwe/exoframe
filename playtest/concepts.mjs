// Pictures of the rough arena scenes:  node playtest/concepts.mjs name[,name] folder [view,view ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, ready, serve, wait } from './lib.mjs';
const [names = 'valley', folder = 'shots/concepts', only] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
const site = await serve();
const p = await open({ width: 1920, height: 1080 });
const told = new Set();
p.on('console', (m) => {
  const t = m.text(), key = t.match(/ERROR: [^\n]*/)?.[0] ?? t.slice(0, 60);
  if (!/rror|THREE/.test(t) || /useProgram|too many errors/.test(t) || told.has(key)) return;
  told.add(key);
  console.log([...t.matchAll(/ERROR: [^\n]*/g)].map((x) => x[0]).slice(0, 4).join('\n') || t.slice(0, 300), '\n', t.split('\n').filter((l) => /^\s*>/.test(l)).join('\n').slice(0, 300), t.match(/Material Type[^\n]*/)?.[0] ?? '');
});
const time = await clock(p);
await p.addInitScript(() => (localStorage.exoframe ??= '{"graphics":"high"}'));
try {
  for (const name of names.split(',')) {
    await p.goto(`${site.url}?dev&offline`);
    await ready(p);
    await wait(500);
    await time.hold();
    const { views, size } = await p.evaluate(async (name) => {
      window.G = await import('/playtest/gallery.js');
      window.C = (await import(`/playtest/concepts/${name}.ts`)).default;
      window.T = await import('/playtest/concepts/stage.ts');
      return { size: T.show(C), views: Object.keys(C.views) };
    }, name);
    console.log(at(), name, size);
    for (const v of [...views, 'plan']) {
      if (only && !only.split(',').includes(v)) continue;
      const data = await p.evaluate(async (v) => {
        G.clear();
        T.bare();
        T.plan(v === 'plan');
        const { cast = [], ...view } = v === 'plan' ? { at: [0, 640, 0], pitch: -Math.PI / 2, fov: 14.6 } : C.views[v];
        for (const [suit, at, yaw, more] of cast) G.add(suit, at, yaw, more);
        return G.snap({ fov: 72, ...view });
      }, v);
      writeFileSync(`${folder}/${name}-${v}.png`, Buffer.from(data.split(',')[1], 'base64'));
      console.log(at(), v);
    }
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 1500)); process.exitCode = 1; }
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)].slice(0, 4).join('\n')), (process.exitCode = 1));
await p.quit(); await site.close();
