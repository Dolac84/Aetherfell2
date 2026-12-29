// WORDS THAT STOP A FIGHT: a robber's price, a plea, a rival made and met again hold the world still till they are answered, and what is answered really happens; a friend near is held too, one far off is not; folk run only when they could get away, and bind their wounds; on the ground and on a 3D floor
import { check, failures, world } from './siteKit';
import { CONTENT } from '../src/content';
import { addItem, bagOf, countItem, emptyInput } from '../src/types';
import type { DialogueOption, Entity, SceneKind, SimContext, SimEvent } from '../src/types';
import type { Simulation } from '../src/sim';
import { act } from '../src/sim/acting';
import { surrender } from '../src/sim/surrender';
import { bookHere } from '../src/sim/homes';
import { speakTo } from '../src/sim/scenes';
import { markScore } from '../src/sim/scoreMarks';
import { CUBE, STONE } from './matterKit';

const S = CONTENT.scenes;
const COIN = CONTENT.rules.currency;
let seq = 1;

class Stage {
  readonly heard: SimEvent[] = [];
  readonly ctx: SimContext;
  constructor(readonly sim: Simulation, readonly me: Entity) {
    this.ctx = (sim as unknown as { ctx: SimContext }).ctx;
  }
  step(n = 1, input: Record<string, unknown> = {}, until?: () => boolean): boolean {
    for (let i = 0; i < n; i++) {
      for (const playerId of Object.keys(this.sim.state.players)) this.sim.enqueue({ type: 'input', playerId, input: { ...emptyInput(++seq, 0), ...(playerId === 'local' ? input : {}) } });
      this.heard.push(...this.sim.step());
      if (until?.()) return true;
    }
    return !until;
  }
  /** Until a moment of this kind is on. */
  scene(kind: SceneKind, ticks = 300): boolean {
    return this.step(ticks, {}, () => this.me.player?.scene?.kind === kind);
  }
  answer(test: (o: DialogueOption) => boolean): void {
    this.step(10);
    this.step(1, { choice: this.me.player?.dialogue?.options.findIndex(test) ?? -1 });
    this.step(2);
  }
  clear(): void {
    for (const e of [...this.sim.state.entities.values()]) if (e.actor && !e.player) this.sim.state.entities.delete(e.id);
    this.me.hp = this.me.maxHp;
    this.me.status = {};
    this.me.pos = { ...this.spot };
    this.me.z = this.me.prevZ = this.high;
    this.step(2);
  }
  spot = { x: 0, y: 0 };
  high = 0;
  foe(d: number, dy = 0): Entity {
    const e = this.ctx.spawn('raider', this.spot.x + d, this.spot.y + dy, { z: this.high, prevZ: this.high });
    e.ai!.feels = { [this.me.id]: -1 };
    return e;
  }
}

