// Where a person on an errand is at any tick, worked out from their way and its times alone (nothing is stepped while away)
import type { Entity, Errand, Vec2 } from '../../types';

function length(way: readonly Vec2[]): number {
  let d = 0;
  for (let i = 1; i < way.length; i++) d += Math.hypot((way[i] as Vec2).x - (way[i - 1] as Vec2).x, (way[i] as Vec2).y - (way[i - 1] as Vec2).y);
  return d;
}

/** Ticks to walk the whole way at `pace` m/s. */
export function walkTicks(way: readonly Vec2[], pace: number): number {
  return Math.max(1, Math.round((length(way) / pace) * 20));
}

/** The spot `d` m along the way (from its start going out, from its end coming back), and the index of the waypoint ahead. */
function along(er: Errand, d: number): { at: Vec2; next: number } {
  const n = er.way.length;
  const pt = (i: number): Vec2 => er.way[er.stage === 'back' ? n - 1 - i : i] as Vec2;
  let left = Math.max(0, d);
  for (let i = 1; i < n; i++) {
    const a = pt(i - 1);
    const b = pt(i);
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg) {
      const f = seg > 0 ? left / seg : 1;
      return { at: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, next: i };
    }
    left -= seg;
  }
  return { at: pt(n - 1), next: n - 1 };
}

/** Where they are now: walking a leg, or at the spot (there, or lost there). */
export function errandAt(e: Entity, tick: number, gap = 0): { at: Vec2; next: number } | null {
  const er = e.errand;
  if (!er || er.way.length === 0) return null;
  // In a party each walks `gap` m behind the one before, and stands round the spot.
  const slot = er.band?.slot ?? 0;
  if (er.stage === 'there' || er.stage === 'lost') {
    const s = er.way[er.way.length - 1] as Vec2;
    return { at: slot ? { x: s.x + Math.cos(slot * 2.1) * gap, y: s.y + Math.sin(slot * 2.1) * gap } : s, next: er.way.length - 1 };
  }
  const f = Math.min(1, Math.max(0, (tick - er.start) / Math.max(1, er.end - er.start)));
  return along(er, f * length(er.way) - slot * gap);
}

/** A walker leaving the live world mid-way: the leg's times are set from how far along they already are. */
export function retime(e: Entity, tick: number): void {
  const er = e.errand;
  if (!er || (er.stage !== 'out' && er.stage !== 'back')) return;
  const n = er.way.length;
  const pt = (i: number): Vec2 => er.way[er.stage === 'back' ? n - 1 - i : i] as Vec2;
  const ahead = Math.min(n - 1, Math.max(0, er.next));
  const done = length(Array.from({ length: ahead + 1 }, (_, i) => pt(i))) - Math.hypot(pt(ahead).x - e.pos.x, pt(ahead).y - e.pos.y);
  const total = er.end - er.start;
  const f = Math.min(1, Math.max(0, done / Math.max(1, length(er.way))));
  er.start = tick - Math.round(f * total);
  er.end = er.start + total;
}
