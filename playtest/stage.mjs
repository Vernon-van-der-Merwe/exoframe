// Takes a picture of the main menu with an arena behind it:  node playtest/stage.mjs file.png [map]
import { open, ready, serve, wait } from './lib.mjs';

const [file = 'stage.png', map = 'tower'] = process.argv.slice(2);
const site = await serve();
const p = await open();
await p.goto(`${site.url}?dev&offline`);
await ready(p);
await p.selectOption('#map', map);
await wait(4000);
await p.screenshot({ path: file });
if (p.errors.length) (console.log('PAGE ERRORS', [...new Set(p.errors)]), (process.exitCode = 1));
await p.quit();
await site.close();
