// Building by hand, each piece made then held and placed with a click: a wall cell laid where you look (from the cart you pull too), stairs climbing away from you, nothing laid in thin air, a two-cell door, paving only on open ground, a kit house where its ghost outline showed and only where nothing stands, homes claimed by a bed (ground and 3D floor)
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import type { SimContext } from '../src/types';
import { bagOf, removeItem } from '../src/types';
import { roadCart } from '../src/sim/world/errandScene';
import { tileCode } from '../src/content/tiles';
import { CONTENT, kitSite, pieceOf } from '../src/content';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  let yaw = 0;
  const bag = bagOf(me);
  const known = me.actor ? (me.actor.sheet.known ??= []) : [];
  known.push('woodStair', 'timberWall', 'door', 'paving', 'bed', 'hovelKit', 'workbench');
  if (me.actor) me.actor.sheet.skills.labour.level = 5;
  // Made into a piece, taken in hand, aimed for a tick and placed with a click (sim/rpg/pieces).
  const place = (id: string, pitch = 0): ReturnType<typeof run> => {
    const out = me.actor?.weapon === pieceOf(id) ? [] : run(sim, 1, () => ({ useItem: pieceOf(id), pitch, yaw }));
    return out.concat(run(sim, 1, () => ({ pitch, yaw })), run(sim, 1, () => ({ click: true, pitch, yaw })));
  };
  const craft = (id: string, ticks: number, pitch = 0): ReturnType<typeof run> => {
    const out = run(sim, 1, () => ({ craft: id, pitch, yaw })).concat(run(sim, ticks, () => ({ pitch, yaw })));
    return out.concat(place(id, pitch));
  };
  const solid = (x: number, y: number, z: number): boolean => (sim as unknown as { ctx: { matter: { solid: (x: number, y: number, z: number) => boolean } } }).ctx.matter.solid(x, y, z);
  const kindAt = (x: number, y: number, z: number): number => (sim as unknown as { ctx: { matter: { kind: (x: number, y: number, z: number) => number } } }).ctx.matter.kind(x, y, z);
  const solidAhead = (dz: number): boolean => [1, 2, 3].some((d) => solid(Math.floor(me.pos.x) + d, Math.floor(me.pos.y), Math.floor(me.z) + dz));

  bag.splice(0, bag.length, { id: 'plank', count: 200 }, { id: 'roughStone', count: 40 }, { id: 'log', count: 20 }, { id: 'fibre', count: 60 }, { id: 'cloth', count: 4 }, { id: 'gear:axe:iron:common', count: 1 });
  // A stair laid by hand climbs away from you, whichever way you face.
  let climbing = 0;
  for (const turn of [0, 1, 2, 3]) {
    yaw = (turn * Math.PI) / 2;
    craft('woodStair', 80);
    const [dx, dy] = [Math.round(Math.cos(yaw)), Math.round(Math.sin(yaw))];
    const fz = Math.floor(me.z);
    for (let d = 1; d <= 3; d++) {
      const [x, y] = [Math.floor(me.pos.x) + dx * d, Math.floor(me.pos.y) + dy * d];
      if (!solid(x, y, fz)) continue;
      const near = s.volume.floorBelow(x + 0.5 - dx * 0.3, y + 0.5 - dy * 0.3, fz + 2);
      const far = s.volume.floorBelow(x + 0.5 + dx * 0.3, y + 0.5 + dy * 0.3, fz + 2);
      if (far - near > 0.3) climbing++;
      s.volume.set(x, y, fz, 0, 0);
    }
  }
  check(`a stair laid by hand climbs away from you every way you face${where}`, climbing === 4, `${climbing} of 4`);
  // Every hand-laid piece goes down as its own stuff; a ridge runs across your view, its slopes falling to front and back.
  known.push('logWall', 'daubWall', 'lowWall', 'stoneStair', 'fence', 'thatchRidge', 'shingleRoof', 'shingleRidge');
  bag.push({ id: 'clay', count: 4 });
  yaw = 0;
  const laidWrong: string[] = [];
  for (const id of ['logWall', 'daubWall', 'lowWall', 'stoneStair', 'fence', 'thatchRidge', 'shingleRoof', 'shingleRidge']) {
    const at = craft(id, 100).find((e) => e.type === 'placed');
    const c = at ? [Math.floor(at.x), Math.floor(at.y), Math.floor(at.z)] as const : undefined;
    if (!c || kindAt(c[0], c[1], c[2]) !== tileCode(CONTENT.recipes[id]?.makes.tile ?? '')) laidWrong.push(id);
    else if (id === 'thatchRidge') {
      const top = (dx: number, dy: number): number => s.volume.floorBelow(c[0] + 0.5 + dx, c[1] + 0.5 + dy, c[2] + 2);
      if (!(top(0, 0) - top(-0.35, 0) > 0.2 && top(0, 0) - top(0.35, 0) > 0.2)) laidWrong.push('ridge across');
    }
    if (c) s.volume.set(c[0], c[1], c[2], 0, 0);
  }
  check(`log, daub, low wall, stone stair, fence, ridges and shingles are laid by hand${where}`, laidWrong.length === 0, laidWrong.join(','));
  yaw = 0;
  bag.splice(0, bag.length, { id: 'plank', count: 200 }, { id: 'roughStone', count: 40 }, { id: 'log', count: 20 }, { id: 'fibre', count: 60 }, { id: 'cloth', count: 4 }, { id: 'gear:axe:iron:common', count: 1 });
  craft('timberWall', 60);
  check(`a timber wall cell is laid in front of you${where}`, solidAhead(0) && (bag.find((x) => x.id === 'plank')?.count ?? 0) === 198);
  craft('timberWall', 60);
  check(`the next one goes on top of it${where}`, solidAhead(1));

  // Held, the piece's ghost follows your view: turn away and the click lays it where you look now, and its landing is heard and seen there.
  const side = (): boolean => [1, 2, 3].some((d) => solid(Math.floor(me.pos.x), Math.floor(me.pos.y) + d, Math.floor(me.z)));
  run(sim, 1, () => ({ craft: 'timberWall', yaw: 0 }));
  run(sim, 60, () => ({ yaw: 0 }));
  run(sim, 1, () => ({ useItem: pieceOf('timberWall'), yaw: 0 }));
  const first = { ...me.actor?.aim };
  run(sim, 2, () => ({ yaw: Math.PI / 2 }));
  const aimed = { ...me.actor?.aim };
  const laid = run(sim, 1, () => ({ click: true, yaw: Math.PI / 2 })).find((e) => e.type === 'placed');
  check(`a held piece's ghost follows your view and the click lays it where you look now${where}`, first.x !== undefined && first.x > Math.floor(me.pos.x) && aimed.y !== undefined && aimed.y > Math.floor(me.pos.y) && side(), `${JSON.stringify(first)} -> ${JSON.stringify(aimed)} side ${side()}`);
  check(`its landing is heard and seen at the cell${where}`, laid?.type === 'placed' && Math.floor(laid.x) === aimed.x && Math.floor(laid.y) === aimed.y, JSON.stringify(laid));
  // What you lack is taken from the cart you pull: the making window and the work both count its goods.
  const kept = bag.splice(0, bag.length, ...bag.filter((x) => x.id !== 'plank'));
  const tug = (sim as unknown as { ctx: SimContext }).ctx.spawn('handcart', me.pos.x, me.pos.y - 1.5, { z: me.z, prevZ: me.z });
  tug.stored = [{ id: 'plank', count: 10 }];
  if (me.actor) me.actor.towing = tug.id;
  tug.towedBy = me.id;
  const told = run(sim, 1, () => ({ craft: 'timberWall', yaw: Math.PI / 2 })).concat(run(sim, 60, () => ({ yaw: Math.PI / 2 })));
  // The pieces made from it go in the pack; none is laid here.
  removeItem(bag, pieceOf('timberWall'), 1);
  check(`a cell is built from planks in the handcart you pull${where}`, (tug.stored.find((x) => x.id === 'plank')?.count ?? 0) === 8 && told.some((e) => e.type === 'notice' && e.text.includes('handcart')), JSON.stringify(tug.stored));
  if (me.actor) me.actor.towing = null;
  delete tug.towedBy;
  tug.dead = true;
  bag.splice(0, bag.length, ...kept);
  yaw = Math.PI;
  craft('door', 120);
  const x = Math.floor(me.pos.x) - 2;
  const kind = (cx: number, cy: number, cz: number): number => (sim as unknown as { ctx: { matter: { kind: (x: number, y: number, z: number) => number } } }).ctx.matter.kind(cx, cy, cz);
  const doorCells = [x - 2, x - 1, x, x + 1].reduce((n, cx) => n + [0, 1].filter((k) => kind(cx, Math.floor(me.pos.y), Math.floor(me.z) + k) === tileCode('door')).length, 0);
  check(`a door stands two cells tall${where}`, doorCells === 2, `${doorCells}`);

  if (!raised) {
    // Paving goes on the ground tile you look down at (behind you, away from the walls just laid).
    yaw = -Math.PI / 2;
    const down = -0.6;
    const laidAt = craft('paving', 80, down).find((e) => e.type === 'placed');
    const pave = laidAt?.type === 'placed' ? { x: Math.floor(laidAt.x), y: Math.floor(laidAt.y) } : undefined;
    const k = pave ? sim.tiles.kind(pave.x, pave.y) : -1;
    check('paving lays flagstones on the ground you look at', !!pave && pave.y < Math.floor(me.pos.y) && k === tileCode('flagstone'), `${k} ${tileCode('flagstone')} ${JSON.stringify(pave)}`);
    const flags = (): number => bag.find((b) => b.id === pieceOf('paving'))?.count ?? 0;
    const piece = (): boolean => me.actor?.weapon === pieceOf('paving');
    run(sim, 1, () => ({ craft: 'paving', pitch: down, yaw }));
    run(sim, 80, () => ({ pitch: down, yaw }));
    const told = place('paving', down);
    check('paving where it is already paved is not laid, and the piece stays in hand', piece() && told.some((e) => e.type === 'notice' && e.text.includes('paved there already')), `${piece()} ${flags()}`);
    const tx = pave?.x ?? 0;
    const ty = pave?.y ?? 0;
    sim.tiles.setKind(tx, ty, tileCode('oak'));
    // Looking at a tree, the gaze stops at it: the paving goes on the ground before it, never over it.
    const before = place('paving', down).find((e) => e.type === 'placed');
    check('paving does not bury a tree', sim.tiles.kind(tx, ty) === tileCode('oak') && (!before || Math.floor(before.type === 'placed' ? before.y : 0) !== ty), `${sim.tiles.kind(tx, ty)} ${JSON.stringify(before)}`);
    sim.tiles.setKind(tx, ty, tileCode('grass'));
    run(sim, 1, () => ({ wear: { do: 'remove', region: 'hand' }, yaw }));
    const later = s.later.size;
    sim.tiles.setKind(Math.floor(me.pos.x) + 5, Math.floor(me.pos.y) + 5, tileCode('stump'));
    check('a felled tree\'s stump is due to grow back', s.later.size === later + 1);
  }

  if (raised) {
    const told = craft('paving', 80, -0.6);
    check('paving is not laid on the ground from up on a floor', me.actor?.weapon === pieceOf('paving') && told.some((e) => e.type === 'notice' && e.text.includes('open ground')));
    run(sim, 1, () => ({ wear: { do: 'remove', region: 'hand' }, yaw }));
  }

  yaw = -Math.PI / 2;
  const box = (): number => {
    let n = 0;
    for (let j = -18; j <= -1; j++) for (let i = -9; i <= 9; i++) for (let k = 0; k < 4; k++) if (solid(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, Math.floor(me.z) + k)) n++;
    return n;
  };
  // Unseen while raising kits: a wolf wandering by and biting breaks off the work, which is not what these check.
  const player = me.player!;
  const cheatsWere = player.cheats;
  player.cheats = { ...cheatsWere, unseen: true };
  const kitBefore = box();
  const cells = (): Set<string> => {
    const out = new Set<string>();
    // From below your feet too: on a slope the hovel stands partly lower than you.
    for (let j = -24; j <= 4; j++) for (let i = -14; i <= 14; i++) for (let k = -4; k < 6; k++) {
      const [x, y, z] = [Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, Math.floor(me.z) + k];
      if (solid(x, y, z)) out.add(`${x},${y},${z}`);
    }
    return out;
  };
  const was = cells();
  craft('hovelKit', 500);
  const footing = box() - kitBefore;
  check(`a kit's frame starts from its lowest course and rises while you stay by it${where}`, footing < 40 && !!me.actor?.raising && !(s.homes ?? []).length, `${footing} laid, raising ${!!me.actor?.raising}`);
  const toLay = me.actor?.raising?.cells.length ?? 0;
  run(sim, 40, () => ({ pitch: 0, yaw }));
  const course = (toLay - (me.actor?.raising?.cells.length ?? 0)) / 5;
  check(`the frame goes up stroke by stroke${where}`, course > 0 && course <= CONTENT.rules.crafting.raise.cells * 3, `${course} cells in 2 s`);
  run(sim, 900, () => ({ pitch: 0, yaw }));
  check(`a kit raises a whole hovel${where}`, box() > kitBefore + 40 && !me.actor?.raising && !me.actor?.working, `${box() - kitBefore}`);
  const ghost = kitSite(CONTENT.structures.hovel!, me, CONTENT.rules.crafting.kitDistance);
  let inside = 0;
  let outside = 0;
  for (const c of cells()) {
    if (was.has(c)) continue;
    const [x = 0, y = 0] = c.split(',').map(Number);
    if (x >= ghost.x0 && x <= ghost.x1 && y >= ghost.y0 && y <= ghost.y1) inside++;
    else if (x < ghost.x0 - 1 || x > ghost.x1 + 1 || y < ghost.y0 - 1 || y > ghost.y1 + 1) outside++;
  }
  check(`the ghost outline shown while raising is where the kit stands${where}`, inside > 40 && outside === 0, `${inside} in, ${outside} out`);
  check(`its bed makes it your home${where}`, (s.homes ?? []).length === 1 && !(s.homes?.[0]?.guarded ?? true), JSON.stringify(s.homes));
  // A kit never cuts into what stands there already: a building, a boulder at its edge or someone in the way.
  const refill = (): void => {
    bag.splice(0, bag.length, { id: 'plank', count: 200 }, { id: 'roughStone', count: 40 }, { id: 'log', count: 20 }, { id: 'fibre', count: 60 }, { id: 'cloth', count: 4 }, { id: 'gear:axe:iron:common', count: 1 });
  };
  // A kit that cannot stand stays in your hands.
  const kitHeld = (): boolean => me.actor?.weapon === pieceOf('hovelKit');
  refill();
  craft('hovelKit', 500);
  check(`a second kit is not raised into the first${where}`, kitHeld() && (s.homes ?? []).length === 1, `${me.actor?.weapon}, ${(s.homes ?? []).length} homes`);
  me.pos.x += 40;
  me.prev.x = me.pos.x;
  // Settled on the ground there first: a kit is judged from where you stand.
  run(sim, 40, () => ({ yaw }));
  const site = kitSite(CONTENT.structures.hovel!, me, CONTENT.rules.crafting.kitDistance);
  const ctx0 = (sim as unknown as { ctx: SimContext }).ctx;
  const stander = ctx0.spawn('villager', (site.x0 + site.x1 + 1) / 2, (site.y0 + site.y1 + 1) / 2, { z: me.z, prevZ: me.z });
  place('hovelKit');
  check(`a kit is not raised over someone standing there${where}`, kitHeld() && !!me.actor?.aim && !me.actor.aim.ok, `${me.actor?.weapon} ${JSON.stringify(me.actor?.aim)}`);
  s.entities.delete(stander.id);
  if (!raised) {
    const was = sim.tiles.kind(site.x1 + 1, site.y0);
    sim.tiles.setKind(site.x1 + 1, site.y0, tileCode('rock'));
    place('hovelKit');
    check('a boulder at its edge keeps a kit from rising', kitHeld() && sim.tiles.kind(site.x1 + 1, site.y0) === tileCode('rock'), `${me.actor?.weapon}`);
    sim.tiles.setKind(site.x1 + 1, site.y0, was);
  }
  run(sim, 1, () => ({ wear: { do: 'remove', region: 'hand' }, yaw }));
  player.cheats = cheatsWere;
  me.pos.x -= 40;
  me.prev.x = me.pos.x;
  yaw = Math.PI / 2;
  me.pos.x += 20;
  me.prev.x = me.pos.x;
  // (No beast from the wild that picked up your trail breaking off the work.)
  for (const o of [...s.entities.values()]) if (o.faction === CONTENT.rules.factions.default && o.actor) s.entities.delete(o.id);
  craft('workbench', 300);
  // The bed beside the bench, not into it.
  yaw = 0;
  craft('bed', 300);
  check(`a bed set down far off claims a second home${where}`, (s.homes ?? []).length === 2, `${(s.homes ?? []).length}`);

  // Theft from a guarded home that is not yours is seen and told; a trader on the road pulls a loaded cart.
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const home = s.homes?.[0];
  const folk = ctx.spawn('villager', me.pos.x + 1, me.pos.y + 1, { z: me.z, prevZ: me.z, npc: { name: 'Ada', role: 'farmer', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  if (home) Object.assign(home, { x: me.pos.x, y: me.pos.y, guarded: true, owners: ['ghost'] });
  s.absent['ghost'] = folk;
  const box2 = ctx.spawn('storeCrate', me.pos.x - 1, me.pos.y, { z: me.z, prevZ: me.z });
  box2.stored = [{ id: 'ironBar', count: 2 }];
  run(sim, 1, () => ({ yaw, stow: { entity: box2.id, item: 'ironBar', put: false } }));
  run(sim, 3, () => ({ yaw }));
  check(`taking from a guarded home not yours is seen as theft${where}`, (folk.ai?.news ?? []).some((n) => n.did === 'stole'), JSON.stringify(folk.ai?.news ?? []));
  const trader = ctx.spawn('villager', me.pos.x + 4, me.pos.y + 4, { z: me.z, prevZ: me.z, npc: { name: 'Bo', role: 'trader', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  trader.errand = { kind: 'journey', stage: 'out', way: [{ x: trader.pos.x, y: trader.pos.y }, { x: trader.pos.x + 200, y: trader.pos.y }], start: s.tick, end: s.tick + 9999, next: 1 };
  roadCart(ctx, trader);
  const cart = s.entities.get(trader.actor?.towing ?? -1);
  check(`a trader on the road pulls a loaded handcart${where}`, cart?.def === 'handcart' && cart.towedBy === trader.id, `${cart?.def}`);
}

if (failures()) throw new Error(`${failures()} build check(s) failed`);
