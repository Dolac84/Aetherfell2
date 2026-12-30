// Doors our own hand moved before the host said so: kept that way until it does, put back if it never does
import type { MatterAccess } from '../types';

/** Inputs past the host's answer its word of the door may still be on its way. */
const WAIT = 20;

interface Moved {
  x: number;
  y: number;
  z: number;
  open: boolean;
  seq: number;
}

export class ForeseenDoors {
  private moved: Moved[] = [];

  reset(): void {
    this.moved = [];
  }

  move(m: MatterAccess, x: number, y: number, z: number, open: boolean, seq: number): void {
    this.moved = this.moved.filter((d) => d.x !== x || d.y !== y || d.z !== z);
    this.moved.push({ x, y, z, open, seq });
    m.setDoor(x, y, z, open);
  }

  /** The host has played our inputs up to `answered`: a door it has said nothing of since was never moved. */
  answered(m: MatterAccess, answered: number): void {
    if (!this.moved.length) return;
    const over = this.moved.filter((d) => answered > d.seq + WAIT);
    if (!over.length) return;
    this.moved = this.moved.filter((d) => !over.includes(d));
    for (const d of over) if (m.doorOpen(d.x, d.y, d.z) === d.open) m.setDoor(d.x, d.y, d.z, !d.open);
  }

  /**
   * The host's own word of a stretch of the world was just taken in. A door in it standing as we left it is settled; one
   * standing the other way was sent before the host played our hand, so it is moved again.
   */
  heard(m: MatterAccess, has: (x: number, y: number, z: number) => boolean): void {
    if (!this.moved.length) return;
    this.moved = this.moved.filter((d) => {
      if (!has(d.x, d.y, d.z)) return true;
      if (m.doorOpen(d.x, d.y, d.z) !== !d.open) return false;
      m.setDoor(d.x, d.y, d.z, d.open);
      return true;
    });
  }
}
