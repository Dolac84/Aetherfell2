// The commands players send each tick: join, leave, input and cheat, each applied to the world.
import { type Command, emptyInput } from '../types';
import { CONTENT } from '../content';
import { cheatDef } from '../content/cheats';
import { applyCheat } from './cheats';
import { newPlayer } from './simState';
import { startKit } from './templates';
import { findSpawn } from './simSpawn';
import type { Simulation } from './simLoop';

/**
 * Applies one queued command to the running world: a traveller joins (or rejoins where they left),
 * leaves, hands in an input, or asks a cheat (which the host's rules decide).
 * Split out of simLoop.ts so the tick loop itself stays short.
 */
export function applyCommand(sim: Simulation, c: Command): void {
  const { state } = sim;
  const { ctx } = sim;
  switch (c.type) {
    case 'join': {
      const existing = state.players[c.playerId];
      if (existing !== undefined && state.entities.has(existing)) break;
      const back = state.absent[c.playerId];
      if (back?.player) {
        // A traveller we know: they come back exactly as they left, at the same spot.
        delete state.absent[c.playerId];
        back.player.name = c.name || back.player.name;
        back.prev = { x: back.pos.x, y: back.pos.y };
        back.prevZ = back.z;
        state.entities.set(back.id, back);
        state.players[c.playerId] = back.id;
        sim.event({ type: 'playerJoined', playerId: c.playerId, name: back.player.name });
        if (state.tick > 1) state.journal.push({ tick: state.tick, day: state.weather.day, text: `${back.player.name} rejoined the party.` });
        break;
      }
      const spawn = findSpawn(sim.terrain, sim.tiles, state);
      const z = sim.tiles.ground(spawn.x, spawn.y);
      const e = ctx.spawn('player', spawn.x, spawn.y, { z, prevZ: z, player: newPlayer(c.playerId, c.name, spawn) });
      startKit(CONTENT, e);
      state.players[c.playerId] = e.id;
      sim.event({ type: 'playerJoined', playerId: c.playerId, name: c.name });
      if (state.tick > 1) state.journal.push({ tick: state.tick, day: state.weather.day, text: `${c.name} joined the party.` });
      break;
    }
    case 'leave': {
      const id = state.players[c.playerId];
      if (id !== undefined) {
        const e = state.entities.get(id);
        if (e?.actor?.holding != null) {
          const held = state.entities.get(e.actor.holding);
          if (held) held.heldBy = null;
        }
        if (e) {
          if (e.player) {
            if (e.actor) e.actor.holding = null;
            e.player.dialogue = null;
            e.player.input = emptyInput(0, e.player.input.yaw);
          }
          state.absent[c.playerId] = e;
        }
        state.entities.delete(id);
        delete state.players[c.playerId];
        sim.forgetInputs(c.playerId);
        sim.event({ type: 'playerLeft', playerId: c.playerId });
      }
      break;
    }
    case 'input': {
      const id = state.players[c.playerId];
      if (id === undefined) break;
      const p = state.entities.get(id)?.player;
      if (!p) break;
      sim.addInput(c.playerId, c.input, p.input);
      break;
    }
    case 'cheat': {
      const id = state.players[c.playerId];
      const e = id !== undefined ? state.entities.get(id) : undefined;
      const def = cheatDef(c.cheat);
      if (e?.player && def) applyCheat(ctx, e, def, c.value);
      break;
    }
  }
}
