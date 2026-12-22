/** The weapons suits carry: their shapes, and what moves and glows on them as they fire, reload and heat up. */
import * as THREE from 'three';
import { BRASS, DARK, fine, STEEL, WHITE } from './armour.ts';
import { ball, barrel, block, chip, hoop, plate, type Body, type Rig, type V3 } from './rig.ts';
import type { Reloading } from './reloads.ts';

type Extra = (r: Rig, dt: number, load: Reloading) => void;
/** Turns an outline drawn as (backwards, up) into a plate standing along the gun. */
const along = (points: [number, number][], thick: number) => plate(points, thick).rotateY(-Math.PI / 2);
/** A block lying down, so that its `top` is the front end. */
const lying = (w: number, len: number, tall: number, flare: [number, number], bevel: number) => block(w, len, tall, { top: flare, bevel }).rotateX(-Math.PI / 2);
const moving = { loose: true };
/** Fades after a shot. */
const since = (r: Rig, rate: number) => Math.exp(-r.calm * rate);

/** Pulse repeater: two long rails that part like a tuning fork, with a row of lit cells running up between them. */
export function repeater(b: Body, tint: number, c: number): Extra {
  const lit = 0x8fe9ff;
  const [x, y] = [0.37, 1.25];
  b.piece('gun', 'aim', [x, y, -0.3], 0.55, 0, [0.7, -0.2, -1]);
  // Receiver: dark core in two painted shells, with a gauge the pilot reads from behind
  b.add('gun', block(0.075, 0.13, 0.36, { bevel: 0.018 }), DARK, [x, y - 0.005, -0.2]);
  for (const s of [1, -1]) b.add('gun', block(0.028, 0.105, 0.27, { top: [1, 0.8], bevel: 0.01, marks: { right: ['K7', 0.07, 0.05], left: ['K7', 0.07, -0.05] } }), c, [x + s * 0.045, y + 0.01, -0.2], [0, 0, s * 0.08]);
  b.add('gun', block(0.075, 0.035, 0.42, { top: [0.7, 0.92], bevel: 0.012 }), WHITE, [x, y + 0.077, -0.26]);
  b.add('gun', block(0.1, 0.15, 0.045, { top: [0.8, 1], bevel: 0.016 }), STEEL, [x, y + 0.005, -0.015]);
  for (const i of [0, 1, 2]) b.add('gun', chip(0.054 - i * 0.008, 0.02, 0.012), lit, [x, y - 0.035 + i * 0.036, 0.011], [0, 0, 0], true);
  b.add('gun', block(0.04, 0.13, 0.055, { bevel: 0.012 }), DARK, [x, y - 0.1, -0.15], [-0.3, 0, 0]);
  // Swept sight fin, the highest point of the gun
  b.add('gun', along([[-0.13, 0], [0.05, 0], [0.09, 0.085], [0.03, 0.08]], 0.022), tint, [x, y + 0.088, -0.22]);
  // Cooling fins down both sides
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) b.add('gun', fine(block(0.05, 0.075, 0.013, { top: [0.7, 1], bevel: 0.004 })), STEEL, [x + s * 0.068, y + 0.012, -0.36 + i * -0.032], [0.2, 0, s * -0.12]);
  // The rails kick back together
  b.joint('rails', 'gun', [x, y, -0.4], moving);
  for (const s of [1, -1]) {
    b.add('rails', block(0.026, 0.03, 0.46, { bevel: 0.007 }), WHITE, [x + s * 0.046, y + 0.052, -0.62]);
    b.add('rails', block(0.022, 0.026, 0.46, { bevel: 0.006 }), STEEL, [x + s * 0.046, y - 0.026, -0.62]);
    b.add('rails', lying(0.028, 0.24, 0.115, [0.7, 0.4], 0.009), c, [x + s * 0.068, y + 0.013, -0.93], [0, s * -0.2, 0]);
    b.add('rails', chip(0.006, 0.05, 0.15), lit, [x + s * 0.052, y + 0.013, -0.94], [0, s * -0.2, 0], true);
    for (const z of [-0.43, -0.6, -0.77]) b.add('rails', fine(block(0.034, 0.108, 0.03, { bevel: 0.007 })), DARK, [x + s * 0.046, y + 0.013, z]);
  }
  // The cells light up one after the other towards the muzzle
  for (let i = 0; i < 6; i++) {
    const n = 'cell' + (i % 3);
    if (i < 3) b.joint(n, 'rails', [x, y, -0.5], moving);
    b.add(n, barrel(0.026, 0.03, 0.056, 8), lit, [x, y + 0.013, -0.44 - i * 0.076], [0, 0, 0], true);
  }
  b.joint('muzzle', 'rails', [x, y + 0.012, -1.04]);
  // A power cell, pushed up into the grip
  b.joint('mag', 'gun', [x, y - 0.09, -0.27], moving);
  b.add('mag', block(0.062, 0.16, 0.1, { top: [0.88, 0.9], bevel: 0.015 }), WHITE, [x, y - 0.115, -0.27], [0.12, 0, 0]);
  b.add('mag', chip(0.068, 0.085, 0.05), lit, [x, y - 0.12, -0.27], [0.12, 0, 0], true);
  b.add('mag', fine(block(0.07, 0.025, 0.108, { bevel: 0.008 })), DARK, [x, y - 0.19, -0.279], [0.12, 0, 0]);
  return (r) => {
    const firing = Math.max(since(r, 2.5), r.w.over);
    r.bones.rails.position.copy(r.rest.rails).z += Math.min(r.recoil, 1.6) * 0.07;
    for (let i = 0; i < 3; i++) r.aux['litcell' + i] = 0.55 + firing * 2.6 * Math.max(0, Math.sin(r.at * 26 - i * 2.1)) + 0.25 * Math.max(0, Math.sin(r.at * 2.5 - i * 0.8));
    r.aux.hotrails = r.w.over * 0.25;
  };
}

