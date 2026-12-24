# EXOFRAME

Browser arena shooter: fight on foot, earn a mech suit, lose it, keep fighting. Three.js, Vite, and a small room server of our own on Cloudflare. Up to 8 fighters, people and bots. Pushing `main` deploys to the live site.

## Where things are

| File | Holds |
|---|---|
| `src/state.ts` | Local player `me`, shared values `S`, `remotes`, `settings` |
| `src/dom.ts` | Page elements. Imports nothing |
| `src/hud.ts`, `src/input.ts` | HTML overlay; keyboard, mouse and key bindings |
| `src/icons.ts` | Icons for suits, weapons and abilities, as shapes in code. Imports nothing |
| `src/touch.ts` | Stick, looking and buttons for fingers. Also which was used last, mouse, touch or controller, and playing without the mouse captured |
| `src/gamepad.ts`, `src/gamepad-map.ts` | Controllers in play, in the menus and in their settings page; what any controller sends, put into one order by where the buttons sit, pure |
| `src/aim.ts` | Slower turning near an enemy, by touch and with a controller only |
| `src/install.ts`, `web-app.ts` | Installing to a home screen and noticing a newer version; the manifest, icons and version file, made at build time |
| `src/menu.ts`, `src/profile.ts` | Main menu, room screen, pause and settings; rounds won and kills kept in this browser |
| `src/tips.ts` | One short line when it helps someone new; each stops for good once they have done it |
| `src/net.ts`, `src/smooth.ts`, `src/session.ts` | What players tell each other; steady paths from position packets; rounds, bots and room setup, run by the host |
| `src/online.ts`, `src/address.ts`, `server/` | How it gets there: rooms, direct connections between players, and the server that introduces them, see `server/README.md`; the server's address |
| `src/notes.ts` | What a page writes down for the next one, in its tab and in the browser. Imports nothing |
| `src/match.ts` | Round rules, pure |
| `src/combat.ts`, `src/skills.ts`, `src/movement.ts` | Shooting and damage; suits and abilities; keys to moves to sounds |
| `src/body.ts` | How a body moves, on foot and in every suit, for people and bots alike. Pure |
| `src/suits.ts`, `src/rules.ts` | Suit numbers, text and the one table of sizes; pellet spread, damage to people and to armour, the weak spot, earning suits, blasts and heavy ground, shared with bots and tests |
| `src/ammo.ts` | Magazines, reloading and swapping guns, for people and bots. Pure |
| `src/models.ts`, `src/rig.ts`, `src/animate.ts`, `src/legs.ts` | Character models; armour shapes and skeletons; posing them each frame from how a fighter moves; feet that stay where they were put |
| `src/armour.ts`, `src/arms.ts` | What armour is made of: paint, metal, wear and marks; the guns suits carry |
| `src/plates.ts`, `src/scrap.ts`, `src/falls.ts`, `src/bodies.ts` | A suit going on and coming off piece by piece; loose plates; deaths; ties all of that to the fight |
| `src/fighters.ts` | Other players, bots and drones as drawn here |
| `src/tape.ts`, `src/replay.ts` | The last 8 seconds of the fight on record, and finding a kill in them, pure; kill cams drawn from that with stand-ins |
| `src/bots.ts`, `src/nav.ts` | Bot brains; walkable grid built from the loaded map, and which way someone who starts looks |
| `src/world.ts`, `src/maps/` | Collision, spawns and launch pad flights; one file per map, registered in `maps/index.ts`. `onFoot` on a map means no suits there |
| `src/pads.ts` | Launch pads as seen and heard |
| `src/arena.ts`, `src/bake.ts`, `src/sky.ts`, `src/textures.ts` | Draws any map from its data: surfaces and strips, baked light, sky and skyline, textures |
| `src/parts/` | Things the mountain towns share. `build.ts` puts shapes into a few big meshes, `town.ts` has houses, stairs, rails, solar panels, beds and machines, `height.ts` rough ground, `skin.ts` draws a map's own boxes by colour, so that what one sees is what stops one: pure, so map files may use them. `surface.ts` paints every pattern once on the graphics card and shades corners, `land.ts` does mountains and sky, `place.ts` turns a map with `built` into an arena: page only |
| `src/signs.ts` | Lanes and letters painted on the ground, billboards and neon. All names made up |
| `src/scene.ts`, `src/post.ts` | Renderer, lights and quality; the comic-page look (ink, dots, outlines on fighters) |
| `src/halo.ts` | The mask of where fighters are and the line round them: ink up close, a pale edge far away |
| `src/pace.ts` | How much is drawn on slower graphics cards, and waiting for the card so the view never trails the mouse |
| `src/arm.ts` | Where the camera sits behind a suit, how it gets past posts and walls with the aim as steady as can be, and how see-through the suit is when in the way. Pure |
| `src/view.ts`, `src/gun.ts`, `src/hands.ts`, `src/reloads.ts` | Camera feel and recoil; first-person guns; the hands on them; what a reload or swap looks like at each moment |
| `src/fx.ts`, `src/particles.ts`, `src/words.ts` | Effects by moment; pooled particles and marks; pop-up sound words |
| `src/sound.ts` | `play(name, { at, kind })` and `updateSound(dt)` |

