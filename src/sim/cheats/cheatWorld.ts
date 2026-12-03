// Debug cheats about places and the world around you: travel, spawning, building, banishing, unlocking
import type { CheatDef, CheatValue, Entity, SimContext } from '../../types';
import { CHUNK_SIZE, GROUND_Z } from '../../types';
import { aimCheat, moveTo } from './cheatAim';

/** The cheats of applyCheat.ts that reach beyond your own body and bag. */
export function worldCheat(ctx: SimContext, e: Entity, def: CheatDef, value: CheatValue, tell: (text: string) => void): void {
  const { state, content, tiles } = ctx;
  const a = def.action;
  switch (a.type) {
    case 'teleportPlace': {
      const loc = typeof value === 'number' ? state.locations.find((l) => l.id === value) : undefined;
      if (!loc) return tell('that place is not known yet.');
      // Land at the edge of the place, not on top of a well or a wall.
      moveTo(ctx, e, loc.pos.x + Math.min(loc.radius, 12), loc.pos.y + 0.5);
      tell(`off to ${loc.name}.`);
      break;
    }
    case 'travelRealm': {
      const to = typeof value === 'string' ? value : '';
      if (!content.realms[to]) return tell('no such realm.');
      if (to === state.realm) return tell('you are already there.');
      state.queues.travel.push({ to, x: e.pos.x, y: e.pos.y, by: e.id });
      tell(`off to ${content.realms[to]?.name ?? to}.`);
      break;
    }
    case 'teleportAhead': {
      const lim = def.arg.kind === 'number' ? def.arg : { min: 1, max: 1000 };
      const d = typeof value === 'number' && Number.isFinite(value) ? Math.max(lim.min, Math.min(lim.max, value)) : lim.min;
      moveTo(ctx, e, e.pos.x + Math.cos(e.angle) * d, e.pos.y + Math.sin(e.angle) * d);
      tell(`${Math.round(d)} m ahead.`);
      break;
    }
    case 'teleportCoords': {
      const n = typeof value === 'string' ? value.split(/[\s,]+/).filter(Boolean).map(Number) : [];
      const [x, y] = n;
      if (n.length < 2 || x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 4e5 || Math.abs(y) > 4e5) return tell('type two numbers, like "120 -340".');
      moveTo(ctx, e, x, y);
      tell(`at ${Math.round(x)}, ${Math.round(y)}.`);
      break;
    }
    case 'gatherParty': {
      let n = 0;
      for (const id of Object.values(state.players)) {
        const o = state.entities.get(id);
        if (!o || o === e) continue;
        n++;
        moveTo(ctx, o, e.pos.x + Math.cos(n * 2.1) * 2, e.pos.y + Math.sin(n * 2.1) * 2, e.z);
      }
      tell(n ? `${n} friend${n === 1 ? '' : 's'} brought to you.` : 'nobody else is here.');
      break;
    }
    case 'whereAmI': {
      const w = state.weather;
      const h = w.time * 24;
      const place = [...state.locations].sort((l, m) => Math.hypot(l.pos.x - e.pos.x, l.pos.y - e.pos.y) - Math.hypot(m.pos.x - e.pos.x, m.pos.y - e.pos.y))[0];
      const ground = tiles.info(Math.floor(e.pos.x), Math.floor(e.pos.y));
      tell(
        `${Math.round(e.pos.x)}, ${Math.round(e.pos.y)} (height ${e.z.toFixed(1)}) in ${content.realms[state.realm]?.name ?? state.realm}, chunk ${Math.floor(e.pos.x / CHUNK_SIZE)},${Math.floor(e.pos.y / CHUNK_SIZE)}; ` +
          `on ${ground.name.toLowerCase()}; day ${w.day} ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}, rain ${w.rain.toFixed(2)}` +
          (place ? `; nearest place ${place.name} (${Math.round(Math.hypot(place.pos.x - e.pos.x, place.pos.y - e.pos.y))} m)` : ''),
      );
      break;
    }
    case 'spawn': {
      const thing = typeof value === 'string' ? content.things[value] : undefined;
      if (!thing?.brain || typeof value !== 'string') return tell('no such creature.');
      const count = a.count ?? 1;
      for (let i = 0; i < count; i++) {
        const ring = count > 1 ? 2 + count * 0.3 : 0;
        const x = e.pos.x + Math.cos(e.angle) * a.distance + Math.cos((i / count) * Math.PI * 2) * ring;
        const y = e.pos.y + Math.sin(e.angle) * a.distance + Math.sin((i / count) * Math.PI * 2) * ring;
        const z = Math.max(0, tiles.ground(x, y));
        ctx.spawn(value, x, y, { z, prevZ: z, angle: e.angle + Math.PI });
      }
      tell(count > 1 ? `${count} of them appear.` : `a ${thing.name.toLowerCase()} appears.`);
      break;
    }
    case 'build': {
      const sdef = typeof value === 'string' ? content.structures[value] : undefined;
      if (!sdef || typeof value !== 'string') return tell('no such building.');
      // Door toward you: the front of a building faces local -y, which a quarter-turn count carries round.
      const lookX = Math.cos(e.angle);
      const lookY = Math.sin(e.angle);
      const fronts: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      let rot = 0;
      let best = -Infinity;
      fronts.forEach(([fx, fy], r) => {
        const score = -(fx * lookX + fy * lookY);
        if (score > best) {
          best = score;
          rot = r;
        }
      });
      const ax = Math.floor(e.pos.x + lookX * a.distance);
      const ay = Math.floor(e.pos.y + lookY * a.distance);
      const r = ctx.build(sdef, { x: ax, y: ay, rot, anchor: 'door', ground: (x, y) => tiles.ground(x, y) });
      // Trees, boulders and bushes inside or beside it come down.
      for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
        for (let y = r.y0 - 1; y <= r.y1 + 1; y++) if (tiles.blocked(x + 0.5, y + 0.5) || tiles.info(x, y).shape === 'billboard') tiles.setKind(x, y, content.tileIds.grass ?? 0);
      }
      for (const f of r.furnishings) ctx.spawn(f.thing, f.x, f.y, { z: f.z, prevZ: f.z, angle: f.angle });
      tell(`${sdef.name} raised${r.storeys > 1 ? `, ${r.storeys} storeys` : ''}.`);
      break;
    }
    case 'banish': {
      let n = 0;
      for (const o of ctx.query.near(e.pos.x, e.pos.y, a.radius)) {
        if (!o.ai || o.npc || o.player || o.dead) continue;
        if (Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > a.radius) continue;
        o.dead = true;
        n++;
      }
      tell(n ? `${n} creature${n === 1 ? '' : 's'} banished.` : 'nothing nearby to banish.');
      break;
    }
    case 'unlock': {
      let n = 0;
      const r = a.radius;
      const zs = [GROUND_Z];
      for (let z = Math.floor(e.z) - 8; z <= Math.floor(e.z) + 12; z++) zs.push(z);
      for (let x = Math.floor(e.pos.x - r); x <= e.pos.x + r; x++) {
        for (let y = Math.floor(e.pos.y - r); y <= e.pos.y + r; y++) {
          for (const z of zs) {
            const lock = ctx.matter.info(x, y, z)?.lock;
            if (!lock) continue;
            for (const [cx, cy, lz] of ctx.matter.leaf(x, y, z)) ctx.matter.setKind(cx, cy, lz, lock.into);
            n++;
          }
        }
      }
      for (const o of ctx.query.near(e.pos.x, e.pos.y, r)) {
        if (!o.container?.locked) continue;
        o.container.locked = false;
        n++;
      }
      if (n) ctx.emit({ type: 'unlocked', entity: e.id, x: e.pos.x, y: e.pos.y });
      tell(n ? `${n} lock${n === 1 ? '' : 's'} opened.` : 'nothing locked nearby.');
      break;
    }
    case 'revealPlaces': {
      let n = 0;
      for (const l of state.locations) {
        if (l.discovered) continue;
        l.discovered = true;
        n++;
        ctx.emit({ type: 'discovered', locationId: l.id, name: l.name, x: l.pos.x, y: l.pos.y });
      }
      tell(n ? `${n} place${n === 1 ? '' : 's'} revealed.` : 'every known place is already discovered.');
      break;
    }
    default:
      aimCheat(ctx, e, def, value, tell);
  }
}
