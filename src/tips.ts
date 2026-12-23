/** One short line at the moment it helps, for people who are new. Each stops for good once they have done it, or after a few times. */
import { SUITS } from './suits.ts';
import { el } from './dom.ts';
import { me, remotes, restore, S } from './state.ts';
import { keyFor, keyName } from './input.ts';
import { buttonFor } from './gamepad.ts';
import { current, inCore } from './world.ts';
import { HEALTH } from './rules.ts';
import { mechOutside } from './nav.ts';
import { weaponsLocked } from './combat.ts';

type Tip = 'core' | 'earn' | 'piercer' | 'back' | 'inside' | 'outside' | 'fly' | 'land' | 'skills';

const KEY = 'exoframe-tips';
/** How often each tip has been shown. `ENOUGH` or more means it is done with. */
const shown: Record<Tip, number> = { core: 0, earn: 0, piercer: 0, back: 0, inside: 0, outside: 0, fly: 0, land: 0, skills: 0 };
restore(KEY, shown);
const ENOUGH = 3;

const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(shown));
  } catch {
    // Storage blocked: they come back on the next visit
  }
};

/** They know this one now. */
export function learned(tip: Tip) {
  if (shown[tip] >= ENOUGH) return;
  shown[tip] = ENOUGH;
  if (now === tip) hideAt = Math.min(hideAt, S.now + 0.5);
  save();
}

/** What to press, by what is being played with. */
const press = (key: string, button: string) => (S.gamepad ? buttonFor(button) : key ? keyName(keyFor(key)) : 'Right click');
/** By touch the buttons carry the name of what they do, so the text says which to tap. */
const byTouch = () => S.touch && !S.gamepad;

const TEXT: Record<Tip, () => [key: string, text: string]> = {
  core: () => ['', `No suits here. Stand in the core for up to ${HEALTH.most} health`],
  earn: () => ['', 'Get kills or stand in the core to charge a suit'],
  piercer: () => (byTouch() ? ['', 'Tap Piercer. It breaks suits'] : [press('KeyQ', 'swap'), 'Swap to the Piercer. It breaks suits']),
  back: () => ['', 'Hit the glowing light on its back for more damage'],
  inside: () => ['', 'Suits do not fit indoors. Get inside'],
  outside: () => ['', 'Go outside to call your suit'],
  fly: () => (byTouch() ? ['', 'Tap Jump twice and hold to fly'] : [press('Space', 'jump'), 'Press twice and hold to fly']),
  land: () => (byTouch() ? ['', 'Tap Dash while hovering to drop'] : [press('KeyC', 'burst'), 'Press while hovering to drop']),
  skills: () => {
    const { secondary, ability } = SUITS[me.suit];
    return byTouch() ? ['', `Tap ${secondary.name} and ${ability.name}`] : [`${press('', 'alt')} / ${press('KeyE', 'ability')}`, `${secondary.name} and ${ability.name}`];
  },
};

/** Whether what each tip is about is still going on. */
const fits = (name: Tip) => {
  if (name === 'back') return true;
  if (name === 'fly' || name === 'skills') return me.suit !== 'marine';
  if (name === 'land') return me.flying;
  if (me.suit !== 'marine') return false;
  if (name === 'core' || current.onFoot) return name === 'core' && !!current.onFoot;
  if (name === 'earn') return me.charge < 100;
  if (name === 'piercer') return !me.held;
  if (name === 'outside') return me.charge >= 100 && !mechOutside(me.pos);
  return mechOutside(me.pos);
};

let now: Tip | '' = '';
let hideAt = 0;
let restUntil = 0;
/** when each last came up, so that none repeats at once */
const last: Partial<Record<Tip, number>> = {};

/** Shows a tip unless they know it, or another is up. */
export function tip(name: Tip) {
  if (now || S.now < restUntil || shown[name] >= ENOUGH || S.now - (last[name] ?? -99) < 20 || me.dead || !S.locked || S.match.phase === 'end') return;
  const [key, text] = TEXT[name]();
  const line = document.createElement('span');
  line.textContent = text;
  if (key) {
    const k = document.createElement('kbd');
    k.textContent = key;
    line.prepend(k);
  }
  el.tip.replaceChildren(line);
  el.tip.classList.add('on');
  now = name;
  last[name] = S.now;
  hideAt = S.now + 4.5;
  shown[name]++;
  save();
}

let landedAt = 0;
let suitedAt = 0;
let hoverAt = 0;

/** Once a frame: what is going on that a tip would help with. */
export function updateTips() {
  if (now && (S.now >= hideAt || !fits(now) || me.dead || S.match.phase === 'end')) {
    now = '';
    restUntil = S.now + 1.5;
    el.tip.classList.remove('on');
  }
  if (me.dead || !me.deployed) {
    landedAt = suitedAt = 0;
    return;
  }
  const suited = me.suit !== 'marine' && me.suitT >= 1;
  if (!suited) suitedAt = 0;
  if (suited) {
    suitedAt ||= S.now;
    if (me.flying) learned('fly');
    if (me.cut) learned('land');
    if (me.move !== 'hover') hoverAt = S.now;
    else if (S.now - hoverAt > 1.5) tip('land');
    if (me.cd2 > 0 && me.cdE > 0) learned('skills');
    if (S.now - suitedAt > 1.2 && !me.flying) tip('fly');
    else if (S.now - suitedAt > 5 && !weaponsLocked() && (me.cd2 <= 0 || me.cdE <= 0)) tip('skills');
    return;
  }
  landedAt ||= S.now;
  if (current.onFoot) {
    if (me.hp > HEALTH.full + 20) learned('core');
    else if (S.now - landedAt > 2.5) tip('core');
    return;
  }
  if (me.held) learned('piercer');
  if (me.charge >= 100) {
    if (!mechOutside(me.pos)) tip('outside');
    return;
  }
  if (me.charge > 15 && inCore(me.pos)) learned('earn');
  if (S.now - landedAt > 2.5 && ![...remotes.values()].some((r) => !r.dead && r.suit !== 'marine')) tip('earn');
}

/** This player's shot hit a suit. */
export function hitSuit(back: boolean) {
  if (back) learned('back');
  else if (me.suit !== 'marine' || me.held) tip('back');
  else tip('piercer');
}

/** A suit hit this player. */
export function hitBySuit() {
  if (me.suit !== 'marine') return;
  if (me.hp < 65 && mechOutside(me.pos)) tip('inside');
  else if (!me.held) tip('piercer');
}
