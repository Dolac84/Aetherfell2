// AFTERMATH: a town's folk put out its fires, go to see what a death was, bury their dead in a grave by the town, and mend what fire took from planks in its store.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, feelingOf } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { related } from '../src/sim/kin';
import { ignite } from '../src/sim/effects/spotEffects';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import type { Entity, SimContext } from '../src/types';
import { GROUND_Z, shapeByte, addItem, countItem, removeItem } from '../src/types';
import { storeNear, storesOf } from '../src/sim/stores';

const CUBE = shapeByte(shapeId('cube'), 0);
const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
check('a village', !!l?.populated);
// Travelling groups kept far off, so none walks through the scene.
lookAtGroups(ctx, GROUP_WAYS);
for (const g of sim.state.groups?.list ?? []) if (l) {
  g.home = g.from = g.to = { x: l.pos.x + 9000, y: l.pos.y };
  delete g.via;
}
const A = CONTENT.rules.after;
sim.state.weather.time = 0.5;
const folk = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc?.locationId === l?.id && !e.dead && !!e.ai);
const book = () => (l ? sim.state.ledger?.books[l.id] : undefined);
const said: string[] = [];
const runSay = (ticks: number, until?: () => boolean): void => {
  for (let i = 0; i < ticks; i++) {
    for (const ev of sim.step()) if (ev.type === 'say') said.push(ev.text);
    if (until?.()) return;
  }
};

/** A wooden cell of a building in the village with open air beside it (somewhere to stand). */
const woodCell = (skip: Set<string>): { x: number; y: number; z: number } | undefined => {
  if (!l) return undefined;
  for (let r = 4; r < l.radius; r += 2) {
    for (let a = 0; a < 24; a++) {
      const x = Math.floor(l.pos.x + Math.cos(a / 3.82) * r);
      const y = Math.floor(l.pos.y + Math.sin(a / 3.82) * r);
      const g = Math.floor(ctx.tiles.ground(x + 0.5, y + 0.5));
      for (let z = g; z < g + 3; z++) {
        const inf = ctx.matter.info(x, y, z);
        if (!inf || z === GROUND_Z || inf.material !== 'wood' || inf.flammability <= 0 || skip.has(`${x},${y},${z}`)) continue;
        return { x, y, z };
      }
    }
  }
  return undefined;
};

