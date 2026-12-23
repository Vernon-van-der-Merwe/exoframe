# Spies and guards, playable test (working title "Heist")

One question: is hiding and hunting fun? Two spies against two guards. Everything that is a number is in `src/heist/numbers.ts`.

## Who they are
The owner's picture, in their words: the spies are "solar punk ninjas", the guards "cyberpunk robots". Spies parkour and "sneak like ninjas": quick, light, always moving, over beams and along walls, never like soldiers in a crouch. The building has to give them ways to do that. Guards are heavy machines that own the floor and the light.

## A round
1. Five seconds in place: your side, your goal. Then 3 minutes 30.
2. Spies start outside at a corner of the grounds and get in by doors, windows, pipes, gutters or ducts.
3. Two of three vaults have to be opened by staying close (20 s, faster with two, progress stays). The guards hear which room.
4. Then any of four exits wins it. Guards win on time, or with both spies out. Both guards out at once also wins it for the spies.
5. Sides swap after every round. First to 4.

## How a ninja moves
Nothing is a separate mode or a key to learn: running at something is enough. `move.ts` says what a body does with one word, `stunt` (`STUNTS` in `rules.ts`), which goes to the others and which `poses.ts` shows.
- **Run at it:** over anything up to 1.4 m, or up onto it. Along a wall after a jump, and off it again. Slide with crouch.
- **Jump:** takes hold of beams, bars and pipes in reach. From a beam: leap across, pull up on top, or let go with crouch. Beams are walked on top of like a tightrope.
- **Fall:** with crouch held, a long fall ends in a roll that nobody hears.
- **Lines** run from the roof down to the grounds. Quick, and heard from 9 m.
- **Being quiet costs time.** Running is heard from 12 m, walking from 4.5, prowling not at all.

## Two rules that hold it together
- **One light.** Lamps, moon and torches make one number at any place (`light.ts`). The walls are lit by it, the spy's own meter shows it, guards' screens fade a spy by it and bot guards see by it.
- **One noise.** A noise has a place and a loudness (`heard()` in `rules.ts`). What players hear, the marks on screen and what bots know all come from it.

## Files
| File | Holds |
|---|---|
| `src/mode.ts` | the seam: what the old game asks a second mode for |
| `src/heist/numbers.ts` | the numbers |
| `src/heist/carve.ts`, `map.ts` | a building cut out of solid blocks; the test building: rooms, pipes, ducts, lamps, vaults |
| `src/heist/light.ts` | how bright any place is |
| `src/heist/rules.ts` | round, sides, seats, seeing, hearing. Pure |
| `src/heist/move.ts` | how spies and guards move. Pure |
| `src/heist/nav.ts`, `bots.ts` | ways through the building for both; what bots know and do. Pure |
| `src/heist/game.ts` | the round as run by the host, in the browser and in the simulation. Pure |
| `src/heist/play.ts`, `room.ts` | the player on this screen; telling the others |
| `src/heist/draw.ts`, `hud.ts`, `sounds.ts` | what is seen and heard |
| `src/heist/figures.ts`, `looks.ts`, `poses.ts` | a fighter as drawn; what the ninja and the robot are made of; their skeletons and every pose |
| `src/heist/gun.ts` | the gun a guard holds |
| `src/heist/build.ts` | the building as drawn, lit by `light.ts` |

## Online
The host's page decides: the clock, vaults, takedowns, alarms, and what bots do. Everybody moves their own player, and whoever shoots or takes hold of a guard says so: what they saw counts. How things get to the others is in `online.ts`. The host can change at any moment, so everything the next one needs is in the room values.

| Name | Kind | Holds |
|---|---|---|
| `heist` | room value | what the host picked: how good bots are, friends on the same side or split up. Its being there makes a page load this mode. The invite link ends in `&heist`, for a room that is empty or slow to tell |
| `hr` | room value | the round, see `Round` in `rules.ts`: seats, clock, vaults, dark lamps, alarms, a takedown under way, wins. Four times a second, and at once and for sure when something in it is news |
| `hb` | room value | where bots are, one packet for each seat, empty for people. 20 times a second |
| `setup` | room value | from the arena, here only for its `host`, which the room screen shows |
| `hp` | a player's own | where they are: the same packet as for bots, see `packet` in `room.ts`. It grows only at its end |
| `hs` | a player's own | the seat they have or had. Whoever comes back gets it again if a bot has it. Also kept in their browser |
| `ha` | message | what somebody does, see `Act` in `game.ts`: a shot, dart, throw, alarm, scan, bang, takedown, reload, locker |

- **News** is never sent. Every screen finds it by comparing the round with the last one (`Game.notice`). So are steps and landings: every screen works them out from how somebody moves, and that is why their speed is in the packet.
- **Seats.** The first in the room gets the first seat. Somebody new takes over a bot as it stands, also in the middle of a round, and a bot goes on for whoever leaves. A fifth person watches until a seat is free.
- **Starting.** The first round waits up to 25 seconds for people who are still on the room screen.
- **Other teams**, picked while people play, start a new match when the round is over.
- **Hidden things.** A guard's page knows where spies are, since it has to draw them. It draws and sounds only what `plain()` and `heard()` allow. There is no protection against changed pages.

`node playtest/heist-four.mjs round|pair|come|host|sleep|slow|slowspy|hidden [folder]` checks all of it, each in about a minute.

## Checks
| Command | Shows |
|---|---|
| `node playtest/heist.mjs [spy,guard,ninja,camera,pad,phone,cost,sneak] [folder]` | every move with real keys, the camera against walls, a controller, and a careful player who sneaks past one guard to a vault |
| `node playtest/heist-four.mjs [scene] [folder]` | everything online, see above |
| `node playtest/heist-sim.mjs [rounds] [level] [NAME.key=value ...] [+ ...] [-s] [-v]` | rounds between bots without a picture: who wins, and how rounds end. Each `+` tries another set of numbers |
| `node playtest/heist-map.mjs` | the building: every room can be reached, by which ways, and nobody sees two vaults at once |
| `node playtest/heist-dark.mjs folder` | that a spy in the dark changes nothing in a guard's picture, on every graphics step |
| `node playtest/heist-look.mjs folder [start,dark,rooms,poses]`, `heist-figures.mjs folder` | pictures |
| `test/heist.test.ts`, `test/heist-seats.test.ts` | the rules, part of `npm test` |
