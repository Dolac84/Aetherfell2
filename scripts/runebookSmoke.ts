// Headless checks for the runebook: composing spells from runes, preparing them, learning runes
// from stones, channelling and casting. Every form x element x augment is cast in spellFormsSmoke.ts.
import { DELIVERY_SOUNDS, ELEMENT_SOUNDS } from '../src/audio/sfx/spellVoices';
import { Simulation, createState } from '../src/sim';
import { CONTENT, composeSpell, describeSpell, spellFor, spellKey, validateContent } from '../src/content';
import type { Entity, InputSnapshot, RuneId } from '../src/types';
import { Tile, bagOf, emptyInput } from '../src/types';
import { sheetOf } from './smokeKit';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function world(): { sim: Simulation; me: Entity } {
  const sim = new Simulation(createState(777));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  const me = id !== undefined ? sim.state.entities.get(id) : undefined;
  if (!me) throw new Error('no player');
  sim.state.weather.hold = 0;
  sim.state.weather.nextShift = 1e9;
  return { sim, me };
}
function run(sim: Simulation, ticks: number, input?: (i: number) => Partial<InputSnapshot>): string[] {
  const seen: string[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(i, 0), ...(input ? input(i) : {}) } });
    for (const e of sim.step()) seen.push(e.type);
  }
  return seen;
}
function arena(sim: Simulation, me: Entity, x: number, y: number, r = 10): void {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) sim.tiles.setKind(x + i, y + j, Tile.Flagstone as 0);
  for (const e of [...sim.state.entities.values()]) if (!e.player && Math.hypot(e.pos.x - x, e.pos.y - y) < 60) sim.state.entities.delete(e.id);
  me.pos.x = me.prev.x = x + 0.5;
  me.pos.y = me.prev.y = y + 0.5;
  me.z = me.prevZ = sim.tiles.ground(x + 0.5, y + 0.5);
  me.vel.x = me.vel.y = me.vz = 0;
  me.angle = 0;
}
function spawn(sim: Simulation, thing: string, x: number, y: number): Entity {
  const ctx = (sim as unknown as { ctx: { spawn: (t: string, x: number, y: number, i?: object) => Entity } }).ctx;
  return ctx.spawn(thing, x, y, { z: sim.tiles.ground(x, y) });
}
function prepare(sim: Simulation, runes: RuneId[]): string[] {
  return run(sim, 1, () => ({ prepare: runes }));
}
/** Presses cast and channels until the spell is let go (or it fizzles). */
function cast(sim: Simulation, pitch = 0): string[] {
  const seen = run(sim, 1, () => ({ cast: true, pitch }));
  for (let i = 0; i < 80 && !seen.includes('spellCast') && !seen.includes('fizzle'); i++) seen.push(...run(sim, 1, () => ({ pitch })));
  return seen;
}

