/**
 * What a controller sends, put into one fixed order by where each button sits, whatever is printed on it. Pure.
 * The order is the one browsers call standard: 0 to 3 are the right-hand buttons at the bottom, right, left and top.
 */
export interface RawPad {
  id: string;
  mapping: string;
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
}

/** What an axis has done since the controller was first seen. Only needed for controllers the browser does not know. */
export interface Seen {
  rest: number[];
  low: number[];
  high: number[];
}

export interface Pressed {
  /** how far each button is pressed, 0 to 1, by place */
  buttons: number[];
  left: [x: number, y: number];
  right: [x: number, y: number];
}

export type Printed = 'xbox' | 'playstation' | 'nintendo' | 'plain';

/** What stands on the buttons, by place. The last is the button in the middle, which systems keep for themselves. */
export const NAMES: Record<Printed, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'],
  plain: ['Bottom', 'Right', 'Left', 'Top', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'L3', 'R3', '↑', '↓', '←', '→', 'Home'],
};

/** 8BitDo models with A on the right. Outside Xbox mode they send A as the first button all the same. */
const A_ON_RIGHT = /8bitdo.*?(\b(N|F|SN|SF|FC|SFC|NES)30|\bLite|\bMicro|\bPro ?[23]\b|\bZero 2|\bReceiver)/i;

export function printedOn(id: string): Printed {
  if (A_ON_RIGHT.test(id) || /nintendo|joy-?con|switch|057e/i.test(id)) return 'nintendo';
  if (/054c|playstation|dualshock|dualsense|\bps[345]\b|^wireless controller/i.test(id)) return 'playstation';
  if (/xbox|xinput|045e|8bitdo|2dc8|gamesir|3537/i.test(id)) return 'xbox';
  return 'plain';
}

/**
 * Where the standard buttons are on a controller that Windows passes on as it comes. Most made for phones as well,
 * 8BitDo outside Xbox mode among them, count like Android does and leave gaps. Older ones have no gaps.
 */
const GAPS = [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, -1, -1, -1, -1, 12];
const NO_GAPS = [2, 1, 3, 0, 4, 5, 6, 7, 8, 9, 10, 11, -1, -1, -1, -1, 12];

/** Chrome on Android puts controllers it does not know in the standard order too, but does not say so. */
export const inOrder = (pad: RawPad, android: boolean) => pad.mapping === 'standard' || android;

export function watchAxes(pad: RawPad, seen?: Seen): Seen {
  const now = [...pad.axes];
  if (!seen || seen.rest.length !== now.length) return { rest: now, low: [...now], high: [...now] };
  now.forEach((v, i) => {
    seen.low[i] = Math.min(seen.low[i], v);
    seen.high[i] = Math.max(seen.high[i], v);
  });
  return seen;
}

/** The two axes of the right stick: the pair that has moved most, or else the usual one. */
function rightStick(pad: RawPad, seen: Seen): [number, number] {
  const n = pad.axes.length;
  const usual: [number, number] = n > 5 ? [2, 5] : [2, 3];
  const moved = (i: number) => (i < n && Math.abs(seen.rest[i]) < 0.4 ? seen.high[i] - seen.low[i] : 0);
  let best = usual;
  let most = 0.6;
  for (const pair of [usual, [3, 4], [2, 3], [2, 4]] as [number, number][]) {
    const far = Math.min(moved(pair[0]), moved(pair[1]));
    if (far > most + 0.05) [best, most] = [pair, far];
  }
  return best;
}

/** The direction pad as one axis: eight steps round from up, and out of range when let go. */
function hat(v: number | undefined): boolean[] {
  if (v === undefined || v < -1.05 || v > 1.05) return [false, false, false, false];
  const way = Math.round((v + 1) * 3.5);
  return [way === 7 || way <= 1, way >= 3 && way <= 5, way >= 5, way >= 1 && way <= 3];
}

export function readPad(pad: RawPad, seen: Seen, android: boolean, swap: boolean): Pressed {
  const press = (i: number) => {
    const b = pad.buttons[i];
    return b ? Math.max(b.value, b.pressed ? 1 : 0) : 0;
  };
  const axis = (i: number) => (Number.isFinite(pad.axes[i]) ? Math.max(-1, Math.min(1, pad.axes[i])) : 0);
  let buttons: number[];
  let right: [number, number];
  if (inOrder(pad, android)) {
    buttons = Array.from({ length: 17 }, (_, i) => press(i));
    right = [axis(2), axis(3)];
  } else {
    buttons = (pad.buttons.length > 13 ? GAPS : NO_GAPS).map(press);
    const [x, y] = rightStick(pad, seen);
    right = [axis(x), axis(y)];
    let ring = seen.rest.findIndex((v) => Math.abs(v) > 1.05);
    // Untouched since it was connected, it can read as zero, which would be a direction
    if (ring < 0 && pad.axes.length > 9 && seen.high[9] !== seen.low[9]) ring = 9;
    hat(ring < 0 ? undefined : pad.axes[ring]).forEach((on, i) => (buttons[12 + i] = on ? 1 : 0));
  }
  if ((pad.mapping !== 'standard' && A_ON_RIGHT.test(pad.id)) !== swap) {
    [buttons[0], buttons[1], buttons[2], buttons[3]] = [buttons[1], buttons[0], buttons[3], buttons[2]];
  }
  return { buttons, left: [axis(0), axis(1)], right };
}

/** A stick for running: a little short of its edge still means flat out, since a worn one never quite gets there and going slower costs speed. */
export function runStick(at: [number, number]): [x: number, y: number, far: number] {
  const [x, y, far] = trim(at, 0.16);
  return far > 0.82 ? [x / far, y / far, 1] : [x, y, far];
}

/** A stick without its slack middle and its last bit of travel: how far it is pushed, 0 to 1, in the same direction. */
export function trim([x, y]: [number, number], dead: number, bend = 1): [x: number, y: number, far: number] {
  const far = Math.hypot(x, y);
  if (far <= dead) return [0, 0, 0];
  const k = Math.min(1, (far - dead) / (0.95 - dead));
  return [(x / far) * k ** bend, (y / far) * k ** bend, k];
}
