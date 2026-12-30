// Holding and placing building pieces: every placing recipe makes a piece, making one lays nothing, T turns it, a click places it instead of swinging, the next comes to hand, things stand where you look, and the presses survive the wire and the input queue (ground and 3D floor)
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import type { InputSnapshot, SimContext } from '../src/types';
import { PRESS_KEYS, bagOf, emptyInput, hasPress } from '../src/types';
import { CONTENT, pieceOf, placedBy, placesInWorld } from '../src/content';
import { cleanInput } from '../src/net/messages';
import { InputQueues, canFold, foldInputs, holdInput } from '../src/sim/inputQueue';

// Data: one piece per placing recipe, each naming the recipe it places, and no piece for anything else.
const placing = Object.entries(CONTENT.recipes).filter(([, r]) => placesInWorld(r));
const missing = placing.filter(([id]) => placedBy(CONTENT, pieceOf(id)) !== CONTENT.recipes[id]).map(([id]) => id);
check('every recipe that lays, paves, raises or sets down makes a piece that places it', placing.length > 20 && missing.length === 0, `${placing.length} recipes, missing ${missing.join(',')}`);
check('pieces weigh what went into them', (CONTENT.items[pieceOf('timberWall')]?.weight ?? 0) > 0 && (CONTENT.items[pieceOf('hovelKit')]?.weight ?? 0) > (CONTENT.items[pieceOf('timberWall')]?.weight ?? 0));
check('no piece for a recipe that makes an item', !Object.entries(CONTENT.recipes).some(([id, r]) => r.makes.item && CONTENT.items[pieceOf(id)]));

// The two presses cross the wire and fold in the queue like any one-off press.
const wire = cleanInput({ ...emptyInput(1, 0), click: true, turnPiece: true });
check('a click and a turn reach the host from a friend', wire.click && wire.turnPiece);
const press = { ...emptyInput(1, 0), click: true };
check('a queued click is kept, folded and not repeated', hasPress(press) && foldInputs(emptyInput(0, 0), press).click && !holdInput(press).click && !canFold(press, press));

