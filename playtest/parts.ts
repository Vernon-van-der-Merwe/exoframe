/** Runs inside the game page for parts.mjs: one of everything from src/parts, on an empty lawn. */
import { showArena, renderer } from '/src/scene.ts';
import { cost } from '/src/parts/place.ts';
import type { Build } from '/src/parts/build.ts';
import { drones } from '/src/fighters.ts';
import * as T from '/src/parts/town.ts';
import { ridges, smooth } from '/src/parts/height.ts';
import { LOOK } from '/src/post.ts';
import { settings } from '/src/state.ts';
import { loadMap } from '/src/world.ts';
import { MAPS } from '/src/maps/index.ts';
import type { Box, Built } from '/src/maps/kit.ts';

const built: Built = {
  ground: { gravel: 0xb9a587, slab: 0xb8ab98, grass: 0x6d9040, draw(g) { g.fillStyle = '#f00'; g.fillRect(-90, -90, 180, 180); g.strokeStyle = '#000'; g.lineWidth = 4; g.beginPath(); g.moveTo(-60, 9); g.lineTo(60, 9); g.stroke(); g.fillStyle = '#00f'; g.fillRect(-16, 12, 32, 7); g.fillStyle = '#0f0'; g.fillRect(20, 12, 8, 7); } },
  mood: { lamp: 0.6 },
  outside: {
    sky: { top: 0x2f62a8, mid: 0x8fb6d8, low: 0xf2d8b4, warm: 0xffa050, cloud: 0xffecd2, shade: 0x9aa4c4, cover: 0.6 },
    fog: [0xc4c4c8, 95, 640], rock: 0xa1948c, snow: 90, firs: { many: 400, from: 100, to: 340, low: -10, high: 70 },
    height: (x, z) => -2 - 40 * smooth(70, 130, Math.hypot(x, z)) + smooth(150, 380, Math.hypot(x, z)) * (40 + 200 * ridges(x, z, 430)),
    clouds: { y: -16, color: 0xffe0c4, shade: 0x9aa4c4 }, city: { yaw: 1.2, far: 330, foot: -70, mist: -18, body: 0x141a3c, haze: 0.1, lit: 0.8, wide: 0.7 },
  },
  draw(b: Build) {
    T.house(b, -24, 0, 0, 0, 8, 6.5, { top: 'solar' }); T.house(b, -12, 0, 0, 0, 7, 6, { top: 'meadow', levels: 1, wall: 0xf0dcc4, shut: 0xd9694a }); T.house(b, 0, 0, 0, Math.PI, 8, 6.5, { roof: 0x4f6f8c });
    T.clayHouse(b, 12, 0, 0, 0, 3.6); T.vaultDoor(b, 24, 0, 0, 0, 2.9); T.catcher(b, 36, 0, 0, 14); T.glasshouse(b, -28, 0, 16, 0, 16, 3.6); T.arcade(b, 48, 0, -4, 0, 2, 8, 8, 2);
    T.layers(b, -44, -36, -6, 4, 0, 12); T.columns(b, -52, 0, 2, 0, 10, 9, 4); T.stairs(b, -36, 0, 9, 0, 4, 5); T.rail(b, [-10, 0, 9], [2, 0, 9]); T.stall(b, 8, 0, 14, 0, 0xe88a62); T.bed(b, 24, 0, 22, 9, 3.4); T.stake(b, 29, 0, 23);
    T.bench(b, 2, 0, 14); T.post(b, -4, 0, 13); T.rover(b, -10, 0, 14, 0.5); T.rover(b, -14, 0, 14, 0.2, 0x3f8f8a, 'pots'); T.drawers(b, 33, 0, 10, 0, 4, 3); T.cells(b, 14, 0, 10, 0); T.unit(b, 18, 0, 10, 0); T.tank(b, 40, 0, 12, 1.4, 2.4); T.aerial(b, 44, 0, 12, 7); T.wheel(b, 50, 3.4, 12, 1.57, 3.2);
    T.sail(b, [[-6, 4, 20], [2, 5, 20], [2, 4, 27], [-6, 5, 27]], 0x3d6590); T.washing(b, [-20, 3, 6], [-14, 3, 6]); T.lines(b, [-44, 6, 4.1], [-37, 6, 4.1], [0, 0, 1]); b.trail([-44, 12, 4.05], [-36, 12, 4.05], [0, 0, 1], 3.5, T.GREEN, 0.8, T.BLOOM);
    b.tree(-34, 0, 22, 8, T.GREEN, { fruit: 0xe8842e }); b.tree(-42, 0, 16, 7, T.SAGE); b.spire(-46, 0, 22, 8, T.DEEP); b.palm(-52, 0, 18, 8, T.GREEN); b.hedge(-16, 0, 24, 8, 1.6, 1.2, T.DEEP); b.arm(20, 0, 27, 3, 0xf2ede0, 0x3d6590, 1.1); b.rack(12, 0, 20); b.scaffold(36, 0, 22, 5, 6); b.pad(6, 0, 22); b.crate(10, 0, 26); b.drone(0, 8, 18, 0.6);
    b.small(() => b.tufts(700, () => [b.r(-60, 60), 0, b.r(-10, 40)], [0x7f9c4a, 0x94ad55, 0x6d8c40], 0.3));
  },
};

export function yard() {
  const tower = MAPS[0], solid = (x0: number, x1: number, y1: number, z0: number, z1: number): Box => ({ min: [x0, 0, z0], max: [x1, y1, z1], color: 0, glow: 0 });
  MAPS.push({ ...tower, id: 'yard', name: 'Yard', half: 72, built, core: { ...tower.core, z: -60 }, boxes: [solid(-44, -36, 12, -6, 4), solid(-28, -20, 5.8, -3.2, 3.2), solid(-4, 4, 5.8, -3.2, 3.2), solid(-20, -12, 1.6, 23.4, 24.6)],
    look: { ...tower.look, core: 0xffc060, light: { sun: 0xffc890, sunPower: 5, sunAt: [40, 34, 44], up: 0xc8d4f0, down: 0xa89478, around: 1.5, fill: 0x9fb0ea, fillPower: 0.9, shine: 0.7, exposure: 1.1 } } });
  // Or the game goes back to the arena in its settings
  settings.map = 'yard';
  loadMap('yard');
  for (const d of drones) d.mesh.removeFromParent();
  Object.assign(LOOK, { lookOn: 1, uInk: 1, uFold: 0.9, uPaint: 0.8, uAo: 0.95, uSat: 1.1, uBand: 0.25, uWear: 1, uHalo: 0.7, uWarm: 1, uContrast: 0.3, uGlow: 0.12, uHatch: 0.55, uThick: 1.5 });
  showArena();
  return `${cost.built}, ${Math.round(cost.ms)} ms`;
}
export const drawn = () => `${renderer.info.programs?.length} programs, ${renderer.info.memory.geometries} geometries`;
