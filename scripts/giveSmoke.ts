// Friends trade by hand: a gift goes from bag to bag at once; a swap waits as an offer the friend takes (both sides change once) or turns down (nothing changes)
import { check, failures, run, world } from './matterKit';
import type { Entity, InputSnapshot } from '../src/types';
import { addItem, bagOf, countItem, emptyInput } from '../src/types';

const { sim, me } = world();
const s = sim.state;
sim.enqueue({ type: 'join', playerId: 'friend', name: 'Ada' });
run(sim, 1);
const ada = s.entities.get(s.players['friend'] ?? -1) as Entity;
ada.pos.x = ada.prev.x = me.pos.x + 1.2;
ada.pos.y = ada.prev.y = me.pos.y;
ada.z = ada.prevZ = me.z;
let seq = 1000;
/** One tick with each traveller's own keys. */
const both = (mine: Partial<InputSnapshot> = {}, hers: Partial<InputSnapshot> = {}): void => {
  seq++;
  sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(seq, 0), ...mine } });
  sim.enqueue({ type: 'input', playerId: 'friend', input: { ...emptyInput(seq, Math.PI), ...hers } });
  sim.step();
};
bagOf(me).splice(0);
bagOf(ada).splice(0);
addItem(bagOf(me), 'bread', 3);
addItem(bagOf(ada), 'torch', 2);
const open = (who: 'me' | 'ada'): void => (who === 'me' ? both({ interact: true, yaw: 0 }) : both({}, { interact: true, yaw: Math.PI }));
for (let i = 0; i < 6; i++) both();
open('me');
check('facing a friend, E opens the trade box with them', me.player?.dialogue?.speaker === ada.id && !!me.player.dialogue.trade);
both({ barter: { give: [{ id: 'bread', count: 1 }], take: [] } });
check('a gift goes straight into the friend\'s bag, once', countItem(bagOf(me), 'bread') === 2 && countItem(bagOf(ada), 'bread') === 1);
both({ barter: { give: [{ id: 'bread', count: 2 }], take: [{ id: 'torch', count: 1 }] } });
check('asking for something back leaves an offer, and nothing moves yet', !!ada.player?.offer && countItem(bagOf(me), 'bread') === 2 && countItem(bagOf(ada), 'torch') === 2);
for (let i = 0; i < 6; i++) both();
open('ada');
const opts = ada.player?.dialogue?.options ?? [];
const k = opts.findIndex((o) => o.action === 'accept');
both({}, { choice: k });
check('the friend takes the offer: both bags change at once', countItem(bagOf(me), 'bread') === 0 && countItem(bagOf(me), 'torch') === 1 && countItem(bagOf(ada), 'bread') === 3 && countItem(bagOf(ada), 'torch') === 1 && !ada.player?.offer);
both({ barter: { give: [], take: [{ id: 'torch', count: 1 }] } });
for (let i = 0; i < 6; i++) both();
open('ada');
const d = (ada.player?.dialogue?.options ?? []).findIndex((o) => o.action === 'decline');
both({}, { choice: d });
check('turned down, nothing changes hands', countItem(bagOf(me), 'torch') === 1 && countItem(bagOf(ada), 'torch') === 1 && !ada.player?.offer);

console.log(failures() === 0 ? 'giveSmoke: all passed' : `giveSmoke: ${failures()} failed`);
