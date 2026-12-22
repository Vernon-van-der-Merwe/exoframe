/** Running as an installed app: whether it does, how to get there, and noticing that a newer version is live. */
import { handheld } from './state.ts';

declare const __BUILD__: string;
/** Which version of the game this page runs. Empty while developing. */
export const BUILD = __BUILD__;

const { userAgent } = navigator;
/** iPads call themselves Macs, but no Mac has a touch screen. */
export const apple = /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** Opened from the home screen, without the browser around it. A page in full screen for now does not count. */
export const asApp = () =>
  (navigator as { standalone?: boolean }).standalone === true ||
  matchMedia('(display-mode: standalone)').matches ||
  (matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement);

let ask: (Event & { prompt: () => Promise<unknown> }) | undefined;

addEventListener('beforeinstallprompt', (e) => {
  // On a computer the browser offers it in its own way
  if (!handheld) return;
  e.preventDefault();
  ask = e as typeof ask;
});
addEventListener('appinstalled', () => (ask = undefined));

/** What the main menu can offer: the browser's own question, or how to do it by hand on Apple's phones. */
export const offer = () => (asApp() ? undefined : ask ? 'ask' : apple ? 'hint' : undefined);

export function install() {
  // It can be asked only once; the browser sends another chance later
  ask?.prompt().catch(() => {});
  ask = undefined;
}

/** The version that is live where this page came from, or undefined without an answer. */
export async function newest() {
  try {
    const answer = await fetch(`version.json?${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(2000) });
    return ((await answer.json()) as { build?: string }).build;
  } catch {
    return undefined;
  }
}

const TRIED = 'exoframe-build';

/**
 * Whether a newer version is live than the one running here. An app on a phone can stay open for days, and two versions
 * in one room can disagree. Says so once per version, so a slow server cannot send the page round in circles.
 */
export async function outdated() {
  if (!BUILD) return false;
  const build = await newest();
  try {
    if (!build || build === BUILD || sessionStorage.getItem(TRIED) === build) return false;
    sessionStorage.setItem(TRIED, build);
    return true;
  } catch {
    // Storage blocked: play on with what is here
    return false;
  }
}
