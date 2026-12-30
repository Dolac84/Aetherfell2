// Life benchmark: stands in a village and a town for a while and counts odd creature behaviour (held fast, walls, waits).
import { find, run, visit, world } from './siteKit';
import type { Entity, SimContext, SimEvent } from '../src/types';
import { emptyInput } from '../src/types';
import { findPath, walkable } from '../src/sim/ai/paths';

declare const process: { argv: string[]; env: Record<string, string | undefined> };
const kinds = (process.argv[2] ?? 'village,city').split(',');
const minutes = Number(process.argv[3] ?? 6);
const seed = Number(process.argv[4] ?? 4242);
const MOVE = new Set(['goto', 'run', 'wander', 'chase', 'attack', 'flee', 'spar']);

for (const kind of kinds) {
  const { sim, me } = world(seed);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  // 'wild' stands 300 m out of the nearest village, where only wildlife lives.
  const found = find(sim, kind === 'wild' ? 'village' : kind);
  const site = found && kind === 'wild' ? { ...found, cx: found.cx + 300 } : found;
  if (!site) {
    console.log(`${kind}: none near`);
    continue;
  }
  visit(sim, me, site);
  if (process.env['SPEED']) (sim.state.cheats ??= {}).daySpeed = Number(process.env['SPEED']);
  run(sim, 20 * 20);
  const held = new Map<number, number>();
  const stand = new Map<number, { x: number; y: number; t: number }>();
  const episodes: { who: string; doing: string; mode: string; secs: number; path: boolean; x: number; y: number }[] = [];
  const inWall = new Map<number, number>();
  const modes = new Map<string, number>();
  const barks = new Map<string, number>();
  let samples = 0;
  let dumped = 0;
  let said = 0;
  const deaths: string[] = [];
  const defs = new Map<number, string>();
  const blows = new Map<number, string>();
  let again = 0;
  const lastSaid = new Map<string, number>();
  let moving = 0;
  let slow = 0;
  let longWait = 0;
  const waits = new Map<string, number>();
  const wallAt = new Map<number, string>();
  let waitShown = 0;
  const ticks = minutes * 60 * 20;
  const t0 = performance.now();
  for (let t = 0; t < ticks; t++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(t, 0) });
    const evs: readonly SimEvent[] = sim.step();
    for (const ev of evs) {
      if (ev.type === 'hit') blows.set(ev.target, ev.source === ev.target ? 'self' : (defs.get(ev.source) ?? sim.state.entities.get(ev.source)?.def ?? `#${ev.source}`));
      if (ev.type === 'death') deaths.push(`${defs.get(ev.entity) ?? sim.state.entities.get(ev.entity)?.def ?? '?'}<${blows.get(ev.entity) ?? 'no blow'}`);
      const b = ev as { type: string; text?: string };
      if (b.type === 'say' && b.text) {
        barks.set(b.text, (barks.get(b.text) ?? 0) + 1);
        said++;
        if (t - (lastSaid.get(b.text) ?? -1e9) < 20 * 60) again++;
        lastSaid.set(b.text, t);
      }
    }
    if (t % 4) continue;
    for (const e of sim.state.entities.values() as Iterable<Entity>) {
      if (!e.ai || e.dead || e.player || !ctx.awake(e.pos.x, e.pos.y)) continue;
      if (Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) > 90) continue;
      samples++;
      defs.set(e.id, e.def);
      const m = `${e.ai.mode}/${e.ai.doing ?? '-'}`;
      modes.set(m, (modes.get(m) ?? 0) + 1);
      const g = e.ai.goal;
      const want = MOVE.has(e.ai.mode) && g !== null && Math.hypot(g.x - e.pos.x, g.y - e.pos.y) > 1;
      if (want) moving++;
      const sp = Math.hypot(e.vel.x, e.vel.y);
      if (want && sp < 0.25) {
        slow++;
        held.set(e.id, (held.get(e.id) ?? 0) + 4);
        if (held.get(e.id) === 100 && dumped < Number(process.env['DUMP'] ?? 0)) {
          dumped++;
          const p = findPath(ctx, e.pos, g, e.z, e.npc?.role);
          console.log(`-- ${e.def}#${e.id} ${e.npc?.role ?? ''} ${e.ai.mode}/${e.ai.doing} @${e.pos.x.toFixed(1)},${e.pos.y.toFixed(1)},${e.z.toFixed(1)} goal ${g.x.toFixed(1)},${g.y.toFixed(1)} (${Math.hypot(g.x - e.pos.x, g.y - e.pos.y).toFixed(0)} m) way now ${p ? p.length : 'none'} first ${p?.[0] ? `${p[0].x},${p[0].y}` : '-'} carried ${e.ai.path?.length ?? '-'}`);
          const cx = Math.floor(e.pos.x), cy = Math.floor(e.pos.y);
          const gx = Math.sign(Math.round(g.x - e.pos.x)), gy = Math.sign(Math.round(g.y - e.pos.y));
          for (let j = -4; j <= 4; j++) {
            let row = '';
            for (let i = -7; i <= 7; i++) { const h = walkable(ctx, cx + i, cy + j, e.z); row += i === 0 && j === 0 ? '@' : i === gx * 3 && j === gy * 3 ? 'G' : Number.isNaN(h) ? (ctx.tiles.blocked(cx + i + 0.5, cy + j + 0.5) ? '#' : 'x') : Math.abs(h - e.z) > 0.3 ? (h > e.z ? '^' : 'v') : '.'; }
            console.log('   ' + row);
          }
        }
      } else {
        const h = held.get(e.id) ?? 0;
        if (h >= 60) episodes.push({ who: `${e.def}#${e.id}`, doing: e.ai.doing ?? '-', mode: e.ai.mode, secs: h / 20, path: !!e.ai.path, x: Math.round(e.pos.x), y: Math.round(e.pos.y) });
        held.delete(e.id);
      }
      if (!e.actor?.aloft && (ctx.tiles.blocked(e.pos.x, e.pos.y) || sim.state.volume.solidBetween(e.pos.x, e.pos.y, e.z + 0.6, e.z + 1.4))) { inWall.set(e.id, (inWall.get(e.id) ?? 0) + 1); wallAt.set(e.id, `${e.pos.x.toFixed(1)},${e.pos.y.toFixed(1)},${e.z.toFixed(1)} ${e.ai.mode} ${ctx.tiles.blocked(e.pos.x, e.pos.y) ? 'tile' : '3D'}`); }
      if (process.env['WATCH'] === String(e.id) && t % 40 === 0) console.log(`t${t} ${e.ai.mode}/${e.ai.doing} @${e.pos.x.toFixed(1)},${e.pos.y.toFixed(1)},${e.z.toFixed(1)} v${sp.toFixed(2)} goal ${g ? `${g.x.toFixed(1)},${g.y.toFixed(1)}` : '-'} aim ${e.ai.aim ? `${e.ai.aim.x.toFixed(0)},${e.ai.aim.y.toFixed(0)}` : '-'} path ${e.ai.path?.length ?? '-'} stuck ${e.ai.stuck ?? 0} think ${e.ai.think} chat ${e.ai.chat ? "y" : "n"} work ${e.actor?.working ? "y" : "n"} frz ${e.freeze ?? 0} rest ${(e as {rest?: unknown}).rest ?? "-"} balk ${JSON.stringify(e.ai.balk ?? null)}`);
      // Same spot, still wanting to go somewhere, for a long time.
      const s = stand.get(e.id);
      if (!s || Math.hypot(s.x - e.pos.x, s.y - e.pos.y) > 2) stand.set(e.id, { x: e.pos.x, y: e.pos.y, t });
      else if (want && t - s.t > 20 * 30) {
        longWait++;
        waits.set(`${e.def} ${e.ai.mode}/${e.ai.doing ?? '-'}`, (waits.get(`${e.def} ${e.ai.mode}/${e.ai.doing ?? '-'}`) ?? 0) + 1);
        if (process.env['WAITS'] && waitShown < 3 && g) {
          const cx = Math.floor(e.pos.x), cy = Math.floor(e.pos.y);
          for (let j = -5; j <= 5; j++) {
            let row = '';
            for (let i = -7; i <= 7; i++) { const h = walkable(ctx, cx + i, cy + j, e.z); row += i === 0 && j === 0 ? '@' : cx + i === Math.floor(g.x) && cy + j === Math.floor(g.y) ? 'G' : Number.isNaN(h) ? (ctx.tiles.blocked(cx + i + 0.5, cy + j + 0.5) ? '#' : 'x') : Math.abs(h - e.z) > 0.3 ? (h > e.z ? '^' : 'v') : '.'; }
            console.log('   ' + row);
          }
          console.log('   path now', JSON.stringify(findPath(ctx, e.pos, g, e.z, e.npc?.role)), 'goal ground', ctx.tiles.ground(g.x, g.y).toFixed(1), 'floor', sim.state.volume.floorBelow(g.x, g.y, e.z + 3, e.z - 5).toFixed(1));
        }
        if (process.env['WAITS'] && waitShown++ < Number(process.env['WAITS'])) console.log(`wait ${e.def}#${e.id} ${e.ai.mode}/${e.ai.doing} @${e.pos.x.toFixed(1)},${e.pos.y.toFixed(1)},${e.z.toFixed(1)} goal ${e.ai.goal?.x.toFixed(1)},${e.ai.goal?.y.toFixed(1)} v${sp.toFixed(2)} path ${e.ai.path?.length ?? '-'} others at goal ${g ? ctx.query.near(g.x, g.y, 0.9).filter((o) => o !== e && o.actor).map((o) => `${o.def}/${o.ai?.mode}`).join(',') : '-'} doing ${e.ai.doing} goalWalk ${g ? walkable(ctx, Math.floor(g.x), Math.floor(g.y), e.z).toFixed(1) : '-'}`);
        stand.set(e.id, { x: e.pos.x, y: e.pos.y, t });
      }
    }
  }
  const ms = (performance.now() - t0) / ticks;
  if (process.env['WAITS']) console.log('waits by', [...waits].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${n}`).join(', '));
  for (const [id, h] of held) {
    const e = sim.state.entities.get(id);
    if (e && h >= 60) episodes.push({ who: `${e.def}#${e.id}`, doing: e.ai?.doing ?? '-', mode: e.ai?.mode ?? '-', secs: h / 20, path: !!e.ai?.path, x: Math.round(e.pos.x), y: Math.round(e.pos.y) });
  }
  const brains = [...sim.state.entities.values()].filter((e) => e.ai && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 90).length;
  console.log(`== ${kind} ${site.cx},${site.cy}: ${brains} minds near, ${minutes} min, ${ms.toFixed(2)} ms/tick`);
  console.log(`wanting to move ${((moving / samples) * 100).toFixed(1)}% of samples; held still while wanting ${((slow / Math.max(1, moving)) * 100).toFixed(1)}%`);
  console.log(`held >=3s episodes ${episodes.length}, total ${episodes.reduce((a, b) => a + b.secs, 0).toFixed(0)} s; same spot >30s wanting ${longWait}; inside solid ${[...inWall.values()].reduce((a, b) => a + b, 0)} samples by ${inWall.size}`);
  console.log('in solid:', [...inWall].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => { const e = sim.state.entities.get(id); return `${e?.def ?? `${defs.get(id)} (gone)`}#${id} ${n} @${wallAt.get(id) ?? ''}`; }).join(' | '));
  const by = new Map<string, number>();
  for (const ep of episodes) by.set(`${ep.mode}/${ep.doing}${ep.path ? ' path' : ''}`, (by.get(`${ep.mode}/${ep.doing}${ep.path ? ' path' : ''}`) ?? 0) + ep.secs);
  console.log('held by:', [...by].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v.toFixed(0)}s`).join(', '));
  console.log('worst:', episodes.sort((a, b) => b.secs - a.secs).slice(0, 6).map((e) => `${e.who} ${e.mode}/${e.doing} ${e.secs}s @${e.x},${e.y}`).join(' | '));
  console.log('modes:', [...modes].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${((v / samples) * 100).toFixed(0)}%`).join(', '));
  console.log(`deaths: ${deaths.join(' ') || 'none'}`);
  console.log(`lines said ${said} (${(said / minutes).toFixed(0)}/min), ${barks.size} different; said again within a minute ${((again / Math.max(1, said)) * 100).toFixed(0)}%`);
  if (process.env['BARKS']) console.log('barks:', [...barks].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${k} ${v}`).join(', '));
}
