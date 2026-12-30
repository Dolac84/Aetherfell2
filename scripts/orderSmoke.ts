// ORDERS AND MENDING: a crafter hurt at an order begins it again, pays back what they cannot finish and keeps what is done for its buyer; any gear can be mended by you or by someone
import { check, failures, flatten, openSpot, run, world, CUBE, STONE } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, itemDef, takeBlows } from '../src/content';
import { addItem, bagOf, countItem } from '../src/types';
import { tileCode } from '../src/content/tiles';
import type { Entity } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const at = openSpot(sim, 300, -300);
  const [X, Y] = [Math.floor(at.x), Math.floor(at.y)];
  flatten(sim, X, Y, 14, tileCode('flagstone'));
  me.pos = { x: X + 0.5, y: Y + 0.5 };
  me.z = me.prevZ = sim.tiles.ground(X, Y);
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const on = { z: me.z, prevZ: me.z };
  const spawn = spawner(sim).spawn;
  spawn('workbench', X - 1, Y + 0.5, on);
  const anvil = spawn('anvil', X + 2, Y + 1.8, on);
  const smith = spawn('villager', X + 1.7, Y + 0.8, { ...on, npc: { name: 'Smith', role: 'smith', home: { x: X + 1.7, y: Y + 0.8 }, haunts: {}, locationId: 999, questId: null, stock: [{ id: 'ironBar', count: 30 }] } });
  const bag = bagOf(me);
  const coin = CONTENT.rules.currency;
  addItem(bag, coin, 900);
  const quiet = (ticks: number): void => {
    for (let t = 0; t < ticks; t += 20) {
      run(sim, 20);
      for (const e of [...s.entities.values()]) if (e.ai && !e.npc) s.entities.delete(e.id);
    }
  };
  /** Wilds kept off, nobody hurt, and the smith done stocking the rack. */
  const idle = (): void => {
    for (let t = 0; t < 6000 && (t < 40 || smith.actor?.working); t += 20) quiet(20);
    me.hp = me.maxHp;
  };
  const order = (): void => {
    // A helm on the rack is sold, not made to order, and an empty rack sets the smith to work: by the anvil, hands free.
    Object.assign(smith.pos, smith.npc?.home);
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: smith.id });
    run(sim, 1);
    const n = me.player?.dialogue?.options.findIndex((o) => o.action === 'order' && o.arg === 'make:helm:iron') ?? -1;
    if (smith.npc) smith.npc.stock = [{ id: 'ironBar', count: 30 }];
    if (smith.actor) delete smith.actor.working;
    run(sim, 1, () => ({ choice: n }));
    if (me.player) me.player.dialogue = null;
  };
  const helms = (): number => bag.filter((x) => x.id.startsWith('gear:helm:')).length;
  const h0 = helms();

  idle();
  order();
  run(sim, 30);
  smith.hp -= 1;
  const heard = run(sim, 2).some((e) => e.type === 'say' && e.text === CONTENT.talk.order.again);
  quiet(900);
  check(`a crafter hurt at an order begins it again and you get it${where}`, heard && helms() === h0 + 1, `${heard} ${h0} -> ${helms()}`);

  idle();
  order();
  Object.assign(smith.pos, { x: X + 1.7, y: Y + 7 });
  quiet(1200);
  check(`a crafter drawn off from the bench goes back and finishes${where}`, helms() === h0 + 2, `${helms()} at ${smith.pos.x.toFixed(1)}, ${smith.pos.y.toFixed(1)}`);

  idle();
  const silver = countItem(bag, coin);
  order();
  const took = silver - countItem(bag, coin);
  s.entities.delete(anvil.id);
  quiet(900);
  check(`an order that cannot be finished is paid back${where}`, took > 0 && countItem(bag, coin) === silver && !smith.actor?.working, `${took} taken, ${silver} -> ${countItem(bag, coin)}`);
  s.entities.set(anvil.id, anvil as Entity);

  idle();
  order();
  const begun = !!smith.actor?.working?.for;
  s.entities.delete(me.id);
  for (let t = 0; t < 900; t++) sim.step();
  const waited = !!smith.actor?.working;
  s.entities.set(me.id, me);
  run(sim, 4);
  check(`a finished order waits for its buyer${where}`, waited && helms() === h0 + 3, `${begun} ${waited} ${helms()} hp ${me.hp}`);

  s.entities.delete(smith.id);
  for (const wood of ['yew', 'ash']) {
    if (!me.actor) break;
    me.actor.weapon = takeBlows(CONTENT, `gear:bow:${wood}:common`, 20);
    const wear = itemDef(CONTENT, me.actor.weapon ?? '')?.wear;
    addItem(bag, 'plank', 1);
    const told = [...run(sim, 1, () => ({ craft: 'mend' })), ...run(sim, 300)].flatMap((e) => (e.type === 'notice' ? [e.text] : []));
    check(`a worn ${wood} bow is mended at a bench${where}`, wear !== undefined && me.actor.weapon === `gear:bow:${wood}:common`, `${wear} ${me.actor.weapon} ${told.join('|')} hp ${me.hp}`);
  }
}

const folkMend = new Set(Object.values(CONTENT.roles).flatMap((r) => r.trade?.mend?.materials ?? []));
const beyond = Object.entries(CONTENT.gear.materials).filter(([, m]) => !m.worked && !m.mends && !folkMend.has(m.material)).map(([id]) => id);
check('every gear material can be mended by you or by someone', beyond.length === 0 && folkMend.has('wood'), beyond.join(', '));

if (failures()) throw new Error(`${failures()} order check(s) failed`);
