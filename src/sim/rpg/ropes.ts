// A rope tied fast at the edge you face and let down to the floor below: climbed like any hanging chain, taken back up from its foot
import type { Entity, ItemId, SimContext } from '../../types';
import { removeItem, bagOf } from '../../types';

/** Ties the rope at the first drop in front of you deeper than a body can climb down; false (with a notice) when there is none or it is too short. */
export function hangRope(ctx: SimContext, e: Entity, id: ItemId, hang: { thing: string; length: number }): boolean {
  const tell = (text: string): void => {
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text });
  };
  const cos = Math.cos(e.angle);
  const sin = Math.sin(e.angle);
  const floor = (x: number, y: number, z: number): number => Math.max(ctx.tiles.ground(x, y), ctx.state.volume.floorBelow(x, y, z + 0.6));
  for (let s = 0.5; s <= 2.5; s += 0.25) {
    const x = e.pos.x + cos * s;
    const y = e.pos.y + sin * s;
    if (ctx.matter.solid(Math.floor(x), Math.floor(y), Math.floor(e.z + 0.5))) break;
    const below = floor(x + cos * 0.4, y + sin * 0.4, e.z);
    if (e.z - below < 2.5) continue;
    if (e.z - below > hang.length) {
      tell('The rope does not reach the bottom.');
      return false;
    }
    if (!removeItem(bagOf(e), id, 1)) return false;
    // Tied at the lip, its foot lying on the floor just out from the wall below.
    const rope = ctx.spawn(hang.thing, x + cos * 0.4, y + sin * 0.4, { z: below, prevZ: below, item: { id, count: 1 }, tether: { x, y, z: e.z + 0.1, len: hang.length, top: { x, y, z: e.z + 0.1 } } });
    ctx.emit({ type: 'thrown', entity: rope.id, x, y });
    tell('You tie the rope fast and let it down over the edge.');
    return true;
  }
  tell('Face a drop to let a rope down it.');
  return false;
}
