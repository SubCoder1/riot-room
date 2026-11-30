import { beforeEach, describe, expect, it } from "vitest";

import {
  OBJECTIVE_ID,
  OBJECTIVES,
  ObjectiveLog,
} from "../../src/mission/Objectives";
import { ObjectivesView } from "../../src/ui/ObjectivesView";

const rows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(".objective"),
];
const states = (): string[] =>
  rows().map((r) =>
    r.classList.contains("is-complete")
      ? "done"
      : r.classList.contains("is-current")
        ? "current"
        : r.classList.contains("is-upcoming")
          ? "upcoming"
          : "?",
  );

describe("ObjectivesView", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the mission's heading and all four objectives together, the components current", () => {
    const view = new ObjectivesView(
      document.body,
      new ObjectiveLog(OBJECTIVES),
    );

    expect(document.querySelector(".objectives__title")?.textContent).toBe(
      "RECOVER THE VENOM COMPONENTS",
    );
    expect(rows().map((r) => r.textContent)).toEqual([
      "WayneTech Stabilization Module",
      "Venom Compound",
      "Venom Delivery Assembly",
      "Reach the extraction point",
    ]);
    expect(states()).toEqual(["current", "current", "current", "upcoming"]);

    view.dispose();
  });

  it("follows the mission: a tick on each collected component, then the way out", () => {
    const log = new ObjectiveLog(OBJECTIVES);

    new ObjectivesView(document.body, log);
    log.pickupTaken("VENOM_COMPOUND");
    expect(states()).toEqual(["current", "done", "current", "upcoming"]);
    expect(rows()[1].querySelector("svg")).not.toBeNull();

    log.pickupTaken("WT_STABILIZER");
    log.pickupTaken("VENOM_DELIVERY");
    expect(states()).toEqual(["done", "done", "done", "current"]);

    log.complete(OBJECTIVE_ID.EXTRACT);
    expect(rows()).toHaveLength(4);
    expect(states()).toEqual(["done", "done", "done", "done"]);
  });

  it("only a step the game completes moves it on", () => {
    const log = new ObjectiveLog(OBJECTIVES);

    new ObjectivesView(document.body, log);
    log.complete(OBJECTIVE_ID.EXTRACT);
    log.pickupTaken("GRENADE");
    log.pickupTaken("COMPONENT");

    expect(states()).toEqual(["current", "current", "current", "upcoming"]);
  });

  it("does not change twice if a step is completed again", () => {
    const log = new ObjectiveLog(OBJECTIVES);

    new ObjectivesView(document.body, log);
    log.complete(OBJECTIVE_ID.STABILIZER);
    log.complete(OBJECTIVE_ID.STABILIZER);

    expect(rows()).toHaveLength(4);
    expect(states()).toEqual(["done", "current", "current", "upcoming"]);
  });

  it("starts the list over after a reset (a new round)", () => {
    const log = new ObjectiveLog(OBJECTIVES);

    new ObjectivesView(document.body, log);
    log.complete(OBJECTIVE_ID.STABILIZER);
    log.complete(OBJECTIVE_ID.DELIVERY);
    log.reset();

    expect(rows()).toHaveLength(4);
    expect(states()).toEqual(["current", "current", "current", "upcoming"]);
  });

  it("cleans up: nothing is left in the page after dispose, and a later change reaches nobody", () => {
    const log = new ObjectiveLog(OBJECTIVES);
    const view = new ObjectivesView(document.body, log);

    view.dispose();
    log.complete(OBJECTIVE_ID.COMPOUND);

    expect(document.querySelector(".objectives")).toBeNull();
    expect(document.querySelector(".objective")).toBeNull();
  });
});