// Composing.
{
  check('content validates', validateContent(CONTENT).length === 0, validateContent(CONTENT).join('; '));
  const fire = spellFor(CONTENT, 'fire');
  check('one element makes a spell that flies as a bolt', fire?.name === 'Fire Bolt' && fire.delivery.type === 'bolt' && fire.cost === 8, `${fire?.name} ${fire?.cost}`);
  const big = composeSpell(CONTENT, ['fire', 'nova', 'grand']);
  check('element + form + augment compose', big.ok && big.spell.name === 'Grand Fire Nova' && big.spell.delivery.type === 'nova', big.ok ? big.spell.name : big.problem);
  check('an augment raises the cost and the channel time', big.ok && big.spell.cost > (spellFor(CONTENT, 'fire+nova')?.cost ?? 999) && big.spell.channel > (spellFor(CONTENT, 'fire+nova')?.channel ?? 999));
  check('Swift channels much faster', (spellFor(CONTENT, 'fire+swift')?.channel ?? 99) < (spellFor(CONTENT, 'fire')?.channel ?? 0));
  check('two elements mix their effects', (spellFor(CONTENT, 'frost+water')?.hit.some((e) => e.type === 'soak') ?? false) && (spellFor(CONTENT, 'frost+water')?.hit.some((e) => e.type === 'chill') ?? false));
  check('an aura uses the element’s effect on the body', spellFor(CONTENT, 'frost+aura')?.hit.some((e) => e.type === 'cure') === true);
  const long = spellFor(CONTENT, 'fire+lightning+frost+earth+beam+grand+grand+wide+twin+linger');
  check('there is no cap on runes: a huge spell composes, costly and slow', !!long && long.cost > 100 && long.channel > 40, `${long?.name}: ${long?.cost} aether, ${((long?.channel ?? 0) / 20).toFixed(1)} s`);
  check('an element laid twice counts twice', (spellFor(CONTENT, 'fire+fire')?.hit.filter((e) => e.type === 'damage').length ?? 0) === 2 && spellFor(CONTENT, 'fire+fire')?.name === 'Fire×2 Bolt');
  const rot = spellFor(CONTENT, 'life+earth');
  check('Life laid with Earth twists into Rot (poison)', !!rot && rot.name === 'Rot Bolt' && rot.hit.some((e) => e.type === 'status' && e.id === 'poisoned') && !rot.hit.some((e) => e.type === 'heal'), rot?.name);
  check('Fire laid with Water twists into Steam', spellFor(CONTENT, 'water+fire')?.name === 'Steam Bolt');
  check('Linger makes statuses last longer and the burst linger', (spellFor(CONTENT, 'rot+linger') === null) && (spellFor(CONTENT, 'life+earth+linger')?.zone ?? 0) > 0 && ((spellFor(CONTENT, 'life+earth+linger')?.hit.find((e) => e.type === 'status')?.ticks ?? 0) > 160));
  const bad: [RuneId[], string][] = [
    [[], 'empty'],
    [['wave'], 'no element'],
    [['fire', 'wave', 'nova'], 'two forms'],
    [['fire', 'nonsense'], 'unknown rune'],
    [['rot'], 'a hidden twist laid by hand'],
  ];
  for (const [r, why] of bad) check(`refuses a spell with ${why}`, !composeSpell(CONTENT, r).ok);
  // Every combination of up to three runes composes into something castable and describable.
  const ids = CONTENT.runeOrder;
  let made = 0;
  let broken = '';
  for (const a of ids)
    for (const b of ['', ...ids])
      for (const c of ['', ...ids]) {
        const runes = [a, b, c].filter((x) => x);
        const r = composeSpell(CONTENT, runes);
        if (!r.ok) continue;
        made++;
        const s = r.spell;
        if (!(s.cost > 0) || !(s.power > 0) || !(s.channel > 0) || describeSpell(CONTENT, s).length === 0 || spellFor(CONTENT, spellKey(runes))?.id !== s.id || (s.shot && !spellFor(CONTENT, s.shot))) broken = s.id;
      }
  check('every rune combination makes a working spell', made > 2000 && !broken, `${made} spells${broken ? `, broken: ${broken}` : ''}`);
}

// Spell looks are built from the runes: always sane numbers, the same every time, and different
// for different combinations.
{
  const ids = CONTENT.runeOrder;
  const finite = (o: object): boolean => Object.values(o).every((v) => (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'object' && v !== null ? finite(v as object) : true));
  const looks = new Map<string, string>();
  let clash = '';
  const seen = new Set<string>();
  // Spells made of the same runes with the same leading essence are the same spell to a player.
  const kinds = new Set<string>();
  let made = 0;
  let bad = '';
  for (const a of ids)
    for (const b of ['', ...ids])
      for (const c of ['', ...ids]) {
        const r = composeSpell(CONTENT, [a, b, c].filter((x) => x));
        // Two runes twisting into one leave nothing for the look to tell apart: Rot is Rot.
        if (!r.ok || seen.has(r.spell.id) || Object.values(CONTENT.runes).some((d) => d.hidden && r.spell.name.includes(d.name))) continue;
        seen.add(r.spell.id);
        const lead = r.spell.runes.find((x) => CONTENT.runes[x]?.essence) ?? '';
        const kind = `${lead}|${[...r.spell.runes].filter((x) => x !== 'bolt').sort().join('+')}`;
        kinds.add(kind);
        made++;
        const l = r.spell.look;
        const m = l.motes;
        if (!finite(l) || m.size <= 0 || m.life <= 0 || m.density < 1 || m.streak < 0 || m.streak > 12 || (l.wake && (l.wake.streak < 0 || l.wake.streak > 12)) || l.strands < 0 || l.seed < 0 || l.seed >= 1) bad = r.spell.id;
        const key = JSON.stringify({ ...l, seed: 0 });
        const other = looks.get(key);
        if (other && other !== kind) clash = `${other} / ${kind}`;
        looks.set(key, kind);
      }
  check('every spell gets a sane look from its runes', !bad, bad ? `bad look: ${bad}` : `${made} spells`);
  check('and every different combination looks different', !clash, clash ? `same look: ${clash}` : `${kinds.size} kinds of spell, ${looks.size} looks`);
  const once = JSON.stringify(spellFor(CONTENT, 'fire+frost')?.look);
  const again = JSON.stringify(composeSpell(CONTENT, ['fire', 'frost']).ok ? spellFor(CONTENT, 'fire+frost')?.look : null);
  const flipped = JSON.stringify(spellFor(CONTENT, 'frost+fire')?.look);
  check('the same runes always look the same', once === again);
  check('the first essence leads the look', once !== flipped);
  const flame = spellFor(CONTENT, 'fire')?.look.motes;
  const water = spellFor(CONTENT, 'water')?.look.motes;
  const steam = spellFor(CONTENT, 'fire+frost')?.look.motes;
  check('mixed essences look halfway between', !!flame && !!water && !!steam && steam.lift < flame.lift && steam.lift > (spellFor(CONTENT, 'frost')?.look.motes.lift ?? 0), `lift ${steam?.lift.toFixed(1)}`);
  const big = spellFor(CONTENT, 'fire+grand')?.look.motes;
  check('a Grand spell is bigger and fuller', !!flame && !!big && big.size > flame.size && big.density > flame.density);
  const plain = { ...CONTENT, runes: { ...CONTENT.runes, glim: { name: 'Glim', word: 'Gl', glyph: '*', cost: 5, channel: 0.1, text: 'test', essence: { ...(CONTENT.runes['fire']?.essence ?? (() => { throw new Error('no fire'); })()), look: undefined } } } };
  const g = composeSpell(plain, ['glim']);
  check('a rune with no look still gets one from its colour', g.ok && g.spell.look.motes.density > 0);
}

