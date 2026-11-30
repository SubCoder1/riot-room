import { describe, expect, it } from "vitest";

import { groundBase } from "../../src/world/ArenaLayout";
import { CONTAINER_SLOTS, slotBox } from "../../src/world/ContainerSlots";
import { halfExtents } from "../../src/world/MapParts";
import { CHAMBER_FLOOR } from "../../src/world/RuinsChamber";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import {
  WORK_AREA_BOXES,
  WORK_RACK,
  WORK_TABLE,
  WORK_TUBE,
} from "../../src/world/VenomWorkArea";
import { distanceTo, walkField } from "./nav";

const PILE = "fittings-ruins-venom-work";
const work = ARENA_LAYOUT.walls.filter((w) => w.id.startsWith(PILE));
const pile = ARENA_LAYOUT.piles.find((p) => p.id === PILE);

const gap = (
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
): number =>
  Math.hypot(
    Math.max(b.minX - a.maxX, 0, a.minX - b.maxX),
    Math.max(b.minZ - a.maxZ, 0, a.minZ - b.maxZ),
  );

/** Bright, clean yellow (the access markings' colour family), by hex. */
const safetyYellow = (hex: number): boolean => {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;

  return r > 140 && g > 0.72 * r && b < 0.45 * g;
};

describe("The Ruins chamber's chemical work area", () => {
  it("stands its rack, table and tube on the chamber's sunk floor, with solids", () => {
    expect(pile).toBeTruthy();
    expect(pile!.baseY).toBeCloseTo(CHAMBER_FLOOR, 6);
    expect(work.length).toBeGreaterThanOrEqual(3);

    for (const b of WORK_AREA_BOXES) {
      expect(groundBase(ARENA_LAYOUT, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)).toBe(
        CHAMBER_FLOOR,
      );
    }

    // Every piece is inside the area (or its hose and cable just past it),
    // nothing below the floor, nothing hanging in the air under the decks.
    for (const e of pile!.elements) {
      const [, hy] = halfExtents(e);

      expect(e.y - hy).toBeGreaterThan(-0.02);
      expect(pile!.x + e.x).toBeGreaterThan(25.9);
      expect(pile!.x + e.x).toBeLessThan(28.1);
      expect(pile!.z + e.z).toBeGreaterThan(2.0);
      expect(pile!.z + e.z).toBeLessThan(4.75);
    }
  });

  it("keeps off the hall's walk, the wing's open floor and every container's place", () => {
    // (As the experimentation wing's tests keep them: the walk down the hall
    // and the wing's two open halves.)
    const open = [
      { minX: 22.4, maxX: 26.1, minZ: -7.2, maxZ: 5.7 },
      { minX: 27.6, maxX: 31.4, minZ: -5.0, maxZ: 3.4 },
      { minX: 33.9, maxX: 36.0, minZ: -4.6, maxZ: 3.4 },
    ];

    for (const b of work) {
      for (const zone of open) {
        expect(gap(b, zone) > 0, b.id).toBe(true);
      }
    }

    for (const slot of [...CONTAINER_SLOTS.ruins, ...CONTAINER_SLOTS.storage]) {
      const s = slotBox(slot);

      for (const b of WORK_AREA_BOXES) {
        expect(gap(b, s), `${slot.id}`).toBeGreaterThan(0.5);
      }
    }
  });

  it("leaves the way between the hall and the wing, and the area itself, reachable", () => {
    const field = walkField(23.7, -13.2, 0);

    for (const [name, x, z] of [
      // (The probes stand a body's clearance off the solids.)
      ["the hall before the table", 25.4, 3.0],
      ["the gap by the standing column", 27.0, -1.0],
      ["the wing beside the tube", 28.4, 3.0],
      ["the rack's front, from the wing", 28.4, 3.6],
      ["the desk", 30.7, 2.9],
      ["the storage bay's way in", 24.0, 6.6],
    ] as const) {
      expect(distanceTo(field, x, z), name).toBeLessThan(60);
    }
  });

  it("shows the tube half full, its fluid's line over the worktable", () => {
    expect(WORK_TUBE.fill).toBeGreaterThan(0.4);
    expect(WORK_TUBE.fill).toBeLessThan(0.6);

    const line = WORK_TUBE.base + 0.04 + WORK_TUBE.height * WORK_TUBE.fill;

    expect(line).toBeGreaterThan(WORK_TABLE.top + 0.25);
    // Behind the table as seen from the hall, clear of it.
    expect(WORK_TUBE.x - WORK_TUBE.r).toBeGreaterThan(WORK_TABLE.x1);
    expect(WORK_RACK.top).toBeLessThan(2.2);
  });

  it("paints nothing decorative in the chamber safety yellow (it marks what can be searched)", () => {
    const offenders: string[] = [];

    for (const p of ARENA_LAYOUT.piles) {
      for (const e of p.elements) {
        const x = p.x + e.x;
        const z = p.z + e.z;

        // In the chamber: over its sunk floor and under its ceiling (the
        // upper floor's rooms stand above part of it).
        if (groundBase(ARENA_LAYOUT, x, z) >= 0) continue;
        if (p.baseY + e.y > 3.6) continue;

        // (Wires and hair-thin details are not a marking.)
        const [a, b, c] = [e.sx, e.sy, e.sz].sort((u, v) => v - u);

        void a;
        if (b < 0.03 && c < 0.03) continue;

        if (e.color !== undefined && safetyYellow(e.color)) {
          offenders.push(`${p.id} ${e.shape} ${x.toFixed(2)},${z.toFixed(2)}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
