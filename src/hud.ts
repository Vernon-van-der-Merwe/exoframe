/** Everything drawn over the game in HTML. */
import { SUITS, CALLABLE, FOOT_INFO, KIT_INFO, PIERCER } from './suits.ts';
import { current, inCore } from './world.ts';
import { HEALTH } from './rules.ts';
import { me, nameOf, remotes, standings, rules, S } from './state.ts';
import { weaponsLocked, coreContested, enemySuits } from './combat.ts';
import { gunOf, lastRounds, roundsIn } from './ammo.ts';
import { play } from './sound.ts';
import { el } from './dom.ts';
import { keyFor, keyName } from './input.ts';
import { buttonFor } from './gamepad.ts';
import { icon, iconFor, type IconName } from './icons.ts';

CALLABLE.forEach((id, i) => {
  const def = SUITS[id];
  const card = document.createElement('div');
  card.className = 'card';
  card.style.setProperty('--c', '#' + def.color.toString(16).padStart(6, '0'));
  const kbd = document.createElement('kbd');
  kbd.textContent = String(i + 1);
  const b = document.createElement('b');
  b.textContent = def.name.toUpperCase();
  card.append(kbd, b, span(def.role), icon(id));
  el.cards.append(card);
});

const key = (code: string) => keyName(keyFor(code));

/** Swaps the usual keys in a text like 'Shift / C' for the ones the player chose. */
const withKeys = (text: string) =>
  text.replace(/\b(Shift|Space|F1|[A-Z])\b/g, (k) => key(k === 'Shift' ? 'ShiftLeft' : k.length === 1 ? 'Key' + k : k));

/** What the keys in the info panel are called on a touch screen. The other buttons carry the name of what they do. */
const TOUCH: Record<string, string> = {
  'Left click': 'Fire', 'Right click': '', E: '', Q: '', R: 'Reload', Space: 'Jump', Shift: 'Stick all the way', C: '', 'Shift / C': 'Stick all the way', Forward: 'Stick forward', 'Hold X': 'Hold', '1 to 4': 'Suit buttons',
};

/** The same with a controller: what the button for it is called. */
const PAD: Record<string, () => string> = {
  'Left click': () => buttonFor('fire'), 'Right click': () => buttonFor('alt'), E: () => buttonFor('ability'), Q: () => buttonFor('swap'), R: () => buttonFor('reload'), Space: () => buttonFor('jump'), Shift: () => buttonFor('sprint'), C: () => buttonFor('burst'),
  'Shift / C': () => `${buttonFor('sprint')} / ${buttonFor('burst')}`, Forward: () => 'Stick forward', 'Hold X': () => `Hold ${buttonFor('swap')}`, '1 to 4': () => 'D-pad',
};

/** Info panel (hold F1): the current character's weapons and abilities with a line on each. */
export function showInfo(on: boolean) {
  el.info.classList.toggle('on', on);
  if (!on) return;
  const def = SUITS[me.suit];
  const title = document.createElement('h2');
  title.textContent = def.name.toUpperCase();
  title.style.color = def.armor ? '#' + def.color.toString(16).padStart(6, '0') : '';
  title.prepend(icon(me.suit));
  el.info.style.setProperty('--c', title.style.color);
  const role = document.createElement('div');
  role.className = 'role';
  role.textContent = def.armor ? def.role + ' · ' + def.armor + ' armor' : def.role + ' · 100 health, no armor';
  el.info.replaceChildren(title, role);
  for (const k of current.onFoot ? FOOT_INFO : KIT_INFO[me.suit]) {
    const button = S.gamepad ? (PAD[k.key]?.() ?? k.key) : S.touch ? (TOUCH[k.key] ?? k.key) : withKeys(k.key);
    const row = document.createElement('div');
    row.className = 'entry';
    const kbd = document.createElement('kbd');
    kbd.textContent = button;
    const body = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = k.name;
    body.append(name, span(S.touch && !S.gamepad && k.name === 'Aim' ? 'Tap to zoom in and tighten your spread, and again to stop.' : k.desc));
    // What a suit does by itself carries the suit's own icon
    row.append(icon(iconFor(k.name) ?? me.suit), kbd, body);
    el.info.append(row);
  }
}

