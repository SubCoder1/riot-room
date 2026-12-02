import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { CULLED_ROOMS, DATA_PATH } from "../../src/rendering/visibility";
import type { VisibilityData } from "../../src/rendering/visibility/runtime";
import { roomBoxes } from "../../src/rendering/visibility/signature";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/**
 * The baked data must describe this game's rooms and three.js: if this fails,
 * rebake (npm run visibility:bake). The meshes themselves are checked as the
 * game starts (and by npm run visibility:validate).
 */
describe("the baked room visibility data", () => {
  const data = JSON.parse(readFileSync(`public/${DATA_PATH}`, "utf8")) as VisibilityData;

  it("is for these rooms, only the culled ones, and this three.js", () => {
    expect(data.rooms).toEqual(JSON.parse(JSON.stringify(roomBoxes(ARENA_LAYOUT))));
    expect(data.activeRooms).toEqual(CULLED_ROOMS);
    expect(data.threeRevision).toBe(THREE.REVISION);
  });

  it("lists distinct meshes and only valid references", () => {
    expect(new Set(data.meshes).size).toBe(data.meshes.length);

    for (const id of data.activeRooms) {
      expect(data.visible[id].length).toBeGreaterThan(0);
    }

    for (const seen of Object.values(data.visible)) {
      expect(seen.every((i) => Number.isInteger(i) && i >= 0 && i < data.meshes.length)).toBe(true);
    }
  });
});