// Every one-off press is played exactly once: before late ticks, in a burst that is folded, and when it comes late itself.
{
  const samples: Partial<Record<(typeof PRESS_KEYS)[number], unknown>> = {
    prepare: ['fire'], useItem: 'bread', dropItem: 'bread', throwItem: { item: 'bread', yaw: 0, lift: 0, power: 1 }, pickUp: 4, wear: { item: 'x', slot: 'head' }, choice: 1,
    stow: { entity: 1, item: 'bread', put: true }, barter: { give: [], take: [] }, craft: 'crate',
  };
  const bad: string[] = [];
  for (const k of PRESS_KEYS) {
    const at = (seq: number): InputSnapshot => ({ ...emptyInput(seq, 0), [k]: samples[k] ?? true }) as InputSnapshot;
    const plays = (arrive: InputSnapshot[][]): number => {
      const q = new InputQueues();
      let now = emptyInput(1, 0);
      let n = 0;
      for (const batch of [...arrive, ...Array.from({ length: 12 }, () => [])]) {
        for (const i of batch) q.add('a', i, now);
        now = q.play('a', now);
        if (hasPress(now)) n++;
      }
      return n;
    };
    const quiet = (seq: number): InputSnapshot => emptyInput(seq, 0);
    const got = [plays([[at(2)], [], [], []]), plays([[at(2), ...[3, 4, 5, 6, 7, 8].map(quiet)]]), plays([[quiet(2)], [], [], [at(3)]])];
    if (got.join() !== '1,1,1') bad.push(`${k} ${got.join('/')}`);
  }
  check('every press is played once: before late ticks, in a burst, and late itself', bad.length === 0, bad.join(', '));
}

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const bag = bagOf(me);
  const known = me.actor ? (me.actor.sheet.known ??= []) : [];
  known.push('woodStair', 'timberWall', 'campfire');
  bag.splice(0, bag.length, { id: 'plank', count: 100 }, { id: 'log', count: 20 }, { id: 'roughStone', count: 40 }, { id: 'gear:axe:iron:common', count: 1 });
  const ahead = (): number => [1, 2, 3].filter((d) => ctx.matter.solid(Math.floor(me.pos.x) + d, Math.floor(me.pos.y), Math.floor(me.z))).length;
  const pieces = (id: string): number => bag.find((x) => x.id === pieceOf(id))?.count ?? 0;

  // Made: the piece goes in the pack and nothing is laid yet.
  for (let n = 0; n < 3; n++) {
    run(sim, 1, () => ({ craft: 'timberWall', yaw: 0 }));
    run(sim, 60, () => ({ yaw: 0 }));
  }
  check(`making a wall puts its piece in the pack and lays nothing${where}`, pieces('timberWall') === 3 && ahead() === 0, `${pieces('timberWall')} pieces, ${ahead()} laid`);

  // Held: a click places it rather than starting a swing, and the next of the same kind comes to hand.
  run(sim, 1, () => ({ useItem: pieceOf('timberWall'), yaw: 0 }));
  const first = run(sim, 1, () => ({ yaw: 0, attack: true, click: true }));
  const charged = !!me.actor?.charge;
  run(sim, 1, () => ({ yaw: 0 }));
  check(`a click with a piece in hand places it and swings nothing${where}`, first.some((e) => e.type === 'placed') && !charged && ahead() === 1, `charge ${charged}, laid ${ahead()}`);
  check(`the next piece of the same kind comes to hand${where}`, me.actor?.weapon === pieceOf('timberWall') && pieces('timberWall') === 1, `${me.actor?.weapon} ${pieces('timberWall')}`);
  run(sim, 1, () => ({ yaw: 0, click: true }));
  const last = run(sim, 1, () => ({ yaw: 0, click: true }));
  check(`the last piece leaves the hands empty, and says so${where}`, me.actor?.weapon === null && !me.actor.aim && last.some((e) => e.type === 'notice' && e.text.includes('last')), `${me.actor?.weapon}`);

  // Held down after the click, the button goes on laying: one press, a run of pieces.
  bag.push({ id: pieceOf('timberWall'), count: 3 });
  const side = Math.PI / 2;
  run(sim, 1, () => ({ useItem: pieceOf('timberWall'), yaw: side }));
  const held = run(sim, 1, () => ({ yaw: side, attack: true, click: true })).concat(run(sim, 40, () => ({ yaw: side, attack: true })));
  const runOf = held.filter((e) => e.type === 'placed').length;
  check(`holding the button keeps laying the piece in hand${where}`, runOf >= 2, `${runOf} laid`);

  // T turns a stair a quarter: it is laid turned, the ghost turned with it first.
  run(sim, 1, () => ({ craft: 'woodStair', yaw: Math.PI }));
  run(sim, 80, () => ({ yaw: Math.PI }));
  run(sim, 1, () => ({ useItem: pieceOf('woodStair'), yaw: Math.PI }));
  const before = me.actor?.aim?.turn;
  run(sim, 1, () => ({ yaw: Math.PI, turnPiece: true }));
  const after = me.actor?.aim?.turn;
  const spot = { ...me.actor?.aim };
  run(sim, 1, () => ({ yaw: Math.PI, click: true }));
  const rot = spot.x !== undefined && spot.y !== undefined && spot.z !== undefined ? (s.volume.shapeAt(spot.x, spot.y, spot.z) >> 6) & 3 : -1;
  check(`T turns the held piece a quarter, and it is laid as turned${where}`, before !== undefined && after === ((before + 1) & 3) && rot === after, `${before} -> ${after}, laid ${rot}`);
  if (me.player) me.player.pieceTurn = 0;

  // A thing stands in the cell you look down at, on the ground or the floor, facing you.
  run(sim, 1, () => ({ craft: 'campfire', yaw: -Math.PI / 2 }));
  run(sim, 140, () => ({ yaw: -Math.PI / 2 }));
  run(sim, 1, () => ({ useItem: pieceOf('campfire'), yaw: -Math.PI / 2, pitch: -0.7 }));
  run(sim, 1, () => ({ yaw: -Math.PI / 2, pitch: -0.7 }));
  const aimed = { ...me.actor?.aim };
  const set = run(sim, 1, () => ({ yaw: -Math.PI / 2, pitch: -0.7, click: true })).find((e) => e.type === 'placed');
  const fire = [...s.entities.values()].find((o) => o.def === 'campfire' && !o.dead);
  const stands = !!fire && Math.floor(fire.pos.x) === aimed.x && Math.floor(fire.pos.y) === aimed.y && fire.pos.y < me.pos.y && Math.abs(fire.z - me.z) < 0.6;
  check(`a campfire stands where you look, on what you stand on${where}`, !!set && stands, `${JSON.stringify(aimed)} fire ${fire ? [fire.pos.x, fire.pos.y, fire.z] : 'none'} me ${[me.pos.x, me.pos.y, me.z]}`);
}

if (failures()) throw new Error(`${failures()} piece check(s) failed`);
