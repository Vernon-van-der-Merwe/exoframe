// Runs inside the game page for heist-figures.mjs: puts spies and guards in front of the game's own camera and picture.
import * as THREE from 'three';
import { Figure } from '/src/heist/figures.ts';
import * as gun from '/src/heist/gun.ts';
import { newFighter } from '/src/heist/rules.ts';
import { camera, canvas, fx, render, renderer, scene } from '/src/scene.ts';
import { S } from '/src/state.ts';

gun.rifle.visible = false;
// The game stands still from here on
window.requestAnimationFrame = () => 0;
// One frame of it may still be on its way, and would move the camera
await new Promise((r) => setTimeout(r, 300));
// Far from the building, on a floor of its own
const HOME = [300, 0, 300];
const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2c3440 }));
ground.position.set(...HOME);
scene.add(ground);
const RED = 0xff7a4d;
const BLUE = 0x4cc9f0;
const cast = [];
const props = [];
const box = (w, h, d, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0x6d7887, emissive: 0x39414c }));
  m.position.set(HOME[0] + x, y, HOME[2] + z);
  scene.add(m);
  props.push(m);
  return m;
};
const clear = () => {
  for (const c of cast.splice(0)) c.fig.dispose();
  for (const m of props.splice(0)) scene.remove(m), m.geometry.dispose(), m.material.dispose();
};
const add = (guard, more = {}, tint = guard ? RED : BLUE) => {
  const fig = new Figure(guard, tint);
  const f = newFighter(guard ? 2 : 0);
  f.pos.set(...HOME);
  Object.assign(f, { torch: false, ...more });
  const c = { fig, f, guard, down: false, light: 0.75, k: 1, least: 0.05, run: () => {}, t: 0 };
  const { poser } = fig;
  const pose = poser.pose.bind(poser);
  poser.pose = (a, f, doing, ...rest) => pose(a, f, { ...doing, tight: !!c.tight }, ...rest);
  cast.push(c);
  return c;
};
const step = (dt) => {
  S.now += dt;
  for (const c of cast) {
    c.t += dt;
    c.run(c.t, c.f, c, dt);
    const { f } = c;
    f.look = c.look ?? f.yaw;
    if (!c.fixed) f.pos.addScaledVector(f.vel, dt);
    c.fig.show(f, c.light, c.k, c.least, c.down, dt);
  }
};
const go = (secs) => {
  for (let left = secs; left > 1e-6; left -= 1 / 60) step(Math.min(left, 1 / 60));
};
/** One picture into a place on a sheet: `w` by `h` from the middle of the screen. */
const snap = async (ctx, x, y, w, h, W = w, H = h) => {
  for (let i = 0; i < 400; i++) {
    const was = renderer.info.render.frame;
    fx.shake = 0;
    camera.updateMatrixWorld();
    render();
    if (renderer.info.render.frame !== was) return void ctx.drawImage(canvas, (canvas.width - W) / 2, (canvas.height - H) / 2, W, H, x, y, w, h);
    await new Promise((r) => setTimeout(r, 4));
  }
  throw new Error('nothing was drawn');
};
const view = (f, { angle = 90, distance = 6.6, up = 0.12, height = 0.95, fov = 30 }) => {
  const a = (angle * Math.PI) / 180;
  // Seen from the front at 0: they face along their own -z
  const x = Math.sin(a) * Math.cos(up) * distance;
  const z = -Math.cos(a) * Math.cos(up) * distance;
  const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
  const at = new THREE.Vector3(f.pos.x, f.pos.y + height, f.pos.z);
  camera.position.set(at.x + x * c + z * s, at.y + Math.sin(up) * distance, at.z - x * s + z * c);
  camera.lookAt(at);
  if (camera.fov !== fov) (camera.fov = fov), camera.updateProjectionMatrix();
};
const sheet = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};
const label = (ctx, text, x, y) => ((ctx.font = '14px sans-serif'), (ctx.fillStyle = '#fff'), ctx.fillText(text, x + 6, y + 17));

