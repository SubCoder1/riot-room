import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

import {
  ContainerState,
  newMatchSeed,
  planMatch,
} from "../../src/mission/MatchContainers";
import {
  componentAt,
  componentForPickup,
  isMissionPickup,
  VENOM_COMPONENTS,
} from "../../src/mission/VenomComponents";
import {
  CONTAINER_SLOTS,
  CONTAINERS_PER_MATCH,
} from "../../src/world/ContainerSlots";
import {
  ACCESS_YELLOW,
  ContainerMeshFactory,
} from "../../src/world/ContainerMeshes";
import {
  MARKED_SITES,
  MissionContainersView,
  containerMarkId,
} from "../../src/world/MissionContainersView";
import {
  AccessMarks,
  accessPaint,
} from "../../src/world/materials/AccessPaint";
import { createVenomItems } from "../../src/world/VenomItems";

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 13);

describe("A match's containers", () => {
  it("puts out the right number at each site, at its prepared places, each once", () => {
    for (const seed of SEEDS) {
      const plan = planMatch(seed);

      for (const site of ["storage", "ruins", "rooftop"] as const) {
        const here = plan.containers.filter((c) => c.site === site);
        const pool = new Set(CONTAINER_SLOTS[site].map((s) => s.id));

        expect(here).toHaveLength(CONTAINERS_PER_MATCH[site]);
        expect(here.every((c) => pool.has(c.id))).toBe(true);
        expect(here.every((c) => c.kind === c.slot.kind)).toBe(true);
      }

      expect(new Set(plan.containers.map((c) => c.id)).size).toBe(
        plan.containers.length,
      );
    }
  });

  it("hides each component exactly once, in a container at its own site", () => {
    for (const seed of SEEDS) {
      const plan = planMatch(seed);

      expect(Object.keys(plan.holders).sort()).toEqual(
        VENOM_COMPONENTS.map((c) => c.id).sort(),
      );

      for (const component of VENOM_COMPONENTS) {
        const holder = plan.containers.find(
          (c) => c.id === plan.holders[component.id],
        );

        expect(holder?.site).toBe(component.site);
      }

      // No container holds two.
      expect(new Set(Object.values(plan.holders)).size).toBe(3);
    }
  });

  it("gives the Ruins chamber four boxes: one with the compound, three empty", () => {
    for (const seed of SEEDS) {
      const state = new ContainerState(planMatch(seed));
      const results = state.containers
        .filter((c) => c.site === "ruins")
        .map((c) => state.search(c.id, "p1").kind)
        .sort();

      expect(results).toEqual(["empty", "empty", "empty", "found"]);
    }
  });

  it("is the same for the same seed (every player builds the same match)", () => {
    expect(planMatch(424242)).toEqual(planMatch(424242));
  });

  it("changes from match to match: places and holders both vary", () => {
    const layouts = new Set<string>();
    const holders: Record<string, Set<string>> = {};
    const used = new Set<string>();

    for (const seed of SEEDS) {
      const plan = planMatch(seed);

      layouts.add(plan.containers.map((c) => c.id).join(","));
      plan.containers.forEach((c) => used.add(c.id));

      for (const [component, at] of Object.entries(plan.holders)) {
        (holders[component] ??= new Set()).add(at);
      }
    }

    expect(layouts.size).toBeGreaterThan(20);
    // Every prepared place turns up, and every place of a site holds its
    // component in some match.
    for (const site of ["storage", "ruins", "rooftop"] as const) {
      for (const slot of CONTAINER_SLOTS[site]) {
        expect(used.has(slot.id)).toBe(true);
        expect(holders[componentAt(site).id].has(slot.id)).toBe(true);
      }
    }
  });

  it("draws a new seed for each match", () => {
    const seeds = new Set(Array.from({ length: 50 }, () => newMatchSeed()));

    expect(seeds.size).toBeGreaterThan(45);
    expect(newMatchSeed(() => 0.5)).toBe(Math.floor(0.5 * 0x7fffffff));
  });
});

