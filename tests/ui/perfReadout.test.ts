import { beforeEach, describe, expect, it } from "vitest";

import { PerfReadout } from "../../src/ui/PerfReadout";

const text = (): string => document.querySelector(".perf-readout__fps")!.textContent!;

/** Feeds frames `step` ms apart from `from` for `ms`; returns the last time. */
function run(readout: PerfReadout, from: number, step: number, ms: number): number {
  let t = from;

  for (; t <= from + ms; t += step) {
    readout.frame(t);
  }

  return t - step;
}

describe("PerfReadout", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the frame rate over half a second, and follows it", () => {
    const readout = new PerfReadout(document.body);

    expect(text()).toBe("-- FPS");

    const t = run(readout, 1000, 10, 600);

    expect(text()).toBe("100 FPS");
    run(readout, t + 20, 20, 1100);
    expect(text()).toBe("50 FPS");
  });

  it("redraws no more than twice a second", () => {
    const readout = new PerfReadout(document.body);

    run(readout, 0, 10, 490);
    expect(text()).toBe("-- FPS");
  });

  it("does not count time with the tab away as slow frames", () => {
    const readout = new PerfReadout(document.body);

    run(readout, 0, 10, 600);
    readout.frame(60_000);
    expect(text()).toBe("100 FPS");
    run(readout, 60_010, 10, 600);
    expect(text()).toBe("100 FPS");
  });

  it("can be hidden, shown again and removed", () => {
    const readout = new PerfReadout(document.body);
    const root = document.querySelector<HTMLElement>(".perf-readout")!;

    readout.setVisible(false);
    expect(root.hidden).toBe(true);
    readout.setVisible(true);
    expect(root.hidden).toBe(false);
    readout.dispose();
    expect(document.querySelector(".perf-readout")).toBeNull();
  });
});
