/** Draws an arena that is built by hand, see `Built` in `maps/kit.ts`: the town, its ground and the land around it. */
import * as THREE from 'three';
import { type Arena, casters, dust, powerCore } from '../arena.ts';
import { handheld } from '../state.ts';
import { boxes, current } from '../world.ts';
import { Build } from './build.ts';
import { surroundings } from './land.ts';
import { groundMesh, meshes, openAir, paintSheets, type Shop } from './surface.ts';

/** What the last one cost, for the playtests. */
export const cost = { built: '', ms: 0 };

export function buildPlace(renderer: THREE.WebGLRenderer): Arena {
  const from = performance.now();
  const { half, look } = current, built = current.built!;
  const b = new Build();
  b.sparse = handheld;
  built.draw(b);
  const top = boxes.reduce((h, q) => (q.max.y < current.ceiling + 1 ? Math.max(h, q.max.y) : h), 0);
  const shop: Shop = { sheets: paintSheets(renderer, handheld ? 256 : 512), air: openAir(boxes, half, top), mood: built.mood ?? {}, time: { value: 0 } };
  const town = meshes(b, shop, handheld ? 1024 : 2048);
  const ground = groundMesh(shop, built.ground, half, handheld ? 1024 : 2048);
  const sun = look.light?.sunAt ?? [30, 60, 20];
  const out = surroundings(renderer, built.outside, sun, look.light?.down ?? 0x8b7d74, half, handheld ? 512 : 768);
  const core = powerCore(look), motes = dust(half, look), solid = casters();
  // Boxes that only cast shadows: nothing of them in the picture itself
  const all = solid.count;
  solid.count = 0;
  solid.onBeforeShadow = () => { solid.count = all; };
  solid.onAfterShadow = () => { solid.count = 0; };
  const group = new THREE.Group();
  group.add(town.group, ground.mesh, out.group, solid, core.g, motes.m);
  cost.built = b.size();
  cost.ms = performance.now() - from;
  const [color, near, far] = built.outside.fog;
  return {
    group,
    haze: { near, far },
    sky: { group: out.group, background: out.background, environment: out.environment, fog: new THREE.Color(color), update() {}, dispose: out.dispose },
    update(time) {
      shop.time.value = time;
      town.move(time);
      core.update(time);
      motes.time.value = time;
    },
    dispose() {
      group.removeFromParent();
      town.dispose();
      ground.mesh.geometry.dispose();
      ground.mesh.material.dispose();
      ground.mask.dispose();
      shop.sheets.dispose();
      shop.air.texture.dispose();
      out.dispose();
      solid.dispose();
      for (const o of [solid, core.g, motes.m]) o.traverse((q) => { const m = q as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose(); });
    },
  };
}
