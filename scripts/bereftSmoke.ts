// THE BEREAVED: when a raider kills someone or someone never comes home, it is their own kin who ask you about it, and the whole family remembers what you did
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, feelingOf, isYoung, ticksPerHour } from '../src/content';
import { bereftOf, setBond } from '../src/sim/kin';
import { questOptions, takeQuest, turnInQuest } from '../src/sim/social/questTalk';
import type { Entity, SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
check('a village', !!v);
if (v) {
  if (me.player) me.player.cheats = { ...(me.player.cheats ?? {}), god: true };
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const id = loc()?.id ?? -1;
  const b = () => sim.state.ledger?.books[id];
  const folk = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc?.locationId === id && !e.dead && e.npc.seat !== undefined);
  /** A day on, with nothing else asked for: only what befell the place is put. */
  const later = (): void => {
    sim.state.quests = [];
    const bk = b();
    if (bk) {
      delete bk.quests;
      bk.asked = Object.fromEntries(folk().map((e) => [e.npc?.name ?? '', 1e9]));
    }
    for (const e of folk()) delete e.errand;
    sim.state.tick += Math.round(ticksPerHour(CONTENT));
    sim.state.tick += CONTENT.rules.places.every - (sim.state.tick % CONTENT.rules.places.every) - 1;
    run(sim, 2);
  };
  later();
  const leaves = (e: Entity): number[] => Object.entries(bereftOf(b(), e.npc?.seat) ?? {}).filter(([s, as]) => as === 'wed' && folk().some((f) => f.npc?.seat === Number(s) && !isYoung(f))).map(([s]) => Number(s));
  const wedded = folk().filter((e) => !isYoung(e) && leaves(e).length);
  const victim = wedded[0];
  const mate = folk().find((f) => victim && f.npc?.seat === leaves(victim)[0]);
  check('someone there is wed', !!victim?.npc && !!mate?.npc);
  if (victim?.npc && mate?.npc) {
    const name = victim.npc.name;
    const foe = ctx.spawn('bandit', victim.pos.x + 1, victim.pos.y, { z: victim.z, prevZ: victim.z });
    sim.state.queues.effects.push({ target: { kind: 'entity', id: victim.id }, effects: [{ type: 'damage', amount: victim.maxHp * 20, kind: 'cut' }], source: foe.id, from: null });
    run(sim, 2);
    later();
    const q = sim.state.quests.find((x) => x.job === 'avenge');
    const giver = folk().find((f) => f.npc?.name === q?.giverName);
    check('the one they were wed to asks for the killer, not the guard', !!q?.kin && giver === mate, `${q?.giverName} (${giver?.npc?.role}) of ${name}, wed to ${mate.npc.name}`);
    const asks = giver ? questOptions(ctx, giver, me).find((o) => o.action === 'quest')?.label : '';
    const said = giver && q ? takeQuest(ctx, giver, String(q.id), me) : '';
    check('and names who was lost and what they were to them', !!said?.includes(name) && said.includes('wed') && asks === CONTENT.quests.avenge?.kin?.offer, `${asks} / ${said}`);
    if (q && giver) {
      q.progress = q.needed;
      const before = feelingOf(sim.state.factions, giver, me);
      const thanks = turnInQuest(ctx, giver, me, String(q.id));
      check('done, they pay and hold you dear', !!thanks?.includes(name) && feelingOf(sim.state.factions, giver, me) > before + 0.25, `${before.toFixed(2)} -> ${feelingOf(sim.state.factions, giver, me).toFixed(2)}: ${thanks}`);
    }
  }
  const single = folk().filter((e) => !isYoung(e) && e !== mate && !leaves(e).length);
  if (single[0]?.npc && single[1]?.npc && b()) setBond(b()!, single[0].npc.seat ?? 0, single[1].npc.seat ?? 0, 1, true);
  const gone = folk().find((e) => e !== mate && !isYoung(e) && leaves(e).length);
  const left = folk().find((f) => gone && f.npc?.seat === leaves(gone)[0]);
  if (gone?.npc && left?.npc) {
    sim.state.queues.places.push({ place: id, what: 'lost', by: gone.npc.name, at: { x: v.cx + 300, y: v.cy }, realm: sim.state.realm, seat: gone.npc.seat ?? 0 });
    sim.state.entities.delete(gone.id);
    run(sim, 1);
    later();
    const q = sim.state.quests.find((x) => x.job === 'lost');
    check('one who never came home is asked after by their own', !!q?.kin && q.giverName === left.npc.name && q.kin.dead === gone.npc.name, `${q?.giverName} asks after ${q?.kin?.dead}`);
  } else check('a second couple', false);
}
if (failures()) throw new Error(`${failures()} bereaved check(s) failed`);
