/**
 * Kill cams: after a death, and for everyone at the end of a round, the last seconds again as the killer saw them.
 * It is drawn from this screen's own record with stand-ins, in the same arena, while the real fight carries on unseen.
 */
import * as THREE from 'three';
import { act, animateAvatar, flinch, moments, recoil } from './animate.ts';
import { beats, gunOf } from './ammo.ts';
import { barrelOf, launcherFires, shade } from './bodies.ts';
import { rocketGeo, UPV } from './combat.ts';
import { el } from './dom.ts';
import { startFall, stepFall, type Fall } from './falls.ts';
import { poseField } from './fighters.ts';
import { CLOSES, Fx } from './fx.ts';
import { makeGun, type Gun } from './gun.ts';
import { makeVisor, muzzleOf, otherHands, plateOf, poseHands, seamOf, spentOf, throwHand, type Visor } from './hands.ts';
import { span } from './hud.ts';
import { icon, iconFor } from './icons.ts';
import { keyFor, keyName } from './input.ts';
import { buttonFor } from './gamepad.ts';
import { buildAvatar, disposeAvatar, fitShield, makeField, makeShield, setGhost, showShield } from './models.ts';
import { packet } from './net.ts';
import { burst } from './plates.ts';
import { FIGHTERS } from './post.ts';
import type { Pose, Rig } from './rig.ts';
import { FIELD, HEALTH } from './rules.ts';
import { camera, plain, scene, stage } from './scene.ts';
import { newPile, onPile, updateScrap } from './scrap.ts';
import { hearReplay, play, type SoundName, type SoundOptions } from './sound.ts';
import { me, remotes, rules, S, settings, standings } from './state.ts';
import { HITBOX, PROJ, SIZES, SLUG, SUITS } from './suits.ts';
import { Clip, flightAt, GUNS, lengthOf, newLook, pace, pickMoment, pulledOut, Tape, type Aim, type EventKind, type Flight, type Look, type TapeEvent } from './tape.ts';
import { HIP, NEAR } from './view.ts';
import { current } from './world.ts';

/** Seconds from dying to the replay, how long before the hit it starts and how long after it ends. */
const DEATH = { wait: 0.7, lead: 2.3, tail: 0.6 };
/** The same for the winning kill, which has slow motion at the hit. The wait is from the kill, so its end is on record. */
const FINAL = { wait: 1, lead: 3, tail: 1 };
/** Seconds until a fighter is back after dying, as in `die` in combat.ts. */
const RESPAWN = 3;
const YOU = 0xffb43c;

interface Kill {
  killer: string;
  victim: string;
  at: number;
}

/** What is being recorded, the copy a death is shown from, and the kill that would win the round if it ended now. */
const tape = new Tape();
const spare = new Tape();
const best = new Tape();

let round = 0;
let map = '';
let phase = '';
/** this player's death, until its replay starts */
let died: Kill | undefined;
/** the last kill of everyone this round, and the one that put someone in the lead: first to be copied, then kept in `best` */
const kills = new Map<string, Kill>();
let leading: Kill | undefined;
let kept: Kill | undefined;
/** the kill that won the round, until its replay starts */
let winning: Kill | undefined;

/** Puts something on record. Called where it is seen, so the record holds what this screen showed. */
export const note = (kind: EventKind, by: string, points: THREE.Vector3[], what = '', n = 0) => tape.event(kind, S.now, by, points, what, n);

/** Someone was killed. Called before the score changes. */
export function killed(killer: string, victim: string) {
  const kill = { killer, victim, at: S.now };
  if (victim === me.id) died = kill;
  if (killer === victim) return;
  kills.set(killer, kill);
  const rows = standings();
  const score = (rows.find((r) => r.id === killer)?.k ?? 0) + 1;
  if (S.match.phase === 'play' && rows.every((r) => r.id === killer || r.k <= score)) leading = kill;
}

