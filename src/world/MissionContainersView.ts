import * as THREE from "three";

import type { MatchPlan } from "../mission/MatchContainers";
import { ContainerMeshFactory, type ContainerModel } from "./ContainerMeshes";
import type { ContainerSite } from "../mission/VenomComponents";
import type { ContainerSlot } from "./ContainerSlots";
import { createVenomItems, type ItemModels } from "./VenomItems";
import { AccessMarks } from "./materials/AccessPaint";

/**
 * Draws the match's mission containers where the plan puts them, and what
 * happens to them: a lid rattling up a little while it is searched, swinging
 * open when the search ends (and back shut if it is broken off), and the
 * component lying inside once it is found. It only draws: the state is the
 * game's (ContainerState). A container's meshes are made the first time its
 * place is used and kept for later matches.
 */

/**
 * The sites whose containers carry the yellow access markings: every one (the
 * Ruins chamber, the Storage room and the roof). Bright access yellow is the
 * map's one sign of something that can be used (see AccessPaint), and nothing
 * merely decorative is painted that way.
 */
export const MARKED_SITES: ReadonlySet<ContainerSite> = new Set<ContainerSite>([
  "ruins",
  "storage",
  "rooftop",
]);

/** The access marks' id of a container (see AccessMarks). */
export function containerMarkId(containerId: string): string {
  return `container:${containerId}`;
}

interface Shown {
  model: ContainerModel;
  slot: ContainerSlot;
  /** Whether its place is one where searchable things are marked. */
  marked: boolean;
  /** How open the lid is now, and how open it is going (0 shut, 1 open). */
  open: number;
  target: number;
  /** How far a search has got (0 to 1), or -1 when none is under way. */
  search: number;
}

/** Seconds for a lid to swing fully open. */
const SWING = 0.35;
/** How far (as a part of fully open) a lid lifts while it is searched. */
const SEARCH_LIFT = 0.1;

export class MissionContainersView {
  public readonly group = new THREE.Group();

  private readonly factory = new ContainerMeshFactory();
  private readonly items: ItemModels = createVenomItems();
  private readonly shown = new Map<string, Shown>();
  /** Which container each component lies in (by component id). */
  private readonly holding = new Map<string, string>();
  private time = 0;

  /** `marks`: where each container's access paint is registered (its look is set there). */
  private readonly marks: AccessMarks;

  constructor(marks: AccessMarks = new AccessMarks()) {
    this.marks = marks;
    this.group.name = "mission-containers";
  }

  /** Puts out the match's containers, every one shut and empty-looking. */
  public layout(plan: MatchPlan): void {
    for (const s of this.shown.values()) {
      s.model.group.visible = false;
    }

    for (const item of this.items.byComponent.values()) {
      item.removeFromParent();
      item.visible = false;
    }

    this.holding.clear();

    for (const c of plan.containers) {
      let s = this.shown.get(c.id);

      if (!s) {
        const model = this.factory.create(c.kind);

        model.group.name = `container:${c.id}`;
        this.group.add(model.group);
        this.marks.add(containerMarkId(c.id), ...model.marks);
        s = { model, slot: c.slot, marked: false, open: 0, target: 0, search: -1 };
        this.shown.set(c.id, s);
      }

      s.slot = c.slot;
      s.marked = MARKED_SITES.has(c.slot.site);
      s.open = 0;
      s.target = 0;
      s.search = -1;
      s.model.group.position.set(c.slot.x, c.slot.y, c.slot.z);
      s.model.group.rotation.set(0, c.slot.yaw, 0);
      s.model.group.visible = true;
      s.model.lid.rotation.x = 0;
      this.refreshMarks(c.id);
    }
  }

  /**
   * Shows a container's access markings while there is something to do at
   * it: shut (it can be searched), or open with a component still lying in
   * it (it can be taken). Opened and empty, it is just a box again.
   */
  private refreshMarks(id: string): void {
    const s = this.shown.get(id);

    if (!s) return;

    const holds = [...this.holding.values()].includes(id);
    const show = s.marked && (s.target < 1 || holds);

    for (const m of s.model.marks) m.visible = show;
  }

  /** Whether a container's access markings are showing (for tests). */
  public marksShown(id: string): boolean {
    return this.shown.get(id)?.model.marks.some((m) => m.visible) ?? false;
  }

  /** A search under way (`progress` 0 to 1), or none (null). */
  public setSearch(id: string, progress: number | null): void {
    const s = this.shown.get(id);

    if (s) {
      s.search = progress === null ? -1 : Math.min(Math.max(progress, 0), 1);
    }
  }

  /** Swings a container's lid open (for good, until the next match). */
  public open(id: string): void {
    const s = this.shown.get(id);

    if (s) {
      s.search = -1;
      s.target = 1;
      this.refreshMarks(id);
    }
  }

  /** Lays a component in its container (or takes it away: null). */
  public placeItem(componentId: string, containerId: string | null): void {
    const item = this.items.byComponent.get(componentId);

    if (!item) {
      return;
    }

    const s = containerId ? this.shown.get(containerId) : undefined;
    const before = this.holding.get(componentId);

    if (s && containerId) {
      this.holding.set(componentId, containerId);
    } else {
      this.holding.delete(componentId);
    }

    if (before) this.refreshMarks(before);
    if (containerId) this.refreshMarks(containerId);

    if (!s) {
      item.removeFromParent();
      item.visible = false;

      return;
    }

    s.model.group.add(item);
    item.position.set(0, s.model.itemY, 0.02);
    item.rotation.set(0, 0.08, 0);
    item.visible = true;
  }

  /** Where a component lying in a container is, in world terms (its middle). */
  public itemPosition(containerId: string): THREE.Vector3 | null {
    const s = this.shown.get(containerId);

    if (!s) {
      return null;
    }

    s.model.group.updateWorldMatrix(true, false);

    return s.model.group.localToWorld(
      new THREE.Vector3(0, s.model.itemY + 0.04, 0.02),
    );
  }

  /** Moves the lids on by `dt` seconds. */
  public update(dt: number): void {
    this.time += dt;

    for (const s of this.shown.values()) {
      if (!s.model.group.visible) continue;

      let level: number;

      if (s.target >= 1) {
        s.open = Math.min(1, s.open + dt / SWING);
        // Eased: quick off the latch, slowing as it falls back on its hinge.
        level = 1 - (1 - s.open) * (1 - s.open);
      } else if (s.search >= 0) {
        // Rattled up a little as the latches are worked, more as it goes on.
        const rattle = Math.sin(this.time * 31) * 0.25 + 0.75;

        s.open = Math.min(s.open + dt / SWING, SEARCH_LIFT);
        level = s.open * rattle * (0.4 + 0.6 * s.search);
      } else {
        s.open = Math.max(0, s.open - dt / SWING);
        level = s.open;
      }

      s.model.lid.rotation.x = -level * s.model.openAngle;
    }
  }

  public dispose(): void {
    this.factory.dispose();
    this.items.dispose();
    this.group.removeFromParent();
  }
}
