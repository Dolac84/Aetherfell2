// Casters change spells in the open: a hexer draws its next spell rune by rune with the circle at its feet, wipes it when you move, loses it to a stagger; and the circle's colours come from the elements
import { CONTENT, spellFor, spellKey } from '../src/content';
import { RuneCircles } from '../src/render/vfx/runeCircles';
import { spellHues } from '../src/render/vfx/runeColour';
import type { Entity, RuneId, SimContext, SimEvent } from '../src/types';
import { Tile } from '../src/types';
import { CUBE, STONE, check, failures, flatten, gz, openSpot, run, world } from './matterKit';
import { sheetOf } from './smokeKit';

const { sim, me } = world(7272);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const spot = openSpot(sim, me.pos.x, me.pos.y);
const [X, Y] = [Math.floor(spot.x), Math.floor(spot.y)];
const put = (e: Entity, x: number, z: number): void => {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = Y + 0.5;
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = e.vz = 0;
};
const at = (e: Entity): { x: number; y: number; z: number } => ({ x: e.pos.x, y: e.pos.y, z: e.z });

for (const cell of [false, true]) {
  const where = cell ? 'on a floor of cells' : 'on the ground';
  flatten(sim, X, Y, 26, Tile.Flagstone as 0);
  for (const e of [...sim.state.entities.values()]) if (e !== me) sim.state.entities.delete(e.id);
  const g = gz(sim, X, Y);
  for (let k = g - 2; k < g + 10; k++) for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) sim.state.volume.set(X + i, Y + j, k, cell && k === g + 2 ? CUBE : 0, cell && k === g + 2 ? STONE : 0);
  const z = cell ? g + 3 : sim.tiles.ground(X + 0.5, Y + 0.5);
  /** One step with everybody hale and the two of them `far` apart; says what happened. */
  const step = (hexer: Entity, far: number): SimEvent[] => {
    me.hp = me.maxHp;
    me.status = {};
    if (me.player) me.player.downed = 0;
    put(me, X - far / 2, z);
    put(hexer, X + far / 2, z);
    hexer.hp = hexer.maxHp;
    sheetOf(hexer).mana = 99;
    return run(sim, 1, () => ({ yaw: 0 }));
  };
  const fresh = (spells: { runes: RuneId[]; range: [number, number] }[]): Entity => {
    for (const e of [...sim.state.entities.values()]) if (e !== me) sim.state.entities.delete(e.id);
    const h = ctx.spawn('hexer', X + 5, Y + 0.5);
    h.angle = Math.PI;
    sheetOf(h).spells = spells.map((s) => ({ ...s, chance: 1 }));
    return h;
  };
  /** Steps until `done`, at most `most`. */
  const until = (h: Entity, far: number, most: number, done: () => boolean, ev: SimEvent[] = []): number => {
    for (let t = 0; t < most; t++) {
      if (done()) return t;
      ev.push(...step(h, far));
    }
    return -1;
  };

  const h = fresh([{ runes: ['frost', 'nova'], range: [0, 5] }, { runes: ['fire', 'beam'], range: [5, 18] }]);
  const s = sheetOf(h);
  const ev: SimEvent[] = [];
  const seen: string[] = [];
  const circles = new RuneCircles();
  let written = '';
  let gone = 0;
  const cast = until(h, 10, 400, () => {
    if (s.drawing && seen.at(-1) !== spellKey(s.drawing)) seen.push(spellKey(s.drawing));
    circles.collect(sim.state, me.id, null, me.pos, at, 1 / 20);
    const c = circles.list[0];
    if (c && c.x === h.pos.x && c.z === h.z) written = spellKey(c.links);
    if ((s.drawing?.length || s.channel) && !c) gone++;
    return ev.some((e) => e.type === 'spellCast' && e.entity === h.id);
  }, ev);
  check(`a hexer draws its spell rune by rune before it casts it (${where})`, cast > 0 && seen.join(' ') === ' fire fire+beam', `[${seen.join(' ')}] cast after ${cast} ticks`);
  check(`each rune is heard and seen as it joins (${where})`, ev.filter((e) => e.type === 'runeLinked' && e.entity === h.id).length === 2);
  check(`the circle at its feet writes them and stays till the spell is let go (${where})`, written === 'fire+beam' && gone === 0, `${written}, missing ${gone} steps`);
  // The same again needs no drawing.
  const more: SimEvent[] = [];
  until(h, 10, 400, () => more.some((e) => e.type === 'spellCast' && e.entity === h.id), more);
  check(`the spell it has ready it casts without drawing it again (${where})`, more.some((e) => e.type === 'spellCast' && e.entity === h.id) && !more.some((e) => e.type === 'runeLinked'));
  // You close in: it must change.
  const near: SimEvent[] = [];
  until(h, 3, 400, () => near.some((e) => e.type === 'spellCast' && e.entity === h.id), near);
  check(`step close and it is seen changing to another (${where})`, near.flatMap((e) => (e.type === 'runeLinked' ? [e.rune] : [])).join('+') === 'frost+nova' && spellKey(s.prepared) === 'frost+nova');

  // Halfway through the close one, you step back out of its reach.
  const w = fresh([{ runes: ['frost', 'nova'], range: [0, 5] }, { runes: ['fire', 'beam'], range: [5, 18] }]);
  until(w, 3, 200, () => sheetOf(w).drawing?.[0] === 'frost');
  const back: SimEvent[] = [];
  until(w, 10, 400, () => back.some((e) => e.type === 'spellCast' && e.entity === w.id), back);
  const did = back.flatMap((e) => (e.type === 'spellCast' && e.entity === w.id ? [e.spell] : []));
  check(`step away while it draws and it wipes the circle for one that reaches you (${where})`, did[0] === 'fire+beam', did.join(' '));

  const q = fresh([{ runes: ['fire', 'beam'], range: [5, 18] }]);
  until(q, 10, 200, () => (sheetOf(q).drawing?.length ?? 0) > 0);
  q.status['staggered'] = 6;
  const broke = step(q, 10);
  check(`stagger it while it draws and the spell is lost with a fizzle (${where})`, !sheetOf(q).drawing && broke.some((e) => e.type === 'fizzle' && e.entity === q.id) && sheetOf(q).prepared.length === 0);
}