/** Called every frame of the game, after everyone has moved. */
export function updateReplay() {
  const { now } = S;
  if (map !== current.id || round !== S.match.n) {
    stop();
    tape.clear(now);
    kills.clear();
    died = leading = kept = winning = undefined;
    map = current.id;
    round = S.match.n;
  }
  if (me.deployed) {
    set ??= build();
    if (tape.due(me.id, now)) tape.sample(me.id, me.name, me.color, now, exactly());
  }
  for (const [id, r] of remotes) {
    const s = r.seen && tape.due(id, now) && r.packet();
    if (s) tape.sample(id, r.name, r.color, now, s);
  }
  if (leading && now - leading.at > FINAL.wait) {
    best.copy(tape);
    kept = leading;
    leading = undefined;
  }

  if (S.match.phase !== phase) {
    if (S.match.phase === 'end' && phase === 'play') roundOver(now);
    else if (S.match.phase !== 'end') winning = undefined;
    phase = S.match.phase;
  }
  if (show && (show.final ? phase !== 'end' : !me.dead)) stop();
  if (!me.dead) died = undefined;
  if (winning && now - winning.at >= FINAL.wait) {
    if (winning !== kept) best.copy(tape);
    kept = winning;
    begin(best, winning, true);
    winning = undefined;
  } else if (died && now - died.at >= DEATH.wait && !mayWin(died)) {
    if (settings.replays && !document.hidden && phase !== 'end') {
      spare.copy(tape);
      begin(spare, died, false);
    }
    died = undefined;
  }
  if (!winning && !show) document.body.classList.remove('replay');
  if (show) run(show, now);
}

/** This player in the same numbers as everyone else, but not rounded: when they are the killer, the aim is exact. */
function exactly() {
  const s = packet();
  me.pos.toArray(s);
  s[3] = me.yaw;
  s[4] = me.pitch;
  return s;
}

/** The host is about to call the round over because of this kill, so the replay of it is the one for everyone. */
const mayWin = (k: Kill) => {
  const score = standings().find((r) => r.id === k.killer)?.k ?? 0;
  return S.match.phase === 'play' && S.now - k.at < 1.5 && k.killer !== k.victim && (score >= rules.kills || S.match.left <= 0);
};

function roundOver(now: number) {
  stop();
  died = undefined;
  const kill = kills.get(S.match.win);
  // A lead can be old by the time the clock runs out. Its kill was kept when it happened
  if (!me.deployed || document.hidden || !kill || (kill !== kept && now - kill.at > 3)) return;
  winning = kill;
  // Keeps the results back until it is over
  document.body.classList.add('replay');
}

// ---- the set: everything a replay is drawn with, made once

interface Kit {
  root: THREE.Group;
  camera: THREE.PerspectiveCamera;
  fx: Fx;
  gun: Gun;
  holder: THREE.Group;
  visor: Visor;
  hands: ReturnType<typeof otherHands>;
  pile: ReturnType<typeof newPile>;
}
let set: Kit | undefined;

function build(): Kit {
  const root = new THREE.Group();
  root.visible = false;
  const cam = new THREE.PerspectiveCamera(72, 1, camera.near, camera.far);
  cam.rotation.order = 'YXZ';
  const fx = new Fx(root, cam);
  const gun = makeGun(0xffffff);
  const holder = new THREE.Group();
  holder.scale.setScalar(NEAR);
  holder.add(gun.group, gun.lance.group);
  const visor = makeVisor();
  cam.add(holder, visor.group, ...gun.hands.map((h) => h.group));
  const pile = newPile();
  root.add(cam, pile.group);
  scene.add(root);
  const at = new THREE.Vector3();
  const hands = otherHands();
  const spot = (f: () => THREE.Vector3) => {
    if (!holder.visible || !show) return;
    hands(owner(show), show.at, () => at.copy(f()));
    return at.clone();
  };
  fx.barrel = () => {
    const p = spot(() => muzzleOf(gun).getWorldPosition(at));
    return p && { p, scale: NEAR * 0.75 };
  };
  fx.gun = (from, single) => barrelOf([...show!.actors.values()].filter((a) => !a.look.dead).map((a) => ({ avatar: a.avatar, pos: a.look.pos, suit: a.look.suit })), from, single);
  fx.well = () => spot(() => spentOf(gun).localToWorld(at.set(0, -0.15, 0)));
  return { root, camera: cam, fx, gun, holder, visor, hands, pile };
}

