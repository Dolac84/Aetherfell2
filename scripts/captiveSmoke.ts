// PRISONERS AND THANKS: raiders carry sacks they can be made to drop, one who gives up is taken to the post by the watch or tied and led in by a traveller, comrades cut them loose, and good deeds are thanked (on the ground and in cells)
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, isCreature } from '../src/content';
import type { Creature, Entity, Group, SimContext, SimEvent } from '../src/types';
import { GROUND_Z, addItem, bagOf, countItem } from '../src/types';
import { captiveChoice } from '../src/sim/social/captiveTalk';
import { bankSwag } from '../src/sim/groupGoods';
import { bind } from '../src/sim/captives';
import { storesOf } from '../src/sim/stores';
import { bookHere } from '../src/sim/homes';
import { tileCode } from '../src/content/tiles';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
const v = find(sim, 'village');
if (!v) throw new Error('no village');
visit(sim, me, v);
const loc = () => s.locations.find((l) => l.name === v.name);
for (let t = 0; t < 1200 && !loc()?.populated; t++) run(sim, 1);
const l = loc();
if (!l) throw new Error('no village about');
s.weather.time = 0.5;
const name = me.player?.name ?? '';
const book = () => bookHere(s, CONTENT, l);
const logged = (what: string): boolean => book().log.some((e) => e.what === what);
const place = (e: Entity, x: number, y: number): void => {
  Object.assign(e.pos, { x, y });
  Object.assign(e.prev, { x, y });
  e.z = e.prevZ = sim.tiles.ground(x, y);
};
const until = (ticks: number, ok: () => boolean, each?: (evs: SimEvent[]) => void): boolean => {
  for (let t = 0; t < ticks && !ok(); t++) {
    const evs = sim.step();
    me.hp = me.maxHp;
    each?.(evs);
  }
  return ok();
};
const post = [...s.entities.values()].find((e) => !!CONTENT.things[e.def]?.holds && e.site === l.id);
const guard = [...s.entities.values()].find((e) => e.npc?.role === 'guard' && e.npc.locationId === l.id && !e.dead) as Creature | undefined;
check('the village has a watch and a holding post', !!post && !!guard);
const raider = (x: number, y: number): Creature => {
  const e = ctx.spawn('raider', x, y, { z: sim.tiles.ground(x, y) });
  if (!isCreature(e)) throw new Error('no raider');
  return e;
};
const kneel = (e: Creature): void => {
  e.ai.yielded = { at: s.tick, to: me.id, last: s.tick };
  e.ai.beaten = true;
  e.actor.weapon = null;
};
if (post && guard) {
  const open = (x: number, y: number): { x: number; y: number } => {
    for (let r = 0; r < 12; r++) for (let a = 0; a < 6.3; a += 0.7) {
      const p = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
      if (!sim.tiles.blocked(p.x, p.y) && !sim.tiles.info(p.x, p.y).liquid) return p;
    }
    return { x, y };
  };
  // The sack: robbed goods are seen on its back; hurt and pressed, it lets them fall.
  {
    const at = open(v.cx, v.cy - v.radius - 25);
    const e = raider(at.x, at.y);
    place(me, at.x + 4, at.y);
    addItem(bagOf(e), 'bread', 5);
    e.ai.swag = [{ id: 'bread', count: 5 }];
    e.ai.raid = { until: s.tick, off: { x: at.x - 200, y: at.y } };
    e.hp = e.maxHp * 0.4;
    e.actor.lastAttacker = me.id;
    const fell = until(60, () => !e.ai.swag);
    const lies = [...s.entities.values()].filter((o) => o.item?.id === 'bread' && !o.dead && Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) < 6).reduce((n, o) => n + (o.item?.count ?? 0), 0);
    check('a hurt raider with someone on them drops the sack', fell && lies === 5 && countItem(bagOf(e), 'bread') === 0, `${lies} on the ground`);
    s.entities.delete(e.id);
  }
  // The watch comes for one who gives up in the street, ties them and takes them to the post.
  {
    const at = open(post.pos.x + 9, post.pos.y);
    const e = raider(at.x, at.y);
    place(me, at.x + 2, at.y);
    guard.ai.asleep = undefined;
    delete guard.ai.tend;
    kneel(e);
    let ropes = 0;
    const held = until(20 * 90, () => !!e.ai.bound?.held, (evs) => { ropes += evs.filter((ev) => ev.type === 'tied').length; });
    check('the watch ties a beaten raider and takes them to the post', held && e.ai.bound?.by === post.id && ropes >= 1, JSON.stringify([e.ai.bound, guard.ai.mode]));
    until(100, () => false);
    check('there they stand, tied to it', Math.hypot(e.pos.x - post.pos.x, e.pos.y - post.pos.y) < 2 && logged('locked'));
    // A comrade on a raid goes to them and cuts them loose.
    const mate = raider(e.pos.x + 5, e.pos.y);
    mate.hp = mate.maxHp = 5000;
    mate.ai.raid = { until: s.tick + 20000, off: { x: at.x - 200, y: at.y } };
    mate.ai.home = { x: post.pos.x, y: post.pos.y };
    for (const o of [...s.entities.values()]) if (o.npc && o !== guard) o.ai && (o.ai.think = 1e6);
    place(guard, at.x + 150, at.y);
    // (Far from any traveller folk think less often, and each try at the knot may fail.)
    place(me, at.x + 38, at.y);
    const freed = until(20 * 60, () => !e.ai.bound);
    check('a comrade on a raid cuts them loose', freed && !!e.ai.raid && e.site === undefined);
    s.entities.delete(mate.id);
    s.entities.delete(e.id);
  }
  // Tied by a traveller's own rope, led in and handed over for silver; let go again, that is a crime.
  {
    const at = open(post.pos.x + 7, post.pos.y + 3);
    const e = raider(at.x, at.y);
    place(me, at.x + 1.5, at.y);
    place(guard, at.x + 60, at.y);
    guard.ai.tend = undefined;
    kneel(e);
    captiveChoice(ctx, e, me, 'bind');
    check('no rope, no knot', !e.ai.bound);
    addItem(bagOf(me), 'rope', 1);
    captiveChoice(ctx, e, me, 'bind');
    check('a rope from the bag ties them', e.ai.bound?.by === me.id && countItem(bagOf(me), 'rope') === 0);
    place(me, at.x + 8, at.y);
    const came = until(200, () => Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 3.2);
    check('and they walk where they are led', came, `${Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y).toFixed(1)} m behind`);
    const purse = storesOf(s, CONTENT, l.id)[0];
    if (purse) addItem((purse.stored ??= []), CONTENT.rules.currency, 50);
    const coin = countItem(bagOf(me), CONTENT.rules.currency);
    place(guard, me.pos.x + 1.5, me.pos.y);
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: guard.id });
    run(sim, 2);
    const d = me.player?.dialogue;
    const k = d?.options.findIndex((o) => o.action === 'handOver') ?? -1;
    check('a guard offers to take them', k >= 0, d?.options.map((o) => o.action).join(' '));
    run(sim, 1, () => ({ choice: k }));
    check('the place pays for them from its purse', countItem(bagOf(me), CONTENT.rules.currency) === coin + CONTENT.rules.captives.pay && logged('captured'), `${coin} -> ${countItem(bagOf(me), CONTENT.rules.currency)}`);
    if (me.player) me.player.dialogue = null;
    const held = until(20 * 60, () => !!e.ai.bound?.held);
    check('and the guard takes them to the post', held);
    for (const o of s.entities.values()) if (o.npc?.locationId === l.id && o.ai) o.ai.think = Math.min(o.ai.think, 5);
    place(me, e.pos.x + 1.4, e.pos.y);
    guard.angle = Math.atan2(e.pos.y - guard.pos.y, e.pos.x - guard.pos.x);
    captiveChoice(ctx, e, me, 'cut');
    until(6, () => false);
    check('cutting them loose under the watch\'s nose is a crime', logged('freed') && (book().wanted?.[name] ?? 0) > 0 && !e.ai.bound);
    s.entities.delete(e.id);
    delete book().wanted;
    book().standing = {};
  }
  // Slipping the rope: left behind, they are off.
  {
    const at = open(v.cx, v.cy - v.radius - 40);
    const e = raider(at.x, at.y);
    kneel(e);
    place(me, at.x + 1, at.y);
    bind(ctx, e, me);
    // (Far from any traveller folk think less often, and each try at the knot may fail.)
    place(me, at.x + 38, at.y);
    e.actor.inventory.length = 0;
    const off = until(20 * 15, () => !e.ai.bound, () => void place(e, at.x, at.y));
    check('left behind with the rope trailing, they slip away', off);
    s.entities.delete(e.id);
  }
  // Back at camp the sack goes into the band's strongbox, and spills out of it for whoever opens it.
  {
    const at = open(v.cx, v.cy - v.radius - 60);
    place(me, at.x + 3, at.y);
    const e = raider(at.x, at.y);
    const box = ctx.spawn('stash', at.x + 1.5, at.y, { z: sim.tiles.ground(at.x + 1.5, at.y) });
    addItem(bagOf(e), 'cloth', 7);
    e.ai.swag = [{ id: 'cloth', count: 7 }];
    bankSwag(ctx, { stash: box.id } as Group, [e]);
    check('a raider home with a sack empties it into the strongbox', !e.ai.swag && countItem(bagOf(e), 'cloth') === 0 && countItem(box.stored ?? [], 'cloth') === 7);
    s.entities.delete(e.id);
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: box.id });
    run(sim, 3);
    const lies = [...s.entities.values()].filter((o) => o.item?.id === 'cloth' && !o.dead && Math.hypot(o.pos.x - at.x, o.pos.y - at.y) < 8).reduce((n, o) => n + (o.item?.count ?? 0), 0);
    check('and whoever opens it has the goods', lies >= 7, `${lies}`);
  }
  // Good deeds, before the eyes of its people.
  const folk = [...s.entities.values()].filter((e): e is Creature => isCreature(e) && e.npc?.locationId === l.id && e.site !== undefined && !e.dead && e !== guard);
  const w = folk[0];
  if (w) {
    const spot = open(v.cx, v.cy);
    const watching = (): void => {
      place(me, spot.x, spot.y);
      place(w, spot.x + 2.5, spot.y);
      Object.assign(w.ai, { asleep: undefined, tend: undefined, mode: 'idle', goal: null, think: 40, feels: {} });
      w.angle = Math.PI;
      w.ai.yaw = Math.PI;
      run(sim, 3);
    };
    watching();
    me.actor && (me.actor.weapon = 'shovel');
    watching();
    const X = Math.floor(spot.x);
    const Y = Math.floor(spot.y) - 1;
    (book().dead ??= []).push({ name: 'Old Tam', x: X, y: Y, z: Math.floor(me.z) });
    ctx.matter.setKind(X, Y, GROUND_Z, tileCode('grass'));
    s.queues.effects.push({ target: { kind: 'tile', x: X, y: Y }, effects: [{ type: 'damage', amount: 5000, kind: 'blunt' }], source: me.id, from: { ...me.pos }, swing: 'overhead' });
    run(sim, 4);
    check('ground dug where one of theirs fell is their grave, and they are thanked for it', sim.tiles.kind(X, Y) === tileCode(CONTENT.rules.after.bury.grave as Parameters<typeof tileCode>[0]) && !book().dead?.some((d) => d.name === 'Old Tam') && logged('laidRest'), `${logged('laidRest')}`);
    watching();
    for (const st of storesOf(s, CONTENT, l.id)) st.stored = [];
    const st = storesOf(s, CONTENT, l.id)[0];
    if (st) {
      addItem((st.stored ??= []), 'bread', 8);
      ctx.emit({ type: 'returned', entity: me.id, place: l.id, item: 'bread', count: 8, x: me.pos.x, y: me.pos.y, z: me.z });
    }
    run(sim, 4);
    check('food brought to a bare store is thanked', logged('fedUs'));
    watching();
    const z = Math.floor(me.z) + 1;
    const oak = tileCode('woodWall');
    for (let i = 0; i < 4; i++) {
      (book().burnt ??= []).push(X + i, Y - 1, z, shapeByte(shapeId('cube'), 0), oak);
      s.volume.set(X + i, Y - 1, z, shapeByte(shapeId('cube'), 0), oak);
      ctx.emit({ type: 'placed', entity: me.id, recipe: 'wall', x: X + i + 0.5, y: Y - 0.5, z });
    }
    run(sim, 4);
    check('broken walls (cells) put back up are thanked', logged('rebuilt'));
    // A blow that answers a blow is no crime; one out of nowhere is.
    const strike = (from: Entity, to: Entity): void => {
      ctx.emit({ type: 'hit', target: to.id, source: from.id, damage: 5, blocked: false, parried: false, x: to.pos.x, y: to.pos.y, z: to.z + 1 });
      run(sim, 3);
    };
    watching();
    strike(w, me);
    strike(me, w);
    check('hitting back is no crime', !logged('beaten'));
    run(sim, CONTENT.rules.law.answer * 20 + 5);
    watching();
    strike(me, w);
    check('beating a villager is, and there is a fine on it', logged('beaten') && (book().wanted?.[name] ?? 0) > 0);
  }
}
if (failures() > 0) throw new Error(`${failures()} captive check(s) failed`);
