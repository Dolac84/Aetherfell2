// RAIDS: a band falls on a village (fights its folk, robs, sets things alight, makes off when its time is up), and cutthroats come down the road at a traveller.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { raid } from '../src/sim/world';
import type { Entity, SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
check('a village to raid', !!v);
if (v) {
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const l = loc();
  check('the village fills with its folk', !!l?.populated);
  // The traveller watches from well off, out of the raiders' sight.
  me.pos.x = v.cx + 0.5;
  me.pos.y = v.cy + v.radius + 45;
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  const def = CONTENT.raids.find((r) => r.name === 'village raid');
  const folk = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc && e.npc.locationId === l?.id && !e.dead);
  const before = folk().length;
  const made = def && l ? raid(ctx, def, l) : 0;
  check('a raid on it sets off a band at its edge', made >= 4, `${made} raiders`);
  const band = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.ai?.raid && !e.dead);
  const startD = Math.min(...band().map((e) => Math.hypot(e.pos.x - v.cx, e.pos.y - v.cy)));
  let closest = startD;
  let hurt = 0;
  let robbed = 0;
  let lit = 0;
  let blown = 0;
  const bearer = band().find((e) => e.actor?.inventory.some((i) => i.id === 'warHorn'));
  check('one of them bears the band\'s horn', !!bearer?.ai?.raid?.horn);
  for (let t = 0; t < 20 * 90; t++) {
    // (No ship's crew: one landing near draws the band into a chase of its own, a raid on another day.)
    for (const e of [...sim.state.entities.values()]) if (e.crew) sim.state.entities.delete(e.id);
    for (const ev of sim.step()) {
      if (ev.type === 'ignited') lit++;
      if (ev.type === 'horn' && ev.says === 'charge') blown++;
    }
    for (const e of band()) closest = Math.min(closest, Math.hypot(e.pos.x - v.cx, e.pos.y - v.cy));
    // Wary: someone steps aside, runs or stands up to them.
    if (t % 20 === 0) {
      hurt = Math.max(hurt, folk().filter((e) => e.hp < e.maxHp).length + (before - folk().length));
      robbed = Math.max(robbed, band().reduce((n, e) => n + (e.actor?.inventory.length ?? 0), 0));
    }
  }
  let burning = 0;
  for (let y = Math.floor(v.cy - v.radius); y <= v.cy + v.radius; y++) {
    for (let x = Math.floor(v.cx - v.radius); x <= v.cx + v.radius; x++) {
      const g = Math.floor(sim.tiles.ground(x, y));
      for (let z = g; z <= g + 6; z++) if (ctx.matter.get('fire', x, y, z) > 0 || ctx.matter.get('soot', x, y, z) > 0) burning++;
    }
  }
  check('the band makes into the village (each for a store or a home)', closest < v.radius, `from ${startD.toFixed(0)} m to ${closest.toFixed(0)} m off its middle`);
  check('they fall on its folk', hurt > 0, `${hurt} folk hurt or killed`);
  // Its folk put fires out (sim/places/aftermath.ts), so count what was lit as well as what still burns.
  check('their horn sounds as they come', blown > 0);
  check('and set things alight', burning > 0 || lit > 0, `${lit} lit, ${burning} cells burning or sooted now`);
  console.log(`robbed: ${robbed} things in the band's bags`);
  // Time up: the survivors make off the way they came.
  for (const e of band()) if (e.ai?.raid) e.ai.raid.until = sim.state.tick;
  run(sim, 20 * 3);
  check('when its time is up the band makes off', band().every((e) => e.ai?.home.x === e.ai?.raid?.off.x));
}

