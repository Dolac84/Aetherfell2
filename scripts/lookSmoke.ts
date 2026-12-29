// LOOKS: blood gets on whoever fights and washes off in water, folk react to it, raider red passes among raiders and not at the gate, and a town's watch goes by how a doer looked (ground and 3D cell)
import { check, failures, find, run, visit, world } from './siteKit';
import { hearOut } from './smokeKit';
import { CONTENT, bloodOf, bloodOn, feelingOf, isYoung, lookWords } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { sense } from '../src/sim/ai/senses';
import { knownTo, takenFor } from '../src/sim/looks';
import { regard } from '../src/sim/social/answers';
import { placeNews } from '../src/sim/social/placeTalk';
import { askFor } from '../src/sim/social/trade';
import { lawOptions } from '../src/sim/social/law';
import { outfitted } from '../src/render/entities/gearArt';
import type { Creature, Entity, SimContext, SimEvent } from '../src/types';
import { Tile, emptyInput, shapeByte } from '../src/types';

const COAT = 'gear:tunic:wool:common~5';
const GREY = 'gear:tunic:linen:common~7';
const RED = 'gear:tunic:crimson:common~5';
const X = 18000;
const Y = 18000;
type W = ReturnType<typeof world>;
const ctxOf = (w: W): SimContext => (w.sim as unknown as { ctx: SimContext }).ctx;
const put = (e: Entity, x: number, y: number, z: number): void => {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = e.vz = 0;
};
const step = (w: W, n: number, each?: () => void): SimEvent[] => {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    each?.();
    w.sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i, 0) });
    out.push(...w.sim.step(), ...hearOut(w.sim));
  }
  return out;
};
function field(up = false): W & { z: number } {
  const w = world(4242);
  for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) w.sim.tiles.setKind(X + i, Y + j, Tile.Flagstone as 0);
  let z = w.sim.tiles.ground(X, Y);
  if (up) {
    const h = Math.floor(z) + 7;
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) w.sim.state.volume.set(X + i, Y + j, h, tileCode('stoneWall'), shapeByte(shapeId('cube'), 0));
    z = h + 1;
  }
  for (const e of [...w.sim.state.entities.values()]) if (!e.player) w.sim.state.entities.delete(e.id);
  put(w.me, X + 0.5, Y + 0.5, z);
  if (w.me.player) w.me.player.cheats = { ...(w.me.player.cheats ?? {}), god: true };
  w.me.worn = { torso: COAT, legs: 'gear:leggings:wool:common' };
  w.sim.state.weather.time = 0.5;
  return { ...w, z };
}