/** Autocannon: six turning barrels in a heavy housing, fed from a shell drum as big as a wheel. */
export function autocannon(b: Body, tint: number, c: number, deep: number): Extra {
  const ember = 0xffa040;
  const [x, y] = [0.42, 1.14];
  b.piece('gun', 'aim', [x, y, -0.3], 0.55, 0, [0.8, -0.2, -1]);
  b.add('gun', barrel(0.115, 0.125, 0.07, 12), DARK, [x, y, -0.13]);
  b.add('gun', block(0.21, 0.2, 0.3, { top: [0.86, 0.94], bevel: 0.034, marks: { right: ['B4', 0.14, 0, 0.01], top: ['hazard', 0.13, 0, 0.05] } }), c, [x, y, -0.3]);
  b.add('gun', block(0.225, 0.045, 0.2, { bevel: 0.012 }), deep, [x, y - 0.045, -0.29]);
  // Carrying rail on top, with a sight in the pilot's own colour
  for (const z of [-0.2, -0.42]) b.add('gun', fine(block(0.026, 0.07, 0.026, { bevel: 0.006 })), STEEL, [x, y + 0.125, z]);
  b.add('gun', block(0.034, 0.028, 0.32, { bevel: 0.009 }), DARK, [x, y + 0.165, -0.31]);
  b.add('gun', block(0.05, 0.05, 0.06, { top: [0.8, 0.7], bevel: 0.01 }), tint, [x, y + 0.195, -0.24]);
  // Heat shield over the barrels, with slots
  b.add('gun', block(0.17, 0.035, 0.34, { top: [0.7, 1], bevel: 0.012 }), c, [x, y + 0.112, -0.62]);
  for (let i = 0; i < 4; i++) b.add('gun', chip(0.08, 0.012, 0.03), DARK, [x, y + 0.127, -0.52 - i * 0.065]);
  b.add('gun', barrel(0.115, 0.105, 0.07, 12), DARK, [x, y, -0.485]);
  b.add('gun', barrel(0.118, 0.118, 0.02, 12), ember, [x, y, -0.455], [0, 0, 0], true);
  // Six barrels on a wheel of their own
  b.joint('spin', 'gun', [x, y, -0.5], moving);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const [px, py] = [x + Math.cos(a) * 0.058, y + Math.sin(a) * 0.058];
    b.add('spin', barrel(0.021, 0.021, 0.46, 8), STEEL, [px, py, -0.73]);
    b.add('spin', fine(barrel(0.026, 0.026, 0.05, 8)), DARK, [px, py, -0.95]);
  }
  b.add('spin', barrel(0.022, 0.022, 0.42, 6), DARK, [x, y, -0.7]);
  for (const z of [-0.64, -0.86]) b.add('spin', barrel(0.09, 0.09, 0.03, 14), z < -0.7 ? c : DARK, [x, y, z]);
  b.joint('muzzle', 'gun', [x, y, -1.0]);
  // The shell drum, on the outside where it shows from behind
  const [dx, dy, dz] = [x + 0.175, y - 0.075, -0.3];
  b.joint('mag', 'gun', [dx, dy, dz], moving);
  b.add('mag', barrel(0.145, 0.145, 0.15, 20), deep, [dx, dy, dz]);
  for (const s of [1, -1]) b.add('mag', barrel(0.155, 0.155, 0.026, 20), DARK, [dx, dy, dz + s * 0.07]);
  b.add('mag', barrel(0.05, 0.05, 0.2, 12), STEEL, [dx, dy, dz]);
  b.add('mag', barrel(0.028, 0.028, 0.21, 10), ember, [dx, dy, dz], [0, 0, 0], true);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.add('mag', fine(barrel(0.02, 0.02, 0.19, 7)), BRASS, [dx + Math.cos(a) * 0.1, dy + Math.sin(a) * 0.1, dz]);
  }
  // Belt from the drum into the housing
  const belt: [V3, number][] = [[[x + 0.2, y + 0.085, -0.3], 0.5], [[x + 0.16, y + 0.12, -0.3], 1], [[x + 0.115, y + 0.125, -0.3], 1.5]];
  for (const [at, turn] of belt) b.add('gun', block(0.036, 0.05, 0.1, { bevel: 0.008 }), STEEL, at, [0, 0, turn]);
  launcher(b, tint, c, deep, ember);
  return (r, dt, load) => {
    // Winds up as it fires and runs on for a moment
    const want = since(r, 3) * (load.busy ? 0 : 1);
    r.aux.speed = (r.aux.speed ?? 0) + (want * 34 - (r.aux.speed ?? 0)) * (1 - Math.exp(-(want > 0.4 ? 14 : 2.2) * dt));
    r.aux.wheel = ((r.aux.wheel ?? 0) + r.aux.speed * dt) % (Math.PI * 2);
    r.bones.spin.rotation.z = r.aux.wheel;
    r.bones.spin.position.copy(r.rest.spin).z += Math.min(r.recoil, 1.6) * 0.05;
    r.aux.warm = Math.min(1, Math.max(0, (r.aux.warm ?? 0) + (want > 0.7 ? 0.5 : -0.3) * dt));
    r.aux.hotspin = r.aux.warm * 0.5;
    r.bones.mag.rotation.z = -Math.floor(r.aux.wheel * 1.5) * 0.06;
    // The tube jumps back on its cradle, empty until the next rocket is pushed up
    const gone = r.acts.siege ?? 9;
    r.bones.launch.position.copy(r.rest.launch).z += 0.3 * Math.exp(-gone * 5) * (gone < 9 ? 1 : 0);
    r.bones.launch.rotation.x = 0.22 * Math.exp(-gone * 4);
    const up = THREE.MathUtils.smoothstep(gone, 0.9, 1.5);
    r.bones.rocket.position.copy(r.rest.rocket).z += (1 - up) * 0.5;
    r.bones.rocket.scale.setScalar(gone < 0.9 ? 0.0001 : 1);
    r.aux.hotlaunch = 0.6 * Math.exp(-gone * 2);
  };
}

