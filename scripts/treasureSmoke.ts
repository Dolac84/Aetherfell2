// TREASURE: a stretch below ground holds few finds and fewer draughts, mostly stuff and broken things
import { check, failures, run, world } from './matterKit';
import { CONTENT, itemDef, parseGear, rollLoot, thingDef } from '../src/content';
import { makeRng } from '../src/sim/rng';

const rng = makeRng({ rng: 77 });
const coin = CONTENT.rules.currency;
const say: string[] = [];
let [most, draughts, silver, gear, sound] = [0, 0, 0, 0, 0];
const spots = 6;
for (const seed of [4242, 7, 99]) {
  const { sim, me } = world(seed);
  sim.state.queues.travel.push({ to: 'underworld', x: 400, y: 400, by: me.id });
  run(sim, 2);
  me.hp = me.maxHp = 1e9;
  for (let k = 0; k < spots / 3; k++) {
    const [x, y] = [400 + k * 1300, 400 + k * 900];
    // Walked round, so every hall within the circle is furnished.
    for (const [dx, dy] of [[0, 0], [35, 0], [0, 35], [-35, 0], [0, -35], [0, 0]] as const) {
      me.pos.x = me.prev.x = x + dx;
      me.pos.y = me.prev.y = y + dy;
      run(sim, 3);
      me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
      run(sim, 40);
    }
    const kinds: Record<string, number> = {};
    let [n, d, c, g, ok] = [0, 0, 0, 0, 0];
    for (const e of sim.state.entities.values()) {
      const def = thingDef(CONTENT, e.def);
      const table = def.container?.loot ?? (def.brain ? undefined : def.onDestroy?.loot);
      if (!table || Math.hypot(e.pos.x - x, e.pos.y - y) > 60) continue;
      if (e.container?.opened) continue;
      if (def.container) n++;
      kinds[def.name] = (kinds[def.name] ?? 0) + 1;
      for (let i = 0; i < 20; i++) for (const s of rollLoot(CONTENT, table, rng, e.deep)) {
        const it = itemDef(CONTENT, s.id);
        if (s.id === coin) c += s.count / 20;
        else if (it?.use?.some((f) => f.type === 'heal') && it.category === 'potion') d += s.count / 20;
        else if (parseGear(CONTENT.gear, s.id.split('@')[0] ?? '') && !it?.ammo) {
          g += 1 / 20;
          if ((it?.wear ?? 1) >= 0.5 * (it?.durability ?? 1)) ok += 1 / 20;
        }
      }
    }
    say.push(`${n} (${d.toFixed(1)} draughts, ${c.toFixed(0)} silver, ${g.toFixed(1)} gear, ${ok.toFixed(1)} sound) ${JSON.stringify(kinds)}`);
    most = Math.max(most, n);
    [draughts, silver, gear, sound] = [draughts + d / spots, silver + c / spots, gear + g / spots, sound + ok / spots];
  }
}
check('a 60 m stretch below holds at most seven closed containers', most <= 7, say.join(' | '));
check('and few draughts and little silver', draughts <= 4 && silver <= 90, `${draughts.toFixed(1)} draughts, ${silver.toFixed(0)} silver`);
check('and most gear found is nearly broken', gear > 0 && sound < gear * 0.45, `${sound.toFixed(1)} sound of ${gear.toFixed(1)}`);

console.log(failures() === 0 ? 'treasureSmoke: all passed' : `treasureSmoke: ${failures()} failed`);
