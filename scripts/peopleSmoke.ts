// People: one body and one sheet for everyone, magic from the runes they know, their own likes and their own feelings (ground and 3D cells)
import { CONTENT, itemDef } from '../src/content';
import type { Entity, ThingDef } from '../src/types';
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { tileCode } from '../src/content/tiles';
import { hit, sheetOf, spawner } from './smokeKit';
import { previewTraveller } from '../src/sim';
import { artFeatures } from '../src/render/entities/artGrow';
import { lookDress } from '../src/render/entities/artSprites';
import { variantSeed } from '../src/render/entities/assembler';

const body = (t: ThingDef | undefined): string => JSON.stringify([t?.body, t?.health, t?.actor?.speed, t?.wears]);
const kinds = Object.values(CONTENT.things).filter((t) => t.mind && !t.cherished);
check('every kind of person has the traveller\'s body', kinds.length >= 4 && kinds.every((t) => body(t) === body(CONTENT.things.player)), `${kinds.length} kinds`);

{
  const { sim, me } = world();
  const { spawn } = spawner(sim);
  const a = spawn('villager', me.pos.x + 20, me.pos.y + 20);
  const b = spawn('villager', me.pos.x + 24, me.pos.y + 20);
  check('two people of one kind like things a little differently', !!a.ai?.likes && JSON.stringify(a.ai.likes) !== JSON.stringify(b.ai?.likes));
  check('a creature and a traveller have the same sheet', JSON.stringify(Object.keys(sheetOf(a)).filter((k) => k !== 'needs').sort()) === JSON.stringify(Object.keys(sheetOf(me)).filter((k) => k !== 'channel').sort()) && !!sheetOf(a).needs);
}

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const { spawn } = spawner(sim);
  const z0 = Math.floor(me.z) + 2;
  // Open grass round them, so nothing stands between (only the 3D floor differs).
  flatten(sim, Math.floor(me.pos.x), Math.floor(me.pos.y), 16, tileCode('grass'));
  if (raised) {
    for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };
  me.hp = me.maxHp = 99999;
  const others = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.ai && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 40);
  for (const e of others()) sim.state.entities.delete(e.id);

  // A villager taught a rune casts it the way a traveller does, at someone they personally hate.
  const v = spawn('villager', me.pos.x + 8, me.pos.y, { ...at, worn: {} });
  v.angle = Math.PI; // facing the traveller: they see what is ahead of them
  const s = sheetOf(v);
  s.runes = ['fire'];
  s.spells = [{ runes: ['fire'], range: [0, 30], chance: 1 }];
  // (Standing their ground: where idle wandering takes them depends on every roll of the dice before.)
  if (v.ai?.likes) Object.assign(v.ai.likes, { cast: 9.5, wander: 0 });
  (v.ai ?? { feels: {} }).feels = { [me.id]: -1 };
  const mana0 = s.mana;
  let cast = false;
  let channelled = false;
  for (let i = 0; i < 300 && !cast; i++) {
    for (const ev of run(sim, 1)) if (ev.type === 'spellCast' && ev.entity === v.id) cast = true;
    channelled ||= !!s.channel;
  }
  check(`a villager who knows a rune channels and casts it at someone they hate${where}`, cast && channelled && s.mana < mana0, `cast ${cast} channel ${channelled} aether ${mana0.toFixed(0)}→${s.mana.toFixed(0)}`);
  sim.state.entities.delete(v.id);

  // Feelings are personal: being hurt sours them on whoever did it; killing a foe near them warms them.
  const hurt = spawn('villager', me.pos.x + 6, me.pos.y + 6, { ...at, worn: {} });
  run(sim, 2);
  hit(sim, hurt, 5);
  if (hurt.actor) hurt.actor.lastAttacker = me.id;
  run(sim, 3);
  const side = sim.state.factions[hurt.faction]?.[me.faction] ?? 0;
  check(`someone you hurt likes you less than their side does${where}`, (hurt.ai?.feels?.[me.id] ?? side) < side, `${hurt.ai?.feels?.[me.id]} vs ${side}`);
  const wolf = spawn('wolf', me.pos.x + 4, me.pos.y + 8, at);
  run(sim, 1);
  const before = hurt.ai?.feels?.[me.id] ?? side;
  sim.state.queues.effects.push({ target: { kind: 'entity', id: wolf.id }, effects: [{ type: 'damage', amount: 9999, kind: 'cut' }], source: me.id, from: null });
  run(sim, 2);
  check(`killing a foe near someone warms them to you${where}`, (hurt.ai?.feels?.[me.id] ?? side) > before, `${before} → ${hurt.ai?.feels?.[me.id]}`);

  // Every sheet grows by doing: a creature's blows on a foe fighting back feed its own blade skill.
  const r = spawn('raider', me.pos.x - 6, me.pos.y, { ...at, worn: {} });
  const prey = spawn('wolf', me.pos.x - 8, me.pos.y, at);
  prey.hp = prey.maxHp = 1e4;
  if (prey.ai) Object.assign(prey.ai, { mode: 'chase', target: r.id, think: 1e9 });
  const xp0 = sheetOf(r).skills.blade.xp;
  sim.state.queues.effects.push({ target: { kind: 'entity', id: prey.id }, effects: [{ type: 'damage', amount: 30, kind: 'cut' }], source: r.id, from: null });
  run(sim, 2);
  check(`a creature's blows grow its own skills${where}`, sheetOf(r).skills.blade.xp > xp0 || sheetOf(r).skills.blade.level > 1, `${xp0} → ${sheetOf(r).skills.blade.xp}`);
}

