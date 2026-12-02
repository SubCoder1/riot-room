import { rng } from "../world/FittingPieces";
import {
  CONTAINER_SLOTS,
  CONTAINERS_PER_MATCH,
  type ContainerKind,
  type ContainerSlot,
} from "../world/ContainerSlots";
import {
  componentAt,
  VENOM_COMPONENTS,
  type ContainerSite,
} from "./VenomComponents";

/**
 * The mission's containers for one match: which of each site's prepared
 * places get a container, and which one container at each site holds that
 * site's component. Chosen once, when the match starts, from the match's
 * seed (so every player who has the seed builds the same containers), and
 * fixed until the next match.
 *
 * `ContainerState` is the match's record of what has been opened and taken.
 * It is the authority: a player asks it to search a container or take a
 * component and gets an answer, and only the answer changes what is drawn.
 * Played alone the game asks it directly; a networked game keeps it on the
 * host, sends it the same requests and hands every player its `snapshot()`
 * to `apply`, so all see the same containers open and the same component
 * gone. What a container holds is told only once it has been opened.
 */

export interface PlacedContainer {
  /** The container's id this match (its place's id). */
  readonly id: string;
  readonly slot: ContainerSlot;
  readonly site: ContainerSite;
  readonly kind: ContainerKind;
}

export interface MatchPlan {
  readonly seed: number;
  /** Every container this match, site by site. */
  readonly containers: readonly PlacedContainer[];
  /** Which container holds each component (by component id). Host only. */
  readonly holders: Readonly<Record<string, string>>;
}

/** A new match's seed. */
export function newMatchSeed(random: () => number = Math.random): number {
  return Math.floor(random() * 0x7fffffff) >>> 0;
}

/** Shuffles a copy of `list` (Fisher-Yates) with `random`. */
function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];

  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));

    [out[i], out[j]] = [out[j], out[i]];
  }

  return out;
}

/**
 * The containers for the match with this seed: at each site, `count` of its
 * places chosen at random (listed in the places' own order), and one of them,
 * at random, holding the site's component.
 */
export function planMatch(
  seed: number,
  slots: Readonly<
    Record<ContainerSite, readonly ContainerSlot[]>
  > = CONTAINER_SLOTS,
  counts: Readonly<Record<ContainerSite, number>> = CONTAINERS_PER_MATCH,
): MatchPlan {
  const random = rng(seed ^ 0x5eed);
  const containers: PlacedContainer[] = [];
  const holders: Record<string, string> = {};

  for (const site of ["storage", "ruins", "rooftop"] as const) {
    const pool = slots[site];
    const count = Math.min(Math.max(counts[site], 1), pool.length);

    if (pool.length === 0) {
      throw new Error(`No places for containers at ${site}`);
    }

    const chosen = new Set(shuffled(pool, random).slice(0, count));
    const used = pool.filter((s) => chosen.has(s));
    const holder =
      used[Math.min(used.length - 1, Math.floor(random() * used.length))];

    for (const slot of used) {
      containers.push({ id: slot.id, slot, site, kind: slot.kind });
    }

    holders[componentAt(site).id] = holder.id;
  }

  return { seed, containers, holders };
}

/** What a search found. */
export type SearchResult =
  | { readonly kind: "empty" }
  | { readonly kind: "found"; readonly componentId: string }
  /** Already open: nothing more to find (what was in it, if anything, is shown). */
  | { readonly kind: "already-open" }
  | { readonly kind: "unknown" };

/** The match's container state as every player is told it. */
export interface ContainerSnapshot {
  readonly seed: number;
  /** Containers opened, in the order they were. */
  readonly opened: readonly string[];
  /** Components found (their container opened), by component id: the container. */
  readonly revealed: Readonly<Record<string, string>>;
  /** Components taken, by component id: who took it. */
  readonly taken: Readonly<Record<string, string>>;
}