/** Siege launcher over the left shoulder: one fat rocket, seen from the front, and a wide bell for its blast at the back. */
function launcher(b: Body, tint: number, c: number, deep: number, ember: number) {
  const [x, y] = [-0.38, 1.8];
  b.piece('siege', 'chest', [-0.36, 1.74, 0.04], 0.66, 0.3, [-1, 0.9, 0.4]);
  // Cradle
  b.add('siege', block(0.13, 0.05, 0.26, { bevel: 0.015 }), STEEL, [x, y - 0.13, 0.03]);
  for (const s of [1, -1]) b.add('siege', block(0.028, 0.15, 0.12, { top: [1, 0.6], bevel: 0.009 }), DARK, [x + s * 0.12, y - 0.06, 0.03]);
  b.joint('launch', 'siege', [x, y, 0.05], moving);
  b.add('launch', barrel(0.1, 0.1, 0.56, 16), c, [x, y, 0.02]);
  b.add('launch', barrel(0.125, 0.115, 0.1, 16), DARK, [x, y, -0.27]);
  for (const z of [-0.13, 0.17]) b.add('launch', barrel(0.111, 0.111, 0.035, 16), deep, [x, y, z]);
  b.add('launch', barrel(0.085, 0.135, 0.13, 16), STEEL, [x, y, 0.35]);
  b.add('launch', barrel(0.1, 0.122, 0.012, 16), DARK, [x, y, 0.412]);
  b.add('launch', barrel(0.05, 0.06, 0.016, 14), ember, [x, y, 0.416], [0, 0, 0], true);
  b.add('launch', block(0.12, 0.045, 0.24, { top: [0.8, 0.9], bevel: 0.012, marks: { top: ['warn', 0.09, 0, 0.03] } }), c, [x, y + 0.105, 0.02]);
  b.add('launch', fine(block(0.014, 0.075, 0.18, { bevel: 0.004, marks: { left: ['OSTREN', 0.15] } })), deep, [x - 0.102, y, 0.02]);
  // Sight box beside it, towards the head
  b.add('launch', block(0.07, 0.07, 0.15, { bevel: 0.013 }), DARK, [x + 0.12, y + 0.075, -0.08]);
  b.add('launch', barrel(0.022, 0.022, 0.012, 10), 0xff5a3c, [x + 0.12, y + 0.08, -0.16], [0, 0, 0], true);
  b.add('launch', fine(block(0.074, 0.018, 0.08, { bevel: 0.005 })), tint, [x + 0.12, y + 0.116, -0.06]);
  b.joint('rocket', 'launch', [x, y, -0.3], moving);
  b.add('rocket', barrel(0.05, 0.075, 0.09, 14), WHITE, [x, y, -0.34]);
  b.add('rocket', barrel(0.012, 0.05, 0.085, 14), 0xe8452c, [x, y, -0.427]);
  b.joint('muzzleB', 'launch', [x, y, -0.42]);
}

