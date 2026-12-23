# Spies and guards, playable test (working title "Heist")

One question: is hiding and hunting fun? Two spies against two guards. Everything that is a number is in `src/heist/numbers.ts`.

## Who they are
The owner's picture, in their words: the spies are "solar punk ninjas", the guards "cyberpunk robots". Spies parkour and "sneak like ninjas": quick, light, always moving, over beams and along walls, never like soldiers in a crouch. The building has to give them ways to do that. Guards are heavy machines that own the floor and the light.

## A round
1. Five seconds in place: your side, your goal. Then 3 minutes 30.
2. Spies start outside at a corner of the grounds and get in by doors, windows, pipes, gutters or ducts.
3. Two of three vaults have to be opened by staying close (11 s, faster with two, progress stays). The guards hear which room.
4. Then any of four exits wins it. Guards win on time, or with both spies out. Both guards out at once also wins it for the spies.
5. Sides swap after every round. First to 4.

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
| `src/heist/figures.ts`, `gun.ts` | the ninja and the robot, and how they move; the gun a guard holds |

## Steps
Hiding from one guard in a lit and a dark room first, then building and rounds, bots, online, tuning.