function play(where: string, cells: boolean): void {
  const { sim, me } = world(4242);
  const g = new Stage(sim, me);
  g.step(20);
  let [x, y] = [Math.floor(me.pos.x), Math.floor(me.pos.y)];
  // Open, level, dry ground to stand on.
  for (let r = 0; r < 200; r++) {
    const [nx, ny] = [x + (r % 20) * 6, y + Math.floor(r / 20) * 6];
    let ok = true;
    for (let i = -8; i <= 8 && ok; i += 2) for (let j = -8; j <= 8; j += 2) if (sim.tiles.depth(nx + i, ny + j) > 0 || Math.abs(sim.tiles.ground(nx + i, ny + j) - sim.tiles.ground(nx, ny)) > 0.6) ok = false;
    if (ok) {
      [x, y] = [nx, ny];
      break;
    }
  }
  g.spot = { x: x + 0.5, y: y + 0.5 };
  g.high = sim.tiles.ground(x, y);
  if (cells) {
    g.high = Math.ceil(g.high) + 3;
    for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) sim.state.volume.set(x + i, y + j, g.high - 1, CUBE, STONE);
  }
  g.clear();
  g.step(5);
  check(`${where}: standing where the check is played`, Math.abs(me.z - g.high) < 0.7, `${me.z} ${g.high}`);

  // A price named instead of a blow.
  addItem(bagOf(me), COIN, 40);
  let lead: Entity | undefined;
  for (let i = 0; i < 8 && !lead; i++) {
    g.clear();
    g.foe(7);
    g.foe(8, 2);
    if (g.scene('holdUp')) lead = sim.state.entities.get(me.player?.scene?.speaker ?? -1);
  }
  check(`${where}: robbers walk up and name a price`, !!lead && Math.hypot(lead.pos.x - me.pos.x, lead.pos.y - me.pos.y) < 6 && g.heard.some((e) => e.type === 'scene' && e.kind === 'holdUp'));
  if (lead) {
    const at = JSON.stringify([...sim.state.entities.values()].filter((e) => e.actor).map((e) => [e.id, e.pos, e.hp]));
    const tick = sim.state.tick;
    const time = sim.state.weather.time;
    g.step(30, { forward: 1, attack: true });
    check(`${where}: the world stands still while they talk, though its clock ticks for friends`, sim.state.tick === tick + 30 && sim.state.weather.time === time && at === JSON.stringify([...sim.state.entities.values()].filter((e) => e.actor).map((e) => [e.id, e.pos, e.hp])));
    check(`${where}: their weapon is levelled at you as they speak`, lead.actor?.act?.stance === 'challenge');
    const [mine, theirs] = [countItem(bagOf(me), COIN), countItem(bagOf(lead), COIN)];
    g.answer((o) => o.arg === 'pay');
    const paid = mine - countItem(bagOf(me), COIN);
    check(`${where}: paid, the silver is in their purse`, paid === Math.ceil(mine * S.holdUp.share) && countItem(bagOf(lead), COIN) === theirs + paid);
    check(`${where}: and you may go after them for it: they are known to you`, !me.player?.scene && !!me.player?.rivals?.[lead.id]);
    const hp = me.hp;
    g.step(80);
    check(`${where}: they keep their word and leave you be`, me.hp === hp && lead.ai?.target !== me.id);
  }

  // Refused: now it is a fight.
  let refused = false;
  for (let i = 0; i < 8 && !refused; i++) {
    g.clear();
    g.foe(7);
    if (!g.scene('holdUp')) continue;
    refused = true;
    g.answer((o) => o.action === 'farewell');
    check(`${where}: refused, they come for you`, g.step(200, {}, () => me.hp < me.maxHp || [...sim.state.entities.values()].some((e) => e.ai?.target === me.id)));
  }

  // A plea.
  g.clear();
  me.actor!.weapon = 'gear:sword:iron:common';
  const beggar = g.foe(2);
  beggar.hp = 20;
  surrender(g.ctx, beggar, me, 0.5);
  check(`${where}: giving up, they beg`, g.scene('mercy', 5) && beggar.actor?.act?.stance === 'plead' && S.mercy.plea.includes(me.player?.dialogue?.text ?? ''));
  g.answer((o) => o.action === 'farewell');
  check(`${where}: nothing said, they stay on their knees`, !me.player?.scene && !!beggar.ai?.yielded);

  // Running with a wound you gave them: a rival made.
  g.clear();
  const foe = g.foe(4);
  foe.hp = foe.maxHp * 0.3;
  if (foe.actor) foe.actor.lastAttacker = me.id;
  foe.ai!.mode = 'flee';
  foe.ai!.think = 20;
  foe.ai!.goal = { x: foe.pos.x + 10, y: foe.pos.y };
  check(`${where}: one who runs hurt turns to swear it is not over`, g.scene('rivalMade', 30) && !!foe.called && me.player?.scene?.title === foe.called, foe.called);
  g.answer((o) => o.arg === 'go');
  check(`${where}: let go, they remember that too`, foe.scores?.[0]?.marks.at(-1)?.what === 'letGo');

  // Met again: they come up and say what lies between you, and may be fought.
  g.clear();
  const old = g.foe(11);
  markScore(g.ctx, old, me, CONTENT.scores.fled, {}, true);
  delete old.scores?.[0]?.met;
  old.actor!.lastAttacker = null;
  check(`${where}: a rival comes up to be heard before any blow`, g.scene('rivalMet', 400) && me.hp === me.maxHp, `${old.ai?.mode} ${old.scores?.[0]?.stand}`);
  g.answer((o) => o.action === 'farewell');
  check(`${where}: enough talk: they fight`, g.step(120, {}, () => old.ai?.target === me.id));

  // The watch with a fine to take.
  g.clear();
  const guard = g.ctx.spawn('guard', g.spot.x + 6, g.spot.y, { z: g.high, prevZ: g.high });
  const town = sim.state.locations.find((l) => l.id >= 0)!;
  const book = bookHere(sim.state, CONTENT, town);
  const name = me.player!.name;
  guard.npc = { name: 'Guard', role: 'guard', home: { ...g.spot }, haunts: {}, locationId: town.id, questId: null, stock: [] };
  book.wanted = { [name]: 7 };
  guard.ai!.arrest = { who: me.id, until: sim.state.tick + 2000 };
  g.step(1);
  // Another deed while they are on their way.
  book.wanted[name] = 179;
  const met = g.scene('arrest', 300);
  const asked = [me.player?.dialogue?.text, me.player?.scene?.sub, me.player?.dialogue?.options.find((o) => o.action === 'payFine')?.label];
  check(`${where}: the watch stops you: words, heading and offer all name the whole debt`, met && asked.every((s) => s?.match(/\d+/)?.[0] === '179'), `${guard.ai?.mode}/${guard.ai?.doing} ${asked.join(' | ')}`);
  addItem(bagOf(me), COIN, 200);
  const purse = countItem(bagOf(me), COIN);
  g.answer((o) => o.action === 'payFine');
  check(`${where}: paying takes just that and clears it all`, purse - countItem(bagOf(me), COIN) === 179 && !book.wanted?.[name] && !guard.ai?.arrest, `${purse} -> ${countItem(bagOf(me), COIN)} ${JSON.stringify(book.wanted)}`);
  guard.ai!.arrest = { who: me.id, until: sim.state.tick + 2000 };
  check(`${where}: nothing owed, a guard still on the way stands down`, g.step(40, {}, () => !guard.ai?.arrest) && !me.player?.scene);
  delete guard.ai!.arrest;
  g.step(1);
  check(`${where}: let off (a friend paid), the watch's words are over`, !me.player?.dialogue && !me.player?.scene, `${me.player?.scene?.kind}`);

  // Struck down: they stand over you, and may be bought.
  g.clear();
  const victor = g.foe(2);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 5000, kind: 'cut' }], source: victor.id, from: { x: victor.pos.x, y: victor.pos.y } });
  check(`${where}: whoever strikes you down says so to your face`, g.scene('felled', 10) && (me.player?.downed ?? 0) > 0, `${me.player?.downed} ${me.hp} ${me.dead}`);
  const had = countItem(bagOf(me), COIN);
  g.answer((o) => o.arg === 'buy');
  check(`${where}: bought off, they have your silver and remember it`, had > 0 && countItem(bagOf(me), COIN) === 0 && victor.scores?.[0]?.marks.at(-1)?.what === 'bought', `${had}`);
  if (me.player) me.player.downed = 0;

  // Bleeding, with nobody after them: they stop and tie it off.
  g.clear();
  const hurt = g.foe(3);
  hurt.ai!.feels = {};
  hurt.hp = hurt.maxHp * 0.4;
  hurt.status = { bleeding: 400 };
  me.pos.x += cells ? -10 : -40;
  let bound = false;
  g.step(160, {}, () => {
    bound ||= hurt.actor?.act?.stance === 'bind';
    return !hurt.status['bleeding'];
  });
  check(`${where}: a bleeding one out of reach binds the wound and lives`, bound && !hurt.dead && !hurt.status['bleeding']);
}
play('ground', false);
play('3D floor', true);