if (l) {
  const used = new Set<string>();
  // A fire in the village: folk come and put it out.
  const c = woodCell(used);
  check('a timber wall in the village', !!c);
  if (c) {
    used.add(`${c.x},${c.y},${c.z}`);
    ignite(ctx, c.x, c.y, c.z, 1);
    let sent = 0;
    runSay(20 * 40, () => {
      sent = Math.max(sent, folk().filter((e) => e.ai?.tend?.job === 'douse').length);
      return sent > 0 && ctx.matter.get('fire', c.x, c.y, c.z) <= 0 && !folk().some((e) => e.ai?.tend?.job === 'douse');
    });
    check('folk are sent to the fire, a few at most', sent >= 1 && sent <= A.douse.crew, `sent ${sent}`);
    check('they call for water and put it out', ctx.matter.get('fire', c.x, c.y, c.z) <= 0 && said.some((s) => CONTENT.talk.after.douse.includes(s)), said.slice(-3).join(' | '));
  }
  // A wall that burns out is kept to mend, and mended from planks in the store.
  // (Not beside the one just put out: the buckets left it soaked, and it may go out again.)
  if (c) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) used.add(`${c.x + i},${c.y + j},${c.z + k}`);
  const w = woodCell(used);
  if (w) {
    used.add(`${w.x},${w.y},${w.z}`);
    const was = ctx.matter.kind(w.x, w.y, w.z);
    ctx.matter.set('fuel', w.x, w.y, w.z, 1);
    ctx.matter.set('fire', w.x, w.y, w.z, 100);
    run(sim, 3);
    check('a burnt-out wall is gone and kept in the record to mend', ctx.matter.kind(w.x, w.y, w.z) !== was && (book()?.burnt?.length ?? 0) >= 5, `burnt ${book()?.burnt?.length}`);
    check('the town tells of the fire', !!book()?.log.some((e) => e.what === 'burnt'));
    const b = book();
    if (b) {
      const sg = (l && storeNear(sim.state, CONTENT, l.id, w.x, w.y, true)?.stored) || [];
      addItem(sg, 'plank', 4);
      const planks = countItem(sg, 'plank');
      b.mendAt = sim.state.tick;
      let worker = false;
      let carried = false;
      runSay(20 * 120, () => {
        worker ||= folk().some((e) => e.ai?.tend?.job === 'mend');
        carried ||= folk().some((e) => e.ai?.tend?.job === 'mend' && e.actor?.weapon === 'plank');
        return ctx.matter.kind(w.x, w.y, w.z) === was;
      });
      check('someone goes to mend it, and it stands again', worker && ctx.matter.kind(w.x, w.y, w.z) === was);
      check('it cost a plank, fetched from the store and carried there in hand', carried && countItem(sg, 'plank') < planks, `carried ${carried}, ${countItem(sg, 'plank')} of ${planks}`);
      check('mended: its spot is off the record and the town tells of it', !(b.burnt ?? []).some((_, i) => i % 5 === 0 && b.burnt?.[i] === w.x && b.burnt[i + 1] === w.y && b.burnt[i + 2] === w.z) && !!b.log.some((e) => e.what === 'mended'));
      // (The carpenter may have fetched the rest for work of their own.)
      addItem(sg, 'plank', 4);
      // Days behind with nobody to do it, the backlog is mended at once.
      const w2 = woodCell(used);
      if (w2) {
        const was2 = ctx.matter.kind(w2.x, w2.y, w2.z);
        ctx.matter.set('fuel', w2.x, w2.y, w2.z, 1);
        ctx.matter.set('fire', w2.x, w2.y, w2.z, 100);
        run(sim, 3);
        b.mendAt = sim.state.tick - Math.round((CONTENT.rules.places.every * 0 + 5 * (20 * 60 * 60)) / A.mend.per);
        run(sim, A.every + 1);
        check('days behind: mended at once', ctx.matter.kind(w2.x, w2.y, w2.z) === was2);
      }
      // A stone wall broken by blows (cells and a ground tile alike) is mended too, with what lies by it when the store has none.
      for (const cell of [true, false]) {
        const where = cell ? 'of cells' : 'on the ground';
        const near = folk()[0];
        if (!near) break;
        const open = (x: number, y: number): boolean => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => !ctx.tiles.blocked(x + i, y + j) && sim.state.volume.topAt(x + i, y + j) <= ctx.tiles.ground(x + i, y + j) + 0.05));
        let at: { x: number; y: number } | undefined;
        for (let r = 5; r < 30 && !at; r++) for (let a = 0; a < 16 && !at; a++) {
          const [x, y] = [Math.floor(l.pos.x + Math.cos(a / 2.55) * r), Math.floor(l.pos.y + Math.sin(a / 2.55) * r)];
          if (open(x, y)) at = { x, y };
        }
        if (!at) break;
        b.burnt = [];
        b.log = [];
        const z = cell ? Math.ceil(ctx.tiles.ground(at.x + 0.5, at.y + 0.5)) : GROUND_Z;
        const stone = tileCode('stoneWall');
        if (cell) sim.state.volume.set(at.x, at.y, z, CUBE, stone);
        else ctx.tiles.setKind(at.x, at.y, stone);
        removeItem(sg, 'roughStone', countItem(sg, 'roughStone'));
        sim.state.queues.effects.push({ target: cell ? { kind: 'cell', x: at.x, y: at.y, z } : { kind: 'tile', x: at.x, y: at.y }, effects: [{ type: 'damage', kind: 'blunt', amount: 5000 }], source: null, from: null, swing: 'overhead' });
        run(sim, 2);
        check(`a stone wall ${where} smashed is kept in the record, and told of`, ctx.matter.kind(at.x, at.y, z) !== stone && (b.burnt?.length ?? 0) >= 5 && b.log.some((e) => e.what === 'broken'), `${b.burnt} ${b.log.map((e) => e.what)}`);
        b.mendAt = sim.state.tick;
        const spot = at;
        if (cell) ctx.dropItems(at.x + 1.8, at.y + 0.5, ctx.tiles.ground(at.x + 1.8, at.y + 0.5) + 0.3, [{ id: 'roughStone', count: 1 }]);
        else addItem(sg, 'roughStone', 1);
        // Whoever sets out for it first is called away: somebody else takes it up.
        let sent = 0;
        runSay(20 * 480, () => {
          const m = folk().find((e) => e.ai?.tend?.job === 'mend' && e.ai.tend.x === spot.x && e.ai.tend.y === spot.y);
          if (m?.ai && !sent++) delete m.ai.tend;
          return ctx.matter.kind(spot.x, spot.y, z) === stone;
        });
        check(`and put up again with ${cell ? 'a stone lying by it' : 'a stone from the store'} (${where})`, ctx.matter.kind(at.x, at.y, z) === stone);
        run(sim, 25);
        check(`the town says so (${where})`, b.log.some((e) => e.what === 'mended'), b.log.map((e) => e.what).join());
        if (cell) sim.state.volume.set(at.x, at.y, z, 0, 0);
        else ctx.tiles.setKind(at.x, at.y, tileCode('grass'));
      }
      // Raiders made off with goods: what they let fall goes back to the store, and whoever brings the rest back is thanked.
      const store = storeNear(sim.state, CONTENT, l.id, l.pos.x, l.pos.y, true);
      const name = me.player?.name ?? '';
      if (store?.stored) {
        const thief = ctx.spawn('raider', store.pos.x, store.pos.y, { z: store.z, prevZ: store.z });
        ctx.emit({ type: 'took', entity: thief.id, place: l.id, item: 'cloth', count: 4, x: store.pos.x, y: store.pos.y, z: store.z });
        ctx.emit({ type: 'took', entity: thief.id, place: l.id, item: 'leather', count: 4, x: store.pos.x, y: store.pos.y, z: store.z });
        run(sim, 2);
        check('a place knows what raiders carried off', b.missing?.['cloth'] === 4 && b.missing['leather'] === 4, JSON.stringify(b.missing));
        sim.state.entities.delete(thief.id);
        const had = countItem(store.stored, 'cloth');
        ctx.dropItems(store.pos.x + 5, store.pos.y + 1, store.z + 0.3, [{ id: 'cloth', count: 4 }]);
        runSay(20 * 90, () => !b.missing?.['cloth']);
        check('stolen goods let fall in the street are carried back to the store by hand', !b.missing?.['cloth'] && storesOf(sim.state, CONTENT, l.id).some((e) => countItem(e.stored ?? [], 'cloth') >= 4), `${had} ${JSON.stringify(b.missing)}`);
        const stood = b.standing[name] ?? 0;
        me.pos = { x: store.pos.x + 1.2, y: store.pos.y };
        me.z = me.prevZ = store.z;
        addItem(me.actor?.inventory ?? [], 'leather', 4);
        store.stored.splice(12);
        run(sim, 1, () => ({ stow: { entity: store.id, item: 'leather', put: true } }));
        run(sim, 2);
        check('you put the rest back: they thank you for it', !b.missing?.['leather'] && (b.standing[name] ?? 0) > stood && b.log.some((e) => e.what === 'returned' && e.by === name), `${JSON.stringify(b.missing)} ${stood} -> ${b.standing[name]}`);
      }
      // One of theirs dies in your pay: they hear of it, and their kin hold it against you.
      const hand = folk().find((e) => e.npc?.seat !== undefined && folk().some((o) => o !== e && o.npc?.seat !== undefined && related(b, o.npc.seat, e.npc?.seat ?? -1)));
      if (hand?.npc) {
        const seat = hand.npc.seat ?? -1;
        const mum = folk().find((o) => o !== hand && o.npc?.seat !== undefined && related(b, o.npc.seat, seat));
        const felt = mum ? feelingOf(sim.state.factions, mum, me) : 0;
        const stood = b.standing[name] ?? 0;
        hand.faction = me.faction;
        hand.npc.hired = { by: me.player?.peerId ?? '', wage: 1, paid: 99, owed: 0 };
        hand.dead = true;
        sim.state.queues.kills.push({ killer: -1, def: hand.def, victim: hand.id });
        run(sim, 2);
        check('a hired hand dead in your pay is known at home, and held against you', b.log.some((e) => e.what === 'handLost' && e.by === name) && (b.standing[name] ?? 0) < stood && !!mum && feelingOf(sim.state.factions, mum, me) < felt, `${b.log.map((e) => e.what)} ${stood} -> ${b.standing[name]}`);
        b.dead = [];
      }
      // No planks: it waits.
      const w3 = woodCell(used);
      if (w3) {
        removeItem(sg, 'plank', countItem(sg, 'plank'));
        ctx.matter.set('fuel', w3.x, w3.y, w3.z, 1);
        ctx.matter.set('fire', w3.x, w3.y, w3.z, 100);
        run(sim, 3);
        b.mendAt = sim.state.tick;
        run(sim, 20 * 10);
        check('no planks in store: it waits', ctx.matter.kind(w3.x, w3.y, w3.z) === -1 && (b.burnt?.length ?? 0) >= 5);
      }
    }
  }
  // A stranger dies at the edge of the village: someone goes to see.
  const near = folk()[0];
  if (near) {
    // On open ground 7 m off (not inside a fence or under a roof), wherever the first of its folk happens to be.
    const open = (x: number, y: number): boolean => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => !ctx.tiles.blocked(x + i, y + j) && sim.state.volume.topAt(x + i, y + j) <= ctx.tiles.ground(x + i, y + j) + 0.05));
    const a = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4).find((t) => open(near.pos.x + Math.cos(t) * 7, near.pos.y + Math.sin(t) * 7)) ?? 0;
    const sx = near.pos.x + Math.cos(a) * 7;
    const sy = near.pos.y + Math.sin(a) * 7;
    const r = ctx.spawn('raider', sx, sy, { z: ctx.tiles.ground(sx, sy), prevZ: ctx.tiles.ground(sx, sy) });
    run(sim, 1);
    r.hp = 0;
    r.dead = true;
    sim.state.queues.kills.push({ killer: near.id, def: r.def, victim: r.id });
    let looker: Entity | undefined;
    let close = false;
    runSay(20 * 30, () => {
      looker ??= folk().find((e) => e.ai?.tend?.job === 'look' && Math.hypot(e.ai.tend.x - r.pos.x, e.ai.tend.y - r.pos.y) < 6);
      if (looker) close ||= Math.hypot(looker.pos.x - r.pos.x, looker.pos.y - r.pos.y) < A.look.near + 1.5;
      return close;
    });
    check('a death in the village: one of its folk goes to see', !!looker && close, looker ? `${Math.hypot(looker.pos.x - r.pos.x, looker.pos.y - r.pos.y).toFixed(1)} m from the body` : 'nobody');
  }
  // One of its own dies: they are buried in a grave by the village.
  const dead = folk().find((e) => e.npc?.role !== 'guard' && e.npc?.name);
  if (dead?.npc) {
    const name = dead.npc.name;
    const graves0 = book()?.graves ?? 0;
    dead.hp = 0;
    dead.dead = true;
    sim.state.queues.kills.push({ killer: -1, def: dead.def, victim: dead.id });
    run(sim, 1);
    check('the dead are kept to bury', !!book()?.dead?.some((d) => d.name === name));
    let digger: Entity | undefined;
    runSay(20 * 180, () => {
      digger ??= folk().find((e) => e.ai?.tend?.job === 'bury' && e.ai.tend.name === name);
      return !book()?.dead?.length;
    });
    const g = digger?.ai?.tend;
    check('someone goes to them and buries them', !!digger && !book()?.dead && (book()?.graves ?? 0) > graves0, digger ? `graves ${graves0} -> ${book()?.graves}, left ${JSON.stringify(book()?.dead)}` : 'nobody');
    check('the town remembers the burial', !!book()?.log.some((e) => e.what === 'buried' && e.by === name));
    check('words over the grave', said.some((s) => s.includes(name)));
    // The grave tile stands past the village's edge.
    let grave = false;
    const code = CONTENT.tileIds[A.bury.grave];
    for (let dy = -l.radius - 20; dy <= l.radius + 20 && !grave; dy++) for (let dx = -l.radius - 20; dx <= l.radius + 20; dx++) if (ctx.tiles.kind(Math.floor(l.pos.x) + dx, Math.floor(l.pos.y) + dy) === code && Math.hypot(dx, dy) > l.radius) grave = true;
    check('a grave by the village', grave && g === undefined);
  }
  const size = JSON.stringify(book() ?? {}).length;
  check('the record stays small', size < 4000, `${size} B`);
}
if (failures() > 0) throw new Error(`${failures()} aftermath check(s) failed`);
console.log('aftermath smoke ok');
