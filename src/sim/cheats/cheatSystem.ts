// Keeps the ongoing debug cheats going every tick: flying, noclip, endless aether, minds held still
import type { SimContext, SimSystem } from '../../types';

const FLY_SPEED = 12;
/** Keeps a dive slower than the speed at which landing starts to hurt. */
const FLY_DIVE_LIMIT = 12;

/** Ongoing cheats, every tick. Runs after player control and before physics. */
export const cheatSystem: SimSystem = (ctx: SimContext) => {
  const { state } = ctx;
  if (state.cheats?.stopAi) {
    for (const o of state.entities.values()) {
      if (!o.ai || o.player || o.heldBy !== null) continue;
      o.vel.x = o.vel.y = 0;
    }
  }
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    const p = e?.player;
    const c = p?.cheats;
    if (!e || !p || !c || e.dead) continue;
    if (c.endless) {
      const s = e.actor?.sheet;
      if (s) {
        s.mana = s.maxMana;
        s.stamina = s.maxStamina;
      }
    }
    if ((c.fly || c.noclip) && p.downed <= 0) {
      const i = p.input;
      p.gliding = false;
      const look = i.pitch * 0.9;
      const speed = FLY_SPEED * (i.sprint ? 3 : 1) * (c.speed ?? 1);
      const cos = Math.cos(i.yaw);
      const sin = Math.sin(i.yaw);
      const flat = Math.cos(look) * i.forward;
      const tx = (cos * flat - sin * i.strafe) * speed;
      const ty = (sin * flat + cos * i.strafe) * speed;
      const tz = (Math.sin(look) * i.forward + (i.jumpHeld ? 0.8 : 0)) * speed;
      e.vel.x += (tx - e.vel.x) * 0.35;
      e.vel.y += (ty - e.vel.y) * 0.35;
      e.vz += (tz - e.vz) * 0.35;
      if (e.vz < -FLY_DIVE_LIMIT) e.vz = -FLY_DIVE_LIMIT;
    }
  }
};