// You gathering a spell keep the circle you drew.
{
  const c = new RuneCircles();
  const sheet = sheetOf(me);
  for (const e of [...sim.state.entities.values()]) if (e !== me) sim.state.entities.delete(e.id);
  const step = (own: RuneId[] | null, n: number): void => {
    for (let i = 0; i < n; i++) c.collect(sim.state, me.id, own, me.pos, at, 1 / 60);
  };
  step(['fire', 'nova'], 30);
  step(null, 4);
  sheet.channel = { spell: 'fire+nova', t: 0 };
  step(null, 1);
  check('a traveller casting what it just drew keeps its circle whole', c.list[0]?.grown === 1 && c.list[0].fold === 1);
  delete sheet.channel;
}

// Colours: what the elements are, together.
const els = CONTENT.runeOrder.filter((r) => CONTENT.runes[r]?.essence);
const key = (l: RuneId[]): string => JSON.stringify(spellHues(l));
check('each element alone has a colour of its own', new Set(els.map((r) => key([r]))).size === els.length);
let same = 0;
for (const a of els) for (const b of els) if (a !== b && key([a, b]) === key([a])) same++;
check('two elements together look like neither alone', same === 0);
check('fire with frost runs through both colours', spellHues(['fire', 'frost', 'nova']).hues.length === 2);
const rot = spellFor(CONTENT, 'life+earth');
check('elements that turn into another take its colour', !!rot && spellHues(['life', 'earth']).hues.length === 1);
check('a form or an augment changes no colour', key(['fire', 'nova', 'grand']) === key(['fire']));
const bad = failures();
if (bad) throw new Error(`${bad} caster check(s) failed`);
console.log('all caster checks passed');
