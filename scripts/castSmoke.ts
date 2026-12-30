// CASTING: every form has its own hand motion, elements and augments bend it, bodies show it, each rune is heard as itself and spoken in time, creatures hear the words, for travellers and hexers, on the ground and on a floor of cells
import { CONTENT, isCreature, castBeats, castManner, castPose, spellFor } from '../src/content';
import { runeStrike } from '../src/audio/sfx';
import type { AudioEngine } from '../src/audio/engine';
import { ArtSprites } from '../src/render/entities/artSprites';
import { artPaintBudget } from '../src/render/entities/assembler';
import { startle } from '../src/sim/ecology/startle';
import { Tile, type ArtDef, type Entity, type RuneId, type SimContext, type SimEvent, type SpellDef } from '../src/types';
import { CUBE, STONE, check, failures, flatten, gz, openSpot, run, world } from './matterKit';
import { castApart, filmCast, judgeCast, type CastFilm } from './sense/castFilm';
import { sheetOf } from './smokeKit';
import { audio, engine, hear, type Heard } from './soundKit';

const runes = CONTENT.runeOrder;
const elements = runes.filter((r) => CONTENT.runes[r]?.essence);
const forms = runes.filter((r) => CONTENT.runes[r]?.form);
const augments = runes.filter((r) => CONTENT.runes[r]?.augment);
const spell = (id: string): SpellDef => {
  const s = spellFor(CONTENT, id);
  if (!s) throw new Error(`no spell ${id}`);
  return s;
};

// --- The hand, as filmed in first person.
const films = forms.map((f): [string, CastFilm] => [f, filmCast(`fire+${f}`)]);
const bad = films.flatMap(([f, m]) => judgeCast(m).bad.map((b) => `${f} ${b}`));
check('every form is worked in view: gathered slow, let go fast, off the crosshair, no jump or broken wrist', !bad.length, bad.join('; '));
const pairs = films.flatMap(([f, a], i) => films.slice(i + 1).map(([g, b]): [number, string] => [castApart(a, b), `${f}/${g}`])).sort((a, b) => a[0] - b[0]);
check('no two forms move the hand alike', (pairs[0]?.[0] ?? 0) > 0.06, pairs.slice(0, 3).map(([d, n]) => `${n} ${d.toFixed(3)}`).join(', '));

/** The hand's whole way through a spell, sampled: m from the eye and the fingers' work. */
const way = (s: SpellDef): number[] => (['gather', 'loose'] as const).flatMap((ph) => Array.from({ length: 40 }, (_, i) => castPose(CONTENT, s, ph, i / 39, (i / 39) * 1.5)).flatMap((p) => [p.x, p.y, p.z, p.play.curl * 0.1]));
const off = (a: SpellDef, b: SpellDef): number => { const [p, q] = [way(a), way(b)]; return p.reduce((s, v, i) => s + Math.abs(v - (q[i] ?? 0)), 0) / p.length; };
const same = forms.flatMap((f) => elements.flatMap((e, i) => elements.slice(i + 1).filter((g) => off(spell(`${e}+${f}`), spell(`${g}+${f}`)) < 0.0008).map((g) => `${f}: ${e} = ${g}`)));
check('in every form each element moves the hand its own way', !same.length, same.slice(0, 4).join(', '));
/** A dial may show in how long it is gathered instead of where the hand goes. */
const idle = forms.flatMap((f) => augments.filter((a) => off(spell(`fire+${f}`), spell(`fire+${a}+${f}`)) < 0.0015 && spell(`fire+${a}+${f}`).channel === spell(`fire+${f}`).channel).map((a) => `${f} ${a}`));
check('in every form each augment changes it again', !idle.length, idle.slice(0, 4).join(', '));

// --- What is spoken, and when.
const wild = forms.flatMap((f) => elements.flatMap((e) => augments.map((a) => spell(`${e}+${a}+${f}`))));
const off2 = wild.filter((s) => {
  const b = castBeats(CONTENT, s);
  const end = b.at(-1);
  return b.length !== s.runes.length || !end?.loud || !CONTENT.runes[end.rune]?.form || Math.abs(end.at - s.channel / 20) > 0.12 || b.some((x, i) => i > 0 && x.at < (b[i - 1]?.at ?? 0)) || new Set(b.map((x) => x.rune)).size !== new Set(s.runes).size;
});
check('every rune of a spell is spoken once, in turn, and its form is shouted as it goes', !off2.length, off2.slice(0, 3).map((s) => s.id).join(', '));

// --- Each rune as a sound: its colours (pitch by loudness by length) told apart, and no bare notes.
const eng = engine as unknown as AudioEngine;
const strike = (r: RuneId): Heard[] => hear(() => runeStrike(eng, {} as AudioNode, 0, CONTENT, r, 0.6, 0.4));
const mute = runes.filter((r) => CONTENT.runes[r]?.word && !strike(r).length);
check('every rune makes a sound of its own as it is worked in', !mute.length, mute.join(', '));
const notes = [...elements, ...augments].filter((r) => { const h = strike(r); return h.length > 0 && h.every((x) => x.wet && x.freq > 200); });
check('no rune is just a chime: each has grit, air or weight in it', !notes.length, notes.join(', '));

