// The same pictures every time, for comparing how the game looks:  node playtest/gallery.mjs folder [group,group ...]
// groups: mechs, guns, behind, marine, hands, tower, kiln, fight, blasts, shots, powers, flying, tiers, menu. Leave out for all of them.
import { mkdirSync, writeFileSync } from 'node:fs';
import { clock, open, outside, ready, serve, sheet, wait } from './lib.mjs';

const [folder = 'shots', only] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const groups = only ? only.split(',') : ['mechs', 'guns', 'behind', 'marine', 'hands', 'tower', 'kiln', 'fight', 'blasts', 'shots', 'powers', 'flying', 'tiers', 'menu'];
const MECHS = ['kestrel', 'bastion', 'wraith', 'gyre'];
const site = await serve();
const p = await open({ width: 1920, height: 1080 });
const time = await clock(p);
await p.addInitScript(() => (localStorage.exoframe ??= '{"graphics":"high"}'));
const png = (data) => Buffer.from(data.split(',')[1], 'base64');
const save = (name, data) => writeFileSync(`${folder}/${name}.png`, data);

/** Opens a map with the game's clock stopped, and the stage loaded. */
async function stage(map) {
  await p.goto(`${site.url}?dev&offline`);
  await ready(p);
  await p.selectOption('#map', map);
  await wait(900);
  await time.hold();
  await p.evaluate(async () => (window.G = await import('/playtest/gallery.js')));
}

/** Open ground on the tower map with the lit city behind. */
const SPOT = [36, 0, 33];
/** Looking from here along -z there is a plain wall. */
const WALL = [46, 2, 34];
/** Views of each arena: eye, yaw and pitch in degrees. */
const VIEWS = {
  tower: [
    [[44, 1.6, 30], 60, 6], [[2, 1.6, 50], 10, 8], [[26, 1.6, -36], 140, 4], [[58, 1.6, -44], 60, 14], [[62, 1.6, 68], 20, 6],
    [[52, 8.6, -14], 100, -4], [[65, 8.6, 14], 10, 0], [[75, 23.6, 14], 62, -14], [[4, 23.6, 60], -8, -12], [[-20, 1.6, 20], -130, 5], [[9, 47.6, 9], 45, -28], [[13, 1.6, 66], 25, 12],
  ],
  kiln: [
    [[14, 1.6, 27], 20, 6], [[0, 1.8, 5], 0, 8], [[32, 1.6, -4], 70, 8], [[19, 1.6, 4], 10, 0], [[-10, 1.6, 36], -20, 8], [[48, 1.6, 8], 5, 30],
    [[41, 1.6, 53], 40, 14], [[40, 1.6, -42], 150, 6], [[30, 16.6, 46], 60, -10], [[52, 20.6, -42], 125, -12], [[-12, 5.4, 8], -60, -6], [[32, 1.6, 20], -120, 8],
  ],
};

/** Everyone at once, with two blasts and every weapon going off. */
const FIGHT = async ([eye, yaw, pitch]) => {
  G.clear();
  await G.snap({ at: eye, yaw, pitch, fov: 82, clip: [0, 0, 8, 8] });
  const { v, fx } = G;
  const k = G.add('kestrel', [34, 5, 24], 2.6, { air: true, move: 'hover', thrust: true });
  const b = G.add('bastion', [41, 0, 28], -2.6, { vel: [0, 0, 3] });
  const w = G.add('wraith', [33, 0, 31], 1.9, { vel: [-6, 0, 2] });
  const g = G.add('gyre', [31, 0, 22], -2.2, { vel: [3, 0, 0] });
  const m = G.add('marine', [37.5, 0, 36], 0.4, { vel: [-3, 0, -7] });
  G.add('marine', [42, 0, 18], 2.6, { tint: 0xffd166 });
  fx.explosion(v(37, 1, 17), 5.5, 0);
  G.step(0.12);
  fx.explosion(v(38, 4, 23), 2.8, 1);
  G.shoot(k, [40, 1.5, 28]);
  G.shoot(m, [33, 1.6, 30]);
  G.shoot(g, [37, 1, 36]);
  G.shoot(b, [34, 6, 24]);
  G.shoot(w, [40, 2, 28]);
  G.step(1 / 60);
  return G.snap({ at: eye, yaw, pitch, fov: 82 });
};

