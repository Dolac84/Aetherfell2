// `npm run judge`: every body, prop, item, effect and sound judged from its pixels and samples; lists only failures not in known.txt (`learn` rewrites that). `npm run judge <name..> [key=value..]` gives the numbers of those
import { castAsks, castSheet, filmCast, judgeCast } from './castFilm';
import { DEED_SCENES, deedSheet, filmDeed, judgeDeed } from './deedFilm';
import { CONTENT, spellFor, thingDef } from '../../src/content';
import { AMBIENT_SOUNDS } from '../../src/audio/ambientSounds';
import { type Clip, clipsOf, isBody, names } from './clips';
import { judge, unlike } from './measureArt';
import { type Heard, judgeSound, measure, unlikeSound } from './measureSound';
import { judgeView } from './measureView';
import { VIEW_MOVES, filmView, sheetOf } from './viewFilm';
import { type Ask, asksOf, near } from './stage';

declare const process: { argv: string[]; env: Record<string, string | undefined>; cwd(): string; exit(n: number): never };
declare const Buffer: { from(s: string, e: 'base64'): { buffer: ArrayBuffer; byteOffset: number; length: number } };
interface Page { goto(u: string): Promise<void>; addScriptTag(o: { path: string }): Promise<void>; evaluate(f: string): Promise<string> }
interface Browser { newPage(): Promise<Page>; close(): Promise<void> }
const [modName, cpName, fsName] = ['node:module', 'node:child_process', 'node:fs'];
const fs = (await import(/* @vite-ignore */ fsName)) as { writeFileSync(p: string, d: string | Uint8Array): void; readFileSync(p: string, e: 'utf8'): string };
const { createRequire } = (await import(/* @vite-ignore */ modName)) as { createRequire(u: string): { (id: string): { chromium: { launch(o: object): Promise<Browser> } }; resolve(id: string, o: { paths: string[] }): string } };
const { execSync } = (await import(/* @vite-ignore */ cpName)) as { execSync(c: string): { toString(): string } };
/** Held things whose moves are judged, each its own way of handling. */
const VIEW_FORMS = ['sword', 'dagger', 'axe', 'hammer', 'spear', 'halberd', 'staff', 'torch', 'fists', 'bow'];
const viewAsks = (forms: readonly string[], moves: readonly string[]): [string, string][] => forms.flatMap((f) => [...(f === 'bow' ? ['shoot'] : VIEW_MOVES), 'craft'].filter((m) => !moves.length || moves.includes(m)).map((m): [string, string] => [f, m]));
const KNOWN = 'scripts/sense/known.txt';

// `view [form..] [move..] [tap] [sheet=dir]`: held things in first person, filmed and measured (wound up full, or a quick `tap`).
if (process.argv[2] === 'view') {
  const all = process.argv.slice(3);
  const dir = all.find((w) => w.startsWith('sheet='))?.slice(6);
  const ask = all.filter((w) => !w.includes('='));
  const moves = [...VIEW_MOVES, 'rest', 'shoot', 'craft'].filter((v) => ask.includes(v));
  const forms = ask.filter((w) => !['tap', 'flesh', 'hard'].includes(w) && !(moves as string[]).includes(w));
  const wanted = viewAsks(forms.length ? forms : VIEW_FORMS, moves);
  for (const [form, move] of wanted) {
    const film = filmView(form, move, { pictures: !!dir, tap: ask.includes('tap'), ...(ask.includes('hard') ? { hit: 'hard' as const } : ask.includes('flesh') ? { hit: 'flesh' as const } : {}) });
    const v = judgeView(film);
    console.log(`${v.bad.length ? 'FAIL' : 'ok  '} view ${form} ${move}: ${v.bad.length ? `${v.bad.join('; ')} | ` : ''}${v.numbers}`);
    if (dir) fs.writeFileSync(`${dir}/${form}_${move}.png`, sheetOf(film, 5));
  }
  process.exit(0);
}

// `cast [spell..] [sheet=dir]`: spells worked by hand in first person, every form plain and bent by elements and augments.
if (process.argv[2] === 'cast') {
  const all = process.argv.slice(3);
  const dir = all.find((w) => w.startsWith('sheet='))?.slice(6);
  const ask = all.filter((w) => !w.includes('='));
  for (const spell of ask.length ? ask : castAsks()) {
    const film = filmCast(spell, !!dir);
    const v = judgeCast(film);
    console.log(`${v.bad.length ? 'FAIL' : 'ok  '} cast ${spell}: ${v.bad.length ? `${v.bad.join('; ')} | ` : ''}${v.numbers}`);
    if (dir) fs.writeFileSync(`${dir}/cast_${spell.replaceAll('+', '_')}.png`, castSheet(film, 5));
  }
  process.exit(0);
}

