import * as THREE from "three";

import type { CombatSystem } from "./CombatSystem";
import { zoneRadius, type FireSystem } from "./FireZones";
import { MOLOTOV_CONFIG as C } from "./MolotovConfig";
import type { ThrowWorld } from "./ThrowableFlight";

/** One explosive barrel of a breach: where its foot stands and how big it is. */
export interface BreachBarrel {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}

/**
 * `sealed`: whole, waiting. `fuse`: one barrel is alight. `blasting`: the first
 * has gone off and the rest follow. `open`: the way is clear.
 */
export type BreachPhase = "sealed" | "fuse" | "blasting" | "open";

export const BREACH_TIMING = {
  /** Seconds from the barrel catching to its blast (the warning). */
  FUSE: 1.2,
  /** Seconds between one barrel and the next, in order (repeating). */
  CHAIN: [0.28, 0.2, 0.34, 0.24],
  /** Seconds after the last blast at which the way is clear to walk. */
  CLEAR: 0.9,
} as const;

/** How close to a barrel's side a grenade must go off to light it (m). */
const BLAST_REACH = 2.2;
/** The heights over a blast from which it may have its clear line (m). */
const BLAST_LIFTS = [0.25, 0, 0.55];
/** How close to a barrel's side a bottle must break to light it (m). */
const BOTTLE_REACH = C.MOLOTOV_START_RADIUS;
/** A fire's floor may be this far under a barrel's foot, or over its head (m). */
const UNDER = 0.8;
const OVER = 0.4;

export interface BreachHooks {
  /** A barrel has caught: its fuse is burning. */
  ignited?: (index: number) => void;
  /** A barrel goes off here (the game resolves the damage and the picture). */
  detonate: (ownerId: string, at: THREE.Vector3, index: number) => void;
  /** The way is clear: collision opens now. */
  cleared: () => void;
}

/**
 * The explosive barrels that bring down the Ruins' blocked exit. Pure logic
 * over the combat events, the fire system and the world's lines, with no
 * rendering, so a server can run the same class and clients only draw its
 * clock.
 *
 *   - A bottle breaking on or beside a barrel, a fire spreading to one, or a
 *     grenade going off near one (each with a clear line to it) lights it,
 *     whether or not the facility has power. Its fuse burns, it goes off, the
 *     others follow one by one, and shortly after the last the way is open.
 *   - It happens once a round.
 */
export class BreachBarrels {
  private state: BreachPhase = "sealed";
  private clock = 0;
  private owner = "";
  /** The barrels in the order they go off, and when (seconds of `clock`). */
  private order: Array<{ index: number; at: number }> = [];
  private done = 0;
  private clearAt = Infinity;
  private readonly unsubscribe: () => void;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();

  private readonly barrels: readonly BreachBarrel[];
  private readonly fires: FireSystem;
  private readonly world: ThrowWorld;
  private readonly hooks: BreachHooks;

  constructor(
    barrels: readonly BreachBarrel[],
    combat: CombatSystem,
    fires: FireSystem,
    world: ThrowWorld,
    hooks: BreachHooks,
  ) {
    this.barrels = barrels;
    this.fires = fires;
    this.world = world;
    this.hooks = hooks;

    this.unsubscribe = combat.events.subscribe((event) => {
      if (event.type === "fire-started") {
        this.onBottle(event.ownerId, event.x, event.y, event.z);
      } else if (event.type === "explosion") {
        this.onBlast(event.ownerId, event.x, event.y, event.z);
      }
    });
  }

  public get phase(): BreachPhase {
    return this.state;
  }

  /** Seconds since a barrel caught (0 while sealed). */
  public get elapsed(): number {
    return this.clock;
  }

  /** The barrel that caught first (-1 while sealed). */
  public get lit(): number {
    return this.order[0]?.index ?? -1;
  }

  /** When each barrel goes off, in seconds after the first caught (Infinity while sealed). */
  public blastTime(index: number): number {
    return this.order.find((o) => o.index === index)?.at ?? Infinity;
  }

  /** Call every frame, after the fires. */
  public update(dt: number): void {
    if (this.state === "sealed") {
      this.watchFires();

      return;
    }

    if (this.state === "open") {
      this.clock += dt;

      return;
    }

    this.clock += dt;

    while (
      this.done < this.order.length &&
      this.clock >= this.order[this.done].at
    ) {
      const { index } = this.order[this.done++];

      this.state = "blasting";
      this.hooks.detonate(this.owner, this.middleOf(index, this.to), index);
    }

    if (this.done === this.order.length && this.clock >= this.clearAt) {
      this.state = "open";
      this.hooks.cleared();
    }
  }

