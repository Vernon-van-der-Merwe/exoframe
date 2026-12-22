// Puts the room server online and writes its address into the game:  npm run deploy
// The first time, Cloudflare's own page opens in the browser to log in. Nothing else on the account is touched: this
// only ever writes the Worker named in wrangler.jsonc, and stops if one of that name is there that is not the room server.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.chdir(import.meta.dirname);
const NAME = 'exoframe-rooms';
const report = join(tmpdir(), `exoframe-deploy-${process.pid}.json`);
// Only the owner's own login counts, never a key that happens to be set for another project
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLOUDFLARE|CF)_/.test(k)));
const wrangler = process.env.EXOFRAME_WRANGLER ?? 'node_modules/wrangler/bin/wrangler.js';
/** Its questions need the terminal, so only what is `quiet` can be read here. */
const run = (quiet, ...args) => spawnSync(process.execPath, [wrangler, ...args], { stdio: ['inherit', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'], env, encoding: 'utf8' });
const read = (r) => (r.status === 0 ? JSON.parse(r.stdout.slice(r.stdout.search(/[[{]/))) : undefined);
const stop = (text) => {
  console.log(`\n${text}\nNothing was changed.`);
  process.exit(1);
};

let who = read(run(true, 'whoami', '--json'));
if (!who) {
  if (run(false, 'login').status) stop('The login did not work.');
  who = read(run(true, 'whoami', '--json')) ?? stop('The login did not work.');
}
const wanted = process.argv[2];
const accounts = who.accounts.filter((a) => !wanted || a.name === wanted || a.id === wanted);
if (accounts.length !== 1) stop(`Which Cloudflare account? Run it again with a name:\n${who.accounts.map((a) => `  npm run deploy -- "${a.name}"`).join('\n')}`);
env.CLOUDFLARE_ACCOUNT_ID = accounts[0].id;
console.log(`Cloudflare account: ${accounts[0].name}`);

// What is there under this name now?
const there = run(true, 'deployments', 'list', '--name', NAME, '--json');
if (there.status === 0) {
  const version = read(there).at(-1)?.versions[0]?.version_id;
  const now = version && read(run(true, 'versions', 'view', version, '--name', NAME, '--json'));
  if (!now?.resources?.bindings?.some((b) => b.class_name === 'RoomObject')) stop(`There is already a Worker named ${NAME} on this account, and it is not our room server.`);
  console.log('The room server is there already. This puts the new version in its place.');
} else if (!/10007|10090|does not exist/i.test(there.stderr + there.stdout)) stop(`Could not find out what is on the account:\n${there.stderr || there.stdout}`);

env.WRANGLER_OUTPUT_FILE_PATH = report;
const { status } = run(false, 'deploy', '--name', NAME);
const url = existsSync(report) && /https:\/\/[\w.-]+\.workers\.dev/.exec(readFileSync(report, 'utf8'))?.[0];
rmSync(report, { force: true });
if (status || !url) {
  console.log('\nThe server is not online yet. What Cloudflare said is above.');
  process.exit(status || 1);
}
const file = '../src/address.ts';
writeFileSync(file, readFileSync(file, 'utf8').replace(/ROOMS = '.*'/, `ROOMS = '${url}'`));
console.log(`\nThe room server is online at ${url}\nThe game now knows it: src/address.ts has changed. Push that to main, and friends can play.`);
