/** Changes one of the game's numbers for a test, without editing files: change('PIERCER.vsSuit=80'). */
import * as numbers from '../src/suits.ts';
import * as rules from '../src/rules.ts';
import { SKILL } from '../src/bots.ts';

export const change = (text) => {
  const [where, value] = text.split('=');
  const path = where.split('.');
  const last = path.pop();
  const at = path.reduce((o, k) => o?.[k], { ...numbers, ...rules, SKILL });
  if (typeof at?.[last] !== 'number' || !Number.isFinite(+value)) throw new Error(`no number called ${where}`);
  at[last] = +value;
};