// ---- showing one

/** A stand-in for someone, with the model they would have in the game. */
interface Actor {
  id: string;
  color: number;
  look: Look;
  holder: THREE.Group;
  avatar: THREE.Group;
  shield: THREE.Mesh;
  ghost: boolean;
  /** speed, for the way they fall */
  vel: THREE.Vector3;
  /** the last hit they took */
  push: THREE.Vector3;
  blown: boolean;
  dead: boolean;
  fall?: Fall;
  gone: boolean;
}

interface Show {
  clip: Clip;
  final: boolean;
  /** when it began, in the game's time, and when the death it shows was */
  began: number;
  last: number;
  died: number;
  /** where it is on the tape */
  at: number;
  actors: Map<string, Actor>;
  rockets: { f: Flight; mesh: THREE.Mesh; pos: THREE.Vector3; kind: number }[];
  fields: { t: number; g: THREE.Group }[];
  /** first person: how far the gun is kicked back, the stride, and when the last shot was */
  kick: number;
  stride: number;
  walk: number;
  shot: number;
  hit: number;
  aim: Aim;
  ear: { pos: THREE.Vector3; yaw: number; speed: number };
}
/** The replay on the screen, if there is one. */
export let show: Show | undefined;

function begin(from: Tape, kill: Kill, final: boolean) {
  set ??= build();
  const m = pickMoment(from, kill.killer, kill.victim, kill.at);
  const { lead, tail } = final ? FINAL : DEATH;
  const clip = new Clip(from, m, lead, tail);
  const { root, camera: cam, fx, gun, visor } = set;
  show = {
    clip, final, began: S.now, last: S.now, died: kill.at, at: clip.start, actors: new Map(), rockets: [], fields: [],
    kick: 0, stride: 0, walk: 0, shot: -9, hit: -9, aim: { yaw: 0, pitch: 0 }, ear: { pos: new THREE.Vector3(), yaw: 0, speed: 1 },
  };
  if (!final) me.respawnAt = Math.max(kill.at + RESPAWN, S.now + lengthOf(clip, clip.start, false));
  for (const t of from.tracks) if (t.count && (t.id === m.victim || from.look(t.id, clip.start, newLook()) || from.look(t.id, m.t, newLook()))) enter(t.id, t.color);
  for (const e of from.between(clip.start - FIELD.seconds, clip.start)) if (e.kind === 'field') raise(e);
  // As in the live fight: the same number of lights keeps every material as it is
  fx.setQuality(!!plain);
  fx.newMap();
  fx.shake = 0;
  fx.flying = show.rockets;
  const tint = from.track(m.killer)?.color ?? 0xffffff;
  gun.tint(tint);
  const { killer } = clip;
  set.hands(owner(show), show.at, () => {
    gun.paint(plateOf(), seamOf());
    visor.paint(plateOf(), seamOf());
    // Afresh, not from where the last one ended
    poseHands(gun, set!.holder, NEAR, false);
  });
  root.visible = true;
  stage.on = { root, camera: cam, fx };
  hearReplay(show.ear);
  document.body.classList.add('replay');

  // ---- who, with what, and what they had left
  const name = (id: string) => (id === me.id ? 'You' : (from.track(id)?.name ?? 'Someone'));
  const own = m.killer === m.victim;
  el.replayLabel.textContent = final ? 'Winning kill' : own ? 'That one was on you' : 'Killed by';
  el.replayName.textContent = final ? `${name(m.killer)} ▸ ${name(m.victim)}` : name(m.killer);
  el.replayName.style.color = '#' + (own ? YOU : tint).toString(16).padStart(6, '0');
  // The same icons as in the fight: what they wore before the name, what they used beside it
  const worn = icon(killer.suit);
  if (killer.suit !== 'marine') worn.style.color = '#' + SUITS[killer.suit].color.toString(16).padStart(6, '0');
  el.replayName.prepend(worn);
  const used = iconFor(m.weapon === SLUG.name ? SUITS.wraith.secondary.name : m.weapon);
  el.replayWhat.replaceChildren(
    ...(used ? [icon(used)] : []),
    span(own ? m.weapon : [killer.suit === 'marine' ? 'On foot' : SUITS[killer.suit].name, m.weapon].filter(Boolean).join(' · ')),
  );
  el.replayLeft.replaceChildren();
  if (!own && killer.hp >= 0) {
    const bar = (cls: string, part: number, text: string) => {
      const b = document.createElement('div');
      b.className = 'bar ' + cls;
      const i = document.createElement('i');
      i.style.width = `${Math.max(0, Math.min(1, part)) * 100}%`;
      b.append(i);
      el.replayLeft.append(b, span(text));
    };
    const { armor } = SUITS[killer.suit];
    if (killer.dead) el.replayLeft.append(span('Already down'));
    else {
      if (armor) bar('armor', killer.armor01, `${Math.round(killer.armor01 * armor)} armor left`);
      bar('hp', killer.hp / Math.max(HEALTH.full, killer.hp), `${killer.hp} health left`);
    }
  }
  el.replayMark.textContent = name(m.victim).toUpperCase();
  el.replayMark.classList.toggle('me', m.victim === me.id);
  hint();
}

