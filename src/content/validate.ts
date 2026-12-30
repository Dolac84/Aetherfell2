import { countryProblems } from './validateCountries';
import { splitGrade, type Content, type DeckLook, type Effect, PARTICLE_KINDS, Tile } from '../types';
import { SWING_DIRS } from '../types/input';
import { colourProblem, paletteProblems } from './palettes';
import { artProblems } from './artCheck';
import { gearProblems } from './gearCheck';
import { recipeProblems } from './recipeCheck';
import { varietyProblems } from './varietyCheck';
import { itemDef } from './itemDefs';
import { spellFor, spellKey } from './spellcraft';
import { tileTableProblems } from './tiles';
import { validateShapes } from './shapes';
import { SHAPE_LEDGER } from './shapeTable';

/**
 * Checks that every reference points at something that exists. Returns a list of problems
 * (empty when all is well) so a typo in content becomes a clear message instead of a silent bug.
 */
export function validateContent(c: Content): string[] {
  const out: string[] = [];
  const need = (ok: boolean, where: string, what: string): void => {
    if (!ok) out.push(`${where}: unknown ${what}`);
  };
  const effects = (list: readonly Effect[], where: string): void => {
    for (const e of list) {
      if (e.type === 'status') need(e.id in c.statuses, where, `status '${e.id}'`);
      if (e.type === 'spawn') need(e.thing in c.things, where, `thing '${e.thing}'`);
    }
  };
  for (const l of c.sky.layers) {
    const w = `cloud layer '${l.name}'`;
    if (!(l.height > 0 && l.scale > 0 && l.softness > 0)) out.push(`${w}: height, size, softness must be positive`);
    if (l.opacity < 0 || l.opacity > 1 || l.shadow < 0 || l.shadow > 1) out.push(`${w}: opacity and shadow are shares between 0 and 1`);
    if (!(l.detail >= 1 && l.detail <= 6)) out.push(`${w}: detail runs from 1 to 6`);
    if (l.land && !(l.land.dry >= 0 && l.land.dry <= l.height && l.land.ground >= 0 && l.land.ground <= 1 && l.land.grow >= 0 && l.land.grow < 1 && l.land.hills >= 0)) out.push(`${w}: land dry 0..height, ground 0..1, grow 0..1, hills >= 0`);
  }
  const lk = c.sky.look;
  const ms = c.sky.mass;
  if (!(lk.map.length >= 1 && lk.map.every((m, i) => m > 0 && (i === 0 || m > (lk.map[i - 1] ?? 0))) && lk.size >= 64 && lk.rows >= 1 && lk.rows <= lk.size && lk.ext > 0 && lk.self >= 0 && lk.fine > 0 && lk.fray >= 0 && lk.fray < 1)) out.push('sky look: map sizes rising and positive, size >= 64, rows 1..size, positive ext and fine, fray 0..1');
  if (!(ms.scale > 0 && ms.change >= 0 && ms.contrast > 0 && ms.storm > 0 && ms.storm < 1)) out.push('sky mass: positive scale and contrast, change >= 0, storm 0..1');
  const dm = c.sky.damp;
  const sh = c.sky.shade;
  const ry = c.sky.rays;
  if (!(dm.cell > 0 && dm.count >= 16 && dm.reach > 0 && sh.ext > 0 && sh.floor >= 0 && sh.floor < 1 && ry.strength >= 0 && ry.samples >= 4 && ry.decay > 0 && ry.decay <= 1 && ry.reach > 0)) out.push('sky damp, shade and rays: positive sizes, shade floor 0..1, at least 4 ray samples, decay 0..1');
  for (const l of c.sky.layers) if ((l.water ?? 0) < 0 || (l.water ?? 0) > 1) out.push(`sky layer '${l.name}': water is a share between 0 and 1`);
  const sm = c.sky.smoke;
  if (!(sm.cell > 0 && sm.count >= 16 && sm.tall >= 8 && sm.step > 0 && sm.rise >= 0 && sm.spread >= 0 && sm.spread <= 0.2 && sm.fade >= 0 && sm.ext > 0)) out.push('sky smoke: positive cell, step and ext, count >= 16, tall >= 8, spread 0..0.2');
  out.push(...validateShapes());
  out.push(...gearProblems(c));
  out.push(...recipeProblems(c), ...varietyProblems(c));
  for (const [id, s] of Object.entries(c.structures)) {
    const w = `structure '${id}'`;
    const mats = [...s.materials.wall, ...(s.materials.trim ?? []), ...s.materials.floor, ...s.materials.roof, ...(s.materials.foundation ?? [])];
    for (const m of mats) if (!(m in c.tileIds)) out.push(`${w}: unknown material tile '${m}'`);
    if (s.materials.wall.length === 0 || s.materials.floor.length === 0 || s.materials.roof.length === 0) out.push(`${w}: needs at least one wall, floor and roof material`);
    if (!(s.width[0] >= 3 && s.width[0] <= s.width[1] && s.width[1] <= 30 && s.depth[0] >= 3 && s.depth[0] <= s.depth[1] && s.depth[1] <= 30)) out.push(`${w}: footprint must run from 3 to 30 metres`);
    if ((s.form === 'mass') !== !!s.mass) out.push(`${w}: a mass needs its parts, and only a mass has them`);
    for (const p of s.mass?.parts ?? []) for (const t of ['tile' in p ? p.tile : undefined, p.do === 'boughs' ? p.leaf?.tile : undefined]) if (t !== undefined) need(t in c.tileIds, w, `tile '${t}'`);
    for (const p of s.mass?.spots ?? []) need(p.thing in c.things, w, `thing '${p.thing}'`);
    for (const f of s.furnish ?? []) need(f.thing in c.things, w, `furnishing thing '${f.thing}'`);
    if (s.storeys && !(s.storeys[0] >= 1 && s.storeys[0] <= s.storeys[1] && s.storeys[1] <= 16)) out.push(`${w}: storeys run from 1 to 16 (a spire or great tower may go that high)`);
  }
  if (!(c.rules.chunks.ahead >= 3 && c.rules.chunks.ahead < 7 && c.rules.chunks.rows >= 4)) out.push('rules.chunks: ahead 3..6 (covers the near flora, inside the 7 chunks unloading keeps), rows >= 4');
  if (c.rules.sites.keep > c.rules.awake) out.push('rules.sites: keep must be no further than awake, or the people of a place stand frozen between the two');
  if (c.rules.sites.keep <= c.rules.sites.fill) out.push('rules.sites: keep must be further than fill, or places empty before anyone arrives');
  {
    const d = c.rules.day;
    if (!(d.minutes > 0)) out.push('rules.day: minutes must be above 0');
    if (!(d.nightUntil < d.morningUntil && d.morningUntil < d.afternoonUntil && d.afternoonUntil <= d.nightFrom && d.nightFrom < 1)) {
      out.push('rules.day: hours must run nightUntil < morningUntil < afternoonUntil <= nightFrom < 1');
    }
    for (const q of c.rules.quickUse) if (q !== '' && !q.startsWith('@') && !itemDef(c, q)) out.push(`rules.quickUse: unknown item '${q}'`);
    for (const [id, b] of Object.entries(c.effects)) {
      if (!PARTICLE_KINDS.includes(b.kind)) out.push(`effect '${id}': unknown mote kind '${b.kind}'`);
      if (!(b.count >= 0 && b.life > 0 && b.size > 0)) out.push(`effect '${id}': count, life and size must be positive`);
    }
    for (const [k, v] of Object.entries(c.hud)) if (!/^#[0-9a-fA-F]{3,8}$/.test(v)) out.push(`hud.${k}: '${v}' is not a #colour`);
    for (const [k, f] of Object.entries(c.rules.factions)) if (!c.factions[f]) out.push(`rules.factions.${k}: unknown faction '${f}'`);
  }
  for (const [k, t] of Object.entries(c.tiles)) need(t.material in c.materials, `tile ${k} (${t.name})`, `material '${t.material}'`);
  for (const [id, t] of Object.entries(c.things)) {
    const w = `thing '${id}'`;
    need(t.material in c.materials, w, `material '${t.material}'`);
    if (t.faction) need(t.faction in c.factions, w, `faction '${t.faction}'`);
    if (t.brain) need(t.brain in c.brains, w, `brain '${t.brain}'`);
    if (t.brain && !t.actor) out.push(`${w}: has a brain but no actor`);
    if (t.actor?.weapon.effects) effects(t.actor.weapon.effects, `${w} weapon`);
    if (t.container) {
      need(t.container.loot in c.loot, w, `loot '${t.container.loot}'`);
      if (t.container.lock) need(t.container.lock in c.items, w, `key item '${t.container.lock}'`);
    }
    if (t.onDestroy?.loot) need(t.onDestroy.loot in c.loot, w, `loot '${t.onDestroy.loot}'`);
    if (t.carries) need(t.carries in c.loot, w, `loot '${t.carries}'`);
    if (t.onDestroy?.effects) effects(t.onDestroy.effects, w);
    if (t.onImpact) effects(t.onImpact.effects, w);
    if (t.contact) effects(t.contact.effects, w);
    if (t.turns) need(t.turns.to in c.things, w, `turns into '${t.turns.to}'`);
    if (t.mote) effects(t.mote.onLand, w);
  }
  for (const [id, it] of Object.entries(c.items)) {
    if (it.use) effects(it.use, `item '${id}'`);
    if (it.onBreak?.effects) effects(it.onBreak.effects, `item '${id}' onBreak`);
    if (it.onBreak?.into && !itemDef(c, it.onBreak.into)) out.push(`item '${id}': breaks into unknown item '${it.onBreak.into}'`);
    if (it.weapon?.effects) effects(it.weapon.effects, `item '${id}' weapon`);
  }
  for (const [id, b] of Object.entries(c.brains)) {
    const w = `brain '${id}'`;
    if (!b.behaviours.length) out.push(`${w}: has no behaviours`);
    for (const be of b.behaviours) {
      if ((be.do === 'fleeFire' || be.do === 'graze' || be.do === 'lurk' || be.do === 'wander' || be.do === 'routine') && (be.chance < 0 || be.chance > 1)) out.push(`${w}: ${be.do} chance must be 0..1`);
      if (be.do === 'retreat' && (be.below <= 0 || be.below > 1)) out.push(`${w}: retreat below must be above 0 and at most 1`);
      if (be.do === 'avoid' && (be.within <= 0 || be.within > 1)) out.push(`${w}: avoid within must be above 0 and at most 1`);
      if (be.do === 'graze' && be.ticks[0] > be.ticks[1]) out.push(`${w}: graze ticks must be [shortest, longest]`);
    }
  }
  for (const [id, it] of Object.entries(c.items)) if (it.teaches) need(it.teaches in c.runes, `item '${id}'`, `rune '${it.teaches}'`);
  for (const [id, r] of Object.entries(c.runes)) {
    need(!!r.form || (!!r.manner?.hand && !!r.manner.voice), `rune '${id}'`, 'its way of bending the hand and voice (`manner`)');
    const w = `rune '${id}'`;
    if ((r.essence ? 1 : 0) + (r.form ? 1 : 0) + (r.augment ? 1 : 0) !== 1) out.push(`${w}: must be exactly one of essence, form or augment`);
    for (const t of r.essence?.twists ?? []) need(!!c.runes[t.with]?.essence && !!c.runes[t.into]?.essence, w, `twist elements '${t.with}' and '${t.into}'`);
    if (id.includes('+')) out.push(`${w}: ids may not contain '+'`);
    if (r.essence) {
      effects(r.essence.hit, w);
      effects(r.essence.burst.effects, w);
      effects(r.essence.ward, w);
    }
  }
  for (const id of [...c.startingRunes, ...c.runeOrder]) need(id in c.runes, 'rune lists', `rune '${id}'`);
  for (const [id, s] of Object.entries(c.statuses)) {
    for (const o of [...s.cancels, ...s.blockedBy]) need(o in c.statuses, `status '${id}'`, `status '${o}'`);
    for (const ev of s.every) effects(ev.effects, `status '${id}'`);
  }
  for (const [id, f] of Object.entries(c.factions)) for (const o of Object.keys(f.feels)) need(o in c.factions, `faction '${id}'`, `faction '${o}'`);
  for (const [id, l] of Object.entries(c.loot)) for (const e of l.entries) if (!e.gear) need(splitGrade(e.item).base in c.items, `loot '${id}'`, `item '${e.item}'`);
  for (const h of c.habitats) {
    need(h.thing in c.things, 'habitat', `thing '${h.thing}'`);
    for (const k of h.tiles) need(k in c.tiles, `habitat '${h.thing}'`, `tile code ${k}`);
    if (h.realm !== undefined) need(h.realm in c.realms, 'habitat', `realm '${h.realm}'`);
    if (h.water) need(h.water.depth[0] < h.water.depth[1] && (h.water.depth[1] > 0), `habitat '${h.thing}'`, 'a depth range that rises');
    if (h.haunts) need(h.haunts.share > 0 && h.haunts.share <= 1 && h.haunts.size > 0, `habitat '${h.thing}'`, 'a haunt share of 0..1 and a size');
  }
  need('overworld' in c.realms, 'realms', "the 'overworld' realm");
  for (const [id, r] of Object.entries(c.realms)) {
    const w = `realm '${id}'`;
    if (r.arrival !== undefined) need(r.arrival.thing in c.things, w, `arrival thing '${r.arrival.thing}'`);
    if (r.wipe !== undefined) need(r.wipe in c.realms, w, `wipe realm '${r.wipe}'`);
    if (r.lattice !== undefined) need(r.lattice.tile in c.tileIds, w, `lattice tile '${r.lattice.tile}'`);
    for (const t of [r.lattice?.skylights?.hole, r.lattice?.skylights?.crack, r.lattice?.skylights?.rim]) if (t !== undefined) need(t in c.tileIds, w, `skylight tile '${t}'`);
    for (const sc of r.scatter ?? []) for (const u of sc.under ?? []) need(u in c.sites, w, `scatter site '${u}'`);
    for (const [bid, b] of Object.entries(r.lattice?.biomes ?? {})) {
      const bw = `${w} biome '${bid}'`;
      const tiles = [b.wall, b.floor, b.corridorFloor, b.vein?.tile, b.rubble?.tile, b.doors?.tile, b.doors?.lockedTile];
      for (const room of b.rooms) tiles.push(room.floor, room.pillars?.tile, room.lining?.tile, room.gallery, room.tiers?.deck);
      for (const t of tiles) if (t !== undefined) need(t in c.tileIds, bw, `tile '${t}'`);
      for (const sc of [...(b.scatter ?? []), ...b.rooms.flatMap((room) => room.scatter ?? [])]) need(sc.thing in c.things, bw, `thing '${sc.thing}'`);
    }
    for (const sc of r.scatter ?? []) need(sc.thing in c.things, w, `scatter thing '${sc.thing}'`);
  }
  for (const [id, t] of Object.entries(c.things)) if (t.portal !== undefined) need(t.portal.to in c.realms, `thing '${id}'`, `realm '${t.portal.to}'`);
  const tile = (k: number, where: string): void => need(k in c.tiles, where, `tile ${k}`);
  let share = 0;
  for (const [id, s] of Object.entries(c.sites)) {
    share += s.chance;
    const l = s.layout;
    const w = `site '${id}'`;
    if (!(s.chance >= 0 && s.chance <= 1)) out.push(`${w}: chance must be between 0 and 1`);
    if (l.shape === 'village') {
      [l.path, l.ground].forEach((k) => tile(k, w));
      for (const b of [...Object.keys(l.buildings), ...(l.styles ?? []).flatMap((st) => Object.keys(st.buildings ?? {}))]) need(b in c.structures, w, `building '${b}'`);
      if (l.centre !== undefined) need(l.centre in c.tileIds, w, `tile '${l.centre}'`);
    }
    else if (l.shape === 'rings') [l.wall, l.floor, l.scatter.tile].forEach((k) => tile(k, w));
    else if (l.shape === 'circle') [l.stone, l.floor].forEach((k) => tile(k, w));
    else if (l.shape === 'mass') {
      tile(l.floor, w);
      if (!c.structures[l.structure]?.mass) out.push(`${w}: structure '${l.structure}' is not a mass`);
      if (l.feet.length === 0) out.push(`${w}: ways need at least one foot to lead to`);
    }
    else if (l.shape === 'city') {
      [l.tiles.main, l.tiles.street, l.tiles.ground].forEach((k) => tile(k, w));
      for (const id of [l.walls.run, l.walls.stair, l.walls.tower, l.walls.gate, ...Object.keys(l.centre.heart), ...l.centre.landmarks.map((m) => m.structure)]) need(id in c.structures, w, `structure '${id}'`);
      for (const g of l.grounds?.kinds ?? []) {
        const gw = `${w} ground '${g.name}'`;
        if (g.structure !== undefined) need(g.structure in c.structures, gw, `structure '${g.structure}'`);
        for (const id of [g.tiles.ground, g.tiles.rim, g.tiles.path, g.tiles.middle, ...(g.strew ?? []).map((t) => t.tile)]) if (id !== undefined) need(id in c.tileIds, gw, `tile '${id}'`);
      }
      const kinds = l.quarters?.kinds ?? [];
      for (const d of [...l.districts, ...kinds.flatMap((k) => k.districts)]) {
        const dw = `${w} district '${d.name}'`;
        for (const id of [...Object.keys(d.lots), ...Object.keys(d.block?.buildings ?? {})]) need(id in c.structures, dw, `structure '${id}'`);
        for (const id of Object.values(d.materials ?? {}).flat()) need(id in c.tileIds, dw, `material '${id}'`);
        for (const id of [d.tiles?.street, d.tiles?.ground, d.river?.bank?.tile, d.river?.wall?.block]) if (id !== undefined) need(id in c.tileIds, dw, `tile '${id}'`);
        for (const b of d.river?.bridges ?? []) for (const id of [b.deck, b.rail, b.post]) need(id in c.tileIds, dw, `bridge tile '${id}'`);
        for (const id of [d.river?.wall?.edge, ...(d.river?.bridges ?? []).flatMap((b) => [b.edge, b.newel, b.pier])]) if (id !== undefined) need(SHAPE_LEDGER.includes(id), dw, `shape '${id}'`);
      }
      for (const st of [l.streets, ...(l.streetStyles ?? []), ...kinds.flatMap((k) => (k.streets ? [k.streets] : []))]) {
        if (st.width % 2 === 0 || st.main % 2 === 0) out.push(`${w}: street widths must be odd`);
        if ((st.jitter ?? 0) * 3 > st.every || (st.bend ?? 0) * 2 > st.every) out.push(`${w}: street jitter must be at most a third of 'every', bend at most half`);
      }
    } else [l.innerTile, l.floor].forEach((k) => tile(k, w));
    if (s.way) {
      need(s.way.grade in c.world.roads.grades, w, `way grade '${s.way.grade}'`);
      if (!(s.way.links >= 1)) out.push(`${w}: way.links must be at least 1`);
    }
    if (s.under && !(s.under.hall >= 2 && s.under.hall <= 7)) out.push(`${w}: under.hall must be between 2 and 7 (a hall must fit its 16 m square)`);
    for (const r of s.villagers ?? []) need(r in c.roles, w, `role '${r}'`);
    for (const p of s.population) {
      need(p.thing in c.things, `site '${id}'`, `thing '${p.thing}'`);
      if (p.item) need(!!itemDef(c, p.item.id), `site '${id}'`, `item '${p.item.id}'`);
    }
  }
  if (share <= 0) out.push('sites: no kind of place has a chance above 0');
  for (const d of Object.values(c.districts)) {
    const w = `district '${d.name}'`;
    for (const r of [...Object.keys(d.folk ?? {}), ...Object.keys(d.wares ?? {})]) need(r in c.roles, w, `role '${r}'`);
    for (const y of d.yard ?? []) need(y.thing in c.things, w, `thing '${y.thing}'`);
    for (const s of Object.values(d.wares ?? {}).flat()) need(!!itemDef(c, s.id), w, `item '${s.id}'`);
    for (const o of d.wears ?? []) for (const m of o.roll.materials ?? []) need(m in c.gear.materials, w, `material '${m}'`);
    if (d.keep && !(d.keep.passes.length > 1 && d.keep.passes.every((k) => c.talk.law.passes[k]))) out.push(`${w}: private ground needs two ways in at least, each with its words`);
  }
  for (const [id, r] of Object.entries(c.roles)) {
    const w = `role '${id}'`;
    for (const s of [...r.stock, ...(r.yields ?? [])]) need(!!itemDef(c, s.id), w, `item '${s.id}'`);
    for (const f of r.trade?.favours ?? []) need(!!itemDef(c, f) || f in c.rules.items.durability, w, `favoured '${f}'`);
  }
  const ru = c.rules;
  need(ru.currency in c.items, 'rules', `currency item '${ru.currency}'`);
  need(itemDef(c, ru.places.goods.food)?.category === 'food', 'rules.places.goods', `food item '${ru.places.goods.food}'`);
  for (const r of [ru.reactions.heat, ru.reactions.soak, ru.reactions.chill]) {
    need(r.status in c.statuses, 'rules.reactions', `status '${r.status}'`);
    if (r.longerWhile) need(r.longerWhile.status in c.statuses, 'rules.reactions', `status '${r.longerWhile.status}'`);
  }
  for (const s of [ru.combat.parry.status, ru.combat.block.status, ru.combat.heavyHit.status]) need(s in c.statuses, 'rules.combat', `status '${s}'`);
  // Swings: every direction is defined.
  for (const d of SWING_DIRS) {
    const sw = ru.combat.swings[d];
    if (!sw) {
      out.push(`rules.combat.swings: missing '${d}'`);
      continue;
    }
    if (sw.windup < 1 || sw.recover < 1) out.push(`rules.combat.swings.${d}: windup and recover must be at least 1 tick`);
  }
  if (ru.combat.charge.full <= ru.combat.charge.tap) out.push('rules.combat.charge: full must be later than tap');
  need(ru.combat.hitstun.status in c.statuses, 'rules.combat.hitstun', `status '${ru.combat.hitstun.status}'`);
  for (const [id, m] of Object.entries(c.materials)) if (m.hardness < 0 || m.hardness > 1) out.push(`material '${id}': hardness must be 0..1`);
  for (const [id, t] of Object.entries(c.things)) {
    const w = `thing '${id}'`;
    for (const d of t.actor?.weapon.swings ?? []) need((SWING_DIRS as readonly string[]).includes(d), w, `swing '${d}'`);
    for (const sp of t.mind?.spells ?? []) {
      if (!spellFor(c, spellKey(sp.runes))) out.push(`${w}: knows spell '${spellKey(sp.runes)}' which is not a valid spell`);
      for (const r of sp.runes) if (!t.mind?.runes?.includes(r)) out.push(`${w}: spell '${spellKey(sp.runes)}' needs rune '${r}' it does not know`);
    }
    for (const k of Object.keys(t.mind?.likes ?? {})) need(!!t.brain && !!c.brains[t.brain]?.behaviours.some((b) => b.do === k), w, `a '${k}' behaviour in its brain`);
  }
  for (const [id, it] of Object.entries(c.items)) if (it.light && !(it.light.radius > 0)) out.push(`item '${id}': a light needs a radius`);
  for (const [id, t] of Object.entries(c.things)) if (t.mount && !(t.mount.height >= 0 && t.mount.flush >= 0 && t.mount.flush <= 0.5)) out.push(`thing '${id}': mount height must be 0 or more and flush between 0 and 0.5`);
  for (const [id, it] of Object.entries(c.items)) for (const d of it.weapon?.swings ?? []) need((SWING_DIRS as readonly string[]).includes(d), `item '${id}' weapon`, `swing '${d}'`);
  need(ru.fire.mote in c.things, 'rules.fire', `thing '${ru.fire.mote}'`);
  for (const s of ru.start.inventory) need(!!itemDef(c, s.id), 'rules.start', `item '${s.id}'`);
  if (ru.start.wield) need(!!itemDef(c, ru.start.wield), 'rules.start', `item '${ru.start.wield}'`);
  for (const [id, e] of Object.entries(c.gear.enchants)) if (e.hit) effects(e.hit, `gear enchantment '${id}'`);
  for (const r of ru.start.prepared) need(r in c.runes, 'rules.start', `rune '${r}'`);
  // Tiles, surfaces, biomes and world generation.
  out.push(...tileTableProblems());
  for (const [name, code] of Object.entries(Tile)) need(code in c.tiles, `types Tile.${name}`, `tile code ${code}`);
  const tileId = (id: string, where: string): void => need(id in c.tileIds, where, `tile '${id}'`);
  for (const [k, t] of Object.entries(c.tiles)) {
    need(t.floor in c.surfaces, `tile ${k} (${t.name})`, `surface '${t.floor}'`);
    if (t.shape !== 'floor' && t.shape !== 'billboard') need(t.wall in c.surfaces, `tile ${k} (${t.name})`, `wall surface '${t.wall}'`);
  }
  for (const [k, s] of Object.entries(c.matterStates)) {
    if (s.cover && 'surface' in s.cover) need(s.cover.surface in c.surfaces, `matter state ${k}`, `surface '${s.cover.surface}'`);
  }
  // A noise blob wider than 4 texels repeats once per tile, and the repeats line up into stripes across the ground.
  for (const [k, s] of Object.entries(c.surfaces)) for (const l of s.layers) {
    if ((l.kind === 'noise' || l.kind === 'patches') && (l.cells < 4 || 16 % l.cells !== 0)) out.push(`surface ${k}: ${l.kind} cells must be 4, 8 or 16, not ${l.cells}`);
  }
  let fallback = false;
  for (const [id, b] of Object.entries(c.biomes)) {
    const w = `biome '${id}'`;
    tileId(b.ground, w);
    if (b.when.country !== undefined) need(b.when.country in c.countries, w, `country '${b.when.country}'`);
    if (b.trees) for (const t of [b.trees.tile, ...(b.trees.mix ?? []).map((m) => m.tile)]) tileId(t, w);
    for (const p of b.patches ?? []) tileId(p.tile, w);
    for (const s of b.scatter ?? []) tileId(s.tile, w);
    const wh = b.when;
    if (wh.above === undefined && wh.below === undefined && wh.wetter === undefined && wh.drier === undefined && wh.country === undefined) fallback = true;
  }
  if (!fallback) out.push('biomes: none has an empty `when`, so some land may match no biome (the last one is used)');
  out.push(...countryProblems(c));
  for (const [g, def] of Object.entries(c.world.roads.grades)) tileId(def.tile, `world.roads grade '${g}'`);
  // Water: every tile it names exists, and the numbers make sense.
  const wt = c.world.water;
  const deckLook = (d: DeckLook, where: string): void => {
    for (const t of [d.deck, d.rail, d.post]) tileId(t, where);
    for (const sh of [d.edge, d.newel, d.pier]) if (sh !== undefined) need(SHAPE_LEDGER.includes(sh), where, `shape '${sh}'`);
    need((d.every ?? 3) >= 2, where, 'piers at least 2 m apart');
  };
  for (const [g, def] of Object.entries(c.world.roads.grades)) for (const d of def.bridge ?? []) deckLook(d, `world.roads grade '${g}' bridge`);
  for (const d of wt.town.bridge) deckLook(d, 'world.water town bridge');
  need(wt.town.bridge.length > 0, 'world.water town', 'a bridge');
  for (const r of wt.shore) tileId(r.tile, 'world.water shore');
  deckLook(wt.harbour.pier, 'world.water harbour pier');
  tileId(wt.harbour.quay, 'world.water harbour');
  for (const k of wt.harbour.sites) need(k in c.sites, 'world.water harbour', `site '${k}'`);
  need(wt.rivers.width[0] > 0 && wt.rivers.width[0] <= wt.rivers.width[1], 'world.water rivers', 'width range');
  need(wt.lakes.radius[0] > 0 && wt.lakes.radius[0] <= wt.lakes.radius[1], 'world.water lakes', 'radius range');
  need(wt.span >= 6 && wt.lip > 0 && wt.lip < 0.55, 'world.water', 'span and lip (a bank must be a step a body can climb onto a deck)');
  for (const [k, t] of Object.entries(c.tiles)) {
    if (t.freezesInto !== undefined) tile(t.freezesInto, `tile ${k} (${t.name}) freezesInto`);
    if (t.meltsInto !== undefined) tile(t.meltsInto, `tile ${k} (${t.name}) meltsInto`);
  }
  // Every billboard tile and every thing with a picture is built from parts (or is a loose item).
  for (const [k, t] of Object.entries(c.tiles)) if (t.shape === 'billboard') need(t.sprite !== null && t.sprite in c.art, `tile ${k} (${t.name})`, `art '${t.sprite ?? ''}'`);
  for (const [k, t] of Object.entries(c.things)) if (t.sprite !== null && t.sprite !== 'item') need(t.sprite in c.art, `thing '${k}'`, `art '${t.sprite}'`);
  // Colours: palettes are sound, and jobs dress people only in colours that exist.
  out.push(...paletteProblems(c.palettes));
  for (const [k, r] of Object.entries(c.roles)) for (const [slot, list] of Object.entries(r.dress?.colors ?? {})) for (const col of list) {
    const why = colourProblem(col, c.palettes);
    if (why) out.push(`role '${k}' dress '${slot}': ${why}`);
  }
  const dressed = Object.values(c.roles).flatMap((r) => [...(r.dress?.features ?? []), ...(r.dress?.without ?? [])]);
  out.push(...artProblems(c.art, dressed, c.palettes, c.moves, c.postures));
  for (const r of c.raids) {
    const w = `raid '${r.name}'`;
    for (const b of r.band) need(b.thing in c.things, w, `thing '${b.thing}'`);
    for (const k of r.sites ?? []) need(k in c.sites, w, `site '${k}'`);
    for (const g of r.ways?.grades ?? []) need(g in c.world.roads.grades, w, `way grade '${g}'`);
    if (r.note) need(r.note in c.places, w, `place note '${r.note}'`);
    if ((r.mark === 'place') !== !!r.sites) out.push(`${w}: a place raid names its sites, a road raid none`);
  }
  for (const [k, g] of Object.entries(c.groups)) {
    const w = `group '${k}'`;
    need(g.member in c.things, w, `thing '${g.member}'`);
    need(g.way in c.rules.groups.ways, w, `way '${g.way}'`);
    for (const j of g.journeys) need(j in c.journeys, w, `journey '${j}'`);
    for (const p of g.pitch ?? []) need(p.thing in c.things, w, `thing '${p.thing}'`);
    for (const h of g.homes) need(h in c.sites, w, `site '${h}'`);
    if (g.realm) need(g.realm in c.realms, w, `realm '${g.realm}'`);
    for (const t of [g.marks?.thing, g.marks?.down, g.leads?.thing]) if (t) need(t in c.things, w, `thing '${t}'`);
    if (g.marks) need(g.marks.strays in c.journeys, w, `journey '${g.marks.strays}'`);
    if (g.ship) {
      need(g.ship.thing in c.things, w, `thing '${g.ship.thing}'`);
      for (const p of g.ship.posts) need(p in c.crewPosts, w, `crew post '${p}'`);
    }
  }
  const sc = c.scores;
  need(sc.group in c.groups && !!c.groups[sc.group]?.lone, 'scores', `lone group '${sc.group}'`);
  need(sc.names in c.nameStyles, 'scores', `name style '${sc.names}'`);
  need(sc.ash in c.things, 'scores', `thing '${sc.ash}'`);
  need(!!itemDef(c, sc.paper)?.writes, 'scores', `written item '${sc.paper}'`);
  for (const m of [sc.fled, sc.felled, sc.took, sc.maimed, sc.spared]) need(m in sc.marks, 'scores', `mark '${m}'`);
  const st = c.stances;
  for (const m of [...Object.values(st.hands.marks), st.word.mark]) need(m in sc.marks, 'stances', `mark '${m}'`);
  for (const [k, d] of Object.entries(st.causes)) for (const n of d.did ?? []) need(n in c.barkRules.news.deeds, 'stances', `deed '${n}' of '${k}'`);
  for (const [k, w] of Object.entries(sc.comings.ways)) if (w.note) need(w.note in c.places, 'comings', `place note '${w.note}' of '${k}'`);
  for (const m of Object.values(sc.comings.ambush.marks)) need(m in sc.marks, 'comings', `mark '${m}'`);
  for (const n of [sc.deadNote, sc.seenNote]) need(n in c.places, 'scores', `place note '${n}'`);
  for (const r of Object.keys(sc.parts)) need(!!c.gear.regions[r]?.limb, 'scores', `limb '${r}'`);
  for (const [k, t] of Object.entries(c.journeys)) {
    const w = `journey '${k}'`;
    for (const n of [t.note, t.fails]) if (n) need(n in c.places, w, `place note '${n}'`);
    if (t.raid) need(c.raids.some((r) => r.name === t.raid), w, `raid '${t.raid}'`);
    for (const s of t.sites ?? []) need(s in c.sites, w, `site '${s}'`);
    if (t.digs) need(t.digs.loot in c.loot, w, `loot '${t.digs.loot}'`);
    for (const p of t.prey ?? []) need(p in c.groups, w, `group '${p}'`);
  }
  for (const [k, q] of Object.entries(c.quests)) {
    const w = `quest '${k}'`;
    for (const on of q.on ?? []) need(on in c.places, w, `place note '${on}'`);
    for (const r of q.givers) need(r in c.roles, w, `role '${r}'`);
    for (const s of q.sites ?? []) need(s in c.sites, w, `site '${s}'`);
    if (q.from) need(q.from in c.countries, w, `far country '${q.from}'`);
    if (q.guild) need(q.guild in c.guilds, w, `guild '${q.guild}'`);
    const t = q.target;
    if (q.goal === 'cull') need(t === undefined ? !!q.on : t in c.things, w, `thing '${t ?? '(an event foe)'}'`);
    if (q.goal === 'fetch') need(!!t && (!!itemDef(c, t) || Object.values(c.items).some((i) => i.category === t)), w, `item or kind '${t}'`);
    if (q.goal === 'find' || q.goal === 'escort') need(!!q.on, w, 'an event to start it');
  }
  for (const [k, g] of Object.entries(c.guilds)) {
    const w = `guild '${k}'`;
    for (const r of g.roles) need(r in c.roles, w, `role '${r}'`);
    for (const on of Object.keys(g.against)) need(on in c.places, w, `place note '${on}'`);
    need(g.ranks[0]?.at === 0, w, 'a first rank at 0 points');
  }
  return out;
}
