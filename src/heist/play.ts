/** The spies and guards mode on this screen: keys, camera, what is drawn and heard. The round itself is in game.ts. */
import * as THREE from 'three';
import { mode, type Mode } from '../mode.ts';
import { me, settings, S } from '../state.ts';
import { camera, fx, renderer, scene, showArena, sun, fill, mood } from '../scene.ts';
import { input, keys } from '../input.ts';
import { updateMenu } from '../menu.ts';
import { loadMap } from '../world.ts';
import { moveArm, newArm } from '../arm.ts';
import { viewGun, myHolder } from '../view.ts';
import { inspect } from '../sound.ts';
import { placeDrones } from '../fighters.ts';
import { updatePads } from '../pads.ts';
import { heist, roomAt } from './map.ts';
import { buildHeist, lamps } from './build.ts';
import { Game, type News } from './game.ts';
import { makeRifle, rifle } from './gun.ts';
import { HeistBots } from './bots.ts';
import { Stage } from './draw.ts';
import { Hud, KEY } from './hud.ts';
import { chime, sound } from './sounds.ts';
import { beamNear, inDuct, lockerNear, newWant, pipeFrom, pipeNear, zipNear } from './move.ts';
import { GADGET_ORDER, GADGETS, GUARD, GUN, LOUD, ROUND, SPY, type Gadget } from './numbers.ts';
import { clear } from './light.ts';
import { botSeat, guardsOf, handsFull, heard, lookDir, matchOver, newRound, sees, sideOf, spiesOf, tallOf, teamOf, type Noise } from './rules.ts';
import { room, startRoom } from './room.ts';
import { drawSetup, onPick, picked } from './setup.ts';

export const game = new Game();
export const bots = new HeistBots(game);
/** The player's seat, or -1 when all are taken and they watch. */
export let seat = 0;
let hud: Hud;
let stage: Stage;

/** What the player holds down or has chosen. */
const my = { /** has been up a wall, so needs no telling */ climbed: false, low: false, gadget: 'dart' as Gadget, zoom: 0, bob: 0, kick: 0, eye: 1.6, dist: 3, fade: 0, seenT: 0, rush: 0, lean: 0, out: 0 };
const want = newWant();
const right = new THREE.Vector3();
const flat = new THREE.Vector3();
const fwd = new THREE.Vector3();
const pivot = new THREE.Vector3();
const at = new THREE.Vector3();
let arm = newArm();
let lastYaw = 0;

export function take(next: number) {
  if (seat === next) return;
  if (seat >= 0) game.own(seat, game.host && game.round.seats[seat].bot);
  seat = next;
  if (seat < 0) return;
  game.own(seat, true);
  me.yaw = game.fighters[seat].look;
  me.pitch = 0;
  Object.assign(my, { low: game.fighters[seat].low, gadget: 'dart' });
  if (S.online && me.deployed) begun();
}

/** Tells the player their side, when a round begins for them. */
export function begun() {
  const { round: r } = game;
  if (r.phase === 'end') return;
  const spy = game.spy(seat);
  const under = r.phase === 'play' ? 'The round is under way. ' : '';
  hud.big(spy ? 'You are a spy' : 'You are a guard', under + (spy ? 'Open two vaults, then get out. Stay in the dark' : 'Guard the seeds. Look, listen, and watch your back'), '', ROUND.ready);
}

/** Whose eyes this screen looks through: the player's own, or their partner's while they are out. */
export function eyes() {
  if (seat < 0) return game.round.seats.findIndex((_, i) => game.active(i) && game.spy(i)) >= 0 ? spiesOf(game.round).find((i) => game.active(i))! : 0;
  const mate = seat ^ 1;
  return !game.active(seat) && game.active(mate) && game.round.phase === 'play' ? mate : seat;
}

// ---- what happens, as the player hears and reads it

