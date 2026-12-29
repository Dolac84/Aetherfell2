// Who is behind a deed: a thrown thing's thrower, the traveller a hired hand follows, or the traveller themselves
import type { Entity, SimContext } from '../types';
import { isFollower } from '../content';

/** The traveller on whose side `id` acted (by their own hand, a throw, a fire they lit or a hand in their pay), if any. */
export function behind(ctx: SimContext, id: number | null | undefined): Entity | undefined {
  const { state, content } = ctx;
  let e = id === null || id === undefined ? undefined : state.entities.get(id);
  if (e?.thrownBy != null) e = state.entities.get(e.thrownBy);
  if (!e || e.player) return e;
  if (!isFollower(content, e)) return undefined;
  const hirer = state.entities.get(state.players[e.bond?.to ?? e.npc?.hired?.by ?? ''] ?? -1);
  return hirer ?? Object.values(state.players).map((p) => state.entities.get(p)).find((p) => !!p?.player);
}