{
  // A traveller's making: picked skills start ahead, the chosen weapon, poorly made armour of the class, the look kept.
  const mk = CONTENT.making;
  const armour = Object.keys(mk.armours)[1] ?? '';
  const look = { shape: 3, tall: mk.tall[0] ?? 1, wide: 9, colors: { skin: mk.colors.skin?.[1] ?? '', hair: '#ff00ff' }, features: ['beard.full', 'beard.wings', 'hair.long', 'wings'] };
  const e = previewTraveller(CONTENT, { skills: ['blade', 'athletics', 'charisma'], weapon: mk.weapons[1] ?? '', armour, look });
  const plain = previewTraveller(CONTENT, { skills: [], weapon: 'nope', armour: 'nope', look });
  const ids = [...mk.weapons, ...mk.wornToo, ...Object.values(mk.armours).flatMap((a) => a.worn)];
  check('making: every offered item exists', ids.every((id) => itemDef(CONTENT, id)), ids.filter((id) => !itemDef(CONTENT, id)).join(' '));
  const sk = sheetOf(e).skills;
  check('making: two picked skills start ahead, a third is refused', sk.blade.level === 1 + mk.boost && sk.athletics.level === 1 + mk.boost && sk.charisma.level === 1, JSON.stringify(sk));
  check('making: picked skills grow health and stamina as levelling does', e.maxHp > plain.maxHp && e.hp === e.maxHp && sheetOf(e).maxStamina > sheetOf(plain).maxStamina, `${e.maxHp}/${plain.maxHp}`);
  check('making: chosen weapon in hand', e.actor?.weapon === mk.weapons[1], e.actor?.weapon ?? '');
  const worn = Object.values(e.worn ?? {});
  check('making: the armour class is worn, every piece crude, glider kept', (mk.armours[armour]?.worn ?? []).every((id) => worn.some((w) => w.split('~')[0] === id) && id.endsWith(':crude')) && worn.includes('burlapGlider'), worn.join(' '));
  // Where you come from leans the body and fills the bag differently: two friends from two homes set out unlike each other.
  const [o1, o2] = Object.keys(mk.origins).filter((k) => Object.keys(mk.origins[k]?.stats ?? {}).length > 0);
  const from = (origin: string | undefined): Entity => previewTraveller(CONTENT, { origin, skills: [], weapon: mk.weapons[0] ?? '', armour, look });
  const a1 = from(o1);
  const a2 = from(o2);
  const st = (x: Entity): string => JSON.stringify(sheetOf(x).stats);
  const kitOk = (x: Entity, o: string | undefined): boolean => (mk.origins[o ?? '']?.kit ?? []).every((k) => (x.actor?.inventory ?? []).some((i) => i.id === k.id));
  check('making: where you come from shifts might, grace and will and adds what you bring from home', st(a1) !== st(a2) && st(a1) !== st(plain) && kitOk(a1, o1) && kitOk(a2, o2), `${st(a1)} ${st(a2)}`);
  check('making: every origin\'s kit exists', Object.values(mk.origins).every((o) => o.kit.every((k) => itemDef(CONTENT, k.id))));
  check('making: unknown choices fall back to the plain kit', plain.actor?.weapon === CONTENT.rules.start.wield && !plain.actor?.inventory.some((s) => s.id === 'nope'), plain.actor?.weapon ?? '');
  const l = e.player?.look;
  check('making: the look is kept, but only to what is offered', l?.shape === 3 && l.wide === mk.wide[mk.wide.length - 1] && l.colors.skin === mk.colors.skin?.[1] && !l.colors.hair && l.features.join() === 'hair.long,beard.full', JSON.stringify(l));
  const def = CONTENT.art.player!;
  const bodies = [0, 1, 2, 3, 4, 5].map((v) => artFeatures(def, variantSeed('player', v), lookDress(l, undefined)));
  const bare = [0, 1, 2, 3, 4, 5].map((v) => artFeatures(def, variantSeed('player', v), lookDress({ ...l!, features: ['hair.bun'] }, undefined)));
  check('making: whatever the body, the hair and beard picked are the ones worn, and no beard is none', bodies.every((f) => f.includes('hair.long') && f.includes('beard.full')) && bare.every((f) => f.includes('hair.bun') && !f.some((x) => x.startsWith('beard') || x.startsWith('hat'))), JSON.stringify([bodies[0], bare[0]]));
}

if (failures()) throw new Error(`${failures()} people check(s) failed`);
console.log('peopleSmoke: all passed');
