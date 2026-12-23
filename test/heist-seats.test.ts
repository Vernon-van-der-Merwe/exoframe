import test from 'node:test';
import assert from 'node:assert/strict';
import { botSeat, seat, teamOf, type Person } from '../src/heist/rules.ts';

const empty = () => [0, 1, 2, 3].map(botSeat);
const who = (...names: string[]): Person[] => names.map((name) => ({ id: name, name, color: 1 }));
const at = (seats: ReturnType<typeof empty>, id: string) => seats.findIndex((s) => s.id === id);

test('friends are split up, or on the same side, as the host picked', () => {
  const apart = seat(empty(), who('a', 'b'), false);
  assert.notEqual(teamOf(at(apart, 'a')), teamOf(at(apart, 'b')));
  const together = seat(empty(), who('a', 'b'), true);
  assert.equal(teamOf(at(together, 'a')), teamOf(at(together, 'b')));
});

test('four people fill all seats, and a fifth gets none', () => {
  const seats = seat(empty(), who('a', 'b', 'c', 'd', 'e'), false);
  assert.ok(seats.every((s) => !s.bot));
  assert.equal(at(seats, 'e'), -1);
  assert.equal(at(seat(seats, who('b', 'c', 'd', 'e'), false), 'e'), at(seats, 'a'));
});

test('whoever leaves hands on their seat as it stands, and gets it back', () => {
  const seats = seat(empty(), who('a', 'b'), false);
  const old = at(seats, 'b');
  seats[old].hp = 48;
  const without = seat(seats, who('a'), false);
  assert.ok(without[old].bot && without[old].hp === 48);
  // With a new id, as after loading the page again
  assert.equal(at(seat(without, [...who('a'), { ...who('b2')[0], had: old }], true), 'b2'), old);
  // Someone else has it by now
  const taken = seat(without, who('a', 'c'), false);
  const back = seat(taken, [...who('a', 'c'), { ...who('b2')[0], had: old }], false);
  assert.equal(at(back, 'c'), old);
  assert.ok(at(back, 'b2') >= 0);
});

test('someone new rather gets a bot that is still in the round', () => {
  const seats = seat(empty(), who('a'), false);
  seats[2].out = true;
  assert.equal(at(seat(seats, who('a', 'b'), false), 'b'), 3);
});