Game code calls named moments (`play('shot')`, `fx.explosion()`), and `sound.ts` and `fx.ts` decide what those sound and look like.

## Rules

- Modules import each other in circles. That is fine inside functions, but top-level code may only use `dom.ts`, `state.ts`, `scene.ts` and data files, or the game fails to start. Type-checking does not catch this; a playtest does.
- `arm`, `body`, `world`, `nav`, `bots`, `match`, `smooth`, `suits`, `rules`, `ammo`, `tape` and `maps` also run in Node for the tests: no page access, and relative imports end in `.ts`.
- A map with `built` never imports `textures.ts` or the page-only files in `src/parts/`. Things marked `small()` are left out on handhelds and cast no shadow; nothing that can hide someone may be small.
- What a fighter is doing (dash, wall run, climb) is one name from `src/moves.ts`: `body.ts` sets it, `animate.ts` shows it.
- Mechs do not fit into buildings. Openings lower than 5 m are cut to 2.8 m, for people only; anything meant for mechs is higher and at least 4 m wide.
- `S.locked` means the player is in control, by a captured mouse, by touch or with a controller. Never ask the pointer lock itself for that. Hints and keys on screen follow `S.touch` and `S.gamepad`: a text that names a key needs a version for each.
- By touch and with a controller, work out what is held afresh from what is down now, so nothing can stay stuck.
- Every weapon has two damage numbers, `damage` for people and `vsSuit` for armour. `head` on a weapon is what a hit to the head of someone on foot counts for. The shooter works out all of it (`Harm`); the one who is hit applies the one that fits, with `soak()`.
- The position packet only grows at its end. After the armour share come how far a reload is (0 to 1) and which gun is in hand on foot.
- In an arena with `onFoot` nobody can call a suit, bots included, and the core gives up to 150 health instead of charge. Everyone in a room knows the arena, so nothing else is sent. Charge only grows through `charge()` and `reward()` in `rules.ts`, which know this; a text, tip or button about suits has to ask `current.onFoot`.
- Two clients must agree: anything others need to see goes through `net.ts` or the position packet in `sync()`.
- A replay shows what is on the tape: something new that others can see happen needs a `note()` where it happens and a line in `happen()` in `replay.ts`.
- Players send straight to each other and use the room server only where that is not possible: it counts every message, and it is far away. `setState` is for the host's values, `setMine` for a player's own. Both reach late joiners, so nothing needs repeating.
- What goes through the server is sent in bundles, twice a second, and played back in its own time (`BUNDLE` in `online.ts`). Every message there costs allowance, so send nothing new another way.
- Everyone in a room has the same build: the server turns others away, and the page says who has to reload. The build goes by `src/` and `index.html` as committed (`vite.config.ts`), so after any change to those, friends in an open room have to reload before someone new can join.
- The host can change at any moment of a match: a phone that sleeps passes it on, and one that goes quiet is replaced in about 2 seconds. What the next host needs has to be in the room values.
- Who someone is in a room (`myId`) outlives the page: whoever comes back in the same browser gets their old id, with the score and rounds won that belong to it, and first says goodbye for the old self a crash may have left there. Go by ids, never by names: two players can have the same one.
- A message (`send`) can overtake another. Values cannot go back to an older one.
- `server/room.ts` and `src/online.ts` must fit together: when one changes so that older pages no longer work, deploy the server first.
- Everything is original. No names, characters, looks, music or levels from existing games or films. No downloaded assets: models, textures and sound are made in code.
- Text on screen is short and plain.

