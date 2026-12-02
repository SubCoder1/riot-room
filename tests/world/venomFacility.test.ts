import { describe, expect, it } from "vitest";

import { slotBox, CONTAINER_SLOTS } from "../../src/world/ContainerSlots";
import { RUINS_CHAMBER } from "../../src/world/RuinsChamber";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import {
  FACILITY_BEACONS,
  FACILITY_SIGNS,
} from "../../src/world/VenomFacility";
import { distanceTo, walkField } from "./nav";

/** The hall's inside faces (west, east, north, south). */
const HALL = { minX: 18.3, maxX: 37.4, minZ: -7.2, maxZ: 5.7 };
/** The chamber's standing columns (0.9 m square). */
const COLUMNS: Array<[number, number]> = [
  [20.6, -6.0],
  [20.6, 1.0],
  [26.9, -3.1],
  [26.9, 1.0],
  [32.4, -2.3],
];

const facility = ARENA_LAYOUT.walls.filter((w) =>
  w.id.startsWith("fittings-ruins-facility"),
);

const gap = (
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
): number =>
  Math.hypot(
    Math.max(b.minX - a.maxX, 0, a.minX - b.maxX),
    Math.max(b.minZ - a.maxZ, 0, a.minZ - b.maxZ),
  );

describe("The Ruins chamber as an abandoned Venom facility", () => {
  it("stands every new prop against a wall or a column, nowhere in the open", () => {
    expect(facility.length).toBeGreaterThan(8);

    for (const b of facility) {
      const toWall = Math.min(
        b.minX - HALL.minX,
        HALL.maxX - b.maxX,
        b.minZ - HALL.minZ,
        HALL.maxZ - b.maxZ,
      );
      const toColumn = Math.min(
        ...COLUMNS.map(([x, z]) =>
          gap(b, {
            minX: x - 0.45,
            maxX: x + 0.45,
            minZ: z - 0.45,
            maxZ: z + 0.45,
          }),
        ),
      );

      expect(toWall < 0.8 || toColumn < 0.2, b.id).toBe(true);
    }
  });

  it("keeps the walk down the hall and the extension's middle clear", () => {
    const open = [
      { minX: 22.4, maxX: 26.1, minZ: -7.2, maxZ: 5.7 },
      { minX: 27.6, maxX: 31.4, minZ: -5.0, maxZ: 3.4 },
      { minX: 33.9, maxX: 36.0, minZ: -4.6, maxZ: 3.4 },
    ];

    for (const b of facility) {
      for (const zone of open) {
        expect(gap(b, zone) > 0, `${b.id} in the open`).toBe(true);
      }
    }
  });

  it("puts no prop where a mission container stands", () => {
    for (const slot of [...CONTAINER_SLOTS.ruins, ...CONTAINER_SLOTS.storage]) {
      const s = slotBox(slot);

      for (const b of facility) {
        expect(gap(b, s) > 0.02, `${b.id} on ${slot.id}`).toBe(true);
      }
    }
  });

  it("leaves every part of the chamber reachable from the way in", () => {
    // (From the pit, through the doorway and down the steps into the chamber.)
    const field = walkField(23.7, -13.2, 0);
    const places: Array<[string, number, number]> = [
      ...RUINS_CHAMBER.weakWalls.map((w): [string, number, number] => [
        w.id,
        w.inside.x,
        w.inside.z,
      ]),
      ["storage bay", 24.0, 9.0],
      ["hall middle", 24.2, -1.0],
      ["extension middle", 33.0, 1.0],
      ["Venom corner", 32.3, -5.2],
      ["decontamination", 26.0, -5.6],
      ["electrics", 35.9, -1.0],
      ["drums", 31.9, -4.1],
    ];

    for (const [name, x, z] of places) {
      expect(distanceTo(field, x, z), name).toBeLessThan(60);
    }
  });

  it("has signs of every kind, and beacons, some of them dead", () => {
    const designs = new Set(FACILITY_SIGNS.map((s) => s.design));

    for (const d of [
      "biohazard",
      "contamination",
      "venom",
      "restricted",
      "decon",
      "chemstore",
      "floor",
    ]) {
      expect(designs.has(d as never), d).toBe(true);
    }

    expect(FACILITY_BEACONS.some((b) => b.dead)).toBe(true);
    expect(FACILITY_BEACONS.some((b) => !b.dead)).toBe(true);
  });
});
