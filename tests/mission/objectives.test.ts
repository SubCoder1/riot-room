import { describe, expect, it, vi } from "vitest";

import {
  MISSION_TITLE,
  OBJECTIVES,
  OBJECTIVE_ID,
  ObjectiveLog,
  type ObjectiveDefinition,
} from "../../src/mission/Objectives";

const TWO: readonly ObjectiveDefinition[] = [
  { id: "a", label: "First", completesOnPickup: "ONE" },
  { id: "b", label: "Second", completesOnPickup: "TWO" },
];

describe("The mission", () => {
  it("is the three Venom components, then the way out, under one heading", () => {
    expect(MISSION_TITLE).toBe("RECOVER THE VENOM COMPONENTS");
    expect(OBJECTIVES.map((o) => o.label)).toEqual([
      "WayneTech Stabilization Module",
      "Venom Compound",
      "Venom Delivery Assembly",
      "Reach the extraction point",
    ]);
    expect(OBJECTIVES.map((o) => o.id)).toEqual(Object.values(OBJECTIVE_ID));
    // Each component is its own pickup; the way out is not a pickup.
    expect(OBJECTIVES.map((o) => o.completesOnPickup)).toEqual([
      "WT_STABILIZER",
      "VENOM_COMPOUND",
      "VENOM_DELIVERY",
      undefined,
    ]);
  });

  it("takes the components in any order, then the extraction, each once", () => {
    const log = new ObjectiveLog(OBJECTIVES);
    const states = (): string[] => log.entries().map((e) => e.state);

    // All three components are to do at once; the way out comes after.
    expect(states()).toEqual(["current", "current", "current", "upcoming"]);
    expect(log.complete(OBJECTIVE_ID.EXTRACT)).toBe(false);

    // The last one first, then the first: any order.
    log.pickupTaken("VENOM_DELIVERY");
    expect(states()).toEqual(["current", "current", "completed", "upcoming"]);
    log.pickupTaken("WT_STABILIZER");
    log.pickupTaken("WT_STABILIZER");
    expect(states()).toEqual(["completed", "current", "completed", "upcoming"]);

    // Old pickups mean nothing.
    log.pickupTaken("COMPONENT");
    log.pickupTaken("DYNAMITE");
    expect(log.complete(OBJECTIVE_ID.EXTRACT)).toBe(false);

    log.pickupTaken("VENOM_COMPOUND");
    expect(states()).toEqual([
      "completed",
      "completed",
      "completed",
      "current",
    ]);

    expect(log.complete(OBJECTIVE_ID.EXTRACT)).toBe(true);
    expect(log.complete(OBJECTIVE_ID.EXTRACT)).toBe(false);
    expect(states()).toEqual([
      "completed",
      "completed",
      "completed",
      "completed",
    ]);
  });
});

describe("ObjectiveLog", () => {
  it("starts with the first objective current and the others upcoming", () => {
    const log = new ObjectiveLog(TWO);

    expect(log.stateOf("a")).toBe("current");
    expect(log.stateOf("b")).toBe("upcoming");
    expect(log.entries().map((r) => r.state)).toEqual(["current", "upcoming"]);
  });

  it("completes an objective once, and tells listeners exactly once", () => {
    const log = new ObjectiveLog(TWO);
    const heard = vi.fn();

    log.subscribe(heard);

    expect(log.complete("a")).toBe(true);
    expect(log.complete("a")).toBe(false);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith({ kind: "completed", id: "a" });
    expect(log.stateOf("a")).toBe("completed");
    // The next one becomes current by itself, and the done one stays listed.
    expect(log.stateOf("b")).toBe("current");
    expect(log.entries().map((r) => r.state)).toEqual(["completed", "current"]);
    expect(log.remaining().map((r) => r.definition.id)).toEqual(["b"]);
  });

  it("cannot be completed out of order: only the current objective can be", () => {
    const log = new ObjectiveLog(TWO);
    const heard = vi.fn();

    log.subscribe(heard);

    expect(log.complete("b")).toBe(false);
    expect(log.stateOf("b")).toBe("upcoming");
    expect(heard).not.toHaveBeenCalled();
  });

  it("does one group in any order, and nothing after it until all of it is done", () => {
    const log = new ObjectiveLog([
      { id: "a", label: "A", completesOnPickup: "A", group: "g" },
      { id: "b", label: "B", completesOnPickup: "B", group: "g" },
      { id: "c", label: "C" },
    ]);
    const heard = vi.fn();

    log.subscribe(heard);
    expect(log.complete("c")).toBe(false);
    expect(log.complete("b")).toBe(true);
    expect(log.stateOf("a")).toBe("current");
    expect(log.stateOf("c")).toBe("upcoming");
    expect(log.complete("a")).toBe(true);
    expect(log.stateOf("c")).toBe("current");
    expect(log.complete("c")).toBe(true);
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it("completes only on the pickup it waits for", () => {
    const log = new ObjectiveLog(TWO);

    log.pickupTaken("GRENADE");
    log.pickupTaken("TWO-ish");
    expect(log.stateOf("a")).toBe("current");

    log.pickupTaken("ONE");
    log.pickupTaken("ONE");
    expect(log.stateOf("a")).toBe("completed");
  });

  it("ignores an objective it does not know", () => {
    const log = new ObjectiveLog(TWO);
    const heard = vi.fn();

    log.subscribe(heard);

    expect(log.complete("nope")).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });

  it("starts over on a reset, and says so only if something was done", () => {
    const log = new ObjectiveLog(TWO);
    const heard = vi.fn();

    log.subscribe(heard);
    log.reset();
    expect(heard).not.toHaveBeenCalled();

    log.complete("a");
    log.reset();
    expect(heard).toHaveBeenLastCalledWith({ kind: "reset" });
    expect(log.stateOf("a")).toBe("current");
  });

  it("stops telling a listener that has unsubscribed", () => {
    const log = new ObjectiveLog(TWO);
    const heard = vi.fn();
    const stop = log.subscribe(heard);

    stop();
    log.complete("a");

    expect(heard).not.toHaveBeenCalled();
  });
});
