import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { webApp } from './web-app.ts';

export default defineConfig(({ command }) => {
  // Goes by what is in the game, so a change elsewhere does not keep friends apart. Empty while developing: there is nothing newer to look for
  const build = command === 'build' ? execSync('git rev-parse HEAD:src HEAD:index.html').toString().split('\n').map((id) => id.slice(0, 12)).join('') : '';
  // Relative base so the build works from a sub-path such as GitHub Pages
  return { base: './', define: { __BUILD__: JSON.stringify(build) }, plugins: [webApp(build)] };
});