/** Scattergun: two wide flared barrels that break open over a hooked blade, and one long thin barrel for the slug. */
export function scattergun(b: Body, tint: number, c: number, shell: number, ink: number): Extra {
  const lit = 0xe3c2ff;
  const [x, y] = [0.34, 1.18];
  b.piece('gun', 'aim', [x, y, -0.3], 0.55, 0, [0.7, -0.2, -1]);
  b.add('gun', block(0.15, 0.095, 0.27, { top: [0.72, 0.9], bevel: 0.022 }), shell, [x, y + 0.012, -0.19]);
  b.add('gun', block(0.17, 0.04, 0.2, { bevel: 0.012 }), ink, [x, y - 0.032, -0.2]);
  for (const s of [1, -1]) b.add('gun', along([[-0.13, -0.035], [0.1, -0.03], [0.2, 0.05], [0.02, 0.05]], 0.02), c, [x + s * 0.078, y + 0.012, -0.16]);
  // Two lit slits and a hooked spur at the back
  for (const s of [1, -1]) b.add('gun', chip(0.012, 0.055, 0.012), lit, [x + s * 0.035, y + 0.016, -0.052], [0, 0, s * -0.3], true);
  b.add('gun', along([[-0.06, 0], [0.06, 0], [0.2, 0.09], [0.06, 0.055]], 0.026), tint, [x, y + 0.05, -0.12]);
  b.add('gun', block(0.045, 0.12, 0.055, { bevel: 0.012 }), ink, [x, y - 0.09, -0.16], [-0.3, 0, 0]);
  // The slug barrel runs above and past the others
  b.joint('slug', 'gun', [x, y + 0.085, -0.4], moving);
  b.add('slug', barrel(0.019, 0.024, 0.72, 9), STEEL, [x, y + 0.083, -0.6]);
  b.add('slug', barrel(0.034, 0.03, 0.12, 9), ink, [x, y + 0.083, -0.98]);
  b.add('slug', barrel(0.036, 0.036, 0.014, 9), lit, [x, y + 0.083, -0.925], [0, 0, 0], true);
  b.add('slug', fine(block(0.05, 0.03, 0.14, { bevel: 0.008 })), ink, [x, y + 0.092, -0.32]);
  b.joint('muzzleB', 'slug', [x, y + 0.083, -1.06]);
  // The barrels hinge down to take new shells
  b.joint('mag', 'gun', [x, y - 0.02, -0.33], moving);
  for (const s of [1, -1]) {
    b.add('mag', lying(0.088, 0.4, 0.078, [1.35, 1.1], 0.016), STEEL, [x + s * 0.056, y + 0.012, -0.53], [0, s * -0.07, 0]);
    b.add('mag', lying(0.128, 0.07, 0.1, [1.06, 1.05], 0.014), ink, [x + s * 0.071, y + 0.012, -0.715], [0, s * -0.07, 0]);
    b.add('mag', chip(0.094, 0.05, 0.014), lit, [x + s * 0.073, y + 0.012, -0.748], [0, s * -0.07, 0], true);
    b.add('mag', barrel(0.03, 0.03, 0.03, 10), tint, [x + s * 0.045, y + 0.012, -0.32]);
    b.add('mag', barrel(0.018, 0.018, 0.036, 8), lit, [x + s * 0.045, y + 0.012, -0.317], [0, 0, 0], true);
    for (const z of [-0.45, -0.58]) b.add('mag', chip(0.07, 0.008, 0.028), DARK, [x + s * 0.057, y + 0.054, z]);
  }
  b.add('mag', along([[0, 0.02], [-0.46, 0.012], [-0.6, 0.045], [-0.42, -0.055], [-0.1, -0.05]], 0.022), c, [x, y - 0.055, -0.33]);
  b.joint('muzzle', 'mag', [x, y + 0.012, -0.78]);
  return (r, _dt, load) => {
    r.bones.mag.rotation.x = -1.05 * load.open;
    r.bones.mag.position.copy(r.rest.mag).z += Math.min(r.recoil, 1.6) * 0.07;
    const gone = r.acts.slug ?? 9;
    r.bones.slug.position.copy(r.rest.slug).z += 0.22 * Math.exp(-gone * 6);
    r.aux.litslug = 1 + 3 * Math.exp(-gone * 3);
    r.aux.hotslug = 0.7 * Math.exp(-gone * 2.5);
    r.aux.litmag = 0.5 + 2.8 * since(r, 5) + 1.5 * load.open;
    r.aux.hotmag = 0.35 * since(r, 3);
  };
}

