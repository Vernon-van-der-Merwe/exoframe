/** Makes the game installable: the manifest, icons drawn here, and a note of which build is live. Used by vite.config.ts. */
import { deflateSync } from 'node:zlib';
import type { Plugin } from 'vite';

type Rgb = [number, number, number];
const NIGHT: Rgb = [11, 14, 20];
const AMBER: Rgb = [255, 180, 60];
const PALE: Rgb = [236, 239, 244];

/** The icon on a 100 by 100 sheet, later shapes over earlier ones: a pilot's helmet built from the logo's cut-corner core. */
const SHAPES: [color: Rgb, points: number[][]][] = [
  [AMBER, [[32, 16], [68, 16], [82, 30], [82, 66], [64, 84], [36, 84], [18, 66], [18, 30]]],
  [NIGHT, [[36, 26], [64, 26], [72, 34], [72, 62], [60, 74], [40, 74], [28, 62], [28, 34]]],
  [PALE, [[33, 42], [46, 47], [54, 47], [67, 42], [67, 51], [56, 57], [44, 57], [33, 51]]],
  [AMBER, [[46, 64], [54, 64], [54, 74], [46, 74]]],
];

function inside(x: number, y: number, shape: number[][]) {
  let odd = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i];
    const [bx, by] = shape[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = ~0;
  for (const byte of body) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(~crc >>> 0, body.length + 4);
  return out;
}

/** A PNG of the icon. Maskable ones are drawn smaller, as a phone may cut them to a circle. */
export function icon(size: number, scale = 1) {
  const FINE = 4;
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let s = 0; s < FINE * FINE; s++) {
        const at = (v: number, sub: number) => (((v + (sub + 0.5) / FINE) / size) * 100 - 50) / scale + 50;
        const px = at(x, s % FINE);
        const py = at(y, Math.floor(s / FINE));
        const color = SHAPES.findLast(([, shape]) => inside(px, py, shape))?.[0] ?? NIGHT;
        for (let c = 0; c < 3; c++) sum[c] += color[c];
      }
      for (let c = 0; c < 3; c++) rows[y * (size * 3 + 1) + 1 + x * 3 + c] = Math.round(sum[c] / (FINE * FINE));
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  // 8 bits a colour, red green blue
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const MANIFEST = {
  name: 'EXOFRAME',
  short_name: 'EXOFRAME',
  description: 'Call a suit. Lose the suit. Keep fighting on foot.',
  // Counted from this file, so it works under any folder. It is also what tells apps apart, as there is no `id`: that would
  // be counted from the top of the site, and a test version in a folder of the live one would take its place on the phone
  start_url: './',
  scope: './',
  display: 'standalone',
  display_override: ['fullscreen', 'standalone'],
  orientation: 'landscape',
  background_color: '#0b0e14',
  theme_color: '#0b0e14',
  categories: ['games'],
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-mask-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

/** `build` names this build. The page asks for version.json to find out whether a newer one is live. */
export function webApp(build: string): Plugin {
  const files: Record<string, [type: string, make: () => Buffer | string]> = {
    'manifest.webmanifest': ['application/manifest+json', () => JSON.stringify(MANIFEST)],
    'version.json': ['application/json', () => JSON.stringify({ build })],
    'icon-180.png': ['image/png', () => icon(180)],
    'icon-192.png': ['image/png', () => icon(192)],
    'icon-512.png': ['image/png', () => icon(512)],
    'icon-mask-512.png': ['image/png', () => icon(512, 0.8)],
  };
  const link = (rel: string, href: string) => ({ tag: 'link', attrs: { rel, href: './' + href }, injectTo: 'head' as const });
  return {
    name: 'web-app',
    transformIndexHtml: { order: 'post', handler: () => [link('manifest', 'manifest.webmanifest'), link('apple-touch-icon', 'icon-180.png'), link('icon', 'icon-192.png')] },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files[(req.url ?? '').split('?')[0].slice(1)];
        if (!file) return next();
        res.setHeader('Content-Type', file[0]);
        res.end(file[1]());
      });
    },
    generateBundle() {
      for (const [fileName, [, make]] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source: make() });
    },
  };
}
