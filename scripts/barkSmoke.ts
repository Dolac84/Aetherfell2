// Barks and news: talkers bark when hurt or their plan changes, keep quiet after, remark on rain only under open sky, pick lines by feeling, and pass on news (ground and 3D cell)
import { CUBE, STONE, check, failures, flatten, gz, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, lineSeconds } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { barkSystem, newsSystem } from '../src/sim/social';
import { lineFor } from '../src/sim/social/barks';
import { reply } from '../src/sim/social/answers';
import { regard } from '../src/sim/stances';
import type { Entity, SimContext, SimEvent } from '../src/types';

const { sim, me } = world();
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const { spawn } = spawner(sim);
const together = { ...CONTENT.talk.together };
const X = 7600;
const Y = 6200; // open ground (a megacity now spreads near 7600,7600)
flatten(sim, X, Y, 20, tileCode('grass'));
me.pos.x = X;
me.pos.y = Y;
(CONTENT.barkRules as { odds: Record<string, number> }).odds = {};
(CONTENT.barkRules as { chance: number }).chance = 1;
const folk = (x: number, y: number): Entity => spawn('villager', x, y, { npc: { name: 'Tess', role: 'farmer', home: { x, y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
/** Runs the bark system once over these events; returns what was said. */
const barks = (heard: SimEvent[]): { speaker: number; text: string }[] => {
  const said: { speaker: number; text: string }[] = [];
  barkSystem({ ...ctx, heard, emit: (e: SimEvent) => (e.type === 'say' ? said.push(e) : undefined) } as SimContext);
  return said;
};
const lines = (moment: string): readonly string[] => CONTENT.barks.folk?.[moment] ?? [];

// ---- Hurt, on the ground: a line from the folk 'hurt' list; struck again at once, they keep quiet. ----
const tess = folk(X + 2, Y);
const blow = (t: Entity): SimEvent => ({ type: 'hit', target: t.id, source: me.id, damage: 3, blocked: false, parried: false, x: t.pos.x, y: t.pos.y, z: t.z } as SimEvent);
let said = barks([blow(tess)]);
check('a villager hit on the ground cries a hurt line', said.length === 1 && lines('hurt').includes(said[0]?.text ?? ''), JSON.stringify(said));
check('struck again at once they keep quiet', barks([blow(tess)]).length === 0);

// ---- A plan change is spoken: the brain turns to panic. ----
s.tick += 400;
tess.ai!.bark = { at: -1e9, doing: 'routine', place: '', follower: false, loot: -1, greet: s.tick };
tess.ai!.doing = 'panic';
while ((s.tick + tess.id) % 20 !== 0) s.tick++;
said = barks([]);
check('a change of plan (panic) is barked', said.some((l) => lines('do.panic').includes(l.text)), JSON.stringify(said));

// ---- Rain: remarked on under open sky, not under a 3D cell roof. ----
s.tick += 400;
const dry = folk(X - 4, Y + 4);
const z0 = Math.floor(Math.max(dry.z, gz(sim, X - 4, Y + 4))) + 3;
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) s.volume.set(X - 4 + dx, Y + 4 + dy, z0, CUBE, STONE);
const rain: SimEvent = { type: 'rain', x: X, y: Y };
for (const e of s.entities.values()) if (e.ai && e !== dry) s.entities.delete(e.id);
run(sim, 1); // files everyone in the spatial hash
dry.pos.x = X - 4;
dry.pos.y = Y + 4;
said = barks([rain]);
check('nobody under a 3D cell roof remarks on the rain', said.length === 0, JSON.stringify(said));
const wet = folk(X + 4, Y - 4);
s.tick += 400;
run(sim, 1);
said = barks([rain]);
check('a villager under open sky remarks on the rain', said.length === 1 && said[0]?.speaker === wet.id && lines('rain').includes(said[0]?.text ?? ''), JSON.stringify(said));

// ---- Watching a neighbour beaten: a friend's line, not the plain one. ----
s.tick += 400;
const victim = folk(X + 1, Y + 1);
folk(X + 2, Y + 2);
run(sim, 1);
said = barks([blow(victim)]);
check('a neighbour seeing a friend hurt speaks up for them', said.some((l) => lines('sawHurt.friend').some((t) => l.text === t.replace('{who}', 'Tess'))), JSON.stringify(said));

// ---- News: a witness remembers a killing and tells it, asked in conversation, to someone it meets, who then likes the killer less. ----
Object.assign(CONTENT.talk.together, { chance: 1, topics: { rumour: 1 }, turns: 2, close: 0, again: 0 });
const told: { speaker: number; text: string }[] = [];
const news = (): void => newsSystem({ ...ctx, heard: [], emit: (e: SimEvent) => (e.type === 'say' ? told.push(e) : undefined) } as SimContext);
const gossipAt = (where: string, x: number, y: number, z: number): void => {
  const dead = folk(x, y);
  const seer = folk(x + 1, y);
  const far = folk(x + 60, y);
  for (const e of [dead, seer, far]) e.z = z;
  run(sim, 1);
  s.queues.kills.push({ killer: me.id, def: dead.def, victim: dead.id });
  news();
  s.queues.kills.length = 0;
  check(`${where}: a witness remembers the killing`, seer.ai!.news?.some((n) => n.did === 'killed' && n.doer === me.id) === true, JSON.stringify(seer.ai!.news));
  check(`${where}: someone far away knows nothing of it`, !far.ai!.news?.length);
  seer.pos.x = far.pos.x + 1;
  me.pos.x = far.pos.x + 5;
  me.pos.y = far.pos.y;
  run(sim, 1);
  seer.ai!.bark = undefined;
  s.tick += 400;
  const before = far.ai!.feels?.[me.id] ?? 0.2;
  told.length = 0;
  for (let k = 0; k < 600 && !far.ai!.news?.length; k++) {
    s.tick++;
    news();
  }
  check(`${where}: the news is passed on when they meet`, far.ai!.news?.some((n) => n.did === 'killed' && n.doer === me.id) === true, JSON.stringify(far.ai!.news));
  check(`${where}: the listener now likes the killer less`, (far.ai!.feels?.[me.id] ?? 0.2) < before - 0.2, String(far.ai!.feels?.[me.id]));
  check(`${where}: the teller says it aloud`, told.some((l) => l.speaker === seer.id && l.text.includes(me.player!.name)), JSON.stringify(told));
  check(`${where}: the one who heard it asked first, aloud`, told.some((l) => l.speaker === far.id), JSON.stringify(told));
  check(`${where}: standing close, you overhear it in your journal`, s.journal.some((j) => j.text.startsWith('Overheard')), JSON.stringify(s.journal.slice(-2)));
};
me.pos.x = X + 30;
gossipAt('ground', X + 10, Y + 10, gz(sim, X + 10, Y + 10));
const roofZ = Math.floor(gz(sim, X - 20, Y - 20)) + 4;
for (let dx = -2; dx <= 62; dx++) for (let dy = -2; dy <= 2; dy++) s.volume.set(X - 20 + dx, Y - 20 + dy, roofZ, CUBE, STONE);
me.pos.y = Y - 20;
me.pos.x = X + 10;
gossipAt('3D cell roof', X - 20, Y - 20, roofZ + 1);

// ---- Folk trade and a whole conversation: hello, a hungry buyer asks for bread, the seller names a price, they pay, goodbye. ----
Object.assign(CONTENT.talk.together, { topics: { trade: 1 }, turns: 1 });
const tradeAt = (where: string, x: number, y: number, z: number): void => {
  const buyer = folk(x, y);
  const seller = folk(x + 1, y);
  for (const e of [buyer, seller]) e.z = z;
  buyer.npc!.name = 'Bram';
  buyer.actor!.inventory = [{ id: 'coin', count: 40 }];
  buyer.actor!.sheet.needs = { ...buyer.actor!.sheet.needs, hunger: 0.95 };
  seller.actor!.inventory = [{ id: 'bread', count: 3 }];
  seller.actor!.sheet.needs = { ...seller.actor!.sheet.needs, hunger: 0 };
  me.pos.x = x + 3;
  me.pos.y = y;
  run(sim, 1);
  if (buyer.ai) buyer.ai.chat = { with: seller.id, lead: true, part: 'hello', next: s.tick, topics: [] };
  if (seller.ai) seller.ai.chat = { with: buyer.id, lead: false, part: 'hello', next: s.tick, topics: [] };
  told.length = 0;
  for (let k = 0; k < 800 && buyer.ai!.chat; k++) {
    s.tick++;
    news();
  }
  const has = (e: Entity, id: string): number => e.actor!.inventory.filter((st) => st.id === id).reduce((n, st) => n + st.count, 0);
  const ours = told.filter((l) => l.speaker === buyer.id || l.speaker === seller.id);
  const said = ours.map((l) => l.text);
  check(`${where}: folk buy what they need from each other`, has(buyer, 'bread') === 1 && has(seller, 'coin') > 0 && has(buyer, 'coin') < 40, JSON.stringify(said));
  check(`${where}: the talk opens with hello and closes with goodbye`, ours[0]?.speaker === buyer.id && ours[1]?.speaker === seller.id && said.length >= 7 && ours[said.length - 1]?.speaker !== ours[said.length - 2]?.speaker, JSON.stringify(said));
  check(`${where}: the seller answers the ask with a price, and the buyer pays`, CONTENT.talk.trade.folk.price.some((t) => said[3]?.startsWith(t.split('{')[0] ?? '')) && ours[3]?.speaker === seller.id && lines('react.trade>price').includes(said[4] ?? ''), JSON.stringify(said));
};
tradeAt('ground', X + 10, Y + 14, gz(sim, X + 10, Y + 14));
tradeAt('3D cell roof', X + 10, Y - 20, roofZ + 1);

// ---- Taking turns: nobody speaks before the other has finished, whatever the length of the line; and words answer the words before them. ----
Object.assign(CONTENT.talk.together, together, { turns: 4 });
const talkAt = (where: string, x: number, y: number, z: number): void => {
  me.pos.x = x + 3;
  me.pos.y = y;
  let cut = 0;
  let longest = 0;
  let astray = '';
  let hands = 0;
  let lines = 0;
  for (let k = 0; k < 40; k++) {
    const [a, b] = [folk(x, y), folk(x + 1, y)];
    a.npc!.name = 'Bram';
    b.npc!.role = 'smith';
    for (const e of [a, b]) e.z = z;
    a.actor!.sheet.needs = { hunger: k % 3 === 0 ? 0.9 : 0, rest: k % 3 === 1 ? 0.9 : 0 };
    s.tick += 2000;
    run(sim, 1);
    delete a.actor!.act;
    a.ai!.chat = { with: b.id, lead: true, part: 'hello', next: s.tick, topics: [] };
    b.ai!.chat = { with: a.id, lead: false, part: 'hello', next: s.tick, topics: [] };
    let done = 0;
    let wants: string | undefined;
    for (let t = 0; t < 3000 && a.ai!.chat; t++) {
      s.tick++;
      a.ai!.doing = b.ai!.doing = 'wander';
      told.length = 0;
      news();
      const l = told.find((q) => q.speaker === a.id || q.speaker === b.id);
      if (!l) continue;
      const by = l.speaker === a.id ? a : b;
      lines++;
      if (s.tick < done) cut++;
      if (by.actor!.act?.stance === 'talk') hands++;
      // What the last line called for is what comes back.
      const answers = wants ? Object.entries(CONTENT.barks.folk ?? {}).filter(([m]) => m.split('.').some((p) => p.endsWith(`>${wants}`))).flatMap(([, v]) => v) : [];
      if (answers.length && !answers.some((r) => new RegExp(`^${r.split('|')[0]!.replace(/[.?!]/g, '\\$&').replace(/\{\w+\}/g, '.+')}$`).test(l.text))) astray ||= `${wants}: ${l.text}`;
      wants = a.ai!.chat?.part === 'over' ? undefined : a.ai!.chat?.cue;
      if (wants === 'source') wants = undefined;
      const secs = lineSeconds(CONTENT.things[by.def]?.speech?.voice, by.id, l.text);
      longest = Math.max(longest, secs);
      done = s.tick + secs * 20;
    }
    for (const e of [a, b]) s.entities.delete(e.id);
  }
  check(`${where}: each waits for the other to finish speaking`, cut === 0 && lines > 200 && longest > 3, `${cut} of ${lines} cut in, longest ${longest.toFixed(1)} s`);
  check(`${where}: a line that calls for an answer gets that answer`, astray === '', astray);
  check(`${where}: whoever speaks talks with their hands`, hands > lines * 0.95, `${hands} of ${lines}`);
};
talkAt('ground', X + 10, Y + 14, gz(sim, X + 10, Y + 14));
talkAt('3D cell roof', X + 10, Y - 20, roofZ + 1);
for (const [set, all] of Object.entries(CONTENT.barks)) {
  const cues = Object.values(all).flat().flatMap((l) => l.split('|').slice(1)).filter((c) => c !== 'source');
  const deaf = cues.filter((c) => !Object.keys(all).some((m) => m.includes(`>${c}`)));
  check(`${set}: every line that calls for an answer has one`, deaf.length === 0, deaf.join(', '));
}

// ---- A crowd takes turns: many talkers close together voice a few lines at a time and do not echo each other. ----
const crowd = (where: string, x: number, y: number, z: number): void => {
  me.pos.x = x;
  me.pos.y = y + 3;
  me.z = me.prevZ = z;
  const ids = new Set<number>();
  for (let i = 0; i < 14; i++) {
    const f = folk(x - 5 + (i % 7) * 1.5, y + (i < 7 ? -1 : 1));
    f.z = f.prevZ = z;
    ids.add(f.id);
  }
  const said: { tick: number; text: string }[] = [];
  // Only chatter is measured: a wild beast that wanders up from the herds would start a fight and its shouts.
  const tame = (): void => {
    // (Beasts of every side: a herd's boar is a 'sounder', not the default wild side.)
    for (const o of [...s.entities.values()]) if (o.actor && !o.player && !o.npc && !ids.has(o.id) && Math.hypot(o.pos.x - x, o.pos.y - y) < 80) s.entities.delete(o.id);
  };
  for (let t = 0; t < 20 * 60; t++) {
    tame();
    for (const ev of run(sim, 1)) if (ev.type === 'say' && ids.has(ev.speaker)) said.push({ tick: s.tick, text: ev.text });
  }
  const A = CONTENT.barkRules.airtime;
  const most = Math.max(0, ...said.map((a) => said.filter((b) => b.tick >= a.tick && b.tick < a.tick + A.secs * 20).length));
  const again = said.filter((a, i) => said.slice(0, i).some((b) => b.text === a.text && a.tick - b.tick < CONTENT.barkRules.again * 20)).length;
  check(`${where}: a crowd of 14 voices a few lines at a time`, said.length > 3 && most <= A.lines + 1, `${said.length} lines in a minute, at most ${most} in ${A.secs} s`);
  check(`${where}: and the same line is seldom heard twice in a row of minutes`, again <= said.length * 0.25, `${again} of ${said.length} said again`);
  for (const id of ids) s.entities.delete(id);
};
crowd('ground', X - 4, Y + 10, gz(sim, X - 4, Y + 10));
crowd('3D cell roof', X + 26, Y - 20, roofZ + 1);

// ---- Charisma and personal colour: a hungry person talks of food; a reserved one warms to a charming traveller. ----
const hungry = folk(X + 3, Y + 3);
hungry.actor!.sheet.needs = { hunger: 1 };
const idles: string[] = [];
for (let k = 0; k < 40; k++) {
  s.tick++;
  idles.push(lineFor(ctx, hungry, 'idle') ?? '');
}
check('a hungry person often idles about food', idles.some((l) => lines('idle.hunger').includes(l)), idles.slice(0, 5).join('|'));
const shy = folk(X + 4, Y + 4);
(shy.ai!.feels ??= {})[me.id] = -0.1;
me.actor!.sheet.skills.charisma.level = 1;
const low = regard(ctx, shy, me);
const coldSelf = reply(ctx, shy, me, { label: '', action: 'self' }, 0.3).text;
me.actor!.sheet.skills.charisma.level = 20;
check('charisma raises how kindly they take you', regard(ctx, shy, me) > low + 0.5, `${low} -> ${regard(ctx, shy, me)}`);
check('cold, they turn personal questions away', CONTENT.talk.tone.no.includes(coldSelf), coldSelf);
check('charmed, they talk about themselves', !CONTENT.talk.tone.no.includes(reply(ctx, shy, me, { label: '', action: 'self' }, 0.3).text));
const xp = me.actor!.sheet.skills.charisma.xp;
reply(ctx, shy, me, { label: '', action: 'opinion' }, 0.3);
check('talking alone teaches no charisma: it grows by dealing with folk', me.actor!.sheet.skills.charisma.xp === xp);

console.log(failures() === 0 ? 'barkSmoke: all passed' : `barkSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