function onNoise(n: Noise) {
  bots.hear(n);
  const who = seat < 0 ? eyes() : seat;
  if (!me.deployed) return;
  const mine = n.by === seat;
  if (mine) {
    hud.made(Math.min(1, n.loud / LOUD.run));
    return sound(n, 1, true);
  }
  const ear = game.active(who) ? who : eyes();
  // Someone who only watches hears what their partner hears
  const k = heard(game.fighters[ear].pos, n);
  if (k <= 0.03) return;
  sound(n, k, ear === n.by);
  if (ear !== n.by) hud.heard(n, k, n.by >= 0 && teamOf(n.by) === teamOf(who));
}

function onNews(k: News, n: number) {
  bots.news(k, n);
  const { round: r } = game;
  const spy = seat < 0 || game.spy(seat);
  const name = (s: number) => (s === seat ? 'You' : r.seats[s].name);
  const vault = heist.vaults[n]?.room;
  if (k === 'lamp') lamps.show(game.light.out);
  if (k === 'round') {
    lamps.show(game.light.out);
    if (seat >= 0) (me.yaw = game.fighters[seat].look), (me.pitch = 0);
    Object.assign(my, { low: false, gadget: 'dart' });
    hud.clear();
    arm = newArm();
  }
  if (!me.deployed) return;
  if (!['round', 'lamp', 'hurt', 'grabbed', 'freed', 'back'].includes(k)) chime(k);
  switch (k) {
    case 'round':
      if (seat >= 0) begun();
      break;
    case 'go':
      hud.big('Go', '', '', 1);
      if (spy && seat >= 0 && !my.climbed) hud.say(`Run at a wall to climb it: hold ${KEY.run()} and go`, 6);
      break;
    case 'alarm':
      if (!spy) hud.alert(`Someone is at the vault: ${vault}`, 'alarm', 8);
      break;
    case 'opened':
      hud.alert(`${vault} is open`, spy ? 'good' : 'alarm', 8);
      break;
    case 'exits':
      hud.big(spy ? 'You have the seeds' : 'They have the seeds', spy ? 'Get out by any exit' : 'Stop them at the exits', spy ? 'good' : 'bad');
      break;
    case 'extra':
      hud.big('Extra time', spy ? 'Keep at the vault. Let go and it is over' : 'Get the spy off the vault and it is over', 'last');
      break;
    case 'trapped':
      hud.alert(`Alarm: ${roomAt(...r.trips.at)}`, 'alarm', 6);
      break;
    case 'hurt':
      if (n === seat) chime('hurt'), hud.flash('hurt'), (fx.shake = Math.min(1, fx.shake + 0.5));
      break;
    case 'out':
      hud.alert(`${name(n)} ${n === seat ? 'are' : 'is'} out`, spy ? 'alarm' : 'good');
      break;
    case 'last':
      hud.big('Last spy', n === seat ? 'It is all on you' : `${name(n)}, alone`, 'last');
      break;
    case 'grabbed':
      if (n === seat) chime('grabbed'), hud.flash('grab'), hud.say('A spy is on your back. Your partner can shoot them', 1.6);
      else if (n === (seat ^ 1)) chime('grabbed'), hud.alert(`${name(n)}: a spy is on my back`, 'alarm', 4);
      break;
    case 'freed':
      if (n === seat || (r.by === seat && spy)) chime('freed');
      break;
    case 'down':
      hud.alert(n === seat ? 'A spy tore out your power cell' : `${name(n)} is down`, spy ? 'good' : 'alarm');
      break;
    case 'back':
      if (!spy) hud.alert(`${name(n)} ${n === seat ? 'are' : 'is'} back`, 'good');
      if (n === seat) chime('back'), (me.yaw = game.fighters[seat].look), (me.pitch = 0);
      break;
    case 'end': {
      const won = seat >= 0 && r.won === teamOf(seat);
      chime(won ? 'win' : 'lose');
      const by = r.by === undefined ? '' : name(r.by);
      const why = { away: `${by} got away with the seeds`, sweep: 'Both guards were down at once', caught: 'Both spies are out', time: 'Time ran out' }[r.why!];
      hud.big(sideOf(r, r.won! * 2) === 'spy' ? 'Spies win' : 'Guards win', matchOver(r) ? `${why}. That decides the match` : why, won ? 'good' : 'bad', ROUND.end - 1);
      break;
    }
  }
}

