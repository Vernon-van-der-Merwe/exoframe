/** Starts the real room server (server/) on this computer, as `npm run dev` there does. */
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wait } from './lib.mjs';

export async function startServer(port = 8787, ...options) {
  const cwd = fileURLToPath(new URL('../server', import.meta.url));
  const state = mkdtempSync(join(tmpdir(), 'exoframe-rooms-'));
  const url = `http://localhost:${port}`;
  const child = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--show-interactive-dev-session=false', ...options], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (said += d));
  const close = async () => {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill();
    await wait(300);
    rmSync(state, { recursive: true, force: true, maxRetries: 5 });
  };
  for (let i = 0; i < 120; i++, await wait(250)) {
    if (child.exitCode !== null) break;
    if (await fetch(url).then((r) => r.status === 404, () => false)) return { url, close };
  }
  await close().catch(() => {});
  throw new Error(`the server did not start (npm install in server/ first?)\n${said.slice(-1500)}`);
}
