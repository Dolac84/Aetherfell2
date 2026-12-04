// Where a new player starts: beside a friend on a clear spot, else on a road near the origin.
import type { SimState } from '../types';
import type { Terrain, WorldTiles } from './world';
import { structuresIn } from './world/sites';

/** A free spot for a new traveller, in the world the sim is running. */
export function findSpawn(terrain: Terrain, tiles: WorldTiles, state: SimState): { x: number; y: number } {
  // Beside a friend, on a clear spot (a body standing half in a tree or bush cannot move at all).
  const clear = (x: number, y: number): boolean => {
    for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
      if (tiles.blocked(x + dx, y + dy) || tiles.info(x + dx, y + dy).liquid) return false;
    }
    return true;
  };
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    if (!e) continue;
    const fx = Math.floor(e.pos.x) + 0.5;
    const fy = Math.floor(e.pos.y) + 0.5;
    for (let r = 1; r <= 4; r++) {
      for (let a = 0; a < 8; a++) {
        const x = fx + Math.round(Math.cos((a * Math.PI) / 4) * r);
        const y = fy + Math.round(Math.sin((a * Math.PI) / 4) * r);
        if (clear(x, y)) return { x, y };
      }
    }
    return { x: e.pos.x, y: e.pos.y };
  }
  for (let r = 0; r < 2000; r += 7) {
    for (let a = 0; a < 6.28; a += 0.4) {
      const x = Math.floor(Math.cos(a) * r) + 0.5;
      const y = Math.floor(Math.sin(a) * r) + 0.5;
      const g = terrain.ground(x, y, 4);
      if (g < 3 || g > 60) continue;
      // Not where a house is planned: it is raised only once someone comes near, so the ground looks free.
      if (terrain.sitesNear(x, y).some((site) => structuresIn(site, x - 2, y - 2, x + 2, y + 2).length > 0)) continue;
      if (terrain.roadAt(x, y, g) > 0.3 && !tiles.blocked(x, y)) return { x, y };
    }
  }
  return { x: 0.5, y: 0.5 };
}