/** The effects of what somebody did, on top of its noise. */
export function show(act: Parameters<Game['apply']>[0]) {
  if (act.k !== 'shot' && act.k !== 'dart') return;
  const b = new THREE.Vector3(...act.b);
  const f = game.fighters[act.s];
  if (act.k === 'shot') {
    const from = act.s === seat && eyes() === seat ? camera.localToWorld(new THREE.Vector3(0.16, -0.14, -0.7)) : stage.muzzle(f);
    fx.shot(from, [b], 0xffd9a0, 0.09);
    if (act.s === seat) {
      my.kick = 1;
      if (act.hit >= 0) hud.hit(), chime('hit');
    }
  } else {
    // Guards see where it hits. Where it came from only if they see the spy who shot it
    const from = new THREE.Vector3(...act.a).setY(act.a[1] - 0.2);
    const who = eyes();
    if (!game.spy(who) && sees(game.fighters[who], f, game.clouds) < 0.1) from.sub(b).setLength(0.8).add(b);
    fx.shot(from, [b], 0x5fe3c4);
  }
}

// ---- keys

const held = (code: string) => (keys.has(code) ? 1 : 0);
function clearKeys() {
  input.jumpPressed = input.burstPressed = input.altPressed = input.abilityPressed = input.firePressed = input.reloadPressed = input.swapPressed = false;
}

/** What a dart fired now would put out. */
const aim = { lamp: -1, trap: -1 };

