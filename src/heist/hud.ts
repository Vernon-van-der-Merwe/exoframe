/** What spies and guards read on their screens. Made here, so that the page itself knows nothing of this mode. */
import * as THREE from 'three';
import { S } from '../state.ts';
import { keyFor, keyName } from '../input.ts';
import { buttonFor } from '../gamepad.ts';
import type { Game } from './game.ts';
import { floorOf, heist, roomAt } from './map.ts';
import { GADGET_ORDER, GADGETS, GUN, TRAP, VAULT, type Gadget } from './numbers.ts';
import { exitsOpen, opened, teamOf, type Noise } from './rules.ts';
import './heist.css';

const make = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};
const root = make(`<div id="heist">
  <div class="top"><div class="line"><b class="us"></b><span class="clock"></span><b class="them"></b></div><div class="slow"></div><div class="goal"></div><div class="vaults"></div></div>
  <div class="ring"></div><div class="marks"></div><div class="cross"></div><div class="hitx"></div>
  <div class="say"></div><div class="prompt"></div><div class="alerts"></div>
  <div class="foot"><div class="room"></div><div class="meters"><div class="seen"><label></label><div class="bar"><i></i></div></div><div class="loud"><label></label><div class="bar"><i></i></div></div></div><div class="hp"><i></i></div></div>
  <div class="kit"></div><div class="watch"></div><div class="big"></div><div class="flash"></div><div class="eyes"></div>
</div>`);
const $ = (s: string) => root.querySelector<HTMLElement>(s)!;
const text = (n: HTMLElement, s: string) => void (n.textContent !== s && (n.textContent = s));
const html = (n: HTMLElement, s: string) => void (n.dataset.was !== s && ((n.dataset.was = s), (n.innerHTML = s)));
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The key for something, as it is called on what the player holds. */
export const KEY = {
  use: () => (S.gamepad ? buttonFor('ability') : keyName(keyFor('KeyE'))),
  second: () => (S.gamepad ? buttonFor('swap') : keyName(keyFor('KeyQ'))),
  low: () => (S.gamepad ? buttonFor('burst') : keyName(keyFor('KeyC'))),
  up: () => (S.gamepad ? buttonFor('jump') : keyName(keyFor('Space'))),
  run: () => (S.gamepad ? buttonFor('sprint') : keyName(keyFor('ShiftLeft'))),
  reload: () => (S.gamepad ? buttonFor('reload') : keyName(keyFor('KeyR'))),
  fire: () => (S.gamepad ? buttonFor('fire') : 'Left click'),
  aim: () => (S.gamepad ? buttonFor('alt') : 'Right click'),
};

/** A noise as a mark round the middle of the screen: which way it came from, how clear it was, and from which floor. */
interface Heard {
  at: THREE.Vector3;
  k: number;
  t: number;
  kind: string;
  node: HTMLElement;
}
const KINDS: Partial<Record<Noise['kind'], string>> = { heavy: 'guard', shot: 'shot', smash: 'guard', scan: 'tool', trap: 'alarm', decoy: 'noise', glass: 'glass', vault: 'alarm', takedown: 'alarm' };

export class Hud {
  private heardNow: Heard[] = [];
  private alerts: { node: HTMLElement; t: number }[] = [];
  private pins = new Map<string, HTMLElement>();
  private sayT = 0;
  private bigT = 0;
  private hitT = 0;
  private loud = 0;

  constructor() {
    document.getElementById('hud')!.append(root);
    document.body.classList.add('heist');
  }
  clear() {
    for (const a of this.alerts.splice(0)) a.node.remove();
    for (const h of this.heardNow.splice(0)) h.node.remove();
    this.sayT = this.bigT = this.loud = 0;
  }

  /** One line in the middle. */
  say(s: string, seconds = 2.6) {
    text($('.say'), s);
    this.sayT = seconds;
  }
  /** Big letters, for the moments that matter. */
  big(s: string, small = '', kind = '', seconds = 3) {
    html($('.big'), `${safe(s)}<small>${safe(small)}</small>`);
    $('.big').dataset.kind = kind;
    this.bigT = seconds;
  }
  alert(s: string, kind = '', seconds = 6) {
    const node = make(`<div data-kind="${kind}"></div>`);
    node.textContent = s;
    $('.alerts').append(node);
    this.alerts.push({ node, t: seconds });
    if (this.alerts.length > 4) this.alerts.shift()!.node.remove();
  }
  hit() {
    this.hitT = 0.25;
  }
  /** The screen goes red or white for a moment. */
  flash(kind: string) {
    const f = $('.flash');
    f.className = 'flash';
    void f.offsetWidth;
    f.className = `flash ${kind}`;
  }
  /** `k` is how clearly it was heard. */
  heard(n: Noise, k: number, friend: boolean) {
    const kind = friend ? 'friend' : KINDS[n.kind] ?? 'soft';
    const near = this.heardNow.find((h) => h.kind === kind && h.at.distanceTo(n.at) < 4);
    if (near) {
      near.at.copy(n.at);
      near.k = Math.max(near.k * 0.7, k);
      near.t = 1;
      return;
    }
    if (this.heardNow.length > 9) this.heardNow.shift()!.node.remove();
    const node = make(`<div class="noise" data-kind="${kind}"><i></i><b></b></div>`);
    $('.ring').append(node);
    this.heardNow.push({ at: n.at.clone(), k, t: 1, kind, node });
  }
  /** How loud the player just was, 0 to 1. */
  made(k: number) {
    this.loud = Math.max(this.loud, k);
  }