for (const up of [false, true]) {
  const on = up ? ' (on a 3D cell)' : '';
  const w = field(up);
  const ctx = ctxOf(w);
  const { me, sim, z } = w;
  const foe = ctx.spawn('raider', X + 2, Y + 0.5, { z, prevZ: z });
  foe.faction = 'cabal';
  for (let k = 0; k < 3; k++) {
    sim.state.queues.effects.push({ target: { kind: 'entity', id: foe.id }, effects: [{ type: 'damage', amount: 30, kind: 'cut' }], source: me.id, from: { x: me.pos.x, y: me.pos.y }, swing: 'right', aim: 'torso' });
    foe.invuln = 0;
    foe.hp = foe.maxHp;
    step(w, 1);
  }
  check(`blows leave blood on the hands that struck and on who was struck${on}`, bloodOn(me, 'arms') > 0.3 && bloodOn(foe, 'torso') + bloodOn(foe, 'arms') + bloodOn(foe, 'head') + bloodOn(foe, 'legs') > 0.2, `${bloodOn(me, 'arms')} / ${JSON.stringify(foe.actor?.stains)}`);
  const id = CONTENT.things.player?.sprite ?? 'player';
  const art = CONTENT.art[id];
  const bloody = art && outfitted(id, art, me)?.id;
  check(`and it is drawn on them${on}`, !!bloody?.includes('|~') && bloody.includes('arms'), bloody);
  const stained = me.actor?.stains?.[COAT];
  me.worn = { ...me.worn, torso: GREY };
  check(`a stain stays with the coat it is on${on}`, (stained ?? 0) > 0 && bloodOn(me, 'torso') === 0);
  me.worn = { ...me.worn, torso: COAT };
  sim.state.entities.delete(foe.id);

  const v = ctx.spawn('villager', X + 3.5, Y + 0.5, { z, prevZ: z });
  v.angle = Math.PI;
  const r0 = regard(ctx, v, me);
  const p0 = askFor(ctx, v, me, 100);
  const keep = me.actor?.stains;
  if (me.actor) delete me.actor.stains;
  const r1 = regard(ctx, v, me);
  check(`blood makes folk colder and dearer${on}`, r0 < r1 - 0.1 && p0 > askFor(ctx, v, me, 100), `${r0.toFixed(2)} < ${r1.toFixed(2)}`);
  if (me.actor && keep) me.actor.stains = keep;
  const hold = (): void => {
    put(v, X + 3.5, Y + 0.5, z);
    put(me, X + 0.5, Y + 0.5, z);
    v.angle = Math.PI;
    if (v.ai) [v.ai.mode, v.ai.goal, v.ai.think, v.ai.target] = ['idle', null, 99, null];
  };
  let stance = '';
  const saw = step(w, 60, () => {
    hold();
    stance ||= v.actor?.act?.stance ?? '';
  });
  const notes = Object.values(v.ai?.bark?.looks ?? {})[0];
  check(`a passer-by sees it and starts, hand to mouth${on}`, stance === 'startle' && !!notes?.shows.includes('bloodied'), `${stance} ${JSON.stringify(notes)} ${saw.filter((e) => e.type === 'say').map((e) => ('text' in e ? e.text : '')).join('|')}`);
  // A bucketful at a time.
  let rinsed = 0;
  for (let k = 0; k < 40 && me.actor?.stains; k++) {
    sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'soak', amount: 1 }], source: null, from: null });
    rinsed += step(w, 20, hold).filter((e) => e.type === 'rinsed').length;
  }
  check(`water takes it off, and it is seen and heard to${on}`, bloodOf(CONTENT, me) === 0 && rinsed > 0, `${rinsed} rinses, ${JSON.stringify(me.actor?.stains)}`);
  step(w, 40, hold);
  check(`and they see that too${on}`, !Object.values(v.ai?.bark?.looks ?? {})[0]?.shows.includes('bloodied'));
  sim.state.entities.delete(v.id);

  // ---- Raider red among raiders
  me.worn = { torso: RED };
  step(w, 21, () => put(me, X + 0.5, Y + 0.5, z));
  const r = ctx.spawn('raider', X + 9.5, Y + 0.5, { z, prevZ: z });
  r.angle = Math.PI;
  check(`raider red passes for one of theirs${on}`, me.guise === 'cabal' && feelingOf(sim.state.factions, r, me) > 0, `${me.guise} ${feelingOf(sim.state.factions, r, me)}`);
  step(w, 100, () => {
    put(me, X + 0.5, Y + 0.5, z);
    if (r.pos.x < X + 7) put(r, X + 9.5, Y + 0.5, z);
  });
  check(`a raider at ten paces leaves them be${on}`, r.ai?.target !== me.id && (r.ai?.feels?.[me.id] ?? 0) >= 0);
  let found = false;
  for (let k = 0; k < 1200 && !found; k++) {
    step(w, 1, () => {
      put(me, X + 0.5, Y + 0.5, z);
      put(r, X + 2.5, Y + 0.5, z);
      r.angle = Math.PI;
    });
    found = (r.ai?.feels?.[me.id] ?? 0) < -0.5;
  }
  check(`face to face they are found out in the end${on}`, found);
  sim.state.entities.delete(r.id);

  // ---- Wolves smell blood behind them in the dark
  me.worn = { torso: COAT };
  const wolf = ctx.spawn('wolf', X + 13, Y + 0.5, { z, prevZ: z }) as Creature;
  wolf.angle = 0;
  const brain = CONTENT.brains.pack;
  if (brain) {
    const before = sense(ctx, wolf, brain, false).seen.some((s) => s.e === me);
    if (me.actor) me.actor.stains = { arms: 1 };
    ctx.query.near(me.pos.x, me.pos.y, 1);
    check(`a wolf facing away smells the blood${on}`, !before && sense(ctx, wolf, brain, false).seen.some((s) => s.e === me));
  }
}