function control(dt: number) {
  const f = game.fighters[seat];
  const spy = game.spy(seat);
  Object.assign(want, { ahead: 0, run: false, low: my.low, jump: false, use: false, slide: false, yaw: me.yaw });
  want.wish.set(0, 0, 0);
  lookDir({ yaw: me.yaw, pitch: me.pitch }, fwd);
  if (!S.locked) return void clearKeys();
  flat.set(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
  right.set(Math.cos(me.yaw), 0, -Math.sin(me.yaw));
  want.ahead = Math.max(-1, Math.min(1, held('KeyW') - held('KeyS') + input.moveY));
  const across = Math.max(-1, Math.min(1, held('KeyD') - held('KeyA') + input.moveX));
  want.wish.addScaledVector(flat, want.ahead).addScaledVector(right, across);
  if (want.wish.lengthSq() > 1) want.wish.normalize();
  want.run = keys.has('ShiftLeft');
  if (f.how === 'climb' && !input.jumpPressed) want.wish.copy(right).multiplyScalar(across);
  if (f.how === 'wall' && !my.climbed) (my.climbed = true), hud.say('', 0);
  if (game.active(seat) && game.round.phase === 'play') spy ? spyKeys(f) : guardKeys(f, dt);
  clearKeys();
}

function spyKeys(f: Game['fighters'][number]) {
  const speed = Math.hypot(f.vel.x, f.vel.z);
  if (input.burstPressed) {
    const flying = f.how === 'foot' && !game.movers[seat]!.body.grounded;
    if (f.how === 'hang') want.slide = true;
    // Off the wall, and quietly: crouch readies the roll
    else if (f.how === 'wall') want.slide = my.low = true;
    // On the way down it readies a roll
    else if (flying) my.low = true;
    else if (want.run && speed > SPY.walk * 1.2 && !my.low) want.slide = true;
    else my.low = !my.low;
  }
  // Running and jumping stand up by themselves
  if (my.low && !inDuct(f.pos) && f.how === 'foot' && (input.jumpPressed || (want.run && speed > 0.5 && !want.slide && !wasRun))) my.low = false;
  if (f.stunt === 'roll' && want.run) my.low = false;
  wasRun = want.run;
  want.low = my.low;
  want.jump = input.jumpPressed;
  if (input.abilityPressed) {
    if (game.victim(seat) >= 0) game.grab(seat);
    else if (game.trapNear(f.pos)) game.untrap(seat);
    else want.use = true;
  }
  if (input.swapPressed) {
    const has = GADGET_ORDER.filter((g) => game.round.seats[seat].gear[g]);
    my.gadget = has[(has.indexOf(my.gadget) + 1) % has.length] ?? my.gadget;
  }
  const from = camera.position;
  const reach = new THREE.Vector3().copy(from).addScaledVector(fwd, Math.max(0, my.dist));
  Object.assign(aim, my.gadget === 'dart' && input.altHeld ? game.aimed(reach, fwd) : { lamp: -1, trap: -1 });
  if (input.firePressed && f.how !== 'hide' && f.how !== 'over') {
    const ok = my.gadget === 'dart' ? game.dart(seat, reach, fwd) : game.throw(seat, my.gadget, fwd);
    if (handsFull(f)) chime('no'), hud.say('Both hands are busy', 1.2);
    else if (!ok && !game.round.seats[seat].gear[my.gadget]) chime('no');
  }
}
let wasRun = false;

function guardKeys(f: Game['fighters'][number], dt: number) {
  const kit = game.kits[seat];
  if (input.firePressed || (input.firing && kit.wait <= -0.05)) {
    if (!game.fire(seat, me.yaw, me.pitch) && !kit.mag && kit.reload <= 0) game.reload(seat);
  }
  if (input.reloadPressed) game.reload(seat);
  if (input.abilityPressed && !game.scan(seat)) chime('no');
  if (input.swapPressed && !game.trap(seat)) chime('no');
  if (input.jumpPressed) game.smash(seat);
  if (input.burstPressed) (f.torch = !f.torch), game.noise('torch', f.pos, LOUD.torch, seat);
  if (input.altHeld) want.run = false;
  void dt;
}

/** What the key for using things would do here. */
function prompt() {
  const f = game.fighters[seat];
  const key = (k: string, s: string) => `<kbd>${k}</kbd>${s}`;
  if (!game.spy(seat)) return game.lockerAhead(f) >= 0 ? key(KEY.up(), 'Bang on the locker') : '';
  if (game.victim(seat) >= 0) return key(KEY.use(), 'Tear out the power cell');
  if (f.how === 'climb') return key('', 'Forward and back to climb, sideways to step off').replace('<kbd></kbd>', '') + ` &nbsp; ${key(KEY.up(), 'Leap')}`;
  if (f.how === 'wall') return `Climb up, down and sideways &nbsp; ${key(KEY.up(), 'Leap')} &nbsp; ${key(KEY.low(), 'Let go')}`;
  if (f.how === 'hang') return `${key(KEY.up(), 'Up, or leap where you go')} &nbsp; ${key(KEY.low(), 'Let go')}`;
  if (f.how === 'hide') return key(KEY.use(), 'Out on the side you look at');
  if (f.how !== 'foot') return '';
  if (game.movers[seat]!.slick < 0.8) return 'Too smooth to climb';
  if (game.trapNear(f.pos)) return key(KEY.use(), 'Switch off the alarm');
  if (zipNear(f.pos) >= 0) return key(KEY.use(), 'Ride the line down');
  if (pipeNear(f.pos) >= 0 || pipeFrom(f.pos) >= 0) return key(KEY.use(), 'Climb the pipe');
  if (lockerNear(f.pos) >= 0) return key(KEY.use(), 'Hide in the locker');
  if (beamNear(f.pos) >= 0) return key(KEY.up(), 'Hang from the beam');
  const v = heist.vaults.findIndex(({ at: [x, y, z] }) => Math.hypot(f.pos.x - x, f.pos.z - z) < 2.1 && Math.abs(f.pos.y - y) < 1);
  if (v >= 0 && game.round.vaults[v] < 1) return game.busy[v] > 0 ? 'Opening the vault. Stay close and still' : 'Stay still to open the vault';
  return '';
}

// ---- the picture

function look(dt: number, who: number) {
  const f = game.fighters[who];
  const spy = game.spy(who);
  const mine = who === seat;
  const yaw = mine ? me.yaw : f.look;
  const pitch = mine ? me.pitch : f.pitch;
  const ease = (rate: number) => 1 - Math.exp(-rate * dt);
  lookDir({ yaw, pitch }, fwd);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const zooming = mine && input.altHeld && S.locked && f.how !== 'hide' ? 1 : 0;
  my.zoom += (zooming - my.zoom) * ease(16);
  me.ads = zooming > 0 && !spy;
  const speed = Math.hypot(f.vel.x, f.vel.z);
  const s = fx.shake * fx.shake * settings.motion;
  let fov: number;
  if (spy) {
    const tight = inDuct(f.pos);
    const eye = f.how === 'hang' ? 0.5 : f.how === 'wall' ? 1.2 : f.how === 'hold' ? 1.3 : f.how === 'hide' ? 1.5 : tight ? 0.5 : f.low ? 0.95 : 1.5;
    my.eye += (eye - my.eye) * ease(12);
    pivot.copy(f.pos).setY(f.pos.y + my.eye);
    // On a wall it looks from a little further out, so that along the wall there is something to see
    my.out += ((f.how === 'wall' ? 0.3 : 0) - my.out) * ease(8);
    pivot.x += Math.sin(f.yaw) * my.out;
    pivot.z += Math.cos(f.yaw) * my.out;
    const back = tight ? 1.5 : f.how === 'hang' ? 2.4 : f.how === 'hold' ? 4.2 : f.how === 'wall' ? 3.5 : f.how === 'hide' ? 2.6 : f.low ? 2.5 : 3.1;
    const place: [number, number, number] = [(tight ? 0.12 : 0.5) + my.zoom * 0.1, tight ? 0.12 : 0.18, back * (1 - my.zoom * 0.5)];
    const turn = Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw));
    moveArm(arm, { pos: f.pos, vel: f.vel, size: { half: 0.35, height: tallOf(f), step: 0.55 }, turning: turn / Math.max(dt, 1e-3) }, pivot, right, fwd, place, dt, camera.position);
    // Only something that pushes the camera in makes the body fade: a ninja is slim, and is meant to be seen
    // On a bar or a rope the camera is always near, with nothing in the way
    my.fade = f.how === 'hang' || f.stunt === 'zip' ? 0 : arm.fade * Math.max(0, Math.min(1, (0.9 - camera.position.distanceTo(pivot) / Math.hypot(...place)) / 0.3));
    // A little wider and tilted when it gets fast
    my.rush += (Math.min(1, Math.max(0, speed - SPY.walk) / 5) - my.rush) * ease(6);
    my.lean += ((f.stunt === 'wallLeft' ? -0.1 : f.stunt === 'wallRight' ? 0.1 : 0) - my.lean) * ease(9);
    fov = 70 - my.zoom * 18 + my.rush * 7 * settings.motion;
  } else {
    my.bob += speed * dt * 1.65;
    const down = game.round.seats[who].back !== null;
    my.eye += ((down ? 0.7 : GUARD.eye) - my.eye) * ease(down ? 4 : 14);
    camera.position.copy(f.pos).setY(f.pos.y + my.eye + Math.abs(Math.sin(my.bob)) * 0.05 * settings.motion * Math.min(1, speed / 3));
    fov = GUARD.fov - my.zoom * 24;
  }
  lastYaw = yaw;
  // Eyes used to the dark: spies find their way without a torch, guards need theirs
  night.intensity = spy ? 0.42 : 0.05;
  my.dist = camera.position.distanceTo(pivot);
  camera.position.x += Math.sin(S.now * 47) * s * 0.08;
  camera.position.y += Math.sin(S.now * 53) * s * 0.08;
  camera.rotation.set(pitch, yaw, Math.sin(S.now * 41) * s * 0.05 + (spy ? my.lean * settings.motion : 0));
  if (Math.abs(camera.fov - fov) > 0.02) (camera.fov = fov), camera.updateProjectionMatrix();

  my.kick *= Math.exp(-9 * dt);
  rifle.visible = !spy && game.active(who);
  const busy = game.kits[who].reload > 0 ? Math.sin(Math.min(1, (GUN.reload - game.kits[who].reload) / GUN.reload) * Math.PI) : 0;
  const step = Math.sin(my.bob) * Math.min(1, speed / 4) * (1 - my.zoom);
  rifle.position.set(0.17 * (1 - my.zoom) + step * 0.008, -0.15 - Math.abs(step) * 0.008 + my.zoom * 0.045 - busy * 0.09, -0.3 + my.kick * 0.07);
  rifle.rotation.set(my.kick * 0.09 - busy * 0.6, busy * 0.5, 0);
  // The gun is lit like the place it is in
  const lit = 0.06 + game.light.near(at.copy(camera.position)) * 0.55;
  for (const c of rifle.children) ((c as THREE.Mesh).material as THREE.MeshLambertMaterial).emissiveIntensity = lit;
}