// The road: cutthroats gather out of sight and come down at the traveller.
const r2 = world(777);
const ctx2 = (r2.sim as unknown as { ctx: SimContext }).ctx;
const road = CONTENT.raids.find((r) => r.name === 'road ambush');
const made = road ? raid(ctx2, road, r2.me) : 0;
const cut = [...r2.sim.state.entities.values()].filter((e) => e.ai?.raid);
const d0 = Math.min(...cut.map((e) => Math.hypot(e.pos.x - r2.me.pos.x, e.pos.y - r2.me.pos.y)));
check('a road ambush gathers out of sight', made >= 2 && d0 > 30, `${made} raiders, nearest ${d0.toFixed(0)} m off`);
run(r2.sim, 20 * 30);
const d1 = Math.min(...cut.filter((e) => !e.dead).map((e) => Math.hypot(e.pos.x - r2.me.pos.x, e.pos.y - r2.me.pos.y)));
check('and comes at the traveller', d1 < 8 || r2.me.hp < r2.me.maxHp, `nearest ${d1.toFixed(0)} m off, traveller at ${r2.me.hp}/${r2.me.maxHp}`);

// On a fresh world, before any raid anywhere, the watch knows raiders for foes on sight: it goes for the band on the road in.
{
  const w2 = world(4242);
  const c2 = (w2.sim as unknown as { ctx: SimContext }).ctx;
  const v2 = find(w2.sim, 'village');
  const def = CONTENT.raids.find((r) => r.name === 'village raid');
  if (v2 && def) {
    visit(w2.sim, w2.me, v2);
    const loc = () => w2.sim.state.locations.find((l) => l.name === v2.name);
    for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(w2.sim, 1);
    const l2 = loc();
    w2.me.pos.y = v2.cy + v2.radius + 45;
    const made = l2 ? raid(c2, def, l2) : 0;
    const ents = [...w2.sim.state.entities.values()];
    const band = ents.filter((e) => e.ai?.raid && !e.dead);
    const watch = ents.find((e) => e.npc?.locationId === l2?.id && e.npc?.role === 'guard' && !e.dead);
    const lead = band[0];
    let wary = -1;
    let struck = -1;
    if (watch && lead) {
      // In plain view of the leader, on the side towards the village if it can be: no wall or bank between them.
      const inView = (): boolean => c2.matter.clearLine(watch.pos.x, watch.pos.y, watch.z + 1.5, lead.pos.x, lead.pos.y, lead.z + 1);
      const place = (): void => {
        const to = Math.atan2(v2.cy - lead.pos.y, v2.cx - lead.pos.x);
        const spots = [12, 9, 6].flatMap((r) => [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map((k) => ({ x: lead.pos.x + Math.cos(to + (k * Math.PI) / 6) * r, y: lead.pos.y + Math.sin(to + (k * Math.PI) / 6) * r })));
        const at = spots.find((q) => !w2.sim.tiles.blocked(Math.floor(q.x), Math.floor(q.y)) && c2.matter.clearLine(q.x, q.y, w2.sim.tiles.ground(q.x, q.y) + 1.5, lead.pos.x, lead.pos.y, lead.z + 1)) ?? spots[0];
        watch.pos.x = watch.prev.x = at?.x ?? 0;
        watch.pos.y = watch.prev.y = at?.y ?? 0;
        watch.z = watch.prevZ = w2.sim.tiles.ground(watch.pos.x, watch.pos.y);
      };
      place();
      const ids = new Set(band.map((e) => e.id));
      for (let t = 0; t < 20 * 20 && wary < 0; t++) {
        // On sight: the guard is looking their way, not off to a fire across the village or home with their back turned.
        if (watch.ai) delete watch.ai.tend;
        // The band walks on behind walls and banks: the guard is kept where the leader is in plain view.
        if (!inView()) place();
        if (wary < 0) watch.angle = Math.atan2(lead.pos.y - watch.pos.y, lead.pos.x - watch.pos.x);
        for (const ev of w2.sim.step()) if (ev.type === 'hit' && struck < 0 && ids.has(ev.source)) struck = t;
        if (watch.ai?.target != null && ids.has(watch.ai.target)) wary = t;
      }
    }
    check('on a fresh world the watch goes for raiders on sight, before they strike anyone', made > 0 && wary >= 0 && (struck < 0 || wary <= struck), `wary at ${wary}, first blow at ${struck}`);
  }
}
if (failures() > 0) throw new Error(`${failures()} raid check(s) failed`);
