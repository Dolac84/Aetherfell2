// A voice thrown by magic calls out where the spell lands, in the caster's own voice; whoever hears it goes to see (ecology/startle.ts)
import { type EffectRequest, type SimContext, type SimState } from '../../types';

/** Where each voice last spoke and when: a sweep of requests or a lingering burst is one call, then another. Never saved. */
const SPOKE = new WeakMap<SimState, { by: number; x: number; y: number; tick: number }[]>();

/** Calls within this many metres of one another are the same call. */
const SAME = 6;

export function throwVoice(ctx: SimContext, r: EffectRequest): void {
  const eff = r.effects.find((f) => f.type === 'voice');
  if (eff?.type !== 'voice' || r.source === null) return;
  const { state } = ctx;
  const t = r.target;
  const e = t.kind === 'entity' ? state.entities.get(t.id) : undefined;
  if (t.kind === 'entity' && !e) return;
  const x = t.kind === 'entity' ? (e?.pos.x ?? 0) : t.x;
  const y = t.kind === 'entity' ? (e?.pos.y ?? 0) : t.y;
  const z = t.kind === 'entity' ? (e?.z ?? 0) + 1 : t.kind === 'tile' ? ctx.tiles.ground(x, y) + 1 : t.z;
  const V = ctx.content.rules.senses.voice;
  const since = state.tick - V.again / ctx.dt;
  const said = (SPOKE.get(state) ?? []).filter((s) => s.tick > since);
  SPOKE.set(state, said);
  if (said.some((s) => s.by === r.source && Math.hypot(s.x - x, s.y - y) < SAME)) return;
  said.push({ by: r.source, x, y, tick: state.tick });
  const text = V.calls[(state.tick + r.source) % V.calls.length] ?? '';
  ctx.emit({ type: 'voiceThrown', source: r.source, text, carry: eff.carry * (r.scale ?? 1), x, y, z });
}
