/** Playroom connection and messages between players. */
import { SUIT_ORDER } from './suits.ts';
import { insertCoin, onPlayerJoin, myPlayer, RPC, getRoomCode, type PlayerState } from 'playroomkit';
import { me, type Shared, myShared, remotes, arr, vec, S, dev, query } from './state.ts';
import { fx } from './scene.ts';
import { el } from './dom.ts';
import { hosting, bots } from './session.ts';
import { removeFighter, addFighter } from './fighters.ts';
import { spawnRocket, applyDamage, onKill } from './combat.ts';
import { suitFx, dropField } from './skills.ts';
import { recoil } from './animate.ts';
import { showMySuit } from './view.ts';
import { play } from './sound.ts';

export function send(name: string, data: unknown) {
  if (S.online) RPC.call(name, data, RPC.Mode.OTHERS).catch(() => {});
}

/** Shares this player's round numbers with the room. */
export function share() {
  if (S.online) myPlayer().setState('p', myShared(), true);
}

export function addRemote(state: PlayerState) {
  const profile = state.getProfile();
  addFighter(
    state.id,
    profile.name || 'Pilot',
    profile.color?.hex ?? 0xff6b6b,
    false,
    () => state.getState('s') as number[] | undefined,
    () => state.getState('p') as Shared | undefined,
  );
  state.onQuit(() => removeFighter(state.id));
}

export async function connect() {
  try {
    // ?dev&offline skips the lobby, for quick tests
    if (dev && query.has('offline')) throw new Error('offline requested');
    await insertCoin({ maxPlayersPerRoom: 8 });
    const mine = myPlayer();
    me.id = mine.id;
    const profile = mine.getProfile();
    me.name = profile.name || 'You';
    me.color = profile.color?.hex ?? me.color;
    showMySuit();
    S.online = true;
    el.invite.hidden = false;
    share();

    onPlayerJoin((p) => {
      if (p.id !== me.id) addRemote(p);
    });

    RPC.register('shot', async (d: { o: number[]; e: number[][]; c: number; w?: string; by?: string }, sender) => {
      const o = vec(d.o);
      fx.shot(o, d.e.map(vec), d.c);
      play('shot', { kind: d.w, at: o });
      const by = remotes.get(d.by ?? sender.id);
      if (by) recoil(by.avatar);
    });
    RPC.register('rocket', async (d: { o: number[]; d: number[]; k?: number; by?: string }, sender) => {
      const o = vec(d.o);
      spawnRocket(o, vec(d.d), false, d.by ?? sender.id, d.k ?? 0);
      play('launch', { kind: d.k ?? 0, at: o.clone() });
    });
    RPC.register('hit', async (d: { t: string; d: number; by?: string; v?: number[] }, sender) => {
      const from = d.by ?? sender.id;
      const push = d.v && vec(d.v);
      if (d.t === me.id) applyDamage(d.d, from, push);
      else if (hosting()) bots.damage(d.t, d.d, from, push);
    });
    RPC.register('field', async (d: { p: number[]; by: string }) => dropField(vec(d.p), d.by, vec(d.p)));
    RPC.register('kill', async (d: { k: string; v: string }) => onKill(d.k, d.v));
    RPC.register('suitfx', async (d: { p: number[]; k: string; c: number }) => suitFx(vec(d.p), d.k, d.c));

    const code = getRoomCode();
    el.room.textContent = code ? `ROOM ${code} · share this page's link to invite` : '';
  } catch (err) {
    console.warn('Multiplayer unavailable, playing solo', err);
    el.room.textContent = 'OFFLINE · solo practice';
  }
  S.session = true;
  el.go.textContent = "DEPLOY";
  el.start.classList.remove("hidden");
  el.go.disabled = false;
}

export let lastSend = 0;

export function sync() {
  if (!S.online || S.now - lastSend < 0.05) return;
  lastSend = S.now;
  myPlayer().setState(
    's',
    [
      ...arr(me.pos),
      +me.yaw.toFixed(2),
      +me.pitch.toFixed(2),
      SUIT_ORDER.indexOf(me.suit),
      (me.dead ? 1 : 0) | (me.thrusting ? 2 : 0) | (me.fortT > 0 || me.protT > 0 ? 4 : 0) | (me.cloakT > 0 ? 8 : 0) | (me.protT > 0 ? 16 : 0) | (me.grounded ? 32 : 0) | (me.slideT > 0 ? 64 : 0),
    ],
    false,
  );
}