  update(game: Game, eyes: number, mine: number, camera: THREE.PerspectiveCamera, dt: number, now: { prompt: string; gadget: Gadget; aim: boolean; aimed: boolean; seen: boolean; zoom: boolean }) {
    const r = game.round;
    const spy = game.spy(mine);
    const f = game.fighters[eyes];
    const side = spy ? 'spy' : 'guard';
    root.dataset.side = side;
    root.dataset.phase = r.phase;
    const us = teamOf(mine);
    text($('.us'), `${spy ? 'Spies' : 'Guards'} ${r.wins[us]}`);
    text($('.them'), `${r.wins[1 - us]} ${spy ? 'Guards' : 'Spies'}`);
    const left = Math.ceil(r.left);
    text($('.clock'), r.phase === 'ready' ? `Round ${r.n}` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    $('.clock').classList.toggle('late', r.phase === 'play' && r.left < 30 && !r.slow);
    // Why the clock is slow, for both sides
    const slow = r.phase === 'play' && r.slow;
    $('.top').classList.toggle('slowed', slow);
    text($('.slow'), !slow ? '' : r.left > 0 ? 'A vault is being opened: the clock is slowed' : spy ? 'Extra time: do not let go of the vault' : 'Extra time: get the spy off the vault');
    const n = opened(r);
    text($('.goal'), spy
      ? exitsOpen(r) ? 'You have the seeds. Get out by any exit' : `Open ${VAULT.need - n} more ${VAULT.need - n === 1 ? 'vault' : 'vaults'}`
      : exitsOpen(r) ? 'They have the seeds. Stop them at the exits' : 'Guard the vaults until time is up');
    html($('.vaults'), heist.vaults.map((v, i) => `<div class="${r.vaults[i] >= 1 ? 'open' : (spy ? r.vaults[i] > 0 : r.vaults[i] >= VAULT.alarm) && game.busy[i] > 0 ? 'busy' : ''}"><span>${v.room}</span><u><i style="width:${Math.round((spy || r.vaults[i] >= VAULT.alarm ? r.vaults[i] : 0) * 50) * 2}%"></i></u></div>`).join(''));

    // ---- noises
    const cos = Math.cos(f.look);
    const sin = Math.sin(f.look);
    this.heardNow = this.heardNow.filter((h) => {
      h.t -= dt / 1.1;
      if (h.t <= 0) return h.node.remove(), false;
      const dx = h.at.x - f.pos.x;
      const dz = h.at.z - f.pos.z;
      const a = Math.atan2(cos * dx - sin * dz, -(sin * dx + cos * dz));
      const near = Math.hypot(dx, dz) < 1.2;
      const up = floorOf(h.at.y) - floorOf(f.pos.y);
      h.node.style.transform = `rotate(${a}rad)`;
      h.node.style.opacity = String(Math.min(1, h.t * 1.6) * (0.35 + 0.65 * h.k));
      h.node.classList.toggle('near', near);
      h.node.style.setProperty('--w', `${26 + 60 * h.k}px`);
      const b = h.node.lastElementChild as HTMLElement;
      text(b, up > 0 ? '▲' : up < 0 ? '▼' : '');
      b.style.transform = `rotate(${-a}rad)`;
      return true;
    });

    // ---- pins on things in the building
    const live = new Set<string>();
    const pin = (id: string, at: THREE.Vector3 | [number, number, number], label: string, kind: string, always = false) => {
      point.set(...(Array.isArray(at) ? at : (at.toArray() as [number, number, number])));
      const away = point.distanceTo(camera.position);
      point.project(camera);
      if (point.z > 1 || Math.abs(point.x) > 1.05 || Math.abs(point.y) > 1.05) return;
      live.add(id);
      let node = this.pins.get(id);
      if (!node) $('.marks').append((node = make('<div class="pin"><i></i><span></span></div>'))), this.pins.set(id, node);
      node.dataset.kind = kind;
      node.style.transform = `translate(${((point.x + 1) / 2) * innerWidth}px, ${((1 - point.y) / 2) * innerHeight}px)`;
      node.style.opacity = String(always ? 1 : Math.max(0.35, Math.min(0.9, 1.2 - away / 45)));
      text(node.lastElementChild as HTMLElement, label && away > 4 ? `${label} ${Math.round(away)} m` : label);
    };
    if (r.phase !== 'end') {
      if (!exitsOpen(r)) heist.vaults.forEach((v, i) => r.vaults[i] < 1 && pin(`v${i}`, [v.at[0], v.at[1] + 2.1, v.at[2]], v.room, !spy && r.vaults[i] >= VAULT.alarm && game.busy[i] > 0 ? 'alarm' : 'vault'));
      else heist.exits.forEach((e, i) => pin(`e${i}`, [e.at[0], e.at[1] + 1.6, e.at[2]], e.name, 'exit'));
      const mate = mine ^ 1;
      if (mate !== eyes && game.active(mate)) pin('mate', at.copy(game.fighters[mate].pos).setY(game.fighters[mate].pos.y + (spy ? 1.9 : 2.7)), r.seats[mate].name, 'mate');
      // What scanners show, and only guards have those
      if (!spy) game.marks.forEach((m, i) => pin(`m${i}`, at.copy(m.at).setY(m.at.y + 0.7), 'Movement', 'scan', true));
      if (!spy) r.traps.forEach((t) => pin(`t${t.id}`, [t.at[0], t.at[1] + 0.3, t.at[2]], '', 'trap'));
    }
    for (const [id, node] of this.pins) if (!live.has(id)) node.remove(), this.pins.delete(id);

    // ---- the player's own state
    const playing = game.active(eyes) && r.phase === 'play';
    const seat = r.seats[eyes];
    text($('.room'), roomAt(f.pos.x, f.pos.y, f.pos.z));
    const lit = f.how === 'hide' ? 0 : f.shown;
    const word = f.how === 'hide' ? 'Hidden' : lit < 0.2 ? 'Dark' : lit < 0.42 ? 'Dim' : 'In the light';
    text($('.seen label'), word);
    $('.seen').dataset.k = f.how === 'hide' || lit < 0.2 ? 'dark' : lit < 0.42 ? 'dim' : 'lit';
    $('.seen i').style.width = `${Math.round(lit * 100)}%`;
    this.loud = Math.max(0, this.loud - dt * 1.1);
    text($('.loud label'), this.loud < 0.12 ? 'Silent' : this.loud < 0.4 ? 'Quiet' : 'Loud');
    $('.loud i').style.width = `${Math.round(this.loud * 100)}%`;
    $('.hp i').style.width = `${seat.hp}%`;
    $('.hp').hidden = !spy || seat.hp >= 100;
    $('.foot').hidden = !game.active(eyes);
    $('.meters').hidden = !spy;
    $('.eyes').classList.toggle('on', now.seen && playing);

    const kit = game.kits[mine];
    const cell = (key: string, name: string, state: string, cls = '') => `<div class="${cls}"><kbd>${safe(key)}</kbd><span>${name}</span><b>${state}</b></div>`;
    if (!game.active(mine)) html($('.kit'), '');
    else if (spy)
      html($('.kit'), GADGET_ORDER.map((g, i) => cell(S.gamepad ? (g === now.gadget ? KEY.fire() : '') : String(i + 1), GADGETS[g].name, String(r.seats[mine].gear[g]), `${g === now.gadget ? 'on' : ''} ${r.seats[mine].gear[g] ? '' : 'none'}`)).join(''));
    else {
      const wait = (t: number) => (t > 0 ? `${Math.ceil(t)} s` : 'ready');
      html($('.kit'), cell(KEY.reload(), kit.reload > 0 ? 'Reloading' : 'Rounds', `${kit.reload > 0 ? '…' : kit.mag}/${GUN.mag}`, kit.mag ? 'on' : 'none')
        + cell(KEY.use(), 'Scanner', wait(kit.scan), kit.scan > 0 ? 'none' : '') + cell(KEY.second(), 'Alarm', kit.trap > 0 ? wait(kit.trap) : `${r.traps.filter((t) => t.by === mine).length}/${TRAP.most} out`, kit.trap > 0 ? 'none' : '')
        + cell(KEY.low(), 'Torch', f.torch ? 'on' : 'off') + cell(KEY.up(), 'Bang', ''));
    }
    html($('.prompt'), playing && eyes === mine ? now.prompt : '');
    const cross = $('.cross');
    cross.hidden = !playing || (spy && !now.aim);
    cross.classList.toggle('on', now.aimed);
    cross.classList.toggle('zoom', now.zoom);
    this.hitT -= dt;
    $('.hitx').classList.toggle('on', this.hitT > 0);
    const back = r.seats[mine].back;
    html($('.watch'), r.phase !== 'play' || game.active(mine) ? '' : back !== null
      ? `<b>A spy took you down</b>You are back in ${Math.max(1, Math.ceil(back))} s${eyes !== mine ? ` · watching ${safe(seat.name)}` : ''}`
      : `<b>You are out until the next round</b>${eyes !== mine ? `Watching ${safe(seat.name)}` : ''}`);

    if ((this.sayT -= dt) <= 0) text($('.say'), '');
    $('.big').classList.toggle('on', (this.bigT -= dt) > 0);
    this.alerts = this.alerts.filter((a) => ((a.t -= dt) > 0 ? true : (a.node.remove(), false)));

  }
}
const point = new THREE.Vector3();
const at = new THREE.Vector3();