// Friends: one near is held with you, for a while; one far away goes on.
{
  const { sim, me } = world(4242);
  const g = new Stage(sim, me);
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Pal' });
  g.step(20);
  const pal = sim.state.entities.get(sim.state.players['friend'] ?? -1)!;
  g.spot = { ...me.pos };
  g.high = me.z;
  g.clear();
  const near = g.foe(3);
  surrender(g.ctx, near, me, 0);
  g.scene('mercy', 5);
  check('a friend near sees it and is held too', pal.player?.scene?.still === true && pal.player.scene.to === me.id && !pal.player.dialogue);
  g.step(S.wait + 5);
  check('but nobody holds a friend for ever', pal.player?.scene?.still === false && !!me.player?.dialogue);
  g.answer((o) => o.action === 'farewell');
  check('it ends for both at once', !pal.player?.scene && !me.player?.scene);
  g.clear();
  pal.pos = { x: me.pos.x + S.party + 30, y: me.pos.y };
  pal.z = pal.prevZ = sim.tiles.ground(pal.pos.x, pal.pos.y);
  if (me.player) me.player.scenes = {};
  const far = g.foe(3);
  act(sim.state, far, 'talk', 1);
  surrender(g.ctx, far, me, 0);
  g.scene('mercy', 5);
  check('with a friend far off the world goes on', me.player?.scene?.still === false && !pal.player?.scene);
  speakTo(far, 'mercy', me.id);
  g.step(3);
  check('one moment at a time', me.player?.scene?.speaker === far.id);
}
if (failures()) throw new Error(`${failures()} failed`);
