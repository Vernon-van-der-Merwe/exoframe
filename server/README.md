# Room server

Lets friends find each other with a link or a code. It knows who is in a room and who hosts, helps their browsers connect straight to each other, and passes messages on between two people whose networks do not allow that. It stores nothing.

| File | Holds |
|---|---|
| `room.ts` | One room: who is in it, limits, passing messages on. Pure, also used by the tests |
| `worker.ts` | The same on Cloudflare: one Durable Object for each room code |
| `deploy.mjs` | Puts it online and writes its address into `src/address.ts` |

- On this computer: `npm install` once, then `npm run dev` here and `npm run dev` in the folder above. `node playtest/server.mjs` and `node playtest/real.mjs` start it by themselves.
- Online: `npm run deploy`. The first time it opens Cloudflare's page to log in. The free plan is enough.
- It answers only the game's own address (`SITE` in `wrangler.jsonc`, test links included) and localhost.

## Free limits

Cloudflare's free plan counts 100,000 requests a day and 13,000 GB-seconds, both from midnight UTC. A room costs 450 GB-seconds an hour, so about 28 hours of open rooms a day. Each player answers the server every 3 seconds. Cloudflare counts 20 messages as one request in its prices, but does not say so for the free limit. People without a direct connection cost much more. When the limit is reached, the game says so, and those who are already playing with direct connections play on.

## Optional: a faster way for strict networks

Some networks, mostly mobile data and offices, allow no direct connection. Those players then go through this server, which may be on another continent. Cloudflare's relay is closer to them:

1. In the Cloudflare dashboard, open Realtime, then TURN Server, and create a key.
2. Here, run `npx wrangler secret put TURN_KEY_ID` and `npx wrangler secret put TURN_KEY_API_TOKEN`, and paste what the dashboard showed.

The secrets stay at Cloudflare. Nothing else changes.