/** Shear cutter: a crescent with a bright edge strung between its horns, and a stubby launcher holding a ball of light. */
export function cutter(b: Body, tint: number, c: number, shell: number, light: number): Extra {
  const [x, y] = [0.38, 1.17];
  b.piece('gun', 'aim', [x, y, -0.3], 0.55, 0, [0.7, -0.2, -1]);
  b.add('gun', barrel(0.07, 0.085, 0.3, 14), shell, [x, y, -0.24]);
  b.add('gun', barrel(0.05, 0.05, 0.34, 12), light, [x, y, -0.24], [0, 0, 0], true);
  b.add('gun', block(0.13, 0.05, 0.24, { top: [0.75, 0.85], bevel: 0.02, marks: { top: ['G2', 0.085, 0, -0.05] } }), c, [x, y + 0.07, -0.26]);
  for (const z of [-0.13, -0.33]) b.add('gun', hoop(0.085, 0.013, 22), z > -0.2 ? tint : c, [x, y, z]);
  // The blade head comes loose, turns over by itself and settles back, charged
  b.joint('mag', 'gun', [x, y, -0.47], moving);
  const R = 0.33;
  const arc = (r: number, up: number, from: number, to: number, n: number) => Array.from({ length: n }, (_, i): [number, number] => {
    const a = from + ((to - from) * i) / (n - 1);
    return [Math.cos(a) * r, Math.sin(a) * r + up];
  });
  const flat = (geo: THREE.BufferGeometry) => geo.rotateX(-Math.PI / 2);
  const mid = -0.71;
  b.add('mag', flat(plate([...arc(R, 0, -Math.PI, 0, 17), ...arc(0.265, 0.05, 0, -Math.PI, 17)], 0.055)), c, [x, y, mid]);
  b.add('mag', flat(plate([...arc(R * 0.8, -0.035, -2.5, -0.64, 11), ...arc(0.2, -0.02, -0.64, -2.5, 11)], 0.085)), shell, [x, y, mid]);
  b.add('mag', flat(hoop(0.268, 0.012, 26, Math.PI).rotateZ(Math.PI)), light, [x, y, mid - 0.05], [0, 0, 0], true);
  b.add('mag', barrel(0.04, 0.05, 0.1, 12), DARK, [x, y, -0.44]);
  for (const s of [1, -1]) {
    b.add('mag', lying(0.05, 0.2, 0.075, [0.55, 0.6], 0.012), shell, [x + s * 0.298, y, mid - 0.09], [0, s * 0.08, 0]);
    b.add('mag', block(0.06, 0.09, 0.07, { bevel: 0.014 }), tint, [x + s * 0.3, y, mid + 0.02]);
    b.add('mag', ball(0.022, 1), light, [x + s * 0.29, y, mid - 0.2], [0, 0, 0], true);
  }
  // The edge itself
  b.joint('edge', 'mag', [x, y, mid - 0.18], moving);
  b.add('edge', chip(0.57, 0.014, 0.014), light, [x, y, mid - 0.18], [0, 0, 0], true);
  b.joint('muzzle', 'gun', [x, y, mid - 0.24]);
  // Lift launcher on top: a cup, three claws, and the ball it throws
  const ly = y + 0.165;
  b.add('gun', barrel(0.062, 0.05, 0.2, 14), DARK, [x, ly, -0.14]);
  b.add('gun', barrel(0.085, 0.066, 0.06, 16), c, [x, ly, -0.255]);
  b.add('gun', hoop(0.083, 0.011, 22), light, [x, ly, -0.287], [0, 0, 0], true);
  b.add('gun', block(0.05, 0.05, 0.12, { bevel: 0.012 }), shell, [x, y + 0.11, -0.16]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    b.add('gun', block(0.022, 0.02, 0.13, { bevel: 0.006 }), shell, [x + Math.cos(a) * 0.082, ly + Math.sin(a) * 0.082, -0.345], [Math.sin(a) * -0.25, Math.cos(a) * 0.25, 0]);
  }
  b.joint('orb', 'gun', [x, ly, -0.345], moving);
  b.add('orb', ball(0.048, 2), light, [x, ly, -0.345], [0, 0, 0], true);
  b.joint('muzzleB', 'gun', [x, ly, -0.42]);
  return (r, _dt, load) => {
    const { mag, edge, orb } = r.bones;
    mag.position.copy(r.rest.mag);
    mag.position.z += Math.min(r.recoil, 1.6) * 0.06 - load.out * 0.45;
    mag.rotation.z = load.out * Math.PI;
    // The edge snaps away with each cut and grows back
    const grown = Math.min(1, r.calm * 4) * (1 - load.busy);
    edge.scale.set(Math.max(0.0001, grown), 1 + 1.5 * since(r, 9), 1 + 1.5 * since(r, 9));
    r.aux.litedge = 0.9 + 0.2 * Math.sin(r.at * 21);
    r.aux.litmag = 0.8 + 2.2 * since(r, 5);
    const thrown = r.acts.lob ?? 9;
    orb.scale.setScalar(Math.max(0.0001, thrown < 0.12 ? 1 : Math.min(1, Math.max(0, (thrown - 0.5) * 1.2))) * (1 + 0.08 * Math.sin(r.at * 5)));
    r.aux.litorb = 1.7 + 0.4 * Math.sin(r.at * 3.1);
  };
}