export type ContainerChange =
  | { readonly kind: "opened"; readonly id: string; readonly by: string }
  | {
      readonly kind: "taken";
      readonly componentId: string;
      readonly by: string;
    }
  | { readonly kind: "synced" };

export class ContainerState {
  public readonly plan: MatchPlan;
  private readonly opened: string[] = [];
  private readonly revealed = new Map<string, string>();
  private readonly taken = new Map<string, string>();
  private readonly listeners = new Set<(c: ContainerChange) => void>();
  private readonly ids: ReadonlySet<string>;

  constructor(plan: MatchPlan) {
    this.plan = plan;
    this.ids = new Set(plan.containers.map((c) => c.id));
  }

  public get containers(): readonly PlacedContainer[] {
    return this.plan.containers;
  }

  public isOpen(id: string): boolean {
    return this.opened.includes(id);
  }

  /**
   * The component lying in a container, once it has been opened and while
   * the component is still there; undefined otherwise (a shut container never
   * tells).
   */
  public componentIn(id: string): string | undefined {
    for (const [componentId, at] of this.revealed) {
      if (at === id && !this.taken.has(componentId)) {
        return componentId;
      }
    }

    return undefined;
  }

  /** Whether a component has been taken this match. */
  public isTaken(componentId: string): boolean {
    return this.taken.has(componentId);
  }

  /** Where a component lies in the open (its container's id), if it does. */
  public whereRevealed(componentId: string): string | undefined {
    return this.taken.has(componentId)
      ? undefined
      : this.revealed.get(componentId);
  }

  /**
   * A player has searched a container to the end: it opens (for good) and
   * says what was in it. Only the first search of a container finds anything.
   */
  public search(id: string, by: string): SearchResult {
    if (!this.ids.has(id)) {
      return { kind: "unknown" };
    }

    if (this.isOpen(id)) {
      return { kind: "already-open" };
    }

    this.opened.push(id);

    const held = VENOM_COMPONENTS.find((c) => this.plan.holders[c.id] === id);

    if (held) {
      this.revealed.set(held.id, id);
    }

    this.emit({ kind: "opened", id, by });

    return held ? { kind: "found", componentId: held.id } : { kind: "empty" };
  }

  /**
   * A player takes a component from its open container. True only once per
   * component per match, and only when it is lying there to be taken.
   */
  public take(componentId: string, by: string): boolean {
    if (this.taken.has(componentId) || !this.revealed.has(componentId)) {
      return false;
    }

    this.taken.set(componentId, by);
    this.emit({ kind: "taken", componentId, by });

    return true;
  }

  public snapshot(): ContainerSnapshot {
    return {
      seed: this.plan.seed,
      opened: [...this.opened],
      revealed: Object.fromEntries(this.revealed),
      taken: Object.fromEntries(this.taken),
    };
  }

  /**
   * Takes on the authority's state (another player's search, a take). Only
   * adds: what is open stays open and what is taken stays taken. A snapshot
   * of another match is ignored (false).
   */
  public apply(snapshot: ContainerSnapshot): boolean {
    if (snapshot.seed !== this.plan.seed) {
      return false;
    }

    for (const id of snapshot.opened) {
      if (this.ids.has(id) && !this.opened.includes(id)) {
        this.opened.push(id);
      }
    }

    for (const [componentId, id] of Object.entries(snapshot.revealed)) {
      if (this.ids.has(id)) {
        this.revealed.set(componentId, id);
      }
    }

    for (const [componentId, by] of Object.entries(snapshot.taken)) {
      if (!this.taken.has(componentId)) {
        this.taken.set(componentId, by);
      }
    }

    this.emit({ kind: "synced" });

    return true;
  }

  /** Listens for changes; returns the function that stops listening. */
  public subscribe(listener: (c: ContainerChange) => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  private emit(change: ContainerChange): void {
    for (const listener of [...this.listeners]) {
      listener(change);
    }
  }
}
