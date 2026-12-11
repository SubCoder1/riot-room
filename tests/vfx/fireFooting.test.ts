import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { FIRE_SPREAD_DONE, type FireZone } from "../../src/combat/FireZones";
import { FireZoneView } from "../../src/vfx/FireZoneView";
import { ArenaCollision } from "../../src/world/ArenaCollision";
import { CEILING_SLAB_ID } from "../../src/world/CeilingSlab";

/** The tongues of an ordinary fire. */
const TONGUES = 68;

function fire(age: number): FireZone {
  return {
    id: 1,
    ownerId: "thrower",
    position: new THREE.Vector3(),
    age,
    seed: 7,
  };
}

/** A view on a flat floor, counting what it asks of the world. */
function watched() {
  const view = new FireZoneView();
  const world = { floors: 0, lines: 0, walled: false, changes: 0 };

  view.surfaceY = () => {
    world.floors++;

    return 0;
  };
  view.lineClear = () => {
    world.lines++;

    return !world.walled;
  };
  view.worldChanges = () => world.changes;

  return { view, world };
}

/** How many of the first fire's tongues are drawn at their size. */
function shown(view: FireZoneView): number {
  const flames = view.group.children[0].children[1] as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  let count = 0;

  for (let i = 0; i < flames.count; i++) {
    flames.getMatrixAt(i, matrix);
    scale.setFromMatrixScale(matrix);

    if (scale.x > 0.01) {
      count++;
    }
  }

  return count;
}

describe("A fire keeps what it found under its tongues", () => {
  it("asks once for each tongue, then not again while nothing changes", () => {
    const { view, world } = watched();
    const zones = [fire(FIRE_SPREAD_DONE + 0.5)];

    view.update(zones, 10);

    expect(world.floors).toBe(TONGUES);

    view.update(zones, 10.1);
    view.update(zones, 10.3);

    expect(world.floors).toBe(TONGUES);
    expect(shown(view)).toBe(TONGUES);
  });

  it("asks again after a while, the tongues taking turns", () => {
    const { view, world } = watched();
    const zones = [fire(FIRE_SPREAD_DONE + 0.5)];

    view.update(zones, 10);
    world.floors = 0;
    view.update(zones, 10.45);

    expect(world.floors).toBeGreaterThan(0);
    expect(world.floors).toBeLessThan(TONGUES);

    view.update(zones, 10.6);

    expect(world.floors).toBeGreaterThanOrEqual(TONGUES);
  });

  it("asks again at once when something solid comes or goes", () => {
    const { view, world } = watched();
    const zones = [fire(FIRE_SPREAD_DONE + 0.5)];

    view.update(zones, 10);
    world.walled = true;
    view.update(zones, 10.01);

    // Not yet told: the kept answer stands.
    expect(shown(view)).toBe(TONGUES);

    world.changes++;
    view.update(zones, 10.02);

    expect(shown(view)).toBe(0);
  });

  it("follows the tongues as the fire spreads", () => {
    const { view, world } = watched();
    const zone = fire(0.05);

    view.update([zone], 10);
    world.floors = 0;
    zone.age = FIRE_SPREAD_DONE;
    view.update([zone], 10.05);

    expect(world.floors).toBeGreaterThan(TONGUES / 2);
  });

  it("looks anew for another fire", () => {
    const { view, world } = watched();

    view.update([fire(FIRE_SPREAD_DONE + 0.5)], 10);
    view.update([fire(FIRE_SPREAD_DONE + 0.5)], 10.01);

    expect(world.floors).toBe(TONGUES * 2);
  });
});

describe("The collision world counts what comes and goes", () => {
  it("counts a change, not being told what is already so", () => {
    const world = new ArenaCollision();
    const start = world.changes;

    world.setOpen(CEILING_SLAB_ID, false);
    expect(world.changes).toBe(start);

    world.setOpen(CEILING_SLAB_ID, true);
    world.setOpen(CEILING_SLAB_ID, true);
    expect(world.changes).toBe(start + 1);

    const door = {
      kind: "box" as const,
      id: "test-door",
      minX: 0,
      maxX: 1,
      minZ: 0,
      maxZ: 0.2,
      height: 2,
    };

    world.addMovable(door);
    expect(world.changes).toBe(start + 2);

    world.setSolidActive(door, true);
    expect(world.changes).toBe(start + 2);

    world.setSolidActive(door, false);
    world.setSolidActive(door, false);
    expect(world.changes).toBe(start + 3);
  });
});
