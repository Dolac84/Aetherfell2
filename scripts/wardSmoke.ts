// THE DISTRICTS of a city: each has its own folk, dress, air and dealings (content/districts.ts); private ground turns strangers out, a sanctuary lets nobody be taken, and purses go missing where they are said to.
import { tradesOf, wardAt } from '../src/sim/world/wardFolk';
import { Rig } from './wardKit';
import { check, failures } from './siteKit';
import { CONTENT, lookFeel, wardOf } from '../src/content';
import { AMBIENT_SOUNDS } from '../src/audio/ambientSounds';
import { isSignal } from '../src/audio/music/signals';
import { WARD_TALK } from '../src/content/barksWards';
import { WARD_WAYS } from '../src/content/districts';
import { talkGroups } from '../src/content/talkGroups';
import { askFor, bid as bid } from '../src/sim/social/trade';
import { feeFor } from '../src/sim/social/services';
import { buyLeave, lawOptions } from '../src/sim/social/law';
import { caughtWith, purseOptions, settlePurse } from '../src/sim/social/purses';
import { addItem, bagOf, countItem, removeItem } from '../src/types';
import type { Entity } from '../src/types';

// ---- The tables -----------------------------------------------------------------------------
{
  const names = Object.keys(CONTENT.districts);
  check('every district any city is built with has its own ways', names.every((n) => WARD_WAYS[n]) && Object.keys(WARD_WAYS).every((n) => names.includes(n)), names.filter((n) => !WARD_WAYS[n]).join(', '));
  const heard = (n: string): number => Object.values(AMBIENT_SOUNDS).filter((s) => s.wards?.includes(n)).length;
  check('each is known by ear, two sounds of its own at least', names.every((n) => heard(n) >= 2), names.filter((n) => heard(n) < 2).join(', '));
  check('no sound names a district there is not', Object.values(AMBIENT_SOUNDS).every((s) => (s.wards ?? []).every((n) => CONTENT.districts[n])));
  check('each has an air the score can play', names.every((n) => { const a = Object.keys(CONTENT.districts[n]?.air ?? {}); return a.length > 0 && a.every(isSignal); }), names.filter((n) => !Object.keys(CONTENT.districts[n]?.air ?? {}).every(isSignal)).join(', '));
  check('each is talked of by its own folk, and by those you walk with', names.every((n) => (WARD_TALK[`ward.${n}`]?.length ?? 0) >= 3 && (WARD_TALK[`into.${n}`]?.length ?? 0) >= 2));
  check('its new words have their place in the window', talkGroups([{ label: 'a', action: 'leave' }, { label: 'b', action: 'filched' }]).length === 1);
}

const rig = new Rig('megacity');
const { sim, me, ctx } = rig;
const coin = CONTENT.rules.currency;
const D = CONTENT.districts;
const mean = (a: number[]): number => a.reduce((t, v) => t + v, 0) / Math.max(1, a.length);
const silver = (e: Entity): number => countItem(bagOf(e), coin);
rig.noon();

