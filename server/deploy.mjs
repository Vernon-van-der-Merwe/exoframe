// Puts the room server online and writes its address into the game:  npm run deploy
// The first time, Cloudflare's own page opens in the browser to log in.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.chdir(import.meta.dirname);
// Its questions need the terminal, so what came of it is read from a file
const report = join(tmpdir(), `exoframe-deploy-${process.pid}.json`);
const { status } = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy'], { stdio: 'inherit', env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: report } });
const url = existsSync(report) && /https:\/\/[\w.-]+\.workers\.dev/.exec(readFileSync(report, 'utf8'))?.[0];
rmSync(report, { force: true });
if (status || !url) {
  console.log('\nThe server is not online yet. What Cloudflare said is above.');
  process.exit(status || 1);
}
const file = '../src/address.ts';
writeFileSync(file, readFileSync(file, 'utf8').replace(/ROOMS = '.*'/, `ROOMS = '${url}'`));
console.log(`\nThe room server is online at ${url}\nThe game now knows it: src/address.ts has changed. Push that to main, and friends can play.`);