function hint() {
  const plate = (text: string) => {
    const k = document.createElement('kbd');
    k.textContent = text;
    return k;
  };
  const key = (code: string) => plate(keyName(keyFor(code)));
  if (S.gamepad) return el.replayHint.replaceChildren(plate(buttonFor('jump')), 'Skip');
  // By touch there are buttons for it
  if (S.touch) return el.replayHint.replaceChildren();
  el.replayHint.replaceChildren(key('Space'), 'Skip');
  if (show?.final) el.replayHint.prepend(...(me.ready === S.match.n ? [span('Ready for a rematch'), ' \u2003 '] : [key('KeyR'), 'Rematch \u2003 ']));
}

/** Ends whatever is showing and hands the screen back to the game. */
function stop() {
  if (!show || !set) return;
  for (const a of show.actors.values()) drop(a);
  for (const r of show.rockets) (r.mesh.material as THREE.Material).dispose();
  set.root.remove(...show.rockets.map((r) => r.mesh), ...show.fields.map((f) => f.g));
  for (const f of show.fields) disposeAvatar(f.g);
  onPile(set.pile, () => updateScrap(99));
  // What was still in the air goes with it
  set.fx.update(99);
  set.root.visible = false;
  stage.on = undefined;
  hearReplay();
  show = undefined;
  document.body.classList.remove('replay');
}

/** Leaves the replay early: back to where the player would be without one. */
export function skip() {
  if (!show) return;
  if (!show.final) me.respawnAt = Math.max(S.now, show.died + RESPAWN);
  stop();
}

// Before the game's own keys, so that skipping does not also jump
addEventListener(
  'keydown',
  (e) => {
    // The first moment is for whoever was in the middle of a jump
    if (!S.locked || !show || e.code !== keyFor('Space') || e.repeat || S.now - show.began < 0.3) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    skip();
  },
  { capture: true },
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) skip();
});

function dress(a: Actor) {
  a.avatar = buildAvatar(a.look.suit, a.color);
  a.avatar.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m.material as THREE.Material).transparent) m.layers.enable(FIGHTERS);
  });
  a.holder.add(a.avatar);
  a.ghost = false;
  fitShield(a.shield, a.look.suit);
}

