/**
 * A second game mode takes over here. While `mode.on` is set, the arena game leaves its steps, its screen and its match to
 * it, and keeps what both share: the menu, settings, keys, controllers, rooms, sound and the picture. Imports nothing, and a
 * mode is only loaded when somebody picks it.
 */
export interface Mode {
  /** what the room screen calls it */
  title: string;
  /** one step of the game */
  step: (dt: number) => void;
  /** after each step: what is on screen, and telling the others */
  draw: () => void;
  /** four times a second, also while the page is hidden */
  tick: () => void;
  /** a number key, from 0, or the D-pad */
  pick: (n: number) => void;
  /** the setup screen is up: a line about what will be played */
  setup: () => string;
  /** the keys for the How to play page, and what the game is about */
  help: () => { idea: string[]; keys: [key: string, what: string][] };
}

export const mode: { on?: Mode } = {};

/** Names the room value that says a room plays another mode, and gets that mode going. */
export const HEIST = 'heist';
let coming: Promise<Mode> | undefined;
/** Once, however often it is asked for while it loads. */
export const startHeist = () =>
  (coming ??= import('./heist/play.ts').then(
    (m) => (mode.on = m.start()),
    (e) => {
      coming = undefined;
      throw e;
    },
  ));
/** The invite link says so too, for whoever comes when nobody is in the room to tell, or before the host has told. */
export const invited = location.hash.endsWith(`&${HEIST}`);
