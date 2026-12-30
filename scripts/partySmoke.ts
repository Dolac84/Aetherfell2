// Party: townsfolk join for a wage, are paid at dawn and go home unpaid, follow and fight with the travellers, and carry and wear what they are given (ground and 3D floor).
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, thingDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import type { Entity } from '../src/types';
import { HAND_SLOT, addItem, bagOf, countItem, removeItem } from '../src/types';

const coin = CONTENT.rules.currency;
const wears = thingDef(CONTENT, 'villager').wears ?? [];
const armour = Object.entries(CONTENT.items).find(([, d]) => d.armour && wears.includes(d.armour.region))?.[0] ?? '';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  // Only the people of this check: no roaming beasts.
  const calm = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      run(sim, 1);
      for (const o of [...s.entities.values()]) if (o.ai && !o.npc && !o.player && o.def !== 'wolf') s.entities.delete(o.id);
    }
  };
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };
  const v: Entity = spawn('villager', me.pos.x + 1.5, me.pos.y, { ...at, npc: { name: 'Tess', role: 'farmer', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  const talk = (action: string): void => {
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: v.id });
    run(sim, 1);
    const i = me.player?.dialogue?.options.findIndex((o) => o.action === action) ?? -1;
    run(sim, 1, () => ({ choice: i }));
  };

  bagOf(me).splice(0, bagOf(me).length);
  talk('hire');
  check(`without the fee they will not join${where}`, v.faction !== me.faction);
  addItem(bagOf(me), coin, 500);
  talk('hire');
  const fee = 500 - countItem(bagOf(me), coin);
  const wage = v.npc?.hired?.wage ?? 0;
  check(`for a few days' wage a townsperson joins the party${where}`, v.faction === me.faction && fee > 0 && wage > 0 && v.npc?.hired?.by === me.player?.peerId, `${v.faction} fee ${fee} wage ${wage}`);
  // A skilled hand asks more than a raw one.
  const raw = wage;
  for (const sk of Object.values(v.actor?.sheet.skills ?? {})) sk.level += 2;
  talk('gear');
  check(`a hand's wage stays as agreed when hired${where}`, (v.npc?.hired?.wage ?? 0) === raw);
  // Each dawn the wage leaves your purse.
  const purse = countItem(bagOf(me), coin);
  s.weather.day += 1;
  calm(21);
  check(`a hand is paid a day's wage at dawn${where}`, countItem(bagOf(me), coin) === purse - wage, `${purse} -> ${countItem(bagOf(me), coin)} (wage ${wage})`);
  // One traveller can lead only a few.
  const more: Entity[] = [];
  for (let i = 0; i < CONTENT.rules.hire.most + 1; i++) {
    const o = spawn('villager', me.pos.x - 1.5 - i, me.pos.y + 1, { ...at, npc: { name: `Hand${i}`, role: 'farmer', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: o.id });
    run(sim, 1);
    const k = me.player?.dialogue?.options.findIndex((op) => op.action === 'hire') ?? -1;
    run(sim, 1, () => ({ choice: k }));
    more.push(o);
  }
  const led = [v, ...more].filter((o) => o.faction === me.faction).length;
  check(`a traveller leads only so many hands${where}`, led === CONTENT.rules.hire.most, `${led} led, most ${CONTENT.rules.hire.most}`);
  for (const o of more) s.entities.delete(o.id);

  // Gear: a piece from your bag goes onto them; bread goes into their bag and back out.
  addItem(bagOf(me), armour, 1);
  addItem(bagOf(me), 'bread', 2);
  run(sim, 1, () => ({ wear: { do: 'wear', item: armour, on: v.id } }));
  const region = CONTENT.items[armour]?.armour?.region ?? '';
  check(`you can dress a party member from your bag${where}`, v.worn?.[region] === armour && countItem(bagOf(me), armour) === 0, `${armour} ${JSON.stringify(v.worn)}`);
  run(sim, 1, () => ({ stow: { entity: v.id, item: 'bread', put: true } }));
  check(`you can put things in a party member's bag${where}`, countItem(bagOf(v), 'bread') === 2 && countItem(bagOf(me), 'bread') === 0);
  run(sim, 1, () => ({ wear: { do: 'remove', region, on: v.id } }));
  check(`taking a piece off a party member puts it in their bag${where}`, !v.worn?.[region] && countItem(bagOf(v), armour) === 1);

  // Follow: walk off and they come after you.
  me.pos.x = me.prev.x = me.pos.x + 18;
  calm(200);
  const d = Math.hypot(v.pos.x - me.pos.x, v.pos.y - me.pos.y);
  check(`a party member follows the traveller${where}`, d < 6 && (!raised || v.z > me.z - 0.5), `${d.toFixed(1)} m behind, z ${v.z.toFixed(1)}`);

  // Fight: a wolf coming at the party is set upon.
  // Open ground for the fight: a wolf set down inside a tree or bush cannot move at all.
  for (let j = -2; j <= 6; j++) for (let i = -2; i <= 9; i++) if (sim.tiles.blocked(me.pos.x + i, me.pos.y + j)) sim.tiles.setKind(Math.floor(me.pos.x + i), Math.floor(me.pos.y + j), CONTENT.tileIds.grass ?? 0);
  const w = spawn('wolf', me.pos.x + 6, me.pos.y + 3, { ...at, z: me.z, prevZ: me.z });
  let fought = false;
  for (let t = 0; t < 60 && !fought; t++) {
    calm(1);
    fought = v.ai?.target === w.id;
  }
  check(`a party member fights what threatens the party${where}`, fought, v.ai?.doing);
  s.entities.delete(w.id);

  // No friendly fire: a blast, a bolt of fire or a club from your side leaves a party member (and you) unhurt.
  // Bare earth underfoot: grass the blast sets alight would rightly burn them, and that is not friendly fire.
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) sim.tiles.setKind(Math.floor(v.pos.x) + i, Math.floor(v.pos.y) + j, tileCode('road'));
  const hp = v.hp;
  const myHp = me.hp;
  s.queues.effects.push({ target: { kind: 'area', x: v.pos.x, y: v.pos.y, z: v.z, radius: 3 }, effects: [{ type: 'damage', amount: 30, kind: 'fire' }, { type: 'heat', amount: 50 }, { type: 'push', force: 8 }], source: me.id, from: { x: me.pos.x, y: me.pos.y }, exclude: me.id });
  s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 20, kind: 'blunt' }, { type: 'status', id: 'staggered', ticks: 20 }], source: v.id, from: { x: v.pos.x, y: v.pos.y } });
  calm(2);
  check(`party members cannot hurt each other${where}`, v.hp >= hp && me.hp >= myHp && !v.status.burning && !me.status.staggered, `${v.hp}/${hp} ${me.hp}/${myHp}`);

  // Realms: hired folk go down into the underworld with the party, and come back up with them.
  for (const to of ['underworld', 'overworld']) {
    s.queues.travel.push({ to, x: me.pos.x, y: me.pos.y, by: me.id });
    calm(1);
    const gap = Math.hypot(v.pos.x - me.pos.x, v.pos.y - me.pos.y);
    check(`a party member travels with the party to the ${to}${where}`, s.realm === to && s.entities.get(v.id) === v && gap < 5, `${s.realm} ${gap.toFixed(1)} m`);
  }

  me.pos.x = me.prev.x = v.pos.x + 1;
  me.pos.y = me.prev.y = v.pos.y;
  talk('dismiss');
  check(`a party member can be let go${where}`, v.faction === CONTENT.rules.factions.folk, v.faction);

  // What a hand came with goes home with them: out of your bag if you have it, as theft if you sold it; what broke is nobody's fault.
  if (v.actor) v.actor.weapon = 'gear:sword:iron:common';
  addItem(bagOf(me), coin, 500);
  const strip = (): void => {
    run(sim, 1, () => ({ wear: { do: 'remove', region: HAND_SLOT, on: v.id } }));
    run(sim, 1, () => ({ stow: { entity: v.id, item: 'gear:sword:iron:common', put: false } }));
  };
  const parts = (): boolean => {
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: v.id });
    run(sim, 1);
    const i = me.player?.dialogue?.options.findIndex((o) => o.action === 'dismiss') ?? -1;
    return run(sim, 1, () => ({ choice: i })).some((ev) => ev.type === 'took' && ev.entity === me.id);
  };
  v.site = 999;
  talk('hire');
  strip();
  const had = countItem(bagOf(me), 'gear:sword:iron:common') === 1 && !v.actor?.weapon;
  check(`a hand let go takes their own sword back from you${where}`, had && !parts() && v.actor?.weapon === 'gear:sword:iron:common' && countItem(bagOf(me), 'gear:sword:iron:common') === 0, `${had} ${v.actor?.weapon}`);
  talk('hire');
  strip();
  removeItem(bagOf(me), 'gear:sword:iron:common', 1);
  check(`a hand let go whose sword you sold calls it theft${where}`, parts());
  if (v.actor) v.actor.weapon = 'gear:sword:iron:common';
  talk('hire');
  if (v.actor) v.actor.weapon = null;
  check(`a hand whose sword broke blames nobody${where}`, !parts() && v.faction === CONTENT.rules.factions.folk);

  // Unpaid, a hand grumbles and then goes home, and the story of it goes with them.
  addItem(bagOf(me), coin, 500);
  talk('hire');
  bagOf(me).splice(0, bagOf(me).length);
  let grumbled = false;
  for (let d = 0; d < CONTENT.rules.hire.unpaid; d++) {
    s.weather.day += 1;
    for (const ev of run(sim, 21)) grumbled ||= ev.type === 'say' && ev.speaker === v.id;
  }
  check(`an unpaid hand grumbles, then leaves the party${where}`, grumbled && v.faction === CONTENT.rules.factions.folk && !v.npc?.hired, v.faction);
  check(`they carry home the news that they were not paid${where}`, (v.ai?.news ?? []).some((n) => n.did === 'unpaid' && n.doer === me.id), JSON.stringify(v.ai?.news?.map((n) => n.did)));
}

