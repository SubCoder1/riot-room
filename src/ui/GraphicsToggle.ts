/**
 * The low graphics switch, small, in the bottom right corner. It shows only
 * while the mouse is free (before clicking into the game, or after Esc), and
 * switching starts the page again (see rendering/GraphicsQuality).
 */
import { chooseGraphics, lowGraphics } from "../rendering/GraphicsQuality";

export class GraphicsToggle {
  private readonly button = document.createElement("button");

  constructor(
    parent: HTMLElement,
    /** Loads an address (the page itself, in the game). */
    load: (href: string) => void = (href) => location.replace(href),
  ) {
    const low = lowGraphics();
    const state = document.createElement("span");
    const note = document.createElement("small");

    state.textContent = `LOW GRAPHICS: ${low ? "ON" : "OFF"}`;
    note.textContent = "click to switch (restarts the game)";
    this.button.type = "button";
    this.button.className = "graphics-toggle";
    this.button.setAttribute("aria-pressed", String(low));
    this.button.title =
      "Low graphics leaves out surface wear, wall cracks and edge smoothing";
    this.button.append(state, note);
    // It never takes the keyboard: Space is jump, and must not press it.
    this.button.tabIndex = -1;
    this.button.addEventListener("mousedown", (event) =>
      event.preventDefault(),
    );
    this.button.addEventListener("click", () =>
      load(chooseGraphics(low ? "high" : "low", location.href)),
    );
    document.addEventListener("pointerlockchange", this.show);
    parent.appendChild(this.button);
    this.show();
  }

  public dispose(): void {
    document.removeEventListener("pointerlockchange", this.show);
    this.button.remove();
  }

  private readonly show = (): void => {
    this.button.hidden = Boolean(document.pointerLockElement);
  };
}
