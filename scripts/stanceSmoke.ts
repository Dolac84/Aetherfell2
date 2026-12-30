// HOW PEOPLE STAND WITH YOU: whatever a person feels, knows, wants settled or has heard, they answer, follow, fight and refuse as one person; a hand who saw murder stops, says so to your face, and stays or goes by what you answer; kin speak for you to a rival; each traveller has their own standing; kept in the save; on the ground and on a 3D floor
import { check, failures, world, CUBE, STONE } from './matterKit';
import { arena } from './smokeKit';
import { CONTENT, looksOf } from '../src/content';
import { Simulation } from '../src/sim';
import { serialize } from '../src/sim/persistence';
import { bookHere } from '../src/sim/homes';
import { markScore, heatOf, know } from '../src/sim/scoreMarks';
import { speakTo } from '../src/sim/scenes';
import { asked, feels, regard, stanceOf, standing } from '../src/sim/stances';
import { partyOptions } from '../src/sim/social/party';
import type { AskId, DialogueOption, Entity, HandStage, News, SimContext, SimEvent } from '../src/types';
import { addItem, bagOf, emptyInput } from '../src/types';

const S = CONTENT.stances;
const FOLK = CONTENT.rules.factions.folk;
const COIN = CONTENT.rules.currency;
let seq = 1;

class Town {
  heard: SimEvent[] = [];
  seats = 0;
  ctx: SimContext;
  sides: SimContext['state']['factions'];
  from: { x: number; y: number; z: number; cells: boolean };
  constructor(public sim: Simulation, public me: Entity, cells: boolean) {
    this.from = { x: me.pos.x, y: me.pos.y, z: me.z, cells };
    this.sides = structuredClone(sim.state.factions);
    this.ctx = (sim as unknown as { ctx: SimContext }).ctx;
  }
  step(n = 1, input: Record<string, unknown> = {}, until?: () => boolean): boolean {
    for (let i = 0; i < n; i++) {
      for (const playerId of Object.keys(this.sim.state.players)) this.sim.enqueue({ type: 'input', playerId, input: { ...emptyInput(++seq, 0), ...(playerId === 'local' ? input : {}) } });
      this.heard.push(...this.sim.step());
      for (const o of [...this.sim.state.entities.values()]) if (o.ai && !o.npc && !o.player && !o.called) this.sim.state.entities.delete(o.id);
      if (until?.()) return true;
    }
    return !until;
  }
  folk(name: string, x: number, y = 0, more: Record<string, unknown> = {}): Entity {
    const { me } = this;
    return this.ctx.spawn('villager', me.pos.x + x, me.pos.y + y, { z: me.z, prevZ: me.z, npc: { name, role: 'farmer', home: { x: me.pos.x + x, y: me.pos.y + y }, haunts: {}, locationId: 0, questId: null, stock: [], seat: 200 + ++this.seats, ...more } });
  }
  open(e: Entity): DialogueOption[] {
    this.me.player!.dialogue = null;
    this.heard = [];
    this.sim.state.queues.use.push({ player: this.me.id, tileX: 0, tileY: 0, z: 0, entity: e.id });
    this.step();
    return this.sim.state.entities.get(this.me.id)?.player?.dialogue?.options ?? [];
  }
  pick(test: (o: DialogueOption) => boolean): void {
    this.step(9);
    this.step(1, { choice: this.me.player?.dialogue?.options.findIndex(test) ?? -1 });
    this.step(2);
  }
  /** Off this many tiles from where it began, feet on whatever is there. */
  go(x: number): void {
    const { me, sim, from } = this;
    [me.pos.x, me.pos.y] = [from.x + x, from.y];
    me.z = me.prevZ = from.cells ? from.z : sim.tiles.ground(Math.floor(me.pos.x), Math.floor(me.pos.y)) + 0.1;
  }
  hire(e: Entity): void {
    [e.pos.x, e.pos.y] = [this.me.pos.x + 1.4, this.me.pos.y];
    this.open(e);
    this.pick((o) => o.action === 'hire');
  }
  kill(v: Entity): void {
    this.sim.state.queues.effects.push({ target: { kind: 'entity', id: v.id }, effects: [{ type: 'damage', amount: 900, kind: 'cut' }], source: this.me.id, from: null } as never);
    this.step(2);
  }
  said = (e: Entity): string[] => this.heard.flatMap((x) => (x.type === 'say' && x.speaker === e.id ? [x.text] : []));
  /** Everyone gone, and nobody the wiser. */
  clear(): void {
    this.me.player!.dialogue = null;
    delete this.me.player!.scene;
    this.me.player!.scenes = {};
    this.me.player!.rivals = {};
    this.sim.state.factions = structuredClone(this.sides);
    for (const b of Object.values(this.sim.state.ledger?.books ?? {})) [b.standing, b.wanted] = [{}, {}];
    for (const e of [...this.sim.state.entities.values()]) if (e.actor && !e.player) this.sim.state.entities.delete(e.id);
    this.step(2);
  }
}