// `deed [name..] [weapon=item] [sheet=dir] [from=frame] [every=frames]`: a hand put to the world, meals and crafts in first person.
if (process.argv[2] === 'deed') {
  const all = process.argv.slice(3);
  const opt = (k: string): string | undefined => all.find((w) => w.startsWith(`${k}=`))?.slice(k.length + 1);
  const ask = all.filter((w) => !w.includes('='));
  const dir = opt('sheet');
  for (const name of ask.length ? ask : Object.keys(DEED_SCENES)) {
    const film = filmDeed(name, { pictures: !!dir, weapon: opt('weapon') ?? null });
    const v = judgeDeed(film);
    console.log(`${v.bad.length ? 'FAIL' : 'ok  '} deed ${name}: ${v.bad.length ? `${v.bad.join('; ')} | ` : ''}${v.numbers}`);
    if (dir) fs.writeFileSync(`${dir}/deed_${name}.png`, deedSheet(film, 4, Number(opt('from') ?? 0), Number(opt('every') ?? 2)));
  }
  process.exit(0);
}

const events = (process.env.EVENTS ?? '').split(',');
const words = process.argv.slice(2);
const learn = words[0] === 'learn';
const whole = learn || !words.length;
/** Heard and nothing else: the world where you stand, your runebook held open. */
const HEARD: Record<string, number> = { world: 6, recentSpells: 3.4, bookMap: 3.4, fullMap: 10 };
const things = Object.keys(CONTENT.things);
const bodies = things.filter(isBody);
const props = things.filter((id) => !isBody(id) && CONTENT.art[thingDef(CONTENT, id).sprite ?? '']);
const items = Object.keys(CONTENT.items).filter((id) => !id.startsWith('gear:'));
/** What each failing thing fails at. */
const fails = new Map<string, Set<string>>();
const say = (name: string, bad: readonly string[], numbers: string): void => {
  for (const b of bad) fails.set(name, (fails.get(name) ?? new Set()).add(b));
  if (!whole) console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}: ${bad.length ? `${bad.join('; ')} | ` : ''}${numbers}`);
};

// --- Pictures ---------------------------------------------------------------------------------------
const face = (id: string, seed: number): Clip | undefined => {
  try { return clipsOf({ name: id, opts: { pose: 'idle', seed: String(seed) } }, events)[0]; } catch { return undefined; }
};
const faces = new Map<string, Clip | undefined>();
const artOf = (id: string): string => CONTENT.things[id]?.sprite ?? id;
/** Another thing no further off than two of its own kind are from each other: they are mistaken for one another. */
function twin(id: string): string[] {
  const group = [bodies, items].find((g) => g.includes(id));
  const own = group && face(id, 3);
  if (!group || !own) return [];
  const yard = group === items ? 0.02 : Math.min(0.2, Math.max(0.1, unlike(own, face(id, 8) ?? own)));
  let best: [string, number] = ['', yard];
  for (const o of group) {
    if (o === id || (group === bodies && artOf(o) === artOf(id))) continue;
    if (!faces.has(o)) faces.set(o, face(o, 3));
    const f = faces.get(o);
    const d = f ? unlike(own, f) : 9;
    if (d < best[1]) best = [o, d];
  }
  return best[0] ? [`looks like ${best[0]}`] : [];
}
/** Seen from your own eye, done by you or by someone ahead: whichever shows more. */
const drawsNone = 'draws no particles';
function picture(a: Ask): void {
  let clips: Clip[];
  try { clips = clipsOf(a, events); } catch (e) {
    if (!whole) console.log(e instanceof Error ? e.message : e);
    return;
  }
  if (events.includes(a.name) && !a.opts.who && judge(clips[0] as Clip).bad.length) {
    const other = clipsOf({ name: a.name, opts: { ...a.opts, who: 'villager' } }, events);
    if (judge(other[0] as Clip).bad.length < judge(clips[0] as Clip).bad.length || judge(clips[0] as Clip).bad.includes(drawsNone)) clips = other;
  }
  for (const c of clips) {
    const v = judge(c);
    say(whole ? a.name : `${a.name} ${c.doing}`.trim(), v.bad, v.numbers);
  }
  const t = twin(a.name);
  if (t.length) say(a.name, t, '');
  if (CONTENT.things[a.name]?.actor && !isBody(a.name)) say(a.name, ['has no animation'], '');
}

// --- Sounds -----------------------------------------------------------------------------------------
const sounds: { label: string; ask: Ask; pair?: boolean }[] = [];
const event = (name: string, opts: Record<string, string>, label = name): void => { sounds.push({ label: `sound ${label}`, ask: { name, opts } }); };
const surfaces = [...new Set(Object.values(CONTENT.tiles).filter((t) => t && !t.solid).map((t) => t?.material ?? ''))].filter((m) => CONTENT.materials[m]);
function soundsOf(a: Ask): void {
  const { name, opts } = a;
  const given = Object.entries(opts).map(([k, v]) => ` ${k}=${v}`).join('');
  if (events.includes(name) || name in AMBIENT_SOUNDS || name in HEARD) event(name, opts, name + given);
  else if (CONTENT.things[name]?.actor) for (const what of opts.what ? [opts.what] : ['hurt', 'death', 'attack']) sounds.push({ label: `voice ${name} ${what}`, ask: { name: 'voice', opts: { ...opts, who: name, what } }, pair: what === 'hurt' && !CONTENT.things[name]?.speech });
  else if (spellFor(CONTENT, name)) for (const e of ['spellCast', 'spellBurst']) event(e, { ...opts, spell: name }, `${e} ${name}`);
}

const picked: Ask[] = whole ? [...bodies, ...props, ...items, ...Object.keys(CONTENT.effects).filter((k) => (CONTENT.effects[k]?.count ?? 0) > 1), ...CONTENT.runeOrder.map((r) => (spellFor(CONTENT, r) ? r : `fire+${r}`)), ...events].map((name) => ({ name, opts: {} })) : asksOf(words, [...names(events), ...Object.keys(AMBIENT_SOUNDS)]);
for (const a of picked) {
  if (!whole && !(a.name in HEARD) && !(a.name in AMBIENT_SOUNDS) && !names(events).includes(a.name) && !spellFor(CONTENT, a.name) && !a.name.includes(':')) {
    console.log(`'${a.name}': ${near(a.name, names(events))}`);
    continue;
  }
  if (!(a.name in AMBIENT_SOUNDS) && !(a.name in HEARD)) picture(a);
  soundsOf(a);
}
if (whole) {
  for (const name of Object.keys(AMBIENT_SOUNDS)) event(name, {});
  for (const name of ['recentSpells', 'bookMap', 'fullMap']) event(name, {});
  for (const m of Object.keys(CONTENT.materials)) event('strike', { material: m }, `strike ${m}`);
  for (const m of surfaces) event('footstep', { surface: m, who: 'villager' }, `footstep ${m}`);
  // A need (hunger, cold) is heard in the body's own noises while it lasts, not as it comes.
  for (const s of Object.keys(CONTENT.statuses)) if (!CONTENT.statuses[s]?.tags.includes('need')) event('statusOn', { status: s }, `statusOn ${s}`);
}

/** The browser that plays the sounds; none on some machines, and then all but the sounds is judged there (never on GitHub). */
const browser = async () => {
  try {
    const req = createRequire(import.meta.url);
    return await req(req.resolve('playwright', { paths: [process.cwd(), execSync('npm root -g').toString().trim()] })).chromium.launch({ channel: 'chromium' });
  } catch (e) {
    if (process.env.CI || learn) throw e;
    console.log(`${sounds.length} sounds NOT judged: no browser here (GitHub judges them with the pull request)`);
    return null;
  }
};
const b = sounds.length ? await browser() : null;
if (b) {
  const record = async (p: Page, ask: Ask, secs: number, take = 0): Promise<Heard> => {
    const raw = Buffer.from(await p.evaluate(`hearIt(${JSON.stringify(ask)}, ${JSON.stringify(events)}, ${secs}, ${take})`), 'base64');
    const s = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const side = (c: number): Float32Array => Float32Array.from({ length: s.length / 2 }, (_, i) => (s[i * 2 + c] as number) / 8192);
    return measure(side(0), side(1));
  };
  const open = async (): Promise<Page> => { const p = await b.newPage(); await p.goto('about:blank'); await p.addScriptTag({ path: process.env.PAGE ?? '' }); return p; };
  const pages = await Promise.all([open(), open(), open(), open()]);
  const bed = await record(pages[0] as Page, { name: 'world', opts: {} }, 4);
  const heard: { h: Heard; again?: Heard; bad: string[]; numbers: string }[] = [];
  let next = 0;
  await Promise.all(pages.map(async (p) => {
    for (let i = next++; i < sounds.length; i = next++) {
      const s = sounds[i] as (typeof sounds)[number];
      const secs = Number(s.ask.opts.secs ?? HEARD[s.ask.name] ?? 1.6);
      const quiet = (h: Heard): boolean => judgeSound(h, bed).bad.includes('makes no sound');
      const t0 = performance.now();
      try {
        let h = await record(p, s.ask, secs);
        if (quiet(h) && !s.ask.opts.who && events.includes(s.ask.name)) h = await record(p, { ...s.ask, opts: { ...s.ask.opts, who: 'villager' } }, secs);
        // Some sounds are only played now and then: silent four times over is silent.
        for (let t = 2; t < 5 && quiet(h) && events.includes(s.ask.name); t++) h = await record(p, s.ask, secs, t);
        heard[i] = { h, ...(s.pair ? { again: await record(p, s.ask, secs, 1) } : {}), ...judgeSound(h, s.ask.name === 'world' ? null : bed, learn ? 1.3 : 1) };
      } catch (e) {
        const why = String(e instanceof Error ? e.message : e).split('\n')[0] ?? '';
        say(s.label, ['breaks'], why);
        if (whole) console.log(`${s.label}: ${why}`);
      }
      if (process.env.TIMES) console.log(`${(performance.now() - t0).toFixed(0)} ms ${s.label}`);
    }
  }));
  await b.close();
  sounds.forEach((s, i) => {
    const a = heard[i];
    if (!a) return;
    if (a.again) {
      const own = unlikeSound(a.h, a.again);
      let best: [string, number] = ['', own * (learn ? 0.8 : 0.6)];
      sounds.forEach((o, j) => {
        const f = heard[j];
        const d = f?.again && j !== i && !f.bad.includes('makes no sound') && !a.bad.includes('makes no sound') ? unlikeSound(a.h, f.h) : 99;
        if (d < best[1]) best = [o.label.split(' ')[1] ?? '', d];
      });
      if (best[0]) a.bad.push(`sounds like ${best[0]}`);
    }
    say(s.label, a.bad, a.numbers);
  });
}

// Every way with a sword; the others, which share its paths, by a cut, a chop and a stab.
if (whole) for (const [form, move] of [...viewAsks(['sword', 'bow'], []), ...viewAsks(VIEW_FORMS.filter((f) => f !== 'sword' && f !== 'bow'), ['left', 'overhead', 'thrust', 'upRight'])]) {
  const v = judgeView(filmView(form, move));
  say(`view ${form} ${move}`, v.bad, v.numbers);
}

if (whole) for (const name of Object.keys(DEED_SCENES)) for (const weapon of [null, 'gear:sword:iron:common']) {
  const v = judgeDeed(filmDeed(name, { weapon }));
  say(`deed ${name}${weapon ? ' armed' : ''}`, v.bad, v.numbers);
}

if (whole) for (const spell of castAsks()) {
  const v = judgeCast(filmCast(spell));
  say(`cast ${spell}`, v.bad, v.numbers);
}

if (whole) {
  const found = [...fails].flatMap(([n, b]) => [...b].map((x) => `${n}: ${x}`)).sort();
  const listed = fs.readFileSync(KNOWN, 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const fine = listed.filter((l) => l.startsWith('~ ')).map((l) => l.slice(2));
  if (learn) {
    const todo = found.filter((f) => !fine.includes(f));
    fs.writeFileSync(KNOWN, `# What the art and sound judge finds today (npm run judge learn rewrites it). ~ = looked at and right as it is; the rest are worth fixing.\n${[...fine.map((f) => `~ ${f}`), ...todo].join('\n')}\n`);
    console.log(`${todo.length} to fix, ${fine.length} right as they are: ${KNOWN}`);
  } else {
    const known = new Set([...fine, ...listed.filter((l) => !l.startsWith('~ '))]);
    // Told apart by what fails, not by what it is mistaken for: that may change with any new neighbour.
    const plain = (f: string): string => f.replace(/(looks|sounds) like .*/, '$1 like another');
    const old = new Set([...known].map(plain));
    const fresh = found.filter((f) => !old.has(plain(f)));
    for (const f of fresh) console.log(`FAIL ${f}`);
    console.log(`${b ? 'art and sound' : 'art'}: ${fresh.length ? `${fresh.length} new failures (fix them, or npm run judge <name> for the numbers)` : 'nothing new fails'}; ${listed.length - fine.length} old ones to fix are in ${KNOWN}`);
    process.exit(fresh.length ? 1 : 0);
  }
}
process.exit(0);
