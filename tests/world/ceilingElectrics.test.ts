import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { allSolids } from "../../src/world/ArenaLayout";
import { TUBE_FIXTURES } from "../../src/world/ArmoryLighting";
import { JUNCTION_COLOR } from "../../src/world/CeilingElectrics";
import { WAREHOUSE_TUBES } from "../../src/world/HangingTubes";
import {
  BARRACKS_BULB,
  BREAK_BULB,
  JUNK_BULBS,
  YARD_BULB,
} from "../../src/world/JunkRoom";
import { CHAMBER_TUBES } from "../../src/world/RuinsChamber";
import { ARENA_LAYOUT, blocksShotsByPiece } from "../../src/world/UpperFloorMap";

const piles = ARENA_LAYOUT.piles.filter((pile) =>
  pile.id.startsWith("wiring-ceiling-"),
);

/** Every piece, with its world bounds. */
const pieces = piles.flatMap((pile) =>
  pile.elements.map((e) => ({
    pile: pile.id,
    floor: pile.baseY,
    color: e.color,
    x: e.x,
    z: e.z,
    box: new THREE.Box3(
      new THREE.Vector3(-0.5, -0.5, -0.5),
      new THREE.Vector3(0.5, 0.5, 0.5),
    ).applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(e.x, pile.baseY + e.y, e.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(e.rx, e.ry, e.rz)),
        new THREE.Vector3(e.sx, e.sy, e.sz),
      ),
    ),
  })),
);

describe("ceiling electrics", () => {
  it("wires all ten lit areas, drawn only", () => {
    expect(piles).toHaveLength(10);

    for (const pile of piles) {
      expect(pile.elements.length).toBeGreaterThan(20);
      expect(pile.solids).toHaveLength(0);
      expect(blocksShotsByPiece(pile)).toBe(false);
    }
  });

  it("has a junction box by every ceiling lamp", () => {
    const lamps = [
      ...JUNK_BULBS,
      BREAK_BULB,
      BARRACKS_BULB,
      YARD_BULB,
      ...WAREHOUSE_TUBES,
      ...TUBE_FIXTURES,
      ...CHAMBER_TUBES,
      // The three roof tubes over the Ruins, and the Storage room's pendant.
      { x: 24.4, z: -19.8 },
      { x: 27.5, z: -19.8 },
      { x: 30.4, z: -19.8 },
      { x: 11.4, z: 20.9 },
    ];
    const boxes = pieces.filter((piece) => piece.color === JUNCTION_COLOR);

    for (const lamp of lamps) {
      const near = Math.min(
        ...boxes.map((box) => Math.hypot(box.x - lamp.x, box.z - lamp.z)),
      );

      expect(near, `lamp at ${lamp.x}, ${lamp.z}`).toBeLessThan(1.4);
    }
  });

  it("keeps everything overhead except what is fixed to a wall", () => {
    const walls = allSolids(ARENA_LAYOUT).flatMap((solid) =>
      solid.kind === "box"
        ? [
            new THREE.Box3(
              new THREE.Vector3(solid.minX, solid.bottom ?? 0, solid.minZ),
              new THREE.Vector3(solid.maxX, solid.height, solid.maxZ),
            ).expandByScalar(0.15),
          ]
        : [],
    );

    for (const piece of pieces) {
      if (piece.box.min.y - piece.floor >= 2.3) continue;

      expect(
        walls.some((wall) => wall.intersectsBox(piece.box)),
        `${piece.pile} at ${piece.x}, ${piece.z}`,
      ).toBe(true);
    }
  });
});
