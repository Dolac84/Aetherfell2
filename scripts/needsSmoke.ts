// Needs, on by default for travellers and folk: the mild stages slow stamina and healing, the worst hurt; eating takes time and a full belly refuses more.
import { tileCode } from '../src/content/tiles';
import type { Effect, Entity, Location } from '../src/types';
import { addItem, countItem, removeItem } from '../src/types';
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';

for (const raised of [false, true]) {
  const where = raised ? ' (3D floor)' : '';
  const { sim, me } = world();
  const s = sim.state;
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  flatten(sim, X, Y, 16, tileCode('grass'));
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const a = me.actor!;
  const give = (effects: Effect[]): void => {
    s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects, source: null, from: null });
  };
  /** Runs to just after the next look (rules.travel.every). */
  const look = (): void => void run(sim, 20 - (s.tick % 20) + 1);

  run(sim, 200);
  check(`on by default: a traveller has needs${where}`, !!a.sheet.needs && !s.cheats?.noNeeds, JSON.stringify(a.sheet.needs));
  a.sheet.needs = { hunger: 0, rest: 0, cold: 0 };
  run(sim, 800);
  const grew = a.sheet.needs.hunger ?? 0;
  check(`hunger grows as townsfolk's does${where}`, grew > 0.03 && grew < 0.045, grew.toFixed(4));

  a.sheet.needs.hunger = 0.95;
  look();
  check(`very hungry is starving, not also hungry${where}`, (me.status.starving ?? 0) > 0 && !me.status.hungry, JSON.stringify(me.status));
  check(`starving slows stamina coming back${where}`, Math.abs((a.sheet.rested ?? 1) - 0.4) < 1e-6, String(a.sheet.rested));
  me.hp = me.maxHp;
  run(sim, 1000);
  check(`starving hurts, slowly${where}`, me.hp < me.maxHp - 3 && me.hp > me.maxHp - 8, `${me.hp}/${me.maxHp}`);

  me.hp = 40;
  give([{ type: 'heal', amount: 10 }]);
  run(sim, 1);
  check(`healing does less while starving${where}`, Math.abs(me.hp - 43) < 0.01, me.hp.toFixed(2));

  // Eating: it takes time, a blow breaks it off, and a full belly takes no more.
  addItem(a.inventory, 'bread', 3);
  const b0 = countItem(a.inventory, 'bread');
  run(sim, 1, () => ({ useItem: 'bread' }));
  run(sim, 10);
  check(`eating takes time${where}`, countItem(a.inventory, 'bread') === b0 && a.using?.item === 'bread');
  give([{ type: 'damage', amount: 2, kind: 'blunt' }]);
  run(sim, 2);
  check(`a blow breaks off eating${where}`, countItem(a.inventory, 'bread') === b0 && !a.using);
  run(sim, 1, () => ({ useItem: 'bread' }));
  run(sim, 60);
  check(`bread eaten in a few seconds eases hunger${where}`, countItem(a.inventory, 'bread') === b0 - 1 && (a.sheet.needs.hunger ?? 1) < 0.6, (a.sheet.needs.hunger ?? 0).toFixed(2));
  look();
  check(`eating eases the starving status${where}`, !me.status.starving, JSON.stringify(me.status));
  a.sheet.needs.hunger = 0.6;
  const loaves = countItem(a.inventory, 'bread');
  run(sim, 1, () => ({ useItem: 'bread' }));
  removeItem(a.inventory, 'bread', loaves);
  run(sim, 2);
  const broke = !a.using;
  addItem(a.inventory, 'bread', loaves);
  run(sim, 80);
  check(`food let go mid-bite ends the meal, and more of it is not eaten unasked${where}`, broke && !a.using && countItem(a.inventory, 'bread') === loaves);
  a.sheet.needs.hunger = 0.02;
  run(sim, 1, () => ({ useItem: 'bread' }));
  run(sim, 60);
  check(`a full belly refuses more${where}`, countItem(a.inventory, 'bread') === b0 - 1 && !a.using);

  a.sheet.needs.rest = 0.95;
  look();
  check(`very tired is exhausted and drags the feet${where}`, (me.status.exhausted ?? 0) > 0);
  give([{ type: 'sate', need: 'rest', amount: 1 }]);
  look();
  check(`a bed takes tiredness away${where}`, !me.status.exhausted && !me.status.tired && (a.sheet.needs.rest ?? 1) < 0.05);

  me.status.chilled = 2000;
  run(sim, 420);
  check(`cold creeps in while chilled${where}`, (me.status.shivering ?? 0) > 0, (a.sheet.needs.cold ?? 0).toFixed(3));
  delete me.status.chilled;
  me.status.warmed = 2000;
  run(sim, 320);
  check(`a hot drink warms you back${where}`, !me.status.shivering && (a.sheet.needs.cold ?? 1) === 0, (a.sheet.needs.cold ?? 0).toFixed(3));
  delete me.status.warmed;
  me.status.frozen = 4000;
  a.sheet.needs.cold = 0.85;
  me.hp = me.maxHp;
  run(sim, 300);
  check(`deep cold is freezing, and it hurts${where}`, (me.status.freezing ?? 0) > 0 && me.hp < me.maxHp, `${me.hp}/${me.maxHp}`);
  delete me.status.frozen;

  // Folk feel their needs the same way.
  const loc: Location = { id: s.locations.length, kind: 'village', name: 'Testby', pos: { x: X, y: Y }, radius: 20, discovered: true, populated: true };
  s.locations.push(loc);
  const v: Entity = spawner(sim).spawn('villager', X + 4, Y, { z: me.z, prevZ: me.z, site: loc.id, npc: { name: 'Tess', role: 'farmer', home: { x: X + 4, y: Y }, haunts: { home: { x: X + 4, y: Y } }, locationId: loc.id, questId: null, stock: [], seat: 0 } });
  v.actor!.sheet.needs!.hunger = 0.95;
  look();
  check(`a starving villager is starving too${where}`, (v.status.starving ?? 0) > 0 && v.actor!.sheet.rested !== undefined, JSON.stringify(v.status));

  sim.enqueue({ type: 'cheat', playerId: 'local', cheat: 'travelNeeds', value: null });
  look();
  check(`paused, needs and their statuses are gone${where}`, !!s.cheats?.noNeeds && !a.sheet.needs && a.sheet.rested === undefined && !me.status.starving && !v.status.starving && !!v.actor!.sheet.needs);
}

if (failures()) throw new Error(`${failures()} needs check(s) failed`);
console.log('all needs checks passed');