describe("ContainerState (the match's authority)", () => {
  const plan = planMatch(9001);
  const holderOf = (componentId: string): string => plan.holders[componentId];
  const emptyAt = (site: string): string =>
    plan.containers.find(
      (c) => c.site === site && !Object.values(plan.holders).includes(c.id),
    )!.id;

  it("tells nothing about a shut container", () => {
    const state = new ContainerState(plan);

    for (const c of plan.containers) {
      expect(state.isOpen(c.id)).toBe(false);
      expect(state.componentIn(c.id)).toBeUndefined();
    }
    for (const component of VENOM_COMPONENTS) {
      expect(state.whereRevealed(component.id)).toBeUndefined();
    }
  });

  it("opens a container once: empty, or the component found in it", () => {
    const state = new ContainerState(plan);
    const heard = vi.fn();

    state.subscribe(heard);

    expect(state.search(emptyAt("storage"), "p1")).toEqual({ kind: "empty" });
    expect(state.search(emptyAt("storage"), "p2")).toEqual({
      kind: "already-open",
    });

    const at = holderOf("venom-compound");

    expect(state.search(at, "p1")).toEqual({
      kind: "found",
      componentId: "venom-compound",
    });
    expect(state.search(at, "p2")).toEqual({ kind: "already-open" });
    expect(state.componentIn(at)).toBe("venom-compound");
    expect(state.whereRevealed("venom-compound")).toBe(at);
    expect(state.search("not-a-container", "p1")).toEqual({ kind: "unknown" });
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("lets a component be taken once, only after it is found, and then it is gone", () => {
    const state = new ContainerState(plan);
    const at = holderOf("delivery-assembly");

    expect(state.take("delivery-assembly", "p1")).toBe(false);
    state.search(at, "p1");
    expect(state.take("delivery-assembly", "p2")).toBe(true);
    expect(state.take("delivery-assembly", "p1")).toBe(false);
    expect(state.isTaken("delivery-assembly")).toBe(true);
    expect(state.componentIn(at)).toBeUndefined();
    expect(state.whereRevealed("delivery-assembly")).toBeUndefined();
  });

  it("keeps two players in step through snapshots", () => {
    const host = new ContainerState(plan);
    const client = new ContainerState(planMatch(plan.seed));
    const redraw = vi.fn();

    client.subscribe(redraw);

    // The host answers a client's search; the client applies what it hears.
    host.search(holderOf("stabilization-module"), "client");
    host.search(emptyAt("ruins"), "host");
    expect(client.apply(host.snapshot())).toBe(true);

    expect(client.isOpen(holderOf("stabilization-module"))).toBe(true);
    expect(client.isOpen(emptyAt("ruins"))).toBe(true);
    expect(client.componentIn(holderOf("stabilization-module"))).toBe(
      "stabilization-module",
    );
    expect(redraw).toHaveBeenCalled();

    // Taken on the host: gone on the client too, and it cannot take it again.
    expect(host.take("stabilization-module", "host")).toBe(true);
    client.apply(host.snapshot());
    expect(client.isTaken("stabilization-module")).toBe(true);
    expect(client.whereRevealed("stabilization-module")).toBeUndefined();
    expect(client.snapshot()).toEqual(host.snapshot());

    // A snapshot of another match is not taken on.
    expect(client.apply({ ...host.snapshot(), seed: plan.seed + 1 })).toBe(
      false,
    );
  });
});

describe("The components", () => {
  it("are three mission pickups, one per site, with their names", () => {
    expect(VENOM_COMPONENTS.map((c) => [c.site, c.label])).toEqual([
      ["storage", "WayneTech Stabilization Module"],
      ["ruins", "Venom Compound"],
      ["rooftop", "Venom Delivery Assembly"],
    ]);
    expect(isMissionPickup("VENOM_COMPOUND")).toBe(true);
    expect(isMissionPickup("GRENADE")).toBe(false);
    expect(componentForPickup("VENOM_DELIVERY").id).toBe("delivery-assembly");
  });

  it("have a model each, and every container kind has a body and a hinged lid", () => {
    const items = createVenomItems();

    for (const c of VENOM_COMPONENTS) {
      expect(items.byComponent.get(c.id)?.children.length).toBeGreaterThan(3);
    }

    const factory = new ContainerMeshFactory();

    for (const kind of [
      "tech-case",
      "tech-crate",
      "chem-case",
      "chem-locker",
      "shipping-crate",
    ] as const) {
      const model = factory.create(kind);

      expect(model.group.children.length).toBeGreaterThanOrEqual(2);
      expect(model.lid.children.length).toBeGreaterThanOrEqual(1);
      expect(model.openAngle).toBeGreaterThan(1);
      expect(model.itemY).toBeGreaterThan(0);
    }

    factory.dispose();
    items.dispose();
  });
});

describe("The access markings (yellow: something that can be searched)", () => {
  const yellowCount = (g: THREE.BufferGeometry): number =>
    g.getAttribute("position").count;

  it("fits every kind with marks on the body and the lid, hidden until placed", () => {
    const factory = new ContainerMeshFactory();

    for (const kind of [
      "tech-case",
      "tech-crate",
      "chem-case",
      "chem-locker",
      "shipping-crate",
    ] as const) {
      const model = factory.create(kind);

      expect(model.marks).toHaveLength(2);
      // One on the body, one riding on the lid's hinge (so it opens with it).
      expect(model.marks[0].parent).toBe(model.group);
      expect(model.marks[1].parent).toBe(model.lid);

      for (const m of model.marks) {
        expect(m.visible).toBe(false);
        expect(yellowCount(m.geometry)).toBeGreaterThan(24);

        const paint = m.material as THREE.MeshStandardMaterial;

        expect(paint.emissive.getHex()).toBe(ACCESS_YELLOW);
        expect(paint.emissiveIntensity).toBeGreaterThan(0);
      }
    }

    factory.dispose();
  });

  it("shows them on every site's containers, while there is something to do", () => {
    const view = new MissionContainersView();

    for (const seed of SEEDS.slice(0, 20)) {
      const plan = planMatch(seed);

      view.layout(plan);

      for (const c of plan.containers) {
        expect(view.marksShown(c.id), c.id).toBe(MARKED_SITES.has(c.site));
      }

      // Opened and empty: nothing left to do there, the marks go. Opened
      // with the component in it: it can still be taken, they stay until it
      // is.
      const marked = plan.containers.filter((c) => MARKED_SITES.has(c.site));
      const [empty, holder] = marked;

      view.open(empty.id);
      expect(view.marksShown(empty.id)).toBe(false);

      view.placeItem(VENOM_COMPONENTS[0].id, holder.id);
      view.open(holder.id);
      expect(view.marksShown(holder.id)).toBe(true);
      view.placeItem(VENOM_COMPONENTS[0].id, null);
      expect(view.marksShown(holder.id)).toBe(false);
    }

    expect(MARKED_SITES.has("ruins")).toBe(true);
    expect(MARKED_SITES.has("storage")).toBe(true);
    expect(MARKED_SITES.has("rooftop")).toBe(true);
    view.dispose();
  });

  it("registers each container's marks, so the one aimed at can be lit up", () => {
    const marks = new AccessMarks();
    const view = new MissionContainersView(marks);
    const plan = planMatch(SEEDS[0]);

    view.layout(plan);

    for (const c of plan.containers) {
      expect(marks.has(containerMarkId(c.id)), c.id).toBe(true);
    }

    const [first] = plan.containers;

    marks.focus(containerMarkId(first.id));
    expect(marks.stateOf(containerMarkId(first.id))).toBe("focus");
    view.dispose();
  });
});

describe("The access paint (one look for everything that can be used)", () => {
  it("is shared: idle, focus and spent are three materials of one program", () => {
    const idle = accessPaint("idle");
    const focus = accessPaint("focus");
    const spent = accessPaint("spent");

    expect(accessPaint("idle")).toBe(idle);

    for (const m of [idle, focus, spent]) {
      expect(m.emissive.getHex()).toBe(ACCESS_YELLOW);
      expect(m.customProgramCacheKey()).toBe("access-paint");
    }

    // Restrained: focus is brighter than idle, spent dimmer, none a lamp.
    expect(focus.emissiveIntensity).toBeGreaterThan(idle.emissiveIntensity);
    expect(spent.emissiveIntensity).toBeLessThan(idle.emissiveIntensity);
    expect(focus.emissiveIntensity).toBeLessThan(1);
  });

  it("puts the focused thing in focus, and keeps a spent one dim even when aimed at", () => {
    const marks = new AccessMarks();
    const a = new THREE.Mesh(new THREE.BoxGeometry());
    const b = new THREE.Mesh(new THREE.BoxGeometry());

    marks.add("a", a);
    marks.add("b", b);
    expect(a.material).toBe(accessPaint("idle"));

    marks.focus("a");
    expect(a.material).toBe(accessPaint("focus"));
    expect(b.material).toBe(accessPaint("idle"));

    marks.focus("b");
    expect(a.material).toBe(accessPaint("idle"));
    expect(b.material).toBe(accessPaint("focus"));

    marks.setSpent("b", true);
    expect(b.material).toBe(accessPaint("spent"));
    marks.setSpent("b", false);
    expect(b.material).toBe(accessPaint("focus"));

    marks.focus(null);
    expect(b.material).toBe(accessPaint("idle"));
  });
});