/** Bots, and the round itself. */
function run(dt: number) {
  if (game.host) for (let i = 0; i < 4; i++) if (i !== seat && game.round.seats[i].bot) game.move(i, bots.step(i, dt), dt);
  game.step(dt);
}

function step(dt: number) {
  // The menu steers the camera until the player is in
  if (!me.deployed) {
    updateMenu(dt);
    camera.position.copy(me.pos).setY(me.pos.y + 1.6);
    camera.rotation.set(me.pitch, me.yaw, 0);
    rifle.visible = false;
    room.before(dt);
    // Others may be playing already, and rely on this page for the bots
    if (S.online) run(dt);
    stage.update(game, 0, camera.position, false, dt);
    room.after(dt);
    fx.update(dt);
    return;
  }
  // The arena's own body stays out of it: only its eyes are used here
  Object.assign(me, { dead: false, respawnAt: 0, hp: 100, grounded: true, slideT: 0 });
  me.vel.set(0, 0, 0);
  room.before(dt);
  if (seat >= 0) {
    control(dt);
    const f = game.fighters[seat];
    f.look = me.yaw;
    f.pitch = me.pitch;
    if (!game.spy(seat)) f.yaw = me.yaw;
    game.move(seat, want, dt);
  }
  run(dt);
  const who = eyes();
  look(dt, who);
  me.pos.copy(game.fighters[who].pos);
  stage.update(game, who, camera.position, !game.spy(who), dt, my.fade);
  mood.rush = 0;
  fx.update(dt);
  room.after(dt);

  // Whether a guard really has them in view
  if (game.spy(who) && game.active(who)) {
    const f = game.fighters[who];
    const seen = guardsOf(game.round).some((g) => game.active(g) && sees(game.fighters[g], f, game.clouds) > 0.35);
    my.seenT = seen ? 0.35 : my.seenT - dt;
  } else my.seenT = 0;
}

