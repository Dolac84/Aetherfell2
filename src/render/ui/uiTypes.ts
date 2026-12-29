// The UI's shapes: what the title menu can ask for, the callbacks GameUI calls out with, and what it is given each frame.
import type { BagPlace, BodyRegionId, CheatValue, Entity, ItemId, ItemStack, Making, NetStatus, SimState, ThrowAim } from '../../types';
import type { Projection } from '../raycaster/camera';
import type { MiniLabel } from '../miniMap';

export type MenuAction = 'solo' | 'host' | 'join' | 'continue';

export interface UiCallbacks {
  use(id: ItemId): void;
  /** Your hands at something no rule of the world hears of: a window opened or shut, goods laid on the table. */
  hands(act: 'lay' | 'take' | 'bag' | 'paper' | 'press', item?: ItemId): void;
  drop(id: ItemId): void;
  /** The bag: an item let go over the view, to be thrown toward that point. */
  throwItem(aim: ThrowAim): void;
  /** The bag: a loose item in the view was dragged into it (entity id). */
  pickUp(entity: number): void;
  /** The paperdoll: put this piece of armour from the bag on (or, with a slot of the hands, hold anything). */
  wear(id: ItemId, slot?: string, on?: number): void;
  /** The paperdoll: put on a piece of armour lying in the view (entity id). */
  wearFrom(entity: number): void;
  /** The paperdoll: take what is worn on this part of the body off. */
  remove(region: BodyRegionId, on?: number): void;
  choose(i: number): void;
  /** The hold window: move a stack into (put) or out of a store. */
  stow(entity: number, item: ItemId, put: boolean): void;
  /** The trade box: offer these for those to whoever you are talking to. */
  barter(give: ItemStack[], take: ItemStack[]): void;
  /** The making window: work this recipe ('' stops). */
  craft(recipe: string): void;
  /** Title menu: set out (a new traveller brings what they chose on the making screen). */
  menu(action: MenuAction, name: string, code: string, making?: Making): void;
  /** The making screen: a traveller as the sim would make them, to show turning. */
  preview(making: Making): Entity;
  /** Settings menu, Debug cheats: ask for a cheat (the host's sim decides). */
  cheat(id: string, value: CheatValue): void;
}

export interface UiFrame {
  state: SimState;
  local: Entity | null;
  net: NetStatus;
  proj: Projection | null;
  /** Where the inside of the bag in your hand is drawn (view heights from the middle), null while it is down. */
  bagPlace: BagPlace | null;
  /** Names over the map's marks while its miniature stands (renderer.mapLabels). */
  mapLabels: readonly MiniLabel[];
  /** Quick-use keys 1..4: item id, '@throwable' or ''. */
  quick: readonly string[];
  fps: number;
  debug: string;
}