export let toastTimer = 0;

export function toast(text: string) {
  el.toast.textContent = text;
  el.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove('on'), 1800);
}

export let hitTimer = 0;

/** A hit on a suit's weak spot or on someone's head shows and sounds stronger, and one that hardly scratches a suit weaker. */
export function hitmarker(how: '' | 'back' | 'head' | 'weak' = '') {
  const where = how === 'weak' ? '' : how;
  el.hit.classList.toggle('weak', how === 'weak');
  el.hit.classList.toggle('back', !!where);
  el.hit.dataset.where = where === 'head' ? 'HEAD' : 'BACK HIT';
  el.hit.classList.add('on');
  clearTimeout(hitTimer);
  hitTimer = window.setTimeout(() => el.hit.classList.remove('on'), where ? 220 : 60);
  play('hit', where ? { kind: 'back' } : {});
}

let foe = '';
let foeUntil = 0;
/** Shows how much armour is left on the suit this player just hit. */
export function showFoe(id: string) {
  foe = id;
  foeUntil = S.now + 2.5;
}

function drawFoe() {
  const r = remotes.get(foe);
  const on = !!r && r.seen && !r.dead && (!r.cloaked || r.spotted) && r.suit !== 'marine' && S.now < foeUntil;
  el.foe.classList.toggle('on', on);
  if (!on) return;
  el.foeArmor.style.width = r.armor01 * 100 + '%';
  el.foeName.textContent = `${r.name} · ${SUITS[r.suit].name}`;
}

let backTimer = 0;
/** This player's suit was hit from behind. */
export function warnBack() {
  el.backHit.classList.add('on');
  el.hurtDir.classList.add('back');
  clearTimeout(backTimer);
  backTimer = window.setTimeout(() => {
    el.backHit.classList.remove('on');
    el.hurtDir.classList.remove('back');
  }, 700);
  play('hurt', { kind: 'back' });
}

/** A line in the corner. For 'A ▸ B' also the ids of the two: names can be the same. */
export function feed(text: string, by = '', to = '') {
  const row = document.createElement('div');
  row.textContent = text;
  // Between the names goes what A was wearing
  const [killer, victim] = text.split(' ▸ ');
  const suit = by === me.id ? me.suit : remotes.get(by)?.suit;
  if (by && by === to) {
    if (by === me.id) row.textContent = 'You blew yourself up';
    row.prepend(icon('blast'));
  } else if (suit && victim) {
    const mark = icon(suit);
    if (suit !== 'marine') mark.style.color = '#' + SUITS[suit].color.toString(16).padStart(6, '0');
    row.replaceChildren(span(killer), mark, span(victim));
    row.classList.add('kill');
    if (by === me.id || to === me.id) row.classList.add(by === me.id ? 'mine' : 'lost');
  }
  el.feed.prepend(row);
  setTimeout(() => row.remove(), 6000);
  while (el.feed.children.length > 5) el.feed.lastChild!.remove();
}

/** A phone has no room for the whole table, which is behind the menu there: the player and their closest rival. */
function shortScore() {
  const rows = standings();
  const mine = rows.find((r) => r.mine)!;
  const rival = rows.find((r) => !r.mine);
  return `You ${mine.k}${rival ? ` · ${rival.name} ${rival.k}` : ''} · first to ${rules.kills}`;
}

