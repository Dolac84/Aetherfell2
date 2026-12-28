// The map key: a tap is the full map, held down it is the small one in your open runebook until you let go
import { BOOK_MAP_HOLD as H } from '../content';

export class MapHold {
  /** When the key went down (ms), while it is still to be seen whether it is a tap. */
  private since: number | null = null;
  up = false;

  press(now: number): void {
    this.since = now;
  }

  /** True once for a tap. `carried`: asked when the book is about to come up. */
  step(down: boolean, now: number, carried: () => boolean): boolean {
    if (!down) {
      const tapped = this.since !== null;
      this.since = null;
      this.up = false;
      return tapped;
    }
    if (this.since !== null && now - this.since >= H.tap * 1000) {
      this.since = null;
      this.up = carried();
    }
    return false;
  }

  /** The book is wanted for something else: it takes a new press to bring the map back. */
  drop(): void {
    this.since = null;
    this.up = false;
  }
}