// Two travellers in the underworld: the one who stays down too long comes to beside the friend still standing, not at
// the surface waking spot (which down here is somewhere in the rock).
{
  const { sim, me } = world();
  const s = sim.state;
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Ada' });
  run(sim, 1);
  s.queues.travel.push({ to: 'underworld', x: me.pos.x + 600, y: me.pos.y + 600, by: me.id });
  run(sim, 2);
  const friend = s.entities.get(s.players['friend'] ?? -1);
  me.hp = 1;
  s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 50, kind: 'blunt' }], source: null, from: null });
  run(sim, 1);
  const wasDown = (me.player?.downed ?? 0) > 0;
  for (let i = 0; i < 20 * 31 && (me.player?.downed ?? 0) > 0; i++) run(sim, 1);
  const gap = friend ? Math.hypot(friend.pos.x - me.pos.x, friend.pos.y - me.pos.y) : Infinity;
  check('a traveller down too long in the underworld comes to beside a friend still standing', s.realm === 'underworld' && wasDown && (me.player?.downed ?? 1) === 0 && gap < 3 && Math.abs((friend?.z ?? 0) - me.z) < 1, `${s.realm} down ${wasDown} gap ${gap.toFixed(1)} m`);
}

console.log(failures() === 0 ? 'partySmoke: all passed' : `partySmoke: ${failures()} failed`);