function enter(id: string, color: number) {
  const a = { id, color, look: newLook(), holder: new THREE.Group(), shield: makeShield(), vel: new THREE.Vector3(), push: new THREE.Vector3(), blown: false, dead: false, gone: false } as Actor;
  show!.clip.look(id, show!.at, a.look);
  a.dead = a.look.dead;
  a.holder.add(a.shield);
  dress(a);
  set!.root.add(a.holder);
  show!.actors.set(id, a);
}

function drop(a: Actor) {
  set!.root.remove(a.holder, a.avatar);
  disposeAvatar(a.avatar);
  disposeAvatar(a.shield);
}

const sound = (name: SoundName, o: SoundOptions = {}) => play(name, { ...o, past: true });

/** What poses of stand-ins give rise to belongs to the replay too, see bodies.ts. */
const theirs: typeof moments = {
  step: (p, power) => set!.fx.stomp(p, 0.35 * power),
  land: (p, scale, hard) => {
    if (scale > 1.3) set!.fx.stomp(p, hard * scale);
  },
  lock: (p, color, big) => {
    set!.fx.lockOn(p, color, big);
    sound('lock', { at: p, kind: big ? 'big' : undefined });
  },
  shed: (p, color) => {
    set!.fx.plateOff(p, color);
    sound('shed', { at: p });
  },
};

/** The killer, as the hands in first person need to know them. */
const owner = (s: Show) => {
  const { suit, suitT, held, reloadT, move, slideT } = s.actors.get(s.clip.m.killer)?.look ?? s.clip.killer;
  return { suit, suitT, held, reloadT, move, slideT, ads: false, nextShot: s.shot + 0.15 };
};

/** One frame of a replay. */
function run(s: Show, now: number) {
  const { clip } = s;
  const { fx, pile } = set!;
  const speed = pace(s.at, clip.m.t, s.final);
  const from = s.at;
  // By the game's clock, so that it ends when the player is due back however slow the page is
  s.at += (now - s.last) * speed;
  s.last = now;
  s.ear.speed = speed;
  if (s.at >= clip.end) return stop();
  const dt = s.at - from;
  const usual = { ...moments };
  Object.assign(moments, theirs);
  onPile(pile, () => {
    const first = film(s, dt);
    for (const e of clip.tape.between(from, s.at)) happen(s, e, first);
    fly(s, from, first);
    for (const e of clip.loose) if (e.t > from && e.t <= s.at) blast(s, points(e)[0], e.n, e.by);
    for (const a of s.actors.values()) pose(s, a, dt, first);
    if (first) gunView(s, dt);
    set!.holder.visible = first;
    for (const h of set!.gun.hands) h.group.visible = first;
    updateScrap(dt, set!.camera.position);
  });
  Object.assign(moments, usual);
  fx.update(dt);
  for (const f of s.fields) {
    const left = FIELD.seconds - (s.at - f.t);
    f.g.visible = left > 0;
    if (f.g.visible) poseField(f.g, left, s.at);
    if (left > CLOSES) fx.weigh(f.g.position, dt, f);
  }
  mark(s);
  if (s.final) hint();
}

/** Moves the camera. True when it looks out of the killer's own eyes. */
function film(s: Show, dt: number) {
  const { camera: cam, fx } = set!;
  const { clip } = s;
  const view = clip.camera(s.at, cam.position, s.aim);
  const k = s.actors.get(clip.m.killer);
  const out = k ? pulledOut(k.look.suit, k.look.suitT) : 0;
  const fov = view === 'killer' ? settings.fov - 10 * out : 62;
  if (cam.fov !== fov || cam.aspect !== camera.aspect) {
    cam.fov = fov;
    cam.aspect = camera.aspect;
    cam.updateProjectionMatrix();
  }
  // Shaking only rolls it, so the crosshair stays true
  cam.rotation.set(s.aim.pitch, s.aim.yaw, Math.sin(s.at * 47) * fx.shake * fx.shake * 0.07);
  cam.updateMatrixWorld(true);
  s.ear.pos.copy(cam.position).y -= 1.5;
  s.ear.yaw = s.aim.yaw;
  const first = view === 'killer' && out < 0.12 && !!k && !k.dead;
  el.replayCross.hidden = view !== 'killer';
  el.replayCross.classList.toggle('hit', s.at - s.hit < 0.07);
  if (first) {
    const speed = Math.hypot(k.vel.x, k.vel.z);
    s.walk += ((k.look.grounded && !k.look.slideT ? Math.min(1, speed / 8.5) : 0) - s.walk) * (1 - Math.exp(-10 * dt));
    s.stride += Math.min(speed, 14) * dt * 0.95;
  }
  return first;
}