  /** A new round: the barrels stand again. */
  public reset(): void {
    this.state = "sealed";
    this.clock = 0;
    this.owner = "";
    this.order = [];
    this.done = 0;
    this.clearAt = Infinity;
  }

  public dispose(): void {
    this.unsubscribe();
  }

  private onBottle(ownerId: string, x: number, y: number, z: number): void {
    const index = this.nearest(x, y, z, BOTTLE_REACH);

    if (this.state === "sealed" && index >= 0) {
      this.ignite(index, ownerId);
    }
  }

  private onBlast(ownerId: string, x: number, y: number, z: number): void {
    if (this.state !== "sealed") {
      // (Its own blasts among them: nothing is lit twice.)
      return;
    }

    let best = -1;
    let bestAt = BLAST_REACH;

    this.barrels.forEach((barrel, index) => {
      this.middleOf(index, this.to);

      const away = Math.max(
        0,
        Math.hypot(x - this.to.x, y - this.to.y, z - this.to.z) - barrel.radius,
      );

      if (
        away <= bestAt &&
        // (From where it lies, when it is tucked under something, or from over
        // it, to see past the clutter it lies in or against.)
        BLAST_LIFTS.some((lift) => this.openTo(x, y + lift, z, index))
      ) {
        best = index;
        bestAt = away;
      }
    });

    if (best >= 0) {
      this.ignite(best, ownerId);
    }
  }

  /** A fire's spreading edge reaching a barrel lights it. */
  private watchFires(): void {
    for (const zone of this.fires.zones) {
      const index = this.nearest(
        zone.position.x,
        zone.position.y,
        zone.position.z,
        zoneRadius(zone),
      );

      if (index >= 0) {
        this.ignite(index, zone.ownerId);

        return;
      }
    }
  }

  /** The nearest barrel a fire at (x, y, z) with this reach touches (-1: none). */
  private nearest(x: number, y: number, z: number, reach: number): number {
    let best = -1;
    let bestAt = reach;

    this.barrels.forEach((barrel, index) => {
      if (y < barrel.y - UNDER || y > barrel.y + barrel.height + OVER) {
        return;
      }

      const away = Math.max(
        0,
        Math.hypot(x - barrel.x, z - barrel.z) - barrel.radius,
      );

      if (
        away <= bestAt &&
        // (Broken on the barrel itself: nothing can be between.)
        (away <= 0.12 || this.openTo(x, y + 0.45, z, index))
      ) {
        best = index;
        bestAt = away;
      }
    });

    return best;
  }

  /**
   * Whether a point has a clear line to a barrel's side, level with it or up
   * to its top: low rubble in front of one does not shield it, a wall does.
   */
  private openTo(x: number, y: number, z: number, index: number): boolean {
    const barrel = this.barrels[index];
    const top = barrel.y + barrel.height - 0.05;
    const level = THREE.MathUtils.clamp(y, barrel.y + 0.1, top);
    /** How far short of the barrel's middle a line stops: its own solid. */
    const own = barrel.radius * 1.45 + 0.04;

    return [level, barrel.y + barrel.height * 0.6, top].some((at) => {
      this.from.set(x, y, z);
      this.to.set(barrel.x, at, barrel.z);

      const length = this.from.distanceTo(this.to);

      // (Right against it: there is no room for anything between.)
      if (length <= own) {
        return true;
      }

      this.to.lerp(this.from, own / length);

      return this.world.clearFraction(this.from, this.to) >= 0.999;
    });
  }

  private ignite(index: number, ownerId: string): void {
    const first = this.barrels[index];
    const rest = this.barrels
      .map((barrel, i) => ({
        i,
        away: Math.hypot(
          barrel.x - first.x,
          barrel.y - first.y,
          barrel.z - first.z,
        ),
      }))
      .filter((b) => b.i !== index)
      .sort((a, b) => a.away - b.away);

    let at: number = BREACH_TIMING.FUSE;

    this.order = [{ index, at }];

    rest.forEach((b, n) => {
      at += BREACH_TIMING.CHAIN[n % BREACH_TIMING.CHAIN.length];
      this.order.push({ index: b.i, at });
    });

    this.clearAt = at + BREACH_TIMING.CLEAR;
    this.owner = ownerId;
    this.clock = 0;
    this.done = 0;
    this.state = "fuse";
    this.hooks.ignited?.(index);
  }

  private middleOf(index: number, out: THREE.Vector3): THREE.Vector3 {
    const barrel = this.barrels[index];

    return out.set(barrel.x, barrel.y + barrel.height / 2, barrel.z);
  }
}