const ahead = (f, v, up = 0) => f.vel.set(-Math.sin(f.yaw) * v, up, -Math.cos(f.yaw) * v);
const from = (z) => ({ z });
/** at: seconds worth a picture. run is called every frame. set puts things around them. */
const M = {
  stand: { at: [0.6, 1.6], run: () => {} },
  walk: { ...from(6), at: [1, 1.12, 1.24, 1.36, 1.48], run: (t, f) => ahead(f, 3.9) },
  run: { ...from(12), at: [1, 1.08, 1.16, 1.24, 1.32], run: (t, f) => ahead(f, 7) },
  turnrun: { ...from(8), at: [1, 1.1, 1.2, 1.35, 1.5], run: (t, f, c, dt) => ((f.yaw += (t > 0.9 && t < 1.5 ? 3 : 0) * dt), ahead(f, 7)) },
  start: { ...from(4), at: [0.3, 0.36, 0.44, 0.54, 0.7, 1], run: (t, f) => ahead(f, t > 0.3 ? 7 : 0) },
  crouch: { at: [0.6, 1.6], run: (t, f) => (f.low = true) },
  sneak: { ...from(6), at: [1, 1.13, 1.26, 1.39, 1.52, 1.65], run: (t, f) => ((f.low = true), ahead(f, 2.5)) },
  creep: { ...from(3), at: [1, 1.2, 1.4, 1.6], run: (t, f) => ((f.low = true), ahead(f, 1.2)) },
  jump: { ...from(8), at: [0.5, 0.58, 0.7, 0.85, 1, 1.12, 1.2, 1.3], run: (t, f, c, dt) => { ahead(f, 5, f.vel.y); hop(c, t, 0.5, 8, dt); } },
  crawl: { ...from(4), height: 0.4, at: [1, 1.12, 1.24, 1.36], run: (t, f, c) => ((c.tight = true), (f.low = true), ahead(f, 2.2)) },
  pipe: { at: [1, 1.1, 1.2, 1.3, 1.4], run: (t, f) => ((f.how = 'climb'), f.vel.set(0, 3, 0)), set: () => box(0.14, 12, 0.14, 0, 6, -0.46), start: -1 },
  hang: { ...from(3), at: [1, 1.12, 1.24, 1.36, 1.48], y: 1.4, height: 0.4, run: (t, f) => ((f.how = 'hang'), (f.low = true), ahead(f, 2)), set: () => box(0.4, 0.3, 14, 0, 1.4 + 1.15 + 0.15, 0) },
  hangstill: { at: [0.6, 1.6], y: 1.4, height: 0.4, run: (t, f) => ((f.how = 'hang'), (f.low = true)), set: () => box(0.4, 0.3, 14, 0, 1.4 + 1.15 + 0.15, 0) },
  hold: { at: [0.1, 0.3, 0.55, 0.75, 0.9, 1.05], y: 0.75, z: 0.72, height: 0.6, distance: 7.5, run: (t, f, c) => {
    f.how = 'hold';
    if (!c.other) (c.other = add(true)), (c.other.fig.held = true), (f.on = 2);
  } },
  wallLeft: { ...from(8), at: [1, 1.08, 1.16, 1.24, 1.32], y: 1, run: (t, f) => ((f.stunt = 'wallLeft'), ahead(f, 7)), set: () => box(0.3, 4, 24, -0.5, 2, 0) },
  wallRight: { ...from(8), at: [1, 1.16], y: 1, run: (t, f) => ((f.stunt = 'wallRight'), ahead(f, 7)), set: () => box(0.3, 4, 24, 0.5, 2, 0) },
  wallKick: { ...from(5), at: [0.5, 0.56, 0.64, 0.75], y: 0.8, run: (t, f) => ((f.stunt = t > 0.5 ? 'wallKick' : 'wallLeft'), ahead(f, 5, t > 0.5 ? 3 : 0)) },
  climb: { angles: [90, 180, 145], at: [0.3, 0.38, 0.46, 0.54], run: (t, f) => ((f.stunt = 'climb'), f.vel.set(0, 5, 0)), set: () => box(4, 9, 0.3, 0, 4.5, -0.52), start: -1 },
  mantle: { ...from(2), at: [0.32, 0.4, 0.5, 0.6], y: 0, run: (t, f) => ((f.stunt = t > 0.3 ? 'mantle' : 'climb'), ahead(f, t > 0.3 ? 2 : 0, 2)) },
  vault: { ...from(6), at: [0.5, 0.58, 0.66, 0.74, 0.84, 0.95], run: (t, f, c) => {
    const on = t > 0.5 && t < 0.88;
    ahead(f, 6);
    f.pos.y = on ? Math.sin(((t - 0.5) / 0.38) * Math.PI) * 0.95 : 0;
    f.stunt = on ? 'vault' : 'none';
    if (!c.box) c.box = box(1.6, 0.95, 0.4, 0, 0.47, 6 - 6 * 0.69);
  } },
  roll: { ...from(6), at: [0.5, 0.56, 0.62, 0.68, 0.74, 0.8, 0.86, 0.92, 1.02], run: (t, f) => ((f.stunt = t > 0.5 && t < 0.95 ? 'roll' : 'none'), ahead(f, 6)) },
  leap: { ...from(8), at: [0.5, 0.6, 0.7, 0.85, 1, 1.1], run: (t, f, c, dt) => { ahead(f, 7, f.vel.y); hop(c, t, 0.5, 7, dt); f.stunt = f.pos.y > 0 ? 'leap' : 'none'; } },
  zip: { ...from(8), at: [0.6, 1, 1.4], y: 1.2, run: (t, f) => ((f.stunt = 'zip'), ahead(f, 7)), set: () => box(0.03, 0.03, 40, 0, 1.2 + 2.02, 0) },
  balance: { ...from(4), at: [0.8, 1, 1.2, 1.4], y: 1, run: (t, f) => ((f.stunt = 'balance'), ahead(f, 2.2)), set: () => box(0.4, 0.3, 16, 0, 0.84, 0) },
  slide: { ...from(6), at: [0.5, 0.6, 0.75, 0.95, 1.05, 1.2], run: (t, f) => ((f.stunt = t > 0.5 && t < 1 ? 'slide' : 'none'), (f.low = f.stunt === 'slide'), ahead(f, 7)) },
  gstand: { guard: true, at: [0.6, 1.6], run: () => {} },
  gwalk: { ...from(6), guard: true, at: [1, 1.14, 1.28, 1.42, 1.56], run: (t, f) => ahead(f, 4) },
  grun: { ...from(9), guard: true, at: [1, 1.1, 1.2, 1.3, 1.4], run: (t, f) => ahead(f, 5.8) },
  gside: { guard: true, at: [1, 1.2, 1.4], run: (t, f) => f.vel.set(3.5 * Math.cos(f.yaw), 0, -3.5 * Math.sin(f.yaw)) },
  gturn: { guard: true, at: [0.4, 0.5, 0.6, 0.75, 1, 1.3], still: true, run: (t, f, c, dt) => (f.yaw += (t > 0.4 && t < 0.8 ? 4 : 0) * dt) },
  gup: { guard: true, at: [0.6], run: (t, f) => (f.pitch = 0.6) },
  gdown: { guard: true, at: [0.6], run: (t, f) => (f.pitch = -0.7) },
  gout: { guard: true, at: [0.4, 0.5, 0.62, 0.8, 1.1, 2], run: (t, f, c) => (c.down = t > 0.4) },
};
const hop = (c, t, at, speed, dt) => {
  const { f } = c;
  if (t >= at && !c.gone) (c.gone = true), (f.vel.y = speed);
  else if (f.pos.y > 0 || f.vel.y > 0) f.vel.y -= 24 * dt;
  if (f.pos.y + f.vel.y * dt < 0) (f.vel.y = 0), (f.pos.y = 0);
};
const begin = (name, o = {}) => {
  const m = M[name];
  clear();
  m.set?.();
  const c = add(!!m.guard, {});
  c.f.pos.set(HOME[0], m.y ?? 0, HOME[2] + (m.z ?? 0));
  if (m.start) c.f.pos.y = 0;
  Object.assign(c, { run: m.run, light: o.light ?? 0.75, k: o.k ?? 1, least: o.least ?? 0.05 });
  if (o.torch) c.f.torch = true;
  return c;
};
const all = {
  names: Object.keys(M),
  guards: Object.keys(M).filter((n) => M[n].guard),
  /** One motion: a column for every moment, a row for every side. */
  async strip(name, o = {}) {
    const m = M[name];
    const angles = o.angle === undefined ? (m.angles ?? [90, 180, 30]) : [o.angle].flat();
    const at = o.at ? [o.at].flat() : m.at;
    const [w, h] = m.guard || name === 'hold' ? [360, 460] : [300, 380];
    const [c, ctx] = sheet(w * at.length, h * angles.length);
    const me = begin(name, o);
    let t = 0;
    for (const [i, time] of at.entries()) {
      go(time - t);
      t = time;
      for (const [k, angle] of angles.entries()) {
        view(me.f, { distance: m.distance ?? (m.guard ? 7.5 : 6.6), height: m.height ?? (m.guard ? 1.25 : 0.9), ...o, angle });
        await snap(ctx, i * w, k * h, w, h);
        label(ctx, `${name} ${time}`, i * w, k * h);
      }
    }
    clear();
    return c.toDataURL('image/png');
  },
  async sides(o = {}) {
    const angles = [0, 45, 90, 180, 215];
    const [c, ctx] = sheet(angles.length * 380, 1100);
    for (const [row, name] of ['stand', 'gstand'].entries()) {
      const me = begin(name, o);
      go(1);
      for (const [i, angle] of angles.entries()) {
        view(me.f, { distance: row ? 5.4 : 4, height: row ? 1.25 : 0.93, up: o.up ?? 0.1, angle });
        await snap(ctx, i * 380, row * 550, 380, 550, 445, 644);
      }
    }
    clear();
    return c.toDataURL('image/png');
  },
  /** Both together, facing the camera and away from it, at the distances that count. */
  async far(o = {}) {
    const [c, ctx] = sheet(1280, 1080);
    for (const [row, away] of [5, 15].entries()) for (const [col, turned] of [0, 1].entries()) {
      clear();
      const yaw = turned ? 0 : Math.PI;
      const [a, b] = [add(false, { yaw }), add(true, { yaw })];
      a.f.pos.set(HOME[0] - 0.9, 0, HOME[2]);
      b.f.pos.set(HOME[0] + 0.9, 0, HOME[2]);
      for (const x of [a, b]) x.light = o.light ?? 0.6;
      a.run = (t, f) => (f.low = turned > 0);
      go(1);
      camera.position.set(HOME[0], 1.7, HOME[2] + away);
      camera.rotation.set(-0.04, 0, 0);
      camera.fov = 70;
      camera.updateProjectionMatrix();
      await snap(ctx, col * 640, row * 540, 640, 540, away > 9 ? 640 / 2 : 640, away > 9 ? 270 : 540);
      label(ctx, `${away} m${away > 9 ? ', twice as large' : ''}`, col * 640, row * 540);
    }
    clear();
    return c.toDataURL('image/png');
  },
  /** How plain a spy is on a guard's screen, from not at all to in full, and the same place without them. */
  async dark(o = {}) {
    const ks = [0, 0.05, 0.15, 0.3, 0.5, 0.72, 0.75, 1];
    const motions = ['stand', 'run', 'sneak'];
    const [c, ctx] = sheet(ks.length * 240, 330 * motions.length);
    const out = [];
    for (const [row, name] of motions.entries()) {
      let bare;
      for (const [i, k] of ks.entries()) {
        const me = begin(name, { least: 0.04, light: o.light ?? 0.05 + k * 0.4, k });
        go(1.1);
        view(me.f, { distance: 6.6, angle: 60, height: 0.9 });
        await snap(ctx, i * 240, row * 330, 240, 330, 288, 396);
        const { data } = ctx.getImageData(i * 240, row * 330, 240, 330);
        bare ??= data;
        let most = 0;
        let sum = 0;
        for (let n = 0; n < data.length; n += 4) {
          const d = Math.max(Math.abs(data[n] - bare[n]), Math.abs(data[n + 1] - bare[n + 1]), Math.abs(data[n + 2] - bare[n + 2]));
          most = Math.max(most, d);
          sum += d;
        }
        out.push({ motion: name, k, most, mean: +((sum / data.length) * 4).toFixed(2) });
        label(ctx, `${name} k ${k}`, i * 240, row * 330);
      }
    }
    clear();
    return [c.toDataURL('image/png'), out];
  },
  async gun(o = {}) {
    const { rifle } = gun;
    const { lightRifle } = gun;
    const shots = [[0.6, 0, 0], [0.15, 0, 0], [0.6, 1, 0], [0.6, 0, 0.6]];
    const [c, ctx] = sheet(1280, 720);
    clear();
    rifle.visible = true;
    for (const [i, [light, zoom, busy]] of shots.entries()) {
      camera.position.set(-10, 2.2, 7);
      camera.rotation.set(-0.02, 0, 0);
      camera.fov = 66 - zoom * 24;
      camera.updateProjectionMatrix();
      rifle.position.set(0.17 * (1 - zoom), -0.15 + zoom * 0.045 - busy * 0.09, -0.3);
      rifle.rotation.set(-busy * 0.6, busy * 0.5, 0);
      const lit = 0.06 + light * 0.55;
      if (o.new !== false && lightRifle) lightRifle(lit);
      else for (const m of rifle.children) m.material.emissiveIntensity = lit;
      await snap(ctx, (i % 2) * 640, (i >> 1) * 360, 640, 360, 1280, 720);
    }
    rifle.visible = false;
    return c.toDataURL('image/png');
  },
  cost() {
    const count = (guard) => {
      clear();
      const c = add(guard);
      go(0.1);
      let n = 0;
      c.fig.holder.traverse((o) => o.isMesh && (n += (o.geometry.index ?? o.geometry.attributes.position).count / 3));
      return n;
    };
    const out = { spy: count(false), guard: count(true) };
    clear();
    const all = [add(false), add(false), add(true), add(true)];
    for (const c of all) c.run = (t, f) => ahead(f, 5 * Math.cos(t));
    go(1);
    const t = performance.now();
    go(20);
    out.msForFour = +((performance.now() - t) / 1200).toFixed(3);
    clear();
    return out;
  },
};
export default all;
