// Moments that stop the fight for words, as the rest of the sim sees them: asked for by whoever has something to say (sim/social/sceneTalk.ts begins them), and whether the world stands still for one
import type { Entity, SceneKind, SimState } from '../types';

/** This person has something to say to a traveller that should stop them both; begun this tick if it can be, else only said. */
export function speakTo(e: Entity, kind: SceneKind, to: number): void {
  if (e.ai) e.ai.speaks = { kind, to };
}

/** The world is holding its breath for somebody's words. */
export function standsStill(state: SimState): boolean {
  for (const id of Object.values(state.players)) if (state.entities.get(id)?.player?.scene?.still) return true;
  return false;
}