// ---- Old town: who lives there, and hands in purses -------------------------------------------------
const poor = rig.go('tenements');
check('coming into a district is told by its sign, once', rig.told.some((t) => t.includes(D['tenements']!.sign)) && me.player?.ward?.name === 'tenements', rig.told.join(' | '));
rig.told.length = 0;
const thieves = poor.filter((e) => e.ai?.likes?.filch);
check('some of old town have a hand for purses, most do not', thieves.length > 0 && thieves.length < poor.length * 0.6, `${thieves.length} of ${poor.length}`);
const thief = thieves[0];
const grown = (e: Entity): boolean => e.npc?.role !== 'guard' && e.npc?.role !== 'child';
const purse = (l: Entity[]): number => mean(l.filter(grown).map(silver));
const worn = (list: Entity[]): string[] => list.flatMap((e) => Object.values(e.worn ?? {}));
if (thief?.ai) {
  const held = 100;
  /** Until it has tried (it takes the notion now and then, and may stroll off first), standing it behind them again meanwhile. */
  const robbed = (): boolean => {
    for (let i = 0; i < 12 && silver(me) === held; i++) {
      if (!thief.ai?.filch) rig.put(thief, rig.spot.x - 5, rig.spot.y);
      rig.until(20 * 5, () => silver(me) < held, { aim: 0 });
    }
    return silver(me) < held;
  };
  /** The two of them alone in the open, by day: it stands behind (or before) someone with silver on them. */
  const scene = (angle: number): void => {
    rig.alone([thief]);
    removeItem(bagOf(me), coin, silver(me));
    addItem(bagOf(me), coin, held);
    delete me.player!.eyed;
    delete thief.ai!.filch;
    delete thief.ai!.swag;
    delete thief.ai!.feels;
    thief.hp = thief.maxHp;
    rig.put(thief, rig.spot.x - 5, rig.spot.y);
    me.angle = angle;
  };
  scene(Math.PI);
  rig.told.length = 0;
  rig.hold(20 * 12, { aim: Math.PI });
  check('a thief you face thinks better of it', silver(me) === held && !thief.ai.swag, JSON.stringify(thief.ai.filch));
  scene(0);
  const had = silver(thief);
  robbed();
  const took = held - silver(me);
  check('turn your back and some of your silver is gone, not all of it', took > 0 && took <= held * 0.41 && silver(thief) === had + took, `${took} of ${held}`);
  check('you feel it go', rig.told.some((x) => x.includes('lighter')) && rig.heard.has('filched'));
  check('run down, they can be made to hand it back', caughtWith(thief, me) === took && purseOptions(ctx, thief, me).length === 2 && settlePurse(ctx, thief, me, false).length > 0 && silver(me) === held && !thief.ai.swag);
  // Left with it: one thief fewer, and a friend.
  scene(0);
  robbed();
  const n = caughtWith(thief, me);
  settlePurse(ctx, thief, me, true);
  check('left with it, they are done with thieving and think the world of you', n > 0 && !thief.ai.likes?.filch && (thief.ai.feels?.[me.id] ?? 0) > 0.4, `${n} silver, feeling ${thief.ai.feels?.[me.id]}`);
  thief.ai.likes = { ...thief.ai.likes, filch: 5.1 };
  // A blow, and it is let fall; it was theirs that came first, so it is no crime.
  scene(0);
  robbed();
  rig.strike(thief, 2);
  rig.hold(20, { aim: 0 });
  const lies = [...sim.state.entities.values()].filter((e) => e.item?.id === coin && !e.dead).reduce((n, e) => n + (e.item?.count ?? 0), 0);
  check('struck, a thief lets it fall, and you owe nothing for the blow', !thief.ai.swag && silver(me) + lies >= held && !rig.owed(), `${silver(me)} held, ${lies} on the ground, owed ${rig.owed()}`);
  rig.home();
}

// ---- The estates: another people, and private ground ----------------------------------------------------
const rich = rig.go('estates');
check('the rich and the poor of one city do not dress alike', worn(rich).filter((g) => g.includes(':velvet')).length > rich.filter(grown).length * 0.8 && !worn(poor).some((g) => g.includes(':velvet')), `${worn(rich).filter((g) => g.includes(':velvet')).length} velvet pieces on ${rich.length}`);
check('nor carry the same purse', purse(rich) > purse(poor) * 3, `${purse(rich).toFixed(0)} to ${purse(poor).toFixed(0)} silver`);
/** The share of a district's households at a trade. */
const jobs = tradesOf(ctx, rig.site, CONTENT.sites['megacity']?.villagers ?? []);
const trades = (w: string, role: string): number => {
  const live = jobs.filter((_, i) => wardAt(rig.site, rig.site.houses[i]!) === w);
  return live.filter((r) => r === role).length / Math.max(1, live.length);
};
const pc = (n: number): string => `${(n * 100).toFixed(0)}%`;
check('soldiers live by the garrison and the estates, and hardly any in old town', trades('garrison', 'guard') > 0.5 && trades('estates', 'guard') > 0.15 && trades('tenements', 'guard') < 0.05, [trades('garrison', 'guard'), trades('estates', 'guard'), trades('tenements', 'guard')].map(pc).join(', '));
check('healers and elders keep the cloister, smiths and carpenters the workshops', trades('cloister', 'healer') > trades('workshops', 'healer') * 3 && trades('workshops', 'smith') > trades('cloister', 'smith') * 3, [trades('cloister', 'healer'), trades('workshops', 'smith')].map(pc).join(', '));
check('strangers are barred, and told how they might not be', !!me.player?.ward?.barred && rig.told.some((t) => t.includes('Strangers are turned out') && t.includes('fine, clean clothes')), rig.told.join(' | '));
const guard = rich.find((e) => e.npc?.role === 'guard');
const lord = rich.find((e) => e.npc?.role !== 'guard' && e.npc?.role !== 'child');
if (guard?.ai && lord) {
  rig.alone([guard, lord]);
  rig.put(lord, rig.spot.x + 3, rig.spot.y);
  rig.put(guard, rig.spot.x - 12, rig.spot.y);
  lord.angle = Math.PI;
  rig.until(20 * 20, () => guard.ai?.arrest?.order === 'grounds', { aim: 0 });
  check('someone who lives there has a guard sent to turn you out', guard.ai.arrest?.who === me.id && guard.ai.arrest.order === 'grounds');
  check('and slipping that guard silver is one way', lawOptions(ctx, guard, me).some((o) => o.action === 'leave'));
  const before = silver(guard);
  const said = buyLeave(ctx, guard, me);
  rig.hold(40, { aim: 0 });
  check('paid, they never saw you', said.length > 0 && silver(guard) > before && !guard.ai.arrest && !me.player?.ward?.barred);
  delete me.player?.leave;
  rig.hold(40, { aim: 0 });
  check('that leave gone, you are a stranger again', !!me.player?.ward?.barred);
  delete me.actor?.stains;
  for (const [slot, id] of [['torso', 'gear:tunic:velvet:fine'], ['legs', 'gear:leggings:velvet:fine'], ['head', 'gear:cap:velvet:fine']] as const) me.worn = { ...me.worn, [slot]: id };
  rig.hold(40, { aim: 0 });
  check('in velvet, you are one of those who may be here', !me.player?.ward?.barred, JSON.stringify(me.worn));
  me.worn = {};
  rig.hold(20, { aim: 0 });
  rig.put(guard, rig.spot.x - 6, rig.spot.y);
  rig.until(20 * 90, () => rig.owed() > 0, { aim: 0 });
  check('stay when told to go and it is on your slate', rig.owed() === D['estates']!.keep!.fine, `${rig.owed()} silver`);
  check('and the watch takes you up on it like any other', rig.until(20 * 30, () => !!guard.ai?.arrest && !guard.ai.arrest.order, { aim: 0 }) < 20 * 30);
}

