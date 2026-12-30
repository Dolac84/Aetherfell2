// Pointer-lock mouse look plus button state. Yaw is applied instantly so looking feels smooth at any sim rate.
import { LookFilter, lookUp } from './look';

export class Mouse {
  yaw = 0;
  pitch = 0;
  sensitivity = 0.0022;
  /** Settings: mouse up looks down. */
  invertY = false;
  /** The view's field of view (°): a step of the mouse up turns the view as far as a step sideways. */
  fovDegrees = 60;
  locked = false;
  /** While the runebook is raised the mouse moves this pen (radians right and up) instead of the view (input/runeDraw.ts). */
  pen: { x: number; y: number; speed: number } | null = null;
  private readonly filter = new LookFilter();
  private buttons = new Set<number>();
  private pressedButtons = new Set<number>();

  private wasFree = false;

  constructor(private readonly element: HTMLElement) {
    element.addEventListener('click', () => {
      if (!this.locked && this.wantsLock()) this.capture();
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === element;
      if (this.locked && !was) this.filter.restart();
      if (!this.locked) this.buttons.clear();
      if (was && !this.locked) this.onUnlock();
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.filter.accept(e.movementX, e.movementY)) return;
      const pen = this.pen;
      if (pen) {
        pen.x += e.movementX * this.sensitivity * pen.speed;
        pen.y -= e.movementY * this.sensitivity * pen.speed * (this.invertY ? -1 : 1);
        return;
      }
      this.yaw += e.movementX * this.sensitivity;
      this.pitch = lookUp(this.pitch, -e.movementY * this.sensitivity * (this.invertY ? -1 : 1), this.fovDegrees);
    });
    window.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.buttons.add(e.button);
      this.pressedButtons.add(e.button);
    });
    window.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    element.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Called when the pointer lock ends (the player pressed Escape, or we released it). */
  onUnlock: () => void = () => {};

  /** UI can veto grabbing the pointer (e.g. while a menu is open). */
  wantsLock: () => boolean = () => true;

  isDown(button: number): boolean {
    return this.buttons.has(button);
  }

  consume(button: number): boolean {
    if (!this.pressedButtons.has(button)) return false;
    this.pressedButtons.delete(button);
    return true;
  }

  release(): void {
    if (this.locked) document.exitPointerLock();
  }

  /** Asks for the pointer; the browser may say no (no recent click or key), and then a click on the view takes it. */
  capture(): void {
    Promise.resolve(this.element.requestPointerLock()).catch(() => {});
  }

  /**
   * Called every frame: keeps the pointer in step with the windows, whatever opened them (a key, a chest, a talk).
   * It is freed the moment one that needs it shows, and caught again when the last one closes, if the page may still take it.
   */
  follow(free: boolean): void {
    if (free && this.locked) this.release();
    if (!free && this.wasFree && !this.locked && this.wantsLock() && (navigator.userActivation?.isActive ?? true)) this.capture();
    this.wasFree = free;
  }
}
