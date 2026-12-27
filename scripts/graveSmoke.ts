// GRAVES: an old village has named graves, a killed villager's stone says who did it, kin pick flowers and lay them there, digging one up is a crime with goods in it, and a traveller's own fall is marked (ground and 3D floor)
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, feelingOf } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { epitaph } from '../src/sim/graves';
import { familyName } from '../src/sim/kin';
import { graveSpot } from '../src/sim/places/aftermath';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import type { Entity, SimContext, SimEvent } from '../src/types';
import { GROUND_Z, addItem, shapeByte } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? s.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
lookAtGroups(ctx, GROUP_WAYS);
for (const g of s.groups?.list ?? []) if (l) {
  g.home = g.from = g.to = { x: l.pos.x + 9000, y: l.pos.y };
  delete g.via;
}
s.weather.time = 0.5;
const folk = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.locationId === l?.id && !e.dead && !!e.ai);
const book = () => (l ? s.ledger?.books[l.id] : undefined);
const plots = () => book()?.plots ?? [];
/** Steps till `done`, everything that happened kept; the tester is kept whole, the wilds quiet. */
const until = (ticks: number, done: (ev: SimEvent[]) => boolean): boolean => {
  for (let i = 0; i < ticks; i++) {
    const ev = sim.step();
    me.hp = me.maxHp;
    s.weather.time = Math.min(s.weather.time, 0.6);
    if (done(ev)) return true;
  }
  return false;
};
const stand = (x: number, y: number): void => {
  me.pos.x = x;
  me.pos.y = y;
  me.z = me.prevZ = sim.tiles.ground(x, y);
};
const read = (x: number, y: number): string => {
  stand(x + 1.6, y + 0.5);
  s.queues.use.push({ player: me.id, tileX: x, tileY: y, z: GROUND_Z, entity: null });
  for (const e of sim.step()) if (e.type === 'notice') return e.text;
  return '';
};