export function drawMatch() {
  const small = (big: string, text: string) => el.match.replaceChildren(document.createTextNode(big), span(text));
  if (S.match.phase === 'play') {
    const s = Math.ceil(S.match.left);
    if (s > 0) small(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, S.touch ? shortScore() : `First to ${rules.kills}`);
    else small('NEXT KILL WINS', 'Tied at time up');
  } else if (S.match.phase === 'warmup') {
    small('WARM-UP', (S.online ? 'Wait for a second player, or ' : '') + (S.touch || S.gamepad ? 'add bots from the menu' : S.online ? 'press Esc to add bots' : 'Press Esc to add bots'));
  } else {
    el.match.replaceChildren();
  }

  el.results.classList.toggle('on', S.match.phase === 'end');
  if (S.match.phase !== 'end') return;
  el.toast.classList.remove('on');
  const rows = standings();
  const title = document.createElement('h2');
  title.textContent = S.match.win === me.id ? 'You win' : `${nameOf(S.match.win)} wins`;
  const line = (cls: string, ...cells: string[]) => {
    const d = document.createElement('div');
    d.className = 'line ' + cls;
    d.append(...cells.map(span));
    return d;
  };
  const inGame = rows.filter((r) => r.deployed);
  const people = inGame.filter((r) => !r.bot);
  const foot = document.createElement('p');
  const mine = me.ready === S.match.n ? 'Waiting for the others' : S.gamepad ? `Press ${buttonFor('reload')} for a rematch` : S.touch ? 'Tap Rematch to play again' : `Press ${key('KeyR')} for a rematch`;
  foot.textContent = `${mine}${people.length > 1 ? ` · ${people.filter((r) => r.ready).length} of ${people.length} ready` : ''} · next round in ${Math.ceil(S.match.left)}s`;
  el.results.replaceChildren(
    title,
    line('head', 'Pilot', 'Kills / deaths', 'Rounds won'),
    ...inGame.map((r) => line(r.mine ? 'me' : '', r.name, `${r.k} / ${r.d}`, String(S.match.wins[r.id] ?? 0))),
    foot,
  );
}

export function drawScore() {
  const rows = standings();
  el.score.replaceChildren();
  const head = document.createElement('div');
  head.className = 'row head';
  head.append(span('Pilot'), span('K / D'));
  el.score.append(head);
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'row' + (r.mine ? ' me' : '');
    const name = span(r.name);
    if (r.bot) {
      const tag = document.createElement('small');
      tag.textContent = ' bot';
      name.append(tag);
    }
    row.append(name, span(`${r.k} / ${r.d}`));
    el.score.append(row);
  }
}

