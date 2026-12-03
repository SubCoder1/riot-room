/**
 * The frame rate, small, in the top left corner: frames counted over half a
 * second, so the number is readable and the page is touched only twice a
 * second. (A row, so that other figures, such as the ping, can sit beside it.)
 */

/** How long frames are counted before the number is redrawn (ms). */
const WINDOW = 500;
/** A gap this long is the tab having been away, not the frame rate (ms). */
const AWAY = 2000;

export class PerfReadout {
  private readonly root = document.createElement("div");
  private readonly fps = document.createElement("span");
  private since: number | null = null;
  private last = 0;
  private frames = 0;

  constructor(parent: HTMLElement) {
    this.root.className = "perf-readout";
    this.root.setAttribute("aria-hidden", "true");
    this.fps.className = "perf-readout__fps";
    this.fps.textContent = "-- FPS";
    this.root.append(this.fps);
    parent.append(this.root);
  }

  /** Call once for every frame drawn, with its time (ms). */
  public frame(now: number): void {
    if (this.since === null || now - this.last > AWAY) {
      this.since = now;
      this.last = now;
      this.frames = 0;

      return;
    }

    this.last = now;
    this.frames += 1;

    const elapsed = now - this.since;

    if (elapsed < WINDOW) {
      return;
    }

    this.fps.textContent = `${Math.round((this.frames * 1000) / elapsed)} FPS`;
    this.since = now;
    this.frames = 0;
  }

  public setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  public dispose(): void {
    this.root.remove();
  }
}
