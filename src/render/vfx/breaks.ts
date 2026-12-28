// What crumbles when something breaks: the very picture of a body, prop, item or tile, knocked along the blow that broke it
import { type Entity, GROUND_Z, type ItemId, type ReadonlyTiles, type ReadonlyVolume, type SimEvent, type SimState } from '../../types';
import { bladesOn } from '../../content/tallGrass';
import { TILES } from '../../content/tiles';
import { dirAngle } from '../../content/swingAngle';
import { itemSprite, type Sprite } from '../entities/sprites';
import { surfaceTexture, TEX } from '../materials/textures';
import { crumble, type CrumbleBlow, type DrawnBody } from './crumble';
import type { Motes } from './motes';

/** What the break needs of the sprite drawer: how a thing or a tile was last drawn. */
export interface DrawnSource {
  takeDrawn(id: number, time: number): DrawnBody | null;
  tileDrawn(x: number, y: number): DrawnBody | null;
  limbDrawn(e: Entity, region: string, k: number, time: number): DrawnBody | null;
}

/**
 * One rule for everything that breaks: a death (creatures and breakable props alike), a thrown thing shattering, an item
 * breaking (in the hands or flying) and a tile giving way all crumble through `crumble`, from what was drawn. Nothing
 * here knows a kind of thing: any future breakable crumbles the same way. A weapon blow just before is kept per target.
 */
export class Breaks {
  private blows = new Map<number, CrumbleBlow & { at: number }>();
  private walls = new Map<number, Sprite>();

  onEvent(e: SimEvent, state: SimState, drawn: DrawnSource, motes: Motes, eyeX: number, eyeY: number, time: number, tiles: ReadonlyTiles, volume: ReadonlyVolume): void {
    const spawn = (b: DrawnBody | null, blow: CrumbleBlow | null = null, impact = false): void => {
      if (b) crumble(motes, b, eyeX, eyeY, volume, blow, impact);
    };
    switch (e.type) {
      case 'hit':
        if (e.dir && e.knock) this.blows.set(e.target, { dir: e.dir, angle: e.angle ?? dirAngle(e.dir), power: e.power ?? 0, kx: e.knock.x, ky: e.knock.y, at: time });
        if (this.blows.size > 200) for (const [k, o] of this.blows) if (time - o.at > 1) this.blows.delete(k);
        break;
      // A death keeps the body's motion and the killing blow's cut; only a thrown thing shattering bursts off what it hit.
      case 'death':
      case 'shatter':
        spawn(drawn.takeDrawn(e.entity, time), this.blowOn(e.entity, time), e.type === 'shatter');
        break;
      case 'severed': {
        // A cut-off limb crumbles from the body along the blow that took it (kept: the body may die of it too).
        const body = state.entities.get(e.entity);
        const blow = this.blows.get(e.entity);
        if (body) spawn(drawn.limbDrawn(body, e.region, e.limb, time), blow && time - blow.at < 0.5 ? blow : null);
        break;
      }
      case 'itemBroke': {
        const b = e.entity !== undefined ? drawn.takeDrawn(e.entity, time) : null;
        // Thrown and broken where it struck: it bursts off what it hit.
        spawn(b ?? this.item(e.item, e.x, e.y, e.z, state), null, b !== null);
        break;
      }
      case 'tileBroken': {
        // Cut grass flies as its own blades (vfx/mown.ts); the ground it stood on is still there.
        if (bladesOn(e.tile)) break;
        const z = e.z !== undefined && e.z !== GROUND_Z ? e.z : tiles.ground(e.x + 0.5, e.y + 0.5);
        spawn(drawn.tileDrawn(e.x, e.y) ?? this.wall(e.tile, e.x + 0.5, e.y + 0.5, z));
        break;
      }
      default:
    }
  }

  private blowOn(id: number, time: number): CrumbleBlow | null {
    const b = this.blows.get(id);
    this.blows.delete(id);
    return b && time - b.at < 0.5 ? b : null;
  }

  /** An item that broke in someone's hands: its bag picture, moving as they were. */
  private item(id: ItemId, x: number, y: number, z: number, state: SimState): DrawnBody {
    const sprite = itemSprite(id);
    let near: { vx: number; vy: number; vz: number } | null = null;
    let best = 1;
    for (const o of state.entities.values()) {
      const d = Math.hypot(o.pos.x - x, o.pos.y - y);
      if (o.actor && d < best) {
        best = d;
        near = { vx: o.vel.x, vy: o.vel.y, vz: o.vz };
      }
    }
    return { x, y, z: z - sprite.worldH / 2, sprite, scale: 1, flip: false, colours: null, ...near };
  }

  /** A tile with no billboard of its own (a door, a wall): a panel of its wall surface, as tall as the tile stands. */
  private wall(code: number, x: number, y: number, z: number): DrawnBody | null {
    const info = TILES[code];
    if (!info) return null;
    let s = this.walls.get(code);
    if (!s) {
      const t = surfaceTexture(info.wall);
      const tall = Math.max(0.25, Math.min(3, info.height || 0.25));
      const h = Math.round(TEX * tall);
      const px = new Uint32Array(TEX * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < TEX; i++) px[j * TEX + i] = ((t.px[(j % TEX) * TEX + i] ?? 0) & 0xffffff) | 0xff000000;
      s = { w: TEX, h, px, worldW: 1, worldH: h / TEX };
      this.walls.set(code, s);
    }
    return { x, y, z, sprite: s, scale: 1, flip: false, colours: null };
  }
}