export function span(text: string) {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

/** What the icons beside the health bars show now, so they are only drawn again when that changes. */
let drawn = '';

function drawIcons(gun: string) {
  const def = SUITS[me.suit];
  if (drawn === me.suit + gun) return;
  drawn = me.suit + gun;
  const put = (host: HTMLElement, name: IconName | undefined) => {
    host.querySelector(':scope > .icon')?.remove();
    if (name) host.prepend(icon(name));
  };
  put(el.suitname.parentElement!, me.suit);
  put(el.arms, iconFor(gun));
  put(el.swap, iconFor(me.held ? SUITS.marine.weapon.name : PIERCER.name));
  put(el.sk2.parentElement!, iconFor(def.secondary.name));
  put(el.skE.parentElement!, iconFor(def.ability.name));
  el.suitname.parentElement!.style.setProperty('--c', me.suit === 'marine' ? '' : '#' + def.color.toString(16).padStart(6, '0'));
}

export function drawHud() {
  const def = SUITS[me.suit];
  const suited = me.suit !== 'marine';
  el.suitname.textContent = def.name.toUpperCase();
  el.suitname.style.color = suited ? '#' + def.color.toString(16).padStart(6, '0') : '';
  const gun = gunOf(me);
  const left = roundsIn(me);
  const busy = me.reloadT < 1;
  const few = !busy && (left === 0 || lastRounds(left - 1, gun) > 0);
  drawIcons(gun.name);
  el.weapon.textContent = gun.name;
  el.ammo.textContent = String(left);
  el.mag.textContent = ` / ${gun.mag}`;
  el.arms.classList.toggle('few', few);
  el.swap.hidden = suited || !!current.onFoot;
  el.keyQ.textContent = S.gamepad ? buttonFor('swap') : key('KeyQ');
  el.key2.textContent = S.gamepad ? buttonFor('alt') : 'RMB';
  CALLABLE.forEach((id, i) => {
    const kbd = el.cards.children[i].firstElementChild!;
    const text = S.gamepad ? buttonFor(id) : String(i + 1);
    if (kbd.textContent !== text) kbd.textContent = text;
  });
  el.other.textContent = me.held ? SUITS.marine.weapon.name : PIERCER.name;
  // By the crosshair, where the eyes are: a bar while reloading, the count when it runs low
  el.reload.classList.toggle('on', busy);
  el.reload.style.setProperty('--k', String(me.reloadT));
  el.low.textContent = few && gun.mag > 1 && !me.dead ? String(left) : '';
  // Flying on the last of the energy: how long it still lasts, before the thrusters go out
  el.fuel.classList.toggle('on', me.flying && !me.dead && me.energy < 40);
  el.fuel.classList.toggle('few', me.energy < 18);
  el.fuel.style.setProperty('--k', String(me.energy / 40));
  el.keyE.textContent = S.gamepad ? buttonFor('ability') : key('KeyE');
  el.hint.textContent = S.gamepad ? `Hold ${buttonFor('info')} for what these do. Press ${buttonFor('pause')} to pause.` : S.touch ? '' : `Hold ${key('F1')} for what these do. Esc for the menu.`;
  const skill = (node: HTMLElement, name: string, cd: number) => {
    node.textContent = name;
    // The seconds left stand where the icon was
    const wait = cd > 0 ? String(Math.ceil(cd)) : '';
    if (node.parentElement!.dataset.cd !== wait) node.parentElement!.dataset.cd = wait;
    node.parentElement!.classList.toggle('cool', cd > 0);
  };
  skill(el.sk2, def.secondary.name, me.cd2);
  skill(el.skE, def.ability.name, me.cdE);
  el.armor.style.width = (suited ? (me.armor / def.armor) * 100 : 0) + '%';
  // What the core gave on top of full health lies over the bar in another colour
  el.hp.style.width = Math.min(HEALTH.full, me.hp) + '%';
  el.hp.style.setProperty('--more', `${(Math.max(0, me.hp - HEALTH.full) / (HEALTH.most - HEALTH.full)) * 100}%`);
  el.energy.style.width = (suited ? me.energy : 0) + '%';
  el.charge.style.width = me.charge + '%';
  el.chargeLabel.textContent = suited
    ? me.ejectT > 0
      ? 'Ejecting…'
      : `${me.charge ? `Next suit ${Math.floor(me.charge)}%` : 'Break suits to charge the next one'}${S.touch ? '' : `. Hold ${S.gamepad ? buttonFor('swap') : key('KeyX')} to scrap this one`}`
    : me.charge >= 100
      ? S.touch || S.gamepad ? 'Suit ready. Pick one' : `Suit ready. Press 1 to ${CALLABLE.length}`
      : inCore(me.pos) && !me.dead
        ? coreContested()
          ? 'Core contested. Clear them out'
          : `Core charging your suit: ${Math.floor(me.charge)}%`
        : enemySuits()[0]
          ? `Enemy suit out. Charging faster: ${Math.floor(me.charge)}%`
          : `Suit charge ${Math.floor(me.charge)}%. Get kills or hold the core`;
  if (S.touch) {
    const share = Math.floor(me.charge);
    el.chargeLabel.textContent = suited
      ? me.ejectT > 0 ? 'Ejecting…' : me.charge ? `Next suit ${share}%` : ''
      : !inCore(me.pos) || me.dead ? `Suit ${share}%` : coreContested() ? 'Core contested' : `Core charging ${share}%`;
  }
  if (current.onFoot) {
    const health = Math.floor(me.hp);
    el.chargeLabel.textContent = me.dead ? '' : me.hp >= HEALTH.most ? `Health ${health}. That is all it gives` : !inCore(me.pos) ? (health > HEALTH.full ? `Health ${health}` : S.touch ? '' : `Hold the core for up to ${HEALTH.most} health`) : coreContested() ? (S.touch ? 'Core contested' : 'Core contested. Clear them out') : `Core healing you: ${health}`;
  }
  el.suits.classList.toggle('none', !!current.onFoot);
  el.suits.classList.toggle('ready', !suited && me.charge >= 100);
  el.suits.classList.toggle('suited', suited);
  el.dead.classList.toggle('on', me.dead && me.deployed && S.match.phase !== 'end');
  // Red edges flash on each hit and stay faintly on at low health
  const since = S.now - me.hurtAt;
  const low = me.dead ? 0 : Math.max(0, 0.5 - me.hp / 100);
  el.hurt.style.opacity = String(Math.max(low, 0.75 * (1 - since / 0.4)));
  el.hurtDir.style.opacity = String(Math.max(0, 1 - since / 0.9));
  el.cross.classList.toggle('locked', weaponsLocked());
  drawFoe();
}