/** The gun in the killer's hands: a bob, a kick, and what the hands do with it. */
function gunView(s: Show, dt: number) {
  const { gun, holder, hands, visor, camera: cam } = set!;
  s.kick *= Math.exp(-14 * dt);
  holder.position.set(HIP.x + Math.sin(s.stride) * 0.013 * s.walk, HIP.y - Math.abs(Math.cos(s.stride)) * 0.014 * s.walk, HIP.z + s.kick * 0.055).multiplyScalar(NEAR);
  holder.rotation.set(s.kick * 0.07, 0.05, Math.sin(s.stride) * 0.02 * s.walk);
  gun.bolt.position.z = Math.min(0.05, s.kick * 0.06);
  gun.heat.emissiveIntensity = s.kick * 1.5;
  hands(owner(s), s.at, () => {
    poseHands(gun, holder, NEAR, true);
    visor.pose(me.suit === 'marine' ? 0 : me.suitT, pulledOut(me.suit, me.suitT), cam);
  });
  if (!s.actors.get(s.clip.m.killer)?.look.suitT) visor.group.visible = false;
}

const was = new THREE.Vector3();

function pose(s: Show, a: Actor, dt: number, first: boolean) {
  const { fx, root, camera: cam } = set!;
  const { look } = a;
  const { suit, reloadT } = look;
  was.copy(look.pos);
  if (!a.dead || !a.fall) {
    if (!s.clip.look(a.id, s.at, look)) {
      a.holder.visible = false;
      return;
    }
  }
  const killer = a.id === s.clip.m.killer;
  if (look.suit !== suit) {
    if (a.fall) root.remove(a.avatar);
    if (look.suit === 'marine' && !look.dead && was.distanceToSquared(look.pos) < 36) burst(a.avatar, a.vel);
    a.holder.remove(a.avatar);
    disposeAvatar(a.avatar);
    a.fall = undefined;
    dress(a);
    if (look.suit === 'marine') (a.avatar.userData.rig as Rig).aux.eject = 0.75;
  }
  if (dt > 0 && !look.dead) a.vel.lerp(was.sub(look.pos).multiplyScalar(-1 / dt).clampLength(0, 40), 1 - Math.exp(-14 * dt));
  if (look.dead && !a.dead) {
    fx.death(look.pos);
    sound('death', { at: look.pos.clone() });
    if (a.id !== s.clip.m.killer || a.id === s.clip.m.victim) {
      a.holder.position.copy(look.pos);
      animateAvatar(a.avatar, look, s.at);
      a.holder.remove(a.avatar);
      root.add(a.avatar);
      a.avatar.position.copy(look.pos);
      a.avatar.rotation.set(0, look.yaw, 0);
      a.fall = startFall(a.avatar, look.pos, look.yaw, a.vel, a.push, a.blown);
    }
  } else if (!look.dead && a.dead && a.fall) {
    // Back again within the clip
    root.remove(a.avatar);
    disposeAvatar(a.avatar);
    a.fall = undefined;
    dress(a);
  }
  a.dead = look.dead;
  if (a.fall) {
    a.holder.visible = false;
    const gone = stepFall(a.fall, dt);
    (a.avatar.userData.rig as Rig).gone.value = gone;
    a.avatar.visible = gone < 1;
    if (a.id !== me.id) shade(a.avatar, 1 - 0.45 * Math.min(1, a.fall.t * 2.5));
    return;
  }
  a.holder.position.copy(look.pos);
  a.avatar.rotation.y = look.yaw;
  showShield(a.shield, look.shielded, look.protected);
  fx.follow(a.id, { ...look, fort: look.shielded && !look.protected, over: look.overT > 0 }, dt);
  // The killer's cloak has done its work; anyone else's still hides them
  const show = killer || a.id === s.clip.m.victim;
  a.holder.visible = !look.dead && (!look.cloaked || show) && !(killer && s.clip.viewAt(s.at) === 'killer' && (first || cam.position.distanceTo(look.pos) < 2.6));
  if (look.cloaked !== a.ghost) setGhost(a.avatar, (a.ghost = look.cloaked));
  animateAvatar(a.avatar, look, s.at, { armour: look.armor01, fort: look.shielded && !look.protected, over: look.overT > 0 });
  if (a.holder.visible && !look.cloaked && look.suit !== 'marine' && look.suitT >= 1) fx.weakSpot(a.avatar, look.suit, dt);
  if (look.reloadT < 1 && !look.dead) {
    for (const b of beats(reloadT, look.reloadT)) {
      const w = gunOf(look);
      const own = killer && first;
      if (b === 'out') fx.magazine(look.pos, look.yaw, SIZES[look.suit].height, w.casing ? 0x3a414c : w.color, own);
      sound('reload', { kind: b, at: own ? undefined : look.pos });
    }
  }
}

