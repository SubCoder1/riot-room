import { VENOM_COMPONENTS } from "./VenomComponents";

/**
 * The mission objectives: what the player is meant to do, and which of it is
 * done. The game owns this state and changes it from real gameplay events (a
 * pickup taken); the HUD only listens, so the two can never disagree.
 *
 * Objectives are listed in order. Those not done yet that can be worked on now
 * are current (the first one not done, and every other one of its group: a
 * group is done in any order), those after them are upcoming, and a completed
 * one is reported once, as it is completed (it stays on the list, done). An
 * objective can only be completed while it is current, so the mission cannot
 * be skipped ahead.
 */

export type ObjectiveState = "upcoming" | "current" | "completed";

export interface ObjectiveDefinition {
  readonly id: string;
  readonly label: string;
  /** Completed when a pickup of this type is taken (see `pickupTaken`). */
  readonly completesOnPickup?: string;
  /**
   * Objectives side by side in the list with the same group are done in any
   * order: all of them are current together.
   */
  readonly group?: string;
}

export type ObjectiveChange =
  | { readonly kind: "completed"; readonly id: string }
  | { readonly kind: "reset" };

export type ObjectiveListener = (change: ObjectiveChange) => void;

/** The heading over the objectives list. */
export const MISSION_TITLE = "RECOVER THE VENOM COMPONENTS";

/** The ids of the mission's objectives, in order. */
export const OBJECTIVE_ID = {
  /** Take the WayneTech Stabilization Module (the Ruins' storage bay). */
  STABILIZER: "recover-stabilization-module",
  /** Take the sealed Venom Compound canister (the Ruins chamber). */
  COMPOUND: "recover-venom-compound",
  /** Take the Venom Delivery Assembly (the shipment on the south roof). */
  DELIVERY: "recover-delivery-assembly",
  /** Carry them to the extraction point. */
  EXTRACT: "reach-extraction",
} as const;

const RECOVER = "recover";

/**
 * The mission as the player sees it: the three components, taken in any
 * order, then the way out. Where each is, is found in the world.
 */
export const OBJECTIVES: readonly ObjectiveDefinition[] = [
  ...VENOM_COMPONENTS.map((c) => ({
    id: c.objectiveId,
    label: c.label,
    completesOnPickup: c.pickupType,
    group: RECOVER,
  })),
  { id: OBJECTIVE_ID.EXTRACT, label: "Reach the extraction point" },
];

export class ObjectiveLog {
  private readonly done = new Set<string>();
  private readonly listeners = new Set<ObjectiveListener>();

  private readonly definitions: readonly ObjectiveDefinition[];

  constructor(definitions: readonly ObjectiveDefinition[]) {
    this.definitions = definitions;
  }

  /** The objectives that can be worked on now (the first not done, and its group). */
  private currentIds(): Set<string> {
    const first = this.definitions.find((d) => !this.done.has(d.id));

    if (!first) {
      return new Set();
    }

    if (first.group === undefined) {
      return new Set([first.id]);
    }

    return new Set(
      this.definitions
        .filter((d) => d.group === first.group && !this.done.has(d.id))
        .map((d) => d.id),
    );
  }

  /** The state of one objective: done, one of those to do now, or one after them. */
  public stateOf(id: string): ObjectiveState {
    if (this.done.has(id)) {
      return "completed";
    }

    return this.currentIds().has(id) ? "current" : "upcoming";
  }

  /** The objectives to show: the done ones and the current ones (never a future one). */
  public visible(): ReadonlyArray<{
    definition: ObjectiveDefinition;
    state: ObjectiveState;
  }> {
    return this.entries().filter((e) => e.state !== "upcoming");
  }

  /** Every objective with its state, in mission order (done ones stay). */
  public entries(): ReadonlyArray<{
    definition: ObjectiveDefinition;
    state: ObjectiveState;
  }> {
    return this.definitions.map((definition) => ({
      definition,
      state: this.stateOf(definition.id),
    }));
  }

  /** The objectives not done yet, in order. */
  public remaining(): ReadonlyArray<{
    definition: ObjectiveDefinition;
    state: ObjectiveState;
  }> {
    return this.entries().filter((e) => e.state !== "completed");
  }

  /**
   * Completes an objective. True only the one time it changes (never twice),
   * and only a current one: it is one that is being worked on.
   */
  public complete(id: string): boolean {
    if (this.done.has(id) || !this.definitions.some((d) => d.id === id)) {
      return false;
    }

    if (this.stateOf(id) !== "current") {
      return false;
    }

    this.done.add(id);
    this.emit({ kind: "completed", id });

    return true;
  }

  /** A pickup of `type` was really taken: completes what depends on it. */
  public pickupTaken(type: string): void {
    for (const definition of this.definitions) {
      if (definition.completesOnPickup === type) {
        this.complete(definition.id);
      }
    }
  }

  /** A new round: every objective is to do again. */
  public reset(): void {
    if (this.done.size === 0) {
      return;
    }

    this.done.clear();
    this.emit({ kind: "reset" });
  }

  /** Listens for changes; returns the function that stops listening. */
  public subscribe(listener: ObjectiveListener): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  private emit(change: ObjectiveChange): void {
    for (const listener of [...this.listeners]) {
      listener(change);
    }
  }
}