const DO = {
  async mechs() {
    await stage('tower');
    for (const suit of MECHS) {
      const shots = [];
      for (const angle of [0, 35, 90, 180])
        shots.push([`${suit} ${angle}`, png(await p.evaluate(async ([suit, at, angle]) => {
          G.clear();
          G.add(suit, at, 0, { own: true });
          return G.snap({ ...G.around(at, angle, 6.6, suit === 'bastion' ? 1.75 : 1.65, 0.35), fov: 36, clip: [660, 30, 600, 1020] });
        }, [suit, SPOT, angle]))]);
      await sheet(p, shots, `${folder}/mech-${suit}.png`, 4, 600);
    }
  },
  async guns() {
    await stage('tower');
    for (const suit of MECHS) {
      const shots = [];
      // Straight at the weapon: from the side, ahead of it, above and behind
      for (const [name, angle, up] of [['side', 90, 0.1], ['front', 48, 0.35], ['behind', 152, 0.7], ['left', -62, 0.5]])
        shots.push([`${suit} ${name}`, png(await p.evaluate(async ([suit, at, angle, up]) => {
          G.clear();
          const f = G.add(suit, at, 0, { own: true });
          f.holder.updateMatrixWorld(true);
          const g = f.avatar.userData.rig.bones.gun.getWorldPosition(G.v(0, 0, 0)).toArray();
          g[2] -= 0.15;
          return G.snap({ ...G.around(g, angle, 3, 0, up), fov: 32, clip: [510, 200, 900, 680] });
        }, [suit, SPOT, angle, up]))]);
      await sheet(p, shots, `${folder}/gun-${suit}.png`, 2, 900);
    }
  },
  async behind() {
    await stage('tower');
    const shots = [];
    for (const suit of MECHS)
      shots.push([suit, png(await p.evaluate(async ([suit, at]) => {
        G.clear();
        G.add(suit, at, 0.6, { own: true });
        return G.snap(G.behind(suit, at, 0.6));
      }, [suit, [40, 0, 34]]))]);
    await sheet(p, shots, `${folder}/behind.png`, 2, 960);
  },
  async marine() {
    await stage('tower');
    const shots = [];
    for (const [angle, held] of [[25, 0], [90, 0], [180, 0], [40, 1]])
      shots.push([`marine ${angle} ${held}`, png(await p.evaluate(async ([at, angle, held]) => {
        G.clear();
        G.add('marine', at, 0, { held, own: true });
        return G.snap({ ...G.around(at, angle, 3.9, 0.98, 0.2), fov: 36, clip: [660, 30, 600, 1020] });
      }, [SPOT, angle, held]))]);
    await sheet(p, shots, `${folder}/marine.png`, 4, 600);
  },
  async hands() {
    await p.goto(`${site.url}?dev&offline&kills=50`);
    await ready(p);
    await p.selectOption('#bots', '0');
    await p.click('#go');
    await wait(1200);
    await outside(p);
    await time.hold();
    await p.evaluate(() => (Object.assign(exo.me, { yaw: 0.6, protT: 0 }), exo.me.pos.set(40, 0, 34)));
    const shots = [];
    for (const [what, held, aim, fire] of [['hip', 0, 0, 0], ['aim', 0, 1, 0], ['fire', 0, 0, 1], ['lance', 1, 0, 0], ['lance aim', 1, 1, 0], ['lance fire', 1, 0, 1]]) {
      await p.evaluate((held) => Object.assign(exo.me, { held, ammo: { Carbine: 32, Piercer: 1 }, reloadT: 1, pitch: 0, nextShot: 0 }), held);
      if (aim) await p.mouse.down({ button: 'right' });
      await time.run(900);
      if (fire) await p.mouse.down(), await time.run(held ? 34 : 420);
      shots.push([what, await p.screenshot()]);
      await p.mouse.up();
      await p.mouse.up({ button: 'right' });
      await time.run(1200);
    }
    await sheet(p, shots, `${folder}/hands.png`, 2, 960);
    save('hands-hip', shots[0][1]);
    save('hands-lance', shots[3][1]);
  },
  tower: () => arena('tower'),
  kiln: () => arena('kiln'),
  async fight() {
    await stage('tower');
    for (const [n, eye, yaw, pitch] of [[1, [40, 1.62, 44], 0.18, 0.05], [2, [44, 8, 42], 0.4, -0.3]])
      save(`fight-${n}`, png(await p.evaluate(FIGHT, [eye, yaw, pitch])));
  },
  /** The same busy moment at every step of the graphics, from best looking to fastest. */
  async tiers() {
    await stage('tower');
    const shots = [];
    for (let n = 0; n < 6; n++) {
      await p.evaluate((n) => G.tier(n), n);
      const data = png(await p.evaluate(FIGHT, [[40, 1.62, 44], 0.18, 0.05]));
      save(`tier-${n}`, data);
      shots.push([`step ${n}`, data]);
    }
    await sheet(p, shots, `${folder}/tiers.png`, 2, 960);
  },
  /** Everything that goes off. */
  blasts: () =>
    moments('blasts', [
      ['rocket', 'G.fx.explosion(G.v(36,.4,33),5.5,0)', BURST, { far: 14 }],
      ['missile', 'G.fx.explosion(G.v(36,.4,33),2.8,1)', BURST],
      ['grenade', 'G.fx.explosion(G.v(36,.1,33),4.5,2)', BURST, { far: 12 }],
      ['in the air', 'G.fx.explosion(G.v(36,5,33),5.5,0)', BURST, { far: 14, high: 4 }],
      ['lift charge', 'G.fx.explosion(G.v(36,.4,33),6,3)', BURST, { far: 14 }],
      ['drone', "G.fx.explosion(G.v(36,3,33),2.5,'drone')", BURST],
      ['slam', "G.add('bastion',[36,0,33],2.6),G.fx.explosion(G.v(36,.15,33),2.6,'drone')", BURST, { far: 12 }],
      ['suit drop', 'G.fx.suitDrop(G.v(36,0,33),0x35b8ff)', BURST, { far: 12 }],
      ['suit break', 'G.fx.suitBreak(G.v(36,0,33),0xff8a3d)', BURST, { far: 11 }],
      ['death', 'G.fx.death(G.v(36,0,33))', BURST],
    ], 4),
  /** Weapons going off, and where the shots land. */
  shots: () =>
    moments('shots', [
      ...MECHS.map((s) => [`${s} fires`, `G.shoot(G.add('${s}',[36,0,33],-1.9),[62,3,25])`, [0.016, 0.05], { far: 5 }]),
      ['wraith slug', "(f=>{G.shoot(f,[62,3,25],G.SLUG)})(G.add('wraith',[36,0,33],-1.9,{act:'slug'}))", [0.016, 0.09], { far: 9 }],
      ['marine fires', "G.shoot(G.add('marine',[36,0,33],-1.9),[62,3,25])", [0.016, 0.05], { far: 4 }],
      ['wall hits', "(f=>{for(let i=0;i<4;i++)G.shoot(f,[45+i*.7,1.6+i*.35,10])})(G.add('kestrel',[45,0,38],0))", [0.02, 0.1, 0.2, 1.5], { wall: WALL }],
      ['heavy wall hits', "(f=>{for(let i=0;i<4;i++)G.shoot(f,[45+i*.7,1.6+i*.35,10])})(G.add('bastion',[45,0,38],0))", [0.02, 0.1, 0.2, 1.5], { wall: WALL }],
      ['fighter hit', "(f=>{G.add('marine',[36,0,33],2.6);G.hit(f,[36,1.2,33])})(G.add('kestrel',[40,0,44],.35))", [0.016, 0.1], { far: 6 }],
      ['shield hit', "(f=>{G.add('bastion',[36,0,33],2.6,{fort:true});G.step(.8);G.hit(f,[36,1.6,33])})(G.add('kestrel',[40,0,44],.35))", [0.016, 0.1, 0.25, 0.4], { far: 9 }],
    ], 4),
  /** Every ability and move of every suit. */
  powers: () =>
    moments('powers', [
      ['fortify', "(f=>{G.step(.02);G.set(f,{fort:true})})(G.add('bastion',[36,0,33],2.6))", [0.06, 0.16, 0.5, 1.5], { far: 9 }],
      ['fortify ends', "(f=>{G.set(f,{fort:true});G.step(1);G.set(f,{fort:false})})(G.add('bastion',[36,0,33],2.6))", [0.05, 0.15], { far: 9 }],
      ['overdrive', "(f=>{G.set(f,{over:true})})(G.add('kestrel',[36,0,33],2.6))", [0.05, 0.6], { far: 8 }],
      ['overdrive flight', "(f=>{G.set(f,{over:true,vel:[-24,0,0]});G.step(.5)})(G.add('kestrel',[48,4,33],1.57,{air:true,move:'cruise',thrust:true,vel:[-24,0,0]}))", [0.02], { far: 11, high: 3 }],
      ['cloak', "(f=>{G.set(f,{cloaked:true})})(G.add('wraith',[36,0,33],2.6))", [0.04, 0.14, 0.26], { far: 8 }],
      ['cloak ends', "(f=>{G.set(f,{cloaked:true});G.step(1);G.set(f,{cloaked:false})})(G.add('wraith',[36,0,33],2.6))", [0.08], { far: 8 }],
      ['dead weight', "G.add('gyre',[36,0,33],2.6,{act:'field'}),G.add('marine',[39,0,36],1),G.field([36,0,33])", [0.06, 0.3, 1.2, 3], { far: 17 }],
      ...MECHS.map((s) => [`${s} dash`, `(f=>{G.set(f,{move:'dash',vel:[-26,0,3]})})(G.add('${s}',[39,0,32.6],1.7))`, [0.05, 0.16], { far: 10 }]),
      ...['kestrel', 'bastion', 'wraith', 'gyre'].map((s) => [`${s} flies`, `(f=>{G.set(f,{vel:[-22,0,0]});G.step(.5)})(G.add('${s}',[47,4,33],1.57,{air:true,move:'cruise',thrust:true,vel:[-22,0,0]}))`, [0.02], { far: 11, high: 3 }]),
      ['takeoff', "(f=>{G.set(f,{move:'takeoff',vel:[0,7,0]})})(G.add('bastion',[36,0,33],2.6,{thrust:true}))", [0.05, 0.2], { far: 11 }],
      ['air jump', "(f=>{G.fx.airJump(G.v(36,1.5,33),0x6b7a5a)})(G.add('marine',[36,1.5,33],2.6,{air:true,move:'doubleJump'}))", [0.05, 0.16], { far: 7 }],
    ], 4),
  /** Projectiles on their way, and launch pads. */
  flying: () =>
    moments('flying', [
      ...['rocket', 'missile', 'grenade', 'lift charge'].map((n, k) => [n, `G.rocket(${k},[45,1.6,34],[25,${k > 1 ? 9 : 4},31]),G.step(.016)`, [k > 1 ? 0.3 : 0.14, k > 1 ? 0.42 : 0.2], { far: 11, high: 2 }]),
      ['pad at rest', '0', [0.4, 0.8], { pad: 0 }],
      ['pad', 'G.pad(0)', [0.04, 0.12, 0.24, 0.4], { pad: 0 }],
    ], 4),
  async menu() {
    const shots = [];
    await p.goto(`${site.url}?dev`);
    await p.waitForSelector('[data-do=solo]', { state: 'visible' });
    await wait(1500);
    shots.push(['main', await p.screenshot()]);
    save('menu-main', shots[0][1]);
    await p.click('[data-do=solo]');
    await ready(p);
    shots.push(['setup', await p.screenshot()]);
    await p.selectOption('#bots', '4');
    await p.click('#go');
    await wait(1500);
    shots.push(['hud on foot', await p.screenshot()]);
    save('hud-foot', shots[2][1]);
    await outside(p);
    await p.keyboard.press('Digit2');
    await wait(2600);
    await p.evaluate(() => Object.assign(exo.me, { armor: 170, energy: 60 }));
    await wait(60);
    shots.push(['hud in a suit', await p.screenshot()]);
    save('hud-suit', shots[3][1]);
    await sheet(p, shots, `${folder}/menu.png`, 2, 960);
  },
};

