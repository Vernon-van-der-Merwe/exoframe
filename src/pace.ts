/** Keeps the picture close behind the mouse on any graphics card: how much to draw, and when to wait. Pure, apart from Queue. */

export interface Tier {
  /** most pixels drawn per page pixel, and a factor on top of the screen's own */
  ratio: number;
  scale: number;
  /** edge smoothing samples */
  samples: number;
  shadows: number;
  /** the shadows are drawn again every this many pictures */
  every: number;
  /** drop effect lights and part of the particles */
  plain: boolean;
  /** leave out the glow and the last smoothing: nine fewer passes over the picture */
  bare?: boolean;
}

/** From best looking to fastest. */
export const TIERS: Tier[] = [
  { ratio: 1.5, scale: 1, samples: 4, shadows: 4096, every: 1, plain: false },
  { ratio: 1, scale: 1, samples: 0, shadows: 4096, every: 2, plain: false },
  { ratio: 1, scale: 0.85, samples: 0, shadows: 2048, every: 2, plain: true },
  { ratio: 1, scale: 0.67, samples: 0, shadows: 2048, every: 3, plain: true },
  { ratio: 1, scale: 0.5, samples: 0, shadows: 1024, every: 4, plain: true },
  { ratio: 1, scale: 0.5, samples: 0, shadows: 1024, every: 8, plain: true, bare: true },
];
/** Where automatic graphics start on a first visit, and how far they go up and down. Phones share their memory with the picture. */
export const RANGE = { computer: { first: 0, best: 0, worst: 4, shadows: 4096 }, handheld: { first: 2, best: 1, worst: 5, shadows: 2048 } };

/** A phone packs more pixels into fewer page pixels, so the same share of them would look coarse. A factor for `ratio`. */
export const dense = (w: number, h: number) => Math.max(1, Math.min(1.6, Math.sqrt((1280 * 720) / (w * h))));

export const HIGH = 0;
export const LOW = 2;

/**
 * Pictures handed to the graphics card and not finished yet. A slow card lets them pile up, and each one waiting
 * shows where the mouse was a moment ago. With two on the way, the game waits, then draws the newest view.
 */
export class Queue {
  private sent: { sync: WebGLSync; at: number }[] = [];
  private gl: WebGL2RenderingContext;
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  full(now: number) {
    const { gl, sent } = this;
    // After two seconds something is wrong with the marker, not with the card
    while (sent.length && (gl.getSyncParameter(sent[0].sync, gl.SYNC_STATUS) !== gl.UNSIGNALED || now - sent[0].at > 2000)) gl.deleteSync(sent.shift()!.sync);
    return sent.length >= 2;
  }

  /** Forgets everything sent, after the card itself was lost. */
  clear() {
    this.sent.length = 0;
  }

  /** Call after drawing a picture. */
  add(now: number) {
    const sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.gl.flush();
    if (sync) this.sent.push({ sync, at: now });
  }
}

/** Watches how often the game had to wait for the card, and says how many tiers to go down. */
export class Watch {
  private from = -1;
  private last = 0;
  private drawn = 0;
  private waited = 0;
  private bad = 0;

  /** Ignores the next moment, in ms, after something that is slow only once. */
  settle(now: number, ms: number) {
    this.from = now + ms;
    this.drawn = this.waited = this.bad = 0;
  }

  /** Call once per frame. */
  frame(now: number, drew: boolean): number {
    // The page was hidden, or the browser was busy
    if (this.from < 0 || now - this.last > 300) this.settle(now, 500);
    this.last = now;
    if (now < this.from) return 0;
    if (drew) this.drawn++;
    else this.waited++;
    const secs = (now - this.from) / 1000;
    if (secs < 1) return 0;
    const rate = this.drawn / secs;
    // On a fast screen, waiting now and then at a high rate is fine
    const slow = this.waited > (this.drawn + this.waited) * 0.1 && rate < 75;
    const bad = slow ? this.bad + 1 : 0;
    this.settle(now, 0);
    this.bad = bad;
    // One bad second can be a passing hiccup
    return bad < 2 ? 0 : rate < 30 ? 2 : 1;
  }
}