/** A push someone felt, for how they flinch and fall. */
function felt(a: Actor, x: number, z: number, amount: number, blown: boolean) {
  flinch(a.avatar, a.look.yaw, x, z, 0.25 + amount * 0.75);
  a.push.set(x, 0, z).setLength(0.2 + amount * 0.8);
  a.blown = blown;
}

const points = (e: TapeEvent) => Array.from({ length: e.size / 3 }, (_, i) => new THREE.Vector3(e.v[i * 3], e.v[i * 3 + 1], e.v[i * 3 + 2]));

function raise(e: TapeEvent) {
  const g = makeField(FIELD.radius, FIELD.height, SUITS.gyre.color);
  g.position.fromArray(e.v);
  g.visible = false;
  set!.root.add(g);
  show!.fields.push({ t: e.t, g });
}

/** Plays back something that happened. `first` when the killer is seen from the inside. */
function happen(s: Show, e: TapeEvent, first: boolean) {
  const { fx, camera: cam } = set!;
  const by = s.actors.get(e.by);
  const own = e.by === s.clip.m.killer && s.clip.viewAt(s.at) === 'killer';
  const list = points(e);
  const [p] = list;
  if (e.kind === 'shot') {
    const w = GUNS.get(e.what);
    const ends = list.slice(1);
    fx.shot(own && first ? cam.position.clone() : p, ends, w?.color ?? 0xffffff, w?.casing);
    sound('shot', { kind: e.what, at: own ? undefined : p });
    if (by) {
      recoil(by.avatar);
      if (e.what === SLUG.name) act(by.avatar, 'slug');
    }
    if (own) {
      s.shot = s.at;
      s.kick = Math.min(1.4, s.kick + 1);
      if (!first) fx.shake = Math.min(1, fx.shake + 0.07);
    }
    for (const a of s.actors.values()) {
      if (a === by || a.look.dead) continue;
      const [half, tall] = HITBOX[a.look.suit];
      const { x, y, z } = a.look.pos;
      const n = ends.filter((q) => Math.abs(q.x - x) < half + 0.35 && Math.abs(q.z - z) < half + 0.35 && q.y > y - 0.2 && q.y < y + tall + 0.2).length;
      if (!n) continue;
      felt(a, ends[0].x - p.x, ends[0].z - p.z, Math.min(1, (n * (w?.damage ?? 10)) / (a.look.suit === 'marine' ? 45 : 90)), false);
      if (own) landed(s);
    }
  } else if (e.kind === 'slam') {
    fx.slam(p, e.n);
    sound('slam', { at: p });
    shove(s, p, 7, e.by);
  } else if (e.kind === 'field') {
    raise(e);
    if (by) act(by.avatar, 'field');
    sound('ability', { kind: 'gyre', at: p });
  } else if (e.kind === 'drop') {
    fx.suitDrop(p, e.n);
    sound('suitDrop', { at: p });
  } else if (e.kind === 'break') {
    fx.suitBreak(p, e.n);
    sound('suitBreak', { at: p });
  }
}

