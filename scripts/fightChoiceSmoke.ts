// Headless checks: fight and armour choices: a guard held toward the blow's side, points and hammers against plate (it clangs), worn weight's cost, shock running through the wet and the metal-clad, beaten foes giving up, practice from blows, mending worn pieces; on the ground and on a 3D floor
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, bodyPace, burdenOf, itemDef, restStamina, withWear } from '../src/content';
import { serviceAnswer, serviceOptions } from '../src/sim/social/services';
import type { Entity, RoleId, SimEvent, SwingDir } from '../src/types';
import { addItem, bagOf, countItem } from '../src/types';

const coin = CONTENT.rules.currency;
const IRON = { head: 'gear:helm:iron:common', torso: 'gear:cuirass:iron:common', arms: 'gear:bracers:iron:common', legs: 'gear:greaves:iron:common' };
const LEATHER = { head: 'gear:helm:leather:common', torso: 'gear:cuirass:leather:common', arms: 'gear:bracers:leather:common', legs: 'gear:greaves:leather:common' };

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  me.hp = me.maxHp = 1e6;
  const at = { z: me.z, prevZ: me.z };
  const still = (thing: string, dx: number, dy: number, hp = 1e5): Entity => {
    const e = spawn(thing, me.pos.x + dx, me.pos.y + dy, at);
    e.hp = e.maxHp = hp;
    if (e.ai) e.ai.think = 1e9;
    e.worn = {};
    return e;
  };
  const clear = (): void => {
    for (const e of [...s.entities.values()]) if (!e.player) s.entities.delete(e.id);
  };
  // `limbs` false: the whole blow lands on the body (no limb takes most of it), so what got through is plain to read.
  const blow = (src: Entity | null, to: Entity, amount: number, kind: 'cut' | 'pierce' | 'blunt' | 'shock', swing: SwingDir | null = null, angle?: number, limbs = true): SimEvent[] => {
    s.queues.effects.push({ target: { kind: 'entity', id: to.id }, effects: [{ type: 'damage', amount, kind }], source: src?.id ?? null, from: src && limbs ? { x: src.pos.x, y: src.pos.y } : null, swing, angle });
    return run(sim, 1);
  };

  // A guard held toward the side a blow comes from stops most of it; held straight less; the wrong way, little.
  {
    const foe = still('guard', 2, 0);
    const d = still('raider', 1, 0);
    d.angle = Math.atan2(foe.pos.y - d.pos.y, foe.pos.x - d.pos.x);
    const took = (side: number | null): number => {
      const a = d.actor;
      if (!a) return 0;
      a.guard = 'thrust';
      a.guardSince = s.tick - 100;
      a.wantGuardAngle = a.guardAngle = side;
      a.wantGuard = true;
      d.hp = d.maxHp;
      d.status = {};
      d.invuln = 0;
      blow(foe, d, 60, 'cut', 'right', 0, false);
      return d.maxHp - d.hp;
    };
    const right = took(0);
    const straight = took(null);
    const wrong = took(Math.PI);
    check(`a guard toward the blow's side lets least through, straight more, the wrong way most (${where})`, right < straight && straight < wrong, `${right} / ${straight} / ${wrong}`);
    const a = d.actor;
    const parry = (side: number): boolean => {
      if (!a) return false;
      a.guardSince = s.tick;
      a.wantGuardAngle = a.guardAngle = side;
      d.invuln = 0;
      d.status = {};
      const ev = blow(foe, d, 40, 'cut', 'right', 0);
      return ev.some((x) => x.type === 'hit' && x.parried);
    };
    check(`a guard raised just in time the right way parries; the wrong way does not (${where})`, parry(0) && !parry(Math.PI));
    clear();
  }

  // Against plate a point and a hammer's weight get through far better than an edge; the plate clangs.
  {
    const harm = (kind: 'cut' | 'pierce' | 'blunt', worn: Record<string, string>): { mean: number; metal: boolean } => {
      let sum = 0;
      let metal = false;
      for (let i = 0; i < 24; i++) {
        const d = still('raider', 1.5, 0);
        d.worn = { ...worn };
        const ev = blow(me, d, 14, kind, null, undefined, false);
        metal ||= ev.some((x) => x.type === 'hit' && x.armour === 'metal');
        sum += d.maxHp - d.hp;
        s.entities.delete(d.id);
      }
      return { mean: sum / 24, metal };
    };
    const cut = harm('cut', IRON);
    const pierce = harm('pierce', IRON);
    const blunt = harm('blunt', IRON);
    check(`on iron, a point and a hammer bite far deeper than an edge (${where})`, pierce.mean > cut.mean * 1.4 && blunt.mean > cut.mean * 1.4, `cut ${cut.mean.toFixed(1)}, pierce ${pierce.mean.toFixed(1)}, blunt ${blunt.mean.toFixed(1)}`);
    check(`a blow turned by plate says so (it clangs and sparks) (${where})`, cut.metal);
    const bareCut = harm('cut', {});
    const bareBlunt = harm('blunt', {});
    check(`with nothing worn an edge and a hammer hurt alike (${where})`, Math.abs(bareCut.mean - bareBlunt.mean) < bareCut.mean * 0.25, `${bareCut.mean.toFixed(1)} / ${bareBlunt.mean.toFixed(1)}`);
  }

  // Worn weight costs: slower on foot, much slower swimming, slower to get the wind back; a strong body bears it better.
  {
    const a = me.actor;
    if (a) {
      me.worn = {};
      const light = bodyPace(CONTENT, me, { held: null, swimming: false });
      const lightSwim = bodyPace(CONTENT, me, { held: null, swimming: true });
      me.worn = { ...IRON };
      const heavy = bodyPace(CONTENT, me, { held: null, swimming: false });
      const heavySwim = bodyPace(CONTENT, me, { held: null, swimming: true });
      check(`full iron slows walking (${where})`, heavy < light * 0.93 && heavy > light * 0.7, `${(heavy / light).toFixed(2)}`);
      check(`full iron slows swimming far more (${where})`, heavySwim / lightSwim < heavy / light - 0.05, `${(heavySwim / lightSwim).toFixed(2)}`);
      a.sheet.stamina = 0;
      restStamina(CONTENT, a, 1, burdenOf(CONTENT, me));
      const ironWind = a.sheet.stamina;
      a.sheet.stamina = 0;
      restStamina(CONTENT, a, 1, 0);
      check(`full iron slows getting the wind back (${where})`, ironWind < a.sheet.stamina * 0.9, `${ironWind.toFixed(1)} vs ${a.sheet.stamina.toFixed(1)}`);
      const weak = burdenOf(CONTENT, me);
      a.sheet.stats.might += 6;
      check(`a stronger body bears the same plate better (${where})`, burdenOf(CONTENT, me) < weak);
      a.sheet.stats.might -= 6;
      me.worn = {};
    }
  }

  // A shock runs on through soaked bodies, weaker each time; dry, it leaps to the one in plate and not the one in leather.
  {
    const row = [0, 1, 2].map((i) => still('villager', 2 + i * 1.6, 0));
    for (const e of row) e.status = { wet: 400 };
    const ev = blow(me, row[0] as Entity, 20, 'shock');
    run(sim, 3);
    const lost = row.map((e) => e.maxHp - e.hp);
    check(`a shock on one of three soaked folk hurts all three, the far one least (${where})`, lost.every((l) => l > 0) && (lost[2] ?? 0) < (lost[0] ?? 0), lost.join(' / '));
    check(`the shock is seen leaping between them (${where})`, ev.some((x) => x.type === 'spellBeam'));
    clear();
    const hitOne = still('villager', 2, 0);
    hitOne.worn = { ...IRON };
    const leather = still('villager', 2, 1.2);
    leather.worn = { ...LEATHER };
    const plate = still('villager', 2, -2.2);
    plate.worn = { ...IRON };
    blow(me, hitOne, 20, 'shock');
    run(sim, 3);
    check(`dry, a shock leaps to the one in plate, not the one in leather (${where})`, plate.hp < plate.maxHp && leather.hp === leather.maxHp, `plate ${plate.maxHp - plate.hp}, leather ${leather.maxHp - leather.hp}`);
    clear();
  }

  // Blade grows from blows on a foe fighting back, not on one running away.
  {
    const a = me.actor;
    const fights = still('raider', 1.5, 0);
    if (fights.ai) fights.ai.mode = 'chase';
    const runs = still('villager', 1.5, 2);
    if (runs.ai) runs.ai.mode = 'flee';
    const xp = (): number => a?.sheet.skills.blade.xp ?? 0;
    const x0 = xp();
    blow(me, fights, 15, 'cut', 'right', 0);
    const x1 = xp();
    blow(me, runs, 15, 'cut', 'right', 0);
    check(`a blow on a foe fighting back teaches Blade; on one running, nothing (${where})`, x1 > x0 && xp() === x1, `${x0} -> ${x1} -> ${xp()}`);
    clear();
  }

  // Beaten and alone, raiders give up: down on their knees, weapon thrown down, left be by guards; spared, they go.
  {
    // (Three bands of eight: half or more give up when too close to run, and one band alone may well be a stubborn one.)
    let quit: Entity[] = [];
    let gave = 0;
    for (let band = 0; band < 3; band++) {
      clear();
      quit = [];
      for (let i = 0; i < 8; i++) {
        const r = spawn('raider', me.pos.x + Math.cos(i * 0.785) * 2.2, me.pos.y + Math.sin(i * 0.785) * 2.2, at);
        r.hp = Math.round(r.maxHp * 0.1);
        // (Lame: nobody kneels who could still get away.)
        r.status = { lame: 9999 };
        if (r.actor) r.actor.lastAttacker = me.id;
        if (r.ai) r.ai.feels = { ...(r.ai.feels ?? {}), [me.id]: -1 };
        quit.push(r);
      }
      run(sim, 30);
      gave += quit.filter((r) => r.ai?.yielded).length;
    }
    const down = quit.filter((r) => r.ai?.yielded);
    const dropped = [...s.entities.values()].filter((e) => !e.actor && e.item !== undefined).length;
    check(`many beaten raiders give up (${where})`, gave >= 7 && down.length > 0, `${gave} of 24`);
    check(`those who give up kneel and throw their weapons down (${where})`, down.every((r) => r.actor?.crouch && r.actor.weapon === null) && dropped > 0, `${dropped} things on the ground`);
    // (Those still up go first: in a brawl a blow meant for one of them can land on a kneeler.)
    for (const r of quit) if (!r.ai?.yielded) s.entities.delete(r.id);
    const g = spawn('guard', me.pos.x + 4, me.pos.y, at);
    run(sim, 60);
    check(`a guard leaves the ones who gave up be (${where})`, down.every((r) => !r.dead && g.ai?.target !== r.id));
    s.entities.delete(g.id);
    me.pos.x = me.prev.x = me.pos.x + 30;
    run(sim, 300);
    const up = down.filter((r) => !r.ai?.yielded && !r.actor?.crouch);
    check(`spared once no foe is near, they get up, warmer to who spared them (${where})`, down.length > 0 && up.length === down.length && up.every((r) => (r.ai?.feels?.[me.id] ?? -1) > -1), `${up.length} of ${down.length}`);
    me.pos.x = me.prev.x = me.pos.x - 30;
    clear();
  }

  // Smiths mend worn plate (and what is held), tailors cloth and leather; each piece costs by how worn and how good it is.
  {
    const person = (role: RoleId): Entity => spawn('villager', me.pos.x + 1.2, me.pos.y, { ...at, npc: { name: role, role, home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
    const ctx = (sim as unknown as { ctx: Parameters<typeof serviceAnswer>[0] }).ctx;
    addItem(bagOf(me), coin, 500);
    me.worn = { head: withWear(CONTENT, IRON.head, 10), torso: withWear(CONTENT, LEATHER.torso, 10) };
    const smith = person('smith');
    const opt = serviceOptions(ctx, smith, me).find((o) => o.action === 'mend');
    const before = countItem(bagOf(me), coin);
    if (opt) serviceAnswer(ctx, smith, me, opt);
    const helm = itemDef(CONTENT, me.worn?.head ?? '');
    const coat = itemDef(CONTENT, me.worn?.torso ?? '');
    check(`a smith mends a worn iron helm for silver (${where})`, !!opt && helm?.wear === helm?.durability && countItem(bagOf(me), coin) < before, opt?.label ?? 'no option');
    check(`a smith leaves leather alone (${where})`, (coat?.wear ?? 0) < (coat?.durability ?? 0));
    const tailor = person('tailor');
    const t = serviceOptions(ctx, tailor, me).find((o) => o.action === 'mend');
    if (t) serviceAnswer(ctx, tailor, me, t);
    const coat2 = itemDef(CONTENT, me.worn?.torso ?? '');
    check(`a tailor patches the leather (${where})`, !!t && coat2?.wear === coat2?.durability);
    check(`with nothing worn down, nobody offers to mend (${where})`, !serviceOptions(ctx, tailor, me).some((o) => o.action === 'mend'), `${me.actor?.weapon} ${JSON.stringify(me.worn)} ${serviceOptions(ctx, tailor, me).map((o) => o.label).join()}`);
    me.worn = { head: withWear(CONTENT, IRON.head, Math.ceil((itemDef(CONTENT, IRON.head)?.durability ?? 0) * 0.27)) };
    let warned = false;
    for (let i = 0; i < 120 && !warned; i++) warned = blow(null, me, 10, 'cut').some((x) => x.type === 'notice' && x.text.includes('breaking'));
    check(`you are told before a piece breaks (${where})`, warned);
    me.worn = {};
    clear();
  }
}

if (failures()) throw new Error(`${failures()} fight choice check(s) failed`);