for (const cells of [false, true]) {
  const at = cells ? ' on a 3D floor' : '';
  const { sim, me } = world(4242);
  arena(sim, me);
  if (cells) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  sim.state.weather.time = 0.5;
  const g = new Town(sim, me, cells);
  const { ctx } = g;
  const book = bookHere(sim.state, CONTENT, sim.state.locations[0]!);
  addItem(bagOf(me), COIN, 5000);
  g.step(5);
  const far = (e: Entity): number => Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y);
  const near = (e: Entity): void => void ([e.pos.x, e.pos.y] = [me.pos.x + 2, me.pos.y]);

  // Someone who watched you kill says no, and says why.
  const seer = g.folk('Orla', 4, 1);
  g.kill(g.folk('Bram', 3));
  g.hire(seer);
  const no = me.player?.dialogue?.text ?? g.said(seer).join(' ');
  check(`whoever saw you kill will not be hired, and names the dead${at}`, seer.faction !== me.faction && no.includes('Bram'), `${stanceOf(ctx, seer, me)} "${no}"`);
  g.clear();

  // The one you hired saw it.
  const crossed = (name: string): Entity => {
    const h = g.folk(name, 1.4);
    g.hire(h);
    if (h.bond?.to !== 'local') check(`${name} joins${at}`, false, `${me.player?.dialogue?.text} feels ${feels(ctx, h, me)} regard ${regard(ctx, h, me)} ${JSON.stringify(looksOf(CONTENT, me))}`);
    me.player!.dialogue = null;
    return h;
  };
  let tess = crossed('Tess');
  check(`a hired hand is easy with you and follows${at}`, stanceOf(ctx, tess, me) === 'sworn' && standing(ctx, tess, me).mood === 'loyal');
  g.heard = [];
  g.kill(g.folk('Cole', 3));
  check(`murder in front of a new hand stops them following, and you are told${at}`, tess.bond?.stage === 'torn' && g.heard.some((e) => e.type === 'journal' && e.moment === 'torn' && e.text.includes('Cole')), `${tess.ai?.feels?.[me.id]} ${JSON.stringify(tess.bond)}`);
  check(`they come up and have it out with you${at}`, g.step(200, {}, () => me.player?.scene?.kind === 'reckoning') && me.player?.dialogue?.speaker === tess.id && far(tess) < 5, `${far(tess)} ${me.player?.scene?.kind}`);
  g.pick((o) => o.arg === 'vow');
  check(`your word brings them back, still shaken${at}`, tess.bond?.stage === 'shaken' && tess.bond.vow !== undefined && !me.player?.scene, JSON.stringify(tess.bond));
  g.go(-14);
  g.step(160);
  check(`and they follow again${at}`, far(tess) < 9, String(far(tess)));
  g.kill(g.folk('Dorn', 3));
  g.step(21);
  const s = tess.scores?.[0];
  check(`a broken promise ends it there: they go, with a score to settle, and are no longer yours${at}`, !tess.bond && tess.faction === FOLK && !tess.npc?.hired && !!s && heatOf(ctx, tess, s) > 0 && stanceOf(ctx, tess, me) === 'rival', `${tess.faction} ${JSON.stringify(tess.bond)} ${JSON.stringify(tess.scores)}`);
  g.hire(tess);
  check(`and cannot be hired back${at}`, tess.faction !== me.faction);
  g.go(0);
  g.clear();

  // Left waiting for an answer that never comes; beaten into line; let go kindly.
  tess = crossed('Una');
  tess.ai!.feels![me.id] = -0.1;
  tess.bond!.why = { id: 'theft' };
  tess.bond!.stage = 'torn';
  tess.bond!.torn = sim.state.tick;
  tess.bond!.said = true;
  g.go(-18);
  g.step(120);
  check(`one who has stopped does not come along${at}`, far(tess) > 12, String(far(tess)));
  g.step(S.hands.waits);
  check(`nor wait for ever${at}`, !tess.bond && tess.faction !== me.faction);
  g.go(0);
  g.clear();
  tess = crossed('Wyn');
  tess.ai!.feels![me.id] = -0.1;
  tess.bond!.stage = 'torn';
  tess.bond!.torn = sim.state.tick;
  tess.maxHp = tess.hp = 1;
  near(tess);
  g.open(tess);
  g.pick((o) => o.arg === 'obey');
  check(`threatened, a weaker one walks on, cowed${at}`, stanceOf(ctx, tess, me) === 'cowed' && !!standing(ctx, tess, me).follows && !standing(ctx, tess, me).fights, JSON.stringify(tess.bond));
  sim.state.weather.time = 0.02;
  tess.bond!.torn = sim.state.tick - S.hands.slips - 1;
  g.go(-16);
  g.step(21);
  check(`and slips off one night${at}`, !tess.bond && tess.scores?.[0]?.marks.at(-1)?.what === 'cowed', JSON.stringify(tess.bond ?? tess.scores));
  sim.state.weather.time = 0.5;
  g.go(0);
  g.clear();
  tess = crossed('Ivo');
  tess.ai!.feels![me.id] = 0.05;
  tess.bond!.stage = 'shaken';
  near(tess);
  g.open(tess);
  g.pick((o) => o.action === 'reckon');
  g.pick((o) => o.arg === 'free');
  check(`let go kindly, they part as friends${at}`, !tess.bond && !tess.scores?.length && standing(ctx, tess, me).trust >= S.asks.hire.trust, `${stanceOf(ctx, tess, me)} ${tess.ai?.feels?.[me.id]}`);
  g.clear();

  // Everything at once: no mix of feeling, deeds, town, score and bond may contradict itself.
  const deeds: Record<string, News[]> = { none: [], theft: [], murder: [], child: [] };
  const deed = (did: string, whom: number): News => ({ did, doer: me.id, doerName: 'Tester', whom, whomName: 'Nell', whomSide: FOLK, place: 'here', day: sim.state.weather.day });
  deeds['theft'] = [deed('pilfered', 9001)];
  deeds['murder'] = [deed('killed', 9002)];
  deeds['child'] = [deed('childKilled', 9003)];
  const wrong = new Map<string, string>();
  let tried = 0;
  const p = g.folk('Mabel', 1.4);
  const stages: (HandStage | null)[] = [null, 'sworn', 'shaken', 'torn', 'cowed'];
  for (const stage of stages) for (const [kind, news] of Object.entries(deeds)) for (const town of [-0.8, 0, 0.6]) for (const score of ['none', 'open', 'settled']) {
    let last = -1;
    for (const f of [-1, -0.6, -0.46, -0.3, -0.2, 0, 0.1, 0.3, 0.6, 1]) {
      tried++;
      const what = `${stage ?? 'free'} feels ${f}, ${kind}, town ${town}, score ${score}`;
      const bad = (rule: string, no: boolean): void => {
        if (no && !wrong.has(rule)) wrong.set(rule, what);
      };
      p.ai!.feels = { [me.id]: f };
      p.ai!.news = news;
      book.standing['Tester'] = town;
      delete p.scores;
      if (score !== 'none') p.scores = [{ with: 'Tester', marks: [{ what: 'unpaid', tick: 0, day: 0, place: 'here' }], ...(score === 'settled' ? { settled: true as const } : {}) }];
      if (stage) p.bond = { to: 'local', from: FOLK, since: 0, stage };
      else delete p.bond;
      p.faction = stage ? me.faction : FOLK;
      const row = standing(ctx, p, me);
      const st = stanceOf(ctx, p, me);
      const yes = (a: AskId): boolean => asked(ctx, p, me, a) === null;
      bad('a hand of yours will talk to you', !!stage && !row.talks);
      bad('who will not talk grants nothing', !row.talks && (['hire', 'letThrough', 'cover', 'word'] as const).some(yes));
      bad('who grants the most grants the least', yes('cover') && !yes('letThrough'));
      bad('who fights for you follows you', !!row.fights && !row.follows);
      bad('who follows is yours', !!row.follows && !stage);
      bad('who fights for you is not cold', !!row.fights && row.trust < S.rows.civil.trust);
      bad('a word that fits', row.trust < 2 && ['friendly', 'warm', 'loyal', 'civil'].includes(row.mood));
      bad('a killer is not hired by those who mind', !stage && (kind === 'murder' || kind === 'child') && f < S.forgive && yes('hire'));
      bad('a child killer is shunned', !stage && kind === 'child' && f < S.forgive && row.talks);
      bad('an open score comes first', !stage && score === 'open' && st !== 'rival');
      bad('who dislikes you deeply shuns you', !stage && f < S.shuns && row.talks);
      bad('hiring is offered only to the free', partyOptions(ctx, p, me).some((o) => o.action === 'hire') !== !stage);
      if (!stage) {
        bad('liking you more never makes them grant less', row.trust < last);
        last = row.trust;
      }
      // A sample of them in the flesh: what they say and do is what they are.
      if (tried % 23 === 0) {
        near(p);
        const opts = g.open(p);
        const hostile = me.player?.dialogue?.mood === 'hostile';
        bad('spoken to, they talk exactly when they should', opts.length > 0 !== (row.talks || hostile));
        bad('nobody turned away is offered hire', !row.talks && opts.some((o) => o.action === 'hire'));
        bad('no murderer to a hand of theirs', !!stage && g.said(p).some((t) => /murderer/.test(t)));
        if (opts.some((o) => o.action === 'hire')) {
          const may = yes('hire');
          g.pick((o) => o.action === 'hire');
          bad('hired exactly when they would', (p.faction === me.faction) !== may);
          delete p.npc?.hired;
        }
        me.player!.dialogue = null;
        delete me.player!.scene;
      }
    }
  }
  check(`no mix of feeling, deeds, town, score and bond contradicts itself${at}`, wrong.size === 0, `${tried} tried ${JSON.stringify([...wrong])}`);
  book.standing = {};
  g.clear();

  // Kin of someone you owe: they will not walk with you, but they may speak for you.
  book.kin = { 101: { given: 'Ada', family: 'Fenn' }, 102: { given: 'Ben', family: 'Fenn', of: [101, 103] } };
  const ada = g.folk('Ada Fenn', 1.4, 0, { seat: 101 });
  const ben = g.folk('Ben Fenn', 9, 3, { seat: 102 });
  for (const what of ['unpaid', 'robbed']) markScore(ctx, ben, me, what);
  know(ctx, me, ben);
  ada.ai!.feels = { [me.id]: 0.6 };
  const hot = heatOf(ctx, ben, ben.scores![0]!);
  g.hire(ada);
  check(`a mother will not walk with her son's enemy${at}`, ada.faction !== me.faction && S.bars.feud.includes(me.player?.dialogue?.text ?? ''), me.player?.dialogue?.text);
  g.open(ada);
  g.pick((o) => o.action === 'word');
  const cool = heatOf(ctx, ben, ben.scores![0]!);
  check(`but carries word to him, and it cools${at}`, hot > S.grave && cool < hot * 0.6 && ben.scores![0]!.marks.at(-1)?.by === 'Ada Fenn', `${hot} -> ${cool} "${me.player?.dialogue?.text}"`);
  check(`once${at}`, !g.open(ada).some((o) => o.action === 'word'));
  // Asked for nothing else, the rival at home still hears you out.
  near(ben);
  if (heatOf(ctx, ben, ben.scores![0]!) >= CONTENT.scores.cold) check(`and he will hear you at his own door${at}`, g.open(ben).some((o) => o.arg === 'pay'), JSON.stringify(me.player?.dialogue?.options));
  g.clear();
  tess = crossed('Joss');
  const foe = g.folk('Kerr', 3, 1);
  markScore(ctx, foe, me, 'robbed');
  foe.scores![0]!.stand = sim.state.tick + 400;
  const before = heatOf(ctx, foe, foe.scores![0]!);
  speakTo(foe, 'rivalMet', me.id);
  g.step(3);
  g.pick((o) => o.arg === 'vouch');
  check(`one who walks with you speaks for you when you meet${at}`, heatOf(ctx, foe, foe.scores![0]!) < before * 0.7 && foe.scores![0]!.marks.at(-1)?.by === 'Joss', JSON.stringify(foe.scores));
  g.clear();

  // Two travellers: each has their own standing.
  tess = crossed('Lark');
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  g.step(2);
  const pal = sim.state.entities.get(sim.state.players['friend'] ?? -1)!;
  pal.pos = { x: me.pos.x + 5, y: me.pos.y };
  pal.z = pal.prevZ = me.z;
  const mine = tess.ai!.feels![me.id]!;
  const dead = g.folk('Moll', 4);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: dead.id }, effects: [{ type: 'damage', amount: 900, kind: 'cut' }], source: pal.id, from: null } as never);
  g.step(2);
  check(`what a friend does is held against the friend, not you${at}`, tess.bond?.stage === 'sworn' && tess.ai!.feels![me.id] === mine && standing(ctx, tess, pal).trust < standing(ctx, tess, me).trust, `${stanceOf(ctx, tess, pal)} ${JSON.stringify(tess.ai?.feels)}`);
  check(`and only whoever they walk with can send them away${at}`, !partyOptions(ctx, tess, pal).some((o) => o.action === 'dismiss') && partyOptions(ctx, tess, me).some((o) => o.action === 'dismiss'));

  // Kept.
  tess.bond!.stage = 'shaken';
  tess.bond!.why = { id: 'killing', whom: 'Moll' };
  const back = Simulation.fromSave(serialize(sim.state));
  const kept = back ? [...back.state.entities.values()].find((e) => e.npc?.name === 'Lark') : undefined;
  check(`kept in the save${at}`, JSON.stringify(kept?.bond) === JSON.stringify(tess.bond), JSON.stringify(kept?.bond));
  // From an older world, with no word of whose they are.
  delete tess.bond;
  g.step(21);
  check(`a hand from an older world knows whose they are${at}`, (tess.bond as Entity['bond'])?.to === 'local');
}

if (failures()) throw new Error(`${failures()} failed`);
