// The line under the crosshair: what pressing E (or F, or jumping) would do with what you are looking at
import type { Entity, SimState } from '../../types';
import { CHUNK_SIZE, packKey } from '../../types';
import { CONTENT, aName, fillText, handTaken, itemDef, thingDef, tileAhead } from '../../content';
import { esc } from './bagParts';
import { thingsNear } from '../../nearby';

/** What stands between you and one of yours, after their name. */
function doubts(e: Entity): string {
  const b = e.bond;
  if (!b || b.stage === 'sworn') return '';
  const S = CONTENT.stances;
  return fillText(S.hands.seen[b.stage], { why: fillText(S.causes[b.why?.id ?? 'plain'].note, { whom: b.why?.whom ?? 'them' }) });
}

export function promptText(state: SimState, e: Entity): string {
  const p = e.player;
  if (!p) return '';
  if (e.actor?.holding != null) {
    const h = state.entities.get(e.actor.holding);
    return `Carrying ${esc(h ? thingName(h) : 'something')} — <kbd>F</kbd> throw (look up to throw far)`;
  }
  if (p.station != null) {
    const at = state.entities.get(p.station);
    const st = at ? thingDef(CONTENT, at.def).station : undefined;
    if (!st?.axis) return '';
    const reach = (st.works ?? []).map((w) => `${keysOf(w.axis)} ${esc(channelName(w.channel))}`).join(', ');
    return `${keysOf(st.axis)} work the ${esc(at ? thingName(at) : '')}${reach ? `, ${reach}` : ' (it eases back if you let go)'} — <kbd>E</kbd> step away, it stays set`;
  }
  let best: Entity | null = null;
  let bd = 2.8;
  for (const o of thingsNear(state, e.pos.x, e.pos.y, bd)) {
    if (o === e || o.dead) continue;
    const dx = o.pos.x - e.pos.x;
    const dy = o.pos.y - e.pos.y;
    if (dx > bd || dx < -bd || dy > bd || dy < -bd) continue;
    const d = Math.hypot(dx, dy);
    if (d > bd || Math.abs(o.z - e.z) > 2) continue;
    let da = Math.atan2(dy, dx) - e.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > 0.75 && d > 0.8) continue;
    if (thingDef(CONTENT, o.def).body.ghost) continue;
    best = o;
    bd = d;
  }
  let text = '';
  if (best) {
    const d = thingDef(CONTENT, best.def);
    const name = esc(thingName(best));
    if (d.linked?.pull !== undefined) text = `<kbd>E</kbd> ${esc(d.linked.pull)}`;
    else if (d.linked?.press) text = `${aOr(name)} ${name}. It sinks under enough weight.`;
    else if (d.rings) text = `<kbd>E</kbd> Ring the ${name}`;
    else if (d.turns) text = `<kbd>E</kbd> ${esc(d.turns.text)}`;
    else if (d.feeds && best.stored) text = `<kbd>E</kbd> ${esc(d.feeds.text)}`;
    else if (d.station) text = `<kbd>E</kbd> ${esc(d.station.text)}`;
    else if (d.moors) text = `<kbd>E</kbd> ${best.tether ? 'Cast off' : 'Tie up the boat'}`;
    else if (d.store) text = `<kbd>E</kbd> Open the ${name}`;
    else if (d.onJump) text = `Jump from the ${name} to be flung out and up`;
    else if (d.sleep) text = `<kbd>E</kbd> Sleep in the ${name}`;
    else if (d.use) text = best.cooldown > 0 ? `${aOr(name)} ${name}` : `<kbd>E</kbd> Use the ${name}`;
    else if (best.ai?.yielded || best.ai?.bound) text = `<kbd>E</kbd> Speak to the ${best.ai.bound ? 'prisoner' : 'beaten'} ${esc(best.called ?? name)}`;
    else if (d.talk || best.scores?.some((s) => s.marks.length)) text = `<kbd>E</kbd> Talk to ${esc(best.called ?? best.npc?.name ?? name)}${esc(doubts(best))}`;
    else if (d.container) {
      const lock = d.container.lock && best.container?.locked ? ` (locked — needs ${esc(aName(CONTENT.items[d.container.lock]?.name.toLowerCase() ?? 'key'))})` : '';
      text = best.container?.opened ? `The ${name} is empty` : `<kbd>E</kbd> Open the ${name}${lock}`;
    } else if (best.item) text = `<kbd>E</kbd> Take ${name}${best.item.count > 1 ? ` ×${best.item.count}` : ''}`;
    else if ((best.player?.downed ?? 0) > 0) text = `<kbd>E</kbd> Revive ${esc(best.player?.name ?? '')}`;
    else if (d.carry && d.body.mass <= 60) text = `<kbd>F</kbd> Grab ${name}`;
    else if (d.contact) text = `${aOr(name)} ${name}. Something heavy stepping on it would set it off.`;
  }
  if (!text) {
    const at = tileAhead(CONTENT.tiles, (x, y) => {
      const cx = Math.floor(x / CHUNK_SIZE);
      const cy = Math.floor(y / CHUNK_SIZE);
      return state.chunks.get(packKey(cx, cy))?.kind[(y - cy * CHUNK_SIZE) * CHUNK_SIZE + x - cx * CHUNK_SIZE] ?? 0;
    }, e.pos, e.angle);
    if (at?.epitaph) text = `<kbd>E</kbd> ${e.actor?.weapon === CONTENT.rules.graves.flowers ? 'Lay the flowers on' : 'Read'} the ${esc(at.name)}`;
    else if (at && handTaken(at)) text = `<kbd>E</kbd> ${at.yield?.tool === 'cut' ? 'Pick the' : 'Search the'} ${esc(at.name)}`;
  }
  return text;
}

const keysOf = (axis: string): string => (axis === 'strafe' ? '<kbd>A</kbd>/<kbd>D</kbd>' : axis === 'rise' ? '<kbd>Space</kbd>/<kbd>Shift</kbd>' : '<kbd>W</kbd>/<kbd>S</kbd>');

/** What a channel is called aboard: the name of the station that works it (the throttle, the altitude lever). */
function channelName(channel: string): string {
  return Object.values(CONTENT.things).find((t) => t.station?.channel === channel && t.station.axis)?.name ?? channel;
}

/** 'A' or 'An' before a name. */
function aOr(name: string): string {
  return aName(name).startsWith('an ') ? 'An' : 'A';
}

export function thingName(e: Entity): string {
  if (e.item) return itemDef(CONTENT, e.item.id)?.name ?? 'item';
  return e.called ?? thingDef(CONTENT, e.def).name;
}