// Starting runebook, preparing, channelling.
{
  const { sim, me } = world();
  check('a new traveller knows the starting runes', CONTENT.startingRunes.every((r) => sheetOf(me).runes.includes(r)));
  check('and starts with Fire prepared', spellKey(sheetOf(me).prepared) === 'fire');
  sheetOf(me).runes.push('wave');
  const ev = prepare(sim, ['frost', 'wave']);
  check('the runebook prepares a new spell', spellKey(sheetOf(me).prepared) === 'frost+wave' && ev.includes('spellPrepared'));
  prepare(sim, ['life']);
  check('runes you have not found cannot be used', spellKey(sheetOf(me).prepared) === 'frost+wave');
  prepare(sim, ['wave', 'nova', 'frost']);
  check('an invalid spell is refused and the old one kept', spellKey(sheetOf(me).prepared) === 'frost+wave');

  arena(sim, me, 40000, 40000);
  const wolf = spawn(sim, 'wolf', 40003.5, 40000.5);
  // A still target: its bites would break the channel (stagger) and muddle the aether count.
  delete wolf.ai;
  sheetOf(me).mana = sheetOf(me).maxMana;
  const def = spellFor(CONTENT, 'frost+wave');
  const before = sheetOf(me).mana;
  const first = run(sim, 1, () => ({ cast: true }));
  check('pressing cast starts channelling, nothing is let go yet', !!sheetOf(me).channel && !first.includes('spellCast'));
  const evs = cast(sim);
  check('the spell is let go when its channel time is up', evs.includes('spellCast') && !sheetOf(me).channel);
  check('casting spends the spell’s cost', Math.abs(before - sheetOf(me).mana - (def?.cost ?? 0)) < 1.5, `${before.toFixed(1)} → ${sheetOf(me).mana.toFixed(1)}, cost ${def?.cost}`);
  run(sim, 1);
  check('a Frost Wave chills what is in front', (wolf.status.chilled ?? 0) > 0);
  let casts = 0;
  let fizzled = false;
  for (let i = 0; i < 20 && !fizzled; i++) {
    const e = cast(sim);
    if (e.includes('spellCast')) casts++;
    if (e.includes('fizzle')) fizzled = true;
  }
  check('the same spell casts again and again until you run dry', casts >= 2 && fizzled, `${casts} more casts then fizzle`);
  check('the spell stays prepared after running dry', spellKey(sheetOf(me).prepared) === 'frost+wave');
}

// Learning a rune from a stone, then using it.
{
  const { sim, me } = world();
  bagOf(me).push({ id: 'rune:life', count: 1 });
  const ev = run(sim, 1);
  check('carrying a rune stone teaches its rune', sheetOf(me).runes.includes('life') && ev.includes('runeLearned'));
  check('and the stone is used up', !bagOf(me).some((s) => s.id === 'rune:life'));
  bagOf(me).push({ id: 'rune:life', count: 1 });
  run(sim, 1);
  check('a stone for a rune you know is kept', bagOf(me).some((s) => s.id === 'rune:life'));
  check('hidden twists have no stones', !CONTENT.items['rune:rot'] && !CONTENT.items['rune:steam']);
  prepare(sim, ['life', 'aura']);
  me.hp = 20;
  sheetOf(me).mana = sheetOf(me).maxMana;
  cast(sim);
  run(sim, 100);
  check('a Life Aura mends you over time', me.hp > 40 && !me.actor?.aura, `hp ${me.hp}`);
}

