// The runebook in the hand: drawing runes on its ring (pen paths), what drawing does in the world (glow, noise, pace), the book needed, broken channels fizzle
import type { Simulation } from '../src/sim';
import { lightAt } from '../src/sim/lightAt';
import { CONTENT, bodyPace, heldLight, runeRing, spellKey } from '../src/content';
import { RuneDraw } from '../src/input/runeDraw';
import type { Mouse } from '../src/input/mouse';
import type { InputSnapshot, RuneId, SimContext, SimEvent } from '../src/types';
import { Tile, bagOf } from '../src/types';
import { CUBE, STONE, check, failures, flatten, gz, openSpot, run, types, world } from './matterKit';
import { sheetOf } from './smokeKit';

// The pen: every rune it passes over joins the line in the order met, and only once per pass.
{
  const known = [...CONTENT.runeOrder];
  const ring = runeRing(CONTENT, known);
  const hit = CONTENT.rules.ring.hit;
  let close = Infinity;
  for (const a of ring.spots) for (const b of ring.spots) if (a !== b) close = Math.min(close, Math.hypot(a.x - b.x, a.y - b.y));
  check('every rune you know floats on the ring, none touching another', ring.spots.length === known.length && close > hit * 2, `${ring.spots.length} runes, closest ${close.toFixed(3)} rad, radius ${ring.radius.toFixed(2)}`);
  const mouse = { yaw: 1, pitch: 0, pen: null } as unknown as Mouse;
  const book = new RuneDraw();
  book.raise(CONTENT, mouse, known, 0);
  const spot = (id: RuneId): { x: number; y: number } => ring.spots.find((s) => s.rune === id) ?? { x: 0, y: 0 };
  const moveTo = (p: { x: number; y: number }, steps = 4): void => {
    const pen = mouse.pen;
    if (!pen) return;
    const x0 = pen.x;
    const y0 = pen.y;
    for (let i = 1; i <= steps; i++) {
      pen.x = x0 + ((p.x - x0) * i) / steps;
      pen.y = y0 + ((p.y - y0) * i) / steps;
      book.step(CONTENT, mouse);
    }
  };
  moveTo(spot('fire'));
  moveTo(spot('fire'));
  moveTo(spot('nova'), 1);
  check('the pen links runes in the order it meets them, resting on one links it once', spellKey(book.links) === 'fire+nova', book.links.join('+'));
  moveTo({ x: 0, y: 0 });
  moveTo(spot('fire'));
  check('passing over a rune again links it again', spellKey(book.links) === 'fire+nova+fire', book.links.join('+'));
  book.undo();
  check('right click takes the last rune back', spellKey(book.links) === 'fire+nova');
  const pen = mouse.pen;
  // Straight out past the rune it rests on, over no other.
  if (pen) [pen.x, pen.y] = [pen.x * 50, pen.y * 50];
  book.step(CONTENT, mouse);
  check('the pen cannot run off past the ring', Math.hypot(mouse.pen?.x ?? 0, mouse.pen?.y ?? 0) <= ring.radius * CONTENT.rules.ring.reach + 1e-6 && mouse.yaw === 1);
  const out = book.lower(CONTENT, mouse, 10000);
  check('lowering the book hands back the line and frees the mouse', spellKey(out.links) === 'fire+nova' && !out.tapped && mouse.pen === null);
  book.raise(CONTENT, mouse, known, 0);
  check('a quick tap with nothing drawn opens the pages', book.lower(CONTENT, mouse, 100).tapped);
}

const { sim, me } = world(5151);
const spotAt = openSpot(sim, me.pos.x, me.pos.y);
const X = Math.floor(spotAt.x);
const Y = Math.floor(spotAt.y);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
sheetOf(me).runes = [...CONTENT.runeOrder];
// Inputs are taken once each by their number, so every one sent here gets a fresh one.
let seq = 100;
const go = (ticks: number, f?: (i: number) => Partial<InputSnapshot>): SimEvent[] => run(sim, ticks, (i) => ({ ...(f ? f(i) : {}), seq: ++seq }));