function landed(s: Show) {
  s.hit = s.at;
  sound('hit');
}

/** Everyone near a blast is thrown about by it. */
function shove(s: Show, p: THREE.Vector3, reach: number, by: string) {
  for (const a of s.actors.values()) {
    if (a.look.dead) continue;
    const d = was.copy(a.look.pos).sub(p);
    const near = 1 - d.length() / reach;
    if (near <= 0 || (a.id === by && a.id !== s.clip.m.victim)) continue;
    felt(a, d.x || 0.01, d.z, 0.5 + near * 0.5, true);
    if (by === s.clip.m.killer && a.id !== by) landed(s);
  }
}

/** Rockets and grenades: they leave, fly and go off. */
function fly(s: Show, from: number, first: boolean) {
  const { root } = set!;
  const { clip } = s;
  for (const f of clip.flights) {
    if (f.t1 <= from) continue;
    let r = s.rockets.find((x) => x.f === f);
    if (!r && f.t0 <= s.at) {
      const P = PROJ[f.kind] ?? PROJ[0];
      const mesh = new THREE.Mesh(rocketGeo, new THREE.MeshBasicMaterial({ color: P.color }));
      mesh.scale.setScalar(P.size);
      r = { f, mesh, pos: mesh.position, kind: f.kind };
      flightAt(f, Math.max(f.t0, from), r.pos);
      root.add(mesh);
      s.rockets.push(r);
      if (f.t0 > from) {
        const by = s.actors.get(f.by);
        const own = f.by === clip.m.killer && clip.viewAt(s.at) === 'killer';
        sound('launch', { kind: f.kind, at: own ? undefined : f.o });
        if (by) {
          if (f.kind !== 2) recoil(by.avatar, f.kind === 1 ? 0.7 : 1.6);
          act(by.avatar, (['siege', 'salvo', 'throw', 'lob'] as Pose[])[f.kind] ?? 'throw');
          launcherFires(by, f.kind, set!.fx);
        }
        if (own && first && f.kind === 2) set!.hands(owner(s), s.at, throwHand);
      }
    }
    if (!r) continue;
    was.copy(r.pos);
    flightAt(f, s.at, r.pos);
    if (was.sub(r.pos).lengthSq() > 1e-6) r.mesh.quaternion.setFromUnitVectors(UPV, was.normalize().negate());
    if (f.t1 > s.at) continue;
    s.rockets.splice(s.rockets.indexOf(r), 1);
    root.remove(r.mesh);
    (r.mesh.material as THREE.Material).dispose();
    blast(s, f.p, f.kind, f.by);
  }
}

function blast(s: Show, p: THREE.Vector3, kind: number, by: string) {
  const { splash } = PROJ[kind] ?? PROJ[0];
  set!.fx.explosion(p, splash, kind);
  sound('explode', { kind, at: p });
  shove(s, p, splash + 1, by);
}

/** Keeps the name tag over the victim's head. */
function mark(s: Show) {
  const a = s.actors.get(s.clip.m.victim);
  if (!a) return void (el.replayMark.hidden = true);
  const p = was.copy(a.fall ? a.fall.p : a.look.pos);
  p.y += a.fall ? 0.9 : SIZES[a.look.suit].height + 0.35;
  p.project(set!.camera);
  el.replayMark.hidden = p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05;
  el.replayMark.style.left = `${(p.x + 1) * 50}%`;
  el.replayMark.style.top = `${(1 - p.y) * 50}%`;
}