// Air Aura lifts you, Fire Nova burns all around but spares you, a bolt flies.
{
  const { sim, me } = world();
  arena(sim, me, 42000, 42000);
  run(sim, 5);
  prepare(sim, ['air', 'aura']);
  sheetOf(me).mana = sheetOf(me).maxMana;
  const z0 = me.z;
  cast(sim);
  let top = me.z;
  for (let i = 0; i < 30; i++) {
    run(sim, 1);
    top = Math.max(top, me.z);
  }
  check('an Air Aura lifts you into the air', top > z0 + 1, `rose ${(top - z0).toFixed(2)} m`);
  run(sim, 120);

  sheetOf(me).runes.push('nova', 'swift');
  arena(sim, me, 42000, 42000);
  const wolves = [spawn(sim, 'wolf', 42003, 42000.5), spawn(sim, 'wolf', 41998, 42000.5), spawn(sim, 'wolf', 42000.5, 42003)];
  for (const w of wolves) delete w.ai;
  prepare(sim, ['fire', 'nova']);
  sheetOf(me).mana = sheetOf(me).maxMana;
  const hp0 = me.hp;
  cast(sim);
  run(sim, 2);
  const hurt = wolves.filter((w) => w.hp < w.maxHp || w.dead).length;
  check('a Fire Nova hits everything around you', hurt === 3, `${hurt}/3 wolves hurt`);
  check('but not you', me.hp >= hp0 && !me.status.burning);

  arena(sim, me, 44000, 44000);
  const target = spawn(sim, 'wolf', 44009, 44000.5);
  delete target.ai;
  prepare(sim, ['fire', 'swift']);
  sheetOf(me).mana = sheetOf(me).maxMana;
  // Aimed at the wolf's middle, wherever the land there rises or falls.
  cast(sim, -Math.atan2(me.z + 1.5 - (target.z + 0.5), Math.hypot(target.pos.x - me.pos.x, target.pos.y - me.pos.y)) / 0.9);
  const bolt = [...sim.state.entities.values()].find((e) => e.projectile);
  check('a Swift Fire Bolt flies carrying its spell', bolt?.projectile?.spell === 'fire+swift');
  run(sim, 20);
  check('and strikes what it is aimed at', target.hp < target.maxHp || target.dead);
}

// Bolts fly over low rocks but burst on a tall tree trunk.
{
  const { sim, me } = world();
  arena(sim, me, 46000, 46000);
  sim.tiles.setKind(46004, 46000, Tile.Rock as 0);
  cast(sim, 0);
  let burstAt = -1;
  for (let i = 0; i < 30 && burstAt < 0; i++) {
    const b = [...sim.state.entities.values()].find((e) => e.projectile);
    const ev = run(sim, 1);
    if (ev.includes('spellBurst')) burstAt = b?.pos.x ?? 0;
  }
  check('a Fire Bolt sails over a low boulder', burstAt < 0 || burstAt > 46006, `burst at ${burstAt.toFixed(1)}`);
  arena(sim, me, 46000, 46000);
  sim.tiles.setKind(46004, 46000, Tile.Tree as 0);
  me.player && (sheetOf(me).mana = sheetOf(me).maxMana);
  cast(sim, 0);
  burstAt = -1;
  for (let i = 0; i < 30 && burstAt < 0; i++) {
    const b = [...sim.state.entities.values()].find((e) => e.projectile);
    const ev = run(sim, 1);
    if (ev.includes('spellBurst')) burstAt = b?.pos.x ?? 0;
  }
  check('but bursts on a tree in its way', burstAt > 0 && burstAt < 46005.5, `burst at ${burstAt.toFixed(1)}`);
}

// Saves keep what you know and what you prepared.
{
  const { sim, me } = world();
  sheetOf(me).runes.push('lightning', 'twin');
  prepare(sim, ['lightning', 'water', 'twin', 'twin']);
  const back = Simulation.fromSave(sim.save());
  const id = back?.state.players['local'];
  const p2 = id !== undefined ? back?.state.entities.get(id)?.actor?.sheet : undefined;
  check('a save keeps your runes and prepared spell', !!p2 && p2.runes.includes('lightning') && spellKey(p2.prepared) === 'lightning+water+twin+twin');
}

console.log('all runebook checks passed');

// Spell sounds are data rows: every element has a cast and a burst, every layer a real pitch, length and level.
{
  const rows = [...Object.values(ELEMENT_SOUNDS).flatMap((r) => [r.cast, r.burst]), ...Object.values(DELIVERY_SOUNDS)];
  const bad = rows.some((ls) => ls.length === 0 || ls.some((l) => !(l.hz[0] > 10 && l.hz[1] >= l.hz[0] && l.level > 0 && l.dur > 0)));
  check('every spell sound row has layers with real pitch, length and level', !bad, `${rows.length} rows`);
}

if (failed) throw new Error(`${failed} runebook check(s) failed`);
