import { describe, expect, it } from "vitest";

import { ArenaCollision } from "../../src/world/ArenaCollision";
import { EXTRACTION_POINT } from "../../src/world/VaultCase";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

describe("The mission items and the extraction point", () => {
  it("leaves no mission item lying in the open: the components are in containers", () => {
    expect(
      ARENA_LAYOUT.pickups.every((p) =>
        ["GRENADE", "SMOKE", "MOLOTOV"].includes(p.type),
      ),
    ).toBe(true);
  });

  it("is not a throwable: no Armory pickup is a mission item any more", () => {
    expect(
      ARENA_LAYOUT.pickups
        .filter((p) => p.id.startsWith("armory-"))
        .every((p) => ["GRENADE", "SMOKE", "MOLOTOV"].includes(p.type)),
    ).toBe(true);
  });

  it("puts the extraction point on open floor in the north-west yard, away from the vault", () => {
    const world = new ArenaCollision(ARENA_LAYOUT);
    const yard = ARENA_LAYOUT.rooms.find((r) => r.id === "room-spawn-nw")!;

    expect(EXTRACTION_POINT.x).toBeGreaterThan(yard.minX);
    expect(EXTRACTION_POINT.x).toBeLessThan(yard.maxX);
    expect(EXTRACTION_POINT.z).toBeGreaterThan(yard.minZ);
    expect(EXTRACTION_POINT.z).toBeLessThan(yard.maxZ);
    expect(
      world.isBlocked(
        EXTRACTION_POINT.x,
        EXTRACTION_POINT.z,
        EXTRACTION_POINT.y,
        0.4,
      ),
    ).toBe(false);
  });
});

describe("The Ruins' walkway floor", () => {
  it("is drawn in the same floor look as the wing it joins, slice after slice (no seam of two textures)", async () => {
    const { ARENA_LAYOUT: layout } =
      await import("../../src/world/UpperFloorMap");
    const { IndustrialMaterialLibrary } =
      await import("../../src/world/materials/IndustrialMaterialLibrary");
    const library = new IndustrialMaterialLibrary();
    const slices = layout.platforms.filter((p) => p.id.includes("ruins-deck"));
    const looks = new Set(
      slices.map((p) => library.floorVariantFor(p.id.split("~")[0])),
    );

    expect(slices.length).toBeGreaterThan(5);
    expect(looks.size).toBe(1);
    expect([...looks][0]).toBe(library.floorVariantFor("east-wing"));
  });
});