// ---- What a thing costs, by where you ask ----------------------------------------------------------------
const seller = poor.find((e) => e.npc?.role !== 'guard' && !sim.state.entities.get(e.id)?.dead && wardOf(CONTENT, e));
if (lord && seller) {
  lord.ai!.feels = seller.ai!.feels = {};
  const [a, b] = [askFor(ctx, lord, me, 100), askFor(ctx, seller, me, 100)];
  check('the same thing costs more on the estates than in old town', a > b * 1.1, `${a} to ${b}`);
  check('and fetches more there', bid(ctx, lord, me, 'gear:tunic:velvet:fine') > bid(ctx, seller, me, 'gear:tunic:velvet:fine'));
  check('nobody pays more than they would ask', bid(ctx, lord, me, 'gear:tunic:velvet:fine') <= askFor(ctx, lord, me, 1e9));
  const was = seller.npc!.ward;
  seller.npc!.ward = 'workshops';
  const cheap = feeFor(ctx, seller, me, 'mend', 100);
  seller.npc!.ward = undefined;
  check('work is cheapest done in the workshops', cheap < feeFor(ctx, seller, me, 'mend', 100) * 0.7, `${cheap}`);
  seller.npc!.ward = was;
  me.actor!.stains = { torso: 1, head: 1, legs: 1 };
  check('blood on you weighs more with the rich than with the poor', lookFeel(CONTENT, lord, me) < lookFeel(CONTENT, seller, me), `${lookFeel(CONTENT, lord, me).toFixed(2)} to ${lookFeel(CONTENT, seller, me).toFixed(2)}`);
  me.actor!.stains = {};
}

// ---- The cloister: nobody is taken in there ----------------------------------------------------------------
rig.go('cloister');
{
  check('you are owing, and sheltered', rig.owed() > 0 && me.player?.ward?.name === 'cloister');
  const g = rig.anyGuard();
  if (g?.ai) {
    rig.alone([g]);
    g.ai.feels = {};
    rig.put(g, rig.spot.x - 6, rig.spot.y);
    rig.hold(20 * 8, { aim: 0 });
    check('the watch lets you be in the cloister, whatever you owe', !g.ai.arrest && g.ai.target !== me.id, JSON.stringify(g.ai.arrest ?? null));
    const monk = [...sim.state.entities.values()].find((e) => e.npc?.ward === 'cloister' && !e.dead && e !== g);
    if (monk) {
      rig.put(monk, rig.spot.x + 1.5, rig.spot.y);
      rig.strike(monk, 1);
      rig.hold(3, { aim: 0 });
      check('until you shed blood in it', !!me.player?.ward?.broke && rig.told.some((t) => t.includes('shelters you no longer')));
      rig.put(g, rig.spot.x - 6, rig.spot.y);
      check('then they come', rig.until(20 * 20, () => !!g.ai?.arrest || g.ai?.target === me.id, { aim: 0 }) < 20 * 20);
    }
  }
}
console.log(failures() ? `${failures()} FAILED` : 'ALL PASS');
if (failures()) throw new Error('districts');