function draw() {
  if (!me.deployed) return;
  const who = eyes();
  hud.update(game, who, seat < 0 ? who : seat, camera, 1 / 60, {
    prompt: seat >= 0 ? prompt() : '', gadget: my.gadget, aim: input.altHeld || my.gadget !== 'dart' || true, aimed: aim.lamp >= 0 || aim.trap >= 0, seen: my.seenT > 0, zoom: my.zoom > 0.5,
  });
  const note = room.note();
  if (note) hud.say(note, 0.5);
}

const self: Mode = {
  title: 'Spies and guards',
  step,
  draw,
  tick: () => room.tick(),
  pick(n) {
    if (seat >= 0 && game.spy(seat) && GADGET_ORDER[n]) my.gadget = GADGET_ORDER[n];
  },
  setup: () => drawSetup(),
  help: () => ({
    idea: [
      'A test of something new: two spies against two guards. Sides swap after every round. First to ' + ROUND.first + ' wins the match.',
      'Spies come at night to steal seeds. Stay close to a vault to open it. After two of the three, leave by any exit. Light, standing up and running make you easy to see. A shot spy is out until the next round.',
      'A spy can take down a guard from behind or from above, at the red light on the back. Both guards down at once also wins the round.',
      'The clock runs at half speed while a vault is being opened, and never runs out in the middle of it.',
      'Guards win when time runs out or both spies are out. They see spies on walls too, if they look up. Their steps are loud, and they fit into neither crawl ways nor gaps.',
    ],
    keys: [
      ['Spy', ''],
      [KEY.low(), 'Prowl without a sound. While running: slide. In the air: land in a silent roll. On a wall: let go'], [KEY.up(), 'Jump, run along walls, take hold of beams. Leaps off walls, pipes and beams'], [`${KEY.run()} at a wall`, 'Climb it. Forward is up, back is down. Glossy panels are too smooth'], [KEY.run(), 'Run. Goes over what is in the way by itself'], [KEY.use(), 'Take down a guard, climb a pipe, hide in a locker, switch off an alarm'],
      [S.gamepad ? 'D-pad' : '1 to 3', GADGET_ORDER.map((g) => GADGETS[g].name).join(', ')], [KEY.fire(), 'Use the gadget'], [KEY.aim(), 'Aim. A dart puts out lamps and alarms'],
      ['Guard', ''],
      [KEY.fire(), 'Fire'], [KEY.aim(), 'Steady aim'], [KEY.reload(), 'Reload'], [KEY.use(), 'Scanner: shows who moved close by a moment ago, also through walls'],
      [KEY.second(), 'Put down an alarm'], [KEY.low(), 'Torch on or off'], [KEY.up(), 'Bang on lockers and crawl ways'],
    ],
  }),
};

