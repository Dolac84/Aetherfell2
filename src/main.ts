/**
 * No Grave but the Road — the single place where everything is wired together:
 *   input → sim (or a replica of the host's sim when you are a guest) → net / audio / render.
 */
import { InputSystem } from './input';
import { CONTENT, hasTool, itemDef, recentSpells, soakAt } from './content';
import type { UiAction } from './input';
import { Simulation, createState, previewTraveller } from './sim';
import { CoopPlay } from './mainCoop';
import { Autosave, openSave, saveSlots } from './mainSave';
import { NetSession } from './net';
import { GameAudio } from './audio';
import { Arrival, type Journey } from './arrival';
import { GpuCard, Renderer, GameUI } from './render';
import { RideTurn } from './render/rideTurn';
import { SceneLook } from './render/sceneLook';
import type { MenuAction } from './render';
import { SettingsStore } from './settings';
import { SettingsLink } from './settingsLink';
import type { BodyRegionId, CheatValue, Command, InputSnapshot, ItemId, ItemStack, Making, SimEvent, SimState, ThrowAim } from './types';
import { Spread, TickClock, startTicker } from './clock';
import { JobPool } from './jobs/jobPool';
import { groundMaker } from './jobs/groundMaker';
import JobWorker from './jobs/jobWorker?worker&inline';
import { soundWork } from './audio/music/soundBank';
import { TICK_DT } from './types';

const TICK_MS = TICK_DT * 1000;

const canvas = document.getElementById('screen');
const uiRoot = document.getElementById('ui');
if (!(canvas instanceof HTMLCanvasElement) || !uiRoot) throw new Error('missing #screen or #ui');

const input = new InputSystem(canvas, CONTENT.rules.quickUse);
const audio = new GameAudio();
const net = new NetSession();
const settings = new SettingsStore();

/** The world we draw. Solo/host: the real sim. Guest: a replica updated from the host. */
let sim = new Simulation(createState(Math.floor(Math.random() * 1e9)));
// The far land and towns are built on other CPU cores (src/jobs), the same pool for every world loaded.
const jobs = new JobPool(() => new JobWorker());
// The orchestra's sounds are made there too, so a new instrument never costs a frame.
soundWork.maker = (key, ask, done) => jobs.workers > 0 && (jobs.ask('sound', key, ask, 0, 0, done), true);
/** The graphics card's canvas and its built shaders, kept for the life of the page: a new world only brings a new view. */
const card = new GpuCard(canvas);
let renderer = new Renderer(canvas, card, sim.sampler, sim.tiles, jobs);
sim.tiles.maker = groundMaker(jobs, sim.state.seed);
let running = false;
/** Guest: the friend's world we asked for is here. */
let arrived = false;
net.coop = CONTENT.rules.coop;
/** Co-op: our player, and each tick as host or guest (mainCoop.ts). */
const play = new CoopPlay(sim, net, {
  replaced: (next) => {
    sim = next;
    renderer.dispose();
    renderer = new Renderer(canvas, card, sim.sampler, sim.tiles, jobs);
    sim.tiles.maker = groundMaker(jobs, sim.state.seed);
    settingsLink.apply();
  },
  react: (events) => react(events),
  guestCheat: (c) => guestCheat(c),
  joined: () => {
    // From the title page the cover lifts once their world is seen (arrival.ts); a runner coming back to the party plays on.
    if (!arrival.covered) running = true;
    arrived = true;
  },
});
window.addEventListener('click', (ev) => {
  const b = ev.target instanceof Element ? ev.target.closest('button') : null;
  // Wares are heard by what they are made of, and shutting a window by the window.
  if (b && !b.disabled && !b.matches('.ware, [data-close]')) audio.hands('press');
}, { capture: true });
const ui = new GameUI(
  uiRoot,
  {
    use: (id: ItemId) => {
      if (itemDef(CONTENT, id)?.writes) audio.hands('paper');
      input.queueUse(id);
    },
    hands: (act, item) => audio.hands(act, item),
    drop: (id: ItemId) => {
      audio.hands('lay', id);
      input.queueDrop(id);
    },
    throwItem: (aim: ThrowAim) => input.queueThrow(aim),
    pickUp: (entity: number) => input.queuePickUp(entity),
    wear: (id: ItemId, slot?: string, on?: number) => input.queueWear(id, slot, on),
    wearFrom: (entity: number) => input.queueWearFrom(entity),
    remove: (region: BodyRegionId, on?: number) => input.queueRemove(region, on),
    choose: (i: number) => input.queueChoice(i),
    stow: (entity: number, item: ItemId, put: boolean) => {
      audio.hands('lay', item);
      input.queueStow(entity, item, put);
    },
    barter: (give: ItemStack[], take: ItemStack[]) => input.queueBarter(give, take),
    craft: (recipe: string) => input.queueCraft(recipe),
    menu: (a: MenuAction, name: string, code: string, making?: Making) => startGame(a, name, code, making),
    preview: (m: Making) => previewTraveller(CONTENT, m),
    cheat: (id: string, value: CheatValue) => requestCheat(id, value),
  },
  saveSlots(),
  settings,
);
/** A window needs the pointer, or Left Alt is held for it. */
const pointerFree = (): boolean => ui.blocking || input.pointerHeld;
input.mouse.wantsLock = () => running && !pointerFree();
/** Escape while the mouse is captured frees it in the browser: treat that as "open the settings". */
let unlockedAt = -1e9;
input.mouse.onUnlock = () => {
  if (!running || ui.blocking) return;
  unlockedAt = performance.now();
  ui.toggle('settings');
};

