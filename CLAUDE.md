# EXOFRAME

Browser arena shooter: fight on foot, earn a mech suit, lose it, keep fighting. Three.js, Vite, Playroom Kit. Up to 8 fighters, people and bots. Pushing `main` deploys to the live site.

## Where things are

| File | Holds |
|---|---|
| `src/state.ts` | Local player `me`, shared values `S`, `remotes`, `settings` |
| `src/dom.ts` | Page elements. Imports nothing |
| `src/hud.ts`, `src/input.ts` | HTML overlay; keyboard, mouse and start screen |
| `src/net.ts`, `src/session.ts` | Playroom messages; rounds, bots and room setup, run by the host |
| `src/match.ts` | Round rules, pure |
| `src/combat.ts`, `src/skills.ts`, `src/movement.ts` | Shooting and damage; suits and abilities; moving |
| `src/suits.ts`, `src/models.ts` | Suit numbers and text; character models |
| `src/fighters.ts` | Other players, bots and drones as drawn here |
| `src/bots.ts`, `src/nav.ts` | Bot brains; walkable grid built from the loaded map |
| `src/world.ts`, `src/maps/` | Collision and spawns; one file per map, registered in `maps/index.ts` |
| `src/arena.ts`, `src/bake.ts`, `src/sky.ts`, `src/textures.ts` | Draws any map from its data: surfaces and strips, baked light, sky and skyline, textures |
| `src/scene.ts`, `src/post.ts` | Renderer, lights and quality; the comic-page look (ink, dots, outlines on fighters) |
| `src/view.ts`, `src/gun.ts` | Camera feel and recoil; first-person gun model |
| `src/fx.ts`, `src/particles.ts`, `src/words.ts` | Effects by moment; pooled particles and marks; pop-up sound words |
| `src/sound.ts` | `play(name, { at, kind })` and `updateSound(dt)` |

Game code calls named moments (`play('shot')`, `fx.explosion()`), and `sound.ts` and `fx.ts` decide what those sound and look like.

## Rules

- Modules import each other in circles. That is fine inside functions, but top-level code may only use `dom.ts`, `state.ts`, `scene.ts` and data files, or the game fails to start. Type-checking does not catch this; a playtest does.
- `world`, `nav`, `bots`, `match`, `suits` and `maps` also run in Node for the tests: no page access, and relative imports end in `.ts`.
- Two clients must agree: anything others need to see goes through `net.ts` or the position packet in `sync()`.
- Everything is original. No names, characters, looks, music or levels from existing games or films. No downloaded assets: models, textures and sound are made in code.
- Text on screen is short and plain.

## Checks

- `npx tsc --noEmit --noUnusedLocals`, `npm test`, `npm run build`
- `node playtest/solo.mjs [map] [screenshot folder]` plays offline against bots; look at the screenshots
- `node playtest/duo.mjs` plays two people through the real lobby, then drops the host
- Open test browsers only through `playtest/lib.mjs`. It fakes pointer lock; without that, tests capture the real mouse.