const night = new THREE.HemisphereLight(0x8fb4e8, 0x42526e, 0.05);
/** Night: next to no light that belongs to the arena, or dark places would not be dark. */
function dusk() {
  sun.intensity = 0;
  sun.castShadow = false;
  fill.intensity = 0;
  scene.traverse((o) => (o as THREE.HemisphereLight).isHemisphereLight && ((o as THREE.HemisphereLight).intensity = 0));
  scene.add(night);
  scene.environmentIntensity = 0;
  Object.assign(scene.fog!, { near: 40, far: 130 });
}

/** Turns the page over to this mode. There is no way back but loading the page again. */
export function start(): Mode {
  hud = new Hud();
  heist.build = buildHeist;
  loadMap(heist);
  showArena();
  // The arena's practice drones and launch pads go: this building has none
  placeDrones();
  updatePads(0);
  dusk();
  makeRifle();
  viewGun.visible = myHolder.visible = false;
  viewGun.removeFromParent();
  stage = new Stage();
  game.onNoise = onNoise;
  game.onNews = onNews;
  game.effect = show;
  inspect.forceMusic(1);
  renderer.shadowMap.needsUpdate = true;
  startRoom();
  if (!S.online) begin();
  onPick.solo = () => !S.online && !me.deployed && begin();
  if (import.meta.env.DEV) Object.assign(window, { heist: { game, bots, hud, stage, my, mode, take, seat: () => seat, eyes, camera, begin, clear } });
  return self;
}

/** A match by oneself, with bots. */
export function begin() {
  const guard = picked.side === 'guard';
  const seats = [0, 1, 2, 3].map(botSeat);
  Object.assign(seats[0], { id: me.id, name: settings.name || 'You', bot: false, color: me.color });
  game.host = true;
  game.round = newRound(seats, 1, guard ? 1 : 0, [0, 0], Math.floor(Math.random() * 4));
  bots.level = picked.level;
  seat = -1;
  take(0);
  for (let i = 1; i < 4; i++) game.own(i, true);
}