function startInto(state: SimState): void {
  play.replace(new Simulation(state));
  sim.parkPlayers();
}
const autosave = new Autosave(settings, () => (running && play.keepsSave ? play.wholeWorld() : null), (l) => ui.line(l));

const settingsLink = new SettingsLink(settings, audio, input, ui, () => renderer);
settingsLink.apply();

/**
 * Debug cheats from the settings menu. They are commands like everything else: solo and host
 * run them in their own sim; a guest asks the host, whose settings decide.
 */
function requestCheat(cheat: string, value: CheatValue): void {
  if (!running) return;
  if (play.net.status.role === 'guest') {
    ui.line(play.net.sendCheat(cheat, value) ? 'Asked the host. If nothing happens, they have not allowed cheats for friends.' : 'Not connected to the host.');
    return;
  }
  sim.enqueue({ type: 'cheat', playerId: play.localPlayerId, cheat, value });
}

/** Host: a friend asked for a cheat. */
function guestCheat(c: Extract<Command, { type: 'cheat' }>): void {
  if (settings.bool('allowGuestCheats')) sim.enqueue(c);
}

function localEntityId(): number | null {
  return sim.state.players[play.localPlayerId] ?? null;
}

/** Keys as the world gets them: none of the title page's or a window's. */
const keys = (): InputSnapshot => {
  const i = input.snapshot((ui.blocking && !input.dialogueOpen) || arrival.covered, ui.menuOpen || ui.settings.open || arrival.covered);
  // Use, pressed while you look at a beam on the open map, takes you there rather than working what stands behind it.
  const go = ui.mapOpen ? renderer.miniMap.aimed : null;
  return i.interact && go !== null ? { ...i, interact: false, mapGo: go } : i;
};

const arrival = new Arrival({
  graphics: () => ({ ...renderer.built, failed: renderer.failed }),
  here: () => localEntityId() !== null && (play.net.status.role !== 'guest' || arrived),
  step: () => play.tick(keys()),
  settled: () => renderer.settled,
  mayEnter: () => input.mouse.locked || (navigator.userActivation?.isActive ?? true),
  refused: () => play.net.status.role === 'solo' && play.net.status.message !== '',
  open: () => {
    running = true;
    autosave.restart();
    audio.setWorldHeard(true);
    ui.closeMenu();
    if (!input.mouse.locked) input.mouse.capture();
  },
  back: () => {
    running = !ui.menuOpen;
    audio.setWorldHeard(running);
  },
});

/** Steps under the cover: a new traveller's first second puts the folk and the ground round them there; a saved place has them. */
const FIRST_STEPS = { fresh: 20, saved: 3 } as const;

/** Puts the cover up and sets out; the world runs once it can be seen. */
function setOut(j: Journey): void {
  running = false;
  audio.setWorldHeard(false);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (ui.settings.open) ui.settings.toggle(false);
  arrival.setOut(j);
}
for (const ev of ['keydown', 'click'] as const) window.addEventListener(ev, (e) => {
  // Escape does not let a page take the mouse.
  if (arrival.covered && !(e instanceof KeyboardEvent && e.key === 'Escape')) arrival.press();
});

