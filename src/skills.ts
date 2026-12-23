/** Suits: calling, losing, secondary fire and abilities. */
import * as THREE from 'three';
import { CALLABLE, GAUNTLETS, SIZES, SUITS, SLUG, type SuitId } from './suits.ts';
import { mode } from './mode.ts';
import { me, arr, S } from './state.ts';
import { fx } from './scene.ts';
import { toast } from './hud.ts';
import { input, keys } from './input.ts';
import { send } from './net.ts';
import { weaponsLocked, fire, launch } from './combat.ts';
import { showMySuit } from './view.ts';
import { weighed } from './bodies.ts';
import { play } from './sound.ts';
import { note } from './replay.ts';
import { settle, suitUp } from './body.ts';
import { EARLY, rearm, refill, stopReload } from './ammo.ts';
import { fitNear } from './world.ts';
import { mechOutside } from './nav.ts';
import { addField, groundBelow, heavyAt, scrapped, tickFields } from './rules.ts';

/** Sets off heavy ground. `at` is only given for someone else's, so it is heard from there. */
export function dropField(p: THREE.Vector3, owner: string, at?: THREE.Vector3) {
  addField(p, owner);
  weighed(owner);
  note('field', owner, [p]);
  if (at) play('ability', { kind: 'gyre', at });
}

let wasHeavy = false;
let altAsk = 0;
let abilityAsk = 0;

/** Secondary fire (right mouse) and ability (E), per suit. */
export function updateSkills(dt: number) {
  me.cd2 -= dt;
  me.cdE -= dt;
  me.fortT -= dt;
  me.cloakT -= dt;
  me.overT -= dt;
  tickFields(dt);
  const heavy = !me.dead && !!heavyAt(me.pos, me.id);
  if (heavy && !wasHeavy) toast('HEAVY GROUND · GET OUT');
  wasHeavy = heavy;
  const def = SUITS[me.suit];
  if (suitUp(me, dt)) toast(`${def.name.toUpperCase()} ONLINE`);
  const active = S.locked && !me.dead;
  me.ads = active && (me.suit === 'marine' || me.suitT < GAUNTLETS) && input.altHeld;

  if (active && input.altPressed) altAsk = S.now + EARLY;
  if (active && input.abilityPressed) abilityAsk = S.now + EARLY;
  if (active && S.now < altAsk && me.cd2 <= 0 && me.suitT >= 1 && def.secondary.cd > 0 && !weaponsLocked()) {
    altAsk = 0;
    me.cd2 = def.secondary.cd;
    stopReload(me);
    if (me.suit === 'kestrel') {
      me.salvo = 4;
      me.salvoNext = S.now;
    } else if (me.suit === 'bastion') {
      launch(0);
    } else if (me.suit === 'wraith') {
      me.cloakT = 0;
      fire(SLUG);
    } else {
      launch(3);
    }
  }
  if (active && S.now < abilityAsk && me.cdE <= 0 && me.suitT >= 1) {
    abilityAsk = 0;
    me.cdE = def.ability.cd;
    if (me.suit !== 'marine') play('ability', { kind: me.suit });
    if (me.suit === 'marine') {
      stopReload(me);
      me.nextShot = Math.max(me.nextShot, S.now + 0.35);
      launch(2);
    } else if (me.suit === 'kestrel') {
      me.overT = 4;
      me.energy = 100;
      refill(me);
    } else if (me.suit === 'bastion') {
      me.fortT = 4;
    } else if (me.suit === 'wraith') {
      me.cloakT = 5;
    } else {
      const p = groundBelow(me.pos);
      dropField(p, me.id);
      send('field', { p: arr(p), by: me.id });
    }
  }
  if (me.salvo > 0 && S.now >= me.salvoNext) {
    if (active && me.suit === 'kestrel' && !weaponsLocked()) launch(1, 0.035);
    me.salvo--;
    me.salvoNext = S.now + 0.11;
  }
  input.altPressed = false;
  input.abilityPressed = false;

  // Hold X to scrap the suit: you eject on foot and get back part of the charge for the armor that was left
  if (active && me.suit !== 'marine' && me.suitT >= 1 && keys.has('KeyX')) {
    me.ejectT += dt;
    if (me.ejectT >= 0.7) {
      me.charge = scrapped(me);
      loseSuit(true);
      me.ejectT = 0;
      toast('SUIT SCRAPPED');
    }
  } else {
    me.ejectT = 0;
  }
}

export function suitFx(p: THREE.Vector3, kind: string, color: number) {
  note(kind === 'drop' ? 'drop' : 'break', '', [p], '', color);
  if (kind === 'drop') {
    fx.suitDrop(p, color);
    play('suitDrop', { at: p });
  } else {
    fx.suitBreak(p, color);
    play('suitBreak', { at: p });
  }
}

export function callSuit(id: SuitId) {
  if (mode.on) return mode.on.pick(CALLABLE.indexOf(id));
  if (me.dead || me.suit !== 'marine' || me.charge < 100) return;
  // It is built out larger than the body, so there has to be room for it, and a way out for something that size
  const spot = fitNear(me.pos, SIZES[id]);
  if (!spot || !mechOutside(spot)) {
    toast('NO ROOM FOR A SUIT HERE');
    play('refused');
    return;
  }
  const def = SUITS[id];
  me.pos.copy(spot);
  me.slideT = me.climbT = 0;
  me.suit = id;
  me.suitT = me.armor = 0;
  stopReload(me);
  me.energy = 100;
  me.charge = 0;
  me.cd2 = 0;
  me.cdE = 0;
  showMySuit();
  suitFx(me.pos, 'drop', def.color);
  send('suitfx', { p: arr(me.pos), k: 'drop', c: def.color });
}

export function loseSuit(announce: boolean) {
  if (me.suit === 'marine') return;
  const color = SUITS[me.suit].color;
  me.suit = 'marine';
  me.suitT = 1;
  me.armor = 0;
  settle(me);
  rearm(me);
  me.fortT = me.cloakT = me.overT = me.salvo = 0;
  me.cd2 = 0;
  me.cdE = 0;
  showMySuit(announce || me.dead);
  if (announce) {
    suitFx(me.pos, 'break', color);
    send('suitfx', { p: arr(me.pos), k: 'break', c: color });
    me.vel.y = 7;
    toast("SUIT DESTROYED — YOU'RE ON FOOT");
  }
}