if (l) {
  until(400, () => plots().length > 0);
  const old = plots()[0];
  check('an old village has graves of its own families', plots().length > 0 && plots().every((g) => folk().some((e) => familyName(e.npc?.name ?? '') === familyName(g.name))), JSON.stringify(plots().map((g) => g.name)));
  if (old) check('you can read who lies there', sim.tiles.info(old.x, old.y).epitaph === true && read(old.x, old.y).includes(old.name), read(old.x, old.y));

  // Struck down by a raider, a sword by them: carried out, buried with it, and the stone has it all.
  const dead = folk().find((e) => e.npc?.role !== 'guard' && e.npc?.name && folk().some((o) => o !== e && familyName(o.npc?.name ?? '') === familyName(e.npc?.name ?? '')));
  const raider = ctx.spawn('raider', me.pos.x + 60, me.pos.y + 60, { z: sim.tiles.ground(me.pos.x + 60, me.pos.y + 60) });
  raider.called = 'Black Orla';
  if (dead?.npc) {
    const { name } = dead.npc;
    ctx.spawn('looseItem', dead.pos.x + 0.8, dead.pos.y, { z: dead.z, item: { id: 'gear:sword:iron:common', count: 1 } });
    dead.hp = 0;
    dead.dead = true;
    s.queues.kills.push({ killer: raider.id, def: dead.def, victim: dead.id });
    until(1, () => false);
    s.entities.delete(raider.id);
    stand(l.pos.x, l.pos.y);
    until(20 * 240, () => plots().some((g) => g.name === name));
    const g = plots().find((o) => o.name === name);
    check('buried by their own, with a stone of their own', !!g && sim.tiles.info(g.x, g.y).epitaph === true);
    if (g) {
      const words = epitaph(ctx, g);
      check('it says who killed them and on what day', words.includes(name) && words.includes('Black Orla') && words.includes(`day ${s.weather.day}`), words);
      check('what lay by them went in with them', (g.goods ?? []).some((i) => i.id.startsWith('gear:sword')), JSON.stringify(g.goods));

      // Flowers in bloom near by: one of the family goes for them.
      for (const o of plots()) if (o !== g) o.laid = s.weather.day;
      const F = tileCode('flowers');
      for (const [i, j] of [[6, 0], [7, 0], [0, 6], [-6, 0], [0, -6]] as const) if (!sim.tiles.info(g.x + i, g.y + j).solid && !sim.tiles.info(g.x + i, g.y + j).epitaph) sim.tiles.setKind(g.x + i, g.y + j, F);
      let kin: Entity | undefined;
      let inHand = false;
      const laid = until(20 * 240, (ev) => {
        kin ??= folk().find((e) => e.ai?.tend?.job === 'flowers');
        inHand ||= kin?.actor?.weapon === 'posy';
        return ev.some((e) => e.type === 'laid' && e.entity === kin?.id);
      });
      check('one of the family picks flowers and lays them there', laid && inHand && familyName(kin?.npc?.name ?? '') === familyName(name), `${kin?.npc?.name}, in hand ${inHand}, ${kin?.ai?.tend?.job}`);
      check('they stay by the stone a while, and the flowers lie there', kin?.ai?.tend?.job === 'mourn' && ctx.query.near(g.x + 0.5, g.y + 0.5, 1.5).some((e) => e.item?.id === 'posy'));

      // Yours too, seen by them.
      if (kin && me.actor) {
        const was = feelingOf(s.factions, kin, me);
        me.actor.weapon = 'posy';
        read(g.x, g.y);
        check('flowers you lay warm the family that sees it', feelingOf(s.factions, kin, me) > was && me.actor.weapon === null, `${was.toFixed(2)} -> ${feelingOf(s.factions, kin, me).toFixed(2)}`);
      }

      // Dug up for the sword.
      const fine = CONTENT.rules.law.crimes['dugUp']?.fine ?? 0;
      s.queues.effects.push({ target: { kind: 'tile', x: g.x, y: g.y }, effects: [{ type: 'damage', kind: 'blunt', amount: 9999 }], source: me.id, from: null });
      until(6, () => false);
      check('dug up, what was laid in with them comes to light', !sim.tiles.info(g.x, g.y).epitaph && ctx.query.near(g.x + 0.5, g.y + 0.5, 3).some((e) => e.item?.id.startsWith('gear:sword')) && !plots().includes(g));
      check('and whoever saw it holds it against you', fine > 0 && until(100, () => !!book()?.log.some((e) => e.what === 'graveRobbed')), JSON.stringify(book()?.log.slice(-2)));
    }
  }

  // Your own fall, on open ground, then on a floor high over it.
  if (me.player) for (const raised of [false, true]) {
    const at = graveSpot(ctx, l, 9) ?? { x: Math.floor(l.pos.x), y: Math.floor(l.pos.y) };
    const [x, y] = [at.x + 90, at.y + 90];
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) sim.tiles.setKind(x + i, y + j, tileCode('grass'));
    stand(x + 0.5, y + 0.5);
    if (raised) {
      const z0 = Math.floor(me.z) + 7;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) s.volume.set(x + i, y + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
      me.z = me.prevZ = z0 + 1;
    }
    run(sim, 5);
    const n = me.player.falls?.length ?? 0;
    const foe = ctx.spawn('raider', me.pos.x + 1.5, me.pos.y, { z: me.z });
    foe.called = 'Black Orla';
    addItem(me.actor?.inventory ?? [], 'log', 1);
    s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', kind: 'cut', amount: 9999 }], source: foe.id, from: null });
    run(sim, 3);
    s.entities.delete(foe.id);
    for (let i = 0; i < 20 * 120 && (me.player.downed !== undefined || me.hp <= 0); i++) sim.step();
    const mine = me.player.falls ?? [];
    const last = mine[mine.length - 1];
    if (raised) check('fallen on a floor high up, no marker hangs in the air', mine.length === n);
    else check('where you fell a marker stands, with your name, the day and who did it', mine.length === n + 1 && !!last && Math.hypot(last.x - x, last.y - y) < 4 && epitaph(ctx, last).includes('Black Orla') && epitaph(ctx, last).includes('Tester'), last ? epitaph(ctx, last) : `none, struck ${me.player.struck}`);
  }
}
if (failures()) throw new Error(`${failures()} grave check(s) failed`);
console.log('grave smoke ok');