## Checks

- `npx tsc --noEmit --noUnusedLocals`, `npm test`, `npm run build`
- `node playtest/solo.mjs [map] [screenshot folder]` plays offline against bots; look at the screenshots
- `node playtest/duo.mjs` plays two people through the real lobby, then drops the host
- `node playtest/killcam.mjs [folder] [duo|solo]` checks and photographs kill cams, and measures their cost and memory
- `node playtest/menus.mjs [solo] [screenshot folder]` goes through every menu path, solo and online
- `node playtest/touch.mjs [foot|suit|laptop|room|asleep|cutoff] [folder]` plays with real fingers on a pretend phone; `node playtest/gamepad.mjs [desk|suit|phone|menus] [folder]` with a pretend controller. Neither shows a real phone's speed, Safari's ways or what a real controller sends
- `node playtest/app.mjs [folder]` builds the game and checks it as an installed app
- `?dev` opens the main menu, `?dev&offline` the solo setup. Leaving a game reloads the page
- `node playtest/maps.mjs [solo|room] [arena]` switches arenas before and during a round, with a guest and a late joiner
- `node playtest/drawn.mjs [map] [rays]` shoots rays through an arena that draws itself, without a browser: what stops one but is not drawn, and what is drawn but stops nobody, and by how many centimetres. Leaves of trees let shots through and do not count
- `node playtest/look.mjs map folder [x,y,z,yaw,pitch ...]` takes pictures of an empty arena from above and at eye height
- `node playtest/parts.mjs folder [x,y,z,yaw,pitch,fov ...]` shows one of everything in `src/parts/` on a lawn, with its cost
- `node playtest/opening.mjs [map ...]` measures how long picking an arena holds the page still, on a computer and a slowed-down phone
- `node playtest/weigh.mjs [0-4|p2|p5 ...] [map ...]` measures how heavy the arenas are to draw, side by side; run it with nothing else going on. `node playtest/stage.mjs file.png [map]` takes the main menu with an arena behind it
- `node playtest/gallery.mjs folder [group,group ...]` takes the same pictures of everything every time, for comparing the look before and after; `node playtest/spot.mjs folder [tower|kiln|highbloom]` shows how well every fighter stands out at 5, 30 and 70 m; `node playtest/steps.mjs folder [tower|kiln|highbloom]` one scene on several graphics steps and on a phone; `node playtest/cloak.mjs folder [tower|kiln]` how much of a cloaked Wraith others see, and the red light on every suit's back
- `node playtest/soundfight.mjs` measures a real fight, `sound.mjs [folder]` and `soundpage.mjs` every sound. Listen with `npx vite --open /playtest/sounds.html`
- `node playtest/pads.mjs [map] [folder]` rides every launch pad of an arena and flies the Kestrel over it
- `node playtest/flow.mjs [map] [runs]` lets thousands of pretend people and suits loose on an arena, without a browser, and counts what stops them
- `node playtest/moves.mjs [folder]` does every move with real keys and measures it; `node playtest/seen.mjs` checks how a fast mover looks to someone else, and that shots at it count
- `node playtest/feel.mjs [folder]` checks what moving looks like through the camera, keys held through a pause, running out of energy in the air, and the view when a suit is lost
- `node playtest/arm.mjs [map] [minutes] [seed]` flies every suit about an arena without a browser and counts how often the camera behind it is cramped, jumps, loses sight of the suit or has it in the way of the aim
- `node playtest/duel.mjs [folder]` checks that two screens agree on rounds, reloads, damage from behind, hard landings, charge, broken suits and who sees a cloaked one
- `node playtest/crowd.mjs` lets three people and bots fight, drops the host, and compares every score with every kill feed. `stay.mjs` cuts two people off and has a winner leave; `slow.mjs` does the room screen with a slow room service
- `node playtest/gyre.mjs` checks the Gyre's shove and heavy ground reach another player
- `node playtest/lag.mjs [url]` measures how far the picture trails the mouse at growing loads
- `node playtest/balance.mjs [runs] [bots] [difficulty] [map] [short|line] [number=value ...]` compares suits and guns over many bot matches and shows how a match flows; `PIERCER.vsSuit=80` and the like try a number without editing files. A suit should kill 1.5 to 2 times as fast as someone on foot, with 2 and with 5 bots on every map. Two runs of 32 matches can differ by 0.15 with 5 bots and by 0.3 with 2
- `node playtest/ground.mjs [runs] [bots] [hold] [map ...]` shows whether holding the middle or high ground wins; with `hold` one bot never leaves the middle
- `node playtest/onfoot.mjs [runs] [bots] [map ...]` lets bots fight without suits on any arena, to compare one made for people on foot with the others: how fast it goes, how often they meet, and kills by height
- `node playtest/foot.mjs [solo|touch|room] [folder]` checks the arena without suits on screen: calling, core, texts and buttons, changing to an arena with suits and back, a guest in a suit, someone who joins late, and the next host
- `node playtest/duels.mjs [fights] [difficulty] [map] [number=value ...]` lets every suit fight every other and someone on foot, one against one. Over all others, each suit should win 40 to 60%
- `node playtest/firstgame.mjs [folder] [touch]` plays the first minutes of someone new and checks the tips
- `node playtest/models.mjs <folder> [motions] [options]` takes picture strips of every character in every motion; `models.mjs measure` prints foot sliding and cost
- `node playtest/hands.mjs <folder> [what]` does the same for first person: moves, reloads, swaps and putting on each suit
- `ARENA=highbloom node playtest/duo.mjs` plays any test that picks no arena itself on that one
- Open test browsers only through `playtest/lib.mjs`. It fakes pointer lock; without that, tests capture the real mouse. It also brings its own room server (`playtest/rooms.mjs`, the same code as the real one), and can make connections slow, lossy or impossible.
- `node playtest/server.mjs` and `node playtest/real.mjs` check the real room server, started on this computer (`npm install` in `server/` once): without a browser, and with two. With an address they check what is live
- `node playtest/live.mjs` plays a short match through the live room server, from pages on this computer. It uses some hundreds of the 60,000 messages a day
- `node playtest/online.mjs [players] [seconds] [clear|rough|server]` measures how late and how much players hear from each other
- `node playtest/far.mjs [seconds] [people]` has a player whom nobody reaches directly: how many messages that costs in three hours, and how late and evenly they move
- `node playtest/host.mjs` lets a phone that hosts fall asleep and a computer that hosts stop, and has someone leave and come back with their score
- `node playtest/back.mjs [real|quiet]` crashes a player's page and has them come back, next to someone else with the same name; with `real` through the real room server, with `quiet` while the host says nothing for a while
- `node playtest/wake.mjs` has a page that was hidden take over the bots, which starts with a frame of no length (`dt` 0): whatever divides by `dt` must allow for that
- `node playtest/cut.mjs [arena]` cuts players off from the server and from each other during a match, with `arena` just as the host picks another arena

## Test links

Push a branch named `preview/x`, then run `gh workflow run deploy.yml`. It goes up at `/exoframe/preview/x/` beside the live game, which stays as it is. Delete the branch and run it again to take the link down. Test versions share saved settings with the live game on the same device.
