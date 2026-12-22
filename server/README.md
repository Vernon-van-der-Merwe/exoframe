# Room server

Lets friends find each other with a link or a code. It knows who is in a room and who hosts, helps their browsers connect straight to each other, and passes messages on between two people whose networks do not allow that. It stores nothing but how much was used today.

| File | Holds |
|---|---|
| `room.ts` | One room: who is in it, limits, passing messages on. Pure, also used by the tests |
| `worker.ts` | The same on Cloudflare: one Durable Object for each room code, and one that keeps count |
| `allowance.ts` | What all rooms together may use in a day |
| `deploy.mjs` | Puts it online and writes its address into `src/address.ts` |

- On this computer: `npm install` once, then `npm run dev` here and `npm run dev` in the folder above. `node playtest/server.mjs` and `node playtest/real.mjs` start it by themselves.
- Online: `npm run deploy`. The first time it opens Cloudflare's page to log in. The free plan is enough. It touches only the Worker `exoframe-rooms`, and refuses if something else has that name.
- It answers only the game's own address (`SITE` in `wrangler.jsonc`, test links included) and localhost.

## Limits

Cloudflare's free plan allows 100,000 requests to Durable Objects a day and 13,000 GB-seconds, for the whole account, from midnight UTC. Other Workers have an allowance of their own: here only each visit to a room counts towards that, not the messages.

The rooms stop well before, at 60,000 messages or 15 hours of open rooms a day (`allowance.ts`). The game then says so. Whoever is playing with direct connections plays on.

| | Messages an hour | Open rooms |
|---|---|---|
| 8 players, all connected straight | about 5,000 | 1 hour |
| 4 players, one of them reached by nobody directly | about 18,000 | 1 hour |
| each further one like that | about 7,500 more | |

Cloudflare's prices count 20 messages as one request, but nothing says that the free limit does too, so ours counts every message. After an evening of play, compare with the dashboard (Workers & Pages, exoframe-rooms, Metrics). If it shows far fewer requests, raise `MESSAGES_A_DAY` in `wrangler.jsonc` and deploy again.

## A relay for strict networks

Some networks, mostly mobile data and offices, allow no direct connection. Friends who can be reached both ways pass things on for them. If there are none, it goes through this server. To save messages, the game then sends two bundles a second and plays them back evenly: whoever is reached that way sees the others move smoothly, but about a second late, and is seen so too. With Cloudflare's relay that delay would be much shorter, and the first 1,000 GB a month are free:

1. In the Cloudflare dashboard, open Realtime, then TURN Server, and create a key.
2. Here, run `npx wrangler secret put TURN_KEY_ID` and `npx wrangler secret put TURN_KEY_API_TOKEN`, and paste what the dashboard showed.

The secrets stay at Cloudflare. Nothing else changes.
