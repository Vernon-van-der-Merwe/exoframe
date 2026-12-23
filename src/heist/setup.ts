/** The part of the setup screen that belongs to this mode: which side to start on and how good the bots are. */
import { S, me } from '../state.ts';
import { BOTS } from './numbers.ts';
import { room } from './room.ts';

export const picked = { side: 'spy' as 'spy' | 'guard', level: 1, together: false };

const box = document.createElement('div');
box.id = 'heistsetup';
const pick = (label: string, id: string, options: [string, string][]) =>
  `<label class="row" id="${id}row">${label} <span class="pick"><select id="${id}">${options.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></span></label>`;
box.innerHTML = pick('You start as', 'heistside', [['spy', 'Spies'], ['guard', 'Guards']]) + pick('Friends', 'heistteams', [['', 'Split up'], ['1', 'Same side']]) + pick('Bots', 'heistlevel', BOTS.map((b, i) => [String(i), b.name]));
document.getElementById('bothint')!.before(box);
const find = (id: string) => box.querySelector<HTMLSelectElement>(`#${id}`)!;
const [side, teams, level] = ['heistside', 'heistteams', 'heistlevel'].map(find);
level.value = '1';

/** Told whenever something is picked. */
export const onPick: { then?: () => void; solo?: () => void } = {};
box.addEventListener('change', () => {
  picked.side = side.value as 'spy' | 'guard';
  picked.together = !!teams.value;
  picked.level = Number(level.value);
  onPick.then?.();
  onPick.solo?.();
});

/** Brings it up to date and says what will be played. */
export function drawSetup() {
  const mine = !S.online || room.hosting();
  find('heistside').closest('label')!.hidden = S.online;
  find('heistteams').closest('label')!.hidden = !S.online;
  side.disabled = teams.disabled = level.disabled = !mine;
  if (document.activeElement !== level) level.value = String(picked.level);
  if (document.activeElement !== teams) teams.value = picked.together ? '1' : '';
  // Fingers have no buttons in this mode yet
  if (S.touch) return 'This test needs a mouse and keyboard, or a controller.';
  if (!S.online) return 'You and a bot against two bots. Sides swap after every round.';
  if (me.deployed) return mine ? 'You are the host. Other teams start a new match after this round.' : `${room.picks()} picks the teams and the bots.`;
  return `Two spies against two guards. Four can play, and bots take the empty places. ${mine ? 'You are the host, so you pick.' : `${room.picks()} picks the teams and the bots.`}`;
}