function startGame(action: MenuAction, name: string, code: string, making?: Making): void {
  if (arrival.covered || (action === 'join' && !code)) return;
  audio.start();
  if (action === 'join') {
    arrived = false;
    setOut({ friend: true, steps: 0, begin: () => (play.join(code, name, making), true) });
    return;
  }
  setOut({
    steps: action === 'continue' ? FIRST_STEPS.saved : FIRST_STEPS.fresh,
    begin: () => {
      // A missing or damaged save keeps the player on the menu, told why, never in a fresh world they did not ask for.
      if (action === 'continue' && !openSave(startInto, (l) => ui.line(l))) return false;
      play.play(name, making, false);
      return true;
    },
    opened: () => {
      if (action === 'host') play.openGates();
    },
  });
}

function react(events: SimEvent[]): void {
  const me = localEntityId();
  for (const e of events) {
    renderer.onEvent(e, sim.state, me);
    if (running) audio.onEvent(e, sim.state, me);
    ui.onEvent(e, me, sim.state);
  }
}

function handleUi(actions: UiAction[]): void {
  for (const a of actions) {
    if (a === 'save') {
      if (!play.keepsSave) ui.line('Only the host can save the world.');
      else autosave.save(play.wholeWorld());
    } else if (a === 'load') {
      if (play.net.status.role !== 'solo') {
        ui.line('Loading is only possible in solo play.');
        continue;
      }
      setOut({
        steps: FIRST_STEPS.saved,
        begin: () => {
          if (!openSave(startInto, (l) => ui.line(l))) return false;
          sim.enqueue({ type: 'join', playerId: play.localPlayerId, name: 'Wanderer' });
          return true;
        },
        opened: () => ui.line('World loaded.'),
      });
      return;
    } else if (a === 'host') {
      // reserved
    } else if (a === 'debug') {
      // F3 and the Video setting are the same switch.
      settings.set('showFps', !settings.bool('showFps'));
    } else if (a === 'escape' && performance.now() - unlockedAt < 400) {
      // This Escape already freed the mouse and opened the settings (see below).
    } else {
      // The map comes out of the runebook: with none there is nothing to open.
      if (a === 'map' && !ui.mapOpen && !input.runebook()) continue;
      ui.toggle(a);
    }
  }
}

let last = performance.now();
let fps = 60;
/** The world's own clock: 50 ms steps by the real clock, and where a drawn frame falls between two of them. */
const clock = new TickClock(TICK_MS, performance.now());
/** The next step's thinking, done in the time frames leave over. */
const spread = new Spread((more) => !running || play.ahead(more));
const rideTurn = new RideTurn();
const sceneLook = new SceneLook();

/**
 * Advances the world in fixed 50 ms ticks by the real clock. Called by the background-proof ticker
 * and at the start of every drawn frame, so it neither waits for drawing nor stops in a hidden tab.
 * Solo/host: run the real sim. Guest: send the input and move ourselves straight away (predict).
 */
