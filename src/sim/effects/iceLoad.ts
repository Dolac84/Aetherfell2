// Weight on the season's ice: what bears too much groans, cracks and gives way, and whoever stood there is in the water
import { type Entity, GROUND_Z, type SimContext, Tile } from '../../types';
import { bodyLoad, iceBears, thingDef } from '../../content';

/** Every body on the ice weighs on it with all it carries; one that lingers on thin ice wears it through, one that hurries on may get across. */
export function bearIce(ctx: SimContext): void {
  const every = ctx.content.rules.ice.every;
  for (const e of ctx.query.lively()) if ((ctx.state.tick + e.id) % every === 0) weigh(ctx, e);
  for (const e of ctx.query.resting()) weigh(ctx, e);
}

function weigh(ctx: SimContext, e: Entity): void {
  const { tiles, content, matter, state } = ctx;
  if (e.dead || e.heldBy !== null || !ctx.awake(e.pos.x, e.pos.y)) return;
  const x = Math.floor(e.pos.x);
  const y = Math.floor(e.pos.y);
  const ice = tiles.ice(x, y);
  // On a deck or a bridge over it, or in the air above it, a body weighs nothing on the ice.
  if (ice <= 0 || Math.abs(e.z - tiles.waterLevel(x, y)) > 0.1 || matter.cellAt(e.pos.x, e.pos.y, e.z - 0.05)) return;
  const d = thingDef(content, e.def);
  if (d.body.ghost || d.mote) return;
  const rule = content.rules.ice;
  const held = e.actor?.holding != null ? state.entities.get(e.actor.holding) : undefined;
  const load = (d.body.mass + bodyLoad(content, e, held ? thingDef(content, held.def) : null)) * (e.actor?.crouch ? rule.low : 1);
  const strain = load / Math.max(1e-6, iceBears(content, ice));
  if (strain < rule.groans) return;
  if (strain < 1) {
    matter.set('bared', x, y, GROUND_Z, matter.get('bared', x, y, GROUND_Z) + Math.ceil(rule.wears * strain));
    ctx.emit({ type: 'strain', x, y, tile: Tile.Ice, strain });
    return;
  }
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const thick = tiles.ice(x + i, y + j);
    if (thick <= 0 || ((i || j) && iceBears(content, thick) > load * rule.takes)) continue;
    matter.setKind(x + i, y + j, GROUND_Z, Tile.Water);
    ctx.emit({ type: 'tileBroken', x: x + i, y: y + j, z: GROUND_Z, tile: Tile.Ice });
  }
}
