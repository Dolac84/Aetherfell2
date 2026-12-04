// Co-op checks, part one: a friend's inputs arriving late, twice, in bursts, and bad messages from a friend.
import type { InputQueues } from '../src/sim/inputQueue';
import { type InputSnapshot, emptyInput } from '../src/types';
import { cleanInput, isGuestMessage } from '../src/net/messages';
import { check, count, party, player, tick } from './coopKit';

// A friend's single press, then silence on the line: used once, not every tick.
{
  const sim = party();
  const f = player(sim, 'friend');
  f.actor?.inventory.push({ id: 'manaTonic', count: 10 });
  const before = count(f, 'manaTonic');
  tick(sim, [{ seq: 1, useItem: 'manaTonic' }]);
  for (let i = 0; i < 10; i++) tick(sim);
  check('a friend\'s press with no more messages is used once', count(f, 'manaTonic') === before - 1, `${before} → ${count(f, 'manaTonic')}`);

  // Two presses arriving in the same tick: both happen (one per tick), none lost.
  tick(sim, [{ seq: 2, useItem: 'manaTonic' }, { seq: 3, useItem: 'manaTonic' }]);
  tick(sim);
  tick(sim);
  check('two presses arriving together both happen', count(f, 'manaTonic') === before - 3, `left ${count(f, 'manaTonic')}`);

  // The same message twice, and an old one arriving late: ignored.
  tick(sim, [{ seq: 4, useItem: 'manaTonic' }, { seq: 4, useItem: 'manaTonic' }]);
  tick(sim, [{ seq: 3, useItem: 'manaTonic' }]);
  tick(sim);
  check('a repeated or late message is not played again', count(f, 'manaTonic') === before - 4, `left ${count(f, 'manaTonic')}`);

  // A press that went the slow, sure road and arrives after newer movement still happens, once.
  tick(sim, [{ seq: 41 }]);
  tick(sim, [{ seq: 40, useItem: 'manaTonic' }]);
  tick(sim);
  tick(sim, [{ seq: 40, useItem: 'manaTonic' }]);
  tick(sim);
  check('a late press still happens, once', count(f, 'manaTonic') === before - 5, `left ${count(f, 'manaTonic')}`);

  // Walking keeps going between messages (held keys carry on), presses do not.
  const x0 = f.pos.x;
  const y0 = f.pos.y;
  tick(sim, [{ seq: 42, forward: 1, yaw: f.player?.input.yaw ?? 0 }]);
  for (let i = 0; i < 6; i++) tick(sim);
  check('held movement carries on between a friend\'s messages', Math.hypot(f.pos.x - x0, f.pos.y - y0) > 0.5, `${Math.hypot(f.pos.x - x0, f.pos.y - y0).toFixed(2)} m`);
  check('the carried-on input has no presses in it', f.player?.input.useItem === null && f.player.input.jump === false);

  // A burst after a stall: the friend catches up within a few ticks, and every press still happens.
  const burst: Partial<InputSnapshot>[] = [];
  for (let s = 46; s < 56; s++) burst.push({ seq: s, forward: 0, useItem: s === 48 || s === 52 ? 'manaTonic' : null });
  tick(sim, burst);
  for (let i = 0; i < 12; i++) tick(sim);
  check('a burst of inputs keeps every press', count(f, 'manaTonic') === before - 7, `left ${count(f, 'manaTonic')}`);
  const waiting = (sim as unknown as { inputs: InputQueues }).inputs.waiting('friend');
  check('a burst of inputs is caught up on', waiting === 0, `${waiting} still waiting`);
}

// A friend walking while their inputs arrive unevenly (none one tick, two the next): wherever the host
// says they are, it is where their own inputs alone would have put them, so their screen is not pulled back.
{
  const walk = (i: number): Partial<InputSnapshot> => ({ seq: 100 + i, forward: 1, strafe: i % 40 < 20 ? 0 : 1, yaw: 0.3 });
  const steady = party(31);
  const at: { x: number; y: number }[] = [];
  for (let i = 0; i < 80; i++) {
    tick(steady, [walk(i)]);
    const e = player(steady, 'friend');
    at[100 + i] = { x: e.pos.x, y: e.pos.y };
  }
  const bumpy = party(31);
  const arrive = [1, 0, 2, 1, 1, 0, 0, 3, 1, 0, 2, 1];
  let next = 0;
  let worst = 0;
  for (let t = 0; next < 80; t++) {
    const n = arrive[t % arrive.length] ?? 1;
    const batch: Partial<InputSnapshot>[] = [];
    for (let k = 0; k < n && next < 80; k++) batch.push(walk(next++));
    tick(bumpy, batch);
    const e = player(bumpy, 'friend');
    const want = at[e.player?.input.seq ?? 0];
    if (want) worst = Math.max(worst, Math.hypot(e.pos.x - want.x, e.pos.y - want.y));
  }
  check('uneven arrival of a friend\'s inputs does not pull them back', worst < 0.3, `${worst.toFixed(2)} m off at worst`);
}

// Bad messages from a friend never crash the host.
{
  check('an input message with no input is refused', !isGuestMessage({ t: 'input', input: null }) && !isGuestMessage({ t: 'input' }) && !isGuestMessage(null));
  let ok = true;
  let cleaned = emptyInput();
  try {
    cleaned = cleanInput(null);
    cleaned = cleanInput({ seq: 'x', forward: 99, useItem: { evil: 1 }, prepare: [1, 2], choice: 1.5, throwItem: { item: 'oilFlask', yaw: NaN } });
  } catch {
    ok = false;
  }
  check('a malformed input is cleaned, not thrown', ok && cleaned.forward === 1 && cleaned.useItem === null && cleaned.prepare === null && cleaned.choice === null && cleaned.throwItem === null && cleaned.seq === 0);
  check('a ping is a valid message', isGuestMessage({ t: 'ping' }));
}