// --- Told by a body, and out in the world.
artPaintBudget(1e9);
for (const cell of [false, true]) {
  const { sim, me } = world(5151);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const pic = (art: ArtSprites, e: Entity, t: number): unknown => {
    const id = CONTENT.things[e.def]?.sprite as string;
    return art.pick(e, id, CONTENT.art[id] as ArtDef, { dir: 2 }, t, { tiles: sim.tiles, wind: { x: 0, y: 0 } }).sprite;
  };
  const spot = openSpot(sim, me.pos.x, me.pos.y);
  const [X, Y] = [Math.floor(spot.x), Math.floor(spot.y)];
  audio.tiles = sim.tiles;
  const where = cell ? 'on a floor of cells' : 'on the ground';
  flatten(sim, X, Y, 20, Tile.Flagstone as 0);
  const g = gz(sim, X, Y);
  for (let k = g - 2; k < g + 8; k++) for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) sim.state.volume.set(X + i, Y + j, k, cell && k === g + 2 ? CUBE : 0, cell && k === g + 2 ? STONE : 0);
  const z = cell ? g + 3 : sim.tiles.ground(X + 0.5, Y + 0.5);
  const put = (e: Entity, x: number): void => {
    e.pos.x = e.prev.x = x;
    e.pos.y = e.prev.y = Y + 0.5;
    e.z = e.prevZ = z;
    e.vel.x = e.vel.y = e.vz = 0;
  };
  for (const who of ['player', 'hexer'] as const) {
    for (const e of [...sim.state.entities.values()]) if (e !== me) sim.state.entities.delete(e.id);
    me.hp = me.maxHp;
    me.status = {};
    delete sheetOf(me).channel;
    put(me, X);
    const caster = who === 'player' ? me : ctx.spawn('hexer', X + 7, Y + 0.5);
    caster.angle = who === 'player' ? 0 : Math.PI;
    if (who === 'hexer') sheetOf(caster).spells = [{ runes: ['fire', 'beam'], range: [0, 18], chance: 1 }];
    else sheetOf(me).prepared = ['fire', 'grand', 'beam'];
    audio.listener = { x: me.pos.x, y: me.pos.y, angle: 0, z: me.z };
    const art = new ArtSprites();
    const seen = new Set<unknown>();
    const still = pic(art, caster, 0);
    let [when, chantAt, castAt] = [0, -1, -1];
    const per: number[] = [];
    for (let t = 0; t < 400 && castAt < 0; t++) {
      sheetOf(caster).mana = sheetOf(caster).maxMana = 200;
      if (who === 'hexer') { put(me, X); put(caster, X + 7); me.hp = me.maxHp; me.status = {}; if (me.player) me.player.downed = 0; }
      const ev: SimEvent[] = run(sim, 1, () => ({ yaw: 0, cast: who === 'player' && t === 5 }));
      when += 0.05;
      engine.now = when;
      const h = hear(() => {
        for (const e of ev) if ((e.type === 'chant' || e.type === 'spellCast') && e.entity === caster.id) {
          if (e.type === 'chant') chantAt = t;
          else castAt = t;
          if (e.type === 'chant') audio.onEvent(e, sim.state, me.id);
        }
        (audio as unknown as { casts: { update(a: unknown, s: unknown, me: Entity): void } }).casts.update(audio, sim.state, me);
      });
      if (chantAt >= 0) per.push(h.length);
      if (sheetOf(caster).channel) seen.add(pic(art, caster, when));
    }
    check(`a ${who} is seen gathering through several poses (${where})`, castAt > chantAt && chantAt >= 0 && seen.size >= 3 && !seen.has(still), `${seen.size} poses, chant ${chantAt}, cast ${castAt}`);
    const s = spell(who === 'player' ? 'fire+grand+beam' : 'fire+beam');
    check(`a ${who} is heard rune by rune while gathering (${where})`, per.filter((n) => n > 0).length >= castBeats(CONTENT, s).length, `sounds a step: ${per.join(' ')}`);
    check(`  ... in its own voice (${where})`, !!audio.personOf(caster));
    art.castOff(caster.id, s);
    const thrown = pic(art, caster, when + 0.1);
    check(`  ... and seen letting it go (${where})`, thrown !== still && !seen.has(thrown));
  }
  // Heard by what lives there; the bigger the spell is spoken, the further.
  for (const e of [...sim.state.entities.values()]) if (e !== me) sim.state.entities.delete(e.id);
  put(me, X);
  me.status = {};
  const wolf = ctx.spawn('wolf', X - 10, Y + 0.5);
  if (!isCreature(wolf)) throw new Error('wolf is no creature');
  put(wolf, X - 10);
  run(sim, 1);
  put(wolf, X - 10);
  wolf.angle = Math.PI;
  const heard = ctx.heard as SimEvent[];
  const heeds = (id: string, far: number): boolean => {
    delete wolf.ai.heard;
    wolf.ai.mode = 'idle';
    heard.length = 0;
    heard.push({ type: 'chant', entity: me.id, spell: id, loud: castManner(CONTENT, spell(id)).voice.level, x: wolf.pos.x + far, y: wolf.pos.y });
    startle(ctx);
    heard.length = 0;
    return !!wolf.ai.heard;
  };
  /** Metres at which a wolf looking away still turns to the words. */
  const carries = (id: string): number => { let d = 1; while (d < 60 && heeds(id, d + 0.5)) d += 0.5; return d; };
  const [low, plain, grand] = [carries('sound+earth'), carries('fire'), carries('fire+grand')];
  check(`the words of a spell bring a wolf looking away, from further the bigger they are (${where})`, low < plain && plain < grand && low > 1 && grand < 60, `silence ${low} m, fire ${plain} m, grand fire ${grand} m`);
}
check('silence is barely spoken and a grand spell is roared', castManner(CONTENT, spell('fire+grand')).voice.level > 1.15 * castManner(CONTENT, spell('fire')).voice.level);

const bad2 = failures();
if (bad2) throw new Error(`${bad2} casting check(s) failed`);
console.log('all casting checks passed');
