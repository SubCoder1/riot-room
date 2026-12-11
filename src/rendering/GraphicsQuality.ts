/**
 * The player's graphics choice. "Low" leaves out the fine wear and the cracks
 * worked out for every pixel of a surface, and the smoothing of edges. The
 * resolution, the lights, the shadows, the map and the play are the same.
 *
 * It is read once, as the page loads: edge smoothing is fixed when the canvas is
 * made, so changing the choice starts the page again.
 *
 * `?graphics=low` or `?graphics=high` in the address sets it for that visit only.
 */
export type Graphics = "high" | "low";

const STORED = "riot-room.graphics";

/** The choice for a visit: the address first, then what was saved, else high. */
export function graphicsFrom(search: string, saved: string | null): Graphics {
  const asked = new URLSearchParams(search).get("graphics");

  if (asked === "low" || asked === "high") {
    return asked;
  }

  return saved === "low" ? "low" : "high";
}

/** The saved choice, or null (also where the browser keeps nothing). */
function saved(): string | null {
  try {
    return localStorage.getItem(STORED);
  } catch {
    return null;
  }
}

let chosen: Graphics | null = null;

export function lowGraphics(): boolean {
  chosen ??= graphicsFrom(
    typeof location === "undefined" ? "" : location.search,
    saved(),
  );

  return chosen === "low";
}

/**
 * Saves a choice and gives the address to load for it: the same page without any
 * `graphics` of its own. Where nothing can be saved, the address carries it.
 */
export function chooseGraphics(quality: Graphics, href: string): string {
  const url = new URL(href);

  try {
    localStorage.setItem(STORED, quality);
    url.searchParams.delete("graphics");
  } catch {
    url.searchParams.set("graphics", quality);
  }

  return url.href;
}