const BURST = [0.03, 0.12, 0.25, 0.45];

/** One picture per moment: [name, what happens, seconds after it, where the camera is]. Each is kept at full size too. */
async function moments(sheetName, list, columns) {
  await stage('tower');
  mkdirSync(`${folder}/${sheetName}`, { recursive: true });
  const shots = [];
  for (const [name, code, times, view = {}] of list) {
    // The camera has to be there first: sound words choose their place by it
    const cam = await p.evaluate(async ([code, { far = 9, high = 0, at, look, pad, wall }, [x, , z]]) => {
      G.clear();
      if (pad !== undefined) {
        look = G.pads()[pad];
        at = [look[0] + 6, look[1] + 3, look[2] + 6];
        look = [look[0], look[1] + 1.5, look[2]];
      }
      if (wall) {
        const [z] = G.wallAt(wall);
        at = [wall[0] - 1.5, wall[1] + 0.2, z + 3];
        look = [wall[0] + 0.6, wall[1], z];
      }
      far *= 0.62;
      const cam = { at: at ?? [x - far * 0.45, high + 1.7 + far * 0.12, z + far * 0.9], look: look ?? [x, high + 1.5, z], fov: 60 };
      await G.snap(cam);
      (0, eval)(code);
      return cam;
    }, [code, view, SPOT]);
    let was = 0;
    for (const t of times) {
      const [data, small] = (await p.evaluate(async ([cam, gap]) => (G.step(gap), [await G.snap(cam), G.thumb()]), [cam, t - was])).map(png);
      save(`${sheetName}/${name.replaceAll(' ', '-')}-${t}`, data);
      shots.push([`${name} ${t}`, small]);
      was = t;
    }
  }
  await sheet(p, shots, `${folder}/${sheetName}.png`, columns, 480);
}

async function arena(map) {
  await stage(map);
  const shots = [];
  let n = 0;
  for (const [at, yaw, pitch] of VIEWS[map]) {
    const data = png(await p.evaluate(([at, yaw, pitch]) => G.snap({ at, yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180, fov: 82 }), [at, yaw, pitch]));
    save(`${map}-${++n}`, data);
    shots.push([`${map} ${n}`, data]);
  }
  for (let i = 0; i < shots.length; i += 6) await sheet(p, shots.slice(i, i + 6), `${folder}/${map}-sheet${i / 6 + 1}.png`, 2, 960);
}

for (const g of groups) {
  try {
    const t = Date.now();
    await DO[g]();
    console.log(g, `${((Date.now() - t) / 1000).toFixed(1)}s`);
  } catch (e) {
    console.log('FAILED', g, e.message.slice(0, 600));
    process.exitCode = 1;
  }
}
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