function stepWorld(now = performance.now()): void {
  // A frame runs only the steps due by its own time, so what it draws is never a step ahead of it.
  const steps = clock.advance(now, running || arrival.waitedFor);
  for (let i = 0; i < steps; i++) {
    play.tick(keys());
    spread.ran();
  }
  // A party all lying down: the world runs on fast, every step a real one, as far as the frame's budget allows.
  if (steps > 0 && play.restFast) {
    const R = CONTENT.rules.rest;
    const end = performance.now() + R.budget;
    for (let n = steps; n < steps * R.speed && performance.now() < end && play.restFast; n++) play.tick(keys(), true);
  }
}
startTicker(() => stepWorld());

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (running) settingsLink.resolution(dt);
  fps = fps * 0.95 + (1 / Math.max(0.001, dt)) * 0.05;
  input.dialogueOpen = (() => {
    const id = localEntityId();
    return id !== null && (sim.state.entities.get(id)?.player?.dialogue ?? null) !== null;
  })();
  const uiActions = input.poll();
  const cover = arrival.frame(now);
  if (running) handleUi(uiActions);
  ui.pointerHeld = input.pointerHeld;
  if (running) input.mouse.follow(pointerFree());
  if (running) input.turn(dt);

  stepWorld(now);
  if (running) {
    autosave.tick(now);
    play.frame(now);
  }

  const me = localEntityId();
  const meEntity = me !== null ? (sim.state.entities.get(me) ?? null) : null;
  const sinceTick = clock.alpha(now);
  const alpha = sinceTick;
  const menuYaw = now * 0.00004;
  if (running) {
    input.mouse.yaw += rideTurn.follow(sim.state, me, alpha);
    sceneLook.follow(sim.state, me, alpha, dt, input.mouse, renderer.options.fovDegrees);
  }
  ui.showCover(cover ?? (arrival.covered ? { kind: 'world' } : null), { ...renderer.built, failed: renderer.failed });
  if (running && input.bookMap && ui.mapOpen) ui.toggle('map');
  renderer.miniMap.open = ui.mapOpen;
  renderer.render({ state: sim.state, tiles: sim.tiles, localId: me, alpha, selfAlpha: sinceTick, yaw: running ? input.mouse.yaw : menuYaw, pitch: running ? input.mouse.pitch : -0.05, dt, zoom: running ? sceneLook.zoom : 1, runes: running ? input.runeView() : null, pages: running ? input.pagesView() : null, bookMap: running && input.bookMap, bag: running ? ui.bagView() : null });
  // The miniature folds away by itself when you walk off from where you opened it: the map key follows.
  if (renderer.miniMap.folded) {
    renderer.miniMap.folded = false;
    if (ui.mapOpen) ui.toggle('map');
  }
  audio.readPages(running ? input.pagesView() : null);
  input.pouring = running && renderer.miniMap.streaming;
  audio.pourMap(running ? renderer.miniMap.pour : null, dt);
  audio.readMap(running && input.bookMap, input.mouse.yaw, input.mouse.pitch);
  audio.update(sim.state, sim.tiles, sim.matter, running ? meEntity : null, dt);
  const st = renderer.stats;
  ui.update({
    state: sim.state,
    local: meEntity,
    net: play.net.status,
    proj: renderer.lastProjection,
    mapLabels: renderer.mapLabels,
    bagPlace: renderer.bagPlace,
    quick: input.quick.slots,
    fps,
    debug: meEntity
      ? `pos ${meEntity.pos.x.toFixed(1)}, ${meEntity.pos.y.toFixed(1)}  z ${meEntity.z.toFixed(1)}\ntick ${sim.state.tick}  entities ${sim.state.entities.size}\nchunks ${sim.state.chunks.size}  lod blocks ${renderer.lod.size}\nburning ${sim.state.burning.size}  wet ${soakAt(sim.state.weather, meEntity.pos.x, meEntity.pos.y).toFixed(2)}\nframe ${st.totalMs.toFixed(1)}ms  gpu ${st.gpuMs.toFixed(1)}`
      : '',
  });
  if (running) spread.frame(now);
  requestAnimationFrame(frame);
}

input.pickedItem = () => ui.pickedItem();
input.recent = () => {
  const id = localEntityId();
  const sheet = id !== null ? sim.state.entities.get(id)?.actor?.sheet : undefined;
  return sheet ? recentSpells(CONTENT, sheet) : [];
};
input.runebook = () => {
  const id = localEntityId();
  const me = id !== null ? sim.state.entities.get(id) : undefined;
  if (!me?.actor) return null;
  if (hasTool(CONTENT, me, 'runebook')) return me.actor.sheet.runes;
  ui.toast('No runebook', 'you carry no book to open');
  return null;
};
ui.spokenBy = (id) => audio.takeSpoken(id);
input.onTalkKey = (k) => ui.talkKey(k);
input.onQuickUse = (slot) => ui.quickUsed(slot);
input.onQuickSet = (key, id) => ui.line(`Key ${key}: ${itemDef(CONTENT, id)?.name ?? id}`);

// Expose a tiny handle for debugging in the console (read-only use).
(window as unknown as { noGrave: { sim: () => Simulation; view: () => Renderer; input: InputSystem } }).noGrave = { sim: () => sim, view: () => renderer, input };

requestAnimationFrame(frame);
