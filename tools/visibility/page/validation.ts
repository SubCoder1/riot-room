/**
 * The checks page: the game itself (as main.ts starts it), then the checks once
 * the game is there. Built by tools/visibility/harness.mjs only.
 */
import "../../../src/main";

const wait = window.setInterval(() => {
  if ((window as unknown as { __g?: { player?: unknown } }).__g?.player) {
    window.clearInterval(wait);
    void import("./checks");
  }
}, 100);