function scene(s: Simulation, onCell: boolean): void {
  flatten(s, X, Y, 12, Tile.Flagstone as 0);
  const g = gz(s, X, Y);
  for (let k = g - 2; k < g + 10; k++) for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) s.state.volume.set(X + i, Y + j, k, 0, 0);
  let z = s.tiles.ground(X + 0.5, Y + 0.5);
  if (onCell) {
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) s.state.volume.set(X + i, Y + j, g + 2, CUBE, STONE);
    z = g + 3;
  }
  me.pos.x = me.prev.x = X + 0.5;
  me.pos.y = me.prev.y = Y + 0.5;
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
  me.status = {};
  const sh = sheetOf(me);
  delete sh.channel;
  delete sh.drawing;
  sh.mana = sh.maxMana;
  s.state.weather.time = 0.95;
}

for (const onCell of [false, true]) {
  const where = onCell ? 'on a 3D floor' : 'on the ground';
  scene(sim, onCell);
  if (!bagOf(me).some((s) => s.id === 'runebook')) bagOf(me).push({ id: 'runebook', count: 1 });
  go(2);
  const dark = lightAt(ctx, me.pos.x + 1, me.pos.y, me.z);
  const walk = bodyPace(CONTENT, me, { held: null, swimming: false });
  const ev = go(3, (i) => ({ drawing: i === 0 ? ['fire'] : ['fire', 'nova'] }));
  const sh = sheetOf(me);
  check(`${where}: drawing in a raised runebook is seen on you`, spellKey(sh.drawing ?? []) === 'fire+nova', `${(sh.drawing ?? []).join('+')} downed ${me.player?.downed} dead ${me.dead} hp ${me.hp} ${types(ev).join(',')}`);
  check(`${where}: each rune linked rings out once (heard, and its motes shown)`, ev.filter((e) => e.type === 'runeLinked').length === 2 && (CONTENT.rules.senses.loud.runeLinked ?? 0) > 0);
  check(`${where}: the book is heard and seen thrust open once`, ev.filter((e) => e.type === 'bookRaised').length === 1);
  const L = heldLight(CONTENT, me);
  const lit = lightAt(ctx, me.pos.x + 1, me.pos.y, me.z);
  check(`${where}: the runes drawn glow in your hand and light the dark round you`, !!L && !L.flame && lit > dark + 0.05, `${dark.toFixed(2)} -> ${lit.toFixed(2)}`);
  check(`${where}: you walk slower with the book up`, bodyPace(CONTENT, me, { held: null, swimming: false }) < walk * 0.95);
  const shut = go(1, () => ({ drawing: null, prepare: ['fire', 'nova'] }));
  check(`${where}: and clapped shut on the runes drawn`, shut.some((e) => e.type === 'bookShut' && e.runes === 2));
  check(`${where}: lowering it prepares what was drawn`, spellKey(sh.prepared) === 'fire+nova' && !sh.drawing);
  go(1, () => ({ cast: true }));
  check(`${where}: a spell being gathered slows you more`, !!sh.channel && bodyPace(CONTENT, me, { held: null, swimming: false }) < walk * 0.7);
  me.status.staggered = 10;
  const broke = go(1);
  check(`${where}: a stagger knocks the gathering spell out of your hand: it fizzles`, !sh.channel && types(broke).includes('fizzle'));
  me.status = {};
  // Without the book: nothing to draw in, and the spell you had stays.
  const kept = bagOf(me).filter((s) => s.id === 'runebook');
  me.actor?.inventory.splice(0, me.actor.inventory.length, ...bagOf(me).filter((s) => s.id !== 'runebook'));
  const none = go(2, (i) => ({ drawing: ['frost'], prepare: i === 1 ? ['frost'] : null }));
  check(`${where}: without a runebook you cannot draw or prepare, and keep your spell`, !sh.drawing && spellKey(sh.prepared) === 'fire+nova' && !types(none).includes('runeLinked') && types(none).includes('notice'), `${sh.drawing?.join('+')} ${spellKey(sh.prepared)} ${types(none).join(',')} weapon ${me.actor?.weapon} downed ${me.player?.downed} hp ${me.hp}`);
  bagOf(me).push(...kept);
}

check('a new traveller starts with a runebook', CONTENT.rules.start.inventory.some((s) => s.id === 'runebook') && CONTENT.items.runebook?.tool === 'runebook');
const bad = failures();
if (bad) throw new Error(`${bad} rune drawing check(s) failed`);
console.log('all rune drawing checks passed');