// ---- A village: the watch and raider red, and a deed told by how its doer looked
{
  const w = world(4242);
  const { sim, me } = w;
  const ctx = ctxOf(w);
  const v = find(sim, 'village');
  check('a village', !!v);
  if (v && me.player) {
    me.player.cheats = { ...(me.player.cheats ?? {}), god: true };
    me.worn = { torso: COAT };
    visit(sim, me, v);
    const loc = () => sim.state.locations.find((l) => l.name === v.name);
    for (let t = 0; t < 1200 && !loc()?.populated; t++) run(sim, 1);
    const place = loc()?.id ?? -1;
    const folk = [...sim.state.entities.values()].filter((e) => e.npc?.locationId === place && !e.dead && !isYoung(e));
    const guard = folk.find((e) => e.npc?.role === 'guard');
    const plain = folk.find((e) => e.npc?.role !== 'guard');
    check('a guard and a neighbour', !!guard && !!plain);
    if (guard && plain && guard.npc) {
      const book = () => sim.state.ledger?.books[place];
      const beside = (): void => {
        put(me, guard.pos.x - 2, guard.pos.y, guard.z);
        guard.angle = Math.PI;
      };
      sim.state.weather.time = 0.5;
      me.worn = { torso: RED };
      const heard: string[] = [];
      const hear = (n: number, each: () => void): void => {
        for (const e of step(w, n, each)) if (e.type === 'say' && e.speaker === guard.id) heard.push(e.text);
      };
      for (let k = 0; k < 20 && !guard.ai?.arrest?.said; k++) hear(20, beside);
      check('a guard has raider red off whoever wears it', guard.ai?.arrest?.order === 'colours' && heard.some((t) => CONTENT.talk.law.orders.colours.tell.includes(t)), heard.join(' | '));
      me.worn = { torso: COAT };
      hear(60, beside);
      check('taken off, that is the end of it', !guard.ai?.arrest && !book()?.wanted && heard.some((t) => CONTENT.talk.law.orders.colours.done.includes(t)), heard.join(' | '));

      if (guard.ai) delete guard.ai.faces;
      sim.state.queues.places.push({ place, what: 'thieved', by: me.player.name, fine: 40, look: lookWords(CONTENT, me) });
      step(w, 2, beside);
      const b = book();
      if (b) b.looks = { [me.player.name]: { marks: [`+${COAT}`], words: lookWords(CONTENT, me) } };
      check('the watch knows the coat', knownTo(ctx, guard, me) && lawOptions(ctx, guard, me).some((o) => o.label.includes('40')));
      const told = placeNews(ctx, plain, 0)?.text ?? '';
      check('the town tells of the coat, not the name', told.includes('wool tunic') && !told.includes(me.player.name), told);
      me.worn = { torso: GREY };
      if (guard.ai) delete guard.ai.arrest;
      step(w, 80, beside);
      check('in another coat they walk past', !knownTo(ctx, guard, me) && !guard.ai?.arrest, JSON.stringify(guard.ai?.arrest));
      check('and may still own up', lawOptions(ctx, guard, me).some((o) => o.action === 'payFine' && o.label.includes('one you are looking for')));
      // A friend puts on the coat.
      sim.enqueue({ type: 'join', playerId: 'p2', name: 'Pal' });
      step(w, 2);
      const pal = sim.state.entities.get(sim.state.players['p2'] ?? -1);
      if (pal) {
        pal.worn = { torso: COAT };
        check('a friend in that coat is taken for them', takenFor(ctx, book(), pal) === me.player.name);
        for (let k = 0; k < 4 && !guard.ai?.arrest; k++) step(w, 20, () => put(pal, guard.pos.x - 6, guard.pos.y, guard.z));
        check('and the watch goes after the friend', guard.ai?.arrest?.who === pal.id && guard.ai.arrest.as === me.player.name, JSON.stringify(guard.ai?.arrest));
      } else check('a friend', false);
      me.severed = { arms: [1] };
      if (b) b.looks = { [me.player.name]: { marks: [`+${COAT}`, '-arms1'], words: lookWords(CONTENT, me) } };
      check('no coat hides a missing arm', knownTo(ctx, guard, me) && lookWords(CONTENT, me).startsWith('a one-armed'), lookWords(CONTENT, me));
    }
  }
}
if (failures()) throw new Error(`${failures()} look check(s) failed`);
